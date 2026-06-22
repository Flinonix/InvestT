import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  BackHandler,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { HintsSurfaceText } from '../components/HintsSurfaceText';
import { TransactionDetailModal } from '../components/TransactionDetailModal';
import { usePortfolio } from '../context/PortfolioContext';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { FAB_GAP_ABOVE_TAB_BAR, FLOATING_TAB_BAR_EXTRA_PAD } from '../navigation/FloatingMainTabBar';
import { walletEmbeddedScrollPaddingTop } from '../navigation/walletEmbeddedLayout';
import { getWalletChrome } from '../theme/walletChrome';
import { cardBase } from '../theme/viewStyles';
import { androidFlatListPerf } from '../utils/androidPerf';
import { getHistoryCardVisual } from '../utils/historyCardVisual';
import { formatMoney } from '../utils/format';
import { bucketTransactionsByDay, categoryActivityVolumes } from '../utils/historyPeriodAggregates';
import { HistoryCategoryDonut } from '../components/finance/HistoryCategoryDonut';
import { HistoryDailyBars } from '../components/finance/HistoryDailyBars';
import { HistoryNetSparkline } from '../components/finance/HistoryNetSparkline';
import { IncomeExpenseDonut } from '../components/finance/IncomeExpenseDonut';
import type { StockTransaction, Transaction } from '../types';
import { isCashTransaction, isDividendTransaction, isFxConversionTransaction } from '../types';

function aggregateHistoryCashflow(
  list: Transaction[],
  convert: (amount: number, from: 'RUB' | 'USD') => number
): { income: number; expense: number; net: number } {
  let income = 0;
  let expense = 0;
  for (const t of list) {
    if (isCashTransaction(t)) {
      if (t.status !== 'completed') continue;
      const comm = t.commission ?? 0;
      if (t.op === 'deposit') {
        const net = Math.max(0, t.amount - comm);
        income += convert(net, t.currency);
      } else {
        const net = Math.max(0, t.amount + comm);
        expense += convert(net, t.currency);
      }
      continue;
    }
    if (isDividendTransaction(t)) {
      income += convert(t.amount, t.settlement);
      continue;
    }
    if (isFxConversionTransaction(t)) {
      if (t.direction === 'rub_to_usd') {
        expense += convert(t.rubLeg, 'RUB');
        income += convert(t.usdLeg, 'USD');
      } else {
        expense += convert(t.usdLeg, 'USD');
        income += convert(t.rubLeg, 'RUB');
      }
      continue;
    }
    const st = t as StockTransaction;
    if (st.side === 'buy') {
      const net = Math.max(0, st.grossSettlement + st.commission);
      expense += convert(net, st.settlement);
    } else {
      const net = Math.max(0, st.grossSettlement - st.commission);
      income += convert(net, st.settlement);
    }
  }
  income = Math.round(income * 100) / 100;
  expense = Math.round(expense * 100) / 100;
  return { income, expense, net: income - expense };
}

function cardBrandShort(brand: string): string {
  if (brand === 'visa') return 'VISA';
  if (brand === 'mastercard') return 'Mastercard';
  return 'МИР';
}

type Filter = 'all' | 'money' | 'trades' | 'dividends';

function escapeCsv(s: string): string {
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function HistoryScreen({ walletEmbedded = false }: { walletEmbedded?: boolean } = {}) {
  const { transactions, usdRub } = usePortfolio();
  const { portfolioDisplayCurrency } = usePrefs();
  const { colors, isDark, tokens, softUi } = useTheme();
  const walletChrome = useMemo(() => getWalletChrome(isDark), [isDark]);
  const insets = useSafeAreaInsets();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: {
          flex: 1,
          backgroundColor: walletEmbedded ? 'transparent' : colors.bg,
        },
        title: {
          color: colors.text,
          fontSize: 26,
          fontWeight: '800',
          letterSpacing: -0.3,
          marginBottom: tokens.space.sm,
        },
        subtitle: {
          color: colors.muted,
          fontSize: 14,
          fontWeight: '500',
          lineHeight: 20,
          letterSpacing: 0.2,
          marginBottom: tokens.space.lg,
        },
        summaryCard: {
          padding: tokens.space.md,
          marginBottom: tokens.space.lg,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        summaryRow: { flexDirection: 'row', gap: tokens.space.md, alignItems: 'center' },
        summaryTitle: { color: colors.text, fontWeight: '900', fontSize: 15 },
        summaryNetText: { fontWeight: '900', fontSize: 16, marginTop: 2 },
        summarySubText: { color: colors.muted, fontWeight: '700', fontSize: 12, marginTop: 4 },
        periodRow: { flexDirection: 'row', gap: tokens.space.sm },
        periodChip: {
          minWidth: 92,
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        periodChipOn: { borderColor: colors.blue, backgroundColor: colors.card },
        periodChipText: { color: colors.muted, fontWeight: '800', fontSize: 11, textAlign: 'center' },
        periodChipTextOn: { color: colors.text },
        customPeriodRow: {
          flexDirection: 'row',
          gap: tokens.space.sm,
          marginTop: tokens.space.sm,
          alignItems: 'center',
        },
        dateInput: {
          flex: 1,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
          borderRadius: tokens.radii.lg,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          color: colors.text,
          fontWeight: '800',
          fontSize: 13,
        },
        periodApply: {
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          backgroundColor: colors.blue,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
          minWidth: 96,
        },
        periodApplyText: { color: '#fff', fontWeight: '900' },
        legendRow: { flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.sm },
        legendItem: {
          flex: 1,
          padding: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        legendLabel: { color: colors.muted, fontWeight: '700', fontSize: 12 },
        legendValue: { color: colors.text, fontWeight: '900', fontSize: 14, marginTop: 4 },
        summaryHeaderRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: tokens.space.sm,
        },
        summaryHeaderTitle: { color: colors.text, fontWeight: '900', fontSize: 15 },
        summaryHeaderSub: { color: colors.muted, fontWeight: '700', fontSize: 12, marginTop: 2 },
        summaryNetCompact: { color: colors.text, fontWeight: '900', fontSize: 14, marginTop: 2 },
        calendarMonthRow: {
          marginTop: tokens.space.sm,
          paddingTop: tokens.space.sm,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: tokens.space.md,
        },
        calendarMonthLabel: { color: colors.muted, fontWeight: '700', fontSize: 12, flex: 1 },
        calendarMonthNet: { fontWeight: '900', fontSize: 14 },
        chartsBlock: {
          padding: tokens.space.md,
          marginBottom: tokens.space.lg,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        filterHint: {
          color: colors.muted,
          fontSize: 13,
          fontWeight: '600',
          marginBottom: tokens.space.md,
        },
        fabBackdrop: {
          ...StyleSheet.absoluteFillObject,
          backgroundColor: 'rgba(0,0,0,0.22)',
          zIndex: 40,
        },
        fabWrap: {
          position: 'absolute',
          right: tokens.space.lg,
          bottom: tokens.space.xxl,
          zIndex: 50,
          alignItems: 'flex-end',
        },
        fabSubOuter: {
          position: 'absolute',
          right: 0,
          bottom: tokens.space.fabStackOffset,
          alignItems: 'flex-end',
          flexDirection: 'column-reverse',
          gap: tokens.space.sm,
        },
        fabSubBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.space.xxl,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.border,
          elevation: 3,
          shadowColor: '#000',
          shadowOpacity: 0.1,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 2 },
        },
        fabSubBtnOn: {
          borderColor: colors.blue,
          backgroundColor: isDark ? `${colors.blue}22` : `${colors.blue}12`,
        },
        fabSubLabel: { color: colors.text, fontWeight: '700', fontSize: 13 },
        fabMainBtn: {
          width: tokens.space.fab,
          height: tokens.space.fab,
          borderRadius: tokens.space.fab / 2,
          backgroundColor: colors.blue,
          alignItems: 'center',
          justifyContent: 'center',
          elevation: 5,
          shadowColor: '#000',
          shadowOpacity: 0.12,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
        },
        exportBtn: {
          alignSelf: 'flex-start',
          marginBottom: tokens.space.md,
          paddingHorizontal: tokens.space.lg,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        exportText: { color: colors.blue, fontWeight: '800' },
        filterRow: {
          flexDirection: 'row',
          gap: tokens.space.sm,
          marginBottom: tokens.space.lg,
          paddingRight: tokens.space.sm,
        },
        filterChip: {
          minWidth: 76,
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        filterChipOn: { borderColor: colors.blue, backgroundColor: colors.card },
        filterChipInner: { alignItems: 'center', gap: tokens.space.xs },
        filterChipText: {
          color: colors.muted,
          fontWeight: '700',
          fontSize: 11,
          letterSpacing: 0.4,
          textAlign: 'center',
        },
        filterChipTextOn: { color: colors.text },
        empty: { color: colors.muted, marginTop: tokens.space.md },
        card: {
          padding: tokens.space.lg,
          marginBottom: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        firstRow: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.sm },
        iconBox: {
          width: 40,
          height: 40,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
        },
        mainCol: { flex: 1, minWidth: 0 },
        row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
        side: { flex: 1, color: colors.text, fontWeight: '700', marginRight: 8 },
        date: { color: colors.muted, fontSize: 12 },
        ticker: { color: colors.muted, marginTop: 8, fontSize: 13 },
        comm: { color: colors.muted, marginTop: 4, fontSize: 12, fontWeight: '600' },
        sum: { color: colors.text, marginTop: 8, fontWeight: '600' },
      }),
    [colors, isDark, tokens, walletEmbedded, softUi]
  );

  const [filter, setFilter] = useState<Filter>('all');
  const [summaryCollapsed, setSummaryCollapsed] = useState(true);
  const [chartsCollapsed, setChartsCollapsed] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const fabExpand = useRef(new Animated.Value(0)).current;

  const closeFab = useCallback(() => {
    setFabOpen(false);
    Animated.spring(fabExpand, { toValue: 0, useNativeDriver: true, friction: 9 }).start();
  }, [fabExpand]);

  const toggleFab = useCallback(() => {
    const next = !fabOpen;
    setFabOpen(next);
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

  const fabRotate = fabExpand.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] });
  const fabSubOpacity = fabExpand.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0, 1] });
  const fabSubLift = fabExpand.interpolate({ inputRange: [0, 1], outputRange: [44, 0] });
  const fabSubScale = fabExpand.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] });

  type SummaryPeriod = 'day' | 'week' | 'month' | 'custom';
  const [summaryPeriod, setSummaryPeriod] = useState<SummaryPeriod>('day');
  const [customFromDraft, setCustomFromDraft] = useState('');
  const [customToDraft, setCustomToDraft] = useState('');
  const [customFromMs, setCustomFromMs] = useState<number | null>(null);
  const [customToMs, setCustomToMs] = useState<number | null>(null);
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);

  const filterOptions = useMemo(
    () =>
      [
        { id: 'all' as const, label: 'Все', icon: 'layers-outline' as const },
        { id: 'money' as const, label: 'Деньги', icon: 'cash-outline' as const },
        { id: 'trades' as const, label: 'Сделки', icon: 'swap-horizontal-outline' as const },
        { id: 'dividends' as const, label: 'Дивиденды', icon: 'gift-outline' as const },
      ] as const,
    []
  );

  const selectedFilterOpt = useMemo(() => filterOptions.find((x) => x.id === filter) ?? filterOptions[0], [filter, filterOptions]);

  const filteredByType = useMemo(() => {
    if (filter === 'all') return transactions;
    if (filter === 'money') {
      return transactions.filter((t) => isCashTransaction(t) || isFxConversionTransaction(t));
    }
    if (filter === 'dividends') return transactions.filter((t) => isDividendTransaction(t));
    return transactions.filter(
      (t) => !isCashTransaction(t) && !isDividendTransaction(t) && !isFxConversionTransaction(t)
    );
  }, [transactions, filter]);

  const parseRuDateToMs = (s: string): number | null => {
    const raw = s.trim();
    if (!raw) return null;
    const m1 = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (m1) {
      const dd = Number(m1[1]!);
      const mm = Number(m1[2]!);
      const yyyy = Number(m1[3]!);
      if (!Number.isFinite(dd) || !Number.isFinite(mm) || !Number.isFinite(yyyy)) return null;
      const d = new Date(yyyy, mm - 1, dd, 12, 0, 0, 0);
      const t = d.getTime();
      if (!Number.isFinite(t)) return null;
      return t;
    }
    const m2 = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m2) {
      const yyyy = Number(m2[1]!);
      const mm = Number(m2[2]!);
      const dd = Number(m2[3]!);
      const d = new Date(yyyy, mm - 1, dd, 12, 0, 0, 0);
      const t = d.getTime();
      if (!Number.isFinite(t)) return null;
      return t;
    }
    return null;
  };

  const periodLabel = useMemo(() => {
    if (summaryPeriod === 'day') return 'За день';
    if (summaryPeriod === 'week') return 'За неделю';
    if (summaryPeriod === 'month') return 'За месяц';
    return 'За период';
  }, [summaryPeriod]);

  const periodRangeMs = useMemo(() => {
    const now = new Date();
    if (summaryPeriod === 'day') {
      const startMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      return { startMs, endMs: now.getTime() };
    }
    if (summaryPeriod === 'week') {
      const startMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0).getTime();
      return { startMs, endMs: now.getTime() };
    }
    if (summaryPeriod === 'month') {
      const startMs = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
      return { startMs, endMs: now.getTime() };
    }
    const from = customFromMs ?? parseRuDateToMs(customFromDraft);
    const to = customToMs ?? parseRuDateToMs(customToDraft);
    if (from == null || to == null) {
      const startMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0).getTime();
      return { startMs, endMs: now.getTime() };
    }
    const startMs = Math.min(from, to);
    const end = Math.max(from, to);
    const endDate = new Date(end);
    endDate.setHours(23, 59, 59, 999);
    return { startMs, endMs: endDate.getTime() };
  }, [summaryPeriod, customFromMs, customToMs, customFromDraft, customToDraft]);

  const filtered = useMemo(() => {
    const { startMs, endMs } = periodRangeMs;
    return filteredByType.filter((t) => {
      const atMs = new Date(t.at).getTime();
      return Number.isFinite(atMs) && atMs >= startMs && atMs <= endMs;
    });
  }, [filteredByType, periodRangeMs]);

  const ccy = portfolioDisplayCurrency;
  const convertToDisplay = (amount: number, from: 'RUB' | 'USD'): number => {
    if (!Number.isFinite(amount)) return 0;
    if (from === ccy) return amount;
    if (usdRub == null || !Number.isFinite(usdRub) || usdRub <= 0) return amount;
    return from === 'USD' ? amount * usdRub : amount / usdRub;
  };

  const summaryTotals = useMemo(
    () => aggregateHistoryCashflow(filtered, convertToDisplay),
    [filtered, ccy, usdRub]
  );

  const calendarMonthTotals = useMemo(() => {
    const now = new Date();
    const startMs = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
    const endMs = now.getTime();
    const list = filteredByType.filter((t) => {
      const atMs = new Date(t.at).getTime();
      return Number.isFinite(atMs) && atMs >= startMs && atMs <= endMs;
    });
    return aggregateHistoryCashflow(list, convertToDisplay);
  }, [filteredByType, ccy, usdRub]);

  const formatShort = useCallback(
    (n: number) => formatMoney(n, portfolioDisplayCurrency),
    [portfolioDisplayCurrency]
  );

  const dayBuckets = useMemo(
    () => bucketTransactionsByDay(filtered, periodRangeMs.startMs, periodRangeMs.endMs, convertToDisplay),
    [filtered, periodRangeMs, ccy, usdRub]
  );

  const categorySlicesForDonut = useMemo(() => {
    if (filter !== 'all') return null;
    return categoryActivityVolumes(filtered, convertToDisplay);
  }, [filter, filtered, ccy, usdRub]);

  const exportCsv = async () => {
    const rows: string[] = ['type,at,id,summary'];
    for (const t of transactions) {
      if (isCashTransaction(t)) {
        rows.push(
          [
            'cash',
            escapeCsv(t.at),
            escapeCsv(t.id),
            escapeCsv(`${t.op} ${t.currency} ${t.amount} ${t.status}`),
          ].join(',')
        );
      } else if (isFxConversionTransaction(t)) {
        rows.push(
          [
            'fx',
            escapeCsv(t.at),
            escapeCsv(t.id),
            escapeCsv(`${t.direction} rub=${t.rubLeg} usd=${t.usdLeg} rate=${t.rate}`),
          ].join(',')
        );
      } else if (isDividendTransaction(t)) {
        rows.push(
          [
            'dividend',
            escapeCsv(t.at),
            escapeCsv(t.id),
            escapeCsv(`${t.displaySymbol} ${t.amount} ${t.settlement}`),
          ].join(',')
        );
      } else {
        const st = t as StockTransaction;
        rows.push(
          [
            'trade',
            escapeCsv(st.at),
            escapeCsv(st.id),
            escapeCsv(`${st.side} ${st.displaySymbol} ${st.quantity}@${st.executedPrice}`),
          ].join(',')
        );
      }
    }
    try {
      await Share.share({ message: rows.join('\n'), title: 'history-export.csv' });
    } catch (e) {
      Alert.alert('Экспорт', e instanceof Error ? e.message : 'Ошибка');
    }
  };

  const fabBottom = FAB_GAP_ABOVE_TAB_BAR + insets.bottom + FLOATING_TAB_BAR_EXTRA_PAD;

  return (
    <View style={{ flex: 1, backgroundColor: walletEmbedded ? 'transparent' : colors.bg }}>
      <ScrollView
        style={[styles.root, { flex: 1 }]}
        nestedScrollEnabled
        contentContainerStyle={{
          paddingHorizontal: tokens.space.md,
          paddingTop: walletEmbedded
            ? walletEmbeddedScrollPaddingTop(insets)
            : tokens.space.md,
          paddingBottom: 24 + insets.bottom + tokens.space.fab + tokens.space.md,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.subtitle}>Операции по счетам, сделкам и выплатам</Text>
        <HintsSurfaceText style={styles.filterHint}>
          Сейчас: {selectedFilterOpt.label}. Сменить категорию — кнопка «+» справа внизу.
        </HintsSurfaceText>

        <View style={styles.summaryCard}>
        <Pressable
          onPress={() => setSummaryCollapsed((v) => !v)}
          style={{ marginHorizontal: 2 }}
          accessibilityRole="button"
          accessibilityLabel="Сворачивать / разворачивать сводку"
        >
          <View style={styles.summaryHeaderRow}>
            <View>
              <Text style={styles.summaryHeaderTitle}>Доход / расходы</Text>
              <Text style={styles.summaryHeaderSub}>{periodLabel}</Text>
              <Text style={styles.summaryNetCompact}>
                {formatMoney(summaryTotals.net, portfolioDisplayCurrency)}
              </Text>
            </View>
            <Text style={{ color: colors.muted, fontWeight: '900', fontSize: 16 }}>
              {summaryCollapsed ? '▾' : '▴'}
            </Text>
          </View>
        </Pressable>

        <View style={styles.calendarMonthRow}>
          <Text style={styles.calendarMonthLabel}>
            Календарный месяц (с 1-го числа, та же категория фильтра)
          </Text>
          <Text
            style={[
              styles.calendarMonthNet,
              { color: calendarMonthTotals.net >= 0 ? colors.green : colors.red },
            ]}
          >
            {formatMoney(calendarMonthTotals.net, portfolioDisplayCurrency)}
          </Text>
        </View>

        {!summaryCollapsed ? (
          <>
            <View style={styles.summaryRow}>
              <IncomeExpenseDonut
                income={summaryTotals.income}
                expense={summaryTotals.expense}
                currency={portfolioDisplayCurrency}
                incomeColor={colors.green}
                expenseColor={colors.red}
                trackColor={colors.border}
                textColor={colors.text}
                mutedColor={colors.muted}
                format={(n, cur) => formatMoney(n, cur)}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.summaryTitle}>{periodLabel}</Text>
                <Text
                  style={[
                    styles.summaryNetText,
                    { color: summaryTotals.net >= 0 ? colors.green : colors.red },
                  ]}
                >
                  {formatMoney(summaryTotals.net, portfolioDisplayCurrency)}
                </Text>
                <Text style={styles.summarySubText}>Доходы / расходы</Text>
                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <Text style={styles.legendLabel}>Доход</Text>
                    <Text style={[styles.legendValue, { color: colors.green }]}>
                      {formatMoney(summaryTotals.income, portfolioDisplayCurrency)}
                    </Text>
                  </View>
                  <View style={styles.legendItem}>
                    <Text style={styles.legendLabel}>Расход</Text>
                    <Text style={[styles.legendValue, { color: colors.red }]}>
                      {formatMoney(summaryTotals.expense, portfolioDisplayCurrency)}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
              <View style={styles.periodRow}>
                {(
                  [
                    { id: 'day' as const, label: 'День' },
                    { id: 'week' as const, label: 'Неделя' },
                    { id: 'month' as const, label: 'Месяц' },
                    { id: 'custom' as const, label: 'Период' },
                  ] as const
                ).map((p) => {
                  const on = summaryPeriod === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      style={[styles.periodChip, on && styles.periodChipOn]}
                      onPress={() => setSummaryPeriod(p.id)}
                    >
                      <Text style={[styles.periodChipText, on && styles.periodChipTextOn]}>{p.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            {summaryPeriod === 'custom' ? (
              <View style={styles.customPeriodRow}>
                <TextInput
                  style={styles.dateInput}
                  placeholder="с: дд.мм.гггг"
                  placeholderTextColor={colors.muted}
                  value={customFromDraft}
                  onChangeText={setCustomFromDraft}
                  autoCapitalize="none"
                />
                <TextInput
                  style={styles.dateInput}
                  placeholder="по: дд.мм.гггг"
                  placeholderTextColor={colors.muted}
                  value={customToDraft}
                  onChangeText={setCustomToDraft}
                  autoCapitalize="none"
                />
                <Pressable
                  style={styles.periodApply}
                  onPress={() => {
                    const from = parseRuDateToMs(customFromDraft);
                    const to = parseRuDateToMs(customToDraft);
                    if (from == null || to == null) {
                      Alert.alert('Период', 'Введите обе даты в формате дд.мм.гггг');
                      return;
                    }
                    setCustomFromMs(Math.min(from, to));
                    setCustomToMs(Math.max(from, to));
                  }}
                >
                  <Text style={styles.periodApplyText}>Применить</Text>
                </Pressable>
              </View>
            ) : null}
          </>
        ) : null}
      </View>

      <View style={styles.chartsBlock}>
        <Pressable
          onPress={() => setChartsCollapsed((v) => !v)}
          style={{ marginHorizontal: 2 }}
          accessibilityRole="button"
          accessibilityLabel="Сворачивать / разворачивать аналитику"
        >
          <View style={styles.summaryHeaderRow}>
            <View>
              <Text style={styles.summaryHeaderTitle}>Аналитика</Text>
              <Text style={styles.summaryHeaderSub}>{periodLabel}</Text>
            </View>
            <Text style={{ color: colors.muted, fontWeight: '900', fontSize: 16 }}>
              {chartsCollapsed ? '▾' : '▴'}
            </Text>
          </View>
        </Pressable>

        {!chartsCollapsed ? (
          <>
            {dayBuckets.length > 0 ? (
              <>
                <HistoryDailyBars buckets={dayBuckets} colors={colors} formatShort={formatShort} />
                <HistoryNetSparkline buckets={dayBuckets} colors={colors} />
              </>
            ) : null}
            {categorySlicesForDonut != null && categorySlicesForDonut.some((s) => s.value > 0) ? (
              <HistoryCategoryDonut
                slices={categorySlicesForDonut}
                colors={colors}
                accentMoney={colors.green}
                accentTrades={colors.blue}
                accentDiv={isDark ? '#c9a227' : '#e8a050'}
                formatShort={formatShort}
              />
            ) : null}
          </>
        ) : null}
      </View>

      <Pressable style={styles.exportBtn} onPress={exportCsv}>
        <Text style={styles.exportText}>Экспорт CSV (поделиться)</Text>
      </Pressable>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.empty}>Записей нет</Text>}
        scrollEnabled={false}
        initialNumToRender={Platform.OS === 'android' ? 12 : 18}
        {...androidFlatListPerf}
        contentContainerStyle={{ paddingBottom: 8 }}
        renderItem={({ item }) => {
          const visual = getHistoryCardVisual(item, colors);
          const iconEl = (
            <View style={[styles.iconBox, { backgroundColor: visual.boxBg, borderColor: visual.boxBorder }]}>
              <Ionicons name={visual.icon as keyof typeof Ionicons.glyphMap} size={20} color={visual.iconColor} />
            </View>
          );
          if (isFxConversionTransaction(item)) {
            const sub =
              item.direction === 'rub_to_usd'
                ? `−${item.rubLeg.toFixed(2)} ₽ → +${item.usdLeg.toFixed(4)} $`
                : `−${item.usdLeg.toFixed(4)} $ → +${item.rubLeg.toFixed(2)} ₽`;
            return (
              <Pressable style={styles.card} onPress={() => setDetailTx(item)}>
                <View style={styles.firstRow}>
                  {iconEl}
                  <View style={styles.mainCol}>
                    <View style={styles.row}>
                      <Text style={styles.side}>
                        {item.direction === 'rub_to_usd' ? 'Обмен ₽ → $' : 'Обмен $ → ₽'}
                      </Text>
                      <Text style={styles.date}>{new Date(item.at).toLocaleString('ru-RU')}</Text>
                    </View>
                    <Text style={styles.ticker}>Курс ЦБ: 1 $ = {item.rate.toFixed(2)} ₽</Text>
                    <Text style={styles.sum}>{sub}</Text>
                  </View>
                </View>
              </Pressable>
            );
          }
          if (isCashTransaction(item)) {
            const ccy = item.currency === 'RUB' ? '₽' : '$';
            const title =
              item.op === 'deposit'
                ? 'Пополнение'
                : item.status === 'pending'
                  ? 'Вывод (в обработке)'
                  : item.status === 'failed'
                    ? 'Вывод (отклонён)'
                    : item.status === 'cancelled'
                      ? 'Вывод (отменён)'
                      : 'Вывод';
            const sign = item.op === 'deposit' ? '+' : '−';
            const statusLine =
              item.status === 'pending'
                ? 'В процессе'
                : item.status === 'failed'
                  ? 'Не выполнено'
                  : item.status === 'cancelled'
                    ? 'Отменено'
                    : 'Успешно';
            const comm = item.commission ?? 0;
            const isWallet = item.cardId.startsWith('cw-');
            return (
              <Pressable style={styles.card} onPress={() => setDetailTx(item)}>
                <View style={styles.firstRow}>
                  {iconEl}
                  <View style={styles.mainCol}>
                    <View style={styles.row}>
                      <Text style={styles.side}>{title}</Text>
                      <Text style={styles.date}>{new Date(item.at).toLocaleString('ru-RU')}</Text>
                    </View>
                    <Text style={styles.ticker}>
                      {isWallet
                        ? `Кошелёк · ${item.cardLast4} · ${statusLine}`
                        : `${cardBrandShort(item.cardBrand)} · •••• ${item.cardLast4} · ${statusLine}`}
                    </Text>
                    <Text style={styles.comm}>Комиссия {comm.toFixed(item.currency === 'RUB' ? 2 : 4)} {ccy}</Text>
                    <Text style={[styles.sum, (item.status === 'failed' || item.status === 'cancelled') && { color: colors.muted }]}>
                      {sign}
                      {item.amount.toFixed(item.currency === 'RUB' ? 2 : 4)} {ccy}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          }
          if (isDividendTransaction(item)) {
            const ccy = item.settlement === 'RUB' ? '₽' : '$';
            return (
              <Pressable style={styles.card} onPress={() => setDetailTx(item)}>
                <View style={styles.firstRow}>
                  {iconEl}
                  <View style={styles.mainCol}>
                    <View style={styles.row}>
                      <Text style={styles.side}>Дивиденд / купон</Text>
                      <Text style={styles.date}>{new Date(item.at).toLocaleString('ru-RU')}</Text>
                    </View>
                    <Text style={styles.ticker}>
                      {item.displaySymbol} · {item.market}
                    </Text>
                    <Text style={styles.sum}>+{item.amount.toFixed(2)} {ccy}</Text>
                  </View>
                </View>
              </Pressable>
            );
          }
          const st = item as StockTransaction;
          const sign = st.side === 'buy' ? '−' : '+';
          const ccy = st.settlement === 'RUB' ? '₽' : '$';
          const total =
            st.side === 'buy'
              ? st.grossSettlement + st.commission
              : st.grossSettlement - st.commission;
          return (
            <Pressable style={styles.card} onPress={() => setDetailTx(item)}>
              <View style={styles.firstRow}>
                {iconEl}
                <View style={styles.mainCol}>
                  <View style={styles.row}>
                    <Text style={styles.side}>{st.side === 'buy' ? 'Покупка' : 'Продажа'}</Text>
                    <Text style={styles.date}>{new Date(st.at).toLocaleString('ru-RU')}</Text>
                  </View>
                  <Text style={styles.ticker}>
                    {st.displaySymbol} · {st.quantity} шт. по {st.executedPrice.toFixed(4)} {ccy}
                  </Text>
                  <Text style={styles.sum}>
                    {sign}
                    {total.toFixed(2)} {ccy} (комиссия {st.commission.toFixed(2)} {ccy})
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        }}
      />
      </ScrollView>

      <TransactionDetailModal visible={detailTx != null} tx={detailTx} onClose={() => setDetailTx(null)} />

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
            {filterOptions.map((opt) => {
              const on = opt.id === filter;
              return (
                <Pressable
                  key={opt.id}
                  style={[styles.fabSubBtn, on && styles.fabSubBtnOn]}
                  onPress={() => {
                    setFilter(opt.id);
                    closeFab();
                  }}
                >
                  <Ionicons name={opt.icon} size={22} color={colors.blue} />
                  <Text style={styles.fabSubLabel}>{opt.label}</Text>
                  {on ? <Ionicons name="checkmark-circle" size={20} color={colors.blue} /> : null}
                </Pressable>
              );
            })}
          </Animated.View>
          <Animated.View style={{ transform: [{ rotate: fabRotate }] }}>
            <Pressable
              style={[styles.fabMainBtn, walletEmbedded && { backgroundColor: walletChrome.accent }]}
              onPress={toggleFab}
              accessibilityRole="button"
              accessibilityLabel="Категории операций"
              accessibilityState={{ expanded: fabOpen }}
            >
              <Ionicons name="add" size={30} color="#fff" />
            </Pressable>
          </Animated.View>
        </View>
      </>
    </View>
  );
}
