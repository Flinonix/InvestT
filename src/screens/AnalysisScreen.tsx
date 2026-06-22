import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CompositeNavigationProp } from '@react-navigation/native';
import { useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { FilterChip } from '../components/FilterChip';
import { InstrumentTapSurface } from '../components/InstrumentTapSurface';
import { usePortfolio } from '../context/PortfolioContext';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { chartAxisColor, chartGridStroke, chartSeriesColors } from '../theme/chartTheme';
import { softElevation } from '../theme/elevation';
import { cardBase } from '../theme/viewStyles';
import type { Market, Transaction } from '../types';
import { isCashTransaction, isDividendTransaction, isFxConversionTransaction } from '../types';
import { useInstrumentActionSheet } from '../hooks/useInstrumentActionSheet';
import { useJournalTextActionSheet } from '../hooks/useJournalTextActionSheet';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';
import { useStressWalletPersistence } from '../hooks/useStressWalletPersistence';
import {
  ANALYSIS_MARKETS,
  ANALYSIS_TARGETS_STORAGE_KEY,
  BALANCED_PRESET,
  type PersistedAnalysisTargets,
  type TargetPresetId,
  type TargetWeights,
  getTargetWeights,
  normalizeWeights,
  presetWeights,
} from '../utils/analysisTargets';
import {
  ASSET_STRUCTURE_COLOR,
  ASSET_STRUCTURE_LABEL_RU,
  ASSET_STRUCTURE_ORDER,
  computeByAssetStructure,
  type AssetStructureBucket,
} from '../utils/assetStructureAllocation';
import { formatMoney, roundMoney } from '../utils/format';
import { STRESS_SCENARIOS, computeByMarketMtm, computeStressWallet } from '../utils/stressWallet';

function mtmToDisplay(
  rubPart: number,
  usdPart: number,
  display: 'RUB' | 'USD',
  usdRub: number
): number {
  if (display === 'RUB') {
    return roundMoney(rubPart + usdPart * usdRub, 2);
  }
  if (usdRub <= 0) return roundMoney(usdPart, 2);
  return roundMoney(usdPart + rubPart / usdRub, 2);
}

function isStockTransaction(t: Transaction): boolean {
  return (
    !isCashTransaction(t) &&
    !isFxConversionTransaction(t) &&
    !isDividendTransaction(t) &&
    'side' in t &&
    'executedPrice' in t
  );
}

type AnalysisScreenProps = { embedded?: boolean };

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

export function AnalysisScreen({ embedded = false }: AnalysisScreenProps) {
  const nav = useNavigation<Nav>();
  const { holdings, lastPrices, usdRub, portfolioInDisplay, transactions } = usePortfolio();
  const { open: openInstrumentMenu, sheet: instrumentSheet } = useInstrumentActionSheet();
  const { open: openJournalTextMenu, sheet: journalTextSheet } = useJournalTextActionSheet();
  const { portfolioDisplayCurrency } = usePrefs();
  const { colors, isDark, tokens, softUi } = useTheme();
  const rowRipple = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.07)';
  const insets = useSafeAreaInsets();
  const rate = usdRub ?? 90;
  const ccy = portfolioDisplayCurrency === 'USD' ? '$' : '₽';
  const chartPalette = useMemo(() => chartSeriesColors(colors), [colors]);
  const gridStroke = useMemo(() => chartGridStroke(colors), [colors]);
  const [horizon, setHorizon] = useState<1 | 3 | 6 | 12>(6);
  const [scenario, setScenario] = useState<'base' | 'bull' | 'bear'>('base');
  const [marketView, setMarketView] = useState<'list' | 'ring'>('list');
  /** Доли: по биржевым сегментам (рынки) или по типу актива (акции, фонды, металлы…) */
  const [allocView, setAllocView] = useState<'market' | 'structure'>('market');
  const [selectedAllocKey, setSelectedAllocKey] = useState<string | null>(null);
  const [futurePayoutsOpen, setFuturePayoutsOpen] = useState(true);
  const [targetPreset, setTargetPreset] = useState<TargetPresetId>('balanced');
  const [customWeights, setCustomWeights] = useState<TargetWeights>(() => ({ ...BALANCED_PRESET }));
  const [targetsHydrated, setTargetsHydrated] = useState(false);
  const { stressId, setStressId, intensity, setIntensity } = useStressWalletPersistence();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(ANALYSIS_TARGETS_STORAGE_KEY);
        if (!raw || cancelled) {
          setTargetsHydrated(true);
          return;
        }
        const p = JSON.parse(raw) as PersistedAnalysisTargets;
        if (
          p.preset === 'balanced' ||
          p.preset === 'conservative' ||
          p.preset === 'growth' ||
          p.preset === 'custom'
        ) {
          setTargetPreset(p.preset);
        }
        if (p.custom && typeof p.custom === 'object') {
          setCustomWeights(normalizeWeights(p.custom));
        }
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setTargetsHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!targetsHydrated) return;
    const payload: PersistedAnalysisTargets = { preset: targetPreset, custom: customWeights };
    void AsyncStorage.setItem(ANALYSIS_TARGETS_STORAGE_KEY, JSON.stringify(payload));
  }, [targetsHydrated, targetPreset, customWeights]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: tokens.space.md, paddingTop: tokens.space.md },
        embeddedRoot: { paddingTop: 0 },
        title: { color: colors.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.3 },
        subtitle: {
          color: colors.muted,
          fontSize: 14,
          marginTop: tokens.space.sm,
          marginBottom: tokens.space.lg,
          lineHeight: 20,
        },
        insight: {
          padding: tokens.space.lg,
          marginBottom: tokens.space.lg,
          flexDirection: 'row',
          gap: tokens.space.sm,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        insightText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
        hintDetail: { color: colors.muted, fontSize: 12, lineHeight: 17, fontWeight: '500', marginTop: tokens.space.xs },
        sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: tokens.space.sm },
        /** Сегменты как в «Финансах»: дорожка + выбранная плашка */
        allocSegRow: { marginBottom: tokens.space.sm, alignSelf: 'stretch' },
        allocSegWrap: {
          flexDirection: 'row',
          alignSelf: 'stretch',
          gap: tokens.space.xs / 2,
          padding: tokens.space.xs / 2,
          borderRadius: tokens.radii.md,
          backgroundColor: colors.surfaceMuted,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        allocSegBtn: {
          flex: 1,
          minWidth: 0,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.sm,
          borderRadius: tokens.radii.sm,
          alignItems: 'center',
          justifyContent: 'center',
        },
        allocSegBtnOn: {
          backgroundColor: colors.card,
          ...softElevation(isDark),
        },
        allocSegText: { color: colors.muted, fontWeight: '800', fontSize: 13, textAlign: 'center' },
        allocSegTextOn: { color: colors.text },
        chipsRow: { flexDirection: 'row', gap: tokens.space.sm, marginBottom: tokens.space.md, flexWrap: 'wrap' },
        metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm, marginBottom: tokens.space.lg },
        metricCard: {
          width: '48%',
          padding: tokens.space.md,
          gap: tokens.space.xs,
          borderRadius: tokens.radii.lg,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        metricLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
        metricValue: { color: colors.text, fontSize: 19, fontWeight: '800' },
        chartWrap: {
          padding: tokens.space.md,
          marginBottom: tokens.space.lg,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        chartLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.md, marginTop: tokens.space.sm },
        legendItem: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
        legendDot: { width: tokens.space.sm, height: tokens.space.sm, borderRadius: 99 },
        legendTxt: { color: chartAxisColor(colors), fontSize: 12, fontWeight: '600' },
        barRow: { marginBottom: tokens.space.sm },
        barLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', marginBottom: tokens.space.xs },
        barTrack: {
          height: tokens.space.sm,
          borderRadius: tokens.space.sm,
          backgroundColor: colors.surfaceMuted,
          overflow: 'hidden',
        },
        barFill: { height: '100%', borderRadius: tokens.space.sm },
        barHint: { color: colors.muted, fontSize: 12, marginTop: tokens.space.xs },
        donutCard: {
          padding: tokens.space.md,
          marginBottom: tokens.space.sm,
          position: 'relative',
          overflow: 'visible',
          ...cardBase(colors, isDark, tokens, softUi),
        },
        donutWrap: { alignItems: 'center', justifyContent: 'center', marginBottom: tokens.space.md },
        donutCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
        donutCenterValue: { color: colors.text, fontSize: 33, fontWeight: '900' },
        donutCenterSub: {
          color: colors.muted,
          fontSize: 12,
          fontWeight: '700',
          marginTop: tokens.space.xs / 2,
        },
        donutPopup: {
          position: 'absolute',
          left: -tokens.space.sm,
          top: tokens.space.lg,
          maxWidth: tokens.space.xxxl * 5 + tokens.space.xl,
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          paddingHorizontal: tokens.space.sm,
          paddingVertical: tokens.space.sm,
          zIndex: 3,
          shadowColor: '#000',
          shadowOpacity: 0.12,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        },
        donutPopupTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
        donutPopupSub: {
          color: colors.muted,
          fontSize: 11,
          fontWeight: '700',
          marginTop: tokens.space.xs / 2,
        },
        posRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingVertical: tokens.space.sm,
          borderBottomWidth: 1,
          borderBottomColor: colors.divider,
        },
        payoutCard: {
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          marginTop: tokens.space.xs,
          marginBottom: tokens.space.sm,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        payoutRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: tokens.space.sm,
          paddingVertical: tokens.space.sm,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        payoutDate: { color: colors.muted, fontSize: 12, fontWeight: '700' },
        payoutTitle: {
          color: colors.text,
          fontSize: 13,
          fontWeight: '800',
          marginTop: tokens.space.xs / 2,
        },
        payoutMeta: {
          color: colors.muted,
          fontSize: 12,
          marginTop: tokens.space.xs / 2,
          fontWeight: '600',
        },
        payoutAmount: { color: colors.green, fontSize: 13, fontWeight: '900' },
        collapseHeader: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingVertical: tokens.space.xs + tokens.space.xs / 2,
        },
        collapseChevron: { color: colors.muted, fontSize: 18, fontWeight: '800' },
        posSym: { color: colors.text, fontWeight: '800', fontSize: 14 },
        posMeta: { color: colors.muted, fontSize: 12, marginTop: tokens.space.xs / 2 },
        posVal: { color: colors.text, fontWeight: '700' },
        exportBtn: {
          alignSelf: 'flex-start',
          marginBottom: tokens.space.lg,
          paddingVertical: tokens.space.md,
          paddingHorizontal: tokens.space.lg,
          borderRadius: tokens.radii.lg,
          borderWidth: 1,
          borderColor: colors.blue,
          backgroundColor: `${colors.blue}18`,
        },
        exportText: { color: colors.blue, fontWeight: '800', fontSize: 14 },
        driftCard: {
          padding: tokens.space.md,
          marginBottom: tokens.space.lg,
          gap: tokens.space.sm,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        driftRow: { gap: tokens.space.sm },
        driftTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
        driftBars: { flexDirection: 'row', gap: tokens.space.sm, alignItems: 'center' },
        miniTrack: {
          flex: 1,
          height: tokens.space.sm,
          borderRadius: tokens.space.xs,
          backgroundColor: colors.surfaceMuted,
          overflow: 'hidden',
        },
        miniFill: { height: '100%', borderRadius: tokens.space.xs },
        customRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingVertical: tokens.space.sm,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        customLabel: { color: colors.text, fontSize: 13, fontWeight: '700', flex: 1 },
        stepBtn: {
          width: tokens.space.xxl + tokens.space.sm,
          height: tokens.space.xxxl,
          borderRadius: tokens.radii.sm,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.bg,
        },
        stepBtnText: { color: colors.blue, fontWeight: '900', fontSize: 16 },
        customPct: {
          width: tokens.space.xxxxl + tokens.space.xs,
          textAlign: 'center',
          color: colors.text,
          fontWeight: '800',
          fontSize: 13,
        },
        driftLabelCol: { width: tokens.space.xxxl + tokens.space.md },
        driftPctText: { color: colors.muted, fontSize: 11, width: tokens.space.xxl + tokens.space.sm, textAlign: 'right' },
        subtitleTight: {
          marginBottom: tokens.space.sm + tokens.space.xs,
          marginTop: -tokens.space.xs,
        },
        subtitleTightMd: {
          marginBottom: tokens.space.md,
          marginTop: -tokens.space.xs,
        },
        insightColGap: { flex: 1, gap: tokens.space.xs },
        insightHintsGap: { flex: 1, gap: tokens.space.sm + tokens.space.xs },
        stressBox: {
          marginTop: tokens.space.sm,
          padding: tokens.space.md,
          borderRadius: tokens.radii.lg,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        stressTitle: { color: colors.text, fontWeight: '800', fontSize: 14 },
        stressMuted12: { color: colors.muted, fontSize: 12, marginTop: tokens.space.xs },
        stressMuted13: {
          color: colors.muted,
          fontSize: 13,
          marginTop: tokens.space.xs + tokens.space.xs / 2,
        },
        stressMuted13Tight: {
          color: colors.muted,
          fontSize: 13,
          marginTop: tokens.space.xs,
        },
        stressDelta: {
          color: colors.red,
          fontWeight: '700',
          fontSize: 13,
          marginTop: tokens.space.xs + tokens.space.xs / 2,
        },
        forecastCaption: {
          color: colors.muted,
          fontSize: 12,
          fontWeight: '600',
          marginTop: tokens.space.sm,
          lineHeight: 17,
        },
        intensityLabel: { color: colors.muted, fontWeight: '700', fontSize: 12 },
        intensityValue: {
          color: colors.text,
          fontWeight: '900',
          minWidth: tokens.space.xxxxl + tokens.space.xs,
          textAlign: 'center' as const,
        },
        driftRowTitle: { color: colors.text, fontWeight: '800', fontSize: 13 },
        driftCaption: { color: colors.muted, fontSize: 10, fontWeight: '700' },
        chipsRowStress: { marginTop: tokens.space.sm },
        sectionTitleGapXs: { marginTop: tokens.space.xs },
        sectionTitleGapSm: { marginTop: tokens.space.sm },
        sectionTitleGapLg: { marginTop: tokens.space.lg },
        collapseHeaderSpaced: { marginTop: tokens.space.sm + tokens.space.xs },
        insightFootnote: { marginTop: tokens.space.lg },
        activityLine: { color: colors.text, fontSize: 14, fontWeight: '600', marginBottom: tokens.space.xs },
      }),
    [colors, isDark, tokens, softUi]
  );

  const { byMarket, totalMtm, topPositions, hhi } = useMemo(() => {
    let rub = 0;
    let usd = 0;
    const byM: Record<Market, { rub: number; usd: number }> = {
      moex: { rub: 0, usd: 0 },
      crypto: { rub: 0, usd: 0 },
      global: { rub: 0, usd: 0 },
      bonds: { rub: 0, usd: 0 },
      futures: { rub: 0, usd: 0 },
      funds: { rub: 0, usd: 0 },
      metals: { rub: 0, usd: 0 },
    };
    const posList: { key: string; sym: string; market: Market; val: number; rub: number; usd: number }[] = [];

    for (const h of holdings) {
      const px = lastPrices[h.key] ?? h.avgCost;
      const gross = h.quantity * px;
      if (h.settlement === 'RUB') {
        rub += gross;
        byM[h.market].rub += gross;
      } else {
        usd += gross;
        byM[h.market].usd += gross;
      }
      posList.push({
        key: h.key,
        sym: h.displaySymbol,
        market: h.market,
        rub: h.settlement === 'RUB' ? gross : 0,
        usd: h.settlement === 'USD' ? gross : 0,
        val: 0,
      });
    }

    const total = mtmToDisplay(rub, usd, portfolioDisplayCurrency, rate);
    const byMarketVal: Record<Market, number> = {
      moex: mtmToDisplay(byM.moex.rub, byM.moex.usd, portfolioDisplayCurrency, rate),
      crypto: mtmToDisplay(byM.crypto.rub, byM.crypto.usd, portfolioDisplayCurrency, rate),
      global: mtmToDisplay(byM.global.rub, byM.global.usd, portfolioDisplayCurrency, rate),
      bonds: mtmToDisplay(byM.bonds.rub, byM.bonds.usd, portfolioDisplayCurrency, rate),
      futures: mtmToDisplay(byM.futures.rub, byM.futures.usd, portfolioDisplayCurrency, rate),
      funds: mtmToDisplay(byM.funds.rub, byM.funds.usd, portfolioDisplayCurrency, rate),
      metals: mtmToDisplay(byM.metals.rub, byM.metals.usd, portfolioDisplayCurrency, rate),
    };

    for (const p of posList) {
      p.val = mtmToDisplay(p.rub, p.usd, portfolioDisplayCurrency, rate);
    }
    posList.sort((a, b) => b.val - a.val);
    const top = posList.slice(0, 5);

    let h = 0;
    if (total > 0) {
      for (const p of posList) {
        const w = p.val / total;
        h += w * w;
      }
    }

    return {
      byMarket: byMarketVal,
      totalMtm: total,
      topPositions: top,
      hhi: h,
    };
  }, [holdings, lastPrices, portfolioDisplayCurrency, rate]);

  const byStructure = useMemo(
    () => computeByAssetStructure(holdings, lastPrices, portfolioDisplayCurrency, rate),
    [holdings, lastPrices, portfolioDisplayCurrency, rate]
  );

  const targetWeights = useMemo(
    () => getTargetWeights(targetPreset, customWeights),
    [targetPreset, customWeights]
  );

  const activity30d = useMemo(() => {
    const ms30 = 30 * 24 * 60 * 60 * 1000;
    const cutoff = Date.now() - ms30;
    let trades = 0;
    let divRub = 0;
    let divUsd = 0;
    for (const t of transactions) {
      const at = new Date(t.at).getTime();
      if (Number.isNaN(at) || at < cutoff) continue;
      if (isDividendTransaction(t)) {
        if (t.settlement === 'RUB') divRub += t.amount;
        else divUsd += t.amount;
      } else if (isStockTransaction(t)) {
        trades += 1;
      }
    }
    const divDisplay = mtmToDisplay(divRub, divUsd, portfolioDisplayCurrency, rate);
    return { trades, divDisplay };
  }, [transactions, portfolioDisplayCurrency, rate]);

  const marketColor: Record<Market, string> = {
    moex: '#3b82f6',
    crypto: '#f7931a',
    global: '#a855f7',
    bonds: '#0d9488',
    futures: '#ea580c',
    funds: '#6366f1',
    metals: '#f59e0b',
  };
  const marketLabel: Record<Market, string> = {
    moex: 'Акции РФ',
    crypto: 'Криптовалюта',
    global: 'Мир (акции)',
    bonds: 'Облигации РФ',
    futures: 'Фьючерсы',
    funds: 'ETF / фонды РФ',
    metals: 'Драгметаллы',
  };

  const futurePayouts = useMemo(() => {
    const payouts: {
      id: string;
      atMs: number;
      title: string;
      type: 'Дивиденд' | 'Купон';
      amountDisplay: number;
    }[] = [];
    const now = new Date();
    const baseTs = now.getTime();

    const annualYieldByMarket: Partial<Record<Market, number>> = {
      moex: 0.08,
      bonds: 0.12,
      funds: 0.06,
      global: 0.02,
    };

    function symbolSeed(s: string): number {
      let h = 0;
      for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0;
      return h;
    }

    for (const h of holdings) {
      const y = annualYieldByMarket[h.market];
      if (!y || h.quantity <= 0) continue;
      const px = lastPrices[h.key] ?? h.avgCost;
      if (!Number.isFinite(px) || px <= 0) continue;
      const posVal = h.quantity * px;
      if (posVal <= 0) continue;

      const seed = symbolSeed(h.symbol);
      const daysAhead = 7 + (seed % 85);
      const atMs = baseTs + daysAhead * 24 * 60 * 60 * 1000;
      const perPayout =
        h.market === 'bonds'
          ? posVal * (y / 4)
          : h.market === 'funds'
            ? posVal * (y / 4)
            : posVal * (y / 2);
      const amountDisplay =
        h.settlement === 'RUB'
          ? mtmToDisplay(perPayout, 0, portfolioDisplayCurrency, rate)
          : mtmToDisplay(0, perPayout, portfolioDisplayCurrency, rate);
      payouts.push({
        id: `${h.key}:${daysAhead}`,
        atMs,
        title: h.displaySymbol,
        type: h.market === 'bonds' ? 'Купон' : 'Дивиденд',
        amountDisplay: Math.max(0, amountDisplay),
      });
    }

    payouts.sort((a, b) => a.atMs - b.atMs);
    return payouts.slice(0, 8);
  }, [holdings, lastPrices, portfolioDisplayCurrency, rate]);

  const activeShares = useMemo(() => {
    if (allocView === 'market') {
      return (['moex', 'bonds', 'futures', 'funds', 'crypto', 'global', 'metals'] as Market[]).map((m) => {
        const segVal = byMarket[m];
        const pct = totalMtm > 0 ? (segVal / totalMtm) * 100 : 0;
        return {
          id: m,
          label: marketLabel[m],
          value: segVal,
          pct,
          color: marketColor[m],
        };
      });
    }
    return ASSET_STRUCTURE_ORDER.map((b: AssetStructureBucket) => ({
      id: b,
      label: ASSET_STRUCTURE_LABEL_RU[b],
      value: byStructure[b],
      pct: totalMtm > 0 ? (byStructure[b] / totalMtm) * 100 : 0,
      color: ASSET_STRUCTURE_COLOR[b],
    }));
  }, [allocView, byMarket, byStructure, totalMtm, marketLabel, marketColor]);

  const donut = useMemo(() => {
    const t = tokens.space;
    const size = t.xxxxxl * 4 + t.xxxl + t.xs + t.xs / 2;
    const stroke = t.xl + t.sm;
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    let consumed = 0;
    const segs = activeShares
      .filter((x) => x.pct > 0.0001)
      .map((x) => {
        const dash = (x.pct / 100) * c;
        const out = { ...x, dash, offset: -consumed };
        consumed += dash;
        return out;
      });
    return { size, stroke, r, c, segs };
  }, [activeShares, tokens.space]);

  const selectedAllocInfo = useMemo(() => {
    if (!selectedAllocKey) return null;
    const row = activeShares.find((x) => x.id === selectedAllocKey);
    if (!row) return null;
    return {
      label: row.label,
      pct: Math.round(row.pct),
      value: row.value,
    };
  }, [selectedAllocKey, activeShares]);

  useEffect(() => {
    setSelectedAllocKey(null);
  }, [allocView]);

  useEffect(() => {
    if (!selectedAllocKey) return;
    const exists = donut.segs.some((x) => x.id === selectedAllocKey);
    if (!exists) setSelectedAllocKey(null);
  }, [donut.segs, selectedAllocKey]);

  const diversification =
    holdings.length <= 1
      ? 'низкая: мало инструментов'
      : hhi > 0.35
        ? 'умеренная: есть крупные позиции'
        : hhi > 0.2
          ? 'хорошая'
          : 'высокая: позиции распределены';

  const analytics = useMemo(() => {
    const total = Math.max(totalMtm, 0);
    const weights = topPositions.map((p) => (total > 0 ? p.val / total : 0));
    const concentration = weights.length > 0 ? Math.min(1, weights[0] + (weights[1] ?? 0)) : 0;
    const moexShare = total > 0 ? byMarket.moex / total : 0;
    const cryptoShare = total > 0 ? byMarket.crypto / total : 0;
    const globalShare = total > 0 ? byMarket.global / total : 0;
    const bondsShare = total > 0 ? byMarket.bonds / total : 0;
    const futuresShare = total > 0 ? byMarket.futures / total : 0;
    const fundsShare = total > 0 ? byMarket.funds / total : 0;
    const metalsShare = total > 0 ? byMarket.metals / total : 0;

    const expectedAnnual =
      moexShare * 0.13 +
      bondsShare * 0.07 +
      futuresShare * 0.09 +
      fundsShare * 0.11 +
      globalShare * 0.1 +
      metalsShare * 0.08 +
      cryptoShare * 0.19 +
      Math.max(
        0,
        (1 - moexShare - bondsShare - futuresShare - fundsShare - globalShare - metalsShare - cryptoShare) * 0.06
      );
    const annualVol = 0.11 + cryptoShare * 0.35 + futuresShare * 0.22 + concentration * 0.16;
    const sharpe = annualVol > 0 ? (expectedAnnual - 0.06) / annualVol : 0;
    const var95Month = total * (annualVol / Math.sqrt(12)) * 1.65;

    return {
      expectedAnnual,
      annualVol,
      sharpe,
      var95Month,
      concentration,
    };
  }, [topPositions, totalMtm, byMarket]);

  /** Коэффициенты согласованы с множителем в прогнозе (bull 1.35 / bear 0.5). */
  const scenarioAdjusted = useMemo(() => {
    const k = scenario === 'bull' ? 1.35 : scenario === 'bear' ? 0.5 : 1;
    const exp = analytics.expectedAnnual * k;
    const vol =
      scenario === 'bull'
        ? analytics.annualVol * 0.9
        : scenario === 'bear'
          ? analytics.annualVol * 1.2
          : analytics.annualVol;
    const rf = 0.06;
    const sharpe = vol > 0 ? (exp - rf) / vol : 0;
    const teq = Math.max(totalMtm, 0);
    const var95Month = teq * (vol / Math.sqrt(12)) * 1.65;
    return { expectedAnnual: exp, annualVol: vol, sharpe, var95Month };
  }, [analytics.expectedAnnual, analytics.annualVol, scenario, totalMtm]);

  const forecast = useMemo(() => {
    const months = horizon;
    const points = months + 1;
    const baseTotal = Math.max(totalMtm, 0);
    const ann = analytics.expectedAnnual;
    const drift = ann / 12;
    const scenarioBias = scenario === 'bull' ? 1.35 : scenario === 'bear' ? 0.5 : 1;
    const base: number[] = [];
    for (let i = 0; i < points; i++) {
      const t = i;
      const b = baseTotal * Math.pow(1 + drift * scenarioBias, t);
      base.push(roundMoney(b, 2));
    }
    return { base, months };
  }, [horizon, scenario, totalMtm, analytics.expectedAnnual]);

  /** Шкала по базовой траектории + узкий коридор ±5%, чтобы смена сценария была видна на графике. */
  const chart = useMemo(() => {
    const t = tokens.space;
    const PAD = t.sm + t.xs;
    const W = t.xxxxxl * 6 + t.xxxl;
    const H = t.xxxxl * 4;
    const envPct = 0.05;
    const upper = forecast.base.map((v) => v * (1 + envPct));
    const lower = forecast.base.map((v) => v * (1 - envPct));
    const allVals = [...forecast.base, ...upper, ...lower];
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    const spanRaw = maxV - minV;
    const pad = Math.max(spanRaw * 0.1, Math.max(totalMtm, 1) * 0.004);
    const min = minV - pad;
    const max = maxV + pad;
    const span = max - min || 1;
    const toPoint = (series: number[]) =>
      series
        .map((v, i) => {
          const x = PAD + ((W - PAD * 2) * i) / Math.max(series.length - 1, 1);
          const y = PAD + (H - PAD * 2) * (1 - (v - min) / span);
          return `${x.toFixed(2)},${y.toFixed(2)}`;
        })
        .join(' ');
    const yForValue = (v: number) => PAD + (H - PAD * 2) * (1 - (v - min) / span);
    return {
      W,
      H,
      pad: PAD,
      base: toPoint(forecast.base),
      upper: toPoint(upper),
      lower: toPoint(lower),
      yQ: yForValue(min + span * 0.25),
      yMid: yForValue(min + span * 0.5),
      y3Q: yForValue(min + span * 0.75),
    };
  }, [forecast, totalMtm, tokens.space]);

  const forecastSummary = useMemo(() => {
    const b = forecast.base;
    if (b.length === 0) return null;
    const start = b[0] ?? 0;
    const end = b[b.length - 1] ?? 0;
    const pct = start > 0 ? ((end - start) / start) * 100 : 0;
    return { start, end, pct, months: forecast.months };
  }, [forecast]);

  const rebalanceHintsDetailed = useMemo(() => {
    const hints: { title: string; detail: string }[] = [];
    const total = Math.max(totalMtm, 0);
    const cryptoPct = total > 0 ? Math.round((byMarket.crypto / total) * 100) : 0;
    const rfPct =
      total > 0
        ? Math.round(
            ((byMarket.moex + byMarket.bonds + byMarket.futures + byMarket.funds) / total) * 100
          )
        : 0;
    const topTwoShare =
      total > 0 && topPositions.length >= 1
        ? topPositions[0].val / total + (topPositions[1]?.val ?? 0) / total
        : 0;
    if (cryptoPct > 35) {
      hints.push({
        title: 'Снизить долю криптовалюты',
        detail: `Сейчас ${cryptoPct}% портфеля при ориентире 20–30%. Порог срабатывания: >35%.`,
      });
    }
    if (rfPct > 72) {
      hints.push({
        title: 'Снизить концентрацию в РФ',
        detail: `Совокупно акции/облигации/фьючерсы/ETF РФ — ${rfPct}% (>72%). Рассмотрите бумаги «Мир» или облигации.`,
      });
    }
    if (analytics.concentration > 0.48) {
      hints.push({
        title: 'Уменьшить вес топ-позиций',
        detail: `Доля двух крупнейших позиций ~${(analytics.concentration * 100).toFixed(0)}% (порог >48% по сумме двух лидеров).`,
      });
    }
    if (hints.length === 0) {
      hints.push({
        title: 'Критичных перекосов не найдено',
        detail:
          topPositions.length === 0
            ? 'Нет открытых позиций — добавьте инструменты, чтобы видеть рекомендации.'
            : `Крипто ${cryptoPct}% (≤35%), РФ-кластер ${rfPct}% (≤72%), топ-2 ~${(topTwoShare * 100).toFixed(0)}% (≤48%).`,
      });
    }
    return hints.slice(0, 4);
  }, [analytics.concentration, byMarket, totalMtm, topPositions]);

  const stressResult = useMemo(
    () =>
      computeStressWallet(
        stressId,
        intensity,
        byMarket,
        portfolioInDisplay.totalEquity,
        portfolioInDisplay.positionsValue
      ),
    [stressId, intensity, byMarket, portfolioInDisplay.totalEquity, portfolioInDisplay.positionsValue]
  );

  const adjustCustom = useCallback((m: Market, delta: number) => {
    setTargetPreset('custom');
    setCustomWeights((prev) =>
      normalizeWeights({ ...prev, [m]: Math.max(0, (prev[m] ?? 0) + delta) })
    );
  }, []);

  const selectPreset = useCallback(
    (id: TargetPresetId) => {
      if (id === 'custom') {
        setCustomWeights(getTargetWeights(targetPreset, customWeights));
      } else {
        setCustomWeights(presetWeights(id));
      }
      setTargetPreset(id);
    },
    [targetPreset, customWeights]
  );

  const exportSummary = useCallback(async () => {
    const lines: string[] = [
      'Сводка анализа портфеля',
      `Дата: ${new Date().toLocaleString('ru-RU')}`,
      `Валюта отображения: ${portfolioDisplayCurrency}`,
      '',
      `Стоимость позиций (MTM): ${formatMoney(totalMtm, portfolioDisplayCurrency)} ${ccy}`,
      `Капитал (всего): ${formatMoney(portfolioInDisplay.totalEquity, portfolioDisplayCurrency)} ${ccy}`,
      '',
      'Доли рынков (%):',
    ];
    for (const m of ANALYSIS_MARKETS) {
      const pct = totalMtm > 0 ? Math.round((byMarket[m] / totalMtm) * 100) : 0;
      lines.push(`  ${marketLabel[m]}: ${pct}%`);
    }
    const scenLabel =
      scenario === 'bull' ? 'Оптимистичный' : scenario === 'bear' ? 'Стресс' : 'База';
    lines.push(
      '',
      `Сценарий прогноза: ${scenLabel}`,
      `Ожид. доходность/год (оценка): ${(scenarioAdjusted.expectedAnnual * 100).toFixed(1)}%`,
      `Волатильность/год (оценка): ${(scenarioAdjusted.annualVol * 100).toFixed(1)}%`,
      `Sharpe (упрощ.): ${scenarioAdjusted.sharpe.toFixed(2)}`,
      '',
      `За 30 дней: сделок ${activity30d.trades}, дивиденды (экв.): ${formatMoney(activity30d.divDisplay, portfolioDisplayCurrency)} ${ccy}`,
      '',
      'Не является инвестиционной рекомендацией.'
    );
    try {
      await Share.share({ message: lines.join('\n'), title: 'analysis-summary.txt' });
    } catch (e) {
      Alert.alert('Экспорт', e instanceof Error ? e.message : 'Ошибка');
    }
  }, [
    portfolioDisplayCurrency,
    totalMtm,
    ccy,
    portfolioInDisplay.totalEquity,
    byMarket,
    scenarioAdjusted.expectedAnnual,
    scenarioAdjusted.annualVol,
    scenarioAdjusted.sharpe,
    scenario,
    activity30d,
  ]);

  const goTopPositionInstrument = useCallback(
    (posKey: string) => {
      const h = holdings.find((x) => x.key === posKey);
      if (!h) return;
      nav.navigate('Instrument', {
        market: h.market,
        symbol: h.symbol,
        displaySymbol: h.displaySymbol,
        description: `Позиция в портфеле: ${h.name}`,
      });
    },
    [holdings, nav]
  );

  const openTopPositionMenu = useCallback(
    (posKey: string) => {
      const h = holdings.find((x) => x.key === posKey);
      if (!h) return;
      const px = lastPrices[h.key];
      const cost = h.quantity * h.avgCost;
      const val = px != null ? h.quantity * px : null;
      const pnl = val != null ? val - cost : null;
      const pct = cost > 0 && pnl != null ? (pnl / cost) * 100 : undefined;
      openInstrumentMenu({
        market: h.market,
        symbol: h.symbol,
        displaySymbol: h.displaySymbol,
        name: h.name,
        description: `Позиция в портфеле: ${h.name}`,
        sourceLabel: 'Аналитика портфеля',
        ...(pct != null && Number.isFinite(pct) ? { changePct: pct } : {}),
        ...(px != null && Number.isFinite(px) ? { price: px } : {}),
      });
    },
    [holdings, lastPrices, openInstrumentMenu]
  );

  return (
    <View style={{ flex: 1 }}>
    <ScrollView
      style={[styles.root, embedded && styles.embeddedRoot]}
      contentContainerStyle={{
        paddingBottom: tokens.space.xxxxxl * 2 + tokens.space.xxl + insets.bottom,
      }}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.subtitle}>
        Распределение, риск-метрики и сценарный прогноз по портфелю. Оценки ориентировочные.
      </Text>

      <Pressable style={styles.exportBtn} onPress={exportSummary} accessibilityRole="button">
        <Text style={styles.exportText}>Поделиться сводкой</Text>
      </Pressable>

      <View style={styles.insight}>
        <Ionicons name="pulse-outline" size={24} color={colors.blue} />
        <View style={styles.insightColGap}>
          <Text style={styles.insightText}>Активность за 30 дней</Text>
          <Text style={[styles.activityLine, { color: colors.muted, fontWeight: '500' }]}>
            Сделок: {activity30d.trades}. Дивиденды (в валюте отображения):{' '}
            {formatMoney(activity30d.divDisplay, portfolioDisplayCurrency)} {ccy}.
          </Text>
        </View>
      </View>

      <View style={styles.insight}>
        <Ionicons name="analytics-outline" size={24} color={colors.blue} />
        <Text style={styles.insightText}>
          Диверсификация: {diversification}. Индекс Херфиндаля по позициям: {hhi > 0 ? hhi.toFixed(2) : '—'} (0 —
          равномерно, 1 — одна позиция).
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Целевое распределение</Text>
      <Text style={[styles.subtitle, styles.subtitleTight]}>
        Пресеты или свой набор (доли нормализуются к 100%). Сравните с фактом ниже.
      </Text>
      <View style={styles.chipsRow}>
        {(
          [
            { id: 'balanced' as const, label: 'Сбалансированный' },
            { id: 'conservative' as const, label: 'Консервативный' },
            { id: 'growth' as const, label: 'Рост' },
            { id: 'custom' as const, label: 'Свой' },
          ] as const
        ).map((x) => (
          <FilterChip
            key={x.id}
            variant="pill"
            label={x.label}
            selected={targetPreset === x.id}
            onPress={() => selectPreset(x.id)}
          />
        ))}
      </View>

      {targetPreset === 'custom' ? (
        <View style={styles.driftCard}>
          {ANALYSIS_MARKETS.map((m) => (
            <View key={m} style={styles.customRow}>
              <Text style={styles.customLabel} numberOfLines={1}>
                {marketLabel[m]}
              </Text>
              <Pressable
                style={styles.stepBtn}
                onPress={() => adjustCustom(m, -3)}
                accessibilityRole="button"
                accessibilityLabel={`Уменьшить цель ${marketLabel[m]}`}
              >
                <Text style={styles.stepBtnText}>−</Text>
              </Pressable>
              <Text style={styles.customPct}>{Math.round(targetWeights[m])}</Text>
              <Pressable
                style={styles.stepBtn}
                onPress={() => adjustCustom(m, 3)}
                accessibilityRole="button"
                accessibilityLabel={`Увеличить цель ${marketLabel[m]}`}
              >
                <Text style={styles.stepBtnText}>+</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={[styles.sectionTitle, styles.sectionTitleGapXs]}>Цель vs факт (п.п.)</Text>
      <View style={styles.driftCard}>
        {ANALYSIS_MARKETS.map((m) => {
          const fact = totalMtm > 0 ? (byMarket[m] / totalMtm) * 100 : 0;
          const tgt = targetWeights[m];
          const drift = fact - tgt;
          const driftStr = drift >= 0 ? `+${drift.toFixed(1)}` : drift.toFixed(1);
          const driftColor = Math.abs(drift) < 3 ? colors.muted : drift > 0 ? '#ea580c' : colors.blue;
          return (
            <View key={m} style={styles.driftRow}>
              <View style={styles.driftTop}>
                <Text style={styles.driftRowTitle}>{marketLabel[m]}</Text>
                <Text style={[styles.driftRowTitle, { color: driftColor }]}>{driftStr} п.п.</Text>
              </View>
              <View style={styles.driftBars}>
                <View style={styles.driftLabelCol}>
                  <Text style={styles.driftCaption}>Цель</Text>
                </View>
                <View style={styles.miniTrack}>
                  <View style={[styles.miniFill, { width: `${Math.min(100, tgt)}%`, backgroundColor: `${colors.blue}88` }]} />
                </View>
                <Text style={styles.driftPctText}>{tgt.toFixed(0)}%</Text>
              </View>
              <View style={styles.driftBars}>
                <View style={styles.driftLabelCol}>
                  <Text style={styles.driftCaption}>Факт</Text>
                </View>
                <View style={styles.miniTrack}>
                  <View
                    style={[styles.miniFill, { width: `${Math.min(100, fact)}%`, backgroundColor: marketColor[m] }]}
                  />
                </View>
                <Text style={styles.driftPctText}>{fact.toFixed(0)}%</Text>
              </View>
            </View>
          );
        })}
      </View>

      <Text style={styles.sectionTitle}>Стресс кошелька (сегмент)</Text>
      <Text style={[styles.subtitle, styles.subtitleTight]}>
        Просадка считается только для выбранного сегмента; свободные средства и другие рынки без изменений. Настройки
        совпадают с экраном «Портфель».
      </Text>
      <View style={styles.chipsRow}>
        {STRESS_SCENARIOS.map((s) => (
          <FilterChip
            key={s.id}
            variant="pill"
            label={s.label}
            selected={stressId === s.id}
            onPress={() => setStressId((prev) => (prev === s.id ? null : s.id))}
          />
        ))}
      </View>
      <View style={[styles.chipsRow, styles.chipsRowStress]}>
        <Text style={styles.intensityLabel}>Сила сценария</Text>
        <Pressable
          style={styles.stepBtn}
          onPress={() => setIntensity((x) => x - 0.1)}
          accessibilityLabel="Уменьшить силу стресса"
        >
          <Text style={styles.stepBtnText}>−</Text>
        </Pressable>
        <Text style={styles.intensityValue}>{intensity.toFixed(1)}×</Text>
        <Pressable
          style={styles.stepBtn}
          onPress={() => setIntensity((x) => x + 0.1)}
          accessibilityLabel="Увеличить силу стресса"
        >
          <Text style={styles.stepBtnText}>+</Text>
        </Pressable>
      </View>
      {stressResult ? (
        <View style={styles.stressBox}>
          <Text style={styles.stressTitle}>{stressResult.label}</Text>
          <Text style={styles.stressMuted12}>
            Доля сегмента в капитале: ~{stressResult.segmentShareOfEquityPct.toFixed(0)}%
          </Text>
          <Text style={styles.stressMuted13}>
            Позиции: {formatMoney(portfolioInDisplay.positionsValue, portfolioDisplayCurrency)} {ccy} →{' '}
            {formatMoney(stressResult.nextPositions, portfolioDisplayCurrency)} {ccy}
          </Text>
          <Text style={styles.stressMuted13Tight}>
            Капитал (всего): {formatMoney(portfolioInDisplay.totalEquity, portfolioDisplayCurrency)} {ccy} →{' '}
            {formatMoney(stressResult.nextEquity, portfolioDisplayCurrency)} {ccy}
          </Text>
          <Text style={styles.stressDelta}>
            Δ по сценарию: {formatMoney(stressResult.delta, portfolioDisplayCurrency)} {ccy}
          </Text>
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>Сценарный прогноз</Text>
      <View style={styles.chipsRow}>
        {([1, 3, 6, 12] as const).map((m) => (
          <FilterChip
            key={m}
            variant="pill"
            label={`${m}м`}
            selected={horizon === m}
            onPress={() => setHorizon(m)}
          />
        ))}
      </View>
      <View style={styles.chipsRow}>
        {(
          [
            { key: 'base', label: 'База' },
            { key: 'bull', label: 'Оптимистичный' },
            { key: 'bear', label: 'Стресс' },
          ] as const
        ).map((x) => (
          <FilterChip
            key={x.key}
            variant="pill"
            label={x.label}
            selected={scenario === x.key}
            onPress={() => setScenario(x.key)}
          />
        ))}
      </View>
      <Text style={[styles.subtitle, styles.subtitleTight]}>
        Показатели ниже и линия на графике пересчитываются при смене сценария (база / оптимист / стресс).
      </Text>

      <Text style={styles.sectionTitle}>Риск и доходность</Text>
      <View style={styles.metricsGrid}>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>Ожид. доходность/год</Text>
          <Text style={styles.metricValue}>{(scenarioAdjusted.expectedAnnual * 100).toFixed(1)}%</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>Волатильность/год</Text>
          <Text style={styles.metricValue}>{(scenarioAdjusted.annualVol * 100).toFixed(1)}%</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>Sharpe (упрощ.)</Text>
          <Text style={styles.metricValue}>{scenarioAdjusted.sharpe.toFixed(2)}</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>VaR 95% (месяц)</Text>
          <Text style={styles.metricValue}>
            {formatMoney(scenarioAdjusted.var95Month, portfolioDisplayCurrency)} {ccy}
          </Text>
        </View>
      </View>

      <View style={styles.chartWrap}>
        <Svg width={chart.W} height={chart.H}>
          <Line
            x1={chart.pad}
            y1={chart.yQ}
            x2={chart.W - chart.pad}
            y2={chart.yQ}
            stroke={gridStroke}
            strokeWidth={1}
            opacity={0.9}
          />
          <Line
            x1={chart.pad}
            y1={chart.yMid}
            x2={chart.W - chart.pad}
            y2={chart.yMid}
            stroke={gridStroke}
            strokeWidth={1}
            opacity={0.9}
          />
          <Line
            x1={chart.pad}
            y1={chart.y3Q}
            x2={chart.W - chart.pad}
            y2={chart.y3Q}
            stroke={gridStroke}
            strokeWidth={1}
            opacity={0.9}
          />
          <Polyline
            points={chart.upper}
            fill="none"
            stroke={chartPalette.positive}
            strokeWidth={1.2}
            strokeDasharray="5 5"
            opacity={0.75}
          />
          <Polyline
            points={chart.lower}
            fill="none"
            stroke={chartPalette.negative}
            strokeWidth={1.2}
            strokeDasharray="5 5"
            opacity={0.75}
          />
          <Polyline points={chart.base} fill="none" stroke={chartPalette.primary} strokeWidth={2.4} />
        </Svg>
        <View style={styles.chartLegend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: chartPalette.primary }]} />
            <Text style={styles.legendTxt}>Базовая траектория</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: chartPalette.positive }]} />
            <Text style={styles.legendTxt}>Коридор +5%</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: chartPalette.negative }]} />
            <Text style={styles.legendTxt}>Коридор −5%</Text>
          </View>
        </View>
        {forecastSummary ? (
          <Text style={styles.forecastCaption}>
            Через {forecastSummary.months} мес. (оценка по сценарию):{' '}
            {formatMoney(forecastSummary.end, portfolioDisplayCurrency)} {ccy}
            {forecastSummary.start > 0 ? (
              <>
                {' '}
                ({forecastSummary.pct >= 0 ? '+' : ''}
                {forecastSummary.pct.toFixed(1)}% к старту графика)
              </>
            ) : null}
          </Text>
        ) : null}
      </View>

      <Text style={styles.sectionTitle}>
        {allocView === 'market' ? 'Доли рынков (по стоимости позиций)' : 'Структура по типам активов'}
      </Text>
      <Text style={[styles.subtitle, styles.subtitleTightMd]}>
        {allocView === 'market'
          ? 'Сегменты биржи: РФ, мир, крипта, облигации и т.д.'
          : 'Группировка по сути: акции компаний (РФ и мир вместе), ETF, облигации, фьючерсы, металлы, крипто — без привязки к бирже.'}
      </Text>
      <View style={styles.allocSegRow}>
        <View style={styles.allocSegWrap} accessibilityRole="tablist">
          <Pressable
            style={[styles.allocSegBtn, allocView === 'market' && styles.allocSegBtnOn]}
            onPress={() => setAllocView('market')}
            accessibilityRole="tab"
            accessibilityState={{ selected: allocView === 'market' }}
            accessibilityLabel="По рынкам"
          >
            <Text style={[styles.allocSegText, allocView === 'market' && styles.allocSegTextOn]}>По рынкам</Text>
          </Pressable>
          <Pressable
            style={[styles.allocSegBtn, allocView === 'structure' && styles.allocSegBtnOn]}
            onPress={() => setAllocView('structure')}
            accessibilityRole="tab"
            accessibilityState={{ selected: allocView === 'structure' }}
            accessibilityLabel="По типу активов"
          >
            <Text style={[styles.allocSegText, allocView === 'structure' && styles.allocSegTextOn]}>
              По типу активов
            </Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.allocSegRow}>
        <View style={styles.allocSegWrap} accessibilityRole="tablist">
          <Pressable
            style={[styles.allocSegBtn, marketView === 'list' && styles.allocSegBtnOn]}
            onPress={() => setMarketView('list')}
            accessibilityRole="tab"
            accessibilityState={{ selected: marketView === 'list' }}
            accessibilityLabel="Список"
          >
            <Text style={[styles.allocSegText, marketView === 'list' && styles.allocSegTextOn]}>Список</Text>
          </Pressable>
          <Pressable
            style={[styles.allocSegBtn, marketView === 'ring' && styles.allocSegBtnOn]}
            onPress={() => setMarketView('ring')}
            accessibilityRole="tab"
            accessibilityState={{ selected: marketView === 'ring' }}
            accessibilityLabel="График"
          >
            <Text style={[styles.allocSegText, marketView === 'ring' && styles.allocSegTextOn]}>График</Text>
          </Pressable>
        </View>
      </View>
      {marketView === 'ring' ? (
        <View style={styles.donutCard}>
          {selectedAllocInfo ? (
            <View style={styles.donutPopup}>
              <Text style={styles.donutPopupTitle}>{selectedAllocInfo.label}</Text>
              <Text style={styles.donutPopupSub}>
                {formatMoney(selectedAllocInfo.value, portfolioDisplayCurrency)} · {selectedAllocInfo.pct}%
              </Text>
            </View>
          ) : null}
          <View style={styles.donutWrap}>
            <Svg width={donut.size} height={donut.size}>
              <Circle
                cx={donut.size / 2}
                cy={donut.size / 2}
                r={donut.r}
                stroke={gridStroke}
                strokeWidth={donut.stroke}
                fill="none"
                opacity={0.9}
              />
              {donut.segs.map((s) => (
                <Circle
                  key={s.id}
                  cx={donut.size / 2}
                  cy={donut.size / 2}
                  r={donut.r}
                  stroke={s.color}
                  strokeWidth={donut.stroke}
                  fill="none"
                  strokeDasharray={`${s.dash} ${donut.c - s.dash}`}
                  strokeDashoffset={s.offset}
                  transform={`rotate(-90 ${donut.size / 2} ${donut.size / 2})`}
                  strokeLinecap="round"
                  onPress={() => setSelectedAllocKey((prev) => (prev === s.id ? null : s.id))}
                />
              ))}
            </Svg>
            <View style={styles.donutCenter} pointerEvents="none">
              <Text style={styles.donutCenterValue}>{formatMoney(totalMtm, portfolioDisplayCurrency)}</Text>
              <Text style={styles.donutCenterSub}>
                {selectedAllocKey
                  ? activeShares.find((x) => x.id === selectedAllocKey)?.label ?? '—'
                  : allocView === 'market'
                    ? `${donut.segs.length} ${donut.segs.length === 1 ? 'рынок' : 'рынков'}`
                    : `${donut.segs.length} ${donut.segs.length === 1 ? 'категория' : 'категорий'}`}
              </Text>
            </View>
          </View>
          {activeShares.map((row) => {
            const pct = Math.round(row.pct);
            return (
              <InstrumentTapSurface
                key={row.id}
                style={styles.barRow}
                rippleColor={rowRipple}
                onShortPress={() => {}}
                onHoldMenu={() =>
                  openJournalTextMenu({
                    title: row.label,
                    subtitle: allocView === 'market' ? 'Доля сегмента (рынки)' : 'Доля сегмента (структура)',
                    body: [
                      `Стоимость: ${formatMoney(row.value, portfolioDisplayCurrency)} ${ccy}`,
                      `Доля: ${pct}%`,
                    ].join('\n'),
                    sourceLabel: 'Аналитика · структура портфеля',
                  })
                }
              >
                <Text style={styles.barLabel}>{row.label}</Text>
                <View style={styles.barTrack}>
                  <View
                    style={[styles.barFill, { width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: row.color }]}
                  />
                </View>
                <Text style={styles.barHint}>
                  {formatMoney(row.value, portfolioDisplayCurrency)} · {pct}%
                </Text>
              </InstrumentTapSurface>
            );
          })}
        </View>
      ) : (
        activeShares.map((row) => {
          const pct = Math.round(row.pct);
          return (
            <InstrumentTapSurface
              key={row.id}
              style={styles.barRow}
              rippleColor={rowRipple}
              onShortPress={() => {}}
              onHoldMenu={() =>
                openJournalTextMenu({
                  title: row.label,
                  subtitle: allocView === 'market' ? 'Доля сегмента (рынки)' : 'Доля сегмента (структура)',
                  body: [
                    `Стоимость: ${formatMoney(row.value, portfolioDisplayCurrency)} ${ccy}`,
                    `Доля: ${pct}%`,
                  ].join('\n'),
                  sourceLabel: 'Аналитика · структура портфеля',
                })
              }
            >
              <Text style={styles.barLabel}>{row.label}</Text>
              <View style={styles.barTrack}>
                <View
                  style={[styles.barFill, { width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: row.color }]}
                />
              </View>
              <Text style={styles.barHint}>
                {formatMoney(row.value, portfolioDisplayCurrency)} · {pct}%
              </Text>
            </InstrumentTapSurface>
          );
        })
      )}

      <Pressable
        style={[styles.collapseHeader, styles.collapseHeaderSpaced]}
        onPress={() => setFuturePayoutsOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel="Свернуть или развернуть блок будущих выплат"
      >
        <Text style={styles.sectionTitle}>Будущие выплаты</Text>
        <Text style={styles.collapseChevron}>{futurePayoutsOpen ? '▲' : '▼'}</Text>
      </Pressable>
      {futurePayoutsOpen ? (
        futurePayouts.length === 0 ? (
          <Text style={{ color: colors.muted }}>Нет прогнозируемых выплат по текущим позициям.</Text>
        ) : (
          <View style={styles.payoutCard}>
            {futurePayouts.map((p, i) => (
              <InstrumentTapSurface
                key={p.id}
                style={[styles.payoutRow, i === futurePayouts.length - 1 && { borderBottomWidth: 0 }]}
                rippleColor={rowRipple}
                onShortPress={() => {}}
                onHoldMenu={() =>
                  openJournalTextMenu({
                    title: p.title,
                    subtitle: p.type,
                    body: [
                      `Дата: ${new Date(p.atMs).toLocaleDateString('ru-RU', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}`,
                      `Сумма: +${formatMoney(p.amountDisplay, portfolioDisplayCurrency)} ${ccy}`,
                    ].join('\n'),
                    sourceLabel: 'Аналитика · будущая выплата',
                  })
                }
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.payoutDate}>
                    {new Date(p.atMs).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' })}
                  </Text>
                  <Text style={styles.payoutTitle} numberOfLines={1}>
                    {p.title}
                  </Text>
                  <Text style={styles.payoutMeta}>{p.type}</Text>
                </View>
                <Text style={styles.payoutAmount}>
                  +{formatMoney(p.amountDisplay, portfolioDisplayCurrency)} {ccy}
                </Text>
              </InstrumentTapSurface>
            ))}
          </View>
        )
      ) : null}

      <Text style={[styles.sectionTitle, styles.sectionTitleGapSm]}>Крупнейшие позиции</Text>
      {topPositions.length === 0 ? (
        <Text style={{ color: colors.muted }}>Нет открытых позиций</Text>
      ) : (
        topPositions.map((p, i) => {
          const pct = totalMtm > 0 ? Math.round((p.val / totalMtm) * 100) : 0;
          return (
            <InstrumentTapSurface
              key={p.key}
              style={[styles.posRow, i === topPositions.length - 1 && { borderBottomWidth: 0 }]}
              rippleColor={rowRipple}
              onShortPress={() => goTopPositionInstrument(p.key)}
              onHoldMenu={() => openTopPositionMenu(p.key)}
            >
              <View>
                <Text style={styles.posSym}>{p.sym}</Text>
                <Text style={styles.posMeta}>{marketLabel[p.market]}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.posVal}>
                  {formatMoney(p.val, portfolioDisplayCurrency)} {ccy}
                </Text>
                <Text style={styles.posMeta}>~{pct}% портфеля</Text>
              </View>
            </InstrumentTapSurface>
          );
        })
      )}

      <Text style={[styles.sectionTitle, styles.sectionTitleGapLg]}>Рекомендации по ребалансировке</Text>
      <View style={[styles.insight, { marginBottom: 0 }]}>
        <Ionicons name="sparkles-outline" size={22} color={colors.blue} />
        <View style={styles.insightHintsGap}>
          {rebalanceHintsDetailed.map((hint, i) => (
            <InstrumentTapSurface
              key={`${hint.title}-${i}`}
              style={{ width: '100%' }}
              rippleColor={rowRipple}
              onShortPress={() => {}}
              onHoldMenu={() =>
                openJournalTextMenu({
                  title: hint.title,
                  subtitle: 'Анализ портфеля · ребаланс',
                  body: hint.detail,
                  sourceLabel: 'Анализ · рекомендация по структуре',
                })
              }
            >
              <View>
                <Text style={styles.insightText}>• {hint.title}</Text>
                <Text style={styles.hintDetail}>{hint.detail}</Text>
              </View>
            </InstrumentTapSurface>
          ))}
        </View>
      </View>

      <View style={[styles.insight, styles.insightFootnote]}>
        <Ionicons name="information-circle-outline" size={22} color={colors.muted} />
        <Text style={[styles.insightText, { color: colors.muted, fontWeight: '600' }]}>
          Капитал с учётом накоплений и свободных средств:{' '}
          {formatMoney(portfolioInDisplay.totalEquity, portfolioDisplayCurrency)} {ccy}. Здесь показана только структура
          открытых позиций.
        </Text>
      </View>
    </ScrollView>
    {instrumentSheet}
    {journalTextSheet}
    </View>
  );
}
