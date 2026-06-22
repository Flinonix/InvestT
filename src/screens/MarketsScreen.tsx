import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { CompositeNavigationProp } from '@react-navigation/native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { FlatList as GHFlatList, ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AssetIcon } from '../components/AssetIcon';
import { InstrumentTapSurface } from '../components/InstrumentTapSurface';
import { ContextHintBanner } from '../components/ContextHintBanner';
import { MarketCategoryWheel } from '../components/MarketCategoryWheel';
import { MarketProductWheel } from '../components/MarketProductWheel';
import { DismissibleHint } from '../components/DismissibleHint';
import { HintsSurfaceText } from '../components/HintsSurfaceText';
import { formatUpdated, MarketHeatmap } from '../components/MarketHeatmap';
import { MarketsTodayTab } from '../components/MarketsTodayTab';
import { PortfolioQuickFab } from '../components/PortfolioQuickFab';
import { QuoteCacheHint } from '../components/QuoteCacheHint';
import { QuoteIntervalPicker } from '../components/QuoteIntervalPicker';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { QuoteTick } from '../components/QuoteTick';
import { heatmapWeightFor } from '../constants/heatmapWeights';
import {
  CAT_ALL,
  MARKET_PRESETS,
  marketCategoryTabs,
  marketHasCategoryTabs,
  presetCategoryFor,
} from '../constants/marketPresets';
import { usePortfolio } from '../context/PortfolioContext';
import { useTheme } from '../context/ThemeContext';
import { useWatchlist } from '../context/WatchlistContext';
import { FLOATING_TAB_BAR_EXTRA_PAD } from '../navigation/FloatingMainTabBar';
import { useTabPager } from '../navigation/TabPagerContext';
import { useInstrumentActionSheet } from '../hooks/useInstrumentActionSheet';
import { useMarketQuotes } from '../hooks/useMarketQuotes';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';
import { recordMarketTabVisit } from '../services/weeklyQuestStorage';
import { raisedRow } from '../theme/viewStyles';
import type { Market } from '../types';
import { androidFlatListPerf } from '../utils/androidPerf';
import { holdingKey } from '../utils/portfolio';
import {
  clearBoardWidgetInstrumentPick,
  consumeBoardWidgetInstrumentPickFromMarket,
  peekBoardWidgetInstrumentPickPending,
} from '../journal/boardWidgetInstrumentPick';

type HorizontalPagerRef = { scrollTo: (o: { x: number; y: number; animated?: boolean }) => void };

const AnimatedPager = Animated.createAnimatedComponent(GHScrollView);

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

export function MarketsScreen() {
  const nav = useNavigation<Nav>();
  const { has: watchlistHas } = useWatchlist();
  const { quoteRefreshMeta, refreshLastPrices } = usePortfolio();
  const { open: openInstrumentActionSheet, sheet: instrumentActionSheet } = useInstrumentActionSheet();
  const { navigateToName, mainPagerScroll } = useTabPager();
  /** Дробный индекс главного пейджера: 1 = только «Рынок»; при переходе Рынок↔Финансы отключаем внутр. горизонтальный скролл, чтобы не мешал нативному PagerView. */
  const mainPagerFraction = mainPagerScroll.position + mainPagerScroll.offset;
  /** Чуть шире «только Рынок», чтобы не мигал scrollEnabled вложенного скролла на границе вкладок. */
  const marketsMainTabOnly = Math.abs(mainPagerFraction - 1) < 0.1;
  const { colors, isDark, tokens, softUi, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();
  const mkDesc = (m: Market, label: string, symbol: string) => {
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
        return `Binance Spot: ${symbol}`;
      case 'global':
        return `Мир (Yahoo/Stooq): ${label}`;
      case 'metals':
        return `Металлы MOEX (FORTS): ${label}`;
    }
  };
  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        content: {
          paddingHorizontal: tokens.space.md,
          paddingTop: tokens.space.sm,
        },
        fieldLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', marginBottom: tokens.space.xs },
        /** Фиксированная зона под шапку: колесо продуктов не сжимает верстку при смене рынка. */
        productSticky: {
          minHeight: tokens.space.xxxl * 4 + tokens.space.xs + 56,
          paddingTop: tokens.space.lg,
          paddingBottom: tokens.space.sm,
        },
        hint: {
          color: colors.muted,
          marginTop: tokens.space.sm + tokens.space.xs,
          fontSize: 13,
        },
        modalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        searchSheet: {
          backgroundColor: modalSurface(colors.card),
          borderTopLeftRadius: tokens.radii.xxl,
          borderTopRightRadius: tokens.radii.xxl,
          paddingHorizontal: tokens.space.lg,
          paddingTop: tokens.space.md,
          maxHeight: '88%',
          borderWidth: 1,
          borderColor: colors.border,
          width: '100%',
        },
        searchSheetHeader: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm + tokens.space.xs,
          marginBottom: tokens.space.sm + tokens.space.xs,
        },
        input: {
          flex: 1,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          padding: tokens.space.md,
          color: colors.text,
          backgroundColor: colors.bg,
        },
        goBtn: {
          backgroundColor: colors.blue,
          paddingHorizontal: tokens.space.lg,
          paddingVertical: tokens.space.md,
          borderRadius: tokens.radii.md,
        },
        goBtnText: { color: '#fff', fontWeight: '700' },
        modalTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: tokens.space.sm },
        modalItem: {
          paddingVertical: tokens.space.lg,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
        modalItemText: { color: colors.text, fontSize: 16, fontWeight: '700' },
        section: {
          color: colors.text,
          marginTop: tokens.space.xxl,
          marginBottom: tokens.space.sm + tokens.space.xs,
          fontWeight: '600',
        },
        sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.divider },
        marketRow: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.md,
          ...raisedRow(colors, isDark, tokens, softUi),
        },
        marketText: { flex: 1, marginLeft: tokens.space.sm + tokens.space.xs, minWidth: 0 },
        marketTitle: { color: colors.text, fontWeight: '800' },
        marketSub: { color: colors.muted, marginTop: tokens.space.xs, fontSize: 12, fontWeight: '600' },
        marketDesc: { color: colors.muted, marginTop: tokens.space.xs, fontSize: 11, fontWeight: '600' },
        marketArrow: { color: colors.muted, fontSize: 26, marginLeft: tokens.space.sm },
        marketRowEnd: { flexDirection: 'row', alignItems: 'center', gap: 4 },
        emptyWatch: { color: colors.muted, fontSize: 13, marginBottom: tokens.space.sm },
        simHintText: { color: colors.muted, fontSize: 13, lineHeight: 18 },
        topTabBar: {
          width: '100%',
          paddingBottom: tokens.space.xs,
          paddingHorizontal: tokens.space.md,
          backgroundColor: 'transparent',
        },
      }),
    [colors, isDark, tokens, softUi, modalBackdrop, modalSurface]
  );

  const { width: windowWidth } = useWindowDimensions();
  const pagePagerRef = useRef<GHScrollView | null>(null);
  /** Без этого onScrollEndDrag после программного/внешнего сдвига давал ложный velocity и второй переход (Портфель → сразу Финансы). */
  const marketsPagerHadFingerDragRef = useRef(false);
  const productWheelFlatRef = useRef<GHFlatList | null>(null);
  const categoryWheelFlatRef = useRef<GHFlatList | null>(null);
  const scrollX = useRef(new Animated.Value(0)).current;

  const [market, setMarket] = useState<Market>('moex');
  const [catalogCategory, setCatalogCategory] = useState<string>(CAT_ALL);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  /** 0 — каталог, 1 — рынок сегодня (фиксируется после жеста; котировки/списки). */
  const [mainTabPage, setMainTabPage] = useState(0);
  /** Ближайшая страница по offset — подсветка пилюль синхронна со скроллом и откатом. */
  const [visualMainTab, setVisualMainTab] = useState(0);
  const mainTabPageRef = useRef(mainTabPage);
  mainTabPageRef.current = mainTabPage;

  const [boardWidgetPick, setBoardWidgetPick] = useState(() => peekBoardWidgetInstrumentPickPending());

  useFocusEffect(
    useCallback(() => {
      setBoardWidgetPick(peekBoardWidgetInstrumentPickPending());
      void recordMarketTabVisit();
      return () => {
        marketsPagerHadFingerDragRef.current = false;
      };
    }, [])
  );

  useEffect(() => {
    setCatalogCategory(CAT_ALL);
  }, [market]);

  const closeSearch = () => {
    setSearchOpen(false);
    setQuery('');
  };

  const go = (symbol: string) => {
    const s = symbol.trim();
    if (!s) return;
    const labelU = s.toUpperCase();
    if (
      consumeBoardWidgetInstrumentPickFromMarket({
        market,
        symbol: s,
        displaySymbol: labelU,
        name: labelU,
      })
    ) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setBoardWidgetPick(null);
      closeSearch();
      nav.navigate('Journal');
      return;
    }
    nav.navigate('Instrument', {
      market,
      symbol: s,
      displaySymbol: labelU,
      description: mkDesc(market, labelU, s),
    });
  };

  const qNorm = query.trim().toLowerCase();

  const categoryTabs = useMemo(() => marketCategoryTabs(market), [market]);

  const presetRows = useMemo(
    () =>
      MARKET_PRESETS[market].map((p) => ({
        ...p,
        cat: presetCategoryFor(market, p.symbol),
      })),
    [market]
  );

  const catalogPresets = useMemo(() => {
    let list = favoritesOnly ? presetRows.filter((p) => watchlistHas(market, p.symbol)) : presetRows;
    if (catalogCategory !== CAT_ALL) {
      list = list.filter((p) => p.cat === catalogCategory);
    }
    return list;
  }, [presetRows, favoritesOnly, market, watchlistHas, catalogCategory]);

  const searchFilteredPresets = useMemo(() => {
    if (!qNorm) return catalogPresets;
    return catalogPresets.filter(
      (p) => p.label.toLowerCase().includes(qNorm) || p.symbol.toLowerCase().includes(qNorm)
    );
  }, [catalogPresets, qNorm]);

  const quoteTargets = useMemo(() => {
    if (mainTabPage === 1) return [];
    const presetList = favoritesOnly
      ? MARKET_PRESETS[market].filter((p) => watchlistHas(market, p.symbol))
      : MARKET_PRESETS[market];
    const out: { market: Market; symbol: string }[] = [];
    const seen = new Set<string>();
    for (const p of presetList) {
      const k = holdingKey(market, p.symbol);
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ market, symbol: p.symbol });
      }
    }
    return out;
  }, [market, mainTabPage, favoritesOnly, watchlistHas]);

  /** Ключи пресетов для поэтапного обновления тепловой карты в useMarketQuotes. */
  const heatmapKeySet = useMemo(() => {
    if (!(market === 'moex' || market === 'global' || market === 'crypto' || market === 'metals')) {
      return undefined;
    }
    const list = favoritesOnly
      ? MARKET_PRESETS[market].filter((p) => watchlistHas(market, p.symbol))
      : MARKET_PRESETS[market];
    return new Set(list.map((p) => holdingKey(market, p.symbol)));
  }, [market, favoritesOnly, watchlistHas]);

  /** Сначала пресеты тепловой карты — котировки для плиток приходят быстрее. */
  const quoteTargetsOrdered = useMemo(() => {
    if (mainTabPage === 1) return [];
    if (!(market === 'moex' || market === 'global' || market === 'crypto' || market === 'metals')) {
      return quoteTargets;
    }
    const presetSource = favoritesOnly
      ? MARKET_PRESETS[market].filter((p) => watchlistHas(market, p.symbol))
      : MARKET_PRESETS[market];
    const presetKeys = new Set(presetSource.map((p) => holdingKey(market, p.symbol)));
    const first: { market: Market; symbol: string }[] = [];
    const second: { market: Market; symbol: string }[] = [];
    const seen = new Set<string>();
    for (const t of quoteTargets) {
      const k = holdingKey(t.market, t.symbol);
      if (seen.has(k)) continue;
      seen.add(k);
      if (presetKeys.has(k)) first.push(t);
      else second.push(t);
    }
    return [...first, ...second];
  }, [quoteTargets, market, mainTabPage, favoritesOnly, watchlistHas]);

  const { quoteTrend, quoteChangePct, quoteStale, refreshing, onRefresh, lastRefreshAt, prices } =
    useMarketQuotes(quoteTargetsOrdered, heatmapKeySet);

  const marketStaleCount = useMemo(() => {
    if (quoteTargets.length === 0) return 0;
    let n = 0;
    for (const t of quoteTargets) {
      const k = holdingKey(t.market, t.symbol);
      if (quoteStale[k]) n++;
    }
    return n;
  }, [quoteTargets, quoteStale]);

  const heatmapTitle = useMemo(() => {
    switch (market) {
      case 'moex':
        return 'Тепловая карта акций';
      case 'global':
        return 'Тепловая карта (мир)';
      case 'crypto':
        return 'Тепловая карта (крипто)';
      case 'metals':
        return 'Тепловая карта (металлы)';
      default:
        return 'Тепловая карта';
    }
  }, [market]);

  const openHeatmapInstrumentMenu = useCallback(
    (p: { symbol: string; label: string }, ch: number) => {
      const key = holdingKey(market, p.symbol);
      openInstrumentActionSheet({
        market,
        symbol: p.symbol,
        displaySymbol: p.symbol,
        name: p.label,
        description: mkDesc(market, p.label, p.symbol),
        sourceLabel: heatmapTitle,
        changePct: ch,
        heatmapTitle,
        price: prices[key],
      });
    },
    [market, heatmapTitle, prices, openInstrumentActionSheet]
  );

  const openCatalogInstrumentMenu = useCallback(
    (item: { symbol: string; label: string }) => {
      const key = holdingKey(market, item.symbol);
      const ch = quoteChangePct[key];
      openInstrumentActionSheet({
        market,
        symbol: item.symbol,
        displaySymbol: item.symbol,
        name: item.label,
        description: mkDesc(market, item.label, item.symbol),
        sourceLabel: 'Каталог рынков',
        changePct: ch != null && Number.isFinite(ch) ? ch : undefined,
        price: prices[key],
      });
    },
    [market, quoteChangePct, prices, openInstrumentActionSheet]
  );

  const rowRipple = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.07)';

  const heatmapItems = useMemo(() => {
    if (!(market === 'moex' || market === 'global' || market === 'crypto' || market === 'metals')) return [];
    return catalogPresets
      .map((p) => {
        const key = holdingKey(market, p.symbol);
        const ch = quoteChangePct[key];
        if (ch == null || !Number.isFinite(ch)) return null;
        return {
          key,
          symbol: p.symbol,
          changePct: ch,
          weight: heatmapWeightFor(market, p.symbol),
          onPress: () => {
            if (
              consumeBoardWidgetInstrumentPickFromMarket({
                market,
                symbol: p.symbol,
                displaySymbol: p.symbol,
                name: p.label,
              })
            ) {
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              setBoardWidgetPick(null);
              nav.navigate('Journal');
              return;
            }
            nav.navigate('Instrument', {
              market,
              symbol: p.symbol,
              displaySymbol: p.symbol,
              description: mkDesc(market, p.label, p.symbol),
            });
          },
          onLongPress: () => openHeatmapInstrumentMenu(p, ch),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x != null)
      .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  }, [market, catalogPresets, quoteChangePct, nav, openHeatmapInstrumentMenu]);

  /** Высота ряда пилюль (без подложки на всю ширину — только сами кнопки поверх контента). */
  const MARKET_TAB_BAR_BODY = 58;

  /** Доп. отступ под капсулу «режим выбора» для виджета на доске. */
  const BOARD_WIDGET_PICK_BANNER_EXTRA = 58;

  /** Отступ контента под пилюлями (ряд «Каталог / Рынок сегодня»; шапка Drawer непрозрачная). */
  const topTabChromePad = useMemo(
    () =>
      tokens.space.md +
      MARKET_TAB_BAR_BODY +
      (boardWidgetPick ? BOARD_WIDGET_PICK_BANNER_EXTRA : 0),
    [tokens.space.md, boardWidgetPick]
  );

  /** Нижний отступ — контент прокручивается под полупрозрачную капсулу (как TG). */
  const bottomContentPad = useMemo(
    () => tokens.space.md + FLOATING_TAB_BAR_EXTRA_PAD + insets.bottom,
    [insets.bottom, tokens]
  );

  const goToMainPage = useCallback(
    (page: 0 | 1) => {
      const x = page * windowWidth;
      (pagePagerRef.current as unknown as HorizontalPagerRef | null)?.scrollTo({ x, y: 0, animated: true });
      setMainTabPage(page);
    },
    [windowWidth]
  );

  useEffect(() => {
    const page = mainTabPageRef.current;
    const x = page * windowWidth;
    scrollX.setValue(x);
    setVisualMainTab(page);
    (pagePagerRef.current as unknown as HorizontalPagerRef | null)?.scrollTo({ x, y: 0, animated: false });
  }, [scrollX, windowWidth]);

  const onPagerMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      const page = Math.round(x / windowWidth);
      setMainTabPage(Math.min(1, Math.max(0, page)));
    },
    [windowWidth]
  );

  const onMarketsPagerScrollBeginDrag = useCallback(() => {
    marketsPagerHadFingerDragRef.current = true;
  }, []);

  /**
   * Переход на соседнюю главную вкладку только после реального жеста по этому скроллу
   * и только когда активна вкладка «Рынок» (иначе ловили ложный end после свайпа с Портфеля).
   */
  const onMarketsPagerScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!marketsPagerHadFingerDragRef.current) return;
      marketsPagerHadFingerDragRef.current = false;
      if (!marketsMainTabOnly) return;

      const w = Math.max(1, windowWidth);
      const x = e.nativeEvent.contentOffset.x;
      const vx = (e.nativeEvent as NativeScrollEvent & { velocity?: { x: number; y: number } }).velocity?.x;
      const page = Math.round(x / w);
      if (page !== mainTabPage) return;
      if (page === 1 && Math.abs(x - w) < 12 && vx !== undefined && vx < -0.15) {
        navigateToName('Wallet');
      }
      if (page === 0 && x <= 12 && vx !== undefined && vx > 0.15) {
        navigateToName('Finances');
      }
    },
    [windowWidth, mainTabPage, navigateToName, marketsMainTabOnly]
  );

  return (
    <View style={styles.root}>
      <AnimatedPager
        ref={pagePagerRef}
        horizontal
        pagingEnabled
        nestedScrollEnabled
        scrollEnabled={marketsMainTabOnly}
        showsHorizontalScrollIndicator={false}
        bounces={false}
        keyboardShouldPersistTaps="handled"
        removeClippedSubviews
        style={{ flex: 1 }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
          useNativeDriver: false,
          listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
            const w = Math.max(1, windowWidth);
            const x = e.nativeEvent.contentOffset.x;
            const nearest = Math.min(1, Math.max(0, Math.round(x / w)));
            setVisualMainTab((prev) => (prev !== nearest ? nearest : prev));
          },
        })}
        scrollEventThrottle={16}
        onMomentumScrollEnd={onPagerMomentumEnd}
        onScrollBeginDrag={onMarketsPagerScrollBeginDrag}
        onScrollEndDrag={onMarketsPagerScrollEndDrag}
        waitFor={[productWheelFlatRef, categoryWheelFlatRef]}
      >
        <View style={{ width: windowWidth, flex: 1 }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[
            styles.content,
            { paddingTop: topTabChromePad, paddingBottom: bottomContentPad },
          ]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} />}
        >
      <DismissibleHint storageKey="@invest_app_hint_markets_quotes_v2">
        <Text style={styles.simHintText}>
          Котировки с бирж и агрегаторов; при нестабильной сети может отображаться последний полученный курс (° у тренда).
        </Text>
      </DismissibleHint>

      <ContextHintBanner hintKey="screen_markets_tabs_v1" title="Вкладки рынка">
        Листайте «Сегодня» и списки инструментов; символ ° у тренда означает котировку из кэша. Свайп от края переключает
        соседние разделы приложения.
      </ContextHintBanner>

      {quoteRefreshMeta && quoteRefreshMeta.failures > 0 ? (
        <QuoteCacheHint
          variant="portfolio"
          failures={quoteRefreshMeta.failures}
          total={quoteRefreshMeta.total}
          onPress={() => void refreshLastPrices()}
        />
      ) : null}
      {mainTabPage === 0 && marketStaleCount > 0 ? (
        <QuoteCacheHint
          variant="market"
          staleCount={marketStaleCount}
          total={quoteTargets.length}
          onPress={onRefresh}
        />
      ) : null}

      <View style={styles.productSticky}>
        <Text style={styles.fieldLabel}>Продукт</Text>
        <MarketProductWheel
          market={market}
          onChange={setMarket}
          forwardedListRef={productWheelFlatRef}
          colors={{
            text: colors.text,
            muted: colors.muted,
            border: colors.border,
            card: colors.card,
            blue: colors.blue,
            bg: colors.bg,
          }}
        />
        {marketHasCategoryTabs(market) ? (
          <>
            <Text style={[styles.fieldLabel, { marginTop: tokens.space.md }]}>Категория</Text>
            <MarketCategoryWheel
              tabs={categoryTabs}
              selectedId={catalogCategory}
              onChange={setCatalogCategory}
              forwardedListRef={categoryWheelFlatRef}
              colors={{
                text: colors.text,
                muted: colors.muted,
                border: colors.border,
                card: colors.card,
                blue: colors.blue,
                bg: colors.bg,
              }}
            />
          </>
        ) : null}
      </View>

      <DismissibleHint resetKey={market}>
        <Text style={styles.hint}>
          {market === 'moex' && 'Акции Московской биржи (TQBR), например SBER.'}
          {market === 'bonds' && 'Облигации (TQOB): ОФЗ и корпоративные, тикер как на MOEX.'}
          {market === 'futures' && 'Срочный рынок (фьючерсы FORTS): Si, Eu, BR…'}
          {market === 'funds' && 'ETF и БПИФ на MOEX (TQTF), например SBMX, FXIT.'}
          {market === 'crypto' && 'Пара Binance Spot (например BTCUSDT).'}
          {market === 'global' && 'Акции мира (Yahoo): AAPL, SAP.DE, 7203.T и т.п.'}
          {market === 'metals' && 'Фьючерсы на драгоценные металлы Московской биржи (FORTS): GD, SILV, PLD, PLT.'}
        </Text>
      </DismissibleHint>

      <MarketHeatmap
        title={heatmapTitle}
        subtitle={formatUpdated(lastRefreshAt)}
        items={heatmapItems}
        loadingHint={
          market === 'moex' || market === 'global' || market === 'crypto' || market === 'metals'
            ? heatmapItems.length === 0
              ? 'Подгружаем котировки…'
              : undefined
            : undefined
        }
      />

      <QuoteIntervalPicker compact variant="dropdown" />

      <HintsSurfaceText style={[styles.fieldLabel, { marginTop: tokens.space.sm }]}>
        ▲▼ к выбранному интервалу; при нехватке истории опросов — по свечам биржи (запросы батчами).
      </HintsSurfaceText>

      <Modal visible={searchOpen} transparent animationType="slide" onRequestClose={closeSearch} statusBarTranslucent>
        <Pressable style={styles.modalBackdrop} onPress={closeSearch}>
          <Pressable
            style={[styles.searchSheet, { paddingBottom: tokens.space.md + insets.bottom }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.searchSheetHeader}>
              <TextInput
                style={styles.input}
                placeholder="Тикер или поиск по списку"
                placeholderTextColor={colors.muted}
                autoCapitalize="characters"
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={() => go(query)}
                accessibilityLabel="Поиск тикера или фильтр списка"
              />
              <Pressable onPress={closeSearch} accessibilityLabel="Закрыть поиск">
                <Ionicons name="close" size={28} color={colors.muted} />
              </Pressable>
            </View>
            <Pressable
              style={[styles.goBtn, { alignSelf: 'flex-start', marginBottom: tokens.space.md }]}
              onPress={() => go(query)}
            >
              <Text style={styles.goBtnText}>Открыть тикер</Text>
            </Pressable>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
              style={{ maxHeight: tokens.space.xxxxxl * 10 }}
              contentContainerStyle={{ paddingBottom: tokens.space.sm }}
            >
              <Text style={[styles.section, { marginTop: 0 }]}>Список</Text>
              {searchFilteredPresets.length === 0 ? (
                <Text style={styles.emptyWatch}>Нет совпадений в списке.</Text>
              ) : (
                searchFilteredPresets.map((item, idx) => {
                  const key = holdingKey(market, item.symbol);
                  return (
                    <View key={`${market}:${item.symbol}`}>
                      {idx > 0 ? <View style={styles.sep} /> : null}
                      <InstrumentTapSurface
                        style={styles.marketRow}
                        rippleColor={rowRipple}
                        onShortPress={() => {
                          closeSearch();
                          if (
                            consumeBoardWidgetInstrumentPickFromMarket({
                              market,
                              symbol: item.symbol,
                              displaySymbol: item.symbol,
                              name: item.label,
                            })
                          ) {
                            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                            setBoardWidgetPick(null);
                            nav.navigate('Journal');
                            return;
                          }
                          nav.navigate('Instrument', {
                            market,
                            symbol: item.symbol,
                            displaySymbol: item.symbol,
                            description: mkDesc(market, item.label, item.symbol),
                          });
                        }}
                        onHoldMenu={() => {
                          closeSearch();
                          openCatalogInstrumentMenu(item);
                        }}
                      >
                        <AssetIcon market={market} symbol={item.symbol} size={34} />
                        <View style={styles.marketText}>
                          <Text style={styles.marketTitle} numberOfLines={1}>
                            {item.label}
                          </Text>
                          <Text style={styles.marketSub} numberOfLines={1}>
                            {item.symbol}
                          </Text>
                        </View>
                        <View style={styles.marketRowEnd}>
                          <QuoteTick trend={quoteTrend[key]} colors={colors} stale={!!quoteStale[key]} />
                          <Text style={styles.marketArrow}>›</Text>
                        </View>
                      </InstrumentTapSurface>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <Text style={styles.section}>Список</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Pressable
            onPress={() => setFavoritesOnly((v) => !v)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={favoritesOnly ? 'Показать весь каталог' : 'Только избранное'}
          >
            <Ionicons name={favoritesOnly ? 'heart' : 'heart-outline'} size={26} color={favoritesOnly ? colors.red : colors.muted} />
          </Pressable>
          <Pressable
            onPress={() => nav.navigate('CompareInstruments', { market })}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Сравнить тикеры"
          >
            <Ionicons name="git-compare-outline" size={26} color={colors.blue} />
          </Pressable>
        </View>
      </View>
      {catalogPresets.length === 0 ? (
        <Text style={styles.emptyWatch}>
          {favoritesOnly ? 'В избранном по этому рынку пока пусто.' : 'Список пуст.'}
        </Text>
      ) : (
        <FlatList
          data={catalogPresets}
          keyExtractor={(item) => `${market}:${item.symbol}`}
          scrollEnabled={false}
          initialNumToRender={Platform.OS === 'android' ? 12 : 16}
          windowSize={5}
          {...androidFlatListPerf}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          renderItem={({ item }) => {
            const key = holdingKey(market, item.symbol);
            return (
              <InstrumentTapSurface
                style={styles.marketRow}
                rippleColor={rowRipple}
                accessibilityLabel={`${item.label}, ${item.symbol}`}
                onShortPress={() => {
                  if (
                    consumeBoardWidgetInstrumentPickFromMarket({
                      market,
                      symbol: item.symbol,
                      displaySymbol: item.symbol,
                      name: item.label,
                    })
                  ) {
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                    setBoardWidgetPick(null);
                    nav.navigate('Journal');
                    return;
                  }
                  nav.navigate('Instrument', {
                    market,
                    symbol: item.symbol,
                    displaySymbol: item.symbol,
                    description: mkDesc(market, item.label, item.symbol),
                  });
                }}
                onHoldMenu={() => openCatalogInstrumentMenu(item)}
              >
                <AssetIcon market={market} symbol={item.symbol} size={34} />
                <View style={styles.marketText}>
                  <Text style={styles.marketTitle} numberOfLines={1}>
                    {item.label}
                  </Text>
                  <Text style={styles.marketSub} numberOfLines={1}>
                    {item.symbol}
                  </Text>
                  <Text style={styles.marketDesc} numberOfLines={1}>
                    {mkDesc(market, item.label, item.symbol)}
                  </Text>
                </View>
                <View style={styles.marketRowEnd}>
                  <QuoteTick trend={quoteTrend[key]} colors={colors} stale={!!quoteStale[key]} />
                  <Text style={styles.marketArrow}>›</Text>
                </View>
              </InstrumentTapSurface>
            );
          }}
        />
      )}

      <DismissibleHint storageKey="@hint_markets_counterparty_footer_v1">
        <Text style={[styles.hint, { marginTop: tokens.space.xxl, lineHeight: 18 }]}>
          В истории сделок отображается идентификатор контрагента по счёту.
        </Text>
      </DismissibleHint>
        </ScrollView>
        </View>
        <View style={{ width: windowWidth, flex: 1 }}>
          <View style={{ flex: 1, paddingTop: topTabChromePad }}>
            <MarketsTodayTab bottomPad={bottomContentPad} onOpenInstrumentMenu={openInstrumentActionSheet} />
          </View>
        </View>
      </AnimatedPager>

      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 20,
          elevation: 14,
        }}
      >
        <View style={[styles.topTabBar, { paddingTop: tokens.space.sm }]}>
          <SegmentedControl
            items={[
              { key: '0', label: 'Каталог', icon: 'grid-outline' },
              { key: '1', label: 'Рынок сегодня', icon: 'newspaper-outline' },
            ]}
            value={String(visualMainTab)}
            onChange={(k) => goToMainPage(Number(k) as 0 | 1)}
            filledAccent
            accentColor={colors.blue}
          />
        </View>
        {boardWidgetPick ? (
          <View
            pointerEvents="box-none"
            style={{
              paddingHorizontal: tokens.space.md,
              paddingBottom: tokens.space.xs,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: tokens.space.sm,
                paddingVertical: 10,
                paddingLeft: tokens.space.md,
                paddingRight: 6,
                borderRadius: 9999,
                backgroundColor: colors.surfaceMuted,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.blue,
                ...(softUi
                  ? {
                      shadowColor: '#000',
                      shadowOpacity: isDark ? 0.22 : 0.07,
                      shadowRadius: 10,
                      shadowOffset: { width: 0, height: 4 },
                      elevation: 5,
                    }
                  : {}),
              }}
            >
              <Ionicons name="hand-left-outline" size={22} color={colors.blue} />
              <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: colors.text, lineHeight: 18 }}>
                {boardWidgetPick.kind === 'quote_spark'
                  ? 'Режим выбора: тапните тикер — котировка появится в виджете на доске.'
                  : 'Режим выбора: тапните инструмент для новостного виджета на доске.'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Отменить выбор и вернуться к доске"
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  clearBoardWidgetInstrumentPick();
                  setBoardWidgetPick(null);
                  nav.navigate('Journal');
                }}
                style={({ pressed }) => ({
                  paddingVertical: 9,
                  paddingHorizontal: 16,
                  borderRadius: 999,
                  backgroundColor: pressed ? `${colors.blue}28` : `${colors.blue}18`,
                })}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: colors.blue }}>Отмена</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>

      <PortfolioQuickFab onOpenSearch={() => setSearchOpen(true)} />

      {instrumentActionSheet}
    </View>
  );
}
