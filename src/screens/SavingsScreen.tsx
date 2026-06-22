import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  BackHandler,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DismissibleHint } from '../components/DismissibleHint';
import { HintsSurfaceText } from '../components/HintsSurfaceText';
import { SavingsCalculatorsSection } from '../components/SavingsCalculatorsSection';
import {
  canOpenProgram,
  maxRateInProgram,
  programsForCurrency,
  resolveAnnualRateForProgram,
} from '../constants/savingsPrograms';
import { usePortfolio } from '../context/PortfolioContext';
import { useTheme } from '../context/ThemeContext';
import { FAB_GAP_ABOVE_TAB_BAR, FLOATING_TAB_BAR_EXTRA_PAD } from '../navigation/FloatingMainTabBar';
import { walletEmbeddedScrollPaddingTop } from '../navigation/walletEmbeddedLayout';
import { getWalletChrome } from '../theme/walletChrome';
import { cardBase, raisedRow } from '../theme/viewStyles';
import { describeAutoSchedule, WEEKDAY_LABELS_SHORT } from '../utils/savingsAutoSchedule';
import { formatMoney } from '../utils/format';
import { depositFutureValueDailyCompound, monthsToApproxDays } from '../utils/savingsCalculator';
import type { AutoTopUpFrequency, SavingsAccount, SavingsLedgerKind } from '../types';
import type { SavingsProgramDef } from '../constants/savingsPrograms';

function savingsLedgerKindLabel(kind: SavingsLedgerKind): string {
  switch (kind) {
    case 'open':
      return 'Открытие';
    case 'top_up':
      return 'Пополнение';
    case 'withdraw':
      return 'Вывод на брокерский';
    case 'interest':
      return 'Начисление %';
    case 'auto_top_up':
      return 'Автопополнение';
    case 'close':
      return 'Закрытие';
    default:
      return kind;
  }
}

type Tab = 'piggy' | 'deposit';
type ViewMode = 'accounts' | 'open' | 'calculators';

export function SavingsScreen({ walletEmbedded = false }: { walletEmbedded?: boolean } = {}) {
  const { colors, isDark, tokens, typography, softUi, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();
  const walletChrome = useMemo(() => getWalletChrome(isDark), [isDark]);
  const {
    savings,
    savingsLedger,
    createSavings,
    topUpSavings,
    withdrawSavings,
    updateSavingsAccount,
    closeSavingsAccount,
    accrueSavings,
    rub,
    usd,
  } = usePortfolio();

  const [viewMode, setViewMode] = useState<ViewMode>('accounts');
  const [tab, setTab] = useState<Tab>('piggy');
  const [title, setTitle] = useState('');
  const [principal, setPrincipal] = useState('');
  const [ccy, setCcy] = useState<'RUB' | 'USD'>('RUB');
  const [programId, setProgramId] = useState('rub_nc_standard');
  const [autoEnabled, setAutoEnabled] = useState(false);
  const [autoAmount, setAutoAmount] = useState('');
  const [autoFrequency, setAutoFrequency] = useState<AutoTopUpFrequency>('monthly');
  const [autoDayOfWeek, setAutoDayOfWeek] = useState(1);
  const [autoDayOfMonth, setAutoDayOfMonth] = useState(15);
  const [autoSecondDay, setAutoSecondDay] = useState(28);
  const [autoLegacyPeriod, setAutoLegacyPeriod] = useState<7 | 1 | 30>(7);
  const [goalStr, setGoalStr] = useState('');

  const [topUpModal, setTopUpModal] = useState<{ id: string; title: string; ccy: 'RUB' | 'USD' } | null>(null);
  const [topUpStr, setTopUpStr] = useState('');
  const [withdrawModal, setWithdrawModal] = useState<{ id: string; title: string; ccy: 'RUB' | 'USD' } | null>(
    null
  );
  const [withdrawStr, setWithdrawStr] = useState('');
  const [editModal, setEditModal] = useState<SavingsAccount | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editGoalStr, setEditGoalStr] = useState('');
  const [editAutoEnabled, setEditAutoEnabled] = useState(false);
  const [editAutoAmount, setEditAutoAmount] = useState('');
  const [editAutoFrequency, setEditAutoFrequency] = useState<AutoTopUpFrequency>('monthly');
  const [editDayOfWeek, setEditDayOfWeek] = useState(1);
  const [editDayOfMonth, setEditDayOfMonth] = useState(15);
  const [editSecondDay, setEditSecondDay] = useState(28);
  const [editLegacyPeriod, setEditLegacyPeriod] = useState<7 | 1 | 30>(7);
  const [historyFor, setHistoryFor] = useState<SavingsAccount | null>(null);
  const [programPreview, setProgramPreview] = useState<SavingsProgramDef | null>(null);
  const [detailAccount, setDetailAccount] = useState<SavingsAccount | null>(null);

  const scrollRef = useRef<ScrollView>(null);
  const openAccountsSectionY = useRef(0);
  const fabExpand = useRef(new Animated.Value(0)).current;
  const [fabOpen, setFabOpen] = useState(false);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: walletEmbedded ? 'transparent' : colors.bg },
        scrollContent: {
          paddingHorizontal: tokens.space.md,
          paddingBottom: tokens.space.xxxxl,
        },
        title: { color: colors.text, fontSize: 26, fontWeight: '700' },
        sub: { color: colors.muted, marginTop: tokens.space.sm, fontSize: 13, lineHeight: 18 },
        broker: { color: colors.text, marginTop: tokens.space.sm, fontWeight: '600' },
        seg: { flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.xl },
        segBtn: {
          flex: 1,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
        },
        segOn: { borderColor: colors.blue, backgroundColor: colors.card },
        segText: { color: colors.muted, fontWeight: '700', fontSize: 13 },
        segTextOn: { color: colors.text },
        form: {
          ...cardBase(colors, isDark, tokens, softUi),
          marginTop: tokens.space.lg,
          padding: tokens.space.lg,
          borderRadius: tokens.radii.lg,
        },
        label: { color: colors.muted, marginTop: tokens.space.sm },
        input: {
          marginTop: tokens.space.sm,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          padding: tokens.space.sm,
          color: colors.text,
          backgroundColor: colors.surfaceMuted,
        },
        row: { flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.sm, flexWrap: 'wrap' },
        periodBtn: {
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.sm,
          borderWidth: 1,
          borderColor: colors.border,
        },
        periodOn: { borderColor: colors.blue, backgroundColor: colors.bg },
        btn: {
          marginTop: tokens.space.lg,
          minHeight: tokens.controls.minHeightButton,
          justifyContent: 'center',
          backgroundColor: colors.blue,
          paddingVertical: tokens.space.md,
          borderRadius: tokens.radii.md,
          alignItems: 'center',
        },
        btnText: { color: '#fff', fontWeight: '800' },
        section: {
          color: colors.text,
          fontWeight: '700',
          marginTop: tokens.space.xxl,
          marginBottom: tokens.space.sm,
        },
        empty: { color: colors.muted },
        card: {
          ...cardBase(colors, isDark, tokens, softUi),
          padding: tokens.space.lg,
          marginBottom: tokens.space.sm,
          borderRadius: tokens.radii.lg,
        },
        cardTitle: { color: colors.text, fontWeight: '800' },
        badge: {
          alignSelf: 'flex-start',
          marginTop: tokens.space.sm,
          paddingHorizontal: tokens.space.sm,
          paddingVertical: tokens.space.xs,
          borderRadius: tokens.space.sm,
          backgroundColor: colors.surfaceMuted,
        },
        badgeText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
        cardSub: { color: colors.muted, marginTop: 6, fontSize: 13 },
        actions: { flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.md, flexWrap: 'wrap' },
        actionBtn: {
          paddingHorizontal: tokens.space.lg,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        actionDanger: { borderColor: colors.red },
        actionText: { color: colors.blue, fontWeight: '800', fontSize: 13 },
        actionTextDanger: { color: colors.red, fontWeight: '800', fontSize: 13 },
        modalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'center',
          padding: tokens.space.xl,
        },
        modalCard: {
          ...cardBase(colors, isDark, tokens, softUi),
          padding: tokens.space.lg,
          backgroundColor: modalSurface(colors.card),
        },
        modalTitle: { color: colors.text, fontWeight: '800', fontSize: 17 },
        modalRow: { flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.lg },
        programCard: {
          ...raisedRow(colors, isDark, tokens, softUi),
          marginTop: tokens.space.sm,
          padding: tokens.space.md,
          borderRadius: tokens.radii.md,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        programCardOn: { borderColor: colors.blue, backgroundColor: colors.card },
        programName: { color: colors.text, fontWeight: '800', fontSize: 14 },
        programDesc: { color: colors.muted, fontSize: 12, marginTop: tokens.space.xs, lineHeight: 16 },
        programMeta: {
          color: colors.muted,
          fontSize: 11,
          marginTop: tokens.space.sm,
          fontWeight: '600',
        },
        hintText: { color: colors.muted, fontSize: 13, lineHeight: 18 },
        progressTrack: {
          height: tokens.space.sm,
          borderRadius: tokens.space.xs,
          backgroundColor: colors.surfaceMuted,
          marginTop: tokens.space.sm,
          overflow: 'hidden',
        },
        progressFill: { height: '100%', borderRadius: tokens.space.xs, backgroundColor: colors.blue },
        goalHint: { color: colors.muted, fontSize: 12, marginTop: tokens.space.xs },
        histRow: {
          paddingVertical: tokens.space.sm,
          borderBottomWidth: 1,
          borderBottomColor: colors.divider,
        },
        histKind: { color: colors.text, fontSize: 13, fontWeight: '600' },
        histMeta: { color: colors.muted, fontSize: 11, marginTop: 2 },
        linkBtn: { marginTop: tokens.space.sm, alignSelf: 'flex-start' },
        linkText: { color: colors.blue, fontWeight: '700', fontSize: 13 },
        cardHint: { color: colors.muted, fontSize: 11, marginTop: tokens.space.sm, lineHeight: 15 },
        detailActionsColumn: { marginTop: tokens.space.xl, gap: tokens.space.sm },
        detailActionBtn: {
          paddingVertical: tokens.space.md,
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
          alignItems: 'center',
        },
        detailActionBtnDanger: { borderColor: colors.red, backgroundColor: colors.bg },
        detailActionText: { color: colors.blue, fontWeight: '800', fontSize: 14 },
        detailActionTextDanger: { color: colors.red, fontWeight: '800', fontSize: 14 },
        insightsWrap: {
          marginTop: tokens.space.sm,
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
          padding: tokens.space.sm,
          gap: tokens.space.sm,
        },
        insightsRow: { flexDirection: 'row', gap: tokens.space.sm },
        insightsItem: {
          flex: 1,
          borderRadius: tokens.radii.sm,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          padding: tokens.space.sm,
        },
        insightsLabel: { color: colors.muted, fontSize: 11, fontWeight: '700' },
        insightsValue: { color: colors.text, marginTop: tokens.space.xs, fontSize: 13, fontWeight: '800' },
        miniChartWrap: {
          marginTop: tokens.space.sm,
          borderRadius: tokens.radii.sm,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          padding: tokens.space.sm,
        },
        miniChartBars: {
          marginTop: tokens.space.sm,
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: tokens.space.xs,
          height: tokens.space.xxxxxl,
        },
        miniChartBar: {
          flex: 1,
          minWidth: 2,
          borderTopLeftRadius: 2,
          borderTopRightRadius: 2,
          backgroundColor: colors.blue,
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
      }),
    [colors, isDark, tokens, walletEmbedded, softUi, modalBackdrop, modalSurface]
  );

  const depositPrograms = useMemo(() => programsForCurrency(ccy), [ccy]);

  useEffect(() => {
    if (tab !== 'deposit') return;
    const list = programsForCurrency(ccy);
    if (list.length === 0) return;
    if (!list.some((p) => p.id === programId)) {
      setProgramId(list[0].id);
    }
  }, [tab, ccy, programId]);

  useFocusEffect(
    useCallback(() => {
      accrueSavings();
    }, [accrueSavings])
  );

  const openAccounts = useMemo(() => savings.filter((s) => s.status === 'open'), [savings]);
  const closedAccounts = useMemo(() => savings.filter((s) => s.status === 'closed'), [savings]);

  const sumOpenRub = useMemo(
    () => openAccounts.filter((s) => s.currency === 'RUB').reduce((a, s) => a + s.principal, 0),
    [openAccounts]
  );
  const sumOpenUsd = useMemo(
    () => openAccounts.filter((s) => s.currency === 'USD').reduce((a, s) => a + s.principal, 0),
    [openAccounts]
  );

  const resetForm = () => {
    setTitle('');
    setPrincipal('');
    setGoalStr('');
    setAutoEnabled(false);
    setAutoAmount('');
    setAutoFrequency('monthly');
    setAutoDayOfWeek(1);
    setAutoDayOfMonth(15);
    setAutoSecondDay(28);
    setAutoLegacyPeriod(7);
    const first = programsForCurrency(ccy)[0];
    if (first) setProgramId(first.id);
  };

  const openNew = () => {
    const p = parseFloat(principal.replace(',', '.'));
    if (!Number.isFinite(p) || p <= 0) {
      Alert.alert('Сумма', 'Укажите сумму открытия больше нуля.');
      return;
    }
    if (tab === 'deposit') {
      const gate = canOpenProgram(programId, p);
      if (!gate.ok) {
        Alert.alert('Условия программы', gate.reason);
        return;
      }
      const g = goalStr.trim() !== '' ? parseFloat(goalStr.replace(',', '.')) : NaN;
      const goalTarget = Number.isFinite(g) && g > 0 ? g : undefined;
      createSavings({
        title: title.trim() || 'Накопительный счёт',
        currency: ccy,
        principal: p,
        kind: 'deposit',
        programId,
        goalTarget,
      });
    } else {
      const amt = parseFloat(autoAmount.replace(',', '.'));
      const auto =
        autoEnabled && autoAmount.trim() !== ''
          ? {
              enabled: true as const,
              amount: amt,
              frequency: autoFrequency,
              periodDays: autoFrequency === 'legacy_period' ? autoLegacyPeriod : undefined,
              dayOfWeek: autoFrequency === 'weekly' ? autoDayOfWeek : undefined,
              dayOfMonth:
                autoFrequency === 'monthly' || autoFrequency === 'twice_monthly' ? autoDayOfMonth : undefined,
              secondDayOfMonth: autoFrequency === 'twice_monthly' ? autoSecondDay : undefined,
            }
          : undefined;
      if (auto?.enabled && (!Number.isFinite(auto.amount) || auto.amount <= 0)) {
        Alert.alert('Автопополнение', 'Укажите сумму автопополнения или отключите опцию.');
        return;
      }
      const g = goalStr.trim() !== '' ? parseFloat(goalStr.replace(',', '.')) : NaN;
      const goalTarget = Number.isFinite(g) && g > 0 ? g : undefined;
      createSavings({
        title: title.trim() || 'Копилка',
        currency: ccy,
        principal: p,
        annualRatePercent: 0,
        kind: 'piggy',
        autoTopUp: auto,
        goalTarget,
      });
    }
    resetForm();
  };

  const confirmClose = (acc: SavingsAccount) => {
    Alert.alert(
      'Закрыть счёт',
      `Вернуть ${formatMoney(acc.principal, acc.currency)} на брокерский счёт? Проценты и сумма учтены в остатке.`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Закрыть',
          style: 'destructive',
          onPress: () => {
            const res = closeSavingsAccount(acc.id);
            if (!res.ok) Alert.alert('Ошибка', res.error);
          },
        },
      ]
    );
  };

  const submitTopUp = () => {
    if (!topUpModal) return;
    const n = parseFloat(topUpStr.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) {
      Alert.alert('Сумма', 'Введите корректную сумму.');
      return;
    }
    const res = topUpSavings(topUpModal.id, n);
    if (!res.ok) Alert.alert('Ошибка', res.error);
    else {
      setTopUpModal(null);
      setTopUpStr('');
    }
  };

  const submitWithdraw = () => {
    if (!withdrawModal) return;
    const n = parseFloat(withdrawStr.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) {
      Alert.alert('Сумма', 'Введите корректную сумму.');
      return;
    }
    const res = withdrawSavings(withdrawModal.id, n);
    if (!res.ok) Alert.alert('Ошибка', res.error);
    else {
      setWithdrawModal(null);
      setWithdrawStr('');
    }
  };

  const submitEdit = () => {
    if (!editModal) return;
    const title = editTitle.trim();
    const g = editGoalStr.trim() === '' ? null : parseFloat(editGoalStr.replace(',', '.'));
    const goalTarget =
      g != null && Number.isFinite(g) && g > 0 ? g : null;
    if (editModal.kind === 'piggy') {
      const amt = parseFloat(editAutoAmount.replace(',', '.'));
      const auto =
        editAutoEnabled && editAutoAmount.trim() !== ''
          ? {
              enabled: true as const,
              amount: amt,
              frequency: editAutoFrequency,
              periodDays: editAutoFrequency === 'legacy_period' ? editLegacyPeriod : undefined,
              dayOfWeek: editAutoFrequency === 'weekly' ? editDayOfWeek : undefined,
              dayOfMonth:
                editAutoFrequency === 'monthly' || editAutoFrequency === 'twice_monthly'
                  ? editDayOfMonth
                  : undefined,
              secondDayOfMonth: editAutoFrequency === 'twice_monthly' ? editSecondDay : undefined,
            }
          : null;
      if (auto?.enabled && (!Number.isFinite(auto.amount) || auto.amount <= 0)) {
        Alert.alert('Автопополнение', 'Укажите сумму или отключите.');
        return;
      }
      updateSavingsAccount(editModal.id, {
        title: title || editModal.title,
        goalTarget,
        autoTopUp: auto,
      });
    } else {
      updateSavingsAccount(editModal.id, { title: title || editModal.title, goalTarget });
    }
    setEditModal(null);
  };

  const historyEntries = useMemo(() => {
    if (!historyFor) return [];
    return savingsLedger
      .filter((e) => e.savingsAccountId === historyFor.id)
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 50);
  }, [historyFor, savingsLedger]);

  const accountFinanceMap = useMemo(() => {
    const map = new Map<
      string,
      { funded: number; withdrawn: number; interest: number; transactionsCount: number }
    >();
    for (const e of savingsLedger) {
      const prev = map.get(e.savingsAccountId) ?? {
        funded: 0,
        withdrawn: 0,
        interest: 0,
        transactionsCount: 0,
      };
      if (e.kind === 'open' || e.kind === 'top_up' || e.kind === 'auto_top_up') prev.funded += e.amount;
      if (e.kind === 'withdraw' || e.kind === 'close') prev.withdrawn += e.amount;
      if (e.kind === 'interest') prev.interest += e.amount;
      prev.transactionsCount += 1;
      map.set(e.savingsAccountId, prev);
    }
    return map;
  }, [savingsLedger]);

  const accountInterest30dSeriesMap = useMemo(() => {
    const MS_DAY = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const start = today.getTime() - 29 * MS_DAY;
    const map = new Map<string, number[]>();

    for (const e of savingsLedger) {
      if (e.kind !== 'interest') continue;
      const t = new Date(e.at).getTime();
      if (!Number.isFinite(t) || t < start) continue;
      const dayIdx = Math.floor((t - start) / MS_DAY);
      if (dayIdx < 0 || dayIdx > 29) continue;
      const arr = map.get(e.savingsAccountId) ?? Array.from({ length: 30 }, () => 0);
      arr[dayIdx] += e.amount;
      map.set(e.savingsAccountId, arr);
    }
    return map;
  }, [savingsLedger]);

  const detailResolved = useMemo(() => {
    if (!detailAccount) return null;
    return savings.find((s) => s.id === detailAccount.id) ?? detailAccount;
  }, [detailAccount, savings]);

  const renderDepositInsightsView = (acc: SavingsAccount) => {
    const s = accountFinanceMap.get(acc.id) ?? { funded: 0, withdrawn: 0, interest: 0, transactionsCount: 0 };
    const netProfit = acc.principal + s.withdrawn - s.funded;
    const daysOpen = Math.max(
      1,
      Math.floor((Date.now() - new Date(acc.openedAt).getTime()) / (1000 * 60 * 60 * 24))
    );
    const dailyEst = acc.principal * (acc.annualRatePercent / 100 / 365);
    const monthEst = dailyEst * 30;
    const roiPct = s.funded > 0 ? (netProfit / s.funded) * 100 : 0;
    const now = new Date();
    const monthDays = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const dayOfMonth = now.getDate();
    const daysLeftInMonth = Math.max(0, monthDays - dayOfMonth);
    const tillMonthEndEst = dailyEst * daysLeftInMonth;
    const interest30d = savingsLedger
      .filter((e) => e.savingsAccountId === acc.id && e.kind === 'interest')
      .filter((e) => Date.now() - new Date(e.at).getTime() <= 30 * 24 * 60 * 60 * 1000)
      .reduce((sum, e) => sum + e.amount, 0);
    const avgDaily30d = interest30d / 30;
    const series = accountInterest30dSeriesMap.get(acc.id) ?? Array.from({ length: 30 }, () => 0);
    const maxSeries = Math.max(...series, 0.0000001);
    return (
      <View style={styles.insightsWrap}>
        <View style={styles.insightsRow}>
          <View style={styles.insightsItem}>
            <Text style={styles.insightsLabel}>Начислено процентов</Text>
            <Text style={[styles.insightsValue, { color: colors.green }]}>
              +{formatMoney(s.interest, acc.currency)}
            </Text>
          </View>
          <View style={styles.insightsItem}>
            <Text style={styles.insightsLabel}>Доход по счёту</Text>
            <Text style={[styles.insightsValue, { color: netProfit >= 0 ? colors.green : colors.red }]}>
              {netProfit >= 0 ? '+' : ''}
              {formatMoney(netProfit, acc.currency)}
            </Text>
          </View>
        </View>
        <View style={styles.insightsRow}>
          <View style={styles.insightsItem}>
            <Text style={styles.insightsLabel}>Получено на брокерский</Text>
            <Text style={styles.insightsValue}>{formatMoney(s.withdrawn, acc.currency)}</Text>
          </View>
          <View style={styles.insightsItem}>
            <Text style={styles.insightsLabel}>Вложено в счёт</Text>
            <Text style={styles.insightsValue}>{formatMoney(s.funded, acc.currency)}</Text>
          </View>
        </View>
        <Text style={styles.goalHint}>
          Открыт {daysOpen} дн. · Операций: {s.transactionsCount} · Доходность: {roiPct.toFixed(2)}%
        </Text>
        <Text style={styles.goalHint}>
          Прогноз при текущем остатке: ~{formatMoney(dailyEst, acc.currency)} в день и ~
          {formatMoney(monthEst, acc.currency)} за 30 дней.
        </Text>
        <Text style={styles.goalHint}>
          До конца месяца (~{daysLeftInMonth} дн.): {formatMoney(tillMonthEndEst, acc.currency)} · Средняя
          факт-доходность за 30 дн.: {formatMoney(avgDaily30d, acc.currency)} / день
        </Text>
        <View style={styles.miniChartWrap}>
          <Text style={styles.insightsLabel}>Доход по дням (последние 30 дней)</Text>
          <View style={styles.miniChartBars}>
            {series.map((v, i) => (
              <View
                key={`${acc.id}-${i}`}
                style={[
                  styles.miniChartBar,
                  {
                    height: `${Math.max(4, (v / maxSeries) * 100)}%`,
                    opacity: v > 0 ? 0.95 : 0.22,
                    backgroundColor: i >= 23 ? colors.green : colors.blue,
                  },
                ]}
              />
            ))}
          </View>
        </View>
      </View>
    );
  };

  const openEditForAccount = useCallback((acc: SavingsAccount) => {
    setDetailAccount(null);
    setEditModal(acc);
    setEditTitle(acc.title);
    setEditGoalStr(acc.goalTarget != null ? String(acc.goalTarget) : '');
    setEditAutoEnabled(!!acc.autoTopUp?.enabled);
    setEditAutoAmount(acc.autoTopUp?.amount != null ? String(acc.autoTopUp.amount) : '');
    const at = acc.autoTopUp;
    if (at && (!at.frequency || at.frequency === 'legacy_period')) {
      setEditAutoFrequency('legacy_period');
      setEditLegacyPeriod(at.periodDays === 1 || at.periodDays === 30 ? (at.periodDays as 1 | 30) : 7);
    } else if (at?.frequency) {
      setEditAutoFrequency(at.frequency);
      setEditDayOfWeek(at.dayOfWeek ?? 1);
      setEditDayOfMonth(at.dayOfMonth ?? 15);
      setEditSecondDay(at.secondDayOfMonth ?? 28);
    } else {
      setEditAutoFrequency('monthly');
    }
  }, []);

  const renderCard = (acc: SavingsAccount, closed: boolean) => (
    <Pressable
      key={acc.id}
      style={styles.card}
      onLongPress={() => setDetailAccount(acc)}
      delayLongPress={380}
    >
      <Text style={styles.cardTitle}>{acc.title}</Text>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>
          {acc.kind === 'piggy' ? 'Копилка' : 'Накопительный счёт'}
          {closed ? ' · закрыт' : ' · открыт'}
        </Text>
      </View>
      <Text style={styles.cardSub}>
        {closed ? 'Остаток на момент закрытия: ' : 'Остаток: '}
        {formatMoney(acc.principal, acc.currency)}
        {!closed && acc.kind === 'deposit' && acc.annualRatePercent > 0
          ? `\n${acc.programLabel ? `${acc.programLabel} · ` : ''}сейчас ${acc.annualRatePercent}% годовых (капитализация на счёте)`
          : ''}
      </Text>
      {!closed && acc.kind === 'piggy' && acc.autoTopUp?.enabled && (
        <Text style={styles.cardSub}>Автопополнение: {describeAutoSchedule(acc.autoTopUp)}</Text>
      )}
      {!closed && acc.kind === 'deposit' && (() => {
        const s = accountFinanceMap.get(acc.id) ?? { funded: 0, withdrawn: 0, interest: 0, transactionsCount: 0 };
        return (
          <Text style={styles.goalHint}>
            Начислено процентов: +{formatMoney(s.interest, acc.currency)} · Вложено: {formatMoney(s.funded, acc.currency)}
          </Text>
        );
      })()}
      {!closed && acc.goalTarget != null && acc.goalTarget > 0 && (
        <>
          <Text style={styles.goalHint}>
            Цель:{' '}
            <Text style={typography.numeric}>{formatMoney(acc.goalTarget, acc.currency)}</Text>
            {' · '}
            <Text style={typography.numeric}>
              {Math.min(100, Math.round((acc.principal / acc.goalTarget) * 100))}%
            </Text>
          </Text>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, (acc.principal / acc.goalTarget) * 100)}%`,
                },
              ]}
            />
          </View>
        </>
      )}
      <Text style={styles.cardSub}>
        {closed && acc.closedAt
          ? `Закрыт: ${new Date(acc.closedAt).toLocaleString('ru-RU')}`
          : `Открыт: ${new Date(acc.openedAt).toLocaleDateString('ru-RU')}`}
      </Text>
      <HintsSurfaceText style={styles.cardHint}>Удерживайте карточку — подробности, пополнение, вывод и другое</HintsSurfaceText>
    </Pressable>
  );

  const principalNum = parseFloat(principal.replace(',', '.'));
  const previewRate =
    tab === 'deposit' && Number.isFinite(principalNum) && principalNum > 0
      ? resolveAnnualRateForProgram(programId, principalNum)
      : null;
  const previewGate = tab === 'deposit' && Number.isFinite(principalNum) ? canOpenProgram(programId, principalNum) : null;

  const programPreviewScenarios = useMemo(() => {
    if (!programPreview) return null;
    const entered = parseFloat(principal.replace(',', '.'));
    const basePrincipal =
      Number.isFinite(entered) && entered > 0 ? entered : Math.max(programPreview.minBalance, programPreview.currency === 'RUB' ? 100_000 : 1_000);
    const gate = canOpenProgram(programPreview.id, basePrincipal);
    if (!gate.ok) return { principal: basePrincipal, rate: 0, values: [basePrincipal, basePrincipal, basePrincipal] as const };
    const r = resolveAnnualRateForProgram(programPreview.id, basePrincipal);
    const m3 = depositFutureValueDailyCompound(basePrincipal, r, monthsToApproxDays(3));
    const m6 = depositFutureValueDailyCompound(basePrincipal, r, monthsToApproxDays(6));
    const m12 = depositFutureValueDailyCompound(basePrincipal, r, monthsToApproxDays(12));
    return { principal: basePrincipal, rate: r, values: [m3, m6, m12] as const };
  }, [programPreview, principal]);

  const openDepositFromCalculator = useCallback(
    (input: { currency: 'RUB' | 'USD'; programId: string; principal: number }) => {
      setViewMode('open');
      setTab('deposit');
      setCcy(input.currency);
      setProgramId(input.programId);
      setPrincipal(String(input.principal));
      if (!title.trim()) setTitle('Накопительный счёт');
      if (goalStr.trim() === '') setGoalStr('');
    },
    [goalStr, title]
  );

  const openPiggyFromCalculator = useCallback(
    (input: { currency: 'RUB' | 'USD'; goalTarget: number; monthlyAutoAmount: number }) => {
      setViewMode('open');
      setTab('piggy');
      setCcy(input.currency);
      setGoalStr(String(Math.round(input.goalTarget)));
      setPrincipal('0');
      setAutoEnabled(true);
      setAutoFrequency('monthly');
      setAutoDayOfMonth(15);
      setAutoAmount(input.monthlyAutoAmount.toFixed(input.currency === 'RUB' ? 2 : 4));
      if (!title.trim()) setTitle('Копилка');
    },
    [title]
  );

  const closeFab = useCallback(() => {
    setFabOpen(false);
    Animated.spring(fabExpand, { toValue: 0, useNativeDriver: true, friction: 9 }).start();
  }, [fabExpand]);

  const toggleFab = useCallback(() => {
    const next = !fabOpen;
    setFabOpen(next);
    Animated.spring(fabExpand, { toValue: next ? 1 : 0, useNativeDriver: true, friction: 9 }).start();
  }, [fabExpand, fabOpen]);

  const fabRotate = fabExpand.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] });
  const fabSubOpacity = fabExpand.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0, 1] });
  const fabSubLift = fabExpand.interpolate({ inputRange: [0, 1], outputRange: [44, 0] });
  const fabSubScale = fabExpand.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] });

  const scrollToOpenAccounts = useCallback(() => {
    closeFab();
    setViewMode('accounts');
    setTimeout(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, openAccountsSectionY.current - 12),
        animated: true,
      });
    }, 160);
  }, [closeFab]);

  const fabGoPiggy = useCallback(() => {
    closeFab();
    setViewMode('open');
    setTab('piggy');
  }, [closeFab]);

  const fabGoDeposit = useCallback(() => {
    closeFab();
    setViewMode('open');
    setTab('deposit');
  }, [closeFab]);

  const fabGoCalculators = useCallback(() => {
    closeFab();
    setViewMode('calculators');
  }, [closeFab]);

  useEffect(() => {
    if (!fabOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeFab();
      return true;
    });
    return () => sub.remove();
  }, [fabOpen, closeFab]);

  const fabBottom = FAB_GAP_ABOVE_TAB_BAR + insets.bottom + FLOATING_TAB_BAR_EXTRA_PAD;

  return (
    <View style={styles.root}>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: walletEmbedded
              ? walletEmbeddedScrollPaddingTop(insets)
              : tokens.space.md,
          },
          { paddingBottom: 108 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {!walletEmbedded ? (
          <Text style={[styles.sub, { marginBottom: 6 }]}>
            Переключение разделов — через кнопку «+» внизу справа.
          </Text>
        ) : null}

        {viewMode === 'calculators' && (
          <SavingsCalculatorsSection
            onOpenDepositFromCalculator={openDepositFromCalculator}
            onOpenPiggyFromCalculator={openPiggyFromCalculator}
          />
        )}

        {viewMode === 'accounts' && (
          <>
            <DismissibleHint storageKey="@invest_app_hint_savings_intro_v2">
              <Text style={styles.hintText}>
                Копилка — отдельный конверт без процентов, можно включить автоперевод с брокерского счёта. Накопительный
                счёт — выберите программу: ставка зависит от остатка по ступеням; проценты капитализируются на счёте.
                Условия не являются рекламой банковских продуктов.
              </Text>
            </DismissibleHint>
            <Text style={styles.broker}>
              На брокерских счетах: {formatMoney(rub, 'RUB')} · {formatMoney(usd, 'USD')}
            </Text>
            <Text style={[styles.sub, { marginTop: 4 }]}>
              В накоплениях (открыто): {formatMoney(sumOpenRub, 'RUB')} · {formatMoney(sumOpenUsd, 'USD')}
            </Text>

            <View
              onLayout={(e) => {
                openAccountsSectionY.current = e.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.section}>Открытые</Text>
              {openAccounts.length === 0 ? (
                <Text style={styles.empty}>Пока нет открытых счетов</Text>
              ) : (
                openAccounts.map((a) => renderCard(a, false))
              )}

              {closedAccounts.length > 0 && (
                <>
                  <Text style={styles.section}>Закрытые</Text>
                  {closedAccounts.map((a) => renderCard(a, true))}
                </>
              )}
            </View>
          </>
        )}

        {viewMode === 'open' && (
          <>
            <DismissibleHint storageKey="@invest_app_hint_savings_intro_v2">
              <Text style={styles.hintText}>
                Копилка — отдельный конверт без процентов, можно включить автоперевод с брокерского счёта. Накопительный
                счёт — выберите программу: ставка зависит от остатка по ступеням; проценты капитализируются на счёте.
              </Text>
            </DismissibleHint>
            <Text style={styles.broker}>
              На брокерских счетах: {formatMoney(rub, 'RUB')} · {formatMoney(usd, 'USD')}
            </Text>
            <Text style={[styles.sub, { marginTop: 4 }]}>
              В накоплениях (открыто): {formatMoney(sumOpenRub, 'RUB')} · {formatMoney(sumOpenUsd, 'USD')}
            </Text>

            <View style={styles.seg}>
              <Pressable style={[styles.segBtn, tab === 'piggy' && styles.segOn]} onPress={() => setTab('piggy')}>
                <Text style={[styles.segText, tab === 'piggy' && styles.segTextOn]}>Копилка</Text>
              </Pressable>
              <Pressable style={[styles.segBtn, tab === 'deposit' && styles.segOn]} onPress={() => setTab('deposit')}>
                <Text style={[styles.segText, tab === 'deposit' && styles.segTextOn]}>Накопительный счёт</Text>
              </Pressable>
            </View>

            <View style={styles.form}>
        <Text style={styles.label}>Название</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder={tab === 'piggy' ? 'Например: Отпуск' : 'Например: Подушка'}
          placeholderTextColor={colors.muted}
        />
        <Text style={styles.label}>Валюта</Text>
        <View style={styles.row}>
          <Pressable style={[styles.periodBtn, ccy === 'RUB' && styles.periodOn]} onPress={() => setCcy('RUB')}>
            <Text style={[styles.segText, ccy === 'RUB' && styles.segTextOn]}>₽</Text>
          </Pressable>
          <Pressable style={[styles.periodBtn, ccy === 'USD' && styles.periodOn]} onPress={() => setCcy('USD')}>
            <Text style={[styles.segText, ccy === 'USD' && styles.segTextOn]}>$</Text>
          </Pressable>
        </View>
        <Text style={styles.label}>Сумма при открытии</Text>
        <TextInput
          style={styles.input}
          placeholder="0"
          placeholderTextColor={colors.muted}
          keyboardType="decimal-pad"
          value={principal}
          onChangeText={setPrincipal}
        />
        <Text style={styles.label}>Цель накопления (необязательно)</Text>
        <TextInput
          style={styles.input}
          placeholder="Например: 300000"
          placeholderTextColor={colors.muted}
          keyboardType="decimal-pad"
          value={goalStr}
          onChangeText={setGoalStr}
        />

        {tab === 'deposit' && (
          <>
            <DismissibleHint storageKey="@invest_sim_hint_savings_programs_v1">
              <Text style={styles.hintText}>
                Программы по образцу накопительных счетов в крупных банках РФ: ставка пересчитывается при изменении остатка
                (пополнение переводит вас на другую «ступень»).
              </Text>
            </DismissibleHint>
            <Text style={styles.label}>Программа</Text>
            {depositPrograms.map((prog) => {
              const on = programId === prog.id;
              const maxR = maxRateInProgram(prog);
              return (
                <Pressable
                  key={prog.id}
                  style={[styles.programCard, on && styles.programCardOn]}
                  onPress={() => setProgramId(prog.id)}
                  onLongPress={() => setProgramPreview(prog)}
                  delayLongPress={320}
                >
                  <Text style={styles.programName}>{prog.name}</Text>
                  <Text style={styles.programDesc}>{prog.description}</Text>
                  <Text style={styles.programMeta}>
                    Мин. открытие:{' '}
                    {prog.currency === 'RUB'
                      ? `${prog.minBalance.toLocaleString('ru-RU')} ₽`
                      : `$${prog.minBalance.toLocaleString('en-US')}`}{' '}
                    · до {maxR}% годовых по ступеням
                  </Text>
                </Pressable>
              );
            })}
            {previewGate && !previewGate.ok ? (
              <Text style={[styles.programMeta, { color: colors.red, marginTop: 8 }]}>{previewGate.reason}</Text>
            ) : null}
            {previewGate?.ok && previewRate != null && previewRate > 0 ? (
              <Text style={[styles.programMeta, { marginTop: 8, color: colors.text }]}>
                По введённой сумме сейчас: ~{previewRate}% годовых
              </Text>
            ) : null}
            <HintsSurfaceText style={[styles.programMeta, { marginTop: 8 }]}>
              Удерживайте карточку программы, чтобы увидеть подробные условия.
            </HintsSurfaceText>
          </>
        )}

        {tab === 'piggy' && (
          <>
            <DismissibleHint storageKey="@invest_sim_hint_savings_piggy_autopup_v1">
              <Text style={styles.hintText}>
                Автопополнение списывает сумму с брокерского счёта в копилку при открытии этого экрана в выбранные даты
                (раз в неделю, раз в месяц или два раза в месяц). Можно выбрать «как раньше» — каждые 1 / 7 / 30 дней.
              </Text>
            </DismissibleHint>
            <Text style={styles.label}>Автопополнение с брокерского счёта</Text>
            <View style={styles.row}>
              <Pressable
                style={[styles.periodBtn, !autoEnabled && styles.periodOn]}
                onPress={() => setAutoEnabled(false)}
              >
                <Text style={[styles.segText, !autoEnabled && styles.segTextOn]}>Выкл</Text>
              </Pressable>
              <Pressable
                style={[styles.periodBtn, autoEnabled && styles.periodOn]}
                onPress={() => setAutoEnabled(true)}
              >
                <Text style={[styles.segText, autoEnabled && styles.segTextOn]}>Вкл</Text>
              </Pressable>
            </View>
            {autoEnabled && (
              <>
                <Text style={styles.label}>Сумма списания</Text>
                <TextInput
                  style={styles.input}
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                  keyboardType="decimal-pad"
                  value={autoAmount}
                  onChangeText={setAutoAmount}
                />
                <Text style={styles.label}>Как часто</Text>
                <View style={styles.row}>
                  {(
                    [
                      ['weekly', 'Раз в неделю'],
                      ['monthly', 'Раз в месяц'],
                      ['twice_monthly', '2× в месяц'],
                      ['legacy_period', 'Каждые N дн.'],
                    ] as const
                  ).map(([id, label]) => (
                    <Pressable
                      key={id}
                      style={[styles.periodBtn, autoFrequency === id && styles.periodOn]}
                      onPress={() => setAutoFrequency(id)}
                    >
                      <Text style={[styles.segText, autoFrequency === id && styles.segTextOn]} numberOfLines={2}>
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {autoFrequency === 'weekly' && (
                  <>
                    <Text style={styles.label}>День недели списания</Text>
                    <View style={styles.row}>
                      {WEEKDAY_LABELS_SHORT.map((label, i) => {
                        const dow = i + 1;
                        return (
                          <Pressable
                            key={label}
                            style={[styles.periodBtn, autoDayOfWeek === dow && styles.periodOn]}
                            onPress={() => setAutoDayOfWeek(dow)}
                          >
                            <Text style={[styles.segText, autoDayOfWeek === dow && styles.segTextOn]}>{label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </>
                )}
                {autoFrequency === 'monthly' && (
                  <>
                    <Text style={styles.label}>Число месяца (1–28)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="number-pad"
                      value={String(autoDayOfMonth)}
                      onChangeText={(t) => {
                        const n = parseInt(t.replace(/\D/g, ''), 10);
                        if (t === '') return;
                        if (Number.isFinite(n)) setAutoDayOfMonth(Math.min(28, Math.max(1, n)));
                      }}
                      placeholderTextColor={colors.muted}
                    />
                  </>
                )}
                {autoFrequency === 'twice_monthly' && (
                  <>
                    <Text style={styles.label}>Первое число месяца (1–28)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="number-pad"
                      value={String(autoDayOfMonth)}
                      onChangeText={(t) => {
                        const n = parseInt(t.replace(/\D/g, ''), 10);
                        if (t === '') return;
                        if (Number.isFinite(n)) setAutoDayOfMonth(Math.min(28, Math.max(1, n)));
                      }}
                      placeholderTextColor={colors.muted}
                    />
                    <Text style={styles.label}>Второе число месяца (1–28)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="number-pad"
                      value={String(autoSecondDay)}
                      onChangeText={(t) => {
                        const n = parseInt(t.replace(/\D/g, ''), 10);
                        if (t === '') return;
                        if (Number.isFinite(n)) setAutoSecondDay(Math.min(28, Math.max(1, n)));
                      }}
                      placeholderTextColor={colors.muted}
                    />
                  </>
                )}
                {autoFrequency === 'legacy_period' && (
                  <>
                    <Text style={styles.label}>Интервал</Text>
                    <View style={styles.row}>
                      {([1, 7, 30] as const).map((d) => (
                        <Pressable
                          key={d}
                          style={[styles.periodBtn, autoLegacyPeriod === d && styles.periodOn]}
                          onPress={() => setAutoLegacyPeriod(d)}
                        >
                          <Text style={[styles.segText, autoLegacyPeriod === d && styles.segTextOn]}>
                            {d === 1 ? '1 день' : d === 7 ? '7 дней' : '30 дней'}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                )}
              </>
            )}
          </>
        )}

        <Pressable style={styles.btn} onPress={openNew}>
          <Text style={styles.btnText}>{tab === 'piggy' ? 'Открыть копилку' : 'Открыть счёт'}</Text>
        </Pressable>
      </View>
          </>
        )}
      </ScrollView>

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
            <Pressable
              style={[styles.fabSubBtn, viewMode === 'open' && tab === 'deposit' && styles.fabSubBtnOn]}
              onPress={fabGoDeposit}
            >
              <Ionicons name="trending-up-outline" size={22} color={colors.blue} />
              <Text style={styles.fabSubLabel}>Накопительный счёт</Text>
            </Pressable>
            <Pressable
              style={[styles.fabSubBtn, viewMode === 'open' && tab === 'piggy' && styles.fabSubBtnOn]}
              onPress={fabGoPiggy}
            >
              <Ionicons name="cash-outline" size={22} color={colors.blue} />
              <Text style={styles.fabSubLabel}>Копилка</Text>
            </Pressable>
            <Pressable
              style={[styles.fabSubBtn, viewMode === 'accounts' && styles.fabSubBtnOn]}
              onPress={scrollToOpenAccounts}
            >
              <Ionicons name="list-outline" size={22} color={colors.blue} />
              <Text style={styles.fabSubLabel}>Открытые счета</Text>
            </Pressable>
            <Pressable
              style={[styles.fabSubBtn, viewMode === 'calculators' && styles.fabSubBtnOn]}
              onPress={fabGoCalculators}
            >
              <Ionicons name="calculator-outline" size={22} color={colors.blue} />
              <Text style={styles.fabSubLabel}>Калькуляторы</Text>
            </Pressable>
          </Animated.View>
          <Animated.View style={{ transform: [{ rotate: fabRotate }] }}>
            <Pressable
              style={[styles.fabMainBtn, walletEmbedded && { backgroundColor: walletChrome.accent }]}
              onPress={toggleFab}
              accessibilityRole="button"
              accessibilityLabel="Действия с накоплениями"
              accessibilityState={{ expanded: fabOpen }}
            >
              <Ionicons name="add" size={30} color="#fff" />
            </Pressable>
          </Animated.View>
        </View>
      </>

      <Modal
        visible={detailResolved != null}
        transparent
        animationType="fade"
        onRequestClose={() => setDetailAccount(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setDetailAccount(null)}>
          <Pressable style={[styles.modalCard, { maxHeight: '92%' }]} onPress={(e) => e.stopPropagation()}>
            {detailResolved ? (
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={styles.modalTitle}>Подробнее</Text>
                <Text style={styles.cardTitle}>{detailResolved.title}</Text>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {detailResolved.kind === 'piggy' ? 'Копилка' : 'Накопительный счёт'}
                    {detailResolved.status === 'closed' ? ' · закрыт' : ' · открыт'}
                  </Text>
                </View>
                <Text style={styles.cardSub}>
                  {detailResolved.status === 'closed' ? 'Остаток на момент закрытия: ' : 'Остаток: '}
                  {formatMoney(detailResolved.principal, detailResolved.currency)}
                  {detailResolved.status === 'open' &&
                  detailResolved.kind === 'deposit' &&
                  detailResolved.annualRatePercent > 0
                    ? `\n${detailResolved.programLabel ? `${detailResolved.programLabel} · ` : ''}сейчас ${detailResolved.annualRatePercent}% годовых (капитализация на счёте)`
                    : ''}
                </Text>
                {detailResolved.status === 'open' && detailResolved.kind === 'piggy' && detailResolved.autoTopUp?.enabled && (
                  <Text style={styles.cardSub}>Автопополнение: {describeAutoSchedule(detailResolved.autoTopUp)}</Text>
                )}
                {detailResolved.status === 'open' && detailResolved.kind === 'deposit' && (
                  renderDepositInsightsView(detailResolved)
                )}
                {detailResolved.status === 'open' && detailResolved.kind === 'piggy' && (() => {
                  const s = accountFinanceMap.get(detailResolved.id) ?? {
                    funded: 0,
                    withdrawn: 0,
                    interest: 0,
                    transactionsCount: 0,
                  };
                  return (
                    <View style={[styles.insightsWrap, { marginTop: 10 }]}>
                      <Text style={styles.insightsLabel}>Движения по копилке</Text>
                      <Text style={styles.cardSub}>
                        Вложено: {formatMoney(s.funded, detailResolved.currency)} · На брокерский:{' '}
                        {formatMoney(s.withdrawn, detailResolved.currency)} · Операций: {s.transactionsCount}
                      </Text>
                    </View>
                  );
                })()}
                {detailResolved.goalTarget != null && detailResolved.goalTarget > 0 && (
                  <>
                    <Text style={[styles.goalHint, { marginTop: tokens.space.sm + tokens.space.xs }]}>
                      Цель:{' '}
                      <Text style={typography.numeric}>
                        {formatMoney(detailResolved.goalTarget, detailResolved.currency)}
                      </Text>
                      {' · '}
                      <Text style={typography.numeric}>
                        {Math.min(100, Math.round((detailResolved.principal / detailResolved.goalTarget) * 100))}%
                      </Text>
                    </Text>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${Math.min(100, (detailResolved.principal / detailResolved.goalTarget) * 100)}%`,
                          },
                        ]}
                      />
                    </View>
                  </>
                )}
                <Text style={[styles.cardSub, { marginTop: 10 }]}>
                  {detailResolved.status === 'closed' && detailResolved.closedAt
                    ? `Закрыт: ${new Date(detailResolved.closedAt).toLocaleString('ru-RU')}`
                    : `Открыт: ${new Date(detailResolved.openedAt).toLocaleDateString('ru-RU')}`}
                </Text>

                <View style={styles.detailActionsColumn}>
                  {detailResolved.status === 'open' && (
                    <>
                      <Pressable
                        style={styles.detailActionBtn}
                        onPress={() => {
                          setDetailAccount(null);
                          setTopUpModal({
                            id: detailResolved.id,
                            title: detailResolved.title,
                            ccy: detailResolved.currency,
                          });
                          setTopUpStr('');
                        }}
                      >
                        <Text style={styles.detailActionText}>Пополнить</Text>
                      </Pressable>
                      <Pressable
                        style={styles.detailActionBtn}
                        onPress={() => {
                          setDetailAccount(null);
                          setWithdrawModal({
                            id: detailResolved.id,
                            title: detailResolved.title,
                            ccy: detailResolved.currency,
                          });
                          setWithdrawStr('');
                        }}
                      >
                        <Text style={styles.detailActionText}>Вывести</Text>
                      </Pressable>
                      <Pressable style={styles.detailActionBtn} onPress={() => openEditForAccount(detailResolved)}>
                        <Text style={styles.detailActionText}>Редактировать</Text>
                      </Pressable>
                    </>
                  )}
                  <Pressable
                    style={styles.detailActionBtn}
                    onPress={() => {
                      setHistoryFor(detailResolved);
                      setDetailAccount(null);
                    }}
                  >
                    <Text style={styles.detailActionText}>История движений</Text>
                  </Pressable>
                  {detailResolved.status === 'open' && (
                    <Pressable
                      style={[styles.detailActionBtn, styles.detailActionBtnDanger]}
                      onPress={() => {
                        const acc = detailResolved;
                        setDetailAccount(null);
                        confirmClose(acc);
                      }}
                    >
                      <Text style={styles.detailActionTextDanger}>Закрыть и вернуть на брокерский</Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={[styles.btn, { marginTop: 4 }]}
                    onPress={() => setDetailAccount(null)}
                  >
                    <Text style={styles.btnText}>Закрыть окно</Text>
                  </Pressable>
                </View>
              </ScrollView>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={topUpModal != null} transparent animationType="fade" onRequestClose={() => setTopUpModal(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setTopUpModal(null)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Пополнить: {topUpModal?.title}</Text>
            <TextInput
              style={styles.input}
              placeholder="Сумма"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              value={topUpStr}
              onChangeText={setTopUpStr}
            />
            <View style={styles.modalRow}>
              <Pressable style={[styles.actionBtn, { flex: 1, alignItems: 'center' }]} onPress={() => setTopUpModal(null)}>
                <Text style={styles.actionText}>Отмена</Text>
              </Pressable>
              <Pressable
                style={[styles.btn, { flex: 1, marginTop: 0 }]}
                onPress={submitTopUp}
              >
                <Text style={styles.btnText}>Зачислить</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={withdrawModal != null}
        transparent
        animationType="fade"
        onRequestClose={() => setWithdrawModal(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setWithdrawModal(null)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Вывести на брокерский: {withdrawModal?.title}</Text>
            <Text style={[styles.cardSub, { marginBottom: 4 }]}>
              Полный вывод закроет счёт. Частичный — оставит счёт открытым.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Сумма"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              value={withdrawStr}
              onChangeText={setWithdrawStr}
            />
            <View style={styles.modalRow}>
              <Pressable
                style={[styles.actionBtn, { flex: 1, alignItems: 'center' }]}
                onPress={() => setWithdrawModal(null)}
              >
                <Text style={styles.actionText}>Отмена</Text>
              </Pressable>
              <Pressable style={[styles.btn, { flex: 1, marginTop: 0 }]} onPress={submitWithdraw}>
                <Text style={styles.btnText}>Вывести</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={editModal != null} transparent animationType="fade" onRequestClose={() => setEditModal(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setEditModal(null)}>
          <Pressable style={[styles.modalCard, { maxHeight: '90%' }]} onPress={(e) => e.stopPropagation()}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.modalTitle}>Редактировать: {editModal?.title}</Text>
            <Text style={styles.label}>Название</Text>
            <TextInput
              style={styles.input}
              value={editTitle}
              onChangeText={setEditTitle}
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.label}>Цель (оставьте пустым, чтобы сбросить)</Text>
            <TextInput
              style={styles.input}
              value={editGoalStr}
              onChangeText={setEditGoalStr}
              keyboardType="decimal-pad"
              placeholderTextColor={colors.muted}
            />
            {editModal?.kind === 'piggy' && (
              <>
                <Text style={styles.label}>Автопополнение</Text>
                <View style={styles.row}>
                  <Pressable
                    style={[styles.periodBtn, !editAutoEnabled && styles.periodOn]}
                    onPress={() => setEditAutoEnabled(false)}
                  >
                    <Text style={[styles.segText, !editAutoEnabled && styles.segTextOn]}>Выкл</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.periodBtn, editAutoEnabled && styles.periodOn]}
                    onPress={() => setEditAutoEnabled(true)}
                  >
                    <Text style={[styles.segText, editAutoEnabled && styles.segTextOn]}>Вкл</Text>
                  </Pressable>
                </View>
                {editAutoEnabled && (
                  <>
                    <Text style={styles.label}>Сумма списания</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="decimal-pad"
                      value={editAutoAmount}
                      onChangeText={setEditAutoAmount}
                      placeholderTextColor={colors.muted}
                    />
                    <Text style={styles.label}>Как часто</Text>
                    <View style={styles.row}>
                      {(
                        [
                          ['weekly', 'Раз в неделю'],
                          ['monthly', 'Раз в месяц'],
                          ['twice_monthly', '2× в месяц'],
                          ['legacy_period', 'Каждые N дн.'],
                        ] as const
                      ).map(([id, label]) => (
                        <Pressable
                          key={id}
                          style={[styles.periodBtn, editAutoFrequency === id && styles.periodOn]}
                          onPress={() => setEditAutoFrequency(id)}
                        >
                          <Text style={[styles.segText, editAutoFrequency === id && styles.segTextOn]} numberOfLines={2}>
                            {label}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    {editAutoFrequency === 'weekly' && (
                      <>
                        <Text style={styles.label}>День недели</Text>
                        <View style={styles.row}>
                          {WEEKDAY_LABELS_SHORT.map((label, i) => {
                            const dow = i + 1;
                            return (
                              <Pressable
                                key={label}
                                style={[styles.periodBtn, editDayOfWeek === dow && styles.periodOn]}
                                onPress={() => setEditDayOfWeek(dow)}
                              >
                                <Text style={[styles.segText, editDayOfWeek === dow && styles.segTextOn]}>{label}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </>
                    )}
                    {editAutoFrequency === 'monthly' && (
                      <>
                        <Text style={styles.label}>Число месяца (1–28)</Text>
                        <TextInput
                          style={styles.input}
                          keyboardType="number-pad"
                          value={String(editDayOfMonth)}
                          onChangeText={(t) => {
                            const n = parseInt(t.replace(/\D/g, ''), 10);
                            if (t === '') return;
                            if (Number.isFinite(n)) setEditDayOfMonth(Math.min(28, Math.max(1, n)));
                          }}
                          placeholderTextColor={colors.muted}
                        />
                      </>
                    )}
                    {editAutoFrequency === 'twice_monthly' && (
                      <>
                        <Text style={styles.label}>Первое число (1–28)</Text>
                        <TextInput
                          style={styles.input}
                          keyboardType="number-pad"
                          value={String(editDayOfMonth)}
                          onChangeText={(t) => {
                            const n = parseInt(t.replace(/\D/g, ''), 10);
                            if (t === '') return;
                            if (Number.isFinite(n)) setEditDayOfMonth(Math.min(28, Math.max(1, n)));
                          }}
                          placeholderTextColor={colors.muted}
                        />
                        <Text style={styles.label}>Второе число (1–28)</Text>
                        <TextInput
                          style={styles.input}
                          keyboardType="number-pad"
                          value={String(editSecondDay)}
                          onChangeText={(t) => {
                            const n = parseInt(t.replace(/\D/g, ''), 10);
                            if (t === '') return;
                            if (Number.isFinite(n)) setEditSecondDay(Math.min(28, Math.max(1, n)));
                          }}
                          placeholderTextColor={colors.muted}
                        />
                      </>
                    )}
                    {editAutoFrequency === 'legacy_period' && (
                      <>
                        <Text style={styles.label}>Интервал</Text>
                        <View style={styles.row}>
                          {([1, 7, 30] as const).map((d) => (
                            <Pressable
                              key={d}
                              style={[styles.periodBtn, editLegacyPeriod === d && styles.periodOn]}
                              onPress={() => setEditLegacyPeriod(d)}
                            >
                              <Text style={[styles.segText, editLegacyPeriod === d && styles.segTextOn]}>
                                {d === 1 ? '1 день' : d === 7 ? '7 дней' : '30 дней'}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </>
                    )}
                  </>
                )}
              </>
            )}
            <View style={styles.modalRow}>
              <Pressable style={[styles.actionBtn, { flex: 1, alignItems: 'center' }]} onPress={() => setEditModal(null)}>
                <Text style={styles.actionText}>Отмена</Text>
              </Pressable>
              <Pressable style={[styles.btn, { flex: 1, marginTop: 0 }]} onPress={submitEdit}>
                <Text style={styles.btnText}>Сохранить</Text>
              </Pressable>
            </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={historyFor != null} transparent animationType="fade" onRequestClose={() => setHistoryFor(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setHistoryFor(null)}>
          <Pressable style={[styles.modalCard, { maxHeight: '85%' }]} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>История: {historyFor?.title}</Text>
            <ScrollView style={{ marginTop: 8 }} keyboardShouldPersistTaps="handled">
              {historyEntries.length === 0 ? (
                <Text style={styles.empty}>Пока нет записей (новые операции появятся здесь).</Text>
              ) : (
                historyEntries.map((row) => (
                  <View key={row.id} style={styles.histRow}>
                    <Text style={styles.histKind}>{savingsLedgerKindLabel(row.kind)}</Text>
                    <Text style={styles.histMeta}>
                      {formatMoney(row.amount, row.currency)}
                      {row.balanceAfter != null ? ` · остаток ${formatMoney(row.balanceAfter, row.currency)}` : ''}
                    </Text>
                    <Text style={styles.histMeta}>{new Date(row.at).toLocaleString('ru-RU')}</Text>
                  </View>
                ))
              )}
            </ScrollView>
            <Pressable style={[styles.btn, { marginTop: 12 }]} onPress={() => setHistoryFor(null)}>
              <Text style={styles.btnText}>Закрыть</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={programPreview != null} transparent animationType="fade" onRequestClose={() => setProgramPreview(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setProgramPreview(null)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>{programPreview?.name}</Text>
            <Text style={styles.cardSub}>{programPreview?.description}</Text>
            {programPreview ? (
              <>
                <Text style={[styles.programMeta, { marginTop: 10 }]}>
                  Минимум для открытия:{' '}
                  {programPreview.currency === 'RUB'
                    ? `${programPreview.minBalance.toLocaleString('ru-RU')} ₽`
                    : `$${programPreview.minBalance.toLocaleString('en-US')}`}
                </Text>
                <Text style={[styles.programMeta, { marginTop: 10, color: colors.text }]}>Ступени ставки:</Text>
                {programPreview.tiers.map((t, i) => (
                  <Text key={`${programPreview.id}-${i}`} style={styles.programMeta}>
                    {programPreview.currency === 'RUB'
                      ? `${t.min.toLocaleString('ru-RU')} ₽`
                      : `$${t.min.toLocaleString('en-US')}`}{' '}
                    —{' '}
                    {t.max == null
                      ? 'без верхнего лимита'
                      : programPreview.currency === 'RUB'
                        ? `${t.max.toLocaleString('ru-RU')} ₽`
                        : `$${t.max.toLocaleString('en-US')}`}{' '}
                    · {t.ratePercent}% годовых
                  </Text>
                ))}
                {programPreviewScenarios ? (
                  <>
                    <Text style={[styles.programMeta, { marginTop: 12, color: colors.text }]}>
                      Сценарный расчёт (ежедневная капитализация):
                    </Text>
                    <Text style={styles.programMeta}>
                      Сумма для расчёта:{' '}
                      {formatMoney(programPreviewScenarios.principal, programPreview.currency)}
                      {programPreviewScenarios.rate > 0 ? ` · ставка сейчас ~${programPreviewScenarios.rate}%` : ''}
                    </Text>
                    <Text style={styles.programMeta}>
                      Через 3 мес.: {formatMoney(programPreviewScenarios.values[0], programPreview.currency)}
                    </Text>
                    <Text style={styles.programMeta}>
                      Через 6 мес.: {formatMoney(programPreviewScenarios.values[1], programPreview.currency)}
                    </Text>
                    <Text style={styles.programMeta}>
                      Через 12 мес.: {formatMoney(programPreviewScenarios.values[2], programPreview.currency)}
                    </Text>
                    <Text style={[styles.programMeta, { marginTop: 6 }]}>
                      Это ориентир: в реальности сумма может отличаться при пополнениях/выводах и смене ступени ставки.
                    </Text>
                  </>
                ) : null}
              </>
            ) : null}
            <Pressable style={[styles.btn, { marginTop: 14 }]} onPress={() => setProgramPreview(null)}>
              <Text style={styles.btnText}>Понятно</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
