import type { CompositeNavigationProp } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DraggableFlatList, {
  ScaleDecorator,
  ShadowDecorator,
  type RenderItemParams,
} from 'react-native-draggable-flatlist';
import { MARKET_TAB_LABEL } from '../constants/marketPresets';
import { CRYPTO_WALLETS_STORAGE_KEY } from '../constants/wallets';
import { usePortfolio } from '../context/PortfolioContext';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { androidFlatListPerf } from '../utils/androidPerf';
import { softElevation } from '../theme/elevation';
import { cardBase, raisedRow } from '../theme/viewStyles';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';
import { useInstrumentActionSheet } from '../hooks/useInstrumentActionSheet';
import type { Holding, LimitOrder, Market } from '../types';
import {
  formatMoney,
  formatPercent,
  formatRubUsdApprox,
  formatUsdRubApprox,
  formatUsdt,
  roundMoney,
} from '../utils/format';
import { AssetIcon } from '../components/AssetIcon';
import { InstrumentTapSurface } from '../components/InstrumentTapSurface';
import { ContextHintBanner } from '../components/ContextHintBanner';
import { CbrRatesPanel } from '../components/CbrRatesPanel';
import { MarketPulseCard } from '../components/MarketPulseCard';
import { WeeklyQuestCard } from '../components/WeeklyQuestCard';
import { PortfolioPositionMarketWheel, type PortfolioMarketFilter } from '../components/PortfolioPositionMarketWheel';
import { QuoteIntervalPicker } from '../components/QuoteIntervalPicker';
import { SoftSurface } from '../components/ui/SoftSurface';
import { QuoteTick } from '../components/QuoteTick';
import {
  hiddenPortfolioBlocks,
  loadPortfolioHomeOrder,
  normalizePortfolioHomeOrder,
  PORTFOLIO_HOME_BLOCK_IDS,
  PORTFOLIO_HOME_BLOCK_LABEL,
  savePortfolioHomeOrder,
  type PortfolioHomeBlockId,
} from '../utils/portfolioHomeLayout';

const SAVINGS_BLOCK_COLLAPSED_KEY = '@invest_sim_home_savings_block_collapsed_v1';

/** Маска сумм при включённом «скрыть баланс» в портфеле */
const BALANCE_HIDDEN_PLACEHOLDER = '••••••';

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

const NAME_BY_SYMBOL: Record<string, string> = {
  SBER: 'Сбербанк',
  GAZP: 'Газпром',
  LKOH: 'ЛУКОЙЛ',
  YDEX: 'Яндекс',
  YNDX: 'Яндекс',
  TATN: 'Татнефть',
  NVTK: 'НОВАТЭК',
  ROSN: 'Роснефть',
  VTBR: 'ВТБ',
  MGNT: 'Магнит',
  CHMF: 'Северсталь',
  BTCUSDT: 'Bitcoin',
  ETHUSDT: 'Ethereum',
  BNBUSDT: 'BNB',
  SOLUSDT: 'Solana',
  XRPUSDT: 'XRP',
  TONUSDT: 'Toncoin',
  AAPL: 'Apple',
  MSFT: 'Microsoft',
  GOOGL: 'Alphabet',
  AMZN: 'Amazon',
  TSLA: 'Tesla',
  NVDA: 'NVIDIA',
  META: 'Meta',
};

function resolvePositionName(input: { name?: string; symbol: string; displaySymbol: string }): string {
  const explicit = (input.name ?? '').trim();
  if (explicit.length > 0 && explicit !== input.displaySymbol) return explicit;
  const key = input.symbol.toUpperCase().trim();
  return NAME_BY_SYMBOL[key] ?? input.displaySymbol ?? key;
}

function mkDesc(m: Market, label: string, symbol: string): string {
  switch (m) {
    case 'moex':
      return `Акция MOEX: ${label}`;
    case 'bonds':
      return `Облигация (TQOB): ${label}`;
    case 'futures':
      return `Фьючерсы FORTS (RFUD): ${label}`;
    case 'funds':
      return `ETF / БПИФ (TQTF): ${label}`;
    case 'crypto':
      return `Binance Spot: ${symbol.toUpperCase()}`;
    case 'global':
      return `Мир (Yahoo/Stooq): ${label}`;
    case 'metals':
      return `Металлы MOEX (FORTS): ${label}`;
  }
}

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation<Nav>();
  const { colors, isDark, tokens, softUi, modalBackdrop, modalSurface } = useTheme();
  const {
    fontScale,
    portfolioDisplayCurrency,
    setPortfolioDisplayCurrency,
    portfolioBalanceHidden,
    setPortfolioBalanceHidden,
  } = usePrefs();
  const {
    rub,
    usd,
    usdtCrypto,
    holdings,
    savings,
    lastPrices,
    quoteTrend,
    refreshLastPrices,
    refreshFx,
    portfolioInDisplay,
    usdRub,
    eurRub,
    cnyRub,
    cbrRateDate,
    fxDayChange,
    limitOrders,
    cancelLimitOrder,
    quoteRefreshMeta,
  } = usePortfolio();

  const { open: openInstrumentMenu, sheet: instrumentSheet } = useInstrumentActionSheet();
  const rowRipple = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.07)';

  const refreshFxRef = useRef(refreshFx);
  const refreshLastPricesRef = useRef(refreshLastPrices);
  refreshFxRef.current = refreshFx;
  refreshLastPricesRef.current = refreshLastPrices;

  const [cryptoWalletsOffchainUsd, setCryptoWalletsOffchainUsd] = useState(0);
  const [limitOrdersModalOpen, setLimitOrdersModalOpen] = useState(false);
  const [positionFilter, setPositionFilter] = useState<PortfolioMarketFilter>('all');
  const [capitalOpen, setCapitalOpen] = useState(false);
  const [metalsOpen, setMetalsOpen] = useState(false);
  const [cryptoOpen, setCryptoOpen] = useState(false);
  const [savingsOpen, setSavingsOpen] = useState(true);
  const [portfolioBlockOrder, setPortfolioBlockOrder] = useState<PortfolioHomeBlockId[]>([...PORTFOLIO_HOME_BLOCK_IDS]);
  const [layoutEditMode, setLayoutEditMode] = useState(false);
  const [draftOrder, setDraftOrder] = useState<PortfolioHomeBlockId[]>([...PORTFOLIO_HOME_BLOCK_IDS]);

  useEffect(() => {
    void (async () => {
      const o = await loadPortfolioHomeOrder();
      setPortfolioBlockOrder(o);
      setDraftOrder(o);
    })();
  }, []);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        try {
          const raw = await AsyncStorage.getItem(CRYPTO_WALLETS_STORAGE_KEY);
          if (!raw) {
            setCryptoWalletsOffchainUsd(0);
            return;
          }
          const parsed = JSON.parse(raw) as { balanceUsd?: number }[];
          if (!Array.isArray(parsed)) return;
          const sum = parsed.reduce((s, w) => s + (typeof w.balanceUsd === 'number' ? w.balanceUsd : 0), 0);
          setCryptoWalletsOffchainUsd(roundMoney(sum, 2));
        } catch {
          setCryptoWalletsOffchainUsd(0);
        }
      })();
    }, [])
  );

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        try {
          const raw = await AsyncStorage.getItem(SAVINGS_BLOCK_COLLAPSED_KEY);
          if (raw === '1') setSavingsOpen(false);
          else if (raw === '0') setSavingsOpen(true);
        } catch {
          // ignore
        }
      })();
    }, [])
  );

  useEffect(() => {
    void AsyncStorage.setItem(SAVINGS_BLOCK_COLLAPSED_KEY, savingsOpen ? '0' : '1');
  }, [savingsOpen]);

  const cryptoPositionsUsd = useMemo(() => {
    let m = 0;
    for (const h of holdings) {
      if (h.market !== 'crypto') continue;
      const px = lastPrices[h.key] ?? h.avgCost;
      m += h.quantity * px;
    }
    return roundMoney(m, 2);
  }, [holdings, lastPrices]);

  const openSavings = useMemo(() => savings.filter((s) => s.status === 'open'), [savings]);
  const openPiggy = useMemo(() => openSavings.filter((s) => s.kind === 'piggy'), [openSavings]);
  const openDeposits = useMemo(() => openSavings.filter((s) => s.kind === 'deposit'), [openSavings]);
  const openPiggyRub = useMemo(
    () => roundMoney(openPiggy.filter((s) => s.currency === 'RUB').reduce((sum, s) => sum + s.principal, 0), 2),
    [openPiggy]
  );
  const openPiggyUsd = useMemo(
    () => roundMoney(openPiggy.filter((s) => s.currency === 'USD').reduce((sum, s) => sum + s.principal, 0), 4),
    [openPiggy]
  );
  const openDepositsRub = useMemo(
    () => roundMoney(openDeposits.filter((s) => s.currency === 'RUB').reduce((sum, s) => sum + s.principal, 0), 2),
    [openDeposits]
  );
  const openDepositsUsd = useMemo(
    () => roundMoney(openDeposits.filter((s) => s.currency === 'USD').reduce((sum, s) => sum + s.principal, 0), 4),
    [openDeposits]
  );

  const cryptoTradingTotalUsd = useMemo(
    () => roundMoney(usdtCrypto + cryptoPositionsUsd, 2),
    [usdtCrypto, cryptoPositionsUsd]
  );
  const metalHoldings = useMemo(() => holdings.filter((h) => h.market === 'metals'), [holdings]);
  const metalPositionsUsd = useMemo(() => {
    let m = 0;
    for (const h of metalHoldings) {
      const px = lastPrices[h.key] ?? h.avgCost;
      m += h.quantity * px;
    }
    return roundMoney(m, 2);
  }, [metalHoldings, lastPrices]);

  const filteredHoldings = useMemo(() => {
    if (positionFilter === 'all') return holdings;
    return holdings.filter((h) => h.market === positionFilter);
  }, [holdings, positionFilter]);

  const openPortfolioPositionMenu = useCallback(
    (item: Holding) => {
      const resolvedName = resolvePositionName({
        name: item.name,
        symbol: item.symbol,
        displaySymbol: item.displaySymbol,
      });
      const px = lastPrices[item.key] ?? null;
      const cost = item.quantity * item.avgCost;
      const val = px != null ? item.quantity * px : null;
      const pnl = val != null ? val - cost : null;
      const pct = cost > 0 && pnl != null ? (pnl / cost) * 100 : undefined;
      openInstrumentMenu({
        market: item.market,
        symbol: item.symbol,
        displaySymbol: item.displaySymbol,
        name: resolvedName,
        description: mkDesc(item.market, resolvedName, item.symbol),
        sourceLabel: 'Портфель (главная)',
        ...(pct != null && Number.isFinite(pct) ? { changePct: pct } : {}),
        ...(px != null && Number.isFinite(px) ? { price: px } : {}),
      });
    },
    [lastPrices, openInstrumentMenu]
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        rootContent: { paddingHorizontal: tokens.space.sm, paddingBottom: 220 },
        currencySegmentRow: {
          marginBottom: tokens.space.lg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        },
        currencySegmentWrap: {
          flexDirection: 'row',
          alignSelf: 'flex-start',
          gap: 2,
          padding: 2,
          borderRadius: 10,
          backgroundColor: colors.surfaceMuted,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        currencySegmentBtn: {
          minWidth: 34,
          paddingVertical: 5,
          paddingHorizontal: 8,
          borderRadius: 8,
          alignItems: 'center',
          justifyContent: 'center',
        },
        currencySegmentBtnOn: {
          backgroundColor: colors.card,
          ...softElevation(isDark),
        },
        currencySegmentText: { color: colors.muted, fontWeight: '800', fontSize: 13, letterSpacing: 0.2 },
        currencySegmentTextOn: { color: colors.text },
        positionsQuoteDynamics: {
          marginTop: tokens.space.md,
          marginHorizontal: -tokens.space.xs,
          paddingHorizontal: tokens.space.sm,
          paddingVertical: tokens.space.md,
          alignSelf: 'center',
          width: '94%',
        },
        subMuted: { color: colors.muted, fontSize: 12, marginTop: 4 },
        compactBar: {
          marginTop: 0,
          paddingVertical: tokens.space.md,
          paddingHorizontal: tokens.space.xl,
          borderRadius: tokens.radii.card,
          ...raisedRow(colors, isDark, tokens, softUi),
        },
        collHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
        compactEq: {
          color: colors.text,
          fontSize: 24 * fontScale,
          fontWeight: '800',
          letterSpacing: -0.3,
          fontVariant: ['tabular-nums'],
        },
        compactPnl: {
          fontSize: 15 * fontScale,
          fontWeight: '700',
          marginTop: tokens.space.sm,
          fontVariant: ['tabular-nums'],
        },
        card: {
          marginTop: tokens.space.lg,
          padding: tokens.space.xl,
          borderRadius: tokens.radii.card,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        label: { color: colors.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' },
        big: { color: colors.text, fontSize: 22 * fontScale, fontWeight: '800', marginTop: 6, letterSpacing: -0.2 },
        walletBox: {
          marginTop: tokens.space.md,
          padding: tokens.space.lg,
          borderRadius: tokens.radii.xl,
          backgroundColor: colors.surfaceMuted,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        walletLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 6, gap: 8 },
        walletLineFirst: { marginTop: 0 },
        walletLabel: { flex: 1, minWidth: 0, color: colors.muted, fontSize: 12, fontWeight: '700' },
        walletAmt: { flexShrink: 0, maxWidth: '50%', color: colors.text, fontSize: 14, fontWeight: '800', textAlign: 'right' },
        positionsSection: { marginTop: 6, marginBottom: 10 },
        section: {
          color: colors.text,
          fontSize: 18 * fontScale,
          fontWeight: '800',
          marginTop: 8,
          marginBottom: 12,
          letterSpacing: -0.2,
        },
        positionsCard: {
          borderRadius: tokens.radii.card,
          overflow: 'hidden',
          ...cardBase(colors, isDark, tokens, softUi),
        },
        positionsCardInner: { paddingBottom: 4 },
        row: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          minHeight: 72,
          paddingVertical: tokens.space.md,
          paddingHorizontal: tokens.space.lg,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        rowLast: { borderBottomWidth: 0 },
        left: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.md, flex: 1, minWidth: 0 },
        leftText: { flex: 1, minWidth: 0, justifyContent: 'center' },
        name: { color: colors.text, fontSize: 15 * fontScale, fontWeight: '800' },
        tickerMarketRow: {
          flexDirection: 'row',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: tokens.space.xs,
          marginTop: tokens.space.xs,
        },
        tickerSemibold: { color: colors.text, fontSize: 14 * fontScale, fontWeight: '700' },
        marketDot: { color: colors.muted, fontSize: 13, fontWeight: '600' },
        marketTag: { color: colors.muted, fontSize: 12, fontWeight: '600' },
        qty: { color: colors.text, fontWeight: '600' },
        empty: { color: colors.muted, paddingVertical: 20, paddingHorizontal: 8, textAlign: 'center' },
        positionPnl: {
          marginTop: tokens.space.sm,
          fontSize: 12,
          fontWeight: '700',
          fontVariant: ['tabular-nums'],
        },
        positionValue: {
          color: colors.text,
          fontWeight: '800',
          marginTop: tokens.space.xs,
          fontSize: 14 * fontScale,
          fontVariant: ['tabular-nums'],
        },
        modalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        modalCard: {
          backgroundColor: modalSurface(colors.card),
          borderTopLeftRadius: tokens.radii.xxl + 4,
          borderTopRightRadius: tokens.radii.xxl + 4,
          padding: tokens.space.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          maxHeight: '85%',
        },
        modalTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
        modalCloseRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
        limitRow: {
          paddingVertical: tokens.space.md,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
          gap: tokens.space.sm,
        },
        limitSideBuy: { color: colors.green, fontWeight: '900', fontSize: 15 },
        limitSideSell: { color: colors.red, fontWeight: '900', fontSize: 15 },
        limitMeta: { color: colors.muted, fontSize: 12, fontWeight: '600' },
        limitCancelBtn: {
          alignSelf: 'flex-start',
          marginTop: 6,
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        limitCancelText: { color: colors.red, fontWeight: '800', fontSize: 13 },
        heroRate: { color: colors.muted, fontSize: 11, fontWeight: '600', marginTop: 8, lineHeight: 16 },
      }),
    [colors, fontScale, isDark, tokens, softUi, modalBackdrop, modalSurface]
  );

  /** Рефы: иначе при смене identity refreshLastPrices эффект перезапускается на каждом фокусе → цикл обновлений. */
  useFocusEffect(
    useCallback(() => {
      void refreshFxRef.current();
      void refreshLastPricesRef.current();
    }, [])
  );

  const pnlColor =
    portfolioInDisplay.unrealizedPnl > 0
      ? colors.green
      : portfolioInDisplay.unrealizedPnl < 0
        ? colors.red
        : colors.muted;

  const hidePortfolioMoney = portfolioBalanceHidden;
  const maskMoney = (amount: number, cur: 'RUB' | 'USD') =>
    hidePortfolioMoney ? BALANCE_HIDDEN_PLACEHOLDER : formatMoney(amount, cur);
  const maskUsdt = (amount: number) => (hidePortfolioMoney ? BALANCE_HIDDEN_PLACEHOLDER : formatUsdt(amount));

  const confirmCancelLimit = (o: LimitOrder) => {
    const ccy = o.settlement === 'RUB' ? '₽' : '$';
    const dec = o.market === 'crypto' && o.limitPrice < 10 ? 4 : 2;
    Alert.alert(
      'Снять заявку?',
      `${o.side === 'buy' ? 'Покупка' : 'Продажа'} ${o.quantity} шт. ${o.displaySymbol} по ${o.limitPrice.toFixed(dec)} ${ccy}`,
      [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Снять', style: 'destructive', onPress: () => cancelLimitOrder(o.id) },
      ]
    );
  };

  const renderLimitOrderRow = ({ item: o }: { item: LimitOrder }) => {
    const ccy = o.settlement === 'RUB' ? '₽' : '$';
    const dec = o.market === 'crypto' && o.limitPrice < 10 ? 4 : 2;
    const created = new Date(o.createdAt).toLocaleString('ru-RU', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    return (
      <View style={styles.limitRow}>
        <Text style={o.side === 'buy' ? styles.limitSideBuy : styles.limitSideSell}>
          {o.side === 'buy' ? 'Покупка' : 'Продажа'} · {o.displaySymbol}
        </Text>
        <Text style={styles.limitMeta}>
          {o.name} · {o.quantity} шт. · лимит{' '}
          {hidePortfolioMoney ? BALANCE_HIDDEN_PLACEHOLDER : `${o.limitPrice.toFixed(dec)} ${ccy}`} · {created}
        </Text>
        <Pressable style={styles.limitCancelBtn} onPress={() => confirmCancelLimit(o)}>
          <Text style={styles.limitCancelText}>Снять заявку</Text>
        </Pressable>
      </View>
    );
  };

  const activeOrder = layoutEditMode
    ? draftOrder
    : portfolioBlockOrder.length > 0
      ? portfolioBlockOrder
      : [...PORTFOLIO_HOME_BLOCK_IDS];

  const portfolioListExtraData = useMemo(
    () => ({
      totalEq: portfolioInDisplay.totalEquity,
      cur: portfolioDisplayCurrency,
      holdingsN: holdings.length,
      quoteFail: quoteRefreshMeta?.failures ?? 0,
      savingsN: openSavings.length,
      hideMoney: portfolioBalanceHidden,
    }),
    [
      portfolioInDisplay.totalEquity,
      portfolioDisplayCurrency,
      holdings.length,
      quoteRefreshMeta?.failures,
      openSavings.length,
      portfolioBalanceHidden,
    ]
  );

  const removeBlockFromDraft = (blockId: PortfolioHomeBlockId) => {
    setDraftOrder((prev) => prev.filter((id) => id !== blockId));
  };

  const addBlockToDraft = (blockId: PortfolioHomeBlockId) => {
    setDraftOrder((prev) => (prev.includes(blockId) ? prev : [...prev, blockId]));
  };

  const resolvedSavedOrder = (): PortfolioHomeBlockId[] =>
    portfolioBlockOrder.length > 0 ? portfolioBlockOrder : [...PORTFOLIO_HOME_BLOCK_IDS];

  const enterLayoutEdit = () => {
    setDraftOrder([...resolvedSavedOrder()]);
    setLayoutEditMode(true);
  };

  const saveLayout = async () => {
    await savePortfolioHomeOrder(draftOrder);
    setPortfolioBlockOrder(normalizePortfolioHomeOrder(draftOrder));
    setLayoutEditMode(false);
  };

  const cancelLayout = () => {
    setDraftOrder([...resolvedSavedOrder()]);
    setLayoutEditMode(false);
  };

  const renderPortfolioBlock = (blockId: PortfolioHomeBlockId): React.ReactNode => {
    switch (blockId) {
      case 'quoteWarning': {
        if (quoteRefreshMeta && quoteRefreshMeta.failures > 0) {
          return (
            <Pressable
              onPress={() => void refreshLastPrices()}
              style={{
                marginBottom: 10,
                padding: 12,
                borderRadius: 12,
                backgroundColor: colors.surfaceMuted,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
              }}
              accessibilityRole="button"
              accessibilityLabel="Обновить котировки, часть из кэша"
            >
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
                Сеть: {quoteRefreshMeta.failures} из {quoteRefreshMeta.total} котировок — подставлена цена входа. Нажмите,
                чтобы обновить.
              </Text>
            </Pressable>
          );
        }
        if (layoutEditMode) {
          return (
            <View
              style={{
                marginBottom: 10,
                padding: 12,
                borderRadius: 12,
                backgroundColor: colors.surfaceMuted,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
              }}
            >
              <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '600' }}>
                Предупреждение о котировках появится при ошибках загрузки.
              </Text>
            </View>
          );
        }
        return null;
      }
      case 'capital':
        return (
          <View style={styles.compactBar}>
            <View style={styles.collHead}>
              <Pressable
                style={{ flex: 1, minWidth: 0 }}
                onPress={() => setCapitalOpen((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={capitalOpen ? 'Свернуть капитал' : 'Развернуть капитал'}
              >
                <Text style={styles.label}>Капитал</Text>
                <Text style={styles.compactEq} accessibilityRole="header">
                  {maskMoney(portfolioInDisplay.totalEquity, portfolioDisplayCurrency)}
                </Text>
                <Text style={[styles.compactPnl, { color: hidePortfolioMoney ? colors.muted : pnlColor }]}>
                  {hidePortfolioMoney
                    ? BALANCE_HIDDEN_PLACEHOLDER
                    : `${portfolioInDisplay.unrealizedPnl > 0 ? '+' : ''}${formatMoney(
                        portfolioInDisplay.unrealizedPnl,
                        portfolioDisplayCurrency
                      )} · ${formatPercent(portfolioInDisplay.unrealizedPnlPercent)}`}
                </Text>
              </Pressable>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Pressable
                  onPress={() => setPortfolioBalanceHidden(!portfolioBalanceHidden)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    portfolioBalanceHidden ? 'Показать суммы в блоке капитал' : 'Скрыть суммы в блоке капитал'
                  }
                  hitSlop={10}
                  style={{
                    padding: 8,
                    borderRadius: 12,
                    backgroundColor: colors.surfaceMuted,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                  }}
                >
                  <Ionicons
                    name={portfolioBalanceHidden ? 'eye-off-outline' : 'eye-outline'}
                    size={22}
                    color={portfolioBalanceHidden ? colors.muted : colors.blue}
                  />
                </Pressable>
                <Pressable
                  onPress={() => setCapitalOpen((v) => !v)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={capitalOpen ? 'Свернуть' : 'Развернуть'}
                >
                  <Ionicons
                    name={capitalOpen ? 'chevron-down' : 'chevron-forward'}
                    size={22}
                    color={colors.muted}
                  />
                </Pressable>
              </View>
            </View>

            {capitalOpen ? (
              <>
                <Text style={styles.subMuted}>Нереализованный результат по открытым позициям</Text>
                <View style={styles.walletBox}>
                  <View style={[styles.walletLine, styles.walletLineFirst]}>
                    <Text style={styles.walletLabel}>Свободные средства</Text>
                    <Text style={styles.walletAmt}>{maskMoney(portfolioInDisplay.cashFree, portfolioDisplayCurrency)}</Text>
                  </View>
                  <View style={styles.walletLine}>
                    <Text style={styles.walletLabel}>В позициях</Text>
                    <Text style={styles.walletAmt}>{maskMoney(portfolioInDisplay.positionsValue, portfolioDisplayCurrency)}</Text>
                  </View>
                </View>
                <Text style={styles.subMuted}>
                  Себестоимость: {maskMoney(portfolioInDisplay.costBasis, portfolioDisplayCurrency)}
                </Text>
                <Text style={styles.heroRate}>
                  {usdRub != null && cbrRateDate
                    ? `Курс ЦБ: 1 USD = ${usdRub.toFixed(2)} ₽ · дата ${cbrRateDate}`
                    : usdRub != null
                      ? `Курс ЦБ: 1 USD = ${usdRub.toFixed(2)} ₽`
                      : 'Курс ЦБ загружается…'}
                </Text>
              </>
            ) : null}
          </View>
        );
      case 'marketPulse':
        return <MarketPulseCard />;
      case 'weeklyQuest':
        return <WeeklyQuestCard />;
      case 'cbrRates':
        return (
          <CbrRatesPanel
            usdRub={usdRub}
            eurRub={eurRub}
            cnyRub={cnyRub}
            cbrRateDate={cbrRateDate}
            fxDayChange={fxDayChange}
          />
        );
      case 'limits':
        return (
          <Pressable style={styles.card} onPress={() => setLimitOrdersModalOpen(true)}>
            <Text style={styles.label}>Лимитные заявки</Text>
            {limitOrders.length === 0 ? (
              <>
                <Text style={styles.big}>Нет активных заявок</Text>
                <Text style={[styles.subMuted, { marginTop: 10 }]}>
                  Нажмите, чтобы открыть список и снять заявки
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.big}>{`${limitOrders.length} активных`}</Text>
                <View style={{ marginTop: 10, gap: 6 }}>
                  {limitOrders.slice(0, 3).map((o) => (
                    <Text key={o.id} style={styles.subMuted} numberOfLines={1}>
                      {o.side === 'buy' ? 'Покупка' : 'Продажа'} · {o.displaySymbol} · лимит{' '}
                      {hidePortfolioMoney
                        ? BALANCE_HIDDEN_PLACEHOLDER
                        : o.limitPrice.toFixed(o.market === 'crypto' && o.limitPrice < 10 ? 4 : 2)}
                    </Text>
                  ))}
                  {limitOrders.length > 3 ? (
                    <Text style={[styles.subMuted, { opacity: 0.85 }]}>… и ещё {limitOrders.length - 3}</Text>
                  ) : null}
                </View>
                {quoteRefreshMeta && quoteRefreshMeta.failures > 0 ? (
                  <Text style={[styles.subMuted, { marginTop: 10 }]}>
                    Часть цен в портфеле из кэша ({quoteRefreshMeta.failures}/{quoteRefreshMeta.total}) — заявки всё равно
                    по лимиту на бирже.
                  </Text>
                ) : (
                  <Text style={[styles.subMuted, { marginTop: 10 }]}>
                    Нажмите, чтобы открыть список и снять заявки
                  </Text>
                )}
              </>
            )}
          </Pressable>
        );
      case 'savings':
        return (
          <View style={styles.card}>
            {openSavings.length === 0 ? (
              <>
                <Text style={styles.label}>Накопления</Text>
                <Text style={[styles.subMuted, { marginTop: 8 }]}>
                  Нет открытых накоплений. Откройте счёт в «Финансы» → «Накопления».
                </Text>
                <Pressable
                  style={{ marginTop: 12, alignSelf: 'flex-start', paddingVertical: 8 }}
                  onPress={() =>
                    nav.navigate('MainTabs', {
                      screen: 'Wallet',
                      params: { screen: 'WalletSavings' },
                    })
                  }
                >
                  <Text style={{ color: colors.blue, fontWeight: '800', fontSize: 14 }}>Открыть «Финансы» → Накопления</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable onPress={() => setSavingsOpen((v) => !v)}>
                  <View style={styles.collHead}>
                    <View>
                      <Text style={styles.label}>Накопления</Text>
                      <Text style={[styles.subMuted, { marginTop: 4 }]}>Открыто счетов: {openSavings.length}</Text>
                    </View>
                    <Ionicons name={savingsOpen ? 'chevron-down' : 'chevron-forward'} size={22} color={colors.muted} />
                  </View>
                </Pressable>
                {savingsOpen ? (
                  <>
                    <Text style={[styles.subMuted, { marginTop: 6 }]}>
                      Отдельные счета с учётом типа: копилка и накопительный счёт.
                    </Text>
                    <View style={styles.walletBox}>
                      <View style={[styles.walletLine, { marginTop: 0 }]}>
                        <Text style={styles.walletLabel}>Копилки ({openPiggy.length})</Text>
                        <Text style={styles.walletAmt}>
                          {hidePortfolioMoney
                            ? BALANCE_HIDDEN_PLACEHOLDER
                            : `${formatMoney(openPiggyRub, 'RUB')} · ${formatMoney(openPiggyUsd, 'USD')}`}
                        </Text>
                      </View>
                      <View style={styles.walletLine}>
                        <Text style={styles.walletLabel}>Накопительные счета ({openDeposits.length})</Text>
                        <Text style={styles.walletAmt}>
                          {hidePortfolioMoney
                            ? BALANCE_HIDDEN_PLACEHOLDER
                            : `${formatMoney(openDepositsRub, 'RUB')} · ${formatMoney(openDepositsUsd, 'USD')}`}
                        </Text>
                      </View>
                    </View>
                    <Pressable
                      style={{ marginTop: 12, alignSelf: 'flex-start', paddingVertical: 8 }}
                      onPress={() =>
                        nav.navigate('MainTabs', {
                          screen: 'Wallet',
                          params: { screen: 'WalletSavings' },
                        })
                      }
                    >
                      <Text style={{ color: colors.blue, fontWeight: '800', fontSize: 14 }}>Открыть «Финансы» → Накопления</Text>
                    </Pressable>
                  </>
                ) : null}
              </>
            )}
          </View>
        );
      case 'metals':
        return (
          <View style={styles.card}>
            <Pressable onPress={() => setMetalsOpen((v) => !v)}>
              <View style={styles.collHead}>
                <View>
                  <Text style={styles.label}>Драгоценные металлы</Text>
                  <Text style={styles.big}>{maskMoney(metalPositionsUsd, 'USD')}</Text>
                </View>
                <Ionicons name={metalsOpen ? 'chevron-down' : 'chevron-forward'} size={22} color={colors.muted} />
              </View>
            </Pressable>

            {metalsOpen ? (
              <>
                <Text style={styles.subMuted}>Позиции по золоту/серебру/платине/палладию и металло‑фьючерсам.</Text>
                {metalHoldings.length === 0 ? (
                  <Text style={[styles.subMuted, { marginTop: 8 }]}>Нет открытых позиций по металлам.</Text>
                ) : (
                  <View style={styles.walletBox}>
                    {metalHoldings.map((h) => {
                      const px = lastPrices[h.key] ?? h.avgCost;
                      const v = h.quantity * px;
                      return (
                        <View key={h.key} style={styles.walletLine}>
                          <Text style={styles.walletLabel}>
                            {h.displaySymbol} · {h.quantity}
                          </Text>
                          <Text style={styles.walletAmt}>{maskMoney(v, 'USD')}</Text>
                        </View>
                      );
                    })}
                  </View>
                )}
                {portfolioDisplayCurrency === 'RUB' && usdRub != null ? (
                  <Text style={styles.subMuted}>≈ {maskMoney(metalPositionsUsd * usdRub, 'RUB')} по курсу ЦБ</Text>
                ) : null}
                <Pressable
                  style={{ marginTop: 12, alignSelf: 'flex-start', paddingVertical: 8 }}
                  onPress={() => nav.navigate('MainTabs', { screen: 'Instruments' })}
                >
                  <Text style={{ color: colors.blue, fontWeight: '800', fontSize: 14 }}>Открыть «Рынок» → Металлы</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        );
      case 'crypto':
        return (
          <View style={styles.card}>
            <Pressable onPress={() => setCryptoOpen((v) => !v)}>
              <View style={styles.collHead}>
                <View>
                  <Text style={styles.label}>Криптовалюта (USDT)</Text>
                  <Text style={styles.big}>{maskUsdt(cryptoTradingTotalUsd)}</Text>
                </View>
                <Ionicons name={cryptoOpen ? 'chevron-down' : 'chevron-forward'} size={22} color={colors.muted} />
              </View>
            </Pressable>

            {cryptoOpen ? (
              <>
                <Text style={styles.subMuted}>
                  Расчёт в USDT. Пополнение из «Финансы» → «Кошелёк». Списание: сначала USDT, при нехватке — долларовый счёт.
                </Text>
                <View style={styles.walletBox}>
                  <View style={[styles.walletLine, { marginTop: 0 }]}>
                    <Text style={styles.walletLabel}>Свободно USDT (торговля)</Text>
                    <Text style={styles.walletAmt}>{maskUsdt(usdtCrypto)}</Text>
                  </View>
                  <View style={styles.walletLine}>
                    <Text style={styles.walletLabel}>В кошельках («Финансы» → «Кошелёк», не переведено)</Text>
                    <Text style={styles.walletAmt}>{maskUsdt(cryptoWalletsOffchainUsd)}</Text>
                  </View>
                  <View style={styles.walletLine}>
                    <Text style={styles.walletLabel}>Позиции (оценка)</Text>
                    <Text style={styles.walletAmt}>{maskUsdt(cryptoPositionsUsd)}</Text>
                  </View>
                  <View style={styles.walletLine}>
                    <Text style={styles.walletLabel}>Итого счёт + позиции</Text>
                    <Text style={styles.walletAmt}>{maskUsdt(cryptoTradingTotalUsd)}</Text>
                  </View>
                </View>
                {portfolioDisplayCurrency === 'RUB' && usdRub != null && (
                  <Text style={styles.subMuted}>≈ {maskMoney(cryptoTradingTotalUsd * usdRub, 'RUB')} по курсу ЦБ</Text>
                )}
                <Pressable
                  style={{ marginTop: 12, alignSelf: 'flex-start', paddingVertical: 8 }}
                  onPress={() =>
                    nav.navigate('MainTabs', {
                      screen: 'Wallet',
                      params: { screen: 'WalletFunds' },
                    })
                  }
                >
                  <Text style={{ color: colors.blue, fontWeight: '800', fontSize: 14 }}>Открыть «Финансы» → Кошелёк</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        );
      case 'positions':
        return (
          <>
            <View style={styles.positionsSection}>
              <Text style={styles.section}>Позиции</Text>
              <PortfolioPositionMarketWheel value={positionFilter} onChange={setPositionFilter} />
              <SoftSurface variant="row" appearance="inset" style={styles.positionsQuoteDynamics}>
                <QuoteIntervalPicker variant="dropdown" wide />
              </SoftSurface>
            </View>
            {holdings.length === 0 ? (
              <Text style={styles.empty}>Нет открытых позиций</Text>
            ) : filteredHoldings.length === 0 ? (
              <Text style={styles.empty}>Нет позиций в выбранной категории</Text>
            ) : (
              <View style={[styles.positionsCard, styles.positionsCardInner]}>
                {filteredHoldings.map((item, index) => {
                  const px = lastPrices[item.key] ?? null;
                  const cost = item.quantity * item.avgCost;
                  const val = px != null ? item.quantity * px : null;
                  const pnl = val != null ? val - cost : null;
                  const pct = cost > 0 && pnl != null ? (pnl / cost) * 100 : 0;
                  const settleCur = item.settlement === 'RUB' ? 'RUB' : 'USD';
                  const crossHint =
                    hidePortfolioMoney && val != null
                      ? BALANCE_HIDDEN_PLACEHOLDER
                      : val != null && usdRub != null
                        ? portfolioDisplayCurrency === 'RUB' && item.settlement === 'USD'
                          ? formatUsdRubApprox(val, usdRub)
                          : portfolioDisplayCurrency === 'USD' && item.settlement === 'RUB'
                            ? formatRubUsdApprox(val, usdRub)
                            : null
                        : null;
                  const resolvedName = resolvePositionName({
                    name: item.name,
                    symbol: item.symbol,
                    displaySymbol: item.displaySymbol,
                  });

                  const isLast = index === filteredHoldings.length - 1;
                  return (
                    <InstrumentTapSurface
                      key={item.key}
                      style={[styles.row, isLast && styles.rowLast]}
                      rippleColor={rowRipple}
                      onShortPress={() =>
                        nav.navigate('Instrument', {
                          market: item.market,
                          symbol: item.symbol,
                          displaySymbol: item.displaySymbol,
                          description: mkDesc(item.market, resolvedName, item.symbol),
                        })
                      }
                      onHoldMenu={() => openPortfolioPositionMenu(item)}
                      accessibilityLabel={`${resolvedName}, ${item.displaySymbol}`}
                    >
                      <View style={styles.left}>
                        <AssetIcon market={item.market} symbol={item.symbol} size={36} />
                        <View style={styles.leftText}>
                          <Text style={styles.name} numberOfLines={2}>
                            {resolvedName}
                          </Text>
                          <View style={styles.tickerMarketRow}>
                            <Text style={styles.tickerSemibold} numberOfLines={1}>
                              {item.displaySymbol}
                            </Text>
                            <Text style={styles.marketDot}>·</Text>
                            <Text style={styles.marketTag} numberOfLines={1}>
                              {MARKET_TAB_LABEL[item.market]}
                            </Text>
                          </View>
                        </View>
                      </View>

                      <View style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
                          <Text style={styles.qty}>{item.quantity} шт.</Text>
                          <QuoteTick trend={quoteTrend[item.key]} colors={colors} />
                        </View>
                        <Text style={styles.subMuted}>
                          {hidePortfolioMoney
                            ? `ср. ${BALANCE_HIDDEN_PLACEHOLDER}`
                            : `ср. ${item.avgCost.toFixed(item.settlement === 'RUB' ? 2 : 4)} ${
                                item.settlement === 'RUB' ? '₽' : '$'
                              }`}
                        </Text>
                        {val != null ? <Text style={styles.positionValue}>{maskMoney(val, settleCur)}</Text> : null}
                        {crossHint ? <Text style={styles.subMuted}>{crossHint}</Text> : null}

                        {pnl != null ? (
                          <Text
                            style={[
                              styles.positionPnl,
                              { color: hidePortfolioMoney ? colors.muted : pnl >= 0 ? colors.green : colors.red },
                            ]}
                          >
                            {hidePortfolioMoney
                              ? BALANCE_HIDDEN_PLACEHOLDER
                              : `${pnl >= 0 ? '+' : ''}${pnl.toFixed(item.settlement === 'RUB' ? 2 : 4)} ${
                                  item.settlement === 'RUB' ? '₽' : '$'
                                } (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`}
                          </Text>
                        ) : null}
                      </View>
                    </InstrumentTapSurface>
                  );
                })}
              </View>
            )}
          </>
        );
      default:
        return null;
    }
  };

  const renderCurrencyHeader = () => (
    <View>
      <View style={styles.currencySegmentRow}>
        <View style={styles.currencySegmentWrap} accessibilityRole="tablist">
          <Pressable
            style={[styles.currencySegmentBtn, portfolioDisplayCurrency === 'RUB' && styles.currencySegmentBtnOn]}
            onPress={() => setPortfolioDisplayCurrency('RUB')}
            accessibilityRole="tab"
            accessibilityState={{ selected: portfolioDisplayCurrency === 'RUB' }}
            accessibilityLabel="Сводка в рублях"
          >
            <Text style={[styles.currencySegmentText, portfolioDisplayCurrency === 'RUB' && styles.currencySegmentTextOn]}>
              {'\u20bd'}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.currencySegmentBtn, portfolioDisplayCurrency === 'USD' && styles.currencySegmentBtnOn]}
            onPress={() => setPortfolioDisplayCurrency('USD')}
            accessibilityRole="tab"
            accessibilityState={{ selected: portfolioDisplayCurrency === 'USD' }}
            accessibilityLabel="Сводка в долларах"
          >
            <Text style={[styles.currencySegmentText, portfolioDisplayCurrency === 'USD' && styles.currencySegmentTextOn]}>
              $
            </Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {layoutEditMode ? (
            <>
              <Pressable onPress={cancelLayout} accessibilityLabel="Отменить изменения макета">
                <Ionicons name="close-circle-outline" size={26} color={colors.muted} />
              </Pressable>
              <Pressable onPress={() => void saveLayout()} accessibilityLabel="Сохранить макет">
                <Ionicons name="checkmark-circle" size={28} color={colors.green} />
              </Pressable>
            </>
          ) : (
            <Pressable onPress={enterLayoutEdit} accessibilityLabel="Настроить экран портфеля">
              <Ionicons name="create-outline" size={24} color={colors.blue} />
            </Pressable>
          )}
        </View>
      </View>
      {layoutEditMode ? (
        <ContextHintBanner hintKey="home_portfolio_layout_edit_v1" title="Редактирование экрана">
          Удерживайте полоску с названием блока, затем перетащите вверх или вниз. «Глаз» — скрыть блок.
        </ContextHintBanner>
      ) : null}
    </View>
  );

  const renderPortfolioBlockEditItem = ({
    item: blockId,
    drag,
    isActive,
  }: RenderItemParams<PortfolioHomeBlockId>) => {
    const node = renderPortfolioBlock(blockId);
    if (node == null) {
      return <View />;
    }
    return (
      <ScaleDecorator activeScale={1.02}>
        <ShadowDecorator>
          <View
            style={[
              { marginBottom: tokens.space.sm },
              isActive && {
                borderWidth: 2,
                borderColor: colors.blue,
                borderRadius: tokens.radii.card,
                overflow: 'hidden',
                backgroundColor: colors.surfaceMuted,
              },
            ]}
          >
            <Pressable
              onLongPress={drag}
              delayLongPress={380}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                marginBottom: 8,
                paddingVertical: 10,
                paddingHorizontal: 6,
                borderRadius: tokens.radii.md,
                backgroundColor: isActive ? colors.surfaceMuted : colors.bg,
              }}
              accessibilityLabel={`${PORTFOLIO_HOME_BLOCK_LABEL[blockId]}. Удерживайте для перетаскивания.`}
            >
              <Ionicons name="reorder-three-outline" size={24} color={isActive ? colors.blue : colors.muted} />
              <Text style={{ flex: 1, color: colors.muted, fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
                {PORTFOLIO_HOME_BLOCK_LABEL[blockId]}
              </Text>
              <Pressable onPress={() => removeBlockFromDraft(blockId)} accessibilityLabel="Скрыть блок" hitSlop={10}>
                <Ionicons name="eye-off-outline" size={22} color={colors.muted} />
              </Pressable>
            </Pressable>
            {node}
          </View>
        </ShadowDecorator>
      </ScaleDecorator>
    );
  };

  const editFooter =
    layoutEditMode && hiddenPortfolioBlocks(draftOrder).length > 0 ? (
      <View style={[styles.card, { marginTop: tokens.space.lg }]}>
        <Text style={styles.label}>Добавить блок</Text>
        <Text style={[styles.subMuted, { marginTop: 6 }]}>Нажмите, чтобы вернуть блок на экран.</Text>
        {hiddenPortfolioBlocks(draftOrder).map((id) => (
          <Pressable
            key={id}
            onPress={() => addBlockToDraft(id)}
            style={{ paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider }}
          >
            <Text style={{ color: colors.blue, fontWeight: '800', fontSize: 15 }}>+ {PORTFOLIO_HOME_BLOCK_LABEL[id]}</Text>
          </Pressable>
        ))}
      </View>
    ) : null;

  const scrollPadding = useMemo(
    () => [styles.rootContent, { paddingTop: Math.max(12, insets.top) + 4 }],
    [styles.rootContent, insets.top]
  );

  return (
    <>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {layoutEditMode ? (
          <DraggableFlatList
            data={draftOrder}
            extraData={portfolioListExtraData}
            keyExtractor={(id) => id}
            onDragEnd={({ data }) => setDraftOrder(data)}
            onDragBegin={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            }}
            renderItem={renderPortfolioBlockEditItem}
            ListHeaderComponent={renderCurrencyHeader}
            ListFooterComponent={editFooter ?? undefined}
            containerStyle={{ flex: 1 }}
            style={{ flex: 1 }}
            contentContainerStyle={scrollPadding}
          />
        ) : (
          <ScrollView style={styles.root} contentContainerStyle={scrollPadding}>
            {renderCurrencyHeader()}
            {activeOrder.map((blockId) => {
              const node = renderPortfolioBlock(blockId);
              if (node == null) return null;
              return <React.Fragment key={blockId}>{node}</React.Fragment>;
            })}
          </ScrollView>
        )}
      </View>


      <Modal visible={limitOrdersModalOpen} transparent animationType="slide" onRequestClose={() => setLimitOrdersModalOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setLimitOrdersModalOpen(false)}>
          <Pressable
            style={[styles.modalCard, { paddingBottom: Math.max(16, insets.bottom + 12), flex: 1, maxHeight: '92%' }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.modalCloseRow}>
              <Text style={styles.modalTitle}>Лимитные заявки</Text>
              <Pressable onPress={() => setLimitOrdersModalOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={colors.muted} />
              </Pressable>
            </View>
            {limitOrders.length === 0 ? (
              <Text style={{ color: colors.muted, marginTop: 8 }}>Нет активных лимитных заявок.</Text>
            ) : (
              <FlatList
                data={limitOrders}
                keyExtractor={(o) => o.id}
                renderItem={renderLimitOrderRow}
                style={{ flexGrow: 0 }}
                {...androidFlatListPerf}
              />
            )}
          </Pressable>
        </Pressable>
      </Modal>
      {instrumentSheet}
    </>
  );
}
