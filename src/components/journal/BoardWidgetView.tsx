import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  LayoutChangeEvent,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextStyle,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Reanimated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Polyline, Rect } from 'react-native-svg';
import { useBoardItemHintsVisible } from '../../context/BoardItemHintsContext';
import { usePortfolio } from '../../context/PortfolioContext';
import { useTheme } from '../../context/ThemeContext';
import { useWatchlist } from '../../context/WatchlistContext';
import { NeomorphShadow } from '../ui/NeomorphShadow';
import { neumorphicInsetSurface } from '../../theme/softUi';
import type { ThemeTokens } from '../../theme/tokens';
import type {
  BoardEvent,
  BoardQuoteViewMode,
  BoardWeatherPlace,
  BoardWidget,
  BoardWidgetConfig,
  BoardWidgetKind,
  JournalInstrumentRef,
} from '../../journal/journalTypes';
import { BoardWidgetCalendarSplitPanel, isSameCalendarDay } from './BoardWidgetCalendarSplitPanel';
import { fetchGoogleNewsRss, formatNewsFetchError } from '../../services/newsRss';
import { loadBlockedDomains } from '../../services/newsUserData';
import { fetchInstrumentOrderBook } from '../../services/instrumentOrderBook';
import { fetchInstrumentChartCandles } from '../../services/quotes';
import type { Candle } from '../../types';
import { filterNewsByBlockedDomains, onlyRecent24h } from '../../utils/newsFormat';
import { holdingKey } from '../../utils/portfolio';
import { fetchWithTimeout } from '../../utils/fetchWithTimeout';
import { StickyHoldTraceOverlay } from './StickyHoldTraceOverlay';

const HOLD_MS = 520;
const CORNER_RX = 12;
const HOLD_MOVE_PX = 14;
const EDGE = 52;
const STEP = 9;
const DOUBLE_TAP_MS = 420;
const STICKY_EXPAND_SPRING = { damping: 18, stiffness: 205, mass: 0.82 } as const;

type BoardZoomBoardRef = {
  nudgePan: (dx: number, dy: number) => void;
  getScale: () => number;
};

type BoardViewportRef = {
  pageX: number;
  pageY: number;
  width: number;
  height: number;
};

type Colors = {
  text: string;
  muted: string;
  border: string;
  blue: string;
  green: string;
  red: string;
  card: string;
  surfaceMuted: string;
};

type Props = {
  widget: BoardWidget;
  colors: Colors;
  holdTraceColor: string;
  /** Ширина холста — как у стикеров, для плавного разворачивания. */
  canvasW: number;
  /** Развёрнут ли виджет (калькулятор, котировки) — одиночный тап. */
  isExpanded: boolean;
  onToggleExpand?: () => void;
  weatherDropdownOpen?: boolean;
  newsDropdownOpen?: boolean;
  onRequestWeatherDropdown?: () => void;
  onRequestNewsDropdown?: () => void;
  onMove: (id: string, x: number, y: number) => void;
  onDragActive: (active: boolean) => void;
  onOpenMenu: (widget: BoardWidget) => void;
  onUpdateConfig: (id: string, config: BoardWidgetConfig) => void;
  onRequestMarketPick?: (widgetId: string, kind: 'news_headlines' | 'quote_spark') => void;
  /** Полноэкранный график инструмента (экран «Инструмент»). */
  onOpenQuoteInstrumentFullscreen?: (instr: JournalInstrumentRef) => void;
  /** События журнала (для виджета календаря на доске). */
  boardEvents?: BoardEvent[];
  onRequestCalendarAddEvent?: (widgetId: string) => void;
  onToggleCalendarEventDone?: (eventId: string) => void;
  boardZoomRef?: React.RefObject<BoardZoomBoardRef | null>;
  boardViewportRef?: React.MutableRefObject<BoardViewportRef | null>;
  isDragHighlighted?: boolean;
  boardSimplified?: boolean;
  holdDurationMs?: number;
};

function widgetIcon(kind: BoardWidgetKind): keyof typeof Ionicons.glyphMap {
  switch (kind) {
    case 'portfolio_balance':
      return 'wallet-outline';
    case 'calculator':
      return 'calculator-outline';
    case 'quote_spark':
      return 'pulse-outline';
    case 'news_headlines':
      return 'newspaper-outline';
    case 'weather':
      return 'partly-sunny-outline';
    case 'watchlist':
      return 'list-outline';
    case 'clock':
      return 'time-outline';
    case 'economic_calendar':
      return 'calendar-outline';
    default:
      return 'apps-outline';
  }
}

function widgetHeaderLabel(kind: BoardWidgetKind): string {
  switch (kind) {
    case 'portfolio_balance':
      return 'Портфель';
    case 'calculator':
      return 'Калькулятор';
    case 'quote_spark':
      return 'Котировка';
    case 'news_headlines':
      return 'Новости';
    case 'weather':
      return 'Погода';
    case 'watchlist':
      return 'Список';
    case 'clock':
      return 'Часы';
    case 'economic_calendar':
      return 'Календарь';
    default:
      return 'Виджет';
  }
}

const SOFT_CALC_OPERATOR_ORANGE = '#ff6b4a';

function isSingleNumericToken(s: string): boolean {
  const t = s.trim();
  return t.length > 0 && /^-?(\d+\.?\d*|\.\d+)$/.test(t);
}

function tryEvalCalc(expr: string): string {
  const t = expr.trim();
  if (!t) return '0';
  if (t.length > 48) return 'Err';
  if (!/^[\d\s+\-*/.()]+$/.test(t)) return 'Err';
  try {
    const v = Function(`"use strict"; return (${t})`)();
    if (typeof v !== 'number' || !Number.isFinite(v)) return 'Err';
    const rounded = Math.abs(v) > 1e12 ? v : Math.round(v * 1e9) / 1e9;
    return String(rounded);
  } catch {
    return 'Err';
  }
}

function wmoCodeRu(code: number): string {
  if (code === 0) return 'Ясно';
  if (code <= 3) return 'Облачно';
  if (code <= 48) return 'Туман';
  if (code <= 57) return 'Морось';
  if (code <= 67) return 'Дождь';
  if (code <= 77) return 'Снег';
  if (code <= 82) return 'Ливень';
  if (code <= 86) return 'Снегопад';
  if (code <= 99) return 'Гроза';
  return 'Погода';
}

async function fetchOpenMeteoCurrent(lat: number, lon: number): Promise<{ temp: number; code: number } | null> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&timezone=auto`;
    const res = await fetchWithTimeout(url, { timeoutMs: 14_000 });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      current?: { temperature_2m?: number; weather_code?: number };
    };
    const t = j.current?.temperature_2m;
    const c = j.current?.weather_code;
    if (typeof t !== 'number' || !Number.isFinite(t)) return null;
    return { temp: t, code: typeof c === 'number' ? c : 0 };
  } catch {
    return null;
  }
}

async function geocodeCity(name: string): Promise<{ lat: number; lon: number; label: string } | null> {
  const q = name.trim();
  if (!q) return null;
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=ru`;
    const res = await fetchWithTimeout(url, { timeoutMs: 14_000 });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      results?: { name: string; latitude: number; longitude: number; country?: string }[];
    };
    const r = j.results?.[0];
    if (!r || typeof r.latitude !== 'number' || typeof r.longitude !== 'number') return null;
    const label = r.country ? `${r.name}, ${r.country}` : r.name;
    return { lat: r.latitude, lon: r.longitude, label };
  } catch {
    return null;
  }
}

function quoteViewLabel(m: BoardQuoteViewMode): string {
  switch (m) {
    case 'chart':
      return 'График';
    case 'orderbook':
      return 'Стакан';
    case 'candle':
      return 'Свечи';
    default:
      return '';
  }
}

function cycleQuoteView(m: BoardQuoteViewMode): BoardQuoteViewMode {
  if (m === 'chart') return 'orderbook';
  if (m === 'orderbook') return 'candle';
  return 'chart';
}

/** Пружинное уменьшение при нажатии клавиши калькулятора. */
function CalcKeyAnim({ onPress, children }: { onPress: () => void; children: React.ReactNode }) {
  const scale = useRef(new Animated.Value(1)).current;
  const pressIn = () => {
    Animated.spring(scale, {
      toValue: 0.93,
      useNativeDriver: true,
      friction: 7,
      tension: 400,
    }).start();
  };
  const pressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      friction: 7,
      tension: 400,
    }).start();
  };
  return (
    <Pressable
      onPress={onPress}
      onPressIn={pressIn}
      onPressOut={pressOut}
      style={{ flex: 1, alignSelf: 'stretch' }}
    >
      <Animated.View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', transform: [{ scale }] }}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

function CalculatorKeypad({
  colors,
  display,
  setDisplay,
  onInteraction,
  softUi,
  isDark,
  tokens,
  operatorColor,
  onClearExpr,
  onExprCommitted,
}: {
  colors: Colors;
  display: string;
  setDisplay: React.Dispatch<React.SetStateAction<string>>;
  onInteraction: () => void;
  softUi: boolean;
  isDark: boolean;
  tokens: ThemeTokens;
  operatorColor: string;
  onClearExpr: () => void;
  onExprCommitted: (expr: string) => void;
}) {
  const append = useCallback(
    (ch: string) => {
      onInteraction();
      onClearExpr();
      setDisplay((d) => {
        if (d === 'Err') return ch === '.' ? '0.' : ch;
        if (ch === '.' && d.includes('.')) {
          const parts = d.split(/[\s+\-*/()]/);
          const last = parts[parts.length - 1] ?? '';
          if (last.includes('.')) return d;
        }
        if (d === '0' && /[\d]/.test(ch) && ch !== '.') return ch;
        return d + ch;
      });
    },
    [onClearExpr, onInteraction, setDisplay]
  );

  const backspace = useCallback(() => {
    onInteraction();
    onClearExpr();
    setDisplay((d) => {
      if (d === 'Err' || d.length <= 1) return '0';
      return d.slice(0, -1) || '0';
    });
  }, [onClearExpr, onInteraction, setDisplay]);

  const clearAll = useCallback(() => {
    onInteraction();
    onClearExpr();
    setDisplay('0');
  }, [onClearExpr, onInteraction, setDisplay]);

  const toggleSign = useCallback(() => {
    onInteraction();
    onClearExpr();
    setDisplay((d) => {
      if (d === 'Err') return '0';
      if (!isSingleNumericToken(d)) return d;
      const t = d.trim();
      if (t.startsWith('-')) return t.slice(1) || '0';
      return `-${t}`;
    });
  }, [onClearExpr, onInteraction, setDisplay]);

  const percent = useCallback(() => {
    onInteraction();
    onClearExpr();
    setDisplay((d) => {
      if (d === 'Err' || !isSingleNumericToken(d)) return d;
      const n = Number(d.trim());
      if (!Number.isFinite(n)) return d;
      const rounded = Math.abs(n) > 1e12 ? n / 100 : Math.round((n / 100) * 1e9) / 1e9;
      return String(rounded);
    });
  }, [onClearExpr, onInteraction, setDisplay]);

  const equals = useCallback(() => {
    onInteraction();
    setDisplay((d) => {
      const res = tryEvalCalc(d);
      if (d !== 'Err' && res !== 'Err') onExprCommitted(d);
      else onClearExpr();
      return res;
    });
  }, [onClearExpr, onExprCommitted, onInteraction, setDisplay]);

  const keyBtnFlat = (reactKey: string, label: React.ReactNode, onPress: () => void, flex = 1, isOp = false) => (
    <View key={reactKey} style={{ flex, margin: 3, borderRadius: 8, overflow: 'hidden' }}>
      <CalcKeyAnim onPress={onPress}>
        <View
          style={{
            width: '100%',
            minHeight: 44,
            paddingVertical: 8,
            borderRadius: 8,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: isOp ? `${operatorColor}14` : colors.surfaceMuted,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
          }}
        >
          {typeof label === 'string' ? (
            <Text style={{ fontSize: 16, fontWeight: '700', color: isOp ? operatorColor : colors.text }}>{label}</Text>
          ) : (
            label
          )}
        </View>
      </CalcKeyAnim>
    </View>
  );

  const keyBtnSoft = (
    reactKey: string,
    label: React.ReactNode,
    onPress: () => void,
    flex = 1,
    isOp = false
  ) => (
    <View key={reactKey} style={{ flex, margin: 3 }}>
      {/* Shadow ожидает один стабильный View-потомок; Pressable с динамическим style ломал измерение на Android. */}
      <NeomorphShadow variant="row" isDark={isDark} tokens={tokens}>
        <View
          style={{
            borderRadius: tokens.radii.lg,
            overflow: 'hidden',
            backgroundColor: isOp ? `${operatorColor}24` : colors.card,
            minHeight: 46,
            flexGrow: 1,
            alignSelf: 'stretch',
          }}
        >
          <CalcKeyAnim onPress={onPress}>
            <View style={{ paddingVertical: 10, minHeight: 46, alignItems: 'center', justifyContent: 'center' }}>
              {typeof label === 'string' ? (
                <Text style={{ fontSize: 17, fontWeight: '800', color: isOp ? operatorColor : colors.text }}>{label}</Text>
              ) : (
                label
              )}
            </View>
          </CalcKeyAnim>
        </View>
      </NeomorphShadow>
    </View>
  );

  const keyBtn = softUi ? keyBtnSoft : keyBtnFlat;

  const bsIcon = (isOp: boolean) => (
    <Ionicons name="backspace-outline" size={18} color={isOp ? operatorColor : colors.text} />
  );

  return (
    <View style={{ marginTop: 6 }}>
      <View style={{ flexDirection: 'row' }}>
        {keyBtn('r1-c', 'C', clearAll, 1, true)}
        {keyBtn('r1-sign', '±', toggleSign, 1, true)}
        {keyBtn('r1-pct', '%', percent, 1, true)}
        {keyBtn('r1-div', '÷', () => append('/'), 1, true)}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {keyBtn('r2-7', '7', () => append('7'))}
        {keyBtn('r2-8', '8', () => append('8'))}
        {keyBtn('r2-9', '9', () => append('9'))}
        {keyBtn('r2-mul', '×', () => append('*'), 1, true)}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {keyBtn('r3-4', '4', () => append('4'))}
        {keyBtn('r3-5', '5', () => append('5'))}
        {keyBtn('r3-6', '6', () => append('6'))}
        {keyBtn('r3-sub', '−', () => append('-'), 1, true)}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {keyBtn('r4-1', '1', () => append('1'))}
        {keyBtn('r4-2', '2', () => append('2'))}
        {keyBtn('r4-3', '3', () => append('3'))}
        {keyBtn('r4-add', '+', () => append('+'), 1, true)}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {keyBtn('r5-0', '0', () => append('0'), 2, false)}
        {keyBtn('r5-dot', '.', () => append('.'), 1, false)}
        {keyBtn('r5-bs', bsIcon(true), backspace, 1, true)}
        {keyBtn('r5-eq', '=', equals, 1, true)}
      </View>
    </View>
  );
}

function MiniSparkline({
  values,
  w,
  h,
  stroke,
}: {
  values: number[];
  w: number;
  h: number;
  stroke: string;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = 4;
  const innerW = Math.max(1, w - pad * 2);
  const innerH = Math.max(1, h - pad * 2);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => {
      const x = pad + (innerW * i) / (values.length - 1);
      const y = pad + innerH - (innerH * (v - min)) / span;
      return `${x},${y}`;
    })
    .join(' ');
  return (
    <Svg width={w} height={h}>
      <Polyline points={pts} fill="none" stroke={stroke} strokeWidth={2} />
    </Svg>
  );
}

function MiniCandles({
  candles,
  w,
  h,
  up,
  down,
}: {
  candles: Candle[];
  w: number;
  h: number;
  up: string;
  down: string;
}) {
  if (candles.length < 1) return null;
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const hi = Math.max(...highs);
  const lo = Math.min(...lows);
  const span = hi - lo || 1;
  const pad = 2;
  const cw = Math.max(2, (w - pad * 2) / candles.length - 1);
  return (
    <Svg width={w} height={h}>
      {candles.map((c, i) => {
        const x = pad + i * (cw + 1);
        const y1 = pad + ((hi - c.high) / span) * (h - pad * 2);
        const y2 = pad + ((hi - c.low) / span) * (h - pad * 2);
        const ocTop = pad + ((hi - Math.max(c.open, c.close)) / span) * (h - pad * 2);
        const ocBot = pad + ((hi - Math.min(c.open, c.close)) / span) * (h - pad * 2);
        const bull = c.close >= c.open;
        return (
          <React.Fragment key={`${c.time}-${i}`}>
            <Rect x={x + cw / 2 - 0.5} y={y1} width={1} height={y2 - y1} fill={bull ? up : down} />
            <Rect x={x} y={ocTop} width={cw} height={Math.max(1, ocBot - ocTop)} fill={bull ? up : down} />
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

export function BoardWidgetView({
  widget,
  colors,
  holdTraceColor,
  canvasW,
  isExpanded,
  onToggleExpand,
  weatherDropdownOpen = false,
  newsDropdownOpen = false,
  onRequestWeatherDropdown,
  onRequestNewsDropdown,
  onMove,
  onDragActive,
  onOpenMenu,
  onUpdateConfig,
  onRequestMarketPick,
  onOpenQuoteInstrumentFullscreen,
  boardEvents = [],
  onRequestCalendarAddEvent,
  onToggleCalendarEventDone,
  boardZoomRef,
  boardViewportRef,
  isDragHighlighted = false,
  boardSimplified = false,
  holdDurationMs = HOLD_MS,
}: Props) {
  const boardHints = useBoardItemHintsVisible();
  const { portfolioInDisplay, lastPrices, mergeQuotesForInstruments, quoteChangePct } = usePortfolio();
  const { items: watchlistItems } = useWatchlist();
  const watchlistCountRef = useRef(watchlistItems.length);
  watchlistCountRef.current = watchlistItems.length;
  const { softUi, isDark, tokens, colors: themeColors } = useTheme();

  const holdProgress = useRef(new Animated.Value(0)).current;
  const holdAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const holdSucceededRef = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const moved = useRef(false);
  const lastGesture = useRef({ dx: 0, dy: 0 });
  const handlePointerStart = useRef({ x: 0, y: 0 });
  const boardEdgeComp = useRef({ x: 0, y: 0 });
  const posRef = useRef({ x: widget.x, y: widget.y });
  posRef.current = { x: widget.x, y: widget.y };
  const widgetRef = useRef(widget);
  widgetRef.current = widget;

  const dragTx = useSharedValue(0);
  const dragTy = useSharedValue(0);

  const expandW = useMemo(() => {
    const base = Math.min(448, Math.max(276, canvasW - widget.x - 28));
    if (widget.kind === 'economic_calendar') {
      return Math.min(560, Math.max(340, canvasW - widget.x - 24));
    }
    if (widget.kind === 'watchlist') {
      return Math.min(400, Math.max(300, canvasW - widget.x - 24));
    }
    return base;
  }, [canvasW, widget.x, widget.kind]);
  const expandH = useMemo(() => {
    if (widget.kind === 'calculator') return Math.max(312, Math.min(460, widget.h + 248));
    if (widget.kind === 'quote_spark') return Math.max(292, Math.min(440, widget.h + 200));
    if (widget.kind === 'economic_calendar') {
      const w = Math.min(560, Math.max(340, canvasW - widget.x - 24));
      return Math.max(300, Math.min(440, Math.round(w / 2) + 32));
    }
    if (widget.kind === 'watchlist') {
      const n = watchlistItems.length;
      return Math.max(200, Math.min(400, 96 + Math.max(n, 1) * 36));
    }
    return widget.h;
  }, [widget.kind, widget.h, canvasW, widget.x, watchlistItems.length]);

  const expandT = useSharedValue(isExpanded ? 1 : 0);
  const cw = useSharedValue(widget.w);
  const ch = useSharedValue(widget.h);
  const tw = useSharedValue(expandW);
  const th = useSharedValue(expandH);

  useEffect(() => {
    cw.value = widget.w;
    ch.value = widget.h;
    tw.value = expandW;
    th.value = expandH;
  }, [widget.w, widget.h, expandW, expandH, cw, ch, tw, th]);

  useEffect(() => {
    expandT.value = withSpring(isExpanded ? 1 : 0, STICKY_EXPAND_SPRING);
  }, [isExpanded, expandT]);

  const outerAnimatedStyle = useAnimatedStyle(() => {
    const w = interpolate(expandT.value, [0, 1], [cw.value, tw.value]);
    const mh = interpolate(expandT.value, [0, 1], [ch.value, th.value]);
    return {
      width: w,
      minHeight: mh,
      transform: [{ translateX: dragTx.value }, { translateY: dragTy.value }],
    };
  }, []);

  const [display, setDisplay] = useState(() => widget.config?.calcDisplay ?? '0');
  const [calcExprLine, setCalcExprLine] = useState<string | null>(null);
  const calcOperatorColor = softUi ? SOFT_CALC_OPERATOR_ORANGE : colors.blue;

  const lastWeatherTapRef = useRef(0);
  const weatherFolderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherErr, setWeatherErr] = useState<string | null>(null);
  const [weatherLine, setWeatherLine] = useState<string | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);

  const lastQuoteTapRef = useRef(0);

  const [newsLoading, setNewsLoading] = useState(false);
  const [newsErr, setNewsErr] = useState<string | null>(null);
  const [newsTitle, setNewsTitle] = useState<string | null>(null);

  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [sparkVals, setSparkVals] = useState<number[]>([]);
  const [quoteCandles, setQuoteCandles] = useState<Candle[]>([]);
  const [quoteBook, setQuoteBook] = useState<{ bid?: number; ask?: number } | null>(null);
  const [clockNow, setClockNow] = useState(() => new Date());

  useEffect(() => {
    if (widget.kind !== 'calculator') return;
    const d = widget.config?.calcDisplay;
    setDisplay(d === undefined || d === '' ? '0' : d);
    setCalcExprLine(null);
  }, [widget.kind, widget.id]);

  useEffect(() => {
    if (widget.kind !== 'calculator') return;
    const t = setTimeout(() => {
      onUpdateConfig(widget.id, { ...widgetRef.current.config, calcDisplay: display });
    }, 180);
    return () => clearTimeout(t);
  }, [display, widget.id, widget.kind, onUpdateConfig]);

  useEffect(
    () => () => {
      if (weatherFolderTimerRef.current) clearTimeout(weatherFolderTimerRef.current);
    },
    []
  );

  const places = widget.config?.weatherPlaces;
  const placeIndex = Math.min(
    Math.max(0, widget.config?.weatherPlaceIndex ?? 0),
    Math.max(0, (places?.length ?? 1) - 1)
  );
  const activePlace: BoardWeatherPlace | undefined = places?.[placeIndex];

  const ensureWeatherDefaults = useCallback(() => {
    if ((widget.config?.weatherPlaces?.length ?? 0) > 0) return;
    onUpdateConfig(widget.id, {
      ...widget.config,
      weatherPlaces: [{ label: 'Рядом с вами', geo: true }],
      weatherPlaceIndex: 0,
    });
  }, [widget.config, widget.id, onUpdateConfig]);

  const refreshWeatherForPlace = useCallback(
    async (p: BoardWeatherPlace) => {
      setWeatherErr(null);
      setWeatherLoading(true);
      try {
        let lat = p.lat;
        let lon = p.lon;
        if (p.geo) {
          setGeoBusy(true);
          const perm = await Location.requestForegroundPermissionsAsync();
          setGeoBusy(false);
          if (perm.status !== 'granted') {
            setWeatherErr('Нет доступа к геолокации');
            setWeatherLine(null);
            return;
          }
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          lat = pos.coords.latitude;
          lon = pos.coords.longitude;
        } else if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
          const g = await geocodeCity(p.label);
          if (!g) {
            setWeatherErr('Город не найден');
            setWeatherLine(null);
            return;
          }
          lat = g.lat;
          lon = g.lon;
          const list = [...(widget.config?.weatherPlaces ?? [])];
          const idx = widget.config?.weatherPlaceIndex ?? 0;
          if (list[idx]) {
            list[idx] = { ...list[idx], lat: g.lat, lon: g.lon, label: g.label };
            onUpdateConfig(widget.id, { ...widget.config, weatherPlaces: list });
          }
        }
        if (lat == null || lon == null) {
          setWeatherErr('Нет координат');
          return;
        }
        const cur = await fetchOpenMeteoCurrent(lat, lon);
        if (!cur) {
          setWeatherErr('Не удалось загрузить');
          setWeatherLine(null);
          return;
        }
        setWeatherLine(`${Math.round(cur.temp)}° · ${wmoCodeRu(cur.code)}`);
      } catch {
        setWeatherErr('Ошибка сети');
        setWeatherLine(null);
      } finally {
        setWeatherLoading(false);
      }
    },
    [onUpdateConfig, widget.config, widget.id]
  );

  useEffect(() => {
    if (widget.kind !== 'weather') return;
    if (!activePlace) return;
    void refreshWeatherForPlace(activePlace);
  }, [widget.kind, activePlace?.label, activePlace?.geo, activePlace?.lat, activePlace?.lon]);

  const instr = widget.config?.instrument;
  const qKey = instr ? holdingKey(instr.market, instr.symbol) : '';
  const quoteMode: BoardQuoteViewMode = widget.config?.quoteView ?? 'chart';

  useEffect(() => {
    if (widget.kind !== 'quote_spark' || !instr) return;
    void mergeQuotesForInstruments([{ market: instr.market, symbol: instr.symbol }]);
  }, [widget.kind, instr?.market, instr?.symbol, mergeQuotesForInstruments]);

  useEffect(() => {
    if (widget.kind !== 'watchlist') return;
    if (watchlistItems.length === 0) return;
    void mergeQuotesForInstruments(
      watchlistItems.map((it) => ({ market: it.market, symbol: it.symbol }))
    );
  }, [widget.kind, widget.id, mergeQuotesForInstruments, watchlistItems]);

  useEffect(() => {
    if (widget.kind !== 'clock') return;
    setClockNow(new Date());
    const t = setInterval(() => setClockNow(new Date()), 1000);
    return () => clearInterval(t);
  }, [widget.kind, widget.id]);

  useEffect(() => {
    if (widget.kind !== 'quote_spark' || !instr) return;
    let cancelled = false;
    (async () => {
      setQuoteBusy(true);
      setQuoteErr(null);
      setSparkVals([]);
      setQuoteCandles([]);
      setQuoteBook(null);
      try {
        if (quoteMode === 'chart') {
          const candles = await fetchInstrumentChartCandles(instr.market, instr.symbol, 'day', {
            candleMode: false,
            lineIntervalMin: 60,
          });
          if (cancelled) return;
          const closes = candles.map((c) => c.close).filter((x) => Number.isFinite(x));
          setSparkVals(closes.slice(-48));
        } else if (quoteMode === 'candle') {
          const candles = await fetchInstrumentChartCandles(instr.market, instr.symbol, 'week', {
            candleMode: true,
            candleStep: '1h',
          });
          if (cancelled) return;
          setQuoteCandles(candles.slice(-24));
        } else {
          const ob = await fetchInstrumentOrderBook(instr.market, instr.symbol, { depth: 8 });
          if (cancelled) return;
          if (!ob || (!ob.bids.length && !ob.asks.length)) {
            setQuoteErr('Стакан недоступен');
          } else {
            setQuoteBook({
              bid: ob.bids[0]?.price,
              ask: ob.asks[0]?.price,
            });
          }
        }
      } catch {
        if (!cancelled) setQuoteErr('Ошибка загрузки');
      } finally {
        if (!cancelled) setQuoteBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [widget.kind, instr?.market, instr?.symbol, quoteMode]);

  useEffect(() => {
    if (widget.kind !== 'news_headlines' || !instr) {
      setNewsTitle(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setNewsLoading(true);
      setNewsErr(null);
      try {
        const blocked = await loadBlockedDomains();
        const q = `${instr.name ?? instr.displaySymbol ?? instr.symbol} ${instr.symbol}`.trim();
        const raw = await fetchGoogleNewsRss(q, 6);
        let items = filterNewsByBlockedDomains(raw, blocked);
        items = onlyRecent24h(items);
        if (cancelled) return;
        const first = items[0];
        if (first) {
          setNewsTitle(first.title);
        } else {
          setNewsTitle('Нет свежих заголовков');
        }
      } catch (e) {
        if (!cancelled) {
          setNewsErr(formatNewsFetchError(e));
          setNewsTitle(null);
        }
      } finally {
        if (!cancelled) setNewsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [widget.kind, instr?.market, instr?.symbol, instr?.name, instr?.displaySymbol]);

  const cancelHoldAnim = useCallback(() => {
    holdAnimRef.current?.stop();
    holdAnimRef.current = null;
    holdProgress.stopAnimation();
    holdProgress.setValue(0);
  }, [holdProgress]);

  const startHoldAnim = useCallback(() => {
    cancelHoldAnim();
    holdSucceededRef.current = false;
    holdProgress.setValue(0);
    const anim = Animated.timing(holdProgress, {
      toValue: 1,
      duration: holdDurationMs,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    });
    holdAnimRef.current = anim;
    anim.start(({ finished }) => {
      holdAnimRef.current = null;
      if (!finished) return;
      holdSucceededRef.current = true;
      void Haptics.impactAsync(
        boardSimplified ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium
      );
      onOpenMenu(widgetRef.current);
      holdProgress.setValue(0);
    });
  }, [boardSimplified, cancelHoldAnim, holdDurationMs, holdProgress, onOpenMenu]);

  useEffect(() => () => cancelHoldAnim(), [cancelHoldAnim]);

  const [shellPx, setShellPx] = useState({ w: widget.w, h: Math.max(widget.h, 72) });

  useEffect(() => {
    setShellPx((prev) => ({ w: widget.w, h: prev.h }));
  }, [widget.w]);

  const onShellLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setShellPx({ w: width, h: height });
  }, []);

  const interruptHold = useCallback(() => {
    cancelHoldAnim();
    holdSucceededRef.current = false;
  }, [cancelHoldAnim]);

  const handleTapWhenStill = useCallback(() => {
    const w = widgetRef.current;
    if (w.kind === 'calculator') {
      if (!isExpanded) {
        onToggleExpand?.();
        void Haptics.selectionAsync();
      }
      return;
    }
    if (w.kind === 'quote_spark' && w.config?.instrument) {
      if (!isExpanded) {
        onToggleExpand?.();
        void Haptics.selectionAsync();
        return;
      }
      const now = Date.now();
      if (now - lastQuoteTapRef.current < DOUBLE_TAP_MS) {
        lastQuoteTapRef.current = 0;
        const next = cycleQuoteView(w.config?.quoteView ?? 'chart');
        onUpdateConfig(w.id, { ...w.config, quoteView: next });
        void Haptics.selectionAsync();
        return;
      }
      lastQuoteTapRef.current = now;
      return;
    }
    if (w.kind === 'weather') {
      const now = Date.now();
      if (now - lastWeatherTapRef.current < DOUBLE_TAP_MS) {
        lastWeatherTapRef.current = 0;
        if (weatherFolderTimerRef.current) {
          clearTimeout(weatherFolderTimerRef.current);
          weatherFolderTimerRef.current = null;
        }
        const pl = w.config?.weatherPlaces ?? [];
        if (pl.length > 1) {
          const next = ((w.config?.weatherPlaceIndex ?? 0) + 1) % pl.length;
          onUpdateConfig(w.id, { ...w.config, weatherPlaceIndex: next });
          void Haptics.selectionAsync();
        }
        return;
      }
      lastWeatherTapRef.current = now;
      if (weatherFolderTimerRef.current) clearTimeout(weatherFolderTimerRef.current);
      weatherFolderTimerRef.current = setTimeout(() => {
        weatherFolderTimerRef.current = null;
        lastWeatherTapRef.current = 0;
        ensureWeatherDefaults();
        onRequestWeatherDropdown?.();
        void Haptics.selectionAsync();
      }, DOUBLE_TAP_MS);
      return;
    }
    if (w.kind === 'news_headlines' && w.config?.instrument) {
      onRequestNewsDropdown?.();
      void Haptics.selectionAsync();
      return;
    }
    if (w.kind === 'watchlist') {
      const n = watchlistCountRef.current;
      if (n === 0 || n <= 4) return;
      if (!isExpanded) {
        onToggleExpand?.();
        void Haptics.selectionAsync();
      }
      return;
    }
    if (w.kind === 'economic_calendar') {
      if (!isExpanded) {
        onToggleExpand?.();
        void Haptics.selectionAsync();
      }
    }
  }, [
    ensureWeatherDefaults,
    isExpanded,
    onRequestNewsDropdown,
    onRequestWeatherDropdown,
    onToggleExpand,
    onUpdateConfig,
  ]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt: GestureResponderEvent) => {
          moved.current = false;
          lastGesture.current = { dx: 0, dy: 0 };
          boardEdgeComp.current = { x: 0, y: 0 };
          handlePointerStart.current = { x: evt.nativeEvent.pageX, y: evt.nativeEvent.pageY };
          dragTx.value = 0;
          dragTy.value = 0;
          start.current = { ...posRef.current };
          if (!widgetRef.current.pinned) onDragActive(true);
          startHoldAnim();
        },
        onPanResponderMove: (evt, g) => {
          const rawDx = evt.nativeEvent.pageX - handlePointerStart.current.x;
          const rawDy = evt.nativeEvent.pageY - handlePointerStart.current.y;
          if (Math.abs(g.dx) > HOLD_MOVE_PX || Math.abs(g.dy) > HOLD_MOVE_PX) {
            cancelHoldAnim();
            moved.current = true;
          }
          lastGesture.current = { dx: rawDx, dy: rawDy };
          if (widgetRef.current.pinned) return;
          if (moved.current) {
            const vp = boardViewportRef?.current;
            const zoom = boardZoomRef?.current;
            if (vp && zoom) {
              const nx = evt.nativeEvent.pageX;
              const ny = evt.nativeEvent.pageY;
              const s = Math.max(0.35, zoom.getScale?.() ?? 1);
              if (ny < vp.pageY + EDGE) {
                zoom.nudgePan(0, STEP);
                boardEdgeComp.current.y -= STEP / s;
              } else if (ny > vp.pageY + vp.height - EDGE) {
                zoom.nudgePan(0, -STEP);
                boardEdgeComp.current.y += STEP / s;
              }
              if (nx < vp.pageX + EDGE) {
                zoom.nudgePan(STEP, 0);
                boardEdgeComp.current.x -= STEP / s;
              } else if (nx > vp.pageX + vp.width - EDGE) {
                zoom.nudgePan(-STEP, 0);
                boardEdgeComp.current.x += STEP / s;
              }
            }
            const ec = boardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            dragTx.value = rawDx / s + ec.x;
            dragTy.value = rawDy / s + ec.y;
          }
        },
        onPanResponderRelease: () => {
          const opened = holdSucceededRef.current;
          cancelHoldAnim();
          holdSucceededRef.current = false;
          if (opened) {
            dragTx.value = 0;
            dragTy.value = 0;
            onDragActive(false);
            return;
          }
          if (!moved.current) {
            handleTapWhenStill();
            dragTx.value = 0;
            dragTy.value = 0;
            onDragActive(false);
            return;
          }
          if (!widgetRef.current.pinned) {
            const { dx, dy } = lastGesture.current;
            const ec = boardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            onMove(
              widget.id,
              Math.round(start.current.x + dx / s + ec.x),
              Math.round(start.current.y + dy / s + ec.y)
            );
            requestAnimationFrame(() => {
              dragTx.value = 0;
              dragTy.value = 0;
            });
          } else {
            dragTx.value = 0;
            dragTy.value = 0;
          }
          onDragActive(false);
        },
        onPanResponderTerminate: () => {
          cancelHoldAnim();
          holdSucceededRef.current = false;
          const didMove = moved.current;
          const { dx, dy } = lastGesture.current;
          const ec = boardEdgeComp.current;
          if (didMove && !widgetRef.current.pinned) {
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            onMove(
              widget.id,
              Math.round(start.current.x + dx / s + ec.x),
              Math.round(start.current.y + dy / s + ec.y)
            );
            requestAnimationFrame(() => {
              dragTx.value = 0;
              dragTy.value = 0;
            });
          } else {
            dragTx.value = 0;
            dragTy.value = 0;
          }
          onDragActive(false);
        },
      }),
       [
      widget.id,
      widget.pinned,
      cancelHoldAnim,
      onDragActive,
      onMove,
      startHoldAnim,
      boardViewportRef,
      boardZoomRef,
      dragTx,
      dragTy,
      handleTapWhenStill,
      isExpanded,
    ]
  );

  const holdScale = holdProgress.interpolate({
    inputRange: [0, 0.48, 1],
    outputRange: [1, 1.06, 1],
  });

  const fmtMoney = (n: number) =>
    n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const pickInstrument = (kind: 'news_headlines' | 'quote_spark') => {
    interruptHold();
    onRequestMarketPick?.(widget.id, kind);
  };

  const quotePrice = instr && qKey ? lastPrices[qKey] : undefined;
  const quoteCh = instr && qKey ? quoteChangePct[qKey] : undefined;

  const renderInstrumentBadge = (i: JournalInstrumentRef) => (
    <Text style={{ marginTop: 4, fontSize: 12, fontWeight: '700', color: colors.muted }} numberOfLines={1}>
      {i.displaySymbol ?? i.symbol}
      {i.name ? ` · ${i.name}` : ''}
    </Text>
  );

  const body = () => {
    switch (widget.kind) {
      case 'calculator':
        return (
          <View style={{ marginTop: 4 }} pointerEvents="box-none">
            <View
              style={[
                {
                  borderRadius: softUi && isExpanded ? tokens.radii.lg : 14,
                  paddingVertical: isExpanded ? 14 : 12,
                  paddingHorizontal: 14,
                },
                softUi && isExpanded
                  ? neumorphicInsetSurface('row', themeColors, isDark, tokens)
                  : {
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.border,
                      backgroundColor: colors.surfaceMuted,
                    },
              ]}
            >
              {calcExprLine != null && isExpanded ? (
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '600',
                    color: colors.muted,
                    marginBottom: 4,
                    textAlign: 'right',
                  }}
                  numberOfLines={2}
                >
                  {calcExprLine.replace(/\*/g, '×').replace(/\//g, '÷')}
                </Text>
              ) : null}
              <Text
                style={{
                  fontSize: isExpanded ? 24 : 18,
                  fontWeight: '800',
                  fontVariant: ['tabular-nums'],
                  color: isExpanded ? colors.blue : colors.text,
                  letterSpacing: -0.3,
                  textAlign: 'right',
                }}
                numberOfLines={isExpanded ? 2 : 1}
                adjustsFontSizeToFit={!isExpanded}
                minimumFontScale={0.85}
              >
                {display === 'Err' ? display : display.replace(/\*/g, '×').replace(/\//g, '÷')}
              </Text>
            </View>
            {isExpanded ? (
              <CalculatorKeypad
                colors={colors}
                display={display}
                setDisplay={setDisplay}
                onInteraction={interruptHold}
                softUi={softUi}
                isDark={isDark}
                tokens={tokens}
                operatorColor={calcOperatorColor}
                onClearExpr={() => setCalcExprLine(null)}
                onExprCommitted={(expr) => setCalcExprLine(expr)}
              />
            ) : boardHints ? (
              <Text style={{ marginTop: 10, fontSize: 11, color: colors.muted, textAlign: 'center', lineHeight: 15 }}>
                Нажмите на виджет — развернуть клавиатуру
              </Text>
            ) : null}
          </View>
        );
      case 'portfolio_balance':
        return (
          <View style={{ marginTop: 6, gap: 6 }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] }}>
              {fmtMoney(portfolioInDisplay.totalEquity)}
            </Text>
            <Text style={{ fontSize: 12, color: colors.muted, fontVariant: ['tabular-nums'] }}>
              Кэш {fmtMoney(portfolioInDisplay.cashFree)} · P/L{' '}
              <Text style={{ color: portfolioInDisplay.unrealizedPnl >= 0 ? colors.green : colors.red }}>
                {portfolioInDisplay.unrealizedPnl >= 0 ? '+' : ''}
                {fmtMoney(portfolioInDisplay.unrealizedPnl)} ({portfolioInDisplay.unrealizedPnlPercent >= 0 ? '+' : ''}
                {portfolioInDisplay.unrealizedPnlPercent.toFixed(2)}%)
              </Text>
            </Text>
          </View>
        );
      case 'watchlist': {
        const items = watchlistItems;
        if (items.length === 0) {
          return (
            <View style={{ marginTop: 8 }}>
              <Text style={{ fontSize: 13, color: colors.muted, lineHeight: 18 }}>
                Список пуст. Добавьте тикеры на экране «Рынок» (звезда у инструмента).
              </Text>
            </View>
          );
        }
        const rowFor = (it: (typeof items)[number]) => {
          const k = holdingKey(it.market, it.symbol);
          const px = lastPrices[k];
          const ch = quoteChangePct[k];
          const sym = it.displaySymbol ?? it.symbol;
          return (
            <View
              key={k}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 6,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.border,
                gap: 6,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text, flex: 1 }} numberOfLines={1}>
                {sym}
              </Text>
              <Text
                style={{ fontSize: 12, fontVariant: ['tabular-nums'], color: colors.text, flexShrink: 0 }}
                numberOfLines={1}
              >
                {px != null && Number.isFinite(px)
                  ? px.toLocaleString('ru-RU', { maximumFractionDigits: 6 })
                  : '—'}
              </Text>
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  fontVariant: ['tabular-nums'],
                  color:
                    ch == null || !Number.isFinite(ch) ? colors.muted : ch >= 0 ? colors.green : colors.red,
                  minWidth: 54,
                  textAlign: 'right',
                }}
                numberOfLines={1}
              >
                {ch != null && Number.isFinite(ch) ? `${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%` : '—'}
              </Text>
            </View>
          );
        };
        const collapseAt = 4;
        if (!isExpanded && items.length > collapseAt) {
          return (
            <View style={{ marginTop: 6 }}>
              {items.slice(0, collapseAt).map(rowFor)}
              <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8, textAlign: 'center', lineHeight: 15 }}>
                Ещё {items.length - collapseAt} · нажмите, чтобы развернуть
              </Text>
              {boardHints ? (
                <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8, textAlign: 'center', lineHeight: 14 }}>
                  Удерживайте виджет — сменить на часы или баланс.
                </Text>
              ) : null}
            </View>
          );
        }
        const listBody = items.map(rowFor);
        if (isExpanded) {
          return (
            <ScrollView
              style={{ marginTop: 6, maxHeight: Math.min(340, 48 + items.length * 42) }}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              showsVerticalScrollIndicator
            >
              {listBody}
            </ScrollView>
          );
        }
        return (
          <View style={{ marginTop: 6 }}>
            {listBody}
            {boardHints ? (
              <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8, textAlign: 'center', lineHeight: 14 }}>
                Удерживайте виджет — сменить на часы или баланс.
              </Text>
            ) : null}
          </View>
        );
      }
      case 'clock': {
        const cv = widget.config?.clockVariant ?? 'time_date';
        const look = widget.config?.clockLook ?? 'standard';
        const d = clockNow;
        const showSec = cv === 'time_seconds';
        const timeLine = new Intl.DateTimeFormat('ru-RU', {
          hour: '2-digit',
          minute: '2-digit',
          ...(showSec ? { second: '2-digit' } : {}),
        }).format(d);
        const dateLine =
          cv === 'time_date' || cv === 'time_seconds'
            ? new Intl.DateTimeFormat('ru-RU', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              }).format(d)
            : null;
        const timeSize = cv === 'time' ? 32 : 28;
        const timeColor = look === 'neon' ? colors.blue : colors.text;
        const timeTextStyle: TextStyle = {
          fontSize: timeSize,
          fontWeight: '800',
          fontVariant: ['tabular-nums'],
          color: timeColor,
          letterSpacing: -0.5,
          ...(look === 'neon'
            ? {
                textShadowColor: `${colors.blue}88`,
                textShadowOffset: { width: 0, height: 0 },
                textShadowRadius: 14,
              }
            : {}),
        };
        const hintsEl = boardHints ? (
          <Text
            style={{
              fontSize: 11,
              color: colors.muted,
              marginTop: 10,
              lineHeight: 14,
              textAlign: 'center',
            }}
          >
            Удерживайте виджет — вид, показ времени и оформление.
          </Text>
        ) : null;

        const stackCenter = (
          <View style={{ alignItems: 'center' }}>
            <Text style={timeTextStyle}>{timeLine}</Text>
            {dateLine ? (
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '600',
                  color: colors.muted,
                  marginTop: 8,
                  textAlign: 'center',
                }}
              >
                {dateLine}
              </Text>
            ) : null}
          </View>
        );

        if (look === 'split' && dateLine) {
          return (
            <View style={{ marginTop: 6 }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  backgroundColor: colors.surfaceMuted,
                  borderRadius: 12,
                  paddingVertical: 10,
                  paddingHorizontal: 12,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.border,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '600',
                    color: colors.muted,
                    flex: 1,
                    lineHeight: 15,
                  }}
                  numberOfLines={4}
                >
                  {dateLine}
                </Text>
                <Text
                  style={{
                    fontSize: Math.min(timeSize, 24),
                    fontWeight: '800',
                    fontVariant: ['tabular-nums'],
                    color: colors.blue,
                    letterSpacing: -0.5,
                  }}
                >
                  {timeLine}
                </Text>
              </View>
              {hintsEl}
            </View>
          );
        }

        if (look === 'soft_inset') {
          return (
            <View style={{ marginTop: 6 }}>
              <View
                style={[
                  {
                    borderRadius: 14,
                    paddingVertical: 12,
                    paddingHorizontal: 12,
                    alignItems: 'center',
                  },
                  softUi
                    ? neumorphicInsetSurface('row', themeColors, isDark, tokens)
                    : {
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: colors.border,
                        backgroundColor: colors.surfaceMuted,
                      },
                ]}
              >
                {stackCenter}
              </View>
              {hintsEl}
            </View>
          );
        }

        if (look === 'framed') {
          return (
            <View style={{ marginTop: 6 }}>
              <View
                style={{
                  borderWidth: 2,
                  borderColor: colors.blue,
                  borderRadius: 14,
                  paddingVertical: 12,
                  paddingHorizontal: 10,
                }}
              >
                {stackCenter}
              </View>
              {hintsEl}
            </View>
          );
        }

        return (
          <View style={{ marginTop: 6, alignItems: 'center' }}>
            <Text style={timeTextStyle}>{timeLine}</Text>
            {dateLine ? (
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '600',
                  color: colors.muted,
                  marginTop: 8,
                  textAlign: 'center',
                }}
              >
                {dateLine}
              </Text>
            ) : null}
            {hintsEl}
          </View>
        );
      }
      case 'weather': {
        const label =
          activePlace == null
            ? 'Нажмите, чтобы настроить'
            : activePlace.geo
              ? 'Рядом с вами'
              : activePlace.label;
        return (
          <View style={{ marginTop: 6 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }} numberOfLines={2}>
              {label}
            </Text>
            {geoBusy || weatherLoading ? (
              <ActivityIndicator style={{ marginTop: 8 }} color={colors.blue} />
            ) : weatherErr ? (
              <Text style={{ marginTop: 6, fontSize: 12, color: colors.red }}>{weatherErr}</Text>
            ) : (
              <Text style={{ marginTop: 6, fontSize: 20, fontWeight: '800', color: colors.blue }}>{weatherLine ?? '—'}</Text>
            )}
            {boardHints ? (
              <Text style={{ marginTop: 6, fontSize: 11, color: colors.muted, lineHeight: 14 }}>
                Нажмите — города и «+». Двойной тап — следующий город.
              </Text>
            ) : null}
          </View>
        );
      }
      case 'news_headlines':
        if (!instr) {
          return (
            <Pressable
              onPress={() => pickInstrument('news_headlines')}
              style={({ pressed }) => ({
                marginTop: 10,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
                backgroundColor: pressed ? `${colors.blue}18` : colors.surfaceMuted,
              })}
            >
              <Ionicons name="add-circle-outline" size={22} color={colors.blue} />
              <Text style={{ fontSize: 14, fontWeight: '800', color: colors.blue }}>Выбрать продукт на рынке</Text>
            </Pressable>
          );
        }
        return (
          <View style={{ marginTop: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flex: 1 }}>
                {renderInstrumentBadge(instr)}
                {newsLoading ? (
                  <ActivityIndicator style={{ marginTop: 8 }} color={colors.blue} />
                ) : newsErr ? (
                  <Text style={{ marginTop: 6, fontSize: 12, color: colors.red }}>{newsErr}</Text>
                ) : (
                  <Text
                    style={{ marginTop: 8, fontSize: 15, fontWeight: '700', color: colors.text, lineHeight: 22 }}
                    numberOfLines={3}
                  >
                    {newsTitle ?? '—'}
                  </Text>
                )}
                {boardHints ? (
                  <Text style={{ marginTop: 8, fontSize: 11, color: colors.muted, lineHeight: 15 }}>
                    Нажмите на виджет — ещё три заголовка и переход в раздел «Новости».
                  </Text>
                ) : null}
              </View>
              <Pressable onPress={() => pickInstrument('news_headlines')} hitSlop={8} style={{ padding: 4 }}>
                <Ionicons name="add-circle-outline" size={24} color={colors.blue} />
              </Pressable>
            </View>
          </View>
        );
      case 'quote_spark':
        if (!instr) {
          return (
            <Pressable
              onPress={() => pickInstrument('quote_spark')}
              style={({ pressed }) => ({
                marginTop: 10,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
                backgroundColor: pressed ? `${colors.blue}18` : colors.surfaceMuted,
              })}
            >
              <Ionicons name="add-circle-outline" size={22} color={colors.blue} />
              <Text style={{ fontSize: 14, fontWeight: '800', color: colors.blue }}>Выбрать инструмент</Text>
            </Pressable>
          );
        }
        return (
          <View style={{ marginTop: 4 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
              }}
            >
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                  {instr.displaySymbol ?? instr.symbol}
                </Text>
                <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
                  {quoteViewLabel(quoteMode)}
                  {boardHints
                    ? isExpanded
                      ? ' · двойной тап — режим'
                      : ' · тап — развернуть'
                    : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'center', justifyContent: 'flex-start', paddingTop: 2 }}>
                {onOpenQuoteInstrumentFullscreen ? (
                  <Pressable
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      onOpenQuoteInstrumentFullscreen(instr);
                    }}
                    hitSlop={10}
                    accessibilityLabel="График на весь экран"
                    style={{ padding: 4, marginBottom: 2 }}
                  >
                    <Ionicons name="expand-outline" size={24} color={colors.blue} />
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => pickInstrument('quote_spark')}
                  hitSlop={12}
                  style={{ paddingVertical: 6, paddingHorizontal: 4, marginTop: 2 }}
                >
                  <Ionicons name="add-circle-outline" size={28} color={colors.blue} />
                </Pressable>
              </View>
            </View>
            {quotePrice != null && Number.isFinite(quotePrice) ? (
              <Text
                style={{
                  marginTop: 4,
                  fontSize: 17,
                  fontWeight: '800',
                  fontVariant: ['tabular-nums'],
                  color: colors.text,
                }}
              >
                {quotePrice.toLocaleString('ru-RU', { maximumFractionDigits: 6 })}
                {quoteCh != null && Number.isFinite(quoteCh) ? (
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '700',
                      color: quoteCh >= 0 ? colors.green : colors.red,
                    }}
                  >
                    {' '}
                    ({quoteCh >= 0 ? '+' : ''}
                    {quoteCh.toFixed(2)}%)
                  </Text>
                ) : null}
              </Text>
            ) : (
              <Text style={{ marginTop: 4, fontSize: 12, color: colors.muted }}>Котировка загружается…</Text>
            )}
            <View style={{ marginTop: 6, height: isExpanded ? 96 : 54, justifyContent: 'center' }}>
              {quoteBusy ? (
                <ActivityIndicator color={colors.blue} />
              ) : quoteErr ? (
                <Text style={{ fontSize: 12, color: colors.red }}>{quoteErr}</Text>
              ) : quoteMode === 'chart' ? (
                <MiniSparkline
                  values={sparkVals}
                  w={Math.max(120, (isExpanded ? expandW : widget.w) - 36)}
                  h={isExpanded ? 92 : 50}
                  stroke={colors.blue}
                />
              ) : quoteMode === 'candle' ? (
                <MiniCandles
                  candles={quoteCandles}
                  w={Math.max(120, (isExpanded ? expandW : widget.w) - 36)}
                  h={isExpanded ? 92 : 50}
                  up={colors.green}
                  down={colors.red}
                />
              ) : quoteBook ? (
                <Text style={{ fontSize: 12, color: colors.text, fontVariant: ['tabular-nums'] }} numberOfLines={2}>
                  Покупка {quoteBook.bid ?? '—'} · Продажа {quoteBook.ask ?? '—'}
                </Text>
              ) : null}
            </View>
          </View>
        );
      case 'economic_calendar': {
        if (isExpanded) {
          return (
            <View style={{ marginTop: 2, minHeight: 256 }} pointerEvents="box-none">
              <BoardWidgetCalendarSplitPanel
                widgetId={widget.id}
                events={boardEvents}
                colors={{
                  text: colors.text,
                  muted: colors.muted,
                  border: colors.border,
                  green: colors.green,
                  card: colors.card,
                  surfaceMuted: colors.surfaceMuted,
                }}
                themeColors={themeColors}
                softUi={softUi}
                isDark={isDark}
                tokens={tokens}
                onAddEvent={() => onRequestCalendarAddEvent?.(widget.id)}
                onToggleEventDone={(id) => onToggleCalendarEventDone?.(id)}
                onCollapse={() => onToggleExpand?.()}
              />
            </View>
          );
        }
        const today = new Date();
        const weekdayRaw = new Intl.DateTimeFormat('ru-RU', { weekday: 'long' }).format(today);
        const weekdayLine = weekdayRaw.replace(/^./, (c) => c.toUpperCase());
        const dateLine = new Intl.DateTimeFormat('ru-RU', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }).format(today);
        const todayCount = boardEvents.filter((e) => {
          if (e.boardWidgetId !== widget.id) return false;
          const d = new Date(e.at);
          if (Number.isNaN(d.getTime())) return false;
          return isSameCalendarDay(d, today);
        }).length;
        const eventsTodayLabel = (() => {
          if (todayCount === 0) return 'Событий сегодня нет';
          const n = todayCount;
          const mod10 = n % 10;
          const mod100 = n % 100;
          if (mod100 >= 11 && mod100 <= 14) return `${n} событий сегодня`;
          if (mod10 === 1) return `${n} событие сегодня`;
          if (mod10 >= 2 && mod10 <= 4) return `${n} события сегодня`;
          return `${n} событий сегодня`;
        })();
        return (
          <View style={{ marginTop: 6 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }} numberOfLines={1}>
              {weekdayLine}
            </Text>
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted, marginTop: 5 }} numberOfLines={2}>
              {dateLine}
            </Text>
            <Text style={{ fontSize: 14, fontWeight: '800', color: colors.green, marginTop: 8 }} numberOfLines={2}>
              {eventsTodayLabel}
            </Text>
            {boardHints ? (
              <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8, lineHeight: 14 }}>
                Нажмите, чтобы развернуть календарь
              </Text>
            ) : null}
          </View>
        );
      }
      default:
        return null;
    }
  };

  const panelOpen = weatherDropdownOpen || newsDropdownOpen;
  const zBase = isExpanded ? 26 : 8;

  return (
    <Reanimated.View
      style={[
        {
          position: 'absolute',
          left: widget.x,
          top: widget.y,
          alignSelf: 'flex-start',
          zIndex: isDragHighlighted ? 22 : panelOpen ? 270 : zBase,
          elevation: boardSimplified ? (isDragHighlighted ? 10 : 5) : isDragHighlighted ? 18 : isExpanded ? 12 : 6,
        },
        outerAnimatedStyle,
      ]}
      collapsable={false}
      {...pan.panHandlers}
    >
      <Animated.View style={{ transform: [{ scale: holdScale }] }}>
        <View
          onLayout={onShellLayout}
          style={{
            position: 'relative',
            backgroundColor: colors.card,
            borderRadius: CORNER_RX,
            borderWidth: isDragHighlighted ? 3 : panelOpen ? 2 : StyleSheet.hairlineWidth,
            borderColor: isDragHighlighted ? colors.blue : panelOpen ? colors.blue : colors.border,
            padding: 10,
            overflow: 'hidden',
            shadowColor: '#000',
            shadowOpacity: isDragHighlighted ? 0.2 : isExpanded ? 0.12 : 0.08,
            shadowRadius: isDragHighlighted ? 12 : isExpanded ? 10 : 4,
            shadowOffset: { width: 0, height: isDragHighlighted ? 6 : isExpanded ? 5 : 2 },
            elevation: boardSimplified ? (isDragHighlighted ? 8 : 3) : isDragHighlighted ? 14 : isExpanded ? 10 : 3,
          }}
        >
          {isExpanded &&
          (widget.kind === 'calculator' ||
            (widget.kind === 'quote_spark' && !!instr) ||
            widget.kind === 'watchlist') ? (
            <Pressable
              onPress={() => onToggleExpand?.()}
              hitSlop={10}
              accessibilityLabel={
                widget.kind === 'calculator'
                  ? 'Свернуть калькулятор'
                  : widget.kind === 'watchlist'
                    ? 'Свернуть список'
                    : 'Свернуть котировку'
              }
              style={{
                position: 'absolute',
                top: 6,
                right: 6,
                zIndex: 25,
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: colors.surfaceMuted,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
              }}
            >
              <Ionicons name="chevron-down" size={22} color={colors.muted} />
            </Pressable>
          ) : null}
          {!(widget.kind === 'economic_calendar' && isExpanded) ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
              <Ionicons name={widgetIcon(widget.kind)} size={18} color={colors.blue} />
              <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text, flex: 1 }} numberOfLines={1}>
                {widgetHeaderLabel(widget.kind)}
              </Text>
              {widget.pinned ? <Ionicons name="pin" size={14} color={colors.muted} style={{ marginLeft: 2 }} /> : null}
            </View>
          ) : null}
          {body()}
          <StickyHoldTraceOverlay
            w={shellPx.w}
            h={shellPx.h}
            rx={CORNER_RX}
            strokeColor={holdTraceColor}
            progress={holdProgress}
          />
        </View>
      </Animated.View>
    </Reanimated.View>
  );
}
