import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import type { CompositeNavigationProp } from '@react-navigation/native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FilterChip } from '../components/FilterChip';
import { HintsSurfaceText } from '../components/HintsSurfaceText';
import { GlossarySheet } from '../components/GlossarySheet';
import { InstrumentTapSurface } from '../components/InstrumentTapSurface';
import { usePortfolio } from '../context/PortfolioContext';
import { useTheme } from '../context/ThemeContext';
import { cardBase } from '../theme/viewStyles';
import { useInstrumentActionSheet } from '../hooks/useInstrumentActionSheet';
import { useJournalTextActionSheet } from '../hooks/useJournalTextActionSheet';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';
import { flattenMarketPresets, MARKET_TAB_LABEL } from '../constants/marketPresets';
import {
  pickDailyUniqueRecommendations,
  STRATEGY_TEMPLATES_RF,
  templatePickQuantity,
  TRADER_RECOMMENDATIONS,
  type StrategyTemplateDef,
  type TraderRecommendationItem,
} from '../constants/strategyScreenData';
import type { Market } from '../types';
import {
  loadActiveStrategies,
  newActiveStrategyId,
  saveActiveStrategies,
  type ActiveStrategyInstance,
  type ActiveStrategyLeg,
} from '../utils/activeStrategiesStorage';
import { formatMoney, roundMoney } from '../utils/format';
import { isRubSettlementMarket } from '../utils/marketSettlement';
import { holdingKey } from '../utils/portfolio';
import {
  computeStrategyExecutionFromQuantities,
  simulateBuyAffordability,
  type ExecutionLeg,
} from '../utils/strategyExecution';
import {
  deriveQuantitiesFromLegacyWeights,
  loadUserStrategies,
  newCustomStrategyId,
  parseSingleTickerSymbol,
  riskTierFromTemplateLine,
  riskTierLabel,
  saveUserStrategies,
  styleLabel,
  type StrategyAllocation,
  type StrategyPick,
  type UserCustomStrategy,
  type UserStrategyRiskTier,
  type UserStrategyStyle,
} from '../utils/userStrategiesStorage';

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

type StrategyStyle = 'scalp' | 'swing' | 'defensive';

function mkDescInstrument(market: Market, label: string, symbol: string): string {
  switch (market) {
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

const FAVORITE_STRATEGIES_KEY = '@invest_app_rf_strategy_favorites_v1';
const FAVORITE_RECOMMENDATIONS_KEY = '@invest_app_trader_rec_favorites_v1';
const DAILY_REC_COUNT = 5;

function formatUpdateTime(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function collectInstrumentsForStrategyQuotes(
  userStrategies: UserCustomStrategy[],
  templates: StrategyTemplateDef[]
): { market: Market; symbol: string }[] {
  const map = new Map<string, { market: Market; symbol: string }>();
  for (const s of userStrategies) {
    for (const p of s.picks) {
      map.set(holdingKey(p.market, p.symbol), { market: p.market, symbol: p.symbol });
    }
  }
  for (const t of templates) {
    for (const p of t.picks) {
      map.set(holdingKey('moex', p.symbol), { market: 'moex', symbol: p.symbol });
    }
  }
  return [...map.values()];
}

function allocationQtyForSymbol(s: UserCustomStrategy, symbol: string): number {
  const a = s.allocations.find((x) => x.symbol.toUpperCase() === symbol.toUpperCase());
  return a && a.quantity > 0 ? a.quantity : 1;
}

type IonName = React.ComponentProps<typeof Ionicons>['name'];

function rubEquivalentFromLegs(legs: ExecutionLeg[], usdRub: number | null): number {
  const rate = usdRub && usdRub > 0 ? usdRub : 0;
  let sum = 0;
  for (const l of legs) {
    const n = l.grossRub + l.commission;
    if (l.settlement === 'RUB') sum += n;
    else if (rate > 0) sum += n * rate;
  }
  return roundMoney(sum, 2);
}

type StrategyDetailOpen =
  | { kind: 'user'; strategy: UserCustomStrategy }
  | { kind: 'template'; template: StrategyTemplateDef }
  | { kind: 'active'; inst: ActiveStrategyInstance };

const EMPTY_FORM = {
  title: '',
  body: '',
  style: 'swing' as UserStrategyStyle,
  risk: 'moderate' as UserStrategyRiskTier,
  authorName: 'Вы',
  picks: [] as StrategyPick[],
  quantities: [] as number[],
  rulesNote: '',
};

export function StrategyScreen() {
  const nav = useNavigation<Nav>();
  const { open: openJournalTextMenu, sheet: journalTextSheet } = useJournalTextActionSheet();
  const { open: openInstrumentMenu, sheet: instrumentSheet } = useInstrumentActionSheet();
  const { colors, isDark, tokens, softUi, modalBackdrop, modalSurface } = useTheme();
  const rowRipple = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.07)';
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [screenTab, setScreenTab] = useState<'ideas' | 'workshop' | 'active'>('ideas');
  const [copiedStrategyId, setCopiedStrategyId] = useState<string | null>(null);
  const [favoriteStrategyIds, setFavoriteStrategyIds] = useState<string[]>([]);
  const [favoriteRecIds, setFavoriteRecIds] = useState<string[]>([]);
  const [calendarDayKey, setCalendarDayKey] = useState(() => Math.floor(Date.now() / 86400000));
  const [strategyStyle, setStrategyStyle] = useState<StrategyStyle>('swing');
  const [refreshing, setRefreshing] = useState(false);
  const [lastInfoAt, setLastInfoAt] = useState<number | null>(() => Date.now());
  const [allRecModal, setAllRecModal] = useState(false);
  const [detailRec, setDetailRec] = useState<TraderRecommendationItem | null>(null);
  const [userStrategies, setUserStrategies] = useState<UserCustomStrategy[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  /** Редактирование чужого шаблона: при сохранении создаётся ваша копия в разделе «Мастерская». */
  const [forkTemplateId, setForkTemplateId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  /** Поле для добавления новой бумаги в редакторе. */
  const [tickerDraft, setTickerDraft] = useState('');
  const [mineSearchQuery, setMineSearchQuery] = useState('');
  const [instrumentPickerOpen, setInstrumentPickerOpen] = useState(false);
  const [instrumentPickerQuery, setInstrumentPickerQuery] = useState('');
  const [activeStrategies, setActiveStrategies] = useState<ActiveStrategyInstance[]>([]);
  const [activateOpen, setActivateOpen] = useState(false);
  const [activateTarget, setActivateTarget] = useState<
    | { kind: 'user'; strategy: UserCustomStrategy }
    | { kind: 'template'; template: StrategyTemplateDef }
    | null
  >(null);
  /** Количества по строкам при активации (шаблон или своя стратегия). */
  const [activateQuantities, setActivateQuantities] = useState<number[]>([]);
  const [activateBusy, setActivateBusy] = useState(false);
  const [strategyDetail, setStrategyDetail] = useState<StrategyDetailOpen | null>(null);

  const fabExpand = useRef(new Animated.Value(0)).current;
  const [fabOpen, setFabOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);

  const {
    rub,
    usd,
    usdtCrypto,
    usdRub,
    holdings,
    lastPrices,
    executeTrade,
    refreshLastPrices,
    mergeQuotesForInstruments,
  } = usePortfolio();

  const allMarketInstruments = useMemo(() => flattenMarketPresets(), []);
  const filteredInstrumentPicker = useMemo(() => {
    const q = instrumentPickerQuery.trim().toLowerCase();
    if (!q) return allMarketInstruments;
    return allMarketInstruments.filter(
      (x) =>
        x.symbol.toLowerCase().includes(q) ||
        x.label.toLowerCase().includes(q) ||
        MARKET_TAB_LABEL[x.market].toLowerCase().includes(q)
    );
  }, [allMarketInstruments, instrumentPickerQuery]);

  const openPickInstrumentMenu = useCallback(
    (p: StrategyPick) => {
      const key = holdingKey(p.market, p.symbol);
      openInstrumentMenu({
        market: p.market,
        symbol: p.symbol,
        displaySymbol: p.symbol,
        name: p.label,
        description: mkDescInstrument(p.market, p.label, p.symbol),
        sourceLabel: 'Стратегия · редактор',
        price: lastPrices[key],
      });
    },
    [lastPrices, openInstrumentMenu]
  );

  const openMarketPresetMenu = useCallback(
    (item: { market: Market; symbol: string; label: string }) => {
      const key = holdingKey(item.market, item.symbol);
      openInstrumentMenu({
        market: item.market,
        symbol: item.symbol,
        displaySymbol: item.symbol,
        name: item.label,
        description: mkDescInstrument(item.market, item.label, item.symbol),
        sourceLabel: 'Стратегия · каталог инструментов',
        price: lastPrices[key],
      });
    },
    [lastPrices, openInstrumentMenu]
  );

  const openExecutionLegMenu = useCallback(
    (l: ExecutionLeg, sourceLabel: string) => {
      openInstrumentMenu({
        market: l.market,
        symbol: l.symbol,
        displaySymbol: l.displaySymbol,
        name: l.name,
        description: mkDescInstrument(l.market, l.name, l.symbol),
        sourceLabel,
        price: l.executedPrice,
      });
    },
    [openInstrumentMenu]
  );

  const openActivatePickMenu = useCallback(
    (p: { symbol: string; label: string; market?: Market }) => {
      const market = p.market ?? 'moex';
      const key = holdingKey(market, p.symbol);
      openInstrumentMenu({
        market,
        symbol: p.symbol,
        displaySymbol: p.symbol,
        name: p.label,
        description: mkDescInstrument(market, p.label, p.symbol),
        sourceLabel: 'Стратегия · активация',
        price: lastPrices[key],
      });
    },
    [lastPrices, openInstrumentMenu]
  );

  const openActivePackLegMenu = useCallback(
    (l: ActiveStrategyLeg) => {
      const key = holdingKey(l.market, l.symbol);
      openInstrumentMenu({
        market: l.market,
        symbol: l.symbol,
        displaySymbol: l.symbol,
        name: l.symbol,
        description: mkDescInstrument(l.market, l.symbol, l.symbol),
        sourceLabel: 'Стратегия · активный пакет',
        price: lastPrices[key] ?? l.price,
      });
    },
    [lastPrices, openInstrumentMenu]
  );

  const filteredUserStrategies = useMemo(() => {
    const q = mineSearchQuery.trim().toLowerCase();
    if (!q) return userStrategies;
    return userStrategies.filter((s) => s.title.toLowerCase().includes(q));
  }, [userStrategies, mineSearchQuery]);

  const userStrategyEstimates = useMemo(() => {
    const m = new Map<string, { rub: number; ok: boolean; err?: string }>();
    for (const s of userStrategies) {
      const lines = s.picks.map((p) => ({
        symbol: p.symbol,
        label: p.label,
        market: p.market,
        quantity: allocationQtyForSymbol(s, p.symbol),
      }));
      const comp = computeStrategyExecutionFromQuantities(lines, lastPrices);
      if (!comp.ok) {
        m.set(s.id, { rub: 0, ok: false, err: comp.error });
      } else {
        m.set(s.id, { rub: rubEquivalentFromLegs(comp.legs, usdRub), ok: true });
      }
    }
    return m;
  }, [userStrategies, lastPrices, usdRub]);

  const templateEstimates = useMemo(() => {
    const m = new Map<string, { rub: number; ok: boolean; err?: string }>();
    for (const t of STRATEGY_TEMPLATES_RF) {
      const lines = t.picks.map((p) => ({
        symbol: p.symbol,
        label: p.label,
        market: 'moex' as Market,
        quantity: templatePickQuantity(p),
      }));
      const comp = computeStrategyExecutionFromQuantities(lines, lastPrices);
      if (!comp.ok) {
        m.set(t.id, { rub: 0, ok: false, err: comp.error });
      } else {
        m.set(t.id, { rub: rubEquivalentFromLegs(comp.legs, usdRub), ok: true });
      }
    }
    return m;
  }, [lastPrices, usdRub]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        content: { paddingHorizontal: tokens.space.md, paddingBottom: tokens.space.xxxl },
        title: { color: colors.text, fontSize: 26, fontWeight: '700', marginBottom: tokens.space.sm },
        hint: {
          color: colors.muted,
          fontSize: 13,
          lineHeight: 18,
          marginBottom: tokens.space.lg,
        },
        segmentRow: { flexDirection: 'row', gap: tokens.space.sm, marginBottom: tokens.space.lg },
        segmentBtn: {
          flex: 1,
          minHeight: 72,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.xs,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: tokens.radii.xl,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        segmentBtnActive: {
          backgroundColor: colors.card,
          borderColor: colors.blue,
        },
        segmentBtnInner: { alignItems: 'center', justifyContent: 'center', gap: tokens.space.xs },
        segmentTabLabel: {
          color: colors.muted,
          fontSize: 10,
          fontWeight: '700',
          textAlign: 'center',
          lineHeight: 12,
        },
        segmentTabLabelActive: { color: colors.text, fontWeight: '800' },
        quickLinkTitle: {
          color: colors.muted,
          fontSize: 12,
          fontWeight: '800',
          marginBottom: tokens.space.sm,
          letterSpacing: 0.2,
        },
        quickLinkScroll: { flexDirection: 'row', gap: tokens.space.sm, paddingRight: tokens.space.md },
        quickLinkChip: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.radii.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        quickLinkChipText: { color: colors.text, fontWeight: '800', fontSize: 13 },
        blockCard: {
          marginTop: tokens.space.lg,
          padding: tokens.space.lg,
          borderRadius: tokens.radii.xxl,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        blockTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: tokens.space.md },
        segRow: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm, marginBottom: tokens.space.md },
        subHint: { color: colors.muted, fontSize: 11, marginTop: tokens.space.sm, lineHeight: 15 },
        recommendationRow: {
          position: 'relative',
          paddingVertical: tokens.space.sm,
          paddingTop: tokens.space.md,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.divider,
        },
        recommendationRowMain: { width: '100%', paddingRight: tokens.space.xxxxl },
        recommendationFavBtn: {
          position: 'absolute',
          top: tokens.space.sm,
          right: 0,
          padding: tokens.space.sm,
          zIndex: 2,
        },
        rowFirst: { borderTopWidth: 0 },
        recommendationTitle: { color: colors.text, fontWeight: '800', marginBottom: tokens.space.xs },
        recommendationSummary: { color: colors.muted, fontSize: 12, lineHeight: 17 },
        recommendationMeta: { color: colors.muted, fontSize: 11, marginTop: tokens.space.sm },
        moreBtn: {
          marginTop: tokens.space.sm,
          paddingVertical: tokens.space.md,
          borderRadius: tokens.radii.lg,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: tokens.space.sm,
        },
        moreBtnText: { color: colors.blue, fontWeight: '800', fontSize: 14 },
        strategyCard: {
          marginTop: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
          padding: tokens.space.md,
          position: 'relative',
        },
        strategyCardBodyPress: { width: '100%' },
        strategyFavCorner: {
          position: 'absolute',
          top: tokens.space.sm,
          right: tokens.space.sm,
          zIndex: 10,
          padding: tokens.space.xs,
        },
        strategyHeadRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
        strategyTitle: {
          color: colors.text,
          fontWeight: '800',
          fontSize: 14,
          flex: 1,
          paddingRight: tokens.space.sm,
        },
        strategyRisk: { color: colors.muted, fontSize: 11, marginTop: 3 },
        strategyList: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: tokens.space.sm },
        strategyActionsRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
          marginTop: tokens.space.sm,
          flexWrap: 'wrap',
        },
        strategyActivateRow: {
          width: '100%',
          alignItems: 'center',
          marginTop: tokens.space.md,
        },
        strategyActivateBtn: {
          alignSelf: 'center',
          width: '100%',
          maxWidth: 320,
          minHeight: 90,
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: tokens.space.lg,
          paddingHorizontal: tokens.space.xl,
          borderRadius: tokens.radii.xl,
          borderWidth: 1,
          borderColor: colors.green,
          backgroundColor: isDark ? 'rgba(63, 185, 80, 0.22)' : 'rgba(26, 127, 55, 0.14)',
        },
        strategyActivateLabel: {
          color: colors.green,
          fontSize: 13,
          fontWeight: '800',
          marginTop: tokens.space.sm,
          textAlign: 'center',
        },
        strategyIconActionsRow: {
          flexDirection: 'row',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: tokens.space.sm,
          marginTop: tokens.space.sm,
          justifyContent: 'center',
          width: '100%',
        },
        strategyIconBtnBase: {
          width: 76,
          minHeight: 72,
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.xs,
          borderRadius: tokens.radii.lg,
          borderWidth: 1,
        },
        strategyIconBtnPrimary: { backgroundColor: colors.blue, borderColor: colors.blue },
        strategyIconBtnSecondary: { backgroundColor: colors.card, borderColor: colors.border },
        strategyIconBtnDanger: { backgroundColor: colors.bg, borderColor: colors.red },
        strategyIconBtnLabel: {
          fontSize: 10,
          fontWeight: '600',
          marginTop: 5,
          textAlign: 'center',
        },
        strategyIconBtnLabelLight: { color: '#fff', opacity: 0.95 },
        strategyIconBtnLabelDark: { color: colors.text },
        strategyIconBtnLabelDanger: { color: colors.red },
        copyBtn: {
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: tokens.space.sm,
          paddingVertical: 7,
          backgroundColor: colors.card,
        },
        copyBtnText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
        applyBtn: {
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.blue,
          paddingHorizontal: tokens.space.sm,
          paddingVertical: 7,
          backgroundColor: colors.blue,
        },
        applyBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
        favBtn: {
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: tokens.space.sm,
          paddingVertical: 7,
          backgroundColor: colors.card,
        },
        favBtnText: { color: colors.text, fontSize: 12, fontWeight: '700' },
        outlineDangerBtn: {
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: tokens.space.sm,
          paddingVertical: 7,
          backgroundColor: colors.bg,
        },
        outlineDangerText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
        createPrimaryBtn: {
          marginTop: tokens.space.xs,
          paddingVertical: tokens.space.lg,
          borderRadius: tokens.radii.xl,
          backgroundColor: colors.blue,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: tokens.space.sm,
        },
        createPrimaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
        sectionLabel: {
          color: colors.muted,
          fontSize: 12,
          fontWeight: '800',
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          marginBottom: tokens.space.sm,
          marginTop: tokens.space.xs,
        },
        emptyMine: {
          paddingVertical: tokens.space.xl,
          alignItems: 'center',
        },
        emptyMineText: { color: colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
        fieldLabel: {
          color: colors.muted,
          fontSize: 12,
          fontWeight: '700',
          marginBottom: tokens.space.sm,
          marginTop: tokens.space.sm,
        },
        textInput: {
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.lg,
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          color: colors.text,
          backgroundColor: colors.bg,
          fontSize: 15,
        },
        textInputMulti: { minHeight: 100, textAlignVertical: 'top' },
        modalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        modalSheet: {
          backgroundColor: modalSurface(colors.card),
          borderTopLeftRadius: tokens.radii.xxl,
          borderTopRightRadius: tokens.radii.xxl,
          padding: tokens.space.lg,
          borderWidth: 1,
          borderColor: colors.border,
          maxHeight: '92%',
        },
        modalHeader: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: tokens.space.md,
        },
        modalTitle: { color: colors.text, fontSize: 17, fontWeight: '800', flex: 1 },
        modalBody: { color: colors.muted, fontSize: 14, lineHeight: 21 },
        modalItemSep: {
          height: StyleSheet.hairlineWidth,
          backgroundColor: colors.divider,
          marginVertical: tokens.space.md,
        },
        /** Не используем flex:1 у ScrollView внутри Pressable без явной высоты — иначе контент схлопывается в 0 */
        modalScroll: { width: '100%' },
        modalScrollContent: { paddingBottom: tokens.space.sm },
        editorFooter: { flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.lg },
        editorSaveBtn: {
          flex: 1,
          paddingVertical: tokens.space.lg,
          borderRadius: tokens.radii.lg,
          backgroundColor: colors.blue,
          alignItems: 'center',
        },
        editorSaveBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
        editorCancelBtn: {
          flex: 1,
          paddingVertical: tokens.space.lg,
          borderRadius: tokens.radii.lg,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          backgroundColor: colors.bg,
        },
        editorCancelBtnText: { color: colors.text, fontWeight: '700', fontSize: 15 },
        pickListWrap: {
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.lg,
          backgroundColor: colors.bg,
          overflow: 'hidden',
        },
        pickRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        pickRowLast: { borderBottomWidth: 0 },
        pickLeft: { flex: 1, paddingRight: tokens.space.sm },
        pickSymbolText: { color: colors.text, fontSize: 16, fontWeight: '800' },
        pickLabelText: { color: colors.muted, fontSize: 12, marginTop: 2 },
        pickTrashBtn: { padding: tokens.space.sm, borderRadius: tokens.radii.md },
        addPickRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
          paddingHorizontal: tokens.space.sm,
          paddingVertical: tokens.space.sm,
        },
        addPickRowWithSep: {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.divider,
        },
        addPickInput: {
          flex: 1,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          paddingHorizontal: tokens.space.sm,
          paddingVertical: tokens.space.sm,
          color: colors.text,
          fontSize: 15,
          backgroundColor: colors.card,
        },
        addPickBtn: { padding: tokens.space.xs },
        pickEmptyHint: {
          color: colors.muted,
          fontSize: 13,
          padding: tokens.space.lg,
          textAlign: 'center',
        },
        pickWeightInput: {
          width: 52,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.sm,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.xs,
          color: colors.text,
          backgroundColor: colors.card,
          fontSize: 13,
          textAlign: 'center',
        },
        miniBtn: {
          alignSelf: 'flex-start',
          marginTop: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        miniBtnText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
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
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          elevation: 3,
          shadowColor: '#000',
          shadowOpacity: 0.1,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 2 },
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
    [colors, isDark, tokens, softUi, modalBackdrop, modalSurface]
  );

  function StrategyIconAction({
    icon,
    label,
    onPress,
    variant,
  }: {
    icon: IonName;
    label: string;
    onPress: () => void;
    variant: 'primary' | 'secondary' | 'danger' | 'activate';
  }) {
    if (variant === 'activate') {
      return (
        <Pressable
          style={styles.strategyActivateBtn}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
        >
          <Ionicons name={icon} size={28} color={colors.green} />
          <Text style={styles.strategyActivateLabel} numberOfLines={2}>
            {label}
          </Text>
        </Pressable>
      );
    }
    const btnStyle =
      variant === 'primary'
        ? styles.strategyIconBtnPrimary
        : variant === 'danger'
          ? styles.strategyIconBtnDanger
          : styles.strategyIconBtnSecondary;
    const labelExtra =
      variant === 'primary'
        ? styles.strategyIconBtnLabelLight
        : variant === 'danger'
          ? styles.strategyIconBtnLabelDanger
          : styles.strategyIconBtnLabelDark;
    const iconColor =
      variant === 'primary' ? '#fff' : variant === 'danger' ? colors.red : colors.blue;
    return (
      <Pressable
        style={[styles.strategyIconBtnBase, btnStyle]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Ionicons name={icon} size={22} color={iconColor} />
        <Text style={[styles.strategyIconBtnLabel, labelExtra]} numberOfLines={2}>
          {label}
        </Text>
      </Pressable>
    );
  }

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(FAVORITE_STRATEGIES_KEY);
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setFavoriteStrategyIds(parsed.filter((v): v is string => typeof v === 'string'));
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(FAVORITE_RECOMMENDATIONS_KEY);
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setFavoriteRecIds(parsed.filter((v): v is string => typeof v === 'string'));
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const list = await loadUserStrategies();
      if (mounted) setUserStrategies(list);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const list = await loadActiveStrategies();
      if (mounted) setActiveStrategies(list);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const prefetchStrategyQuotes = useCallback(() => {
    const inst = collectInstrumentsForStrategyQuotes(userStrategies, STRATEGY_TEMPLATES_RF);
    void mergeQuotesForInstruments(inst);
  }, [userStrategies, mergeQuotesForInstruments]);

  useFocusEffect(
    useCallback(() => {
      setCalendarDayKey(Math.floor(Date.now() / 86400000));
      prefetchStrategyQuotes();
    }, [prefetchStrategyQuotes])
  );

  useEffect(() => {
    void mergeQuotesForInstruments(collectInstrumentsForStrategyQuotes(userStrategies, STRATEGY_TEMPLATES_RF));
  }, [userStrategies, mergeQuotesForInstruments]);

  const timeStr = formatUpdateTime(lastInfoAt);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setLastInfoAt(Date.now());
    try {
      await refreshLastPrices();
      await mergeQuotesForInstruments(collectInstrumentsForStrategyQuotes(userStrategies, STRATEGY_TEMPLATES_RF));
    } finally {
      setRefreshing(false);
    }
  }, [refreshLastPrices, mergeQuotesForInstruments, userStrategies]);

  const styleHintLine = useMemo(() => {
    const m: Record<StrategyStyle, string> = {
      scalp: 'Стиль: скальп — короткие удержания, частые пересмотры позиции.',
      swing: 'Стиль: свинг — средний горизонт, реже сделки, план ребаланса по сессиям.',
      defensive: 'Стиль: консервативный — малый размер позиции, спокойный горизонт.',
    };
    return m[strategyStyle];
  }, [strategyStyle]);

  const strategyTemplates = useMemo(() => {
    return STRATEGY_TEMPLATES_RF.map((s) => ({
      ...s,
      text: `${s.body}\n\n${styleHintLine}`,
    }));
  }, [styleHintLine]);

  const orderedStrategyTemplates = useMemo(() => {
    if (favoriteStrategyIds.length === 0) return strategyTemplates;
    const fav = strategyTemplates.filter((s) => favoriteStrategyIds.includes(s.id));
    const rest = strategyTemplates.filter((s) => !favoriteStrategyIds.includes(s.id));
    return [...fav, ...rest];
  }, [strategyTemplates, favoriteStrategyIds]);

  const favoriteTemplates = useMemo(() => {
    return STRATEGY_TEMPLATES_RF.filter((t) => favoriteStrategyIds.includes(t.id));
  }, [favoriteStrategyIds]);

  const dailyRecs = useMemo(
    () => pickDailyUniqueRecommendations(TRADER_RECOMMENDATIONS, DAILY_REC_COUNT, calendarDayKey),
    [calendarDayKey]
  );

  const favoriteRecItems = useMemo(
    () => TRADER_RECOMMENDATIONS.filter((r) => favoriteRecIds.includes(r.id)),
    [favoriteRecIds]
  );

  const totalRecs = TRADER_RECOMMENDATIONS.length;

  const copyStrategy = async (id: string, title: string, text: string) => {
    const payload = `${title}\n${text}\nАктуально на ${timeStr}\nРынок: РФ`;
    await Clipboard.setStringAsync(payload);
    setCopiedStrategyId(id);
    setTimeout(() => setCopiedStrategyId((prev) => (prev === id ? null : prev)), 1800);
  };

  const applyStrategy = (title: string, picks: { symbol: string; label: string; market?: Market }[]) => {
    if (picks.length === 0) {
      Alert.alert('Стратегия', 'Список бумаг пуст.');
      return;
    }
    const first = picks[0];
    const m = first.market ?? 'moex';
    nav.navigate('Instrument', {
      market: m,
      symbol: first.symbol,
      displaySymbol: first.symbol,
      description: `Стратегия: ${title}`,
    });
    Alert.alert(
      'Стратегия применена',
      `Открыли ${first.symbol}. Список для ориентира: ${picks.map((p) => p.symbol).join(', ')}`
    );
  };

  const toggleFavoriteStrategy = async (id: string) => {
    const next = favoriteStrategyIds.includes(id)
      ? favoriteStrategyIds.filter((x) => x !== id)
      : [...favoriteStrategyIds, id];
    setFavoriteStrategyIds(next);
    try {
      await AsyncStorage.setItem(FAVORITE_STRATEGIES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const toggleFavoriteRec = async (id: string) => {
    const next = favoriteRecIds.includes(id) ? favoriteRecIds.filter((x) => x !== id) : [...favoriteRecIds, id];
    setFavoriteRecIds(next);
    try {
      await AsyncStorage.setItem(FAVORITE_RECOMMENDATIONS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const openCreateEditor = () => {
    setEditingCustomId(null);
    setForkTemplateId(null);
    setForm(EMPTY_FORM);
    setTickerDraft('');
    setInstrumentPickerQuery('');
    setEditorOpen(true);
  };

  const openEditEditor = (s: UserCustomStrategy) => {
    setEditingCustomId(s.id);
    setForkTemplateId(null);
    const migrated =
      s.allocations.some((a) => !Number.isFinite(a.quantity) || a.quantity <= 0)
        ? deriveQuantitiesFromLegacyWeights(s.picks, s.allocations, s.totalBudgetRub, lastPrices)
        : s.allocations;
    setForm({
      title: s.title,
      body: s.body,
      style: s.style,
      risk: s.risk,
      authorName: s.authorName,
      picks: s.picks.map((p) => ({ ...p })),
      quantities: migrated.map((a) => (a.quantity > 0 ? a.quantity : 1)),
      rulesNote: s.rulesNote ?? '',
    });
    setTickerDraft('');
    setInstrumentPickerQuery('');
    setEditorOpen(true);
  };

  /** Взять шаблон каталога за основу и открыть ту же форму, что и для своих стратегий. */
  const openForkTemplateEditor = (t: StrategyTemplateDef, horizonStyle: UserStrategyStyle) => {
    setEditingCustomId(null);
    setForkTemplateId(t.id);
    setForm({
      title: `${t.title} (моя версия)`,
      body: t.body,
      style: horizonStyle,
      risk: riskTierFromTemplateLine(t.risk),
      authorName: 'Вы',
      picks: t.picks.map((p) => ({ symbol: p.symbol, label: p.label, market: 'moex' as Market })),
      quantities: t.picks.map((p) => templatePickQuantity(p)),
      rulesNote: '',
    });
    setTickerDraft('');
    setInstrumentPickerQuery('');
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingCustomId(null);
    setForkTemplateId(null);
    setForm(EMPTY_FORM);
    setTickerDraft('');
    setInstrumentPickerQuery('');
  };

  const addPickFromDraft = () => {
    const next = parseSingleTickerSymbol(tickerDraft);
    if (!next) {
      Alert.alert('Тикер', 'Введите корректный тикер латиницей (например, SBER).');
      return;
    }
    if (form.picks.some((p) => p.symbol === next.symbol && p.market === 'moex')) {
      Alert.alert('Тикер', `${next.symbol} уже в списке (рынок MOEX).`);
      return;
    }
    setForm((f) => ({
      ...f,
      picks: [...f.picks, { symbol: next.symbol, label: next.label, market: 'moex' as Market }],
      quantities: [...f.quantities, 1],
    }));
    setTickerDraft('');
  };

  const addPickFromMarket = (item: { label: string; symbol: string; market: Market }) => {
    if (form.picks.some((p) => p.symbol === item.symbol && p.market === item.market)) {
      Alert.alert('Инструмент', `${item.symbol} уже в списке.`);
      return;
    }
    setForm((f) => ({
      ...f,
      picks: [...f.picks, { symbol: item.symbol, label: item.label, market: item.market }],
      quantities: [...f.quantities, 1],
    }));
    setInstrumentPickerOpen(false);
    setInstrumentPickerQuery('');
  };

  const removePickAt = (index: number) => {
    setForm((f) => ({
      ...f,
      picks: f.picks.filter((_, i) => i !== index),
      quantities: f.quantities.filter((_, i) => i !== index),
    }));
  };

  const setQuantityAt = (index: number, raw: string) => {
    const n = parseFloat(raw.replace(/\s/g, '').replace(',', '.'));
    setForm((f) => {
      const quantities = [...f.quantities];
      while (quantities.length < f.picks.length) quantities.push(1);
      quantities[index] = Number.isFinite(n) && n > 0 ? n : 0.0001;
      return { ...f, quantities };
    });
  };

  const setOneShareEachInEditor = () => {
    setForm((f) => ({
      ...f,
      quantities: f.picks.map(() => 1),
    }));
  };

  const editorLinesForPreview = useMemo(() => {
    return form.picks.map((p, i) => ({
      symbol: p.symbol,
      label: p.label,
      market: p.market,
      quantity: form.quantities[i] ?? 1,
    }));
  }, [form.picks, form.quantities]);

  const editorExecutionPreview = useMemo(() => {
    if (form.picks.length === 0) return null;
    return computeStrategyExecutionFromQuantities(editorLinesForPreview, lastPrices);
  }, [editorLinesForPreview, form.picks.length, lastPrices]);

  const persistUserStrategies = async (next: UserCustomStrategy[]) => {
    setUserStrategies(next);
    try {
      await saveUserStrategies(next);
    } catch {
      // ignore
    }
  };

  const saveCustomStrategy = async () => {
    const title = form.title.trim();
    if (!title) {
      Alert.alert('Стратегия', 'Введите название.');
      return;
    }
    const picks = form.picks;
    if (picks.length === 0) {
      Alert.alert('Стратегия', 'Добавьте хотя бы одну бумагу в список.');
      return;
    }
    if (form.quantities.length !== picks.length) {
      Alert.alert('Стратегия', 'Задайте количество для каждой позиции.');
      return;
    }
    const authorName = form.authorName.trim() || 'Вы';
    const lines = picks.map((p, i) => ({
      symbol: p.symbol,
      label: p.label,
      market: p.market,
      quantity: form.quantities[i] ?? 1,
    }));
    for (let i = 0; i < lines.length; i++) {
      const q = lines[i].quantity;
      if (!Number.isFinite(q) || q <= 0) {
        Alert.alert('Количество', `Укажите количество больше 0 для ${lines[i].symbol}.`);
        return;
      }
    }
    const comp = computeStrategyExecutionFromQuantities(lines, lastPrices);
    if (!comp.ok) {
      Alert.alert('Котировки', comp.error);
      return;
    }
    const rate = usdRub && usdRub > 0 ? usdRub : 0;
    let totalBudgetRub = 0;
    for (const l of comp.legs) {
      const n = l.grossRub + l.commission;
      if (l.settlement === 'RUB') totalBudgetRub += n;
      else if (rate > 0) totalBudgetRub += n * rate;
    }
    totalBudgetRub = roundMoney(totalBudgetRub, 2);
    const allocations: StrategyAllocation[] = picks.map((p, i) => ({
      symbol: p.symbol,
      label: p.label,
      market: p.market,
      quantity: roundMoney(lines[i].quantity, 4),
    }));
    const body = form.body.trim() || 'Без описания — дополните правила позже.';
    const now = Date.now();
    if (editingCustomId) {
      const next = userStrategies.map((s) =>
        s.id === editingCustomId
          ? {
              ...s,
              title,
              body,
              style: form.style,
              risk: form.risk,
              authorName,
              picks,
              totalBudgetRub,
              allocations,
              rulesNote: form.rulesNote.trim() || undefined,
              updatedAt: now,
            }
          : s
      );
      await persistUserStrategies(next);
    } else {
      const created: UserCustomStrategy = {
        id: newCustomStrategyId(),
        title,
        body,
        style: form.style,
        risk: form.risk,
        authorName,
        picks,
        totalBudgetRub,
        allocations,
        rulesNote: form.rulesNote.trim() || undefined,
        forkedFromTemplateId: forkTemplateId ?? undefined,
        createdAt: now,
        updatedAt: now,
      };
      await persistUserStrategies([created, ...userStrategies]);
      setScreenTab('workshop');
    }
    closeEditor();
  };

  const confirmDeleteCustom = (s: UserCustomStrategy) => {
    Alert.alert('Удалить стратегию?', `«${s.title}» будет удалена с устройства.`, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () => void persistUserStrategies(userStrategies.filter((x) => x.id !== s.id)),
      },
    ]);
  };

  const templateTitleById = useMemo(() => {
    const m: Record<string, string> = {};
    for (const t of STRATEGY_TEMPLATES_RF) m[t.id] = t.title;
    return m;
  }, []);

  const composeCustomCopyText = (s: UserCustomStrategy) => {
    const forkLine =
      s.forkedFromTemplateId && templateTitleById[s.forkedFromTemplateId]
        ? `Основано на шаблоне: «${templateTitleById[s.forkedFromTemplateId]}»`
        : null;
    const lines: string[] = [s.title];
    if (forkLine) lines.push(forkLine);
    lines.push(
      `Автор: ${s.authorName}`,
      riskTierLabel(s.risk),
      `Стиль: ${styleLabel(s.style)}`,
      `Оценка объёма (₽-экв. по курсу): ${formatMoney(s.totalBudgetRub, 'RUB')}`,
      `Позиции: ${s.allocations.map((a) => `${a.symbol} ${a.quantity} шт. (${a.market})`).join(', ')}`,
      '',
      s.body,
      '',
      `Тикеры: ${s.picks.map((p) => p.symbol).join(', ')}`
    );
    if (s.rulesNote) lines.push('', `Дисциплина / ребаланс: ${s.rulesNote}`);
    lines.push('', `Создано в приложении · ${formatUpdateTime(s.updatedAt)}`);
    return lines.join('\n');
  };

  const copyCustomStrategy = async (s: UserCustomStrategy) => {
    const id = `custom_${s.id}`;
    await copyStrategy(id, s.title, composeCustomCopyText(s));
  };

  const riskSegOptions: UserStrategyRiskTier[] = ['low', 'moderate', 'high', 'very_high'];

  const prependActiveStrategy = (inst: ActiveStrategyInstance) => {
    setActiveStrategies((prev) => {
      const next = [inst, ...prev];
      void saveActiveStrategies(next);
      return next;
    });
  };

  const removeActiveById = (id: string) => {
    setActiveStrategies((prev) => {
      const next = prev.filter((x) => x.id !== id);
      void saveActiveStrategies(next);
      return next;
    });
  };

  const openActivateUser = (s: UserCustomStrategy) => {
    setActivateTarget({ kind: 'user', strategy: s });
    setActivateQuantities(s.allocations.map((a) => (a.quantity > 0 ? a.quantity : 1)));
    setActivateOpen(true);
  };

  const openActivateTemplate = (t: StrategyTemplateDef) => {
    setActivateTarget({ kind: 'template', template: t });
    setActivateQuantities(t.picks.map((p) => templatePickQuantity(p)));
    setActivateOpen(true);
  };

  const closeActivate = () => {
    setActivateOpen(false);
    setActivateTarget(null);
    setActivateBusy(false);
  };

  const activatePreview = useMemo(() => {
    if (!activateOpen || !activateTarget) return null;
    const picks = activateTarget.kind === 'user' ? activateTarget.strategy.picks : activateTarget.template.picks;
    if (activateQuantities.length !== picks.length) return null;
    const lines = picks.map((p, i) => ({
      symbol: p.symbol,
      label: p.label,
      market: activateTarget.kind === 'user' ? (p as StrategyPick).market : ('moex' as Market),
      quantity: activateQuantities[i] ?? 1,
    }));
    return computeStrategyExecutionFromQuantities(lines, lastPrices);
  }, [activateOpen, activateTarget, activateQuantities, lastPrices]);

  const confirmActivateExecution = () => {
    if (!activateTarget || activateBusy) return;
    void (async () => {
      setActivateBusy(true);
      try {
        await refreshLastPrices();
        const picks = activateTarget.kind === 'user' ? activateTarget.strategy.picks : activateTarget.template.picks;
        const title = activateTarget.kind === 'user' ? activateTarget.strategy.title : activateTarget.template.title;
        const sourceId =
          activateTarget.kind === 'user' ? activateTarget.strategy.id : `t_${activateTarget.template.id}`;
        const sourceKind = activateTarget.kind === 'user' ? 'user' : 'template';
        if (activateQuantities.length !== picks.length) {
          Alert.alert('Количество', 'Задайте количество для каждой бумаги.');
          return;
        }
        const lines = picks.map((p, i) => ({
          symbol: p.symbol,
          label: p.label,
          market: activateTarget.kind === 'user' ? (p as StrategyPick).market : ('moex' as Market),
          quantity: activateQuantities[i] ?? 1,
        }));
        const comp = computeStrategyExecutionFromQuantities(lines, lastPrices);
        if (!comp.ok) {
          Alert.alert('Расчёт', comp.error);
          return;
        }
        const afford = simulateBuyAffordability(comp.legs, rub, usd, usdtCrypto);
        if (!afford.ok) {
          Alert.alert('Недостаточно средств', `${afford.error} Измените количества или пополните счёт.`);
          return;
        }
        const rate = usdRub && usdRub > 0 ? usdRub : 0;
        let spentRubEquiv = 0;
        for (const l of comp.legs) {
          const n = l.grossRub + l.commission;
          if (l.settlement === 'RUB') spentRubEquiv += n;
          else if (rate > 0) spentRubEquiv += n * rate;
        }
        spentRubEquiv = roundMoney(spentRubEquiv, 2);
        Alert.alert(
          'Активировать стратегию?',
          `Купить пакет из ${comp.legs.length} позиций по текущим ценам? Оценка объёма в ₽-экв.: ${formatMoney(spentRubEquiv, 'RUB')}.`,
          [
            { text: 'Отмена', style: 'cancel' },
            {
              text: 'Да, купить',
              onPress: () => {
                void (async () => {
                  setActivateBusy(true);
                  try {
                    await refreshLastPrices();
                    const comp2 = computeStrategyExecutionFromQuantities(lines, lastPrices);
                    if (!comp2.ok) {
                      Alert.alert('Ошибка', comp2.error);
                      return;
                    }
                    const afford2 = simulateBuyAffordability(comp2.legs, rub, usd, usdtCrypto);
                    if (!afford2.ok) {
                      Alert.alert('Недостаточно средств', afford2.error);
                      return;
                    }
                    for (const leg of comp2.legs) {
                      const res = executeTrade({
                        side: 'buy',
                        market: leg.market,
                        symbol: leg.symbol,
                        displaySymbol: leg.displaySymbol,
                        name: leg.name,
                        quantity: leg.quantity,
                        executedPrice: leg.executedPrice,
                        orderMode: 'market',
                      });
                      if (!res.ok) {
                        Alert.alert('Сделка', res.error);
                        return;
                      }
                    }
                    let spentRubEquiv2 = 0;
                    for (const l of comp2.legs) {
                      const n = l.grossRub + l.commission;
                      if (l.settlement === 'RUB') spentRubEquiv2 += n;
                      else if (rate > 0) spentRubEquiv2 += n * rate;
                    }
                    spentRubEquiv2 = roundMoney(spentRubEquiv2, 2);
                    const inst: ActiveStrategyInstance = {
                      id: newActiveStrategyId(),
                      sourceId,
                      sourceKind,
                      title,
                      activatedAt: new Date().toISOString(),
                      totalSpentRub: spentRubEquiv2,
                      legs: comp2.legs.map((l) => ({
                        symbol: l.symbol,
                        market: l.market,
                        quantity: l.quantity,
                        price: l.executedPrice,
                        grossRub: l.grossRub,
                      })),
                    };
                    prependActiveStrategy(inst);
                    closeActivate();
                    setScreenTab('active');
                    Alert.alert('Готово', 'Стратегия активирована, бумаги куплены по рынку.');
                  } finally {
                    setActivateBusy(false);
                  }
                })();
              },
            },
          ]
        );
      } finally {
        setActivateBusy(false);
      }
    })();
  };

  const removeActiveOnly = (inst: ActiveStrategyInstance) => {
    Alert.alert('Снять стратегию?', 'Позиции в портфеле останутся — отключается только учёт «активной стратегии».', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Снять',
        onPress: () => void removeActiveById(inst.id),
      },
    ]);
  };

  const sellActivePack = (inst: ActiveStrategyInstance) => {
    Alert.alert(
      'Продать пакет',
      'Будут отправлены рыночные заявки на продажу по объёму из стратегии (не больше текущего остатка по бумаге).',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Продать',
          onPress: () => {
            void (async () => {
              await refreshLastPrices();
              for (const leg of inst.legs) {
                const m = leg.market ?? 'moex';
                const key = holdingKey(m, leg.symbol);
                const h = holdings.find((x) => x.key === key);
                const px = lastPrices[key] ?? leg.price;
                if (!h || h.quantity <= 0 || !Number.isFinite(px) || px <= 0) continue;
                const qty = Math.min(leg.quantity, h.quantity);
                if (qty <= 0) continue;
                const res = executeTrade({
                  side: 'sell',
                  market: m,
                  symbol: leg.symbol,
                  displaySymbol: leg.symbol,
                  name: h.name,
                  quantity: qty,
                  executedPrice: px,
                  orderMode: 'market',
                });
                if (!res.ok) {
                  Alert.alert('Продажа', `${leg.symbol}: ${res.error}`);
                  return;
                }
              }
              await removeActiveById(inst.id);
              Alert.alert('Готово', 'Заявки на продажу отправлены, стратегия снята со списка активных.');
            })();
          },
        },
      ]
    );
  };

  const workshopEmpty =
    favoriteTemplates.length === 0 && userStrategies.length === 0 && favoriteRecIds.length === 0;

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
    if (editorOpen || activateOpen || instrumentPickerOpen) {
      setFabOpen(false);
      Animated.spring(fabExpand, { toValue: 0, useNativeDriver: true, friction: 9 }).start();
    }
  }, [editorOpen, activateOpen, instrumentPickerOpen, fabExpand]);

  const fabRotate = fabExpand.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] });
  const fabSubOpacity = fabExpand.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0, 1] });
  const fabSubLift = fabExpand.interpolate({ inputRange: [0, 1], outputRange: [44, 0] });
  const fabSubScale = fabExpand.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] });

  const fabNewStrategy = useCallback(() => {
    closeFab();
    setScreenTab('workshop');
    openCreateEditor();
  }, [closeFab]);

  const fabGoWorkshop = useCallback(() => {
    closeFab();
    setScreenTab('workshop');
  }, [closeFab]);

  const fabGoIdeas = useCallback(() => {
    closeFab();
    setScreenTab('ideas');
  }, [closeFab]);

  const fabGoActive = useCallback(() => {
    closeFab();
    setScreenTab('active');
  }, [closeFab]);

  const fabOpenGlossary = useCallback(() => {
    closeFab();
    setGlossaryOpen(true);
  }, [closeFab]);

  const showStrategyFab = !editorOpen && !activateOpen && !instrumentPickerOpen;

  return (
    <>
      <View style={styles.root}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: 12,
            paddingBottom: showStrategyFab ? 108 : 32,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        removeClippedSubviews
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.blue} />}
      >
        <View style={{ marginBottom: tokens.space.lg }}>
          <Text style={styles.quickLinkTitle}>Связь с портфелем</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickLinkScroll}>
            <Pressable
              style={styles.quickLinkChip}
              onPress={() => nav.navigate('MainTabs', { screen: 'Finances' })}
              accessibilityRole="button"
              accessibilityLabel="Открыть портфель"
            >
              <Ionicons name="briefcase-outline" size={17} color={colors.blue} />
              <Text style={styles.quickLinkChipText}>Портфель</Text>
            </Pressable>
            <Pressable
              style={styles.quickLinkChip}
              onPress={() => nav.navigate('CompareInstruments', { market: 'moex' })}
              accessibilityRole="button"
              accessibilityLabel="Сравнение тикеров MOEX"
            >
              <Ionicons name="git-compare-outline" size={17} color={colors.blue} />
              <Text style={styles.quickLinkChipText}>Сравнение MOEX</Text>
            </Pressable>
            <Pressable
              style={styles.quickLinkChip}
              onPress={() => nav.navigate('Analytics')}
              accessibilityRole="button"
              accessibilityLabel="Аналитика"
            >
              <Ionicons name="bar-chart-outline" size={17} color={colors.blue} />
              <Text style={styles.quickLinkChipText}>Аналитика</Text>
            </Pressable>
            <Pressable
              style={styles.quickLinkChip}
              onPress={() => nav.navigate('MainTabs', { screen: 'Instruments' })}
              accessibilityRole="button"
              accessibilityLabel="Вкладка рынок"
            >
              <Ionicons name="stats-chart-outline" size={17} color={colors.blue} />
              <Text style={styles.quickLinkChipText}>Рынок</Text>
            </Pressable>
          </ScrollView>
        </View>
        {screenTab === 'ideas' ? (
          <>
            <HintsSurfaceText style={styles.hint}>
              Рынок РФ. Нажмите на карточку стратегии — откроется расчёт суммы и состав. Котировки подтягиваются при
              открытии экрана и при потягивании вниз.
            </HintsSurfaceText>

            <View style={styles.blockCard}>
              <Text style={styles.blockTitle}>Рекомендации крупных трейдеров</Text>
              <Text style={styles.subHint}>
                Подборка дня меняется каждый календарный день. Полный список — в отдельном окне. Звезда — в избранное
                (см. «Мастерская»). Актуальность по времени последнего обновления: {timeStr}.
              </Text>
              {dailyRecs.map((r, idx) => (
                <View key={r.id} style={[styles.recommendationRow, idx === 0 && styles.rowFirst]}>
                  <InstrumentTapSurface
                    style={styles.recommendationRowMain}
                    rippleColor={rowRipple}
                    onShortPress={() => setDetailRec(r)}
                    onHoldMenu={() =>
                      openJournalTextMenu({
                        title: r.title,
                        subtitle: `Автор: ${r.author}`,
                        body: [r.summary, '', r.detail].join('\n'),
                        sourceLabel: 'Стратегия · рекомендация трейдера',
                      })
                    }
                  >
                    <Text style={styles.recommendationTitle}>{r.title}</Text>
                    <Text style={styles.recommendationMeta}>Автор: {r.author}</Text>
                    <Text style={styles.recommendationSummary} numberOfLines={3}>
                      {r.summary}
                    </Text>
                    <Text style={styles.recommendationMeta}>Короткое нажатие — полностью · удержание — в ежедневник</Text>
                  </InstrumentTapSurface>
                  <Pressable
                    style={styles.recommendationFavBtn}
                    onPress={() => void toggleFavoriteRec(r.id)}
                    accessibilityLabel={favoriteRecIds.includes(r.id) ? 'Убрать из избранного' : 'В избранное'}
                  >
                    <Ionicons
                      name={favoriteRecIds.includes(r.id) ? 'star' : 'star-outline'}
                      size={22}
                      color={favoriteRecIds.includes(r.id) ? colors.blue : colors.muted}
                    />
                  </Pressable>
                </View>
              ))}
              <Pressable style={styles.moreBtn} onPress={() => setAllRecModal(true)}>
                <Text style={styles.moreBtnText}>Все рекомендации ({totalRecs})</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.blue} />
              </Pressable>
            </View>

            <View style={styles.blockCard}>
              <Text style={styles.blockTitle}>Стратегии для копирования</Text>
              <Text style={styles.subHint}>
                Без процентов и котировок в тексте — только идея и пример бумаг. Выберите стиль для пояснения к горизонту
                (он подставится в «Редактировать»). Избранное сохраняется и отображается во вкладке «Мастерская».
              </Text>
              <View style={styles.segRow}>
                <FilterChip
                  label="Скальп"
                  variant="segmentInvert"
                  selected={strategyStyle === 'scalp'}
                  onPress={() => setStrategyStyle('scalp')}
                />
                <FilterChip
                  label="Свинг"
                  variant="segmentInvert"
                  selected={strategyStyle === 'swing'}
                  onPress={() => setStrategyStyle('swing')}
                />
                <FilterChip
                  label="Консервативная"
                  variant="segmentInvert"
                  selected={strategyStyle === 'defensive'}
                  onPress={() => setStrategyStyle('defensive')}
                />
              </View>
              {orderedStrategyTemplates.map((s) => {
                const est = templateEstimates.get(s.id);
                return (
                <View key={s.id} style={styles.strategyCard}>
                  <InstrumentTapSurface
                    style={styles.strategyCardBodyPress}
                    rippleColor={rowRipple}
                    onShortPress={() => {
                      const base = STRATEGY_TEMPLATES_RF.find((x) => x.id === s.id);
                      if (base) setStrategyDetail({ kind: 'template', template: base });
                    }}
                    onHoldMenu={() =>
                      openJournalTextMenu({
                        title: s.title,
                        subtitle: `${s.author} · ${s.risk}`,
                        body: [
                          s.text,
                          '',
                          `Пример: ${s.picks.map((p) => `${p.symbol} ${templatePickQuantity(p)} шт.`).join(', ')}`,
                        ].join('\n'),
                        sourceLabel: 'Стратегия · шаблон из каталога',
                      })
                    }
                  >
                    <View style={styles.strategyHeadRow}>
                      <View style={{ flex: 1, paddingRight: 36 }}>
                        <Text style={styles.strategyTitle}>{s.title}</Text>
                        <Text style={styles.strategyRisk}>
                          {s.author} · {s.risk}
                        </Text>
                        <Text style={[styles.recommendationMeta, { marginTop: 6 }]}>
                          {est?.ok
                            ? `Нужно ~${formatMoney(est.rub, 'RUB')} по количествам из шаблона (оценка)`
                            : est?.err?.includes('Нет котировки')
                              ? 'Котировки загружаются — обновите экран'
                              : est?.err ?? '—'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.strategyList} numberOfLines={4}>
                      {s.text}
                    </Text>
                    <Text style={[styles.subHint, { marginTop: 6 }]}>
                      Пример: {s.picks.map((p) => `${p.symbol} ${templatePickQuantity(p)} шт.`).join(', ')}
                    </Text>
                  </InstrumentTapSurface>
                  <Pressable
                    style={styles.strategyFavCorner}
                    onPress={() => void toggleFavoriteStrategy(s.id)}
                    accessibilityLabel={
                      favoriteStrategyIds.includes(s.id) ? 'Убрать из избранного' : 'В избранное'
                    }
                    hitSlop={8}
                  >
                    <Ionicons
                      name={favoriteStrategyIds.includes(s.id) ? 'star' : 'star-outline'}
                      size={26}
                      color={favoriteStrategyIds.includes(s.id) ? colors.blue : colors.muted}
                    />
                  </Pressable>
                  <View style={styles.strategyActivateRow}>
                    <StrategyIconAction
                      icon="rocket-outline"
                      label="Активировать"
                      variant="activate"
                      onPress={() => {
                        const base = STRATEGY_TEMPLATES_RF.find((x) => x.id === s.id);
                        if (base) openActivateTemplate(base);
                      }}
                    />
                  </View>
                  <View style={styles.strategyIconActionsRow}>
                    <StrategyIconAction
                      icon="open-outline"
                      label="Тикер"
                      variant="secondary"
                      onPress={() => applyStrategy(s.title, s.picks)}
                    />
                    <StrategyIconAction
                      icon="copy-outline"
                      label={copiedStrategyId === s.id ? 'Скопир.' : 'Копия'}
                      variant="secondary"
                      onPress={() => void copyStrategy(s.id, s.title, s.text)}
                    />
                    <StrategyIconAction
                      icon="create-outline"
                      label="Правка"
                      variant="secondary"
                      onPress={() => {
                        const base = STRATEGY_TEMPLATES_RF.find((x) => x.id === s.id);
                        if (base) openForkTemplateEditor(base, strategyStyle);
                      }}
                    />
                  </View>
                  <Text style={styles.recommendationMeta}>Обновлено по времени: {timeStr}</Text>
                </View>
              );
              })}
            </View>
          </>
        ) : screenTab === 'workshop' ? (
          <>
            <HintsSurfaceText style={styles.hint}>
              Избранные рекомендации, шаблоны из каталога и ваши стратегии. Нажмите карточку — подробности и расчёт суммы.
              Потяните вниз для обновления котировок.
            </HintsSurfaceText>

            <Text style={styles.fieldLabel}>Поиск по названию</Text>
            <TextInput
              style={styles.textInput}
              value={mineSearchQuery}
              onChangeText={setMineSearchQuery}
              placeholder="Введите название — список ниже отфильтруется"
              placeholderTextColor={colors.muted}
            />
            {userStrategies.length > 0 && mineSearchQuery.trim() && filteredUserStrategies.length === 0 ? (
              <Text style={[styles.subHint, { marginTop: 8 }]}>Ничего не найдено — проверьте написание или сбросьте поиск.</Text>
            ) : null}

            <Pressable style={styles.createPrimaryBtn} onPress={openCreateEditor} accessibilityRole="button">
              <Ionicons name="add-circle-outline" size={22} color="#fff" />
              <Text style={styles.createPrimaryBtnText}>Создать свою стратегию</Text>
            </Pressable>

            {workshopEmpty ? (
              <View style={[styles.blockCard, styles.emptyMine]}>
                <Ionicons name="folder-open-outline" size={40} color={colors.muted} />
                <Text style={[styles.emptyMineText, { marginTop: 12 }]}>
                  Пока пусто: добавьте рекомендацию или шаблон в избранное на вкладке «Идеи» или создайте свою стратегию
                  кнопкой выше.
                </Text>
              </View>
            ) : null}

            {favoriteRecItems.length > 0 ? (
              <View style={styles.blockCard}>
                <Text style={styles.sectionLabel}>Избранные рекомендации</Text>
                {favoriteRecItems.map((r, idx) => (
                  <View key={r.id} style={[styles.recommendationRow, idx === 0 && styles.rowFirst]}>
                    <InstrumentTapSurface
                      style={styles.recommendationRowMain}
                      rippleColor={rowRipple}
                      onShortPress={() => setDetailRec(r)}
                      onHoldMenu={() =>
                        openJournalTextMenu({
                          title: r.title,
                          subtitle: `Автор: ${r.author}`,
                          body: [r.summary, '', r.detail].join('\n'),
                          sourceLabel: 'Стратегия · рекомендация трейдера',
                        })
                      }
                    >
                      <Text style={styles.recommendationTitle}>{r.title}</Text>
                      <Text style={styles.recommendationMeta}>Автор: {r.author}</Text>
                      <Text style={styles.recommendationSummary} numberOfLines={2}>
                        {r.summary}
                      </Text>
                    </InstrumentTapSurface>
                    <Pressable
                      style={styles.recommendationFavBtn}
                      onPress={() => void toggleFavoriteRec(r.id)}
                      accessibilityLabel="Убрать из избранного"
                    >
                      <Ionicons name="star" size={22} color={colors.blue} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}

            {favoriteTemplates.length > 0 ? (
              <View style={styles.blockCard}>
                <Text style={styles.sectionLabel}>Избранное из каталога</Text>
                {favoriteTemplates.map((s) => {
                  const est = templateEstimates.get(s.id);
                  return (
                  <View key={s.id} style={styles.strategyCard}>
                    <InstrumentTapSurface
                      style={styles.strategyCardBodyPress}
                      rippleColor={rowRipple}
                      onShortPress={() => setStrategyDetail({ kind: 'template', template: s })}
                      onHoldMenu={() =>
                        openJournalTextMenu({
                          title: s.title,
                          subtitle: `${s.author} · ${s.risk}`,
                          body: [
                            s.body,
                            '',
                            `Пример: ${s.picks.map((p) => `${p.symbol} ${templatePickQuantity(p)} шт.`).join(', ')}`,
                          ].join('\n'),
                          sourceLabel: 'Стратегия · шаблон из каталога',
                        })
                      }
                    >
                      <View style={styles.strategyHeadRow}>
                        <View style={{ flex: 1, paddingRight: 36 }}>
                          <Text style={styles.strategyTitle}>{s.title}</Text>
                          <Text style={styles.strategyRisk}>
                            {s.author} · {s.risk}
                          </Text>
                          <Text style={[styles.recommendationMeta, { marginTop: 6 }]}>
                            {est?.ok
                              ? `Нужно ~${formatMoney(est.rub, 'RUB')} по количествам из шаблона (оценка)`
                              : est?.err?.includes('Нет котировки')
                                ? 'Котировки загружаются — обновите экран'
                                : est?.err ?? '—'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.strategyList} numberOfLines={4}>
                        {s.body}
                      </Text>
                      <Text style={[styles.subHint, { marginTop: 6 }]}>
                        Пример: {s.picks.map((p) => `${p.symbol} ${templatePickQuantity(p)} шт.`).join(', ')}
                      </Text>
                    </InstrumentTapSurface>
                    <Pressable
                      style={styles.strategyFavCorner}
                      onPress={() => void toggleFavoriteStrategy(s.id)}
                      accessibilityLabel="Убрать из избранного"
                      hitSlop={8}
                    >
                      <Ionicons name="star" size={26} color={colors.blue} />
                    </Pressable>
                    <View style={styles.strategyActivateRow}>
                      <StrategyIconAction
                        icon="rocket-outline"
                        label="Активировать"
                        variant="activate"
                        onPress={() => openActivateTemplate(s)}
                      />
                    </View>
                    <View style={styles.strategyIconActionsRow}>
                      <StrategyIconAction
                        icon="open-outline"
                        label="Тикер"
                        variant="secondary"
                        onPress={() => applyStrategy(s.title, s.picks)}
                      />
                      <StrategyIconAction
                        icon="copy-outline"
                        label={copiedStrategyId === s.id ? 'Скопир.' : 'Копия'}
                        variant="secondary"
                        onPress={() => void copyStrategy(s.id, s.title, s.body)}
                      />
                      <StrategyIconAction
                        icon="create-outline"
                        label="Правка"
                        variant="secondary"
                        onPress={() => openForkTemplateEditor(s, 'swing')}
                      />
                    </View>
                  </View>
                );
                })}
              </View>
            ) : null}

            {userStrategies.length > 0 ? (
              <View style={styles.blockCard}>
                <Text style={styles.sectionLabel}>Созданные вами</Text>
                {filteredUserStrategies.map((s) => {
                  const est = userStrategyEstimates.get(s.id);
                  return (
                  <View key={s.id} style={styles.strategyCard}>
                    <InstrumentTapSurface
                      style={styles.strategyCardBodyPress}
                      rippleColor={rowRipple}
                      onShortPress={() => setStrategyDetail({ kind: 'user', strategy: s })}
                      onHoldMenu={() => {
                        const full = composeCustomCopyText(s);
                        const body = full.startsWith(`${s.title}\n`) ? full.slice(s.title.length + 1) : full;
                        openJournalTextMenu({
                          title: s.title,
                          subtitle: `${s.authorName} · ${riskTierLabel(s.risk)}`,
                          body,
                          sourceLabel: 'Стратегия · моя стратегия',
                        });
                      }}
                    >
                      <View style={styles.strategyHeadRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.strategyTitle}>{s.title}</Text>
                          <Text style={styles.strategyRisk}>
                            {s.authorName} · {riskTierLabel(s.risk)} · {styleLabel(s.style)}
                          </Text>
                          <Text style={[styles.recommendationMeta, { marginTop: 6 }]}>
                            {est?.ok
                              ? `Нужно ~${formatMoney(est.rub, 'RUB')} по текущим количествам (оценка)`
                              : est?.err?.includes('Нет котировки')
                                ? 'Котировки загружаются — обновите экран'
                                : est?.err ?? '—'}
                          </Text>
                          {s.forkedFromTemplateId && templateTitleById[s.forkedFromTemplateId] ? (
                            <Text style={[styles.recommendationMeta, { marginTop: 4 }]}>
                              Основано на: «{templateTitleById[s.forkedFromTemplateId]}»
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      <Text style={styles.strategyList} numberOfLines={4}>
                        {s.body}
                      </Text>
                      {s.rulesNote ? (
                        <Text style={[styles.subHint, { marginTop: 6 }]}>Дисциплина: {s.rulesNote}</Text>
                      ) : null}
                      <Text style={[styles.subHint, { marginTop: 6 }]}>
                        Сохранённая оценка: {formatMoney(s.totalBudgetRub, 'RUB')} · количества:{' '}
                        {s.allocations.map((a) => `${a.symbol} ${a.quantity} шт.`).join(', ')}
                      </Text>
                      <Text style={[styles.subHint, { marginTop: 4 }]}>
                        Рынки: {s.picks.map((p) => `${p.symbol} (${MARKET_TAB_LABEL[p.market]})`).join(', ')}
                      </Text>
                    </InstrumentTapSurface>
                    <View style={styles.strategyActivateRow}>
                      <StrategyIconAction
                        icon="rocket-outline"
                        label="Активировать"
                        variant="activate"
                        onPress={() => openActivateUser(s)}
                      />
                    </View>
                    <View style={styles.strategyIconActionsRow}>
                      <StrategyIconAction
                        icon="open-outline"
                        label="Тикер"
                        variant="secondary"
                        onPress={() => applyStrategy(s.title, s.picks)}
                      />
                      <StrategyIconAction
                        icon="copy-outline"
                        label={copiedStrategyId === `custom_${s.id}` ? 'Скопир.' : 'Копия'}
                        variant="secondary"
                        onPress={() => void copyCustomStrategy(s)}
                      />
                      <StrategyIconAction
                        icon="create-outline"
                        label="Правка"
                        variant="secondary"
                        onPress={() => openEditEditor(s)}
                      />
                      <StrategyIconAction
                        icon="trash-outline"
                        label="Удалить"
                        variant="danger"
                        onPress={() => confirmDeleteCustom(s)}
                      />
                    </View>
                  </View>
                );
                })}
              </View>
            ) : null}
          </>
        ) : (
          <>
            <HintsSurfaceText style={styles.hint}>
              Активные стратегии — пакеты, которые вы подтвердили. Нажмите карточку, чтобы увидеть состав и суммы. Здесь
              же можно снять учёт или продать пакет.
            </HintsSurfaceText>
            <Text style={[styles.subHint, { marginBottom: 8 }]}>
              Свободно на счёте: {formatMoney(rub, 'RUB')}
            </Text>
            {activeStrategies.length === 0 ? (
              <View style={[styles.blockCard, styles.emptyMine]}>
                <Ionicons name="rocket-outline" size={40} color={colors.muted} />
                <Text style={[styles.emptyMineText, { marginTop: 12 }]}>
                  Нет активных стратегий. На вкладке «Мастерская» или «Идеи» нажмите «Активировать» и подтвердите покупку
                  пакета.
                </Text>
              </View>
            ) : (
              <View style={styles.blockCard}>
                <Text style={styles.blockTitle}>Активные пакеты</Text>
                {activeStrategies.map((inst) => (
                  <View key={inst.id} style={styles.strategyCard}>
                    <InstrumentTapSurface
                      style={styles.strategyCardBodyPress}
                      rippleColor={rowRipple}
                      onShortPress={() => setStrategyDetail({ kind: 'active', inst })}
                      onHoldMenu={() =>
                        openJournalTextMenu({
                          title: inst.title,
                          subtitle: `Активирована ${new Date(inst.activatedAt).toLocaleString('ru-RU')}`,
                          body: [
                            `Списано при активации: ${formatMoney(inst.totalSpentRub, 'RUB')}`,
                            '',
                            'Позиции:',
                            inst.legs
                              .map(
                                (l) =>
                                  `${l.symbol} (${MARKET_TAB_LABEL[l.market]}): ${l.quantity.toFixed(4)} шт. · ~${l.price.toFixed(4)}`
                              )
                              .join('\n'),
                          ].join('\n'),
                          sourceLabel: 'Стратегия · активный пакет',
                        })
                      }
                    >
                      <View style={styles.strategyHeadRow}>
                        <Text style={[styles.strategyTitle, { flex: 1 }]}>{inst.title}</Text>
                      </View>
                      <Text style={styles.recommendationMeta}>
                        Активирована: {new Date(inst.activatedAt).toLocaleString('ru-RU')} · списано{' '}
                        {formatMoney(inst.totalSpentRub, 'RUB')}
                      </Text>
                      <Text style={[styles.subHint, { marginTop: 6 }]}>
                        Позиции:{' '}
                        {inst.legs.map((l) => `${l.symbol} ${l.quantity.toFixed(2)} шт.`).join(' · ')}
                      </Text>
                    </InstrumentTapSurface>
                    <View style={styles.strategyActivateRow}>
                      <StrategyIconAction
                        icon="cash-outline"
                        label="Продать пакет"
                        variant="activate"
                        onPress={() => sellActivePack(inst)}
                      />
                    </View>
                    <View style={styles.strategyIconActionsRow}>
                      <StrategyIconAction
                        icon="close-circle-outline"
                        label="Снять"
                        variant="secondary"
                        onPress={() => removeActiveOnly(inst)}
                      />
                    </View>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {showStrategyFab ? (
        <>
          {fabOpen ? <Pressable style={styles.fabBackdrop} onPress={closeFab} /> : null}
          <View style={styles.fabWrap} pointerEvents="box-none">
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
              <Pressable style={styles.fabSubBtn} onPress={fabOpenGlossary} accessibilityLabel="Глоссарий терминов">
                <Ionicons name="book-outline" size={22} color={colors.blue} />
                <Text style={styles.fabSubLabel}>Глоссарий терминов</Text>
              </Pressable>
              <Pressable style={styles.fabSubBtn} onPress={fabNewStrategy}>
                <Ionicons name="create-outline" size={22} color={colors.blue} />
                <Text style={styles.fabSubLabel}>Новая стратегия</Text>
              </Pressable>
              <Pressable style={styles.fabSubBtn} onPress={fabGoWorkshop}>
                <Ionicons name="construct-outline" size={22} color={colors.blue} />
                <Text style={styles.fabSubLabel}>Мастерская</Text>
              </Pressable>
              <Pressable style={styles.fabSubBtn} onPress={fabGoIdeas}>
                <Ionicons name="bulb-outline" size={22} color={colors.blue} />
                <Text style={styles.fabSubLabel}>Идеи</Text>
              </Pressable>
              <Pressable style={styles.fabSubBtn} onPress={fabGoActive}>
                <Ionicons name="rocket-outline" size={22} color={colors.blue} />
                <Text style={styles.fabSubLabel}>Используемые</Text>
              </Pressable>
            </Animated.View>
            <Animated.View style={{ transform: [{ rotate: fabRotate }] }}>
              <Pressable style={styles.fabMainBtn} onPress={toggleFab} accessibilityRole="button">
                <Ionicons name="add" size={30} color="#fff" />
              </Pressable>
            </Animated.View>
          </View>
        </>
      ) : null}
      </View>

      <Modal visible={allRecModal} transparent animationType="slide" onRequestClose={() => setAllRecModal(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setAllRecModal(false)}>
          <View
            style={[styles.modalSheet, { paddingBottom: 20 + insets.bottom }]}
            onStartShouldSetResponder={() => true}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Все рекомендации ({totalRecs})</Text>
              <Pressable onPress={() => setAllRecModal(false)} accessibilityLabel="Закрыть">
                <Ionicons name="close" size={28} color={colors.muted} />
              </Pressable>
            </View>
            <ScrollView
              style={[styles.modalScroll, { maxHeight: Math.max(240, windowHeight * 0.68) }]}
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
            >
              {TRADER_RECOMMENDATIONS.map((r, i) => (
                <View key={r.id} style={[styles.recommendationRow, i === 0 && styles.rowFirst]}>
                  <InstrumentTapSurface
                    style={styles.recommendationRowMain}
                    rippleColor={rowRipple}
                    onShortPress={() => setDetailRec(r)}
                    onHoldMenu={() =>
                      openJournalTextMenu({
                        title: r.title,
                        subtitle: `Автор: ${r.author}`,
                        body: [r.summary, '', r.detail].join('\n'),
                        sourceLabel: 'Стратегия · рекомендация трейдера',
                      })
                    }
                  >
                    <Text style={[styles.recommendationTitle, { marginBottom: 6 }]}>{r.title}</Text>
                    <Text style={[styles.recommendationMeta, { marginBottom: 8 }]}>Автор: {r.author}</Text>
                    <Text style={styles.recommendationSummary} numberOfLines={3}>
                      {r.summary}
                    </Text>
                    <Text style={styles.recommendationMeta}>Короткое нажатие — полностью · удержание — в ежедневник</Text>
                  </InstrumentTapSurface>
                  <Pressable
                    style={styles.recommendationFavBtn}
                    onPress={() => void toggleFavoriteRec(r.id)}
                    accessibilityLabel={favoriteRecIds.includes(r.id) ? 'Убрать из избранного' : 'В избранное'}
                  >
                    <Ionicons
                      name={favoriteRecIds.includes(r.id) ? 'star' : 'star-outline'}
                      size={22}
                      color={favoriteRecIds.includes(r.id) ? colors.blue : colors.muted}
                    />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      <Modal visible={detailRec != null} transparent animationType="fade" onRequestClose={() => setDetailRec(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setDetailRec(null)}>
          <Pressable style={[styles.modalSheet, { paddingBottom: 20 + insets.bottom }]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={2}>
                {detailRec?.title}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {detailRec ? (
                  <Pressable
                    onPress={() => void toggleFavoriteRec(detailRec.id)}
                    accessibilityLabel={
                      favoriteRecIds.includes(detailRec.id) ? 'Убрать из избранного' : 'В избранное'
                    }
                  >
                    <Ionicons
                      name={favoriteRecIds.includes(detailRec.id) ? 'star' : 'star-outline'}
                      size={26}
                      color={favoriteRecIds.includes(detailRec.id) ? colors.blue : colors.muted}
                    />
                  </Pressable>
                ) : null}
                <Pressable onPress={() => setDetailRec(null)} accessibilityLabel="Закрыть">
                  <Ionicons name="close" size={28} color={colors.muted} />
                </Pressable>
              </View>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {detailRec ? (
                <Text style={[styles.recommendationMeta, { marginBottom: 10 }]}>Автор: {detailRec.author}</Text>
              ) : null}
              <Text style={styles.modalBody}>{detailRec?.detail}</Text>
              <Text style={[styles.recommendationMeta, { marginTop: 12 }]}>Актуальность по времени: {timeStr}</Text>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={editorOpen} transparent animationType="slide" onRequestClose={closeEditor}>
        <Pressable style={styles.modalBackdrop} onPress={closeEditor}>
          <Pressable style={[styles.modalSheet, { paddingBottom: 20 + insets.bottom }]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingCustomId ? 'Редактирование' : forkTemplateId ? 'Своя версия шаблона' : 'Новая стратегия'}
              </Text>
              <Pressable onPress={closeEditor} accessibilityLabel="Закрыть">
                <Ionicons name="close" size={28} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={styles.subHint}>
              {forkTemplateId && !editingCustomId
                ? 'Шаблон каталога подставлен как основа: измените текст, риск, инструменты и сохраните — появится ваша копия в разделе «Мастерская». Цены и суммы считаются автоматически по рынку.'
                : 'Укажите название (по нему можно искать в списке), автора и инструменты с количеством. Сумму сделки система считает сама из котировок.'}
            </Text>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator style={{ maxHeight: '72%' }}>
              <Text style={styles.fieldLabel}>Название</Text>
              <TextInput
                style={styles.textInput}
                value={form.title}
                onChangeText={(title) => setForm((f) => ({ ...f, title }))}
                placeholder="Например: Дивидендный кластер весна"
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.fieldLabel}>Автор стратегии</Text>
              <TextInput
                style={styles.textInput}
                value={form.authorName}
                onChangeText={(authorName) => setForm((f) => ({ ...f, authorName }))}
                placeholder="Например: Вы или ник"
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.fieldLabel}>Описание и правила</Text>
              <TextInput
                style={[styles.textInput, styles.textInputMulti]}
                value={form.body}
                onChangeText={(body) => setForm((f) => ({ ...f, body }))}
                placeholder="Вход, выход, что делать при просадке…"
                placeholderTextColor={colors.muted}
                multiline
              />
              <Text style={styles.fieldLabel}>Горизонт / стиль</Text>
              <View style={styles.segRow}>
                {(['scalp', 'swing', 'defensive'] as const).map((st) => (
                  <FilterChip
                    key={st}
                    label={styleLabel(st)}
                    variant="segmentInvert"
                    selected={form.style === st}
                    onPress={() => setForm((f) => ({ ...f, style: st }))}
                  />
                ))}
              </View>
              <Text style={styles.fieldLabel}>Риск</Text>
              <View style={[styles.segRow, { marginBottom: 0 }]}>
                {riskSegOptions.map((r) => (
                  <FilterChip
                    key={r}
                    label={r === 'very_high' ? 'Очень высокий' : riskTierLabel(r).replace('Риск: ', '')}
                    variant="segmentInvert"
                    selected={form.risk === r}
                    onPress={() => setForm((f) => ({ ...f, risk: r }))}
                    numberOfLines={1}
                  />
                ))}
              </View>
              <Text style={styles.fieldLabel}>Инструменты и количество</Text>
              <Text style={[styles.subHint, { marginBottom: tokens.space.sm }]}>
                Цену и сумму по строке считает система. Измените количество — пересчёт сразу по последним котировкам.
              </Text>
              <View style={styles.pickListWrap}>
                {form.picks.length === 0 ? (
                  <Text style={styles.pickEmptyHint}>
                    Добавьте тикер MOEX вручную или нажмите «+» справа и выберите любой инструмент из рынков приложения.
                  </Text>
                ) : (
                  form.picks.map((p, i) => (
                    <View
                      key={`${p.market}-${p.symbol}-${i}`}
                      style={[styles.pickRow, i === form.picks.length - 1 ? styles.pickRowLast : null]}
                    >
                      <InstrumentTapSurface
                        style={styles.pickLeft}
                        rippleColor={rowRipple}
                        onShortPress={() =>
                          nav.navigate('Instrument', {
                            market: p.market,
                            symbol: p.symbol,
                            displaySymbol: p.symbol,
                            description: `Стратегия: ${form.title.trim() || 'Черновик'}`,
                          })
                        }
                        onHoldMenu={() => openPickInstrumentMenu(p)}
                      >
                        <Text style={styles.pickSymbolText}>{p.symbol}</Text>
                        <Text style={styles.pickLabelText} numberOfLines={1}>
                          {p.label} · {MARKET_TAB_LABEL[p.market]}
                        </Text>
                      </InstrumentTapSurface>
                      <TextInput
                        style={[styles.pickWeightInput, { width: 88 }]}
                        value={
                          form.quantities[i] != null ? String(form.quantities[i]) : ''
                        }
                        onChangeText={(t) => setQuantityAt(i, t)}
                        keyboardType="decimal-pad"
                        placeholder="шт."
                        placeholderTextColor={colors.muted}
                      />
                      <Pressable
                        style={styles.pickTrashBtn}
                        onPress={() => removePickAt(i)}
                        accessibilityLabel={`Удалить ${p.symbol}`}
                        accessibilityRole="button"
                      >
                        <Ionicons name="trash-outline" size={22} color={colors.muted} />
                      </Pressable>
                    </View>
                  ))
                )}
                <View style={[styles.addPickRow, form.picks.length > 0 ? styles.addPickRowWithSep : null]}>
                  <TextInput
                    style={styles.addPickInput}
                    value={tickerDraft}
                    onChangeText={setTickerDraft}
                    placeholder="Тикер MOEX"
                    placeholderTextColor={colors.muted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    onSubmitEditing={() => addPickFromDraft()}
                    returnKeyType="done"
                  />
                  <Pressable
                    style={styles.addPickBtn}
                    onPress={() => addPickFromDraft()}
                    accessibilityLabel="Добавить тикер MOEX"
                    accessibilityRole="button"
                  >
                    <Ionicons name="add-circle" size={28} color={colors.blue} />
                  </Pressable>
                  <Pressable
                    style={styles.addPickBtn}
                    onPress={() => {
                      setInstrumentPickerQuery('');
                      setInstrumentPickerOpen(true);
                    }}
                    accessibilityLabel="Каталог инструментов"
                    accessibilityRole="button"
                  >
                    <Ionicons name="albums-outline" size={28} color={colors.blue} />
                  </Pressable>
                </View>
              </View>
              {editorExecutionPreview && editorExecutionPreview.ok ? (
                <View style={{ marginTop: 10 }}>
                  <Text style={styles.fieldLabel}>Итог по текущим ценам</Text>
                  {editorExecutionPreview.legs.map((l) => (
                    <InstrumentTapSurface
                      key={`${l.market}-${l.symbol}`}
                      style={{ marginTop: 4 }}
                      rippleColor={rowRipple}
                      onShortPress={() =>
                        nav.navigate('Instrument', {
                          market: l.market,
                          symbol: l.symbol,
                          displaySymbol: l.displaySymbol,
                          description: mkDescInstrument(l.market, l.name, l.symbol),
                        })
                      }
                      onHoldMenu={() => openExecutionLegMenu(l, 'Стратегия · превью в редакторе')}
                    >
                      <Text style={styles.recommendationMeta}>
                        {l.symbol}: {l.quantity.toFixed(4)} шт. ×{' '}
                        {l.settlement === 'RUB'
                          ? `${l.executedPrice.toFixed(2)} ₽`
                          : `${l.executedPrice.toFixed(4)} $`}{' '}
                        → {l.settlement === 'RUB' ? formatMoney(l.grossRub + l.commission, 'RUB') : `${(l.grossRub + l.commission).toFixed(2)} $`}
                      </Text>
                    </InstrumentTapSurface>
                  ))}
                </View>
              ) : editorExecutionPreview && !editorExecutionPreview.ok ? (
                <Text style={[styles.subHint, { marginTop: 8 }]}>{editorExecutionPreview.error}</Text>
              ) : null}
              {form.picks.length > 0 ? (
                <Pressable style={styles.miniBtn} onPress={setOneShareEachInEditor}>
                  <Text style={styles.miniBtnText}>По 1 шт. в каждой позиции</Text>
                </Pressable>
              ) : null}
              <Text style={styles.fieldLabel}>Дисциплина и ребаланс (необязательно)</Text>
              <TextInput
                style={styles.textInput}
                value={form.rulesNote}
                onChangeText={(rulesNote) => setForm((f) => ({ ...f, rulesNote }))}
                placeholder="Например: пересмотр раз в месяц; стоп по портфелю −8%"
                placeholderTextColor={colors.muted}
              />
            </ScrollView>
            <View style={styles.editorFooter}>
              <Pressable style={styles.editorCancelBtn} onPress={closeEditor}>
                <Text style={styles.editorCancelBtnText}>Отмена</Text>
              </Pressable>
              <Pressable style={styles.editorSaveBtn} onPress={() => void saveCustomStrategy()}>
                <Text style={styles.editorSaveBtnText}>
                  {editingCustomId ? 'Сохранить' : forkTemplateId ? 'Сохранить копию' : 'Создать'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={activateOpen} transparent animationType="slide" onRequestClose={closeActivate}>
        <Pressable style={styles.modalBackdrop} onPress={closeActivate}>
          <Pressable style={[styles.modalSheet, { paddingBottom: 20 + insets.bottom }]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={2}>
                Активация: {activateTarget?.kind === 'user' ? activateTarget.strategy.title : activateTarget?.template.title}
              </Text>
              <Pressable onPress={closeActivate} accessibilityLabel="Закрыть">
                <Ionicons name="close" size={28} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={styles.subHint}>
              Задайте количество по каждой позиции. Цена и сумма считаются автоматически по последним котировкам; комиссия
              учитывается.
            </Text>
            <ScrollView style={{ maxHeight: 240 }} keyboardShouldPersistTaps="handled">
              {activateTarget &&
                (activateTarget.kind === 'user' ? activateTarget.strategy.picks : activateTarget.template.picks).map(
                  (p, i) => (
                    <View
                      key={`${activateTarget.kind === 'user' ? (p as StrategyPick).market : 'moex'}-${p.symbol}-${i}`}
                      style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 8 }}
                    >
                      <InstrumentTapSurface
                        style={{ flex: 1 }}
                        rippleColor={rowRipple}
                        onShortPress={() => {
                          const market = activateTarget.kind === 'user' ? (p as StrategyPick).market : 'moex';
                          const title =
                            activateTarget.kind === 'user'
                              ? activateTarget.strategy.title
                              : activateTarget.template.title;
                          nav.navigate('Instrument', {
                            market,
                            symbol: p.symbol,
                            displaySymbol: p.symbol,
                            description: `Активация: ${title}`,
                          });
                        }}
                        onHoldMenu={() =>
                          openActivatePickMenu(
                            activateTarget.kind === 'user'
                              ? (p as StrategyPick)
                              : { symbol: p.symbol, label: p.label, market: 'moex' as Market }
                          )
                        }
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: colors.text, fontWeight: '700' }}>{p.symbol}</Text>
                          <Text style={{ color: colors.muted, fontSize: 11, marginTop: 2 }}>
                            {activateTarget.kind === 'user'
                              ? MARKET_TAB_LABEL[(p as StrategyPick).market]
                              : 'Акции РФ'}
                          </Text>
                        </View>
                      </InstrumentTapSurface>
                      <TextInput
                        style={[styles.pickWeightInput, { flex: 0, width: 88 }]}
                        value={activateQuantities[i] != null ? String(activateQuantities[i]) : ''}
                        onChangeText={(t) => {
                          const n = parseFloat(t.replace(/\s/g, '').replace(',', '.'));
                          setActivateQuantities((w) => {
                            const next = [...w];
                            while (next.length <= i) next.push(1);
                            next[i] = Number.isFinite(n) && n > 0 ? n : 0.0001;
                            return next;
                          });
                        }}
                        keyboardType="decimal-pad"
                        placeholder="шт."
                        placeholderTextColor={colors.muted}
                      />
                    </View>
                  )
                )}
            </ScrollView>
            <Pressable
              style={[styles.miniBtn, { marginTop: 10 }]}
              onPress={() => {
                if (!activateTarget) return;
                if (activateTarget.kind === 'user') {
                  const s = activateTarget.strategy;
                  setActivateQuantities(s.picks.map((p) => allocationQtyForSymbol(s, p.symbol)));
                } else {
                  setActivateQuantities(activateTarget.template.picks.map((p) => templatePickQuantity(p)));
                }
              }}
            >
              <Text style={styles.miniBtnText}>Сбросить к количествам из стратегии</Text>
            </Pressable>
            {activatePreview && activatePreview.ok ? (
              <View style={{ marginTop: 12 }}>
                <Text style={styles.modalBody}>Списание по валютам счёта (оценка):</Text>
                {activatePreview.legs.map((l) => (
                  <InstrumentTapSurface
                    key={`${l.market}-${l.symbol}`}
                    style={{ marginTop: 4 }}
                    rippleColor={rowRipple}
                    onShortPress={() =>
                      nav.navigate('Instrument', {
                        market: l.market,
                        symbol: l.symbol,
                        displaySymbol: l.displaySymbol,
                        description: mkDescInstrument(l.market, l.name, l.symbol),
                      })
                    }
                    onHoldMenu={() => openExecutionLegMenu(l, 'Стратегия · превью активации')}
                  >
                    <Text style={styles.recommendationMeta}>
                      {l.symbol}: {l.quantity.toFixed(4)} шт. ×{' '}
                      {l.settlement === 'RUB'
                        ? `${l.executedPrice.toFixed(2)} ₽`
                        : `${l.executedPrice.toFixed(4)} $`}{' '}
                      →{' '}
                      {l.settlement === 'RUB'
                        ? formatMoney(l.grossRub + l.commission, 'RUB')
                        : `${(l.grossRub + l.commission).toFixed(2)} $`}
                    </Text>
                  </InstrumentTapSurface>
                ))}
              </View>
            ) : activatePreview && !activatePreview.ok ? (
              <Text style={[styles.subHint, { color: colors.muted, marginTop: 8 }]}>{activatePreview.error}</Text>
            ) : null}
            <View style={styles.editorFooter}>
              <Pressable style={styles.editorCancelBtn} onPress={closeActivate}>
                <Text style={styles.editorCancelBtnText}>Отмена</Text>
              </Pressable>
              <Pressable
                style={[styles.editorSaveBtn, activateBusy && { opacity: 0.6 }]}
                disabled={activateBusy}
                onPress={confirmActivateExecution}
              >
                <Text style={styles.editorSaveBtnText}>{activateBusy ? '…' : 'Проверить и купить'}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={instrumentPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setInstrumentPickerOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setInstrumentPickerOpen(false)}>
          <Pressable
            style={[styles.modalSheet, { paddingBottom: 20 + insets.bottom, maxHeight: '88%' }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Инструменты с рынков</Text>
              <Pressable onPress={() => setInstrumentPickerOpen(false)} accessibilityLabel="Закрыть">
                <Ionicons name="close" size={28} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={[styles.subHint, { marginBottom: 8 }]}>
              Выберите бумагу или продукт — цена подставится из котировок при сохранении и активации.
            </Text>
            <TextInput
              style={styles.textInput}
              value={instrumentPickerQuery}
              onChangeText={setInstrumentPickerQuery}
              placeholder="Поиск по названию, тикеру или рынку"
              placeholderTextColor={colors.muted}
            />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: 440 }}
              showsVerticalScrollIndicator
              removeClippedSubviews
              scrollEventThrottle={16}
            >
              {filteredInstrumentPicker.map((item) => (
                <InstrumentTapSurface
                  key={`${item.market}-${item.symbol}`}
                  style={{
                    paddingVertical: 12,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: colors.border,
                  }}
                  rippleColor={rowRipple}
                  onShortPress={() => addPickFromMarket(item)}
                  onHoldMenu={() => openMarketPresetMenu(item)}
                >
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{item.label}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>
                    {item.symbol} · {MARKET_TAB_LABEL[item.market]}
                  </Text>
                </InstrumentTapSurface>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={strategyDetail != null}
        transparent
        animationType="fade"
        onRequestClose={() => setStrategyDetail(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setStrategyDetail(null)}>
          <Pressable
            style={[styles.modalSheet, { paddingBottom: 20 + insets.bottom, maxHeight: '92%' }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={2}>
                {strategyDetail?.kind === 'user'
                  ? strategyDetail.strategy.title
                  : strategyDetail?.kind === 'template'
                    ? strategyDetail.template.title
                    : strategyDetail?.kind === 'active'
                      ? strategyDetail.inst.title
                      : 'Стратегия'}
              </Text>
              <Pressable onPress={() => setStrategyDetail(null)} accessibilityLabel="Закрыть">
                <Ionicons name="close" size={28} color={colors.muted} />
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              style={{ maxHeight: 560 }}
              removeClippedSubviews
            >
              {strategyDetail?.kind === 'user' ? (
                <>
                  <Text style={[styles.recommendationMeta, { marginBottom: 8 }]}>
                    {strategyDetail.strategy.authorName} · {riskTierLabel(strategyDetail.strategy.risk)} ·{' '}
                    {styleLabel(strategyDetail.strategy.style)}
                  </Text>
                  <Text style={styles.modalBody}>{strategyDetail.strategy.body}</Text>
                  {strategyDetail.strategy.rulesNote ? (
                    <Text style={[styles.subHint, { marginTop: 10 }]}>
                      Дисциплина: {strategyDetail.strategy.rulesNote}
                    </Text>
                  ) : null}
                  {(() => {
                    const s = strategyDetail.strategy;
                    const lines = s.picks.map((p) => ({
                      symbol: p.symbol,
                      label: p.label,
                      market: p.market,
                      quantity: allocationQtyForSymbol(s, p.symbol),
                    }));
                    const comp = computeStrategyExecutionFromQuantities(lines, lastPrices);
                    if (!comp.ok) {
                      return (
                        <Text style={[styles.subHint, { marginTop: 12 }]}>
                          {comp.error} Потяните экран вниз для обновления котировок.
                        </Text>
                      );
                    }
                    const rubEq = rubEquivalentFromLegs(comp.legs, usdRub);
                    return (
                      <View style={{ marginTop: 14 }}>
                        <Text style={styles.fieldLabel}>Нужно на покупку (оценка)</Text>
                        <Text style={[styles.recommendationTitle, { marginBottom: 8 }]}>
                          ~{formatMoney(rubEq, 'RUB')} в ₽-эквиваленте (вкл. комиссию по ногам)
                        </Text>
                        {comp.legs.map((l) => (
                          <InstrumentTapSurface
                            key={`${l.market}-${l.symbol}`}
                            style={{ marginTop: 6 }}
                            rippleColor={rowRipple}
                            onShortPress={() =>
                              nav.navigate('Instrument', {
                                market: l.market,
                                symbol: l.symbol,
                                displaySymbol: l.displaySymbol,
                                description: mkDescInstrument(l.market, l.name, l.symbol),
                              })
                            }
                            onHoldMenu={() => openExecutionLegMenu(l, 'Стратегия · расчёт пакета')}
                          >
                            <Text style={styles.recommendationMeta}>
                              {l.symbol} ({MARKET_TAB_LABEL[l.market]}): {l.quantity.toFixed(4)} шт. ×{' '}
                              {l.settlement === 'RUB'
                                ? `${l.executedPrice.toFixed(2)} ₽`
                                : `${l.executedPrice.toFixed(4)} $`}{' '}
                              →{' '}
                              {l.settlement === 'RUB'
                                ? formatMoney(l.grossRub + l.commission, 'RUB')
                                : `${(l.grossRub + l.commission).toFixed(2)} $`}
                            </Text>
                          </InstrumentTapSurface>
                        ))}
                      </View>
                    );
                  })()}
                </>
              ) : null}

              {strategyDetail?.kind === 'template' ? (
                <>
                  <Text style={[styles.recommendationMeta, { marginBottom: 8 }]}>
                    {strategyDetail.template.author} · {strategyDetail.template.risk}
                  </Text>
                  <Text style={styles.modalBody}>{strategyDetail.template.body}</Text>
                  <Text style={[styles.subHint, { marginTop: 10 }]}>
                    Пример: {strategyDetail.template.picks
                      .map((p) => `${p.symbol} ${templatePickQuantity(p)} шт.`)
                      .join(', ')}
                    . В расчёте ниже — по количествам из шаблона (их можно изменить при активации).
                  </Text>
                  {(() => {
                    const t = strategyDetail.template;
                    const lines = t.picks.map((p) => ({
                      symbol: p.symbol,
                      label: p.label,
                      market: 'moex' as Market,
                      quantity: templatePickQuantity(p),
                    }));
                    const comp = computeStrategyExecutionFromQuantities(lines, lastPrices);
                    if (!comp.ok) {
                      return (
                        <Text style={[styles.subHint, { marginTop: 12 }]}>
                          {comp.error} Потяните экран вниз для обновления котировок.
                        </Text>
                      );
                    }
                    const rubEq = rubEquivalentFromLegs(comp.legs, usdRub);
                    return (
                      <View style={{ marginTop: 14 }}>
                        <Text style={styles.fieldLabel}>Нужно на покупку (оценка по шаблону)</Text>
                        <Text style={[styles.recommendationTitle, { marginBottom: 8 }]}>
                          ~{formatMoney(rubEq, 'RUB')} в ₽-эквиваленте
                        </Text>
                        {comp.legs.map((l) => (
                          <InstrumentTapSurface
                            key={l.symbol}
                            style={{ marginTop: 6 }}
                            rippleColor={rowRipple}
                            onShortPress={() =>
                              nav.navigate('Instrument', {
                                market: l.market,
                                symbol: l.symbol,
                                displaySymbol: l.displaySymbol,
                                description: mkDescInstrument(l.market, l.name, l.symbol),
                              })
                            }
                            onHoldMenu={() => openExecutionLegMenu(l, 'Стратегия · расчёт по шаблону')}
                          >
                            <Text style={styles.recommendationMeta}>
                              {l.symbol}: {l.quantity.toFixed(2)} шт. × {l.executedPrice.toFixed(2)} ₽ →{' '}
                              {formatMoney(l.grossRub + l.commission, 'RUB')}
                            </Text>
                          </InstrumentTapSurface>
                        ))}
                      </View>
                    );
                  })()}
                </>
              ) : null}

              {strategyDetail?.kind === 'active' ? (
                <>
                  <Text style={styles.recommendationMeta}>
                    Активирована: {new Date(strategyDetail.inst.activatedAt).toLocaleString('ru-RU')}
                  </Text>
                  <Text style={[styles.recommendationTitle, { marginTop: 10 }]}>
                    Списано: {formatMoney(strategyDetail.inst.totalSpentRub, 'RUB')} (оценка в ₽-экв.)
                  </Text>
                  <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Позиции пакета</Text>
                  {strategyDetail.inst.legs.map((l) => (
                    <InstrumentTapSurface
                      key={`${l.market}-${l.symbol}`}
                      style={{ marginTop: 6 }}
                      rippleColor={rowRipple}
                      onShortPress={() =>
                        nav.navigate('Instrument', {
                          market: l.market,
                          symbol: l.symbol,
                          displaySymbol: l.symbol,
                          description: mkDescInstrument(l.market, l.symbol, l.symbol),
                        })
                      }
                      onHoldMenu={() => openActivePackLegMenu(l)}
                    >
                      <Text style={styles.recommendationMeta}>
                        {l.symbol} ({MARKET_TAB_LABEL[l.market]}): {l.quantity.toFixed(4)} шт. · цена ~{l.price.toFixed(4)} ·{' '}
                        {isRubSettlementMarket(l.market)
                          ? formatMoney(l.grossRub, 'RUB')
                          : `${l.grossRub.toFixed(2)} $`}
                      </Text>
                    </InstrumentTapSurface>
                  ))}
                </>
              ) : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <GlossarySheet visible={glossaryOpen} onClose={() => setGlossaryOpen(false)} />
      {journalTextSheet}
      {instrumentSheet}
    </>
  );
}
