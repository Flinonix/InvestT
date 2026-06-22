import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AutoTopUpFrequency,
  CashTransaction,
  DividendTransaction,
  FxConversionTransaction,
  Holding,
  LimitOrder,
  Market,
  SavingsAccount,
  SavingsAutoTopUp,
  SavingsKind,
  SavingsLedgerEntry,
  StockTransaction,
  Transaction,
  TradeSide,
} from '../types';
import { isCashTransaction } from '../types';
import { buildQuoteTrendMap } from '../services/quoteTrendApi';
import { fetchQuote } from '../services/quotes';
import { isRubSettlementMarket } from '../utils/marketSettlement';
import { fetchCbrDailyRates } from '../services/cbr';
import {
  canOpenProgram,
  getProgramById,
  resolveAnnualRateForProgram,
} from '../constants/savingsPrograms';
import { shouldRunAutoTopUp } from '../utils/savingsAutoSchedule';
import { roundMoney } from '../utils/format';
import { commissionAmount } from '../utils/trading';
import { holdingKey, parseHoldingKey } from '../utils/portfolio';
import { evaluatePriceAlerts } from '../services/priceAlertStorage';
import { notifyPriceAlert } from '../services/priceAlertNotify';
import { pushQuoteHistory, removeQuoteHistoryKeys, type QuoteHistoryPoint } from '../utils/quoteTrend';
import { useAppToast } from './AppToastContext';
import { usePrefs } from './PrefsContext';
import { loadWatchlistFromStorage } from './WatchlistContext';
import { DEMO_START_RUB, DEMO_START_USD } from '../constants/demoPortfolio';

function formatLimitOrderToastDetail(
  o: LimitOrder,
  kind: 'filled' | 'partial' | 'cancelled',
  exec?: { filledQty: number; executedPrice: number; remainingQty?: number }
): string {
  const settlement = o.settlement;
  const ccy = settlement === 'RUB' ? '₽' : '$';
  const dec = settlement === 'RUB' ? 2 : 4;
  const qDec = settlement === 'RUB' ? 3 : 6;
  const lines: string[] = [
    `Инструмент: ${o.name}`,
    `Тикер: ${o.displaySymbol} (${o.symbol})`,
    `Рынок: ${o.market}`,
    `Сторона: ${o.side === 'buy' ? 'Покупка' : 'Продажа'}`,
    `Лимитная цена: ${o.limitPrice.toFixed(dec)} ${ccy}`,
    `Объём в заявке (до этой операции): ${o.quantity.toFixed(qDec)}`,
  ];
  if (kind === 'cancelled') {
    lines.push('Статус: заявка снята; исполнения не было.');
  } else if (kind === 'filled' && exec) {
    lines.push(
      `Исполнено: ${exec.filledQty.toFixed(qDec)} по цене ${exec.executedPrice.toFixed(dec)} ${ccy}`
    );
    lines.push('Статус: заявка полностью исполнена.');
  } else if (kind === 'partial' && exec) {
    lines.push(
      `Исполнено сейчас: ${exec.filledQty.toFixed(qDec)} по ${exec.executedPrice.toFixed(dec)} ${ccy}`
    );
    if (exec.remainingQty != null) {
      lines.push(`Остаток по заявке: ${exec.remainingQty.toFixed(qDec)}`);
    }
    lines.push('Статус: частичное исполнение.');
  }
  lines.push(`ID заявки: ${o.id}`);
  return lines.join('\n');
}

const STORAGE_KEY = '@invest_sim_state_v1';
const QUOTE_CACHE_KEY = '@invest_sim_quotes_v1';
/** Предыдущий снимок курсов ЦБ для сравнения «день к дню» */
const FX_SNAPSHOT_KEY = '@invest_sim_fx_snapshot_v1';

function migrateSavingsAccount(raw: unknown): SavingsAccount {
  const a = raw as Partial<SavingsAccount> & {
    id: string;
    title: string;
    currency: 'RUB' | 'USD';
    principal: number;
    openedAt: string;
    lastAccruedAt: string;
  };
  const kind: SavingsKind = a.kind === 'piggy' ? 'piggy' : 'deposit';
  const goal =
    typeof a.goalTarget === 'number' && Number.isFinite(a.goalTarget) && a.goalTarget > 0
      ? a.goalTarget
      : undefined;
  return {
    id: a.id,
    title: a.title,
    currency: a.currency,
    principal: a.principal ?? 0,
    annualRatePercent: kind === 'piggy' ? 0 : (a.annualRatePercent ?? 0),
    programId: a.programId,
    programLabel: a.programLabel,
    openedAt: a.openedAt,
    lastAccruedAt: a.lastAccruedAt,
    kind,
    status: a.status === 'closed' ? 'closed' : 'open',
    closedAt: a.closedAt,
    autoTopUp: a.autoTopUp,
    goalTarget: goal,
  };
}

export type FxDayChange = {
  /** Изменение ₽ за 1 единицу валюты к предыдущему дню курса ЦБ; null — нет данных для сравнения */
  usdRubDelta: number | null;
  eurRubDelta: number | null;
  cnyRubDelta: number | null;
};
/** Спред при конвертации между ₽ и $ (как у банковских операций) */
const FX_SPREAD = 0.005;

function randomId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Автопополнение копилки: legacy = каждые N дней; иначе расписание по датам. */
function buildPiggyAutoTopUp(
  currency: 'RUB' | 'USD',
  raw: {
    enabled: boolean;
    amount: number;
    frequency?: AutoTopUpFrequency;
    periodDays?: number;
    dayOfWeek?: number;
    dayOfMonth?: number;
    secondDayOfMonth?: number;
  },
  lastTopUpIso: string | undefined,
  openedAtIso: string
): SavingsAutoTopUp | undefined {
  if (!raw?.enabled || !Number.isFinite(raw.amount) || raw.amount <= 0) return undefined;
  const dec = currency === 'RUB' ? 2 : 4;
  const amount = roundMoney(raw.amount, dec);
  const freq: AutoTopUpFrequency = raw.frequency ?? 'legacy_period';

  if (freq === 'legacy_period') {
    const pd = raw.periodDays != null && raw.periodDays > 0 ? Math.floor(raw.periodDays) : 0;
    if (pd <= 0) return undefined;
    return {
      enabled: true,
      amount,
      frequency: 'legacy_period',
      periodDays: pd,
      lastTopUpAt: lastTopUpIso ?? openedAtIso,
    };
  }

  const anchor = lastTopUpIso;
  if (freq === 'weekly') {
    const dow = raw.dayOfWeek != null && raw.dayOfWeek >= 1 && raw.dayOfWeek <= 7 ? raw.dayOfWeek : 1;
    return { enabled: true, amount, frequency: 'weekly', dayOfWeek: dow, lastTopUpAt: anchor };
  }
  if (freq === 'monthly') {
    const dm = Math.min(28, Math.max(1, Math.floor(raw.dayOfMonth ?? 1)));
    return { enabled: true, amount, frequency: 'monthly', dayOfMonth: dm, lastTopUpAt: anchor };
  }
  if (freq === 'twice_monthly') {
    const d1 = Math.min(28, Math.max(1, Math.floor(raw.dayOfMonth ?? 1)));
    let d2 = Math.min(28, Math.max(1, Math.floor(raw.secondDayOfMonth ?? 15)));
    if (d2 === d1) d2 = d1 < 28 ? d1 + 1 : 1;
    return {
      enabled: true,
      amount,
      frequency: 'twice_monthly',
      dayOfMonth: d1,
      secondDayOfMonth: d2,
      lastTopUpAt: anchor,
    };
  }
  return undefined;
}

type PersistShape = {
  rub: number;
  usd: number;
  /** USDT на отдельном счёте для сделок с криптовалютой (пополнение из «Финансы» → «Кошелёк» → кошелёк криптовалюты) */
  usdtCrypto?: number;
  holdings: Holding[];
  transactions: Transaction[];
  savings: SavingsAccount[];
  savingsLedger?: SavingsLedgerEntry[];
  limitOrders?: LimitOrder[];
  dividendLastAccrualDay?: string;
};

function isPersistShape(v: unknown): v is PersistShape {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.rub === 'number' &&
    typeof o.usd === 'number' &&
    Array.isArray(o.holdings) &&
    Array.isArray(o.transactions)
  );
}

interface PortfolioValue {
  /** Стоимость позиций по последним ценам */
  positionsValue: number;
  /** Себестоимость позиций (средняя цена входа) */
  costBasis: number;
  /** Нереализованный P&L */
  unrealizedPnl: number;
  /** P&L к себестоимости, % */
  unrealizedPnlPercent: number;
  /** Свободные средства в валюте отображения */
  cashFree: number;
  /** Сумма: свободные + позиции */
  totalEquity: number;
}

interface Ctx {
  rub: number;
  usd: number;
  /** USDT для рынка криптовалюты (1:1 к $ в интерфейсе) */
  usdtCrypto: number;
  holdings: Holding[];
  transactions: Transaction[];
  savings: SavingsAccount[];
  savingsLedger: SavingsLedgerEntry[];
  usdRub: number | null;
  eurRub: number | null;
  cnyRub: number | null;
  /** Дата дневного курса ЦБ (DD.MM.YYYY) */
  cbrRateDate: string | null;
  /** К предыдущему торговому дню ЦБ (если сохранён снимок) */
  fxDayChange: FxDayChange | null;
  lastPrices: Record<string, number>;
  /** ▲▼ к цене за выбранный период (1 мин … 1 день), см. настройку в чипах */
  quoteTrend: Record<string, 'up' | 'down' | 'flat'>;
  /** Изменение к базе (биржа/кэш), % — по последнему опросу fetchQuote */
  quoteChangePct: Record<string, number>;
  /** Ключи с котировкой из кэша (сеть недоступна) */
  quoteStale: Record<string, boolean>;
  /** Последнее обновление котировок позиций: число сбоев сети и всего тикеров */
  quoteRefreshMeta: { at: number; failures: number; total: number } | null;
  refreshFx: () => Promise<void>;
  refreshLastPrices: () => Promise<void>;
  /** Подтянуть котировки по списку инструментов и объединить с lastPrices (для стратегий без позиций в портфеле). */
  mergeQuotesForInstruments: (instruments: { market: Market; symbol: string }[]) => Promise<void>;
  deposit: (currency: 'RUB' | 'USD', amount: number) => void;
  /** Зачислить USDT на счёт криптовалюты (пополнение с кошелька на экране «Кошелёк») */
  depositUsdtCrypto: (amount: number) => void;
  withdraw: (
    currency: 'RUB' | 'USD',
    amount: number
  ) => { ok: true } | { ok: false; error: string };
  /** Потратить ₽ с рублёвого счёта, зачислить $ на долларовый (курс ЦБ − спред) */
  convertRubToUsd: (rubAmount: number) => { ok: true } | { ok: false; error: string };
  /** Потратить $ с долларового счёта, зачислить ₽ на рублёвый (курс ЦБ − спред) */
  convertUsdToRub: (usdAmount: number) => { ok: true } | { ok: false; error: string };
  addCashTransaction: (
    tx: Omit<CashTransaction, 'id' | 'at'> & { id?: string }
  ) => string;
  updateCashTransaction: (id: string, patch: Partial<CashTransaction>) => void;
  cancelPendingWithdraw: (txId: string) => void;
  executeTrade: (input: {
    side: TradeSide;
    market: Market;
    symbol: string;
    displaySymbol: string;
    name: string;
    quantity: number;
    executedPrice: number;
    orderMode: 'market' | 'limit';
    limitPrice?: number;
  }) => { ok: true; executedPrice: number } | { ok: false; error: string };
  createSavings: (input: {
    title: string;
    currency: 'RUB' | 'USD';
    principal: number;
    kind: SavingsKind;
    /** Для накопительного счёта — программа банка (ставка по остатку) */
    programId?: string;
    /** Устар.: только если нет programId */
    annualRatePercent?: number;
    autoTopUp?: {
      enabled: boolean;
      amount: number;
      frequency?: AutoTopUpFrequency;
      periodDays?: number;
      dayOfWeek?: number;
      dayOfMonth?: number;
      secondDayOfMonth?: number;
    };
    /** Цель в валюте счёта */
    goalTarget?: number;
  }) => void;
  /** Пополнить открытый счёт с брокерского счёта */
  topUpSavings: (id: string, amount: number) => { ok: true } | { ok: false; error: string };
  /** Закрыть и вернуть деньги на брокерский счёт (как закрытие вклада) */
  closeSavingsAccount: (id: string) => { ok: true } | { ok: false; error: string };
  /** Частично вернуть на брокерский счёт; при полном выводе счёт закрывается */
  withdrawSavings: (id: string, amount: number) => { ok: true } | { ok: false; error: string };
  /** Переименование, цель, автопополнение (копилка) */
  updateSavingsAccount: (
    id: string,
    patch: {
      title?: string;
      goalTarget?: number | null;
      autoTopUp?: SavingsAutoTopUp | null;
    }
  ) => { ok: true } | { ok: false; error: string };
  accrueSavings: () => void;
  portfolioInDisplay: PortfolioValue;
  limitOrders: LimitOrder[];
  addLimitOrder: (input: Omit<LimitOrder, 'id' | 'createdAt'>) => { ok: true } | { ok: false; error: string };
  cancelLimitOrder: (id: string) => void;
  /** Вернуть суммы на брокерских счетах как при первом запуске (позиции и накопления не трогаем). */
  restoreBrokerStarterBalances: () => void;
  /** Полный сброс демо-портфеля: стартовый кэш + пустые позиции, сделки, накопления, заявки. */
  resetEntireDemoPortfolio: () => void;
  /** Импорт состояния портфеля из бэкапа (без перезапуска) */
  importPortfolioState: (raw: unknown) => { ok: true } | { ok: false; error: string };
}

const PortfolioContext = createContext<Ctx | null>(null);

function randomCounterpartyUserId(): string {
  let s = 'U-';
  for (let i = 0; i < 8; i++) {
    s += Math.floor(Math.random() * 16).toString(16);
  }
  return s;
}

function slippageMeanPct(market: Market, orderMode: 'market' | 'limit'): number {
  // Модель проскальзывания (в долях 1.0 = 100%).
  // Подбираем так, чтобы различия ощущались, но не ломали UX из-за нехватки средств.
  if (orderMode === 'market') {
    switch (market) {
      case 'moex':
        return 0.0010;
      case 'global':
        return 0.0012;
      case 'bonds':
        return 0.0015;
      case 'futures':
        return 0.0020;
      case 'funds':
        return 0.0013;
      case 'crypto':
        return 0.0025;
      case 'metals':
        return 0.0012;
    }
  }

  switch (market) {
    case 'moex':
      return 0.0005;
    case 'global':
      return 0.0007;
    case 'bonds':
      return 0.0008;
    case 'futures':
      return 0.0012;
    case 'funds':
      return 0.0007;
    case 'crypto':
      return 0.0015;
    case 'metals':
      return 0.0009;
  }
}

function applyExecutionPrice(
  basePrice: number,
  side: TradeSide,
  market: Market,
  orderMode: 'market' | 'limit',
  limitPrice?: number
): number {
  const mean = slippageMeanPct(market, orderMode);
  const pct = mean * (0.5 + Math.random()); // 0.5..1.5 от среднего
  const slipped = side === 'buy' ? basePrice * (1 + pct) : basePrice * (1 - pct);

  if (orderMode === 'limit' && limitPrice != null && Number.isFinite(limitPrice) && limitPrice > 0) {
    // Для limit order соблюдаем условие заявки:
    // buy: реальная цена не должна быть выше limitPrice
    // sell: реальная цена не должна быть ниже limitPrice
    if (side === 'buy') return Math.min(slipped, limitPrice);
    return Math.max(slipped, limitPrice);
  }

  return slipped;
}

/** Сводка портфеля в ₽: рубли + доллары по курсу ЦБ. */
function toRubEquivalent(amountRub: number, amountUsd: number, usdRubRate: number): number {
  return roundMoney(amountRub + amountUsd * usdRubRate, 2);
}

/** Сводка в $: доллары + рубли по курсу ЦБ. */
function toUsdEquivalent(amountRub: number, amountUsd: number, usdRubRate: number): number {
  if (usdRubRate <= 0) return roundMoney(amountUsd, 2);
  return roundMoney(amountRub / usdRubRate + amountUsd, 2);
}

export function PortfolioProvider({ children }: { children: React.ReactNode }) {
  const { showTradeSuccess } = useAppToast();
  const { quoteChangeIntervalMinutes, portfolioDisplayCurrency } = usePrefs();
  const [rub, setRub] = useState(0);
  const [usd, setUsd] = useState(0);
  const [usdtCrypto, setUsdtCrypto] = useState(0);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [savings, setSavings] = useState<SavingsAccount[]>([]);
  const [savingsLedger, setSavingsLedger] = useState<SavingsLedgerEntry[]>([]);
  const [usdRub, setUsdRub] = useState<number | null>(null);
  const [eurRub, setEurRub] = useState<number | null>(null);
  const [cnyRub, setCnyRub] = useState<number | null>(null);
  const [cbrRateDate, setCbrRateDate] = useState<string | null>(null);
  const [fxDayChange, setFxDayChange] = useState<FxDayChange | null>(null);
  const [lastPrices, setLastPrices] = useState<Record<string, number>>({});
  const [quoteTrend, setQuoteTrend] = useState<Record<string, 'up' | 'down' | 'flat'>>({});
  const [quoteChangePct, setQuoteChangePct] = useState<Record<string, number>>({});
  const [quoteStale, setQuoteStale] = useState<Record<string, boolean>>({});
  const [limitOrders, setLimitOrders] = useState<LimitOrder[]>([]);
  const [dividendLastAccrualDay, setDividendLastAccrualDay] = useState('');
  const [quoteRefreshMeta, setQuoteRefreshMeta] = useState<{ at: number; failures: number; total: number } | null>(
    null
  );
  const [hydrated, setHydrated] = useState(false);
  const balancesRef = useRef({ rub: 0, usd: 0, usdtCrypto: 0 });
  const transactionsRef = useRef<Transaction[]>([]);
  const withdrawTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  /** История цен по опросам (~1 мин) для ▲▼ за выбранный интервал */
  const quoteHistoryRef = useRef<Record<string, QuoteHistoryPoint[]>>({});
  const refreshLastPricesRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    balancesRef.current = { rub, usd, usdtCrypto };
  }, [rub, usd, usdtCrypto]);

  useEffect(() => {
    transactionsRef.current = transactions;
  }, [transactions]);

  const hydrate = useCallback(async () => {
    try {
      const [raw, quotesRaw] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEY),
        AsyncStorage.getItem(QUOTE_CACHE_KEY),
      ]);
      if (quotesRaw) {
        try {
          const qc = JSON.parse(quotesRaw) as { prices?: Record<string, number> };
          if (qc.prices && typeof qc.prices === 'object') setLastPrices(qc.prices);
        } catch {
          /* ignore */
        }
      }
      if (!raw) {
        setRub(DEMO_START_RUB);
        setUsd(DEMO_START_USD);
        setUsdtCrypto(0);
        setHydrated(true);
        return;
      }
      const p = JSON.parse(raw) as PersistShape;
      setRub(p.rub ?? 0);
      setUsd(p.usd ?? 0);
      setUsdtCrypto(p.usdtCrypto ?? 0);
      setHoldings(p.holdings ?? []);
      setTransactions(p.transactions ?? []);
      setSavings((p.savings ?? []).map(migrateSavingsAccount));
      setSavingsLedger(Array.isArray(p.savingsLedger) ? p.savingsLedger : []);
      setLimitOrders(p.limitOrders ?? []);
      setDividendLastAccrualDay(p.dividendLastAccrualDay ?? '');
    } catch {
      setRub(DEMO_START_RUB);
      setUsd(DEMO_START_USD);
      setUsdtCrypto(0);
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const persist = useCallback(async () => {
    const payload: PersistShape = {
      rub,
      usd,
      usdtCrypto,
      holdings,
      transactions,
      savings,
      savingsLedger,
      limitOrders,
      dividendLastAccrualDay,
    };
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }, [rub, usd, usdtCrypto, holdings, transactions, savings, savingsLedger, limitOrders, dividendLastAccrualDay]);

  useEffect(() => {
    void persist();
  }, [persist, rub, usd, usdtCrypto, holdings, transactions, savings, savingsLedger, limitOrders, dividendLastAccrualDay]);

  const refreshFx = useCallback(async () => {
    try {
      let prevRaw: string | null = null;
      try {
        prevRaw = await AsyncStorage.getItem(FX_SNAPSHOT_KEY);
      } catch {
        /* ignore */
      }
      let prev: { usdRub: number; eurRub: number; cnyRub: number; date: string } | null = null;
      if (prevRaw) {
        try {
          const p = JSON.parse(prevRaw) as Record<string, unknown>;
          if (
            typeof p.usdRub === 'number' &&
            typeof p.eurRub === 'number' &&
            typeof p.cnyRub === 'number' &&
            typeof p.date === 'string'
          ) {
            prev = { usdRub: p.usdRub, eurRub: p.eurRub, cnyRub: p.cnyRub, date: p.date };
          }
        } catch {
          /* ignore */
        }
      }

      const r = await fetchCbrDailyRates();
      setUsdRub(r.usdRub);
      setEurRub(r.eurRub);
      setCnyRub(r.cnyRub);
      setCbrRateDate(r.date || null);

      if (prev && r.date) {
        if (prev.date !== r.date) {
          setFxDayChange({
            usdRubDelta: roundMoney(r.usdRub - prev.usdRub, 2),
            eurRubDelta: roundMoney(r.eurRub - prev.eurRub, 2),
            cnyRubDelta: roundMoney(r.cnyRub - prev.cnyRub, 4),
          });
        } else {
          setFxDayChange({
            usdRubDelta: 0,
            eurRubDelta: 0,
            cnyRubDelta: 0,
          });
        }
      } else {
        // На первом получении у нас ещё нет «предыдущего» снимка,
        // но чтобы на UI не было «—», считаем что изменения нулевые.
        setFxDayChange({
          usdRubDelta: 0,
          eurRubDelta: 0,
          cnyRubDelta: 0,
        });
      }

      await AsyncStorage.setItem(
        FX_SNAPSHOT_KEY,
        JSON.stringify({
          usdRub: r.usdRub,
          eurRub: r.eurRub,
          cnyRub: r.cnyRub,
          date: r.date,
        })
      );
    } catch {
      /* оставляем последние значения */
    }
  }, []);

  useEffect(() => {
    // Обновляем курсы периодически, чтобы пользователь видел изменения «в реальном времени».
    void refreshFx();
    const id = setInterval(() => {
      void refreshFx();
    }, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [refreshFx]);

  /** Убрать историю/тренд по ключам, которых больше нет в портфеле и избранном */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const watchlist = await loadWatchlistFromStorage();
      if (cancelled) return;
      const keep = new Set<string>();
      for (const h of holdings) keep.add(h.key);
      for (const w of watchlist) keep.add(holdingKey(w.market, w.symbol));
      removeQuoteHistoryKeys(quoteHistoryRef.current, keep);
      setQuoteTrend((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const k of Object.keys(next)) {
          if (!keep.has(k)) {
            delete next[k];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [holdings]);

  const refreshLastPrices = useCallback(async () => {
    const watchlist = await loadWatchlistFromStorage();
    const holdingKeySet = new Set(holdings.map((h) => h.key));

    type FetchRow = { market: Market; symbol: string; key: string; isHolding: boolean };
    const toFetch: FetchRow[] = [];
    for (const h of holdings) {
      toFetch.push({ market: h.market, symbol: h.symbol, key: h.key, isHolding: true });
    }
    for (const w of watchlist) {
      const k = holdingKey(w.market, w.symbol);
      if (!holdingKeySet.has(k)) {
        toFetch.push({ market: w.market, symbol: w.symbol, key: k, isHolding: false });
      }
    }

    if (toFetch.length === 0) {
      setLastPrices({});
      setQuoteTrend({});
      setQuoteChangePct({});
      setQuoteStale({});
      quoteHistoryRef.current = {};
      setQuoteRefreshMeta(null);
      return;
    }

    const maxConcurrent = 5;
    type Entry = {
      key: string;
      price: number;
      name: string;
      failed?: boolean;
      changePct?: number;
      stale?: boolean;
      isHolding: boolean;
    };
    const entries: Entry[] = new Array(toFetch.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < toFetch.length) {
        const i = cursor++;
        const t = toFetch[i]!;
        try {
          const q = await fetchQuote(t.market, t.symbol);
          entries[i] = {
            key: t.key,
            price: q.price,
            name: q.name,
            changePct: q.changePct,
            stale: q.isStale,
            isHolding: t.isHolding,
          };
        } catch {
          const h = holdings.find((x) => x.key === t.key);
          entries[i] = {
            key: t.key,
            price: h ? h.avgCost : NaN,
            name: h?.name ?? '',
            failed: true,
            isHolding: t.isHolding,
          };
        }
      }
    };
    const workersCount = Math.min(maxConcurrent, toFetch.length);
    await Promise.all(Array.from({ length: workersCount }, () => worker()));

    const now = Date.now();
    const map: Record<string, number> = {};
    const chg: Record<string, number> = {};
    const stl: Record<string, boolean> = {};
    const keep = new Set(toFetch.map((t) => t.key));

    const entryByKey = new Map<string, Entry>();
    for (const e of entries) {
      if (e) entryByKey.set(e.key, e);
    }

    for (const e of entries) {
      if (!e || !Number.isFinite(e.price)) continue;
      map[e.key] = e.price;
      if (e.changePct != null && Number.isFinite(e.changePct)) chg[e.key] = e.changePct;
      if (e.stale) stl[e.key] = true;
      pushQuoteHistory(quoteHistoryRef.current, e.key, e.price, now);
    }
    removeQuoteHistoryKeys(quoteHistoryRef.current, keep);

    setLastPrices(map);
    setQuoteChangePct(chg);
    setQuoteStale(stl);
    void AsyncStorage.setItem(QUOTE_CACHE_KEY, JSON.stringify({ at: Date.now(), prices: map }));

    const failures = entries.filter((e) => e?.failed).length;
    setQuoteRefreshMeta({ at: Date.now(), failures, total: toFetch.length });
    void evaluatePriceAlerts(map, (msg) => {
      void notifyPriceAlert(msg);
    });

    setHoldings((prev) => {
      let changed = false;
      const next = prev.map((h) => {
        const found = entryByKey.get(h.key);
        if (!found || !found.isHolding) return h;
        const hasName = typeof h.name === 'string' && h.name.trim().length > 0;
        if (hasName) return h;
        changed = true;
        return { ...h, name: found.name || h.displaySymbol };
      });
      return changed ? next : prev;
    });
  }, [holdings, quoteChangeIntervalMinutes]);
  refreshLastPricesRef.current = refreshLastPrices;

  const mergeQuotesForInstruments = useCallback(async (instruments: { market: Market; symbol: string }[]) => {
    if (instruments.length === 0) return;
    const uniq = new Map<string, { market: Market; symbol: string }>();
    for (const i of instruments) {
      uniq.set(holdingKey(i.market, i.symbol), i);
    }
    const list = [...uniq.values()];
    const maxConcurrent = 5;
    let cursor = 0;
    const results: { key: string; price: number; changePct?: number; stale?: boolean }[] = [];
    const worker = async () => {
      while (cursor < list.length) {
        const idx = cursor++;
        const i = list[idx]!;
        try {
          const q = await fetchQuote(i.market, i.symbol);
          if (Number.isFinite(q.price) && q.price > 0) {
            results.push({
              key: holdingKey(i.market, i.symbol),
              price: q.price,
              changePct: q.changePct,
              stale: q.isStale,
            });
          }
        } catch {
          /* сеть / тикер */
        }
      }
    };
    const workersCount = Math.min(maxConcurrent, list.length);
    await Promise.all(Array.from({ length: workersCount }, () => worker()));
    if (results.length === 0) return;
    const now = Date.now();
    setLastPrices((prev) => {
      const next = { ...prev };
      for (const r of results) {
        next[r.key] = r.price;
        pushQuoteHistory(quoteHistoryRef.current, r.key, r.price, now);
      }
      void AsyncStorage.setItem(QUOTE_CACHE_KEY, JSON.stringify({ at: Date.now(), prices: next }));
      return next;
    });
    setQuoteChangePct((prev) => {
      const n = { ...prev };
      for (const r of results) {
        if (r.changePct != null && Number.isFinite(r.changePct)) n[r.key] = r.changePct;
        else delete n[r.key];
      }
      return n;
    });
    setQuoteStale((prev) => {
      const n = { ...prev };
      for (const r of results) {
        if (r.stale) n[r.key] = true;
        else delete n[r.key];
      }
      return n;
    });
  }, []);

  useEffect(() => {
    if (Object.keys(lastPrices).length === 0) {
      setQuoteTrend({});
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      void (async () => {
        const merged = await buildQuoteTrendMap(
          lastPrices,
          quoteHistoryRef.current,
          quoteChangeIntervalMinutes,
          (key) => {
            const h = holdings.find((x) => x.key === key);
            if (h) return { market: h.market, symbol: h.symbol };
            return parseHoldingKey(key) ?? undefined;
          }
        );
        if (!cancelled) setQuoteTrend(merged);
      })();
    }, 380);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [quoteChangeIntervalMinutes, lastPrices, holdings]);

  /** Котировки портфеля + избранного раз в ~1.5 мин после гидрации */
  useEffect(() => {
    if (!hydrated) return;
    const id = setInterval(() => {
      void refreshLastPrices();
    }, 90_000);
    return () => clearInterval(id);
  }, [hydrated, refreshLastPrices]);

  useEffect(() => {
    if (!hydrated) return;
    void refreshLastPricesRef.current();
  }, [hydrated, holdings.length]);

  const deposit = useCallback((currency: 'RUB' | 'USD', amount: number) => {
    if (amount <= 0 || !Number.isFinite(amount)) return;
    if (currency === 'RUB') setRub((x) => roundMoney(x + amount, 2));
    else setUsd((x) => roundMoney(x + amount, 4));
  }, []);

  const depositUsdtCrypto = useCallback((amount: number) => {
    if (amount <= 0 || !Number.isFinite(amount)) return;
    setUsdtCrypto((x) => roundMoney(x + amount, 4));
  }, []);

  const withdraw = useCallback(
    (currency: 'RUB' | 'USD', amount: number) => {
      if (amount <= 0 || !Number.isFinite(amount)) return { ok: false as const, error: 'Некорректная сумма' };
      if (currency === 'RUB') {
        if (rub < amount) return { ok: false as const, error: 'Недостаточно средств на рублёвом счёте' };
        setRub((x) => roundMoney(x - amount, 2));
        return { ok: true as const };
      }
      if (usd < amount) return { ok: false as const, error: 'Недостаточно средств на долларовом счёте' };
      setUsd((x) => roundMoney(x - amount, 4));
      return { ok: true as const };
    },
    [rub, usd]
  );

  const convertRubToUsd = useCallback(
    (rubAmount: number): { ok: true } | { ok: false; error: string } => {
      if (usdRub == null || !Number.isFinite(usdRub) || usdRub <= 0) {
        return { ok: false, error: 'Курс ЦБ недоступен. Обновите курс.' };
      }
      if (rubAmount <= 0 || !Number.isFinite(rubAmount)) {
        return { ok: false, error: 'Некорректная сумма' };
      }
      if (rub < rubAmount) {
        return { ok: false, error: 'Недостаточно средств на рублёвом счёте' };
      }
      const afterSpread = rubAmount * (1 - FX_SPREAD);
      const usdGet = roundMoney(afterSpread / usdRub, 4);
      if (usdGet <= 0) {
        return { ok: false, error: 'Сумма слишком мала для обмена' };
      }
      setRub((x) => roundMoney(x - rubAmount, 2));
      setUsd((x) => roundMoney(x + usdGet, 4));
      const full: FxConversionTransaction = {
        id: randomId(),
        at: new Date().toISOString(),
        kind: 'fx',
        direction: 'rub_to_usd',
        rubLeg: rubAmount,
        usdLeg: usdGet,
        rate: usdRub,
      };
      setTransactions((t) => [full, ...t]);
      return { ok: true };
    },
    [rub, usdRub]
  );

  const convertUsdToRub = useCallback(
    (usdAmount: number): { ok: true } | { ok: false; error: string } => {
      if (usdRub == null || !Number.isFinite(usdRub) || usdRub <= 0) {
        return { ok: false, error: 'Курс ЦБ недоступен. Обновите курс.' };
      }
      if (usdAmount <= 0 || !Number.isFinite(usdAmount)) {
        return { ok: false, error: 'Некорректная сумма' };
      }
      if (usd < usdAmount) {
        return { ok: false, error: 'Недостаточно средств на долларовом счёте' };
      }
      const afterSpread = usdAmount * (1 - FX_SPREAD);
      const rubGet = roundMoney(afterSpread * usdRub, 2);
      if (rubGet <= 0) {
        return { ok: false, error: 'Сумма слишком мала для обмена' };
      }
      setUsd((x) => roundMoney(x - usdAmount, 4));
      setRub((x) => roundMoney(x + rubGet, 2));
      const full: FxConversionTransaction = {
        id: randomId(),
        at: new Date().toISOString(),
        kind: 'fx',
        direction: 'usd_to_rub',
        rubLeg: rubGet,
        usdLeg: usdAmount,
        rate: usdRub,
      };
      setTransactions((t) => [full, ...t]);
      return { ok: true };
    },
    [usd, usdRub]
  );

  const updateCashTransaction = useCallback((id: string, patch: Partial<CashTransaction>) => {
    setTransactions((prev) =>
      prev.map((x) => {
        if (!isCashTransaction(x) || x.id !== id) return x;
        return { ...x, ...patch };
      })
    );
  }, []);

  const addCashTransaction = useCallback((tx: Omit<CashTransaction, 'id' | 'at'> & { id?: string }) => {
    const id = tx.id ?? randomId();
    const full: CashTransaction = {
      op: tx.op,
      status: tx.status,
      cardId: tx.cardId,
      cardBrand: tx.cardBrand,
      cardLast4: tx.cardLast4,
      currency: tx.currency,
      amount: tx.amount,
      commission: tx.commission ?? 0,
      processEndsAt: tx.processEndsAt,
      durationMs: tx.durationMs,
      completedAt: tx.completedAt,
      brokerLeg: tx.brokerLeg,
      id,
      at: new Date().toISOString(),
    };
    setTransactions((t) => [full, ...t]);
    return id;
  }, []);

  const completeScheduledWithdraw = useCallback(
    (txId: string) => {
      const raw = transactionsRef.current.find((t) => isCashTransaction(t) && t.id === txId);
      const tx = raw as CashTransaction | undefined;
      if (!tx || tx.op !== 'withdraw' || tx.status !== 'pending') return;

      const commission = tx.commission ?? 0;
      const totalOut = roundMoney(tx.amount + commission, tx.currency === 'RUB' ? 2 : 4);
      const { rub: r, usd: u } = balancesRef.current;

      if (tx.currency === 'RUB') {
        if (r < totalOut) {
          updateCashTransaction(txId, { status: 'failed' });
          return;
        }
        setRub((x) => roundMoney(x - totalOut, 2));
      } else {
        const fromUsdt = tx.brokerLeg === 'usdt_crypto';
        if (fromUsdt) {
          const uc = balancesRef.current.usdtCrypto;
          if (uc < totalOut) {
            updateCashTransaction(txId, { status: 'failed' });
            return;
          }
          setUsdtCrypto((x) => roundMoney(x - totalOut, 4));
        } else {
          if (u < totalOut) {
            updateCashTransaction(txId, { status: 'failed' });
            return;
          }
          setUsd((x) => roundMoney(x - totalOut, 4));
        }
      }
      updateCashTransaction(txId, {
        status: 'completed',
        processEndsAt: undefined,
        completedAt: new Date().toISOString(),
      });
    },
    [updateCashTransaction]
  );

  const scheduleWithdrawCompletion = useCallback(
    (txId: string, delayMs: number) => {
      const existing = withdrawTimersRef.current.get(txId);
      if (existing) clearTimeout(existing);
      const t = setTimeout(() => {
        withdrawTimersRef.current.delete(txId);
        completeScheduledWithdraw(txId);
      }, delayMs);
      withdrawTimersRef.current.set(txId, t);
    },
    [completeScheduledWithdraw]
  );

  const cancelPendingWithdraw = useCallback(
    (txId: string) => {
      const existing = withdrawTimersRef.current.get(txId);
      if (existing) clearTimeout(existing);
      withdrawTimersRef.current.delete(txId);
      updateCashTransaction(txId, { status: 'cancelled', processEndsAt: undefined, durationMs: undefined });
    },
    [updateCashTransaction]
  );

  useEffect(() => {
    return () => {
      withdrawTimersRef.current.forEach((h) => clearTimeout(h));
      withdrawTimersRef.current.clear();
    };
  }, []);

  /** Восстановление таймеров и планирование выводов в ожидании */
  useEffect(() => {
    for (const tx of transactions) {
      if (!isCashTransaction(tx) || tx.op !== 'withdraw' || tx.status !== 'pending' || !tx.processEndsAt) continue;
      if (withdrawTimersRef.current.has(tx.id)) continue;
      const left = Math.max(0, new Date(tx.processEndsAt).getTime() - Date.now());
      scheduleWithdrawCompletion(tx.id, left);
    }
  }, [transactions, scheduleWithdrawCompletion]);

  const executeTrade = useCallback(
    (
      input: {
        side: TradeSide;
        market: Market;
        symbol: string;
        displaySymbol: string;
        name: string;
        quantity: number;
        executedPrice: number;
        orderMode: 'market' | 'limit';
        limitPrice?: number;
      }
    ): { ok: true; executedPrice: number } | { ok: false; error: string } => {
      const { side, market, symbol, displaySymbol, name, quantity, executedPrice, orderMode, limitPrice } = input;
      if (quantity <= 0 || !Number.isFinite(quantity) || !Number.isFinite(executedPrice)) {
        return { ok: false, error: 'Некорректные параметры сделки' };
      }

      const appliedExecutedPrice = applyExecutionPrice(executedPrice, side, market, orderMode, limitPrice);
      const settlement: 'RUB' | 'USD' = isRubSettlementMarket(market) ? 'RUB' : 'USD';
      const key = holdingKey(market, symbol);
      const gross = roundMoney(quantity * appliedExecutedPrice, settlement === 'RUB' ? 2 : 6);
      const comm = commissionAmount(gross, settlement);

      if (side === 'buy') {
        const need = roundMoney(gross + comm, settlement === 'RUB' ? 2 : 6);
        if (settlement === 'RUB') {
          if (rub < need) return { ok: false, error: 'Недостаточно средств на рублёвом счёте' };
          setRub((x) => roundMoney(x - need, 2));
        } else if (market === 'crypto') {
          const fromUsdt = Math.min(usdtCrypto, need);
          const rest = roundMoney(need - fromUsdt, 6);
          if (fromUsdt + usd < need) {
            return {
              ok: false,
              error: 'Недостаточно USDT на счёте криптовалюты и средств на долларовом счёте',
            };
          }
          if (fromUsdt > 0) setUsdtCrypto((x) => roundMoney(x - fromUsdt, 4));
          if (rest > 0) setUsd((x) => roundMoney(x - rest, 4));
        } else {
          if (usd < need) return { ok: false, error: 'Недостаточно средств на долларовом счёте' };
          setUsd((x) => roundMoney(x - need, 4));
        }
      } else {
        const h = holdings.find((x) => x.key === key);
        if (!h || h.quantity < quantity) {
          return { ok: false, error: 'Недостаточно бумаг в портфеле' };
        }
        const credit = roundMoney(gross - comm, settlement === 'RUB' ? 2 : 6);
        if (credit < 0) return { ok: false, error: 'Сумма сделки меньше комиссии' };
        if (settlement === 'RUB') setRub((x) => roundMoney(x + credit, 2));
        else if (market === 'crypto') setUsdtCrypto((x) => roundMoney(x + credit, 4));
        else setUsd((x) => roundMoney(x + credit, 4));
      }

      setHoldings((prev) => {
        const list = [...prev];
        const idx = list.findIndex((x) => x.key === key);
        if (side === 'buy') {
          if (idx === -1) {
            list.push({
              key,
              symbol: symbol.toUpperCase(),
              displaySymbol,
              market,
              name,
              quantity,
              avgCost: appliedExecutedPrice,
              settlement,
            });
          } else {
            const cur = list[idx];
            const newQty = cur.quantity + quantity;
            const newAvg = roundMoney(
              (cur.quantity * cur.avgCost + quantity * appliedExecutedPrice) / newQty,
              settlement === 'RUB' ? 4 : 6
            );
            list[idx] = { ...cur, quantity: newQty, avgCost: newAvg, name: name || cur.name };
          }
        } else {
          const cur = list[idx];
          const newQty = cur.quantity - quantity;
          if (newQty <= 0) list.splice(idx, 1);
          else list[idx] = { ...cur, quantity: newQty };
        }
        return list;
      });

      const tx: StockTransaction = {
        id: randomId(),
        at: new Date().toISOString(),
        side,
        symbol: symbol.toUpperCase(),
        displaySymbol,
        market,
        quantity,
        executedPrice: appliedExecutedPrice,
        grossSettlement: gross,
        commission: comm,
        settlement,
        counterpartyUserId: randomCounterpartyUserId(),
      };
      setTransactions((t) => [tx, ...t]);
      setLastPrices((p) => {
        const next = { ...p, [key]: appliedExecutedPrice };
        pushQuoteHistory(quoteHistoryRef.current, key, appliedExecutedPrice, Date.now());
        return next;
      });
      return { ok: true, executedPrice: appliedExecutedPrice };
    },
    [holdings, rub, usd, usdtCrypto]
  );

  const addLimitOrder = useCallback(
    (input: Omit<LimitOrder, 'id' | 'createdAt'>): { ok: true } | { ok: false; error: string } => {
      if (input.quantity <= 0 || !Number.isFinite(input.quantity) || !Number.isFinite(input.limitPrice)) {
        return { ok: false, error: 'Некорректные параметры заявки' };
      }
      const full: LimitOrder = {
        ...input,
        id: randomId(),
        createdAt: new Date().toISOString(),
      };
      setLimitOrders((prev) => [...prev, full]);
      return { ok: true };
    },
    []
  );

  const cancelLimitOrder = useCallback(
    (id: string) => {
      setLimitOrders((prev) => {
        const o = prev.find((x) => x.id === id);
        if (o) {
          const settlement: 'RUB' | 'USD' = isRubSettlementMarket(o.market) ? 'RUB' : 'USD';
          const dec = settlement === 'RUB' ? 2 : 4;
          const ccy = settlement === 'RUB' ? '₽' : '$';
          const detail = formatLimitOrderToastDetail(o, 'cancelled');
          queueMicrotask(() => {
            showTradeSuccess({
              title: 'Лимитная заявка снята',
              subtitle: `${o.displaySymbol} · ${o.side === 'buy' ? 'Покупка' : 'Продажа'} ${o.quantity.toFixed(
                dec
              )} по лим. ${o.limitPrice.toFixed(dec)} ${ccy}`,
              detail,
              variant: 'limit_cancelled',
            });
          });
        }
        return prev.filter((x) => x.id !== id);
      });
    },
    [showTradeSuccess]
  );

  const restoreBrokerStarterBalances = useCallback(() => {
    setRub(DEMO_START_RUB);
    setUsd(DEMO_START_USD);
    setUsdtCrypto(0);
  }, []);

  const resetEntireDemoPortfolio = useCallback(() => {
    setRub(DEMO_START_RUB);
    setUsd(DEMO_START_USD);
    setUsdtCrypto(0);
    setHoldings([]);
    setTransactions([]);
    setSavings([]);
    setSavingsLedger([]);
    setLimitOrders([]);
    setDividendLastAccrualDay('');
  }, []);

  const importPortfolioState = useCallback((raw: unknown) => {
    if (!isPersistShape(raw)) return { ok: false as const, error: 'Неверный формат данных портфеля' };
    const p = raw;
    setRub(p.rub ?? 0);
    setUsd(p.usd ?? 0);
    setUsdtCrypto(p.usdtCrypto ?? 0);
    setHoldings(p.holdings ?? []);
    setTransactions(p.transactions ?? []);
    setSavings((p.savings ?? []).map(migrateSavingsAccount));
    setSavingsLedger(Array.isArray(p.savingsLedger) ? p.savingsLedger : []);
    setLimitOrders(p.limitOrders ?? []);
    setDividendLastAccrualDay(p.dividendLastAccrualDay ?? '');
    return { ok: true as const };
  }, []);

  /** Исполнение лимитных заявок при актуальной цене (очередь + частичное исполнение). */
  useEffect(() => {
    if (!hydrated) return;

    const maxOrdersPerTick = 3;
    const executable = limitOrders
      .filter((ord) => {
        const px = lastPrices[holdingKey(ord.market, ord.symbol)];
        if (px == null || !Number.isFinite(px)) return false;
        return ord.side === 'buy' ? px <= ord.limitPrice : px >= ord.limitPrice;
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(0, maxOrdersPerTick);

    if (executable.length === 0) return;

    const nextQuantityById: Record<string, number> = {};
    const executedAny: string[] = [];

    for (const o of executable) {
      const px = lastPrices[holdingKey(o.market, o.symbol)];
      if (px == null || !Number.isFinite(px)) continue;

      // Частичное заполнение заявки: 40%..100% от остатка.
      const ratio = 0.4 + Math.random() * 0.6;
      let filledQty = o.quantity * ratio;
      if (!Number.isFinite(filledQty) || filledQty <= 0) continue;
      // Убираем микродоли, чтобы заявки не зависали “хвостом”.
      if (filledQty < o.quantity * 0.2) filledQty = o.quantity;
      if (filledQty > o.quantity) filledQty = o.quantity;

      const res = executeTrade({
        side: o.side,
        market: o.market,
        symbol: o.symbol,
        displaySymbol: o.displaySymbol,
        name: o.name,
        quantity: filledQty,
        executedPrice: px,
        orderMode: 'limit',
        limitPrice: o.limitPrice,
      });

      if (!res.ok) continue;

      const remaining = o.quantity - filledQty;
      nextQuantityById[o.id] = remaining;
      executedAny.push(o.id);

      const settlement: 'RUB' | 'USD' = isRubSettlementMarket(o.market) ? 'RUB' : 'USD';
      const ccy = settlement === 'RUB' ? '₽' : '$';
      const priceStr = res.executedPrice.toFixed(settlement === 'RUB' ? 2 : 4);
      const isFull = remaining <= 0.0000001;
      const detail = formatLimitOrderToastDetail(o, isFull ? 'filled' : 'partial', {
        filledQty,
        executedPrice: res.executedPrice,
        remainingQty: isFull ? undefined : remaining,
      });

      showTradeSuccess({
        title: isFull ? 'Лимитная заявка исполнена' : 'Лимитная заявка частично исполнена',
        subtitle: `${o.side === 'buy' ? 'Покупка' : 'Продажа'} ${o.displaySymbol} · ${filledQty.toFixed(
          settlement === 'RUB' ? 3 : 3
        )} шт. по ${priceStr} ${ccy}`,
        detail,
        variant: isFull ? 'limit_filled' : 'limit_partial',
      });
    }

    if (executedAny.length === 0) return;

    setLimitOrders((prev) => {
      const ids = new Set(executedAny);
      return prev
        .filter((x) => {
          if (!ids.has(x.id)) return true;
          const remaining = nextQuantityById[x.id];
          return remaining != null && remaining > 0.0000001;
        })
        .map((x) => {
          if (!ids.has(x.id)) return x;
          const remaining = nextQuantityById[x.id]!;
          return { ...x, quantity: remaining };
        });
    });
  }, [hydrated, lastPrices, limitOrders, executeTrade, showTradeSuccess]);

  /** Начисление дивидендов/купонов раз в календарный день */
  useEffect(() => {
    if (!hydrated) return;
    const today = new Date().toISOString().slice(0, 10);
    if (dividendLastAccrualDay === today) return;
    if (holdings.length === 0) {
      setDividendLastAccrualDay(today);
      return;
    }
    let deltaRub = 0;
    let deltaUsd = 0;
    let deltaUsdtCrypto = 0;
    const txs: DividendTransaction[] = [];
    for (const h of holdings) {
      const px = lastPrices[h.key] ?? h.avgCost;
      const mtm = h.quantity * px;
      const amt = roundMoney(mtm * 0.0004, h.settlement === 'RUB' ? 2 : 4);
      if (amt < 0.01) continue;
      if (h.settlement === 'RUB') deltaRub += amt;
      else if (h.market === 'crypto') deltaUsdtCrypto += amt;
      else deltaUsd += amt;
      txs.push({
        id: randomId(),
        at: new Date().toISOString(),
        kind: 'dividend',
        symbol: h.symbol,
        displaySymbol: h.displaySymbol,
        market: h.market,
        amount: amt,
        settlement: h.settlement,
      });
    }
    if (txs.length === 0) {
      setDividendLastAccrualDay(today);
      return;
    }
    setRub((r) => roundMoney(r + deltaRub, 2));
    setUsd((u) => roundMoney(u + deltaUsd, 4));
    if (deltaUsdtCrypto > 0) setUsdtCrypto((u) => roundMoney(u + deltaUsdtCrypto, 4));
    setTransactions((t) => [...txs, ...t]);
    setDividendLastAccrualDay(today);
  }, [hydrated, holdings, lastPrices, dividendLastAccrualDay]);

  const createSavings = useCallback(
    (input: {
      title: string;
      currency: 'RUB' | 'USD';
      principal: number;
      kind: SavingsKind;
      programId?: string;
      annualRatePercent?: number;
      autoTopUp?: {
        enabled: boolean;
        amount: number;
        frequency?: AutoTopUpFrequency;
        periodDays?: number;
        dayOfWeek?: number;
        dayOfMonth?: number;
        secondDayOfMonth?: number;
      };
      goalTarget?: number;
    }) => {
      const { title, currency, principal, kind, autoTopUp } = input;
      if (principal <= 0) return;

      let annualRatePercent = 0;
      let programId: string | undefined;
      let programLabel: string | undefined;

      if (kind === 'deposit') {
        if (input.programId) {
          const gate = canOpenProgram(input.programId, principal);
          if (!gate.ok) return;
          const prog = getProgramById(input.programId);
          if (!prog || prog.currency !== currency) return;
          programId = input.programId;
          programLabel = prog.name;
          annualRatePercent = resolveAnnualRateForProgram(input.programId, principal);
        } else if (input.annualRatePercent != null) {
          annualRatePercent = input.annualRatePercent;
        } else {
          return;
        }
      }

      if (currency === 'RUB') {
        if (rub < principal) return;
        setRub((x) => roundMoney(x - principal, 2));
      } else {
        if (usd < principal) return;
        setUsd((x) => roundMoney(x - principal, 4));
      }
      const now = new Date().toISOString();
      const dec = currency === 'RUB' ? 2 : 4;
      const goalTarget =
        input.goalTarget != null && Number.isFinite(input.goalTarget) && input.goalTarget > 0
          ? roundMoney(input.goalTarget, dec)
          : undefined;
      const acc: SavingsAccount = {
        id: randomId(),
        kind,
        title: title.trim() || (kind === 'piggy' ? 'Копилка' : 'Накопительный счёт'),
        currency,
        principal,
        annualRatePercent,
        programId,
        programLabel,
        openedAt: now,
        lastAccruedAt: now,
        status: 'open',
        autoTopUp:
          kind === 'piggy' && autoTopUp
            ? buildPiggyAutoTopUp(currency, autoTopUp, undefined, now)
            : undefined,
        goalTarget,
      };
      setSavings((s) => [...s, acc]);
      setSavingsLedger((prev) => [
        {
          id: randomId(),
          at: now,
          savingsAccountId: acc.id,
          accountTitle: acc.title,
          kind: 'open',
          amount: principal,
          currency,
          balanceAfter: principal,
        },
        ...prev,
      ]);
    },
    [rub, usd]
  );

  const topUpSavings = useCallback(
    (id: string, amount: number): { ok: true } | { ok: false; error: string } => {
      if (amount <= 0 || !Number.isFinite(amount)) return { ok: false, error: 'Некорректная сумма' };
      const acc = savings.find((x) => x.id === id);
      if (!acc || acc.status !== 'open') return { ok: false, error: 'Счёт не найден или закрыт' };
      if (acc.currency === 'RUB') {
        if (rub < amount) return { ok: false, error: 'Недостаточно средств на рублёвом счёте' };
        setRub((x) => roundMoney(x - amount, 2));
      } else {
        if (usd < amount) return { ok: false, error: 'Недостаточно средств на долларовом счёте' };
        setUsd((x) => roundMoney(x - amount, 4));
      }
      const dec = acc.currency === 'RUB' ? 2 : 4;
      const newPrincipal = roundMoney(acc.principal + amount, dec);
      setSavings((list) =>
        list.map((a) =>
          a.id === id
            ? {
                ...a,
                principal: newPrincipal,
              }
            : a
        )
      );
      const now = new Date().toISOString();
      setSavingsLedger((prev) => [
        {
          id: randomId(),
          at: now,
          savingsAccountId: id,
          accountTitle: acc.title,
          kind: 'top_up',
          amount,
          currency: acc.currency,
          balanceAfter: newPrincipal,
        },
        ...prev,
      ]);
      return { ok: true };
    },
    [savings, rub, usd]
  );

  const withdrawSavings = useCallback(
    (id: string, amount: number): { ok: true } | { ok: false; error: string } => {
      if (amount <= 0 || !Number.isFinite(amount)) return { ok: false, error: 'Некорректная сумма' };
      const acc = savings.find((x) => x.id === id);
      if (!acc || acc.status !== 'open') return { ok: false, error: 'Счёт не найден или закрыт' };
      const dec = acc.currency === 'RUB' ? 2 : 4;
      const amt = roundMoney(amount, dec);
      if (amt > acc.principal) return { ok: false, error: 'Сумма больше остатка на счёте' };
      const newPrincipal = roundMoney(acc.principal - amt, dec);
      const principalBefore = acc.principal;
      const now = new Date().toISOString();
      if (acc.currency === 'RUB') setRub((x) => roundMoney(x + amt, 2));
      else setUsd((x) => roundMoney(x + amt, 4));
      const closing = newPrincipal <= 0;
      setSavings((list) =>
        list.map((a) => {
          if (a.id !== id) return a;
          if (closing) {
            return {
              ...a,
              status: 'closed' as const,
              principal: principalBefore,
              closedAt: now,
              autoTopUp: undefined,
            };
          }
          return { ...a, principal: newPrincipal };
        })
      );
      setSavingsLedger((prev) => [
        {
          id: randomId(),
          at: now,
          savingsAccountId: id,
          accountTitle: acc.title,
          kind: closing ? 'close' : 'withdraw',
          amount: closing ? principalBefore : amt,
          currency: acc.currency,
          balanceAfter: closing ? 0 : newPrincipal,
        },
        ...prev,
      ]);
      return { ok: true };
    },
    [savings]
  );

  const updateSavingsAccount = useCallback(
    (
      id: string,
      patch: { title?: string; goalTarget?: number | null; autoTopUp?: SavingsAutoTopUp | null }
    ): { ok: true } | { ok: false; error: string } => {
      const acc = savings.find((x) => x.id === id);
      if (!acc || acc.status !== 'open') return { ok: false, error: 'Счёт не найден или закрыт' };
      setSavings((list) =>
        list.map((a) => {
          if (a.id !== id) return a;
          let next: SavingsAccount = { ...a };
          if (patch.title !== undefined) {
            const t = patch.title.trim();
            if (t.length > 0) next.title = t;
          }
          if (patch.goalTarget !== undefined) {
            if (patch.goalTarget === null || patch.goalTarget <= 0) {
              const { goalTarget: _gt, ...rest } = next;
              next = rest as SavingsAccount;
            } else {
              const dec = next.currency === 'RUB' ? 2 : 4;
              next.goalTarget = roundMoney(patch.goalTarget, dec);
            }
          }
          if (patch.autoTopUp !== undefined && next.kind === 'piggy') {
            if (!patch.autoTopUp || !patch.autoTopUp.enabled) {
              next.autoTopUp = undefined;
            } else {
              next.autoTopUp = buildPiggyAutoTopUp(
                next.currency,
                {
                  enabled: patch.autoTopUp.enabled,
                  amount: patch.autoTopUp.amount,
                  frequency: patch.autoTopUp.frequency,
                  periodDays: patch.autoTopUp.periodDays,
                  dayOfWeek: patch.autoTopUp.dayOfWeek,
                  dayOfMonth: patch.autoTopUp.dayOfMonth,
                  secondDayOfMonth: patch.autoTopUp.secondDayOfMonth,
                },
                next.autoTopUp?.lastTopUpAt,
                next.openedAt
              );
            }
          }
          return next;
        })
      );
      return { ok: true };
    },
    [savings]
  );

  const closeSavingsAccount = useCallback(
    (id: string): { ok: true } | { ok: false; error: string } => {
      const acc = savings.find((x) => x.id === id);
      if (!acc || acc.status !== 'open') return { ok: false, error: 'Счёт не найден или уже закрыт' };
      const p = acc.principal;
      if (acc.currency === 'RUB') setRub((x) => roundMoney(x + p, 2));
      else setUsd((x) => roundMoney(x + p, 4));
      const now = new Date().toISOString();
      setSavings((list) =>
        list.map((a) =>
          a.id === id ? { ...a, status: 'closed' as const, closedAt: now, autoTopUp: undefined } : a
        )
      );
      setSavingsLedger((prev) => [
        {
          id: randomId(),
          at: now,
          savingsAccountId: id,
          accountTitle: acc.title,
          kind: 'close',
          amount: p,
          currency: acc.currency,
          balanceAfter: 0,
        },
        ...prev,
      ]);
      return { ok: true };
    },
    [savings]
  );

  const accrueSavings = useCallback(() => {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    let rubAvail = balancesRef.current.rub;
    let usdAvail = balancesRef.current.usd;
    let rubTopUp = 0;
    let usdTopUp = 0;
    const ledgerAdds: SavingsLedgerEntry[] = [];

    setSavings((accounts) =>
      accounts.map((a) => {
        if (a.status !== 'open') return a;

        let next: SavingsAccount = { ...a };

        if (next.kind === 'piggy' && next.autoTopUp?.enabled) {
          const at = next.autoTopUp;
          const nowDate = new Date(now);
          const openedAt = new Date(next.openedAt);
          const lastTopUp = at.lastTopUpAt ? new Date(at.lastTopUpAt) : undefined;
          if (shouldRunAutoTopUp(nowDate, openedAt, lastTopUp, at)) {
            if (next.currency === 'RUB' && rubAvail >= at.amount) {
              rubAvail = roundMoney(rubAvail - at.amount, 2);
              rubTopUp += at.amount;
              const newP = roundMoney(next.principal + at.amount, 2);
              next = {
                ...next,
                principal: newP,
                autoTopUp: { ...at, lastTopUpAt: nowIso },
              };
              ledgerAdds.push({
                id: randomId(),
                at: nowIso,
                savingsAccountId: next.id,
                accountTitle: next.title,
                kind: 'auto_top_up',
                amount: at.amount,
                currency: 'RUB',
                balanceAfter: newP,
              });
            } else if (next.currency === 'USD' && usdAvail >= at.amount) {
              usdAvail = roundMoney(usdAvail - at.amount, 4);
              usdTopUp += at.amount;
              const newP = roundMoney(next.principal + at.amount, 4);
              next = {
                ...next,
                principal: newP,
                autoTopUp: { ...at, lastTopUpAt: nowIso },
              };
              ledgerAdds.push({
                id: randomId(),
                at: nowIso,
                savingsAccountId: next.id,
                accountTitle: next.title,
                kind: 'auto_top_up',
                amount: at.amount,
                currency: 'USD',
                balanceAfter: newP,
              });
            }
          }
        }

        if (next.kind === 'deposit') {
          const effRatePct = next.programId
            ? resolveAnnualRateForProgram(next.programId, next.principal)
            : next.annualRatePercent;
          if (effRatePct > 0) {
            const last = new Date(next.lastAccruedAt).getTime();
            const days = (now - last) / (1000 * 60 * 60 * 24);
            if (days >= 1) {
              const rate = effRatePct / 100;
              const interest = next.principal * rate * (days / 365);
              const add = roundMoney(interest, next.currency === 'RUB' ? 2 : 4);
              const dec = next.currency === 'RUB' ? 2 : 4;
              if (add > 0) {
                const newP = roundMoney(next.principal + add, dec);
                next = {
                  ...next,
                  principal: newP,
                  lastAccruedAt: nowIso,
                  annualRatePercent: roundMoney(effRatePct, 2),
                };
                ledgerAdds.push({
                  id: randomId(),
                  at: nowIso,
                  savingsAccountId: next.id,
                  accountTitle: next.title,
                  kind: 'interest',
                  amount: add,
                  currency: next.currency,
                  balanceAfter: newP,
                });
              } else {
                next = {
                  ...next,
                  lastAccruedAt: nowIso,
                  annualRatePercent: roundMoney(effRatePct, 2),
                };
              }
            }
          }
        }

        return next;
      })
    );

    if (ledgerAdds.length > 0) {
      setSavingsLedger((prev) => [...ledgerAdds, ...prev]);
    }
    if (rubTopUp > 0) setRub((r) => roundMoney(r - rubTopUp, 2));
    if (usdTopUp > 0) setUsd((u) => roundMoney(u - usdTopUp, 4));
  }, []);

  const portfolioInDisplay = useMemo((): PortfolioValue => {
    const rate = usdRub ?? 90;
    let costRub = 0;
    let costUsd = 0;
    let mtmRub = 0;
    let mtmUsd = 0;

    for (const h of holdings) {
      const px = lastPrices[h.key] ?? h.avgCost;
      const val = h.quantity * px;
      const cost = h.quantity * h.avgCost;
      if (h.settlement === 'RUB') {
        costRub += cost;
        mtmRub += val;
      } else {
        costUsd += cost;
        mtmUsd += val;
      }
    }

    const useUsd = portfolioDisplayCurrency === 'USD';
    const costDisplay = useUsd
      ? toUsdEquivalent(costRub, costUsd, rate)
      : toRubEquivalent(costRub, costUsd, rate);
    const mtmDisplay = useUsd
      ? toUsdEquivalent(mtmRub, mtmUsd, rate)
      : toRubEquivalent(mtmRub, mtmUsd, rate);
    const savRub = savings
      .filter((s) => s.status === 'open' && s.currency === 'RUB')
      .reduce((sum, s) => sum + s.principal, 0);
    const savUsd = savings
      .filter((s) => s.status === 'open' && s.currency === 'USD')
      .reduce((sum, s) => sum + s.principal, 0);
    const cashDisplay = useUsd
      ? toUsdEquivalent(rub + savRub, usd + usdtCrypto + savUsd, rate)
      : toRubEquivalent(rub + savRub, usd + usdtCrypto + savUsd, rate);
    const dec = useUsd ? 2 : 2;
    const unrealized = roundMoney(mtmDisplay - costDisplay, dec);
    const pct = costDisplay > 0 ? roundMoney((unrealized / costDisplay) * 100, 2) : 0;

    return {
      positionsValue: roundMoney(mtmDisplay, dec),
      costBasis: roundMoney(costDisplay, dec),
      unrealizedPnl: unrealized,
      unrealizedPnlPercent: pct,
      cashFree: roundMoney(cashDisplay, dec),
      totalEquity: roundMoney(cashDisplay + mtmDisplay, dec),
    };
  }, [holdings, lastPrices, rub, usd, usdtCrypto, savings, usdRub, portfolioDisplayCurrency]);

  const value = useMemo(
    () => ({
      rub,
      usd,
      usdtCrypto,
      holdings,
      transactions,
      savings,
      savingsLedger,
      usdRub,
      eurRub,
      cnyRub,
      cbrRateDate,
      fxDayChange,
      lastPrices,
      quoteTrend,
      quoteChangePct,
      quoteStale,
      quoteRefreshMeta,
      refreshFx,
      refreshLastPrices,
      mergeQuotesForInstruments,
      deposit,
      depositUsdtCrypto,
      withdraw,
      convertRubToUsd,
      convertUsdToRub,
      addCashTransaction,
      updateCashTransaction,
      cancelPendingWithdraw,
      executeTrade,
      createSavings,
      topUpSavings,
      withdrawSavings,
      updateSavingsAccount,
      closeSavingsAccount,
      accrueSavings,
      portfolioInDisplay,
      limitOrders,
      addLimitOrder,
      cancelLimitOrder,
      restoreBrokerStarterBalances,
      resetEntireDemoPortfolio,
      importPortfolioState,
    }),
    [
      rub,
      usd,
      usdtCrypto,
      holdings,
      transactions,
      savings,
      savingsLedger,
      usdRub,
      eurRub,
      cnyRub,
      cbrRateDate,
      fxDayChange,
      lastPrices,
      quoteTrend,
      quoteChangePct,
      quoteStale,
      quoteRefreshMeta,
      refreshFx,
      refreshLastPrices,
      mergeQuotesForInstruments,
      deposit,
      depositUsdtCrypto,
      withdraw,
      convertRubToUsd,
      convertUsdToRub,
      addCashTransaction,
      updateCashTransaction,
      cancelPendingWithdraw,
      executeTrade,
      createSavings,
      topUpSavings,
      withdrawSavings,
      updateSavingsAccount,
      closeSavingsAccount,
      accrueSavings,
      portfolioInDisplay,
      limitOrders,
      addLimitOrder,
      cancelLimitOrder,
      restoreBrokerStarterBalances,
      resetEntireDemoPortfolio,
      importPortfolioState,
    ]
  );

  return <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>;
}

export function usePortfolio(): Ctx {
  const c = useContext(PortfolioContext);
  if (!c) throw new Error('usePortfolio outside provider');
  return c;
}
