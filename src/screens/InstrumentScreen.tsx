import type { RouteProp } from '@react-navigation/native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Linking,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AssetIcon } from '../components/AssetIcon';
import { ContextHintBanner } from '../components/ContextHintBanner';
import { QuoteCacheHint } from '../components/QuoteCacheHint';
import { CompanyAboutCard } from '../components/CompanyAboutCard';
import { InstrumentChartFullscreenModal } from '../components/instrument/InstrumentChartFullscreenModal';
import { InstrumentTradeModal } from '../components/InstrumentTradeModal';
import { PriceChart, type ChartDisplayMode } from '../components/PriceChart';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { cardBase } from '../theme/viewStyles';
import { ChartCarouselControls } from '../components/instrument/ChartCarouselControls';
import { InstrumentPositionSummaryCard } from '../components/instrument/InstrumentPositionSummaryCard';
import { InstrumentWhatIfCard } from '../components/instrument/InstrumentWhatIfCard';
import { useWatchlist } from '../context/WatchlistContext';
import {
  fetchMoexCompanyProfile,
  fetchMoexDividends,
  fetchMoexMarketActivity,
  moexBoardForAppMarket,
  type MoexCompanyProfile,
  type MoexDividendRow,
  type MoexMarketActivity,
} from '../services/moex';
import {
  fetchInstrumentOrderBook,
  type OrderBookDepth,
  type OrderBookSnapshot,
} from '../services/instrumentOrderBook';
import { InstrumentAdvisorPanel } from '../components/instrument/InstrumentAdvisorPanel';
import { InstrumentDividendsPanel } from '../components/instrument/InstrumentDividendsPanel';
import { InstrumentLimitsPanel } from '../components/instrument/InstrumentLimitsPanel';
import { InstrumentSegmentTabs } from '../components/instrument/InstrumentSegmentTabs';
import { OrderBookPanel } from '../components/instrument/OrderBookPanel';
import { usePortfolio } from '../context/PortfolioContext';
import { fetchTrendFromNetwork } from '../services/quoteTrendApi';
import { fetchInstrumentChartCandles, fetchQuote } from '../services/quotes';
import {
  QUICK_CHART_PRESETS_CANDLE,
  QUICK_CHART_PRESETS_LINE,
  candlePresetByKey,
  linePresetByKey,
} from '../constants/chartTimeMenu';
import type { RootStackParamList } from '../navigation/RootNavigator';
import {
  buildBoardCardWithEmbed,
  chartEmbedPayload,
  chartSnapshotFromCandles,
  createJournalNoteWithEmbed,
  orderBookEmbedPayload,
} from '../journal/instrumentJournal';
import { enqueuePendingBoardCard, enqueuePendingJournalNote } from '../journal/pendingJournal';
import type { JournalInstrumentRef } from '../journal/journalTypes';
import { recordInstrumentVisit } from '../services/weeklyQuestStorage';
import { fetchGoogleNewsRss, formatNewsFetchError } from '../services/newsRss';
import {
  isDividendTransaction,
  type Candle,
  type DividendTransaction,
  type InstrumentChartRange,
  type Market,
} from '../types';
import { isRubSettlementMarket } from '../utils/marketSettlement';
import { QUOTE_CHANGE_INTERVAL_OPTIONS } from '../utils/quoteTrend';

const CHART_RANGE_SHORT_LABEL: Record<InstrumentChartRange, string> = {
  day: 'Д',
  week: 'Н',
  month: 'М',
  sixMonths: '6м',
  year: 'Г',
  all: 'Все',
};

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
    default:
      return `${m}: ${label}`;
  }
}

export function InstrumentScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'Instrument'>>();
  const { market, symbol, displaySymbol, description } = route.params;
  const { colors, isDark, tokens, softUi, modalBackdrop, modalSurface } = useTheme();
  const { quoteChangeIntervalMinutes } = usePrefs();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { has, toggle } = useWatchlist();
  const {
    limitOrders,
    cancelLimitOrder,
    holdings,
    transactions,
    lastPrices,
    quoteTrend,
    quoteRefreshMeta,
    refreshLastPrices,
  } = usePortfolio();

  const intervalPickLabel = useMemo(
    () => QUOTE_CHANGE_INTERVAL_OPTIONS.find((o) => o.value === quoteChangeIntervalMinutes)?.label ?? '',
    [quoteChangeIntervalMinutes]
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        screenWrap: { flex: 1, backgroundColor: colors.bg },
        scroll: { flex: 1, paddingHorizontal: tokens.space.md, paddingTop: tokens.space.md },
        center: { padding: tokens.space.xxl, alignItems: 'center' },
        err: { color: colors.red, marginBottom: tokens.space.md },
        ticker: { color: colors.text, fontSize: 28, fontWeight: '800' },
        name: { color: colors.muted, marginTop: 4 },
        desc: { color: colors.muted, marginTop: 6, fontWeight: '600', fontSize: 13, lineHeight: 18 },
        price: { color: colors.text, fontSize: 24, fontWeight: '700', marginTop: 12 },
        ch: { marginTop: 6, fontWeight: '600' },
        src: { color: colors.muted, marginTop: 8, fontSize: 12 },
        chartCard: {
          marginTop: tokens.space.xl,
          padding: tokens.space.md,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        chartTitle: { color: colors.text, fontWeight: '800', fontSize: 17, flex: 1, minWidth: 0 },
        chartHeaderRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: tokens.space.sm,
          marginBottom: tokens.space.sm,
        },
        chartFullscreenBtn: {
          padding: 8,
          borderRadius: 10,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        journalExportRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
        journalExportBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 10,
          paddingHorizontal: 12,
          borderRadius: 10,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        journalExportBtnText: { color: colors.blue, fontWeight: '800', fontSize: 13 },
        headerRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.md,
          marginTop: tokens.space.xs,
        },
        headerTitleCol: { flex: 1, minWidth: 0 },
        watchBtn: {
          paddingHorizontal: tokens.space.lg,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
        },
        watchText: { color: colors.blue, fontWeight: '800' },
        card: {
          marginTop: tokens.space.xl,
          padding: tokens.space.lg,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        cardTitle: { color: colors.text, fontWeight: '800', marginBottom: tokens.space.sm, fontSize: 16 },
        muted: { color: colors.muted },
        forecastLine: { color: colors.text, marginTop: 6 },
        forecastBig: { color: colors.text, marginTop: 10, fontWeight: '900', fontSize: 18 },
        newsLoading: { paddingVertical: 10 },
        newsList: { gap: tokens.space.sm },
        newsItem: {
          paddingVertical: tokens.space.sm,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        newsTitle: { color: colors.text, fontWeight: '700' },
        newsDate: { color: colors.muted, marginTop: 6, fontSize: 12 },
        staleBanner: {
          backgroundColor: `${colors.muted}18`,
          borderRadius: tokens.radii.md,
          padding: tokens.space.sm,
          marginBottom: tokens.space.md,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        staleBannerText: { color: colors.text, fontSize: 13, lineHeight: 18 },
        retryBtn: {
          marginTop: tokens.space.sm,
          alignSelf: 'flex-start',
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.lg,
          borderRadius: tokens.radii.md,
          backgroundColor: colors.blue,
        },
        retryBtnText: { color: '#fff', fontWeight: '800' },
        activityRow: { flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.md, flexWrap: 'wrap' },
        activityChip: {
          flex: 1,
          minWidth: 140,
          backgroundColor: colors.surfaceMuted,
          borderRadius: tokens.radii.lg + 8,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        activityVal: { color: colors.text, fontWeight: '800', fontSize: 16 },
        activityLbl: { color: colors.muted, fontSize: 12, marginTop: 4, fontWeight: '600' },
        activityHint: { color: colors.muted, fontSize: 10, marginTop: 4, opacity: 0.85 },
        tabContent: { marginTop: tokens.space.lg },
        tradeBarWrap: {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 20,
          alignItems: 'center',
          pointerEvents: 'box-none',
        },
        tradeSwipeOuter: {
          borderRadius: tokens.radii.xl,
          overflow: 'hidden',
          elevation: 5,
          shadowColor: '#000',
          shadowOpacity: 0.12,
          shadowOffset: { width: 0, height: 3 },
          shadowRadius: 10,
        },
        tradePillPage: {
          paddingVertical: 14,
          alignItems: 'center',
          justifyContent: 'center',
        },
        tradeBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
        tradeBtnDisabled: { opacity: 0.45 },
        tradeDotsRow: { flexDirection: 'row', gap: 6, marginTop: 8, justifyContent: 'center' },
        tradeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.muted },
      }),
    [colors, isDark, tokens, softUi]
  );

  type SegmentId = 'overview' | 'orderbook' | 'limits' | 'dividends' | 'news' | 'analysis';

  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [quoteStale, setQuoteStale] = useState(false);
  const [cachedAtMs, setCachedAtMs] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [instrName, setInstrName] = useState('');
  const [price, setPrice] = useState<number | null>(null);
  const [source, setSource] = useState('');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [chartBusy, setChartBusy] = useState(true);
  const [chartMode, setChartMode] = useState<ChartDisplayMode>('line');
  const [candlePresetKey, setCandlePresetKey] = useState('c-all-1d');
  const [linePresetKey, setLinePresetKey] = useState('l-all-1d');
  const [moexActivity, setMoexActivity] = useState<MoexMarketActivity | null>(null);
  const [moexActivityLoading, setMoexActivityLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<SegmentId>('overview');
  const [orderBookSnap, setOrderBookSnap] = useState<OrderBookSnapshot | null>(null);
  const [orderBookLoading, setOrderBookLoading] = useState(false);
  const [orderBookErr, setOrderBookErr] = useState<string | null>(null);
  const [orderBookDepth, setOrderBookDepth] = useState<OrderBookDepth>(20);
  const [orderBookUpdatedAt, setOrderBookUpdatedAt] = useState<number | null>(null);
  const [orderBookRefreshing, setOrderBookRefreshing] = useState(false);
  const [tradeLimitPricePreset, setTradeLimitPricePreset] = useState<number | null>(null);
  const [dividendRows, setDividendRows] = useState<MoexDividendRow[]>([]);
  const [dividendLoading, setDividendLoading] = useState(false);

  const [newsLoading, setNewsLoading] = useState(false);
  const [newsErr, setNewsErr] = useState<string | null>(null);
  const [news, setNews] = useState<{ title: string; link: string; pubDate?: string }[]>([]);
  const [intervalTrend, setIntervalTrend] = useState<'up' | 'down' | 'flat' | undefined>(undefined);
  const [companyProfile, setCompanyProfile] = useState<MoexCompanyProfile | null>(null);
  const [tradeModal, setTradeModal] = useState<null | 'buy' | 'sell'>(null);
  const [chartFullscreenOpen, setChartFullscreenOpen] = useState(false);
  /** 0 — «Купить», 1 — «Продать» (только если есть позиция). */
  const [tradeSwipePage, setTradeSwipePage] = useState(0);
  const tradeScrollRef = useRef<React.ElementRef<typeof ScrollView> | null>(null);
  /** Долгое нажатие на график — всплывающее меню переноса в дневник (координаты экрана). */
  const [journalExportAnchor, setJournalExportAnchor] = useState<{
    source: 'chart' | 'orderbook';
    x: number;
    y: number;
  } | null>(null);
  const journalExportOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Игнорируем AbortError от предыдущего запроса новостей при смене подписи/тикера. */
  const newsFetchGenRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const board = moexBoardForAppMarket(market);
    if (!board || !isRubSettlementMarket(market)) {
      setCompanyProfile(null);
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      try {
        const p = await fetchMoexCompanyProfile(symbol, board);
        if (!cancelled) setCompanyProfile(p);
      } catch {
        if (!cancelled) setCompanyProfile(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [market, symbol, reloadKey]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const q = await fetchQuote(market, symbol, { forceRefresh: reloadKey > 0 });
        if (cancelled) return;
        setInstrName(q.name);
        setPrice(q.price);
        setSource(q.source);
        setQuoteStale(!!q.isStale);
        setCachedAtMs(q.cachedAt ?? null);
      } catch (e) {
        if (!cancelled) {
          setErr(e instanceof Error ? e.message : 'Ошибка загрузки');
          setQuoteStale(false);
          setCachedAtMs(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [market, symbol, reloadKey]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setChartBusy(true);
      try {
        const cp = candlePresetByKey(candlePresetKey);
        const lp = linePresetByKey(linePresetKey);
        let c: Candle[] = [];
        if (chartMode !== 'line') {
          if (cp) {
            c = await fetchInstrumentChartCandles(market, symbol, cp.range, {
              candleMode: true,
              candleStep: cp.step,
            });
          }
        } else if (lp) {
          c = await fetchInstrumentChartCandles(market, symbol, lp.range, {
            candleMode: false,
            lineIntervalMin: lp.lineIntervalMin,
          });
        }
        if (!cancelled) setCandles(c);
      } catch {
        if (!cancelled) setCandles([]);
      } finally {
        if (!cancelled) setChartBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [market, symbol, reloadKey, chartMode, candlePresetKey, linePresetKey]);

  useEffect(() => {
    const board = moexBoardForAppMarket(market);
    if (!board || !isRubSettlementMarket(market)) {
      setMoexActivity(null);
      setMoexActivityLoading(false);
      return;
    }
    let cancelled = false;
    setMoexActivity(null);
    const load = async (silent: boolean) => {
      if (!silent) setMoexActivityLoading(true);
      try {
        const a = await fetchMoexMarketActivity(symbol, board);
        if (!cancelled) setMoexActivity(a);
      } catch {
        if (!cancelled) setMoexActivity(null);
      } finally {
        if (!cancelled && !silent) setMoexActivityLoading(false);
      }
    };
    void load(false);
    const id = setInterval(() => {
      void load(true);
    }, 45000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [market, symbol, reloadKey]);

  useEffect(() => {
    if (activeTab === 'dividends' && !isRubSettlementMarket(market)) setActiveTab('overview');
  }, [market, activeTab]);

  useEffect(() => {
    if (activeTab !== 'orderbook') return;
    if (market === 'global') {
      setOrderBookSnap(null);
      setOrderBookErr(null);
      setOrderBookLoading(false);
      setOrderBookRefreshing(false);
      setOrderBookUpdatedAt(null);
      return;
    }
    let cancelled = false;
    const load = async (silent: boolean) => {
      if (!silent) {
        setOrderBookLoading(true);
        setOrderBookErr(null);
      }
      try {
        const s = await fetchInstrumentOrderBook(market, symbol, { depth: orderBookDepth });
        if (!cancelled) {
          setOrderBookSnap(s);
          setOrderBookUpdatedAt(Date.now());
        }
      } catch (e) {
        if (!cancelled) {
          setOrderBookSnap(null);
          setOrderBookErr(e instanceof Error ? e.message : 'Ошибка загрузки');
        }
      } finally {
        if (!cancelled && !silent) setOrderBookLoading(false);
      }
    };
    void load(false);
    const id = setInterval(() => {
      void load(true);
    }, 25000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [activeTab, market, symbol, reloadKey, orderBookDepth]);

  const refreshOrderBook = useCallback(async () => {
    if (market === 'global' || activeTab !== 'orderbook') return;
    setOrderBookRefreshing(true);
    setOrderBookErr(null);
    try {
      const s = await fetchInstrumentOrderBook(market, symbol, { depth: orderBookDepth });
      setOrderBookSnap(s);
      setOrderBookUpdatedAt(Date.now());
    } catch (e) {
      setOrderBookSnap(null);
      setOrderBookErr(e instanceof Error ? e.message : 'Ошибка загрузки');
    } finally {
      setOrderBookRefreshing(false);
    }
  }, [activeTab, market, symbol, orderBookDepth]);

  useEffect(() => {
    if (activeTab !== 'dividends' || !isRubSettlementMarket(market)) return;
    const board = moexBoardForAppMarket(market);
    if (!board) return;
    let cancelled = false;
    setDividendLoading(true);
    (async () => {
      try {
        const r = await fetchMoexDividends(symbol, board);
        if (!cancelled) setDividendRows(r);
      } catch {
        if (!cancelled) setDividendRows([]);
      } finally {
        if (!cancelled) setDividendLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTab, market, symbol, reloadKey]);

  useEffect(() => {
    if (price == null || !Number.isFinite(price)) {
      setIntervalTrend(undefined);
      return;
    }
    let cancelled = false;
    (async () => {
      const t = await fetchTrendFromNetwork(market, symbol, price, quoteChangeIntervalMinutes);
      if (!cancelled) setIntervalTrend(t);
    })();
    return () => {
      cancelled = true;
    };
  }, [market, symbol, price, quoteChangeIntervalMinutes]);

  useEffect(() => {
    if (activeTab !== 'news') return;
    const ac = new AbortController();
    const myGen = ++newsFetchGenRef.current;
    (async () => {
      setNewsLoading(true);
      setNewsErr(null);
      try {
        const query = `${instrName || symbol} ${displaySymbol || symbol}`.trim();
        const items = await fetchGoogleNewsRss(query, 8, { signal: ac.signal });
        if (myGen !== newsFetchGenRef.current) return;
        setNews(items.map((x) => ({ title: x.title, link: x.link, pubDate: x.pubDate })));
      } catch (e) {
        if (myGen !== newsFetchGenRef.current) return;
        setNewsErr(formatNewsFetchError(e));
        setNews([]);
      } finally {
        if (myGen === newsFetchGenRef.current) setNewsLoading(false);
      }
    })();
    return () => {
      ac.abort();
    };
  }, [activeTab, market, symbol, instrName, displaySymbol]);

  const disp = displaySymbol ?? symbol.toUpperCase();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  useEffect(() => {
    if (!route.params.openChartFullscreen) return;
    setChartFullscreenOpen(true);
    navigation.setParams({ openChartFullscreen: undefined });
  }, [route.params.openChartFullscreen, navigation]);

  const chartRangeLabel = useMemo(() => {
    if (chartMode === 'line') {
      return linePresetByKey(linePresetKey)?.label ?? 'Линия';
    }
    return candlePresetByKey(candlePresetKey)?.label ?? 'Свечи';
  }, [chartMode, linePresetKey, candlePresetKey]);

  const intervalShortLabel = useMemo(() => {
    if (chartMode === 'line') {
      const q = QUICK_CHART_PRESETS_LINE.find((p) => p.key === linePresetKey);
      if (q) return q.shortLabel;
      const lp = linePresetByKey(linePresetKey);
      return lp ? CHART_RANGE_SHORT_LABEL[lp.range] : '—';
    }
    const q = QUICK_CHART_PRESETS_CANDLE.find((p) => p.key === candlePresetKey);
    if (q) return q.shortLabel;
    const cp = candlePresetByKey(candlePresetKey);
    return cp ? CHART_RANGE_SHORT_LABEL[cp.range] : '—';
  }, [chartMode, linePresetKey, candlePresetKey]);

  const instrumentRef: JournalInstrumentRef = useMemo(
    () => ({
      market,
      symbol,
      displaySymbol: disp,
      name: instrName || disp,
    }),
    [market, symbol, disp, instrName]
  );

  const navigateToJournalBoard = useCallback(() => {
    navigation.navigate('Main', { screen: 'Journal' });
  }, [navigation]);

  const sendChartToNote = useCallback(() => {
    if (candles.length < 2) return;
    const snap = chartSnapshotFromCandles(candles, chartMode, chartRangeLabel);
    const note = createJournalNoteWithEmbed({
      title: `${disp} · график`,
      body: `Снимок графика · ${chartRangeLabel}`,
      embed: chartEmbedPayload(snap),
      instrument: instrumentRef,
      noteIndex: 0,
    });
    enqueuePendingJournalNote(note);
    navigation.navigate('Main', { screen: 'Journal' });
  }, [candles, chartMode, chartRangeLabel, disp, instrumentRef, navigation]);

  const sendChartToBoard = useCallback(() => {
    if (candles.length < 2) return;
    const snap = chartSnapshotFromCandles(candles, chartMode, chartRangeLabel);
    const card = buildBoardCardWithEmbed({
      embed: chartEmbedPayload(snap),
      title: `${disp} · график`,
      description: `Снимок · ${chartRangeLabel}`,
      instrument: instrumentRef,
      cardIndex: 0,
    });
    enqueuePendingBoardCard(card);
    navigateToJournalBoard();
  }, [candles, chartMode, chartRangeLabel, disp, instrumentRef, navigateToJournalBoard]);

  const closeJournalExportPopover = useCallback(() => {
    if (journalExportOpenTimerRef.current) {
      clearTimeout(journalExportOpenTimerRef.current);
      journalExportOpenTimerRef.current = null;
    }
    setJournalExportAnchor(null);
  }, []);

  const onChartLongPressJournal = useCallback(
    (pos: { absoluteX: number; absoluteY: number }) => {
      closeJournalExportPopover();
      journalExportOpenTimerRef.current = setTimeout(() => {
        journalExportOpenTimerRef.current = null;
        setJournalExportAnchor({ source: 'chart', x: pos.absoluteX, y: pos.absoluteY });
      }, 140);
    },
    [closeJournalExportPopover]
  );

  const onOrderBookLongPressJournal = useCallback(
    (pos: { absoluteX: number; absoluteY: number }) => {
      if (!orderBookSnap) return;
      closeJournalExportPopover();
      journalExportOpenTimerRef.current = setTimeout(() => {
        journalExportOpenTimerRef.current = null;
        setJournalExportAnchor({ source: 'orderbook', x: pos.absoluteX, y: pos.absoluteY });
      }, 140);
    },
    [orderBookSnap, closeJournalExportPopover]
  );

  const sendChartToNoteFromPopover = useCallback(() => {
    closeJournalExportPopover();
    sendChartToNote();
  }, [closeJournalExportPopover, sendChartToNote]);

  const sendChartToBoardFromPopover = useCallback(() => {
    closeJournalExportPopover();
    sendChartToBoard();
  }, [closeJournalExportPopover, sendChartToBoard]);

  useEffect(
    () => () => {
      if (journalExportOpenTimerRef.current) clearTimeout(journalExportOpenTimerRef.current);
    },
    []
  );

  const sendOrderBookToBoard = useCallback(() => {
    if (!orderBookSnap) return;
    const card = buildBoardCardWithEmbed({
      embed: orderBookEmbedPayload(orderBookSnap),
      title: `${disp} · стакан`,
      description: `Снимок · ${new Date().toLocaleString('ru-RU')}`,
      instrument: instrumentRef,
      cardIndex: 0,
    });
    enqueuePendingBoardCard(card);
    navigateToJournalBoard();
  }, [orderBookSnap, disp, instrumentRef, navigateToJournalBoard]);

  const sendOrderBookToNote = useCallback(() => {
    if (!orderBookSnap) return;
    const note = createJournalNoteWithEmbed({
      title: `${disp} · стакан`,
      body: `Снимок стакана · ${new Date().toLocaleString('ru-RU')}`,
      embed: orderBookEmbedPayload(orderBookSnap),
      instrument: instrumentRef,
      noteIndex: 0,
    });
    enqueuePendingJournalNote(note);
    navigation.navigate('Main', { screen: 'Journal' });
  }, [orderBookSnap, disp, instrumentRef, navigation]);

  const sendOrderBookToNoteFromPopover = useCallback(() => {
    closeJournalExportPopover();
    sendOrderBookToNote();
  }, [closeJournalExportPopover, sendOrderBookToNote]);

  const sendOrderBookToBoardFromPopover = useCallback(() => {
    closeJournalExportPopover();
    sendOrderBookToBoard();
  }, [closeJournalExportPopover, sendOrderBookToBoard]);

  /** Видно всегда (и при загрузке/ошибке): из маршрута или mkDesc по тикеру/имени. */
  const resolvedDescription = useMemo(() => {
    const d = typeof description === 'string' ? description.trim() : '';
    if (d) return d;
    const label = (instrName ?? '').trim() || disp || symbol;
    return mkDesc(market, label, symbol);
  }, [description, market, instrName, disp, symbol]);

  const change =
    candles.length >= 2
      ? ((candles[candles.length - 1].close - candles[0].close) / candles[0].close) * 100
      : 0;
  const chColor = change >= 0 ? colors.green : colors.red;
  const priceDec = market === 'crypto' && (price ?? 0) < 10 ? 4 : 2;

  const forecast = useMemo(() => {
    if (candles.length < 5) return null;
    const closes = candles.map((c) => c.close);
    const n = closes.length;
    const win20 = Math.min(20, n);
    const slice20 = closes.slice(n - win20);
    const sma20 = slice20.reduce((a, b) => a + b, 0) / slice20.length;

    const last = closes[n - 1];
    const dir = last >= sma20 ? 'вверх' : 'вниз';

    const k = slice20.length;
    const xs = Array.from({ length: k }, (_, i) => i);
    const xMean = (k - 1) / 2;
    const yMean = sma20;
    let num = 0;
    let den = 0;
    for (let i = 0; i < k; i++) {
      const dx = xs[i] - xMean;
      num += dx * (slice20[i] - yMean);
      den += dx * dx;
    }
    const slope = den === 0 ? 0 : num / den;
    const predictedNext = last + slope;

    const min = Math.min(...slice20);
    const max = Math.max(...slice20);

    return { dir, sma20, predictedNext, min, max };
  }, [candles]);

  const inWatch = has(market, symbol);

  const holdingForSymbol = useMemo(
    () => holdings.find((h) => h.market === market && h.symbol.toUpperCase() === symbol.toUpperCase()) ?? null,
    [holdings, market, symbol]
  );

  const canSellPosition = useMemo(
    () => holdingForSymbol != null && holdingForSymbol.quantity > 0,
    [holdingForSymbol]
  );

  const dividendsForSymbol = useMemo(() => {
    const sym = symbol.toUpperCase();
    return transactions
      .filter((t): t is DividendTransaction => isDividendTransaction(t))
      .filter((t) => t.market === market && t.symbol.toUpperCase() === sym)
      .reduce((s, t) => s + t.amount, 0);
  }, [transactions, market, symbol]);

  useEffect(() => {
    void recordInstrumentVisit(market, symbol);
  }, [market, symbol]);

  const instrumentLimits = useMemo(
    () =>
      limitOrders.filter(
        (o) => o.market === market && o.symbol.toUpperCase() === symbol.toUpperCase()
      ),
    [limitOrders, market, symbol]
  );

  const segmentTabs = useMemo(() => {
    const t: { id: SegmentId; label: string }[] = [
      { id: 'overview', label: 'Обзор' },
      { id: 'orderbook', label: 'Стакан' },
      { id: 'limits', label: 'Лимитные заявки' },
    ];
    if (isRubSettlementMarket(market)) t.push({ id: 'dividends', label: 'Дивиденды' });
    t.push({ id: 'news', label: 'Новости' });
    t.push({ id: 'analysis', label: 'Анализ' });
    return t;
  }, [market]);

  const nameLine =
    instrName.trim().length > 0
      ? instrName
      : loading
        ? 'Загрузка…'
        : err
          ? ''
          : '';

  const openTrade = (side: 'buy' | 'sell') => {
    if (price == null) return;
    setTradeLimitPricePreset(null);
    setTradeModal(side);
  };

  const onOrderBookLevelPress = useCallback(
    (side: 'bid' | 'ask', levelPrice: number) => {
      setTradeLimitPricePreset(levelPrice);
      setTradeModal(side === 'bid' ? 'buy' : 'sell');
    },
    []
  );

  const limitPricesForBook = useMemo(
    () => instrumentLimits.map((o) => o.limitPrice),
    [instrumentLimits]
  );

  const quoteReady = !loading && !err;
  const tradePillW = useMemo(() => Math.min(280, Math.max(200, windowWidth - 56)), [windowWidth]);
  const tradeBarReserve = quoteReady ? (canSellPosition ? 72 : 52) + Math.max(insets.bottom, 8) : 0;
  const scrollContentBottomPad = 32 + insets.bottom + tradeBarReserve;

  const onTradeSwipeEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      const page = Math.round(x / Math.max(1, tradePillW));
      setTradeSwipePage(page >= 1 ? 1 : 0);
    },
    [tradePillW]
  );

  useEffect(() => {
    if (!quoteReady) return;
    setTradeSwipePage(0);
    const id = requestAnimationFrame(() => {
      if (canSellPosition) {
        tradeScrollRef.current?.scrollTo({ x: 0, y: 0, animated: false });
      }
    });
    return () => cancelAnimationFrame(id);
  }, [quoteReady, tradePillW, market, symbol, canSellPosition]);

  return (
    <>
    <View style={styles.screenWrap}>
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={{ paddingBottom: scrollContentBottomPad }}
      nestedScrollEnabled
      refreshControl={
        activeTab === 'orderbook' && market !== 'global' ? (
          <RefreshControl
            refreshing={orderBookRefreshing}
            onRefresh={refreshOrderBook}
            tintColor={colors.blue}
            colors={[colors.blue]}
          />
        ) : undefined
      }
    >
      <View style={styles.headerRow}>
        <AssetIcon market={market} symbol={symbol} size={48} />
        <View style={styles.headerTitleCol}>
          <Text style={styles.ticker}>{disp}</Text>
          {nameLine ? <Text style={styles.name}>{nameLine}</Text> : null}
        </View>
        <Pressable
          style={styles.watchBtn}
          onPress={() =>
            toggle({
              market,
              symbol,
              displaySymbol: disp,
              name: instrName || disp,
            })
          }
        >
          <Text style={styles.watchText}>{inWatch ? '★ В избранном' : '☆ В избранное'}</Text>
        </Pressable>
      </View>
      {resolvedDescription ? <Text style={styles.desc}>{resolvedDescription}</Text> : null}

      <ContextHintBanner hintKey="screen_instrument_trade_v1" title="Карточка инструмента">
        График и стакан зависят от рынка. Заявку можно отправить кнопкой «Купить» / «Продать»; лимитки отображаются в
        профиле позиции и на главной.
      </ContextHintBanner>

      {quoteRefreshMeta && quoteRefreshMeta.failures > 0 ? (
        <QuoteCacheHint
          variant="portfolio"
          failures={quoteRefreshMeta.failures}
          total={quoteRefreshMeta.total}
          onPress={() => void refreshLastPrices()}
        />
      ) : null}

      {loading ? (
        <View style={[styles.center, { paddingVertical: 12 }]}>
          <ActivityIndicator color={colors.blue} />
        </View>
      ) : null}
      {err ? (
        <View style={{ paddingBottom: 16 }}>
          <Text style={styles.err}>{err}</Text>
          <Pressable
            style={styles.retryBtn}
            onPress={() => setReloadKey((k) => k + 1)}
            accessibilityLabel="Повторить загрузку котировки"
          >
            <Text style={styles.retryBtnText}>Повторить</Text>
          </Pressable>
        </View>
      ) : null}
      {!loading && !err ? (
        <>
          {quoteStale ? (
            <View style={styles.staleBanner}>
              <Text style={styles.staleBannerText}>
                Показан курс из кэша (сеть или биржа недоступны).
                {cachedAtMs != null ? ` Сохранено: ${new Date(cachedAtMs).toLocaleString('ru-RU')}.` : ''}
              </Text>
              <Pressable
                style={[styles.retryBtn, { marginTop: 8 }]}
                onPress={() => setReloadKey((k) => k + 1)}
                accessibilityLabel="Обновить котировку из сети"
              >
                <Text style={styles.retryBtnText}>Обновить</Text>
              </Pressable>
            </View>
          ) : null}
          <Text style={styles.price}>
            {price != null ? `${price.toFixed(priceDec)} ${isRubSettlementMarket(market) ? '₽' : '$'}` : '—'}
          </Text>
          {candles.length >= 2 ? (
            <Text style={[styles.ch, { color: chColor }]}>
              {change >= 0 ? '+' : ''}
              {change.toFixed(2)}% за период
            </Text>
          ) : null}
          <Text style={styles.src}>Источник: {source}</Text>

          <InstrumentWhatIfCard
            market={market}
            price={price}
            priceDecimals={priceDec}
            holding={holdingForSymbol}
          />

          <InstrumentSegmentTabs
            tabs={segmentTabs}
            activeId={activeTab}
            onChange={(id) => setActiveTab(id as SegmentId)}
            colors={{ text: colors.text, muted: colors.muted, border: colors.border, blue: colors.blue }}
          />

          {activeTab === 'overview' ? (
            <>
              <View style={styles.chartCard}>
                <View style={styles.chartHeaderRow}>
                  <Text style={styles.chartTitle}>График</Text>
                  <Pressable
                    onPress={() => setChartFullscreenOpen(true)}
                    style={styles.chartFullscreenBtn}
                    accessibilityLabel="Полноэкранный график"
                  >
                    <Ionicons name="expand-outline" size={22} color={colors.text} />
                  </Pressable>
                </View>
                <ChartCarouselControls
                  carouselWidth={windowWidth - 56}
                  chartMode={chartMode}
                  onChartModeChange={setChartMode}
                  linePresetKey={linePresetKey}
                  candlePresetKey={candlePresetKey}
                  onLinePresetKey={setLinePresetKey}
                  onCandlePresetKey={setCandlePresetKey}
                  colors={{
                    text: colors.text,
                    muted: colors.muted,
                    border: colors.border,
                    blue: colors.blue,
                    card: colors.card,
                    surfaceMuted: colors.surfaceMuted,
                  }}
                  isDark={isDark}
                />
                <PriceChart
                  candles={candles}
                  mode={chartMode}
                  accent={change >= 0 ? colors.green : colors.red}
                  upColor={colors.green}
                  downColor={colors.red}
                  gridColor={colors.border}
                  mutedColor={colors.muted}
                  intervalTrend={intervalTrend}
                  intervalLabel={intervalPickLabel ? `Δ ${intervalPickLabel}` : undefined}
                  tinvestVariant
                  priceDecimals={priceDec}
                  interactive
                  enableHorizontalPan
                  crosshairFingerScrub
                  crosshairGuideColor={colors.blue}
                  crosshairTooltipColors={{ fill: colors.card, text: '#ffffff' }}
                  loading={chartBusy && candles.length === 0}
                  refreshing={chartBusy && candles.length > 0}
                  onLongPressJournal={candles.length >= 2 ? onChartLongPressJournal : undefined}
                />
                {isRubSettlementMarket(market) ? (
                  moexActivityLoading && !moexActivity ? (
                    <View style={{ paddingVertical: 14, alignItems: 'center' }}>
                      <ActivityIndicator color={colors.blue} />
                      <Text style={[styles.activityHint, { marginTop: 8 }]}>Данные биржи…</Text>
                    </View>
                  ) : (
                    <View style={styles.activityRow}>
                      <View style={styles.activityChip}>
                        <Text style={styles.activityVal}>
                          {moexActivity != null ? moexActivity.numTrades.toLocaleString('ru-RU') : '—'}
                        </Text>
                        <Text style={styles.activityLbl}>сделок за сессию</Text>
                        <Text style={styles.activityHint}>Число сделок по инструменту (MOEX)</Text>
                      </View>
                      <View style={styles.activityChip}>
                        <Text style={styles.activityVal}>
                          {moexActivity != null ? moexActivity.depthLots.toLocaleString('ru-RU') : '—'}
                        </Text>
                        <Text style={styles.activityLbl}>лотов в стакане</Text>
                        <Text style={styles.activityHint}>Сумма заявок bid+offer (видимая глубина)</Text>
                      </View>
                      <View style={styles.activityChip}>
                        <Text style={styles.activityVal}>
                          {moexActivity != null ? moexActivity.volumeLotsToday.toLocaleString('ru-RU') : '—'}
                        </Text>
                        <Text style={styles.activityLbl}>лотов за день</Text>
                        <Text style={styles.activityHint}>Объём торгов в лотах (VOLTODAY)</Text>
                      </View>
                    </View>
                  )
                ) : null}
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Прогноз</Text>
                {forecast ? (
                  <>
                    <Text style={styles.forecastLine}>
                      Технический прогноз: вероятное движение{' '}
                      <Text style={{ color: forecast.dir === 'вверх' ? colors.green : colors.red, fontWeight: '800' }}>
                        {forecast.dir === 'вверх' ? 'вверх' : 'вниз'}
                      </Text>
                    </Text>
                    <Text style={styles.forecastLine}>
                      SMA(20): {forecast.sma20.toFixed(priceDec)} · Диапазон: {forecast.min.toFixed(priceDec)}–{forecast.max.toFixed(priceDec)}
                    </Text>
                    <Text style={styles.forecastBig}>Оценка ближайшей цены (по тренду свечей): {forecast.predictedNext.toFixed(priceDec)}{' '}
                      {isRubSettlementMarket(market) ? '₽' : '$'}</Text>
                  </>
                ) : (
                  <Text style={styles.muted}>Недостаточно данных</Text>
                )}
              </View>

              {holdingForSymbol != null && holdingForSymbol.quantity > 0 ? (
                <InstrumentPositionSummaryCard
                  market={market}
                  holding={holdingForSymbol}
                  price={price}
                  priceDecimals={priceDec}
                  dividendsReceived={dividendsForSymbol}
                />
              ) : null}

              {companyProfile ? (
                <CompanyAboutCard
                  aboutText={companyProfile.aboutText}
                  primaryMetrics={companyProfile.primaryMetrics}
                  allMetrics={companyProfile.allMetrics}
                  colors={{
                    card: colors.card,
                    text: colors.text,
                    muted: colors.muted,
                    border: colors.border,
                    blue: colors.blue,
                  }}
                />
              ) : null}
              {market === 'crypto' ? (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>О инструменте</Text>
                  <Text style={styles.muted}>
                    Спотовая пара на Binance. Торгуйте с осторожностью: волатильность крипторынка высока.
                  </Text>
                </View>
              ) : null}
              {market === 'global' ? (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>О инструменте</Text>
                  <Text style={styles.muted}>
                    Котировки и исторические данные из внешних источников (Yahoo Finance / Stooq). Не является инвестиционной
                    рекомендацией.
                  </Text>
                </View>
              ) : null}
            </>
          ) : null}

          {activeTab === 'orderbook' ? (
            <View style={styles.tabContent}>
              <OrderBookPanel
                market={market}
                snapshot={orderBookSnap}
                loading={orderBookLoading}
                error={orderBookErr}
                priceDecimals={priceDec}
                depth={orderBookDepth}
                onDepthChange={setOrderBookDepth}
                updatedAt={orderBookUpdatedAt}
                onLevelPress={onOrderBookLevelPress}
                limitPrices={limitPricesForBook}
                onLongPressJournal={market !== 'global' && orderBookSnap ? onOrderBookLongPressJournal : undefined}
                colors={{
                  text: colors.text,
                  muted: colors.muted,
                  border: colors.border,
                  green: colors.green,
                  red: colors.red,
                  card: colors.card,
                  blue: colors.blue,
                }}
              />
            </View>
          ) : null}

          {activeTab === 'limits' ? (
            <View style={[styles.card, styles.tabContent]}>
              <Text style={styles.cardTitle}>Лимитные заявки</Text>
              <InstrumentLimitsPanel
                orders={instrumentLimits}
                priceDecimals={priceDec}
                onCancel={cancelLimitOrder}
                colors={{
                  text: colors.text,
                  muted: colors.muted,
                  border: colors.border,
                  card: colors.card,
                  green: colors.green,
                  red: colors.red,
                  blue: colors.blue,
                }}
              />
            </View>
          ) : null}

          {activeTab === 'dividends' && isRubSettlementMarket(market) ? (
            <View style={styles.tabContent}>
              <InstrumentDividendsPanel
                rows={dividendRows}
                loading={dividendLoading}
                currentPrice={price}
                currencySuffix={isRubSettlementMarket(market) ? '₽' : '$'}
                colors={{
                  text: colors.text,
                  muted: colors.muted,
                  border: colors.border,
                  card: colors.card,
                }}
              />
            </View>
          ) : null}

          {activeTab === 'news' ? (
            <View style={[styles.card, styles.tabContent]}>
              <Text style={styles.cardTitle}>Новости</Text>
              {newsLoading ? (
                <View style={styles.newsLoading}>
                  <ActivityIndicator color={colors.blue} />
                </View>
              ) : newsErr ? (
                <Text style={styles.muted}>{newsErr}</Text>
              ) : news.length === 0 ? (
                <Text style={styles.muted}>Нет новостей</Text>
              ) : (
                <View style={styles.newsList}>
                  {news.map((n, idx) => (
                    <Pressable
                      key={`${n.link}-${idx}`}
                      style={styles.newsItem}
                      onPress={() => {
                        void Linking.openURL(n.link);
                      }}
                    >
                      <Text style={styles.newsTitle} numberOfLines={3}>
                        {n.title}
                      </Text>
                      {n.pubDate ? <Text style={styles.newsDate}>{new Date(n.pubDate).toLocaleDateString('ru-RU')}</Text> : null}
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          ) : null}

          {activeTab === 'analysis' ? (
            <View style={[styles.card, styles.tabContent]}>
              <Text style={styles.cardTitle}>Анализ (ИИ-тренер)</Text>
              <InstrumentAdvisorPanel
                market={market}
                symbol={symbol}
                displaySymbol={disp}
                name={instrName || disp}
                descriptionLine={resolvedDescription}
                price={price}
                priceDecimals={priceDec}
                source={source}
                quoteStale={quoteStale}
                chartChangePercent={candles.length >= 2 ? change : null}
                intervalTrend={intervalTrend}
                forecast={forecast}
                holding={holdingForSymbol}
                dividendsReceivedRub={dividendsForSymbol}
                limitOrders={instrumentLimits}
                moexActivity={moexActivity}
                inWatchlist={inWatch}
                lastPrices={lastPrices}
                quoteTrend={quoteTrend}
              />
            </View>
          ) : null}
        </>
      ) : null}
    </ScrollView>
      {quoteReady ? (
        <View style={[styles.tradeBarWrap, { paddingBottom: Math.max(insets.bottom, 10) + 6 }]} pointerEvents="box-none">
          <View style={[styles.tradeSwipeOuter, { width: tradePillW }]} accessibilityLabel="Сделка">
            {canSellPosition ? (
              <ScrollView
                ref={tradeScrollRef}
                horizontal
                pagingEnabled
                bounces={false}
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                onMomentumScrollEnd={onTradeSwipeEnd}
                style={{ width: tradePillW }}
              >
                <Pressable
                  style={[
                    styles.tradePillPage,
                    { width: tradePillW, backgroundColor: `${colors.green}D9` },
                    price == null ? styles.tradeBtnDisabled : null,
                  ]}
                  onPress={() => openTrade('buy')}
                  disabled={price == null}
                  accessibilityRole="button"
                  accessibilityLabel="Купить"
                >
                  <Text style={styles.tradeBtnText}>Купить</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.tradePillPage,
                    { width: tradePillW, backgroundColor: `${colors.red}D9` },
                    price == null ? styles.tradeBtnDisabled : null,
                  ]}
                  onPress={() => openTrade('sell')}
                  disabled={price == null}
                  accessibilityRole="button"
                  accessibilityLabel="Продать"
                >
                  <Text style={styles.tradeBtnText}>Продать</Text>
                </Pressable>
              </ScrollView>
            ) : (
              <Pressable
                style={[
                  styles.tradePillPage,
                  { width: tradePillW, backgroundColor: `${colors.green}D9` },
                  price == null ? styles.tradeBtnDisabled : null,
                ]}
                onPress={() => openTrade('buy')}
                disabled={price == null}
                accessibilityRole="button"
                accessibilityLabel="Купить"
              >
                <Text style={styles.tradeBtnText}>Купить</Text>
              </Pressable>
            )}
          </View>
          {canSellPosition ? (
            <View style={styles.tradeDotsRow}>
              <View style={[styles.tradeDot, { opacity: tradeSwipePage === 0 ? 1 : 0.35 }]} />
              <View style={[styles.tradeDot, { opacity: tradeSwipePage === 1 ? 1 : 0.35 }]} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
    <Modal
      visible={journalExportAnchor != null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={closeJournalExportPopover}
    >
      <View style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: modalBackdrop }} onPress={closeJournalExportPopover} />
        {journalExportAnchor ? (
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              left: Math.max(
                12,
                Math.min(journalExportAnchor.x - 146, windowWidth - 292 - 12)
              ),
              top: Math.max(insets.top + 10, journalExportAnchor.y - 210),
              width: 292,
            }}
          >
            <View
              style={{
                borderRadius: 16,
                backgroundColor: modalSurface(colors.card),
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
                padding: 14,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.12,
                shadowRadius: 12,
                elevation: 8,
              }}
            >
              <View
                style={{
                  alignSelf: 'center',
                  width: 36,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: colors.border,
                  marginBottom: 10,
                }}
              />
              <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 6 }}>
                {journalExportAnchor.source === 'orderbook' ? 'Снимок стакана' : 'Снимок графика'}
              </Text>
              <Text style={{ fontSize: 13, lineHeight: 18, color: colors.muted, marginBottom: 14 }}>
                {journalExportAnchor.source === 'orderbook'
                  ? 'Удерживайте область стакана, чтобы открыть это меню. Снимок можно перенести на доску или в заметку.'
                  : 'Удерживайте график, чтобы открыть это меню. Снимок можно перенести на доску или в заметку. Графики X–Y добавляются на доске отдельно.'}
              </Text>
              <Pressable
                onPress={
                  journalExportAnchor.source === 'orderbook'
                    ? sendOrderBookToBoardFromPopover
                    : sendChartToBoardFromPopover
                }
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingVertical: 12,
                  paddingHorizontal: 12,
                  borderRadius: 12,
                  backgroundColor: colors.surfaceMuted,
                  marginBottom: 8,
                }}
                android_ripple={{ color: `${colors.blue}22` }}
              >
                <Ionicons name="clipboard-outline" size={22} color={colors.blue} />
                <Text style={{ flex: 1, fontWeight: '800', fontSize: 15, color: colors.text }}>На доску</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
              <Pressable
                onPress={
                  journalExportAnchor.source === 'orderbook'
                    ? sendOrderBookToNoteFromPopover
                    : sendChartToNoteFromPopover
                }
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingVertical: 12,
                  paddingHorizontal: 12,
                  borderRadius: 12,
                  backgroundColor: colors.surfaceMuted,
                }}
                android_ripple={{ color: `${colors.blue}22` }}
              >
                <Ionicons name="document-text-outline" size={22} color={colors.blue} />
                <Text style={{ flex: 1, fontWeight: '800', fontSize: 15, color: colors.text }}>В заметку</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
    <InstrumentChartFullscreenModal
      visible={chartFullscreenOpen}
      onClose={() => setChartFullscreenOpen(false)}
      market={market}
      symbol={symbol}
      displaySymbol={disp}
      instrName={instrName || disp}
      price={price}
      priceDec={priceDec}
      isRub={isRubSettlementMarket(market)}
      changePct={change}
      candles={candles}
      chartMode={chartMode}
      onChartModeChange={setChartMode}
      linePresetKey={linePresetKey}
      candlePresetKey={candlePresetKey}
      onLinePresetKey={setLinePresetKey}
      onCandlePresetKey={setCandlePresetKey}
      chartBusy={chartBusy}
      intervalTrend={intervalTrend}
      intervalLabel={intervalPickLabel ? `Δ ${intervalPickLabel}` : undefined}
      intervalShortLabel={intervalShortLabel}
      onLongPressJournal={candles.length >= 2 ? onChartLongPressJournal : undefined}
      onBuy={() => {
        openTrade('buy');
      }}
      canSell={canSellPosition}
      onSell={() => {
        openTrade('sell');
      }}
      onChartExportBoard={candles.length >= 2 ? sendChartToBoard : undefined}
      onChartExportNote={candles.length >= 2 ? sendChartToNote : undefined}
      onSearch={() => {
        setChartFullscreenOpen(false);
        navigation.navigate('CompareInstruments', { market });
      }}
      onOrders={() => {
        setChartFullscreenOpen(false);
        setActiveTab('limits');
      }}
    />
    <InstrumentTradeModal
      visible={tradeModal != null}
      side={tradeModal === 'sell' ? 'sell' : 'buy'}
      onClose={() => {
        setTradeModal(null);
        setTradeLimitPricePreset(null);
      }}
      market={market}
      symbol={symbol}
      displaySymbol={disp}
      name={instrName || disp}
      initialLimitPrice={tradeLimitPricePreset}
    />
    </>
  );
}
