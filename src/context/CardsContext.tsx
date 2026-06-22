import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { CardAccountCurrency, CardBrand, PaymentCard } from '../types/payment';
import { roundMoney } from '../utils/format';

const CARDS_KEY = '@invest_sim_cards_v1';

const DEFAULT_RUB = 200_000;
const DEFAULT_USD = 5_000;

export type AddCardInput = {
  brand: CardBrand;
  accountCurrency: CardAccountCurrency;
  /** Полный номер — на устройство сохраняются только последние 4 цифры */
  pan: string;
  /** Срок MM/YY */
  expiry: string;
  /** Проверяется при добавлении, не сохраняется */
  cvv: string;
  holderName: string;
};

function digitsOnly(s: string): string {
  return s.replace(/\D/g, '');
}

/** Проверка номера по алгоритму Луна (13–19 цифр, ISO/IEC 7812) */
function luhnValid(panDigits: string): boolean {
  if (panDigits.length < 13 || panDigits.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = panDigits.length - 1; i >= 0; i--) {
    let n = parseInt(panDigits[i]!, 10);
    if (Number.isNaN(n)) return false;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function validateCardForm(input: AddCardInput): { ok: true } | { ok: false; error: string } {
  const panDigits = digitsOnly(input.pan);
  if (panDigits.length < 13 || panDigits.length > 19) {
    return { ok: false, error: 'Введите корректный номер карты (13–19 цифр)' };
  }
  if (!luhnValid(panDigits)) {
    return { ok: false, error: 'Номер карты не прошёл проверку Луна. Проверьте цифры (для теста: 4111 1111 1111 1111).' };
  }
  const exp = parseExpiry(input.expiry);
  if (!exp) {
    return { ok: false, error: 'Укажите срок действия в формате ММ/ГГ' };
  }
  const cvvDigits = digitsOnly(input.cvv);
  if (cvvDigits.length < 3 || cvvDigits.length > 4) {
    return { ok: false, error: 'CVV/CVC: 3 или 4 цифры' };
  }
  const holder = input.holderName.trim();
  if (holder.length < 2) {
    return { ok: false, error: 'Укажите имя на карте' };
  }
  return { ok: true };
}

function parseExpiry(expiry: string): { month: string; year: string } | null {
  const d = digitsOnly(expiry);
  if (d.length !== 4) return null;
  const month = parseInt(d.slice(0, 2), 10);
  if (month < 1 || month > 12) return null;
  return { month: d.slice(0, 2), year: d.slice(2, 4) };
}

type CardsContextValue = {
  cards: PaymentCard[];
  selectedCardId: string | null;
  addCard: (input: AddCardInput) => Promise<{ ok: true } | { ok: false; error: string }>;
  removeCard: (id: string) => Promise<void>;
  setSelectedCardId: (id: string) => void;
  adjustCardDebit: (
    cardId: string,
    currency: 'RUB' | 'USD',
    amount: number
  ) => { ok: true } | { ok: false; error: string };
  adjustCardCredit: (cardId: string, currency: 'RUB' | 'USD', amount: number) => void;
};

const CardsContext = createContext<CardsContextValue | null>(null);

function normalizeLast4(v: string): string {
  const s = v.replace(/\D/g, '').slice(-4);
  return s;
}

function migrateCard(raw: PaymentCard): PaymentCard {
  const ac: CardAccountCurrency = raw.accountCurrency === 'USD' ? 'USD' : 'RUB';
  const br = typeof raw.balanceRub === 'number' ? raw.balanceRub : DEFAULT_RUB;
  const bu = typeof raw.balanceUsd === 'number' ? raw.balanceUsd : DEFAULT_USD;
  const holderName =
    typeof raw.holderName === 'string' && raw.holderName.trim().length > 0 ? raw.holderName.trim() : undefined;
  const expiryMonth =
    typeof raw.expiryMonth === 'string' && /^\d{2}$/.test(raw.expiryMonth) ? raw.expiryMonth : undefined;
  const expiryYear =
    typeof raw.expiryYear === 'string' && /^\d{2}$/.test(raw.expiryYear) ? raw.expiryYear : undefined;
  if (ac === 'RUB') {
    return {
      ...raw,
      accountCurrency: 'RUB',
      balanceRub: br,
      balanceUsd: 0,
      holderName,
      expiryMonth,
      expiryYear,
    };
  }
  return {
    ...raw,
    accountCurrency: 'USD',
    balanceRub: 0,
    balanceUsd: bu,
    holderName,
    expiryMonth,
    expiryYear,
  };
}

export function CardsProvider({ children }: { children: React.ReactNode }) {
  const [cards, setCards] = useState<PaymentCard[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(CARDS_KEY);
        const parsed = raw ? (JSON.parse(raw) as PaymentCard[]) : [];
        const migrated = parsed.map(migrateCard);
        if (!mounted) return;
        setCards(migrated);
        if (migrated.length) {
          void AsyncStorage.setItem(CARDS_KEY, JSON.stringify(migrated));
        }
        setSelectedCardId(migrated.length ? migrated[0].id : null);
      } catch {
        if (!mounted) return;
        setCards([]);
        setSelectedCardId(null);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persist = useCallback(async (next: PaymentCard[]) => {
    await AsyncStorage.setItem(CARDS_KEY, JSON.stringify(next));
  }, []);

  const addCard: CardsContextValue['addCard'] = useCallback(
    async ({ brand, accountCurrency, pan, expiry, cvv, holderName }) => {
      const v = validateCardForm({ brand, accountCurrency, pan, expiry, cvv, holderName });
      if (!v.ok) return v;

      const panDigits = digitsOnly(pan);
      const normalized = normalizeLast4(panDigits);
      const exp = parseExpiry(expiry)!;
      const holder = holderName.trim();

      const next: PaymentCard = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        brand,
        last4: normalized,
        createdAt: new Date().toISOString(),
        accountCurrency,
        holderName: holder.toUpperCase(),
        expiryMonth: exp.month,
        expiryYear: exp.year,
        balanceRub: accountCurrency === 'RUB' ? DEFAULT_RUB : 0,
        balanceUsd: accountCurrency === 'USD' ? DEFAULT_USD : 0,
      };

      const updated = [next, ...cards];
      setCards(updated);
      setSelectedCardId(next.id);
      void persist(updated);

      return { ok: true as const };
    },
    [cards, persist]
  );

  const removeCard = useCallback(
    async (id: string) => {
      const updated = cards.filter((c) => c.id !== id);
      setCards(updated);
      setSelectedCardId((cur) => {
        if (cur !== id) return cur;
        return updated.length ? updated[0].id : null;
      });
      void persist(updated);
    },
    [cards, persist]
  );

  const adjustCardDebit = useCallback(
    (cardId: string, currency: 'RUB' | 'USD', amount: number): { ok: true } | { ok: false; error: string } => {
      let out: { ok: true } | { ok: false; error: string } = { ok: true };
      setCards((prev) => {
        const c = prev.find((x) => x.id === cardId);
        if (!c) {
          out = { ok: false, error: 'Карта не найдена' };
          return prev;
        }
        if (currency !== c.accountCurrency) {
          out = {
            ok: false,
            error:
              c.accountCurrency === 'RUB'
                ? 'Эта карта привязана к рублёвому счёту — операции только в ₽'
                : 'Эта карта привязана к долларовому счёту — операции только в $',
          };
          return prev;
        }
        if (currency === 'RUB') {
          if (c.balanceRub < amount) {
            out = { ok: false, error: 'Недостаточно средств на карте (₽)' };
            return prev;
          }
          const next = prev.map((x) =>
            x.id === cardId ? { ...x, balanceRub: roundMoney(x.balanceRub - amount, 2) } : x
          );
          void persist(next);
          return next;
        }
        if (c.balanceUsd < amount) {
          out = { ok: false, error: 'Недостаточно средств на карте ($)' };
          return prev;
        }
        const next = prev.map((x) =>
          x.id === cardId ? { ...x, balanceUsd: roundMoney(x.balanceUsd - amount, 4) } : x
        );
        void persist(next);
        return next;
      });
      return out;
    },
    [persist]
  );

  const adjustCardCredit = useCallback(
    (cardId: string, currency: 'RUB' | 'USD', amount: number) => {
      setCards((prev) => {
        const next = prev.map((c) => {
          if (c.id !== cardId) return c;
          if (currency !== c.accountCurrency) return c;
          if (currency === 'RUB') {
            return { ...c, balanceRub: roundMoney(c.balanceRub + amount, 2) };
          }
          return { ...c, balanceUsd: roundMoney(c.balanceUsd + amount, 4) };
        });
        void persist(next);
        return next;
      });
    },
    [persist]
  );

  const value = useMemo<CardsContextValue>(
    () => ({
      cards,
      selectedCardId,
      addCard,
      removeCard,
      setSelectedCardId,
      adjustCardDebit,
      adjustCardCredit,
    }),
    [cards, selectedCardId, addCard, removeCard, adjustCardDebit, adjustCardCredit]
  );

  return <CardsContext.Provider value={value}>{children}</CardsContext.Provider>;
}

export function useCards(): CardsContextValue {
  const v = useContext(CardsContext);
  if (!v) throw new Error('useCards must be used inside CardsProvider');
  return v;
}
