import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  BackHandler,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import type { MaterialTopTabNavigationProp } from '@react-navigation/material-top-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CbrRatesPanel } from '../components/CbrRatesPanel';
import type { WalletNavigatorParamList } from '../navigation/WalletNavigator';
import { CRYPTO_WALLETS_STORAGE_KEY } from '../constants/wallets';
import { usePortfolio } from '../context/PortfolioContext';
import { useTheme } from '../context/ThemeContext';
import { usePrefs } from '../context/PrefsContext';
import { useAppToast } from '../context/AppToastContext';
import { FAB_GAP_ABOVE_TAB_BAR, FLOATING_TAB_BAR_EXTRA_PAD } from '../navigation/FloatingMainTabBar';
import { walletEmbeddedScrollPaddingTop } from '../navigation/walletEmbeddedLayout';
import { useFundsStyles } from './fundsStyles';
import { getWalletChrome } from '../theme/walletChrome';
import { formatMoney, formatUsdt } from '../utils/format';
import { moneyCommission, netToAccountAfterDeposit, totalDeductedFromAccountOnWithdraw } from '../utils/moneyMovement';
import type { Transaction } from '../types';
import { isCashTransaction } from '../types';
import { useCards, validateCardForm } from '../context/CardsContext';
import { sendCardVerificationCode } from '../utils/cardVerificationNotification';
import type { CardBrand } from '../types/payment';

type MoneyTab = 'deposit' | 'withdraw' | 'exchange';
type CryptoBridgeTab = 'deposit' | 'withdraw';
type CryptoWallet = {
  id: string;
  label: string;
  address: string;
  network: 'TRC20' | 'ERC20' | 'BEP20';
  balanceUsd: number;
};

function cardBrandShort(brand: CardBrand): string {
  if (brand === 'visa') return 'VISA';
  if (brand === 'mastercard') return 'Mastercard';
  return 'МИР';
}

function formatCountdown(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

/** Случайная задержка вывода: от 1 до 10 минут */
function randomWithdrawDelayMs(): number {
  const minutes = Math.floor(Math.random() * 10) + 1;
  return minutes * 60 * 1000;
}

function walletShortAddress(addr: string): string {
  const s = addr.trim();
  if (s.length <= 10) return s;
  return `${s.slice(0, 5)}…${s.slice(-4)}`;
}

function formatPanGroups(text: string): string {
  const d = text.replace(/\D/g, '').slice(0, 19);
  return d.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
}

function formatExpiryDigits(text: string): string {
  const d = text.replace(/\D/g, '').slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)}/${d.slice(2)}`;
}

function generateOtp4(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function FundsScreen({ walletEmbedded = false }: { walletEmbedded?: boolean } = {}) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<MaterialTopTabNavigationProp<WalletNavigatorParamList>>();
  const { colors, tokens, isDark } = useTheme();
  const walletChrome = useMemo(() => getWalletChrome(isDark), [isDark]);
  const styles = useFundsStyles(walletEmbedded);
  const { showTradeSuccess } = useAppToast();
  const notifyFunds = useCallback(
    (title: string, subtitle: string) => {
      showTradeSuccess({ title, subtitle, variant: 'trade' });
    },
    [showTradeSuccess]
  );
  const {
    rub,
    usd,
    usdtCrypto,
    deposit,
    depositUsdtCrypto,
    transactions,
    refreshFx,
    usdRub,
    eurRub,
    cnyRub,
    cbrRateDate,
    fxDayChange,
    addCashTransaction,
    cancelPendingWithdraw,
    convertRubToUsd,
    convertUsdToRub,
  } = usePortfolio();
  const { cards, selectedCardId, setSelectedCardId, addCard, removeCard, adjustCardDebit, adjustCardCredit } = useCards();
  const {
    pinHash,
    verifyPin,
    templates,
    addTemplate,
    removeTemplate,
    dailyLimitRub,
    monthlyLimitRub,
  } = usePrefs();
  const [fundsUnlocked, setFundsUnlocked] = useState(!pinHash);
  const [pinDraft, setPinDraft] = useState('');
  useEffect(() => {
    setFundsUnlocked(!pinHash);
  }, [pinHash]);

  const [fabOpen, setFabOpen] = useState(false);
  const [fabBranch, setFabBranch] = useState<null | 'transfer' | 'withdraw'>(null);
  const fabExpand = useRef(new Animated.Value(0)).current;
  const [moneyTab, setMoneyTab] = useState<MoneyTab>('deposit');
  const [moneyAmount, setMoneyAmount] = useState('');
  const [moneyCcy, setMoneyCcy] = useState<'RUB' | 'USD'>('RUB');

  const selectedCard = useMemo(() => cards.find((c) => c.id === selectedCardId) ?? null, [cards, selectedCardId]);

  const [addCardOpen, setAddCardOpen] = useState(false);
  const [cardBrand, setCardBrand] = useState<CardBrand>('visa');
  const [cardHolder, setCardHolder] = useState('');
  const [cardPan, setCardPan] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardAccountCurrency, setCardAccountCurrency] = useState<'RUB' | 'USD'>('RUB');
  const [addCardStep, setAddCardStep] = useState<'form' | 'otp'>('form');
  const [cardOtp, setCardOtp] = useState('');
  const expectedOtpRef = useRef('');
  const [exchangeDir, setExchangeDir] = useState<'buy_usd' | 'sell_usd'>('buy_usd');
  const [exchangeAmount, setExchangeAmount] = useState('');
  const [wallets, setWallets] = useState<CryptoWallet[]>([]);
  const [selectedWalletId, setSelectedWalletId] = useState<string | null>(null);
  const [cryptoBridgeTab, setCryptoBridgeTab] = useState<CryptoBridgeTab>('deposit');
  const [cryptoBridgeAmount, setCryptoBridgeAmount] = useState('');
  /** Куда зачислять / откуда списывать при операции с прикреплённым кошельком */
  const [cryptoBrokerLeg, setCryptoBrokerLeg] = useState<'usd' | 'usdt_crypto'>('usd');
  const [addWalletOpen, setAddWalletOpen] = useState(false);

  const scrollRef = useRef<ScrollView>(null);
  const cryptoAnchorY = useRef(0);
  const [walletLabel, setWalletLabel] = useState('');
  const [walletAddress, setWalletAddress] = useState('');
  const [walletNetwork, setWalletNetwork] = useState<CryptoWallet['network']>('TRC20');

  const [tick, setTick] = useState(0);
  const isFocused = useIsFocused();
  const [cornerOk, setCornerOk] = useState(false);
  const prevTxRef = useRef<Transaction[]>(transactions);
  const prevTxForCardCredit = useRef<Transaction[]>(transactions);
  const [hiddenBalances, setHiddenBalances] = useState<Record<string, boolean>>({});
  const [hideUsdtBrokerBalance, setHideUsdtBrokerBalance] = useState(false);
  const [cardsCollapsed, setCardsCollapsed] = useState(false);
  const [walletsCollapsed, setWalletsCollapsed] = useState(false);
  const [cryptoCollapsed, setCryptoCollapsed] = useState(false);
  const [walletFundsSeg, setWalletFundsSeg] = useState<'fiat' | 'crypto'>('fiat');
  const selectedWallet = useMemo(
    () => wallets.find((w) => w.id === selectedWalletId) ?? null,
    [wallets, selectedWalletId]
  );

  const resetAddCardForm = useCallback(() => {
    setCardHolder('');
    setCardPan('');
    setCardExpiry('');
    setCardCvv('');
    setCardBrand('visa');
    setCardAccountCurrency('RUB');
    setAddCardStep('form');
    setCardOtp('');
    expectedOtpRef.current = '';
  }, []);

  const resetAddWalletForm = useCallback(() => {
    setWalletLabel('');
    setWalletAddress('');
    setWalletNetwork('TRC20');
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(CRYPTO_WALLETS_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as CryptoWallet[];
        if (!Array.isArray(parsed)) return;
        setWallets(parsed);
        if (parsed.length > 0) setSelectedWalletId(parsed[0].id);
      } catch {
        /* ignore */
      }
    })();
  }, []);

  useEffect(() => {
    void AsyncStorage.setItem(CRYPTO_WALLETS_STORAGE_KEY, JSON.stringify(wallets));
  }, [wallets]);

  useFocusEffect(
    useCallback(() => {
      void refreshFx();
    }, [refreshFx])
  );

  useEffect(() => {
    if (!selectedCard) return;
    setMoneyCcy(selectedCard.accountCurrency);
  }, [selectedCard?.id, selectedCard?.accountCurrency]);

  const pendingWithdraw = useMemo(() => {
    return transactions.find(
      (t) => isCashTransaction(t) && t.op === 'withdraw' && t.status === 'pending'
    );
  }, [transactions]);

  useEffect(() => {
    if (
      !isFocused ||
      !pendingWithdraw ||
      !isCashTransaction(pendingWithdraw) ||
      !pendingWithdraw.processEndsAt
    ) {
      return;
    }
    const i = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, [pendingWithdraw, isFocused]);

  useEffect(() => {
    const prev = prevTxRef.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    for (const tx of transactions) {
      if (!isCashTransaction(tx) || tx.op !== 'withdraw') continue;
      const old = prev.find((p) => p.id === tx.id);
      if (
        old &&
        isCashTransaction(old) &&
        old.status === 'pending' &&
        tx.status === 'completed'
      ) {
        setCornerOk(true);
        timer = setTimeout(() => setCornerOk(false), 4000);
        const w = tx.cardId.startsWith('cw-');
        notifyFunds(
          'Вывод выполнен',
          w
            ? `+${tx.amount.toFixed(2)} USDT на кошелёк · •••• ${tx.cardLast4}`
            : `Средства на карту ${cardBrandShort(tx.cardBrand)} · •••• ${tx.cardLast4}`
        );
        break;
      }
    }
    prevTxRef.current = transactions;
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [transactions, notifyFunds]);

  useEffect(() => {
    const prev = prevTxForCardCredit.current;
    for (const tx of transactions) {
      if (!isCashTransaction(tx) || tx.op !== 'withdraw') continue;
      if (tx.cardId.startsWith('cw-')) continue;
      const old = prev.find((p) => p.id === tx.id);
      if (
        old &&
        isCashTransaction(old) &&
        old.status === 'pending' &&
        tx.status === 'completed'
      ) {
        adjustCardCredit(tx.cardId, tx.currency, tx.amount);
      }
    }
    prevTxForCardCredit.current = transactions;
  }, [transactions, adjustCardCredit]);

  useEffect(() => {
    const prev = prevTxForCardCredit.current;
    for (const tx of transactions) {
      if (!isCashTransaction(tx) || tx.op !== 'withdraw') continue;
      if (!tx.cardId.startsWith('cw-')) continue;
      const old = prev.find((p) => p.id === tx.id);
      if (
        old &&
        isCashTransaction(old) &&
        old.status === 'pending' &&
        tx.status === 'completed'
      ) {
        setWallets((ws) =>
          ws.map((w) => (w.id === tx.cardId ? { ...w, balanceUsd: Number((w.balanceUsd + tx.amount).toFixed(4)) } : w))
        );
      }
    }
  }, [transactions]);

  const parsedExchange = useMemo(() => {
    const n = parseFloat(exchangeAmount.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [exchangeAmount]);

  const exchangePreview = useMemo(() => {
    if (parsedExchange == null || usdRub == null || !Number.isFinite(usdRub) || usdRub <= 0) return null;
    const spread = 0.005;
    if (exchangeDir === 'buy_usd') {
      const usdGet = ((parsedExchange * (1 - spread)) / usdRub).toFixed(4);
      return { label: 'Получите на долларовый счёт', value: `${usdGet} $` };
    }
    const rubGet = (parsedExchange * (1 - spread) * usdRub).toFixed(2);
    return { label: 'Получите на рублёвый счёт', value: `${rubGet} ₽` };
  }, [parsedExchange, usdRub, exchangeDir]);

  const remainingSec = useMemo(() => {
    if (!pendingWithdraw || !isCashTransaction(pendingWithdraw) || !pendingWithdraw.processEndsAt) return 0;
    const end = new Date(pendingWithdraw.processEndsAt).getTime();
    return Math.max(0, (end - Date.now()) / 1000);
  }, [pendingWithdraw, tick]);

  const withdrawProgress = useMemo(() => {
    if (!pendingWithdraw || !isCashTransaction(pendingWithdraw) || !pendingWithdraw.processEndsAt || !pendingWithdraw.durationMs) {
      return 0;
    }
    const end = new Date(pendingWithdraw.processEndsAt).getTime();
    const start = end - pendingWithdraw.durationMs;
    const p = (Date.now() - start) / pendingWithdraw.durationMs;
    return Math.min(1, Math.max(0, p));
  }, [pendingWithdraw, tick]);

  const parsedAmount = useMemo(() => {
    const n = parseFloat(moneyAmount.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [moneyAmount]);

  const { sumRubDepositsToday, sumRubDepositsMonth } = useMemo(() => {
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    let day = 0;
    let month = 0;
    for (const t of transactions) {
      if (!isCashTransaction(t) || t.op !== 'deposit' || t.status !== 'completed') continue;
      if (t.currency !== 'RUB') continue;
      const at = new Date(t.at).getTime();
      if (at >= monthStart) month += t.amount;
      if (at >= dayStart) day += t.amount;
    }
    return { sumRubDepositsToday: day, sumRubDepositsMonth: month };
  }, [transactions]);

  const previewCommission = useMemo(() => {
    if (parsedAmount == null || !selectedCard) return null;
    return moneyCommission(parsedAmount, moneyCcy);
  }, [parsedAmount, moneyCcy, selectedCard]);

  const confirm = () => {
    if (moneyTab === 'exchange') return;
    if (!selectedCard) {
      Alert.alert('Карта не выбрана', 'Сначала добавь и выбери карту.');
      return;
    }
    const card = selectedCard;
    const n = parseFloat(moneyAmount.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) {
      Alert.alert('Сумма', 'Укажи корректную сумму.');
      return;
    }

    if (card.accountCurrency !== moneyCcy) {
      Alert.alert(
        'Валюта карты',
        card.accountCurrency === 'RUB'
          ? 'Эта карта привязана к рублёвому счёту — доступны только операции в ₽.'
          : 'Эта карта привязана к долларовому счёту — доступны только операции в $.'
      );
      return;
    }

    if (moneyTab === 'deposit') {
      if (moneyCcy === 'RUB' && dailyLimitRub != null && dailyLimitRub > 0) {
        if (sumRubDepositsToday + n > dailyLimitRub) {
          Alert.alert('Лимит', `Суточный лимит пополнений ${dailyLimitRub.toFixed(2)} ₽ (уже ${sumRubDepositsToday.toFixed(2)} ₽).`);
          return;
        }
      }
      if (moneyCcy === 'RUB' && monthlyLimitRub != null && monthlyLimitRub > 0) {
        if (sumRubDepositsMonth + n > monthlyLimitRub) {
          Alert.alert('Лимит', `Месячный лимит пополнений ${monthlyLimitRub.toFixed(2)} ₽ (уже ${sumRubDepositsMonth.toFixed(2)} ₽).`);
          return;
        }
      }
      const commission = moneyCommission(n, moneyCcy);
      const net = netToAccountAfterDeposit(n, moneyCcy);
      if (net <= 0) {
        Alert.alert('Сумма', 'Сумма меньше комиссии банка.');
        return;
      }
      if (!card) return;
      const debit = adjustCardDebit(card.id, moneyCcy, n);
      if (!debit.ok) {
        Alert.alert('Карта', debit.error);
        return;
      }
      deposit(moneyCcy, net);
      const completedAt = new Date().toISOString();
      addCashTransaction({
        op: 'deposit',
        status: 'completed',
        cardId: card.id,
        cardBrand: card.brand,
        cardLast4: card.last4,
        currency: moneyCcy,
        amount: n,
        commission,
        completedAt,
      });
      setMoneyAmount('');
      notifyFunds(
        'Счёт пополнен',
        moneyCcy === 'RUB'
          ? `+${net.toFixed(2)} ₽ на рублёвый счёт`
          : `+${net.toFixed(4)} $ на долларовый счёт`
      );
      if (pendingWithdraw) {
        Alert.alert('Готово', 'Счёт пополнен');
      } else {
        setCornerOk(true);
        setTimeout(() => setCornerOk(false), 2500);
      }
      return;
    }

    if (pendingWithdraw) {
      Alert.alert('Вывод', 'Дождись завершения текущего вывода или отмени его.');
      return;
    }

    if (moneyCcy === 'RUB' && rub <= 0) {
      Alert.alert('Вывод', 'На рублёвом счёте нет средств — вывести рубли нельзя.');
      return;
    }
    if (moneyCcy === 'USD' && usd <= 0) {
      Alert.alert('Вывод', 'На долларовом счёте нет средств — вывести доллары нельзя.');
      return;
    }

    if (!card) return;

    const commission = moneyCommission(n, moneyCcy);
    const totalOut = totalDeductedFromAccountOnWithdraw(n, moneyCcy);
    if (moneyCcy === 'RUB' && rub < totalOut) {
      Alert.alert('Вывод', `Недостаточно средств на счёте (нужно ${totalOut.toFixed(2)} ₽ с учётом комиссии)`);
      return;
    }
    if (moneyCcy === 'USD' && usd < totalOut) {
      Alert.alert('Вывод', `Недостаточно средств на счёте (нужно ${totalOut.toFixed(4)} $ с учётом комиссии)`);
      return;
    }

    const delayMs = randomWithdrawDelayMs();
    const processEndsAt = new Date(Date.now() + delayMs).toISOString();
    addCashTransaction({
      op: 'withdraw',
      status: 'pending',
      cardId: card.id,
      cardBrand: card.brand,
      cardLast4: card.last4,
      currency: moneyCcy,
      amount: n,
      commission,
      processEndsAt,
      durationMs: delayMs,
    });
    setMoneyAmount('');
    notifyFunds(
      'Вывод в обработке',
      `${moneyCcy === 'RUB' ? '₽' : '$'} на карту ·••• ${card.last4} · ~${Math.ceil(delayMs / 60000)} мин`
    );
  };

  const parsedCryptoBridge = useMemo(() => {
    const n = parseFloat(cryptoBridgeAmount.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [cryptoBridgeAmount]);

  const confirmCryptoBridge = useCallback(() => {
    if (!selectedWallet) {
      Alert.alert('Кошелёк', 'Добавь и выбери кошелёк для USDT.');
      return;
    }
    const n = parseFloat(cryptoBridgeAmount.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) {
      Alert.alert('Сумма', 'Укажи корректную сумму.');
      return;
    }
    const networkFee = 0.5;
    if (cryptoBridgeTab === 'deposit') {
      if (selectedWallet.balanceUsd < n + networkFee) {
        Alert.alert('Кошелёк', `Недостаточно USDT (нужно ${(n + networkFee).toFixed(2)} с учётом комиссии сети).`);
        return;
      }
      setWallets((prev) =>
        prev.map((w) =>
          w.id === selectedWallet.id
            ? { ...w, balanceUsd: Number((w.balanceUsd - n - networkFee).toFixed(4)) }
            : w
        )
      );
      if (cryptoBrokerLeg === 'usdt_crypto') {
        depositUsdtCrypto(n);
      } else {
        deposit('USD', n);
      }
      addCashTransaction({
        op: 'deposit',
        status: 'completed',
        cardId: selectedWallet.id,
        cardBrand: 'mir',
        cardLast4: selectedWallet.address.slice(-4),
        currency: 'USD',
        amount: n,
        commission: networkFee,
        completedAt: new Date().toISOString(),
        brokerLeg: cryptoBrokerLeg === 'usdt_crypto' ? 'usdt_crypto' : 'usd',
      });
      setCryptoBridgeAmount('');
      notifyFunds(
        cryptoBrokerLeg === 'usdt_crypto' ? 'USDT-счёт пополнен' : 'Долларовый счёт пополнен',
        cryptoBrokerLeg === 'usdt_crypto'
          ? `+${n.toFixed(4)} USDT с кошелька ${selectedWallet.label}`
          : `+${n.toFixed(4)} $ с кошелька ${selectedWallet.label}`
      );
      setCornerOk(true);
      setTimeout(() => setCornerOk(false), 2500);
      return;
    }
    if (pendingWithdraw) {
      Alert.alert('Вывод', 'Дождись завершения текущего вывода или отмени его.');
      return;
    }
    const need = n + networkFee;
    if (cryptoBrokerLeg === 'usdt_crypto') {
      if (usdtCrypto < need) {
        Alert.alert(
          'Вывод',
          `Недостаточно USDT на счёте (нужно ${need.toFixed(4)} с учётом комиссии сети).`
        );
        return;
      }
    } else if (usd < need) {
      Alert.alert(
        'Вывод',
        `Недостаточно средств на долларовом счёте (нужно ${need.toFixed(4)} $ с учётом комиссии сети).`
      );
      return;
    }
    const delayMs = randomWithdrawDelayMs();
    const processEndsAt = new Date(Date.now() + delayMs).toISOString();
    addCashTransaction({
      op: 'withdraw',
      status: 'pending',
      cardId: selectedWallet.id,
      cardBrand: 'mir',
      cardLast4: selectedWallet.address.slice(-4),
      currency: 'USD',
      amount: n,
      commission: networkFee,
      processEndsAt,
      durationMs: delayMs,
      brokerLeg: cryptoBrokerLeg === 'usdt_crypto' ? 'usdt_crypto' : undefined,
    });
    setCryptoBridgeAmount('');
    notifyFunds(
      'Вывод USDT на кошелёк',
      `${selectedWallet.label} · ~${Math.ceil(delayMs / 60000)} мин · ${cryptoBrokerLeg === 'usdt_crypto' ? 'с USDT-счёта' : 'с долларового счёта'}`
    );
  }, [
    selectedWallet,
    cryptoBridgeTab,
    cryptoBridgeAmount,
    cryptoBrokerLeg,
    pendingWithdraw,
    usd,
    usdtCrypto,
    deposit,
    depositUsdtCrypto,
    addCashTransaction,
    setWallets,
    notifyFunds,
  ]);

  const withdrawIsRed = moneyTab === 'withdraw';

  const brandMeta = useMemo(() => {
    const base = {
      visa: { label: 'VISA', bg: '#1a73e8', fg: '#ffffff' },
      mastercard: { label: 'Mastercard', bg: '#ff6f00', fg: '#ffffff' },
      mir: { label: 'МИР', bg: '#1db954', fg: '#0b2e12' },
    } as const;
    return base;
  }, []);

  const selectedMeta = selectedCard ? brandMeta[selectedCard.brand] : null;
  const withdrawBlocked = !!pendingWithdraw && moneyTab === 'withdraw';
  const cryptoWithdrawBlocked = !!pendingWithdraw && cryptoBridgeTab === 'withdraw';
  const rubCcyDisabled = !selectedCard || selectedCard.accountCurrency === 'USD';
  const usdCcyDisabled = !selectedCard || selectedCard.accountCurrency === 'RUB';

  const handleExchange = () => {
    if (usdRub == null) {
      Alert.alert('Курс', 'Курс ЦБ недоступен. Подождите обновления.');
      return;
    }
    const n = parseFloat(exchangeAmount.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) {
      Alert.alert('Сумма', 'Укажи корректную сумму.');
      return;
    }
    const res = exchangeDir === 'buy_usd' ? convertRubToUsd(n) : convertUsdToRub(n);
    if (!res.ok) {
      Alert.alert('Обмен', res.error);
      return;
    }
    setExchangeAmount('');
    notifyFunds(
      exchangeDir === 'buy_usd' ? 'Обмен ₽ → $' : 'Обмен $ → ₽',
      exchangeDir === 'buy_usd' ? 'Средства зачислены на долларовый счёт' : 'Средства зачислены на рублёвый счёт'
    );
    setCornerOk(true);
    setTimeout(() => setCornerOk(false), 2500);
  };

  const scrollCryptoIntoView = useCallback(() => {
    setWalletFundsSeg('crypto');
    const run = () => {
      const ref = scrollRef.current;
      if (!ref) return;
      const y = cryptoAnchorY.current;
      if (y > 0) {
        ref.scrollTo({ y: Math.max(0, y - 12), animated: true });
      } else {
        ref.scrollTo({ y: 0, animated: true });
      }
    };
    setTimeout(run, 80);
    setTimeout(run, 220);
  }, []);

  const closeFab = useCallback(() => {
    setFabOpen(false);
    setFabBranch(null);
    Animated.spring(fabExpand, { toValue: 0, useNativeDriver: true, friction: 9 }).start();
  }, [fabExpand]);

  const toggleFab = useCallback(() => {
    const next = !fabOpen;
    setFabOpen(next);
    if (!next) setFabBranch(null);
    Animated.spring(fabExpand, { toValue: next ? 1 : 0, useNativeDriver: true, friction: 9 }).start();
  }, [fabExpand, fabOpen]);

  useEffect(() => {
    if (!fabOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeFab();
      return true;
    });
    return () => sub.remove();
  }, [fabOpen, closeFab]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        setFabOpen(false);
        setFabBranch(null);
        fabExpand.setValue(0);
      };
    }, [fabExpand])
  );

  const fabRotate = fabExpand.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] });
  const fabSubOpacity = fabExpand.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0, 1] });
  const fabSubLift = fabExpand.interpolate({ inputRange: [0, 1], outputRange: [44, 0] });
  const fabSubScale = fabExpand.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] });

  const fabBottom = FAB_GAP_ABOVE_TAB_BAR + insets.bottom + FLOATING_TAB_BAR_EXTRA_PAD;

  const fabTransferFiat = useCallback(() => {
    closeFab();
    setWalletFundsSeg('fiat');
    setMoneyTab('deposit');
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: 0, animated: true }));
  }, [closeFab]);

  const fabTransferCrypto = useCallback(() => {
    closeFab();
    setCryptoBridgeTab('deposit');
    scrollCryptoIntoView();
  }, [closeFab, scrollCryptoIntoView]);

  const fabWithdrawFiat = useCallback(() => {
    closeFab();
    setWalletFundsSeg('fiat');
    setMoneyTab('withdraw');
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: 0, animated: true }));
  }, [closeFab]);

  const fabWithdrawCrypto = useCallback(() => {
    closeFab();
    setCryptoBridgeTab('withdraw');
    scrollCryptoIntoView();
  }, [closeFab, scrollCryptoIntoView]);

  const fabGoExchange = useCallback(() => {
    closeFab();
    setWalletFundsSeg('fiat');
    setMoneyTab('exchange');
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: 0, animated: true }));
  }, [closeFab]);

  const fabGoHistory = useCallback(() => {
    closeFab();
    navigation.navigate('WalletHistory');
  }, [closeFab, navigation]);

  const fabAddCard = useCallback(() => {
    closeFab();
    setWalletFundsSeg('fiat');
    resetAddCardForm();
    setAddCardOpen(true);
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: 0, animated: true }));
  }, [closeFab, resetAddCardForm]);

  const fabAddWallet = useCallback(() => {
    closeFab();
    resetAddWalletForm();
    setAddWalletOpen(true);
    scrollCryptoIntoView();
  }, [closeFab, resetAddWalletForm, scrollCryptoIntoView]);

  const fabScrollCrypto = useCallback(() => {
    closeFab();
    scrollCryptoIntoView();
  }, [closeFab, scrollCryptoIntoView]);

  return (
    <View style={styles.wrap}>
      {pinHash && !fundsUnlocked && (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            zIndex: 200,
            backgroundColor: colors.bg,
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800', marginBottom: 12 }}>Кошелёк защищён</Text>
          <Text style={{ color: colors.muted, marginBottom: 10 }}>Введите PIN, заданный в настройках</Text>
          <TextInput
            secureTextEntry
            keyboardType="number-pad"
            value={pinDraft}
            onChangeText={setPinDraft}
            style={styles.input}
            placeholder="PIN"
            placeholderTextColor={colors.muted}
          />
          <Pressable
            style={styles.primaryBtn}
            onPress={() => {
              if (verifyPin(pinDraft)) {
                setFundsUnlocked(true);
                setPinDraft('');
              } else {
                Alert.alert('PIN', 'Неверный код');
              }
            }}
          >
            <Text style={styles.primaryBtnText}>Разблокировать</Text>
          </Pressable>
        </View>
      )}

      {pendingWithdraw && isCashTransaction(pendingWithdraw) && (
        <View
          style={[
            styles.cornerBanner,
            styles.cornerPending,
            { top: Math.max(8, insets.top) + 4, right: 12 },
          ]}
        >
          <Text style={styles.cornerBannerTitle}>В процессе</Text>
          <Text style={styles.cornerBannerSub} numberOfLines={2}>
            Вывод на{' '}
            {pendingWithdraw.cardId.startsWith('cw-')
              ? `кошелёк ${pendingWithdraw.cardLast4}`
              : `${cardBrandShort(pendingWithdraw.cardBrand)} ·••• ${pendingWithdraw.cardLast4}`}
          </Text>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.round(withdrawProgress * 100)}%` }]} />
          </View>
          <Text style={styles.cornerBannerTime}>~{formatCountdown(remainingSec)}</Text>
          <Pressable
            style={styles.cancelWithdrawBtn}
            onPress={() => {
              Alert.alert('Отменить вывод?', 'Операция будет отменена.', [
                { text: 'Нет', style: 'cancel' },
                {
                  text: 'Отменить',
                  style: 'destructive',
                  onPress: () => cancelPendingWithdraw(pendingWithdraw.id),
                },
              ]);
            }}
          >
            <Text style={styles.cancelWithdrawBtnText}>Отменить вывод</Text>
          </Pressable>
        </View>
      )}

      {cornerOk && !pendingWithdraw && (
        <View
          style={[
            styles.cornerBanner,
            styles.cornerOk,
            { top: Math.max(8, insets.top) + 4, right: 12 },
          ]}
        >
          <Text style={styles.cornerBannerTitleOk}>Успешно</Text>
          <Text style={styles.cornerBannerSubOk}>Операция выполнена</Text>
        </View>
      )}

      <ScrollView
        ref={scrollRef}
        style={styles.root}
        nestedScrollEnabled
        contentContainerStyle={[
          styles.rootContent,
          {
            paddingTop: walletEmbedded
              ? walletEmbeddedScrollPaddingTop(insets)
              : Math.max(12, insets.top) + 4,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
            <CbrRatesPanel
              usdRub={usdRub}
              eurRub={eurRub}
              cnyRub={cnyRub}
              cbrRateDate={cbrRateDate}
              fxDayChange={fxDayChange}
              compact
            />

            <View style={styles.fundsSegRow}>
              <View style={styles.fundsSegWrap}>
                <Pressable
                  style={[styles.fundsSegBtn, walletFundsSeg === 'fiat' && styles.fundsSegBtnOn]}
                  onPress={() => setWalletFundsSeg('fiat')}
                  accessibilityRole="button"
                  accessibilityLabel="Деньги и карты"
                >
                  <Ionicons
                    name="cash-outline"
                    size={22}
                    color={walletFundsSeg === 'fiat' ? colors.blue : colors.muted}
                  />
                </Pressable>
                <Pressable
                  style={[styles.fundsSegBtn, walletFundsSeg === 'crypto' && styles.fundsSegBtnOn]}
                  onPress={() => setWalletFundsSeg('crypto')}
                  accessibilityRole="button"
                  accessibilityLabel="Криптовалюта"
                >
                  <Ionicons
                    name="logo-bitcoin"
                    size={22}
                    color={walletFundsSeg === 'crypto' ? colors.blue : colors.muted}
                  />
                </Pressable>
              </View>
            </View>

            {walletFundsSeg === 'fiat' ? (
            <>
            <Text style={styles.sectionTitle}>Карты и операции</Text>

        <View style={styles.cardsBlock}>
          <View style={styles.cardsHeaderRow}>
            <Pressable style={styles.cardsCollapseBtn} onPress={() => setCardsCollapsed((x) => !x)}>
              <Text style={styles.cardsTitle}>Карты</Text>
              <Text style={styles.cardsCollapseIcon}>{cardsCollapsed ? '▸' : '▾'}</Text>
            </Pressable>
          </View>

          {!cardsCollapsed && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.cardsRow}
            >
              {cards.map((c) => {
                const meta = brandMeta[c.brand];
                const on = c.id === selectedCardId;
                const hidden = !!hiddenBalances[c.id];
                return (
                  <Pressable
                    key={c.id}
                    style={[styles.cardTile, { backgroundColor: meta.bg, borderColor: on ? colors.blue : 'transparent' }]}
                    onPress={() => setSelectedCardId(c.id)}
                  >
                    <Text style={[styles.cardBrand, { color: meta.fg }]}>{meta.label}</Text>
                    <Text style={[styles.cardNumber, { color: meta.fg }]}>
                      {c.accountCurrency === 'RUB' ? '₽ счёт' : '$ счёт'} · •••• {c.last4}
                    </Text>
                    {c.holderName ? (
                      <Text style={[styles.cardHolderLine, { color: meta.fg }]} numberOfLines={1}>
                        {c.holderName}
                      </Text>
                    ) : null}
                    {c.expiryMonth && c.expiryYear ? (
                      <Text style={[styles.cardExpiryLine, { color: meta.fg }]}>
                        до {c.expiryMonth}/{c.expiryYear}
                      </Text>
                    ) : null}
                    <Text style={[styles.cardBalance, { color: meta.fg }]}>
                      {hidden
                        ? '•••••'
                        : c.accountCurrency === 'RUB'
                          ? `${formatMoney(c.balanceRub, 'RUB')} ₽`
                          : `${formatMoney(c.balanceUsd, 'USD')} $`}
                    </Text>
                    <View style={styles.cardActionsRow}>
                      <Pressable
                        style={styles.cardActionBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          setHiddenBalances((prev) => ({ ...prev, [c.id]: !prev[c.id] }));
                        }}
                      >
                        <Ionicons
                          name={hidden ? 'eye-outline' : 'eye-off-outline'}
                          size={17}
                          color="#fff"
                        />
                      </Pressable>
                      <Pressable
                        style={[styles.cardActionBtn, styles.cardActionDelete]}
                        onPress={(e) => {
                          e.stopPropagation();
                          Alert.alert('Удалить карту?', `Карта ${meta.label} •••• ${c.last4} будет удалена.`, [
                            { text: 'Отмена', style: 'cancel' },
                            {
                              text: 'Удалить',
                              style: 'destructive',
                              onPress: () => {
                                void removeCard(c.id);
                                setHiddenBalances((prev) => {
                                  const next = { ...prev };
                                  delete next[c.id];
                                  return next;
                                });
                              },
                            },
                          ]);
                        }}
                      >
                        <Ionicons name="trash-outline" size={17} color="#fff" />
                      </Pressable>
                    </View>
                  </Pressable>
                );
              })}

              <Pressable
                style={styles.cardAddTile}
                onPress={() => {
                  resetAddCardForm();
                  setAddCardOpen(true);
                }}
              >
                <Text style={styles.cardAddTileText}>+</Text>
              </Pressable>
            </ScrollView>
          )}
        </View>

        <Pressable style={styles.balanceCard} onPress={() => setMoneyTab('deposit')}>
          <Text style={styles.balanceLabel}>Свободные средства</Text>
          <Text style={styles.balanceValue}>Рублёвый счёт: {formatMoney(rub, 'RUB')} ₽</Text>
          <Text style={[styles.balanceValue, { marginTop: 6 }]}>Долларовый счёт: {formatMoney(usd, 'USD')} $</Text>
          <Text style={styles.balanceHint}>
            Пополнение и вывод по картам и обмен ₽/$ — ниже. Перевод USDT ↔ долларовый счёт — на вкладке с иконкой крипты выше.
          </Text>
        </Pressable>

        <View style={styles.actionRowWrap}>
          <View style={styles.actionRow}>
            <Pressable style={[styles.actionBtn, moneyTab === 'deposit' && styles.actionBtnOn]} onPress={() => setMoneyTab('deposit')}>
              <View style={[styles.actionIconWrap, moneyTab === 'deposit' && styles.actionIconWrapOn]}>
                <Ionicons name="arrow-down-outline" size={16} color={moneyTab === 'deposit' ? '#fff' : colors.text} />
              </View>
              <Text style={[styles.actionLabel, moneyTab === 'deposit' && styles.actionLabelOn]}>Пополнить</Text>
            </Pressable>
            <Pressable style={[styles.actionBtn, moneyTab === 'withdraw' && styles.actionBtnOn]} onPress={() => setMoneyTab('withdraw')}>
              <View style={[styles.actionIconWrap, moneyTab === 'withdraw' && styles.actionIconWrapOn]}>
                <Ionicons name="arrow-up-outline" size={16} color={moneyTab === 'withdraw' ? '#fff' : colors.text} />
              </View>
              <Text style={[styles.actionLabel, moneyTab === 'withdraw' && styles.actionLabelOn]}>Вывести</Text>
            </Pressable>
            <Pressable style={[styles.actionBtn, moneyTab === 'exchange' && styles.actionBtnOn]} onPress={() => setMoneyTab('exchange')}>
              <View style={[styles.actionIconWrap, moneyTab === 'exchange' && styles.actionIconWrapOn]}>
                <Ionicons name="swap-horizontal-outline" size={16} color={moneyTab === 'exchange' ? '#fff' : colors.text} />
              </View>
              <Text style={[styles.actionLabel, moneyTab === 'exchange' && styles.actionLabelOn]}>Обмен</Text>
            </Pressable>
          </View>
        </View>

        {moneyTab !== 'exchange' && templates.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
            {templates.map((t) => (
              <Pressable
                key={t.id}
                onPress={() => {
                  setSelectedCardId(t.cardId);
                  setMoneyAmount(String(t.amount));
                  const cardForTpl = cards.find((c) => c.id === t.cardId);
                  setMoneyCcy(cardForTpl ? cardForTpl.accountCurrency : t.currency);
                }}
                onLongPress={() => {
                  Alert.alert('Шаблон', t.label, [
                    { text: 'Отмена', style: 'cancel' },
                    { text: 'Удалить', style: 'destructive', onPress: () => removeTemplate(t.id) },
                  ]);
                }}
                style={{
                  marginRight: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                }}
              >
                <Text style={{ color: colors.text, fontWeight: '800' }}>{t.label}</Text>
                <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>
                  {t.amount} {t.currency}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {moneyTab === 'exchange' ? (
          <View style={styles.form}>
            <Text style={styles.inputLabel}>Направление</Text>
            <View style={styles.tabsRowWrap}>
              <View style={styles.tabsRow}>
                <Pressable
                  style={[styles.tabBtn, exchangeDir === 'buy_usd' && styles.tabBtnOn]}
                  onPress={() => setExchangeDir('buy_usd')}
                >
                  <Text style={[styles.tabText, exchangeDir === 'buy_usd' && styles.tabTextOn]}>Купить $ (за ₽)</Text>
                </Pressable>
                <Pressable
                  style={[styles.tabBtn, exchangeDir === 'sell_usd' && styles.tabBtnOn]}
                  onPress={() => setExchangeDir('sell_usd')}
                >
                  <Text style={[styles.tabText, exchangeDir === 'sell_usd' && styles.tabTextOn]}>Продать $ (в ₽)</Text>
                </Pressable>
              </View>
            </View>
            {usdRub != null && (
              <Text style={{ color: colors.muted, marginBottom: 8, fontSize: 13 }}>
                Курс ЦБ: 1 USD = {usdRub.toFixed(2)} ₽ · спред обмена 0.5%
              </Text>
            )}
            <Text style={styles.inputLabel}>
              {exchangeDir === 'buy_usd'
                ? 'Сумма в ₽ (спишется с рублёвого счёта)'
                : 'Сумма в $ (спишется с долларового счёта)'}
            </Text>
            <TextInput
              style={styles.input}
              placeholder="0"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              value={exchangeAmount}
              onChangeText={setExchangeAmount}
            />
            {exchangePreview && (
              <View style={styles.feePreview}>
                <Text style={styles.feePreviewSub}>
                  {exchangePreview.label}: {exchangePreview.value}
                </Text>
              </View>
            )}
            <Pressable style={styles.primaryBtn} onPress={handleExchange}>
              <Text style={styles.primaryBtnText}>Обменять</Text>
            </Pressable>
            <Text style={[styles.smallHintText, { marginTop: 8 }]}>
              Рублёвый и долларовый счета раздельны. Вывод в $ — только на долларовую карту, в ₽ — на рублёвую.
            </Text>
          </View>
        ) : (
          <View style={styles.form}>
            {selectedCard && selectedMeta ? (
              <View style={styles.selectedCardRow}>
                <Text style={styles.selectedCardLabel}>Карта</Text>
                <View style={[styles.selectedCardPill, { backgroundColor: selectedMeta.bg }]}>
                  <Text style={[styles.selectedCardPillText, { color: selectedMeta.fg }]}>
                    {selectedMeta.label} · •••• {selectedCard.last4}
                    {selectedCard.expiryMonth && selectedCard.expiryYear
                      ? ` · ${selectedCard.expiryMonth}/${selectedCard.expiryYear}`
                      : ''}
                  </Text>
                </View>
                <Text style={styles.selectedCardHint}>
                  {selectedCard.accountCurrency === 'RUB'
                    ? 'Карта в рублях: пополнение и вывод только в ₽.'
                    : 'Карта в долларах: пополнение и вывод только в $.'}{' '}
                  {moneyTab === 'deposit'
                    ? 'С карты спишется полная сумма; на брокерский счёт зачислится сумма минус комиссия 0.5%.'
                    : 'На карту поступит указанная сумма; со счёта спишется сумма + комиссия после обработки.'}
                </Text>
              </View>
            ) : (
              <Text style={styles.noCardHint}>Выбери карту выше</Text>
            )}

            {previewCommission != null && parsedAmount != null && selectedCard && (
              <View style={styles.feePreview}>
                <Text style={styles.feePreviewText}>
                  Комиссия 0.5%: {previewCommission.toFixed(moneyCcy === 'RUB' ? 2 : 4)} {moneyCcy === 'RUB' ? '₽' : '$'}
                </Text>
                {moneyTab === 'deposit' && (
                  <Text style={styles.feePreviewSub}>
                    Зачислится на счёт:{' '}
                    {netToAccountAfterDeposit(parsedAmount, moneyCcy).toFixed(moneyCcy === 'RUB' ? 2 : 4)}{' '}
                    {moneyCcy === 'RUB' ? '₽' : '$'}
                  </Text>
                )}
                {moneyTab === 'withdraw' && (
                  <Text style={styles.feePreviewSub}>
                    Со счёта спишется:{' '}
                    {totalDeductedFromAccountOnWithdraw(parsedAmount, moneyCcy).toFixed(moneyCcy === 'RUB' ? 2 : 4)}{' '}
                    {moneyCcy === 'RUB' ? '₽' : '$'}
                  </Text>
                )}
              </View>
            )}

            <View style={styles.ccyRow}>
              <Pressable
                style={[
                  styles.ccyBtn,
                  moneyCcy === 'RUB' && styles.ccyBtnOn,
                  rubCcyDisabled && styles.primaryBtnDisabled,
                ]}
                onPress={() => {
                  if (rubCcyDisabled) return;
                  setMoneyCcy('RUB');
                }}
              >
                <Text style={[styles.ccyText, moneyCcy === 'RUB' && styles.ccyTextOn]}>₽</Text>
              </Pressable>
              <Pressable
                style={[styles.ccyBtn, moneyCcy === 'USD' && styles.ccyBtnOn, usdCcyDisabled && styles.primaryBtnDisabled]}
                onPress={() => {
                  if (usdCcyDisabled) return;
                  setMoneyCcy('USD');
                }}
              >
                <Text style={[styles.ccyText, moneyCcy === 'USD' && styles.ccyTextOn]}>$</Text>
              </Pressable>
            </View>

            <Text style={styles.inputLabel}>Сумма</Text>
            <TextInput
              style={styles.input}
              placeholder="0"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              value={moneyAmount}
              onChangeText={setMoneyAmount}
            />

            <Pressable
              style={[
                styles.primaryBtn,
                withdrawIsRed && { backgroundColor: colors.red },
                withdrawBlocked && styles.primaryBtnDisabled,
              ]}
              onPress={confirm}
              disabled={withdrawBlocked}
            >
              <Text style={styles.primaryBtnText}>
                {withdrawBlocked ? 'Ожидайте текущий вывод' : moneyTab === 'deposit' ? 'Пополнить' : 'Вывести'}
              </Text>
            </Pressable>
          </View>
        )}
            </>
            ) : null}

            {walletFundsSeg === 'crypto' ? (
        <View
          onLayout={(e) => {
            cryptoAnchorY.current = e.nativeEvent.layout.y;
          }}
        >
          <Text style={[styles.sectionTitle, { marginTop: 0 }]}>Криптовалюта</Text>

          <View style={[styles.cardsBlock, styles.cryptoWalletsBlock]}>
            <View style={styles.cardsHeaderRow}>
              <Pressable style={styles.cardsCollapseBtn} onPress={() => setWalletsCollapsed((x) => !x)}>
                <Text style={styles.cardsTitle}>Кошельки криптовалюты</Text>
                <Text style={styles.cardsCollapseIcon}>{walletsCollapsed ? '▸' : '▾'}</Text>
              </Pressable>
            </View>
            {!walletsCollapsed && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cardsRow}>
                {wallets.map((w) => {
                  const on = w.id === selectedWalletId;
                  const hidden = !!hiddenBalances[w.id];
                  return (
                    <Pressable
                      key={w.id}
                      style={[
                        styles.cardTile,
                        { backgroundColor: '#0f2a39', borderColor: on ? colors.blue : 'transparent' },
                      ]}
                      onPress={() => setSelectedWalletId(w.id)}
                    >
                      <Text style={[styles.cardBrand, { color: '#8de1ff' }]}>{w.label}</Text>
                      <Text style={[styles.cardNumber, { color: '#d9f5ff' }]}>{walletShortAddress(w.address)}</Text>
                      <Text style={[styles.cardBalance, { color: '#d9f5ff' }]}>
                        {hidden ? '•••••' : `${w.network} · ${w.balanceUsd.toFixed(2)} USDT`}
                      </Text>
                      <View style={styles.cardActionsRow}>
                        <Pressable
                          style={styles.cardActionBtn}
                          onPress={(e) => {
                            e.stopPropagation();
                            setHiddenBalances((prev) => ({ ...prev, [w.id]: !prev[w.id] }));
                          }}
                        >
                          <Ionicons
                            name={hidden ? 'eye-outline' : 'eye-off-outline'}
                            size={17}
                            color="#fff"
                          />
                        </Pressable>
                        <Pressable
                          style={[styles.cardActionBtn, styles.cardActionDelete]}
                          onPress={(e) => {
                            e.stopPropagation();
                            Alert.alert(
                              'Удалить кошелёк?',
                              `${w.label} (${w.network}) будет удалён из списка.`,
                              [
                                { text: 'Отмена', style: 'cancel' },
                                {
                                  text: 'Удалить',
                                  style: 'destructive',
                                  onPress: () => {
                                    const remaining = wallets.filter((x) => x.id !== w.id);
                                    setWallets(remaining);
                                    if (selectedWalletId === w.id) {
                                      setSelectedWalletId(remaining[0]?.id ?? null);
                                    }
                                    setHiddenBalances((prev) => {
                                      const next = { ...prev };
                                      delete next[w.id];
                                      return next;
                                    });
                                  },
                                },
                              ]
                            );
                          }}
                        >
                          <Ionicons name="trash-outline" size={17} color="#fff" />
                        </Pressable>
                      </View>
                    </Pressable>
                  );
                })}

                <Pressable
                  style={[styles.cardAddTile, { backgroundColor: '#0f2a39' }]}
                  onPress={() => {
                    resetAddWalletForm();
                    setAddWalletOpen(true);
                  }}
                >
                  <Text style={styles.cardAddTileText}>+</Text>
                </Pressable>
              </ScrollView>
            )}
          </View>

          <View style={[styles.cryptoSection, { marginTop: 12 }]}>
            <Pressable style={styles.cryptoHeaderBtn} onPress={() => setCryptoCollapsed((v) => !v)}>
              <View style={styles.cryptoTitleRow}>
                <Ionicons name="logo-bitcoin" size={16} color={colors.blue} />
                <Text style={styles.cryptoTitle}>Криптокошелёк USDT</Text>
              </View>
              <Text style={styles.cryptoCollapseIcon}>{cryptoCollapsed ? '▸' : '▾'}</Text>
            </Pressable>
            {!cryptoCollapsed && (
              <>
                <View style={styles.cryptoBalanceRow}>
                  <Text style={[styles.cryptoBalance, { flex: 1 }]} numberOfLines={1}>
                    {hideUsdtBrokerBalance ? '•••••' : formatUsdt(usdtCrypto)}
                  </Text>
                  <Pressable
                    accessibilityLabel={hideUsdtBrokerBalance ? 'Показать баланс USDT' : 'Скрыть баланс USDT'}
                    onPress={() => setHideUsdtBrokerBalance((v) => !v)}
                    hitSlop={8}
                  >
                    <Ionicons
                      name={hideUsdtBrokerBalance ? 'eye-outline' : 'eye-off-outline'}
                      size={22}
                      color={colors.muted}
                    />
                  </Pressable>
                </View>
                <Text style={styles.cryptoSub}>
                  USDT для торговли на крипторынке (отдельно от долларового счёта).
                </Text>
              </>
            )}
          </View>

          <View style={styles.form}>
            <Text style={[styles.cryptoTitle, { marginBottom: 8 }]}>Переводы USDT</Text>
            <Text style={[styles.smallHintText, { marginBottom: 12 }]}>Курс 1 USDT = 1 $ к долларовому счёту.</Text>
            <View style={[styles.tabsRowWrap, styles.tabsRowWrapFirst]}>
              <View style={styles.tabsRow}>
                <Pressable
                  style={[styles.tabBtn, cryptoBridgeTab === 'deposit' && styles.tabBtnOn]}
                  onPress={() => setCryptoBridgeTab('deposit')}
                >
                  <Text style={[styles.tabText, cryptoBridgeTab === 'deposit' && styles.tabTextOn]}>Пополнить</Text>
                </Pressable>
                <Pressable
                  style={[styles.tabBtn, cryptoBridgeTab === 'withdraw' && styles.tabBtnOn]}
                  onPress={() => setCryptoBridgeTab('withdraw')}
                >
                  <Text style={[styles.tabText, cryptoBridgeTab === 'withdraw' && styles.tabTextOn]}>Вывести</Text>
                </Pressable>
              </View>
            </View>
            <Text style={[styles.inputLabel, { marginTop: 14 }]}>Счёт в приложении</Text>
            <View style={styles.tabsRowWrap}>
              <View style={styles.tabsRow}>
                <Pressable
                  style={[styles.tabBtn, cryptoBrokerLeg === 'usd' && styles.tabBtnOn]}
                  onPress={() => setCryptoBrokerLeg('usd')}
                >
                  <Text style={[styles.tabTextCompact, cryptoBrokerLeg === 'usd' && styles.tabTextCompactOn]}>
                    Долларовый счёт
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.tabBtn, cryptoBrokerLeg === 'usdt_crypto' && styles.tabBtnOn]}
                  onPress={() => setCryptoBrokerLeg('usdt_crypto')}
                >
                  <Text style={[styles.tabTextCompact, cryptoBrokerLeg === 'usdt_crypto' && styles.tabTextCompactOn]}>
                    Внешний кошелек
                  </Text>
                </Pressable>
              </View>
            </View>
            <Text style={[styles.smallHintText, { marginTop: 8 }]}>
              {cryptoBrokerLeg === 'usd'
                ? 'Пополнение долларового счёта или вывод на внешний кошелёк в USDT.'
                : 'Пополнение USDT-счёта для торговли или вывод с него на выбранный кошелёк.'}
            </Text>
            {cryptoBrokerLeg === 'usdt_crypto' ? (
              <>
                <Text style={[styles.inputLabel, { marginTop: 14 }]}>Кошелёк для перевода</Text>
                {wallets.length === 0 ? (
                  <Text style={styles.noCardHint}>Добавь кошелёк в списке выше</Text>
                ) : (
                  <ScrollView style={styles.walletPickList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                    {wallets.map((w) => {
                      const on = w.id === selectedWalletId;
                      return (
                        <Pressable
                          key={w.id}
                          style={[styles.walletPickRow, on && styles.walletPickRowOn]}
                          onPress={() => setSelectedWalletId(w.id)}
                        >
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.walletPickLabel} numberOfLines={1}>
                              {w.label}
                            </Text>
                            <Text style={styles.walletPickMeta} numberOfLines={1}>
                              {w.network} · {walletShortAddress(w.address)} · {w.balanceUsd.toFixed(2)} USDT
                            </Text>
                          </View>
                          {on ? <Ionicons name="checkmark-circle" size={22} color={colors.blue} /> : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </>
            ) : null}
            {selectedWallet && wallets.length > 0 ? (
              <Text style={[styles.selectedCardHint, { marginTop: 10 }]}>
                {cryptoBridgeTab === 'deposit'
                  ? cryptoBrokerLeg === 'usdt_crypto'
                    ? 'С выбранного кошелька спишется сумма + 0,5 USDT (сеть); на USDT-счёт для торговли зачислится сумма в USDT.'
                    : 'С выбранного кошелька спишется сумма + 0,5 USDT (сеть); на долларовый счёт зачислится сумма в $.'
                  : cryptoBrokerLeg === 'usdt_crypto'
                    ? 'С USDT-счёта спишется сумма + 0,5 USDT (сеть); на выбранный кошелёк поступит сумма в USDT.'
                    : 'С долларового счёта спишется сумма + 0,5 USDT (сеть); на выбранный кошелёк поступит сумма в USDT.'}
              </Text>
            ) : null}
            {parsedCryptoBridge != null && selectedWallet ? (
              <View style={[styles.feePreview, { marginTop: 10 }]}>
                <Text style={styles.feePreviewSub}>
                  {cryptoBridgeTab === 'deposit'
                    ? cryptoBrokerLeg === 'usdt_crypto'
                      ? `С кошелька: ${(parsedCryptoBridge + 0.5).toFixed(2)} USDT · на USDT-счёт: ${parsedCryptoBridge.toFixed(4)} USDT`
                      : `С кошелька: ${(parsedCryptoBridge + 0.5).toFixed(2)} USDT · на $ счёт: ${parsedCryptoBridge.toFixed(4)} $`
                    : cryptoBrokerLeg === 'usdt_crypto'
                      ? `С USDT-счёта: ${(parsedCryptoBridge + 0.5).toFixed(4)} USDT · в кошелёк: ${parsedCryptoBridge.toFixed(2)} USDT`
                      : `Со счёта $: ${(parsedCryptoBridge + 0.5).toFixed(4)} $ · в кошелёк: ${parsedCryptoBridge.toFixed(2)} USDT`}
                </Text>
              </View>
            ) : null}
            <Text style={styles.inputLabel}>Сумма</Text>
            <TextInput
              style={styles.input}
              placeholder="0"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              value={cryptoBridgeAmount}
              onChangeText={setCryptoBridgeAmount}
            />
            <Pressable
              style={[styles.primaryBtn, cryptoWithdrawBlocked && styles.primaryBtnDisabled]}
              onPress={confirmCryptoBridge}
              disabled={cryptoWithdrawBlocked}
            >
              <Text style={styles.primaryBtnText}>
                {cryptoWithdrawBlocked
                  ? 'Ожидайте текущий вывод'
                  : cryptoBridgeTab === 'deposit'
                    ? cryptoBrokerLeg === 'usdt_crypto'
                      ? 'Зачислить на USDT-счёт'
                      : 'Зачислить на $ счёт'
                    : 'Вывести в USDT'}
              </Text>
            </Pressable>
          </View>
        </View>
            ) : null}
      </ScrollView>

        <Modal
          visible={addCardOpen}
          transparent
          animationType="fade"
          onRequestClose={() => {
            resetAddCardForm();
            setAddCardOpen(false);
          }}
        >
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.modalBackdrop}>
              <View style={styles.modalCard}>
                <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                  <View style={styles.modalHeaderRow}>
                    <Text style={styles.modalTitle}>
                      {addCardStep === 'otp' ? 'Код из уведомления' : 'Добавить карту'}
                    </Text>
                    <Pressable
                      style={styles.modalCloseBtn}
                      onPress={() => {
                        resetAddCardForm();
                        setAddCardOpen(false);
                      }}
                    >
                      <Text style={styles.modalCloseBtnText}>✕</Text>
                    </Pressable>
                  </View>

                  {addCardStep === 'otp' ? (
                    <>
                      <Text style={styles.modalHint}>
                        Мы отправили 4-значный код в уведомления этого телефона. Введите его ниже. Если уведомлений
                        нет — разрешите их для приложения или проверьте всплывающее окно с кодом.
                      </Text>
                      <Text style={styles.modalInputLabel}>Код подтверждения</Text>
                      <TextInput
                        style={styles.modalInput}
                        placeholder="0000"
                        placeholderTextColor={colors.muted}
                        keyboardType="number-pad"
                        maxLength={4}
                        value={cardOtp}
                        onChangeText={(t) => setCardOtp(t.replace(/\D/g, '').slice(0, 4))}
                      />
                      <Pressable
                        style={styles.modalPrimaryBtn}
                        onPress={async () => {
                          const entered = cardOtp.replace(/\D/g, '');
                          if (entered.length !== 4) {
                            Alert.alert('Код', 'Введите 4 цифры');
                            return;
                          }
                          if (entered !== expectedOtpRef.current) {
                            Alert.alert('Код', 'Неверный код. Проверьте уведомление или запросите новый.');
                            return;
                          }
                          const res = await addCard({
                            brand: cardBrand,
                            accountCurrency: cardAccountCurrency,
                            pan: cardPan,
                            expiry: cardExpiry,
                            cvv: cardCvv,
                            holderName: cardHolder,
                          });
                          if (!res.ok) {
                            Alert.alert('Карта', res.error);
                            return;
                          }
                          resetAddCardForm();
                          setAddCardOpen(false);
                        }}
                      >
                        <Text style={styles.modalPrimaryBtnText}>Подтвердить и добавить карту</Text>
                      </Pressable>
                      <Pressable
                        style={[styles.modalPrimaryBtn, { backgroundColor: colors.card, marginTop: 10 }]}
                        onPress={async () => {
                          const code = generateOtp4();
                          expectedOtpRef.current = code;
                          setCardOtp('');
                          try {
                            await sendCardVerificationCode(code);
                          } catch {
                            Alert.alert('Код подтверждения карты', `Введите код: ${code}`);
                          }
                        }}
                      >
                        <Text style={[styles.modalPrimaryBtnText, { color: colors.text }]}>Отправить код снова</Text>
                      </Pressable>
                      <Pressable
                        style={{ marginTop: 12, paddingVertical: 10, alignItems: 'center' }}
                        onPress={() => {
                          setAddCardStep('form');
                          setCardOtp('');
                        }}
                      >
                        <Text style={{ color: colors.blue, fontWeight: '700' }}>← Назад к данным карты</Text>
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Text style={styles.modalInputLabel}>Имя и фамилия на карте</Text>
                      <TextInput
                        style={styles.modalInput}
                        placeholder="IVAN IVANOV"
                        placeholderTextColor={colors.muted}
                        autoCapitalize="characters"
                        value={cardHolder}
                        onChangeText={setCardHolder}
                      />

                      <Text style={styles.modalInputLabel}>Номер карты</Text>
                      <TextInput
                        style={styles.modalInput}
                        placeholder="13–19 цифр, напр. 4111 1111 1111 1111"
                        placeholderTextColor={colors.muted}
                        keyboardType="number-pad"
                        value={cardPan}
                        onChangeText={(t) => setCardPan(formatPanGroups(t))}
                      />

                      <View style={styles.modalRow2}>
                        <View style={styles.modalCol}>
                          <Text style={styles.modalInputLabel}>Срок (ММ/ГГ)</Text>
                          <TextInput
                            style={styles.modalInput}
                            placeholder="ММ/ГГ"
                            placeholderTextColor={colors.muted}
                            keyboardType="number-pad"
                            maxLength={5}
                            value={cardExpiry}
                            onChangeText={(t) => setCardExpiry(formatExpiryDigits(t))}
                          />
                        </View>
                        <View style={styles.modalCol}>
                          <Text style={styles.modalInputLabel}>CVV / CVC</Text>
                          <TextInput
                            style={styles.modalInput}
                            placeholder="•••"
                            placeholderTextColor={colors.muted}
                            keyboardType="number-pad"
                            maxLength={4}
                            secureTextEntry
                            value={cardCvv}
                            onChangeText={(t) => setCardCvv(t.replace(/\D/g, '').slice(0, 4))}
                          />
                        </View>
                      </View>

                      <Text style={styles.modalHint}>
                        Полный номер и CVV не сохраняются и не передаются на сервер. В приложении хранятся только
                        последние 4 цифры, срок и имя для отображения. Проверка номера — по алгоритму Луна (подходит
                        Visa/Mastercard/МИР и др., 13–19 цифр).
                      </Text>

                      <Text style={styles.modalInputLabel}>Платёжная система</Text>
                      <View style={styles.modalBrandRow}>
                        {(['visa', 'mastercard', 'mir'] as CardBrand[]).map((b) => {
                          const meta = brandMeta[b];
                          const on = cardBrand === b;
                          return (
                            <Pressable
                              key={b}
                              style={[
                                styles.modalBrandBtn,
                                on && styles.modalBrandBtnOn,
                                { backgroundColor: on ? meta.bg : colors.bg },
                              ]}
                              onPress={() => setCardBrand(b)}
                            >
                              <Text style={[styles.modalBrandText, on && { color: meta.fg }]}>{meta.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>

                      <Text style={styles.modalInputLabel}>Валюта счёта карты</Text>
                      <View style={styles.modalBrandRow}>
                        <Pressable
                          style={[styles.modalBrandBtn, cardAccountCurrency === 'RUB' && styles.modalBrandBtnOn]}
                          onPress={() => setCardAccountCurrency('RUB')}
                        >
                          <Text style={styles.modalBrandText}>₽ Рубли</Text>
                        </Pressable>
                        <Pressable
                          style={[styles.modalBrandBtn, cardAccountCurrency === 'USD' && styles.modalBrandBtnOn]}
                          onPress={() => setCardAccountCurrency('USD')}
                        >
                          <Text style={styles.modalBrandText}>$ Доллары</Text>
                        </Pressable>
                      </View>

                      <Pressable
                        style={styles.modalPrimaryBtn}
                        onPress={async () => {
                          const draft = {
                            brand: cardBrand,
                            accountCurrency: cardAccountCurrency,
                            pan: cardPan,
                            expiry: cardExpiry,
                            cvv: cardCvv,
                            holderName: cardHolder,
                          };
                          const v = validateCardForm(draft);
                          if (!v.ok) {
                            Alert.alert('Карта', v.error);
                            return;
                          }
                          const code = generateOtp4();
                          expectedOtpRef.current = code;
                          try {
                            await sendCardVerificationCode(code);
                          } catch {
                            Alert.alert('Код подтверждения карты', `Введите код: ${code}`);
                          }
                          setCardOtp('');
                          setAddCardStep('otp');
                        }}
                      >
                        <Text style={styles.modalPrimaryBtnText}>Получить код в уведомлении</Text>
                      </Pressable>
                    </>
                  )}
                </ScrollView>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
        <Modal visible={addWalletOpen} transparent animationType="fade">
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeaderRow}>
                <Text style={styles.modalTitle}>Добавить кошелёк криптовалюты</Text>
                <Pressable style={styles.modalCloseBtn} onPress={() => setAddWalletOpen(false)}>
                  <Text style={styles.modalCloseBtnText}>✕</Text>
                </Pressable>
              </View>

              <Text style={styles.modalInputLabel}>Название</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="Binance, Bybit, TrustWallet..."
                placeholderTextColor={colors.muted}
                value={walletLabel}
                onChangeText={setWalletLabel}
              />

              <Text style={styles.modalInputLabel}>Адрес</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="T... / 0x..."
                placeholderTextColor={colors.muted}
                value={walletAddress}
                onChangeText={setWalletAddress}
              />

              <View style={styles.modalBrandRow}>
                {(['TRC20', 'ERC20', 'BEP20'] as const).map((n) => (
                  <Pressable
                    key={n}
                    style={[styles.modalBrandBtn, walletNetwork === n && styles.modalBrandBtnOn]}
                    onPress={() => setWalletNetwork(n)}
                  >
                    <Text style={styles.modalBrandText}>{n}</Text>
                  </Pressable>
                ))}
              </View>

              <Pressable
                style={styles.modalPrimaryBtn}
                onPress={() => {
                  if (!walletLabel.trim() || !walletAddress.trim()) {
                    Alert.alert('Кошелёк', 'Укажи название и адрес');
                    return;
                  }
                  const next: CryptoWallet = {
                    id: `cw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    label: walletLabel.trim(),
                    address: walletAddress.trim(),
                    network: walletNetwork,
                    balanceUsd: 1000,
                  };
                  setWallets((prev) => [next, ...prev]);
                  setSelectedWalletId(next.id);
                  setWalletLabel('');
                  setWalletAddress('');
                  setAddWalletOpen(false);
                }}
              >
                <Text style={styles.modalPrimaryBtnText}>Добавить</Text>
              </Pressable>
            </View>
          </View>
        </Modal>

      {(!pinHash || fundsUnlocked) && (
        <>
          {fabOpen ? <Pressable style={styles.fabBackdrop} onPress={closeFab} /> : null}
          <View style={[styles.fabWrap, { bottom: fabBottom }]} pointerEvents="box-none">
            <Animated.View
              style={[
                styles.fabSubOuter,
                {
                  opacity: fabSubOpacity,
                  transform: [{ translateY: fabSubLift }, { scale: fabSubScale }],
                },
              ]}
              pointerEvents={fabOpen ? 'auto' : 'none'}
            >
              {fabBranch === null ? (
                <>
                  <Pressable style={styles.fabSubBtn} onPress={() => setFabBranch('transfer')}>
                    <Ionicons name="arrow-down-outline" size={22} color={colors.blue} />
                    <Text style={styles.fabSubLabel}>Перевод</Text>
                  </Pressable>
                  <Pressable style={styles.fabSubBtn} onPress={() => setFabBranch('withdraw')}>
                    <Ionicons name="arrow-up-outline" size={22} color={colors.blue} />
                    <Text style={styles.fabSubLabel}>Вывод</Text>
                  </Pressable>
                </>
              ) : fabBranch === 'transfer' ? (
                <>
                  <View style={styles.fabBranchRow}>
                    <Pressable
                      style={styles.fabBranchIconBtn}
                      onPress={fabTransferFiat}
                      accessibilityLabel="Перевод, деньги"
                    >
                      <Ionicons name="cash" size={26} color={colors.blue} />
                      <Text style={styles.fabBranchIconLabel}>Деньги</Text>
                    </Pressable>
                    <Pressable
                      style={styles.fabBranchIconBtn}
                      onPress={fabTransferCrypto}
                      accessibilityLabel="Перевод, криптовалюта"
                    >
                      <Ionicons name="logo-bitcoin" size={26} color={colors.blue} />
                      <Text style={styles.fabBranchIconLabel}>Крипта</Text>
                    </Pressable>
                  </View>
                  <Pressable style={styles.fabSubBtn} onPress={() => setFabBranch(null)}>
                    <Ionicons name="chevron-back" size={22} color={colors.blue} />
                    <Text style={styles.fabSubLabel}>Назад</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <View style={styles.fabBranchRow}>
                    <Pressable
                      style={styles.fabBranchIconBtn}
                      onPress={fabWithdrawFiat}
                      accessibilityLabel="Вывод, деньги"
                    >
                      <Ionicons name="cash" size={26} color={colors.blue} />
                      <Text style={styles.fabBranchIconLabel}>Деньги</Text>
                    </Pressable>
                    <Pressable
                      style={styles.fabBranchIconBtn}
                      onPress={fabWithdrawCrypto}
                      accessibilityLabel="Вывод, криптовалюта"
                    >
                      <Ionicons name="logo-bitcoin" size={26} color={colors.blue} />
                      <Text style={styles.fabBranchIconLabel}>Крипта</Text>
                    </Pressable>
                  </View>
                  <Pressable style={styles.fabSubBtn} onPress={() => setFabBranch(null)}>
                    <Ionicons name="chevron-back" size={22} color={colors.blue} />
                    <Text style={styles.fabSubLabel}>Назад</Text>
                  </Pressable>
                </>
              )}
              {fabBranch === null ? (
                <>
                  <Pressable
                    style={[styles.fabSubBtn, moneyTab === 'exchange' && styles.fabSubBtnOn]}
                    onPress={fabGoExchange}
                  >
                    <Ionicons name="swap-horizontal-outline" size={22} color={colors.blue} />
                    <Text style={styles.fabSubLabel}>Обмен ₽ / $</Text>
                  </Pressable>
                  <Pressable style={styles.fabSubBtn} onPress={fabGoHistory}>
                    <Ionicons name="time-outline" size={22} color={colors.blue} />
                    <Text style={styles.fabSubLabel}>История</Text>
                  </Pressable>
                  <Pressable style={styles.fabSubBtn} onPress={fabAddCard}>
                    <Ionicons name="card-outline" size={22} color={colors.blue} />
                    <Text style={styles.fabSubLabel}>Новая карта</Text>
                  </Pressable>
                  <Pressable style={styles.fabSubBtn} onPress={fabAddWallet}>
                    <Ionicons name="wallet-outline" size={22} color={colors.blue} />
                    <Text style={styles.fabSubLabel}>Новый кошелёк USDT</Text>
                  </Pressable>
                  <Pressable style={styles.fabSubBtn} onPress={fabScrollCrypto}>
                    <Ionicons name="logo-bitcoin" size={22} color={colors.blue} />
                    <Text style={styles.fabSubLabel}>Криптовалюта</Text>
                  </Pressable>
                </>
              ) : null}
            </Animated.View>
            <Animated.View style={{ transform: [{ rotate: fabRotate }] }}>
              <Pressable
                style={[styles.fabMainBtn, walletEmbedded && { backgroundColor: walletChrome.accent }]}
                onPress={toggleFab}
                accessibilityRole="button"
                accessibilityLabel="Действия с кошельком"
                accessibilityState={{ expanded: fabOpen }}
              >
                <Ionicons name="add" size={30} color="#fff" />
              </Pressable>
            </Animated.View>
          </View>
        </>
      )}

    </View>
  );
}
