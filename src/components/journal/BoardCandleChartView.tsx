import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { getBoardCandles } from '../../journal/boardChart';
import { snapBoardXYValue } from '../../journal/boardXYChart';
import type {
  BoardChartCandle,
  BoardEdgeDragOffsetPayload,
  BoardXYChart,
  BoardXYChartSeries,
} from '../../journal/journalTypes';
import { useBoardItemHintsVisible } from '../../context/BoardItemHintsContext';
import { useTheme } from '../../context/ThemeContext';
import { BoardChartShell, type BoardChartShellViewportRef, type BoardChartShellZoomRef } from './BoardChartShell';

const PLOT_PAD = { left: 36, right: 10, top: 10, bottom: 28 };
const HOLD_MOVE_PX = 14;
/** Порог закрытия для окраски: ниже — «краснее», выше — «зеленее». */
const REF_Y = -1;

/** Ориентиры по цене: линии и подписи на шкале. */
const PRICE_REF_LEVELS = [
  { v: 1, label: '+1' },
  { v: 0, label: '0' },
  { v: -1, label: '−1' },
] as const;

const PLOT_MENU_W = 208;
const PLOT_MENU_CANDLE_H = 156;
const PLOT_MENU_EMPTY_H = 88;

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function hexLerp(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ra = (pa >> 16) & 255;
  const ga = (pa >> 8) & 255;
  const ba = pa & 255;
  const rb = (pb >> 16) & 255;
  const gb = (pb >> 8) & 255;
  const bb = pb & 255;
  const r = Math.round(ra + (rb - ra) * t);
  const g = Math.round(ga + (gb - ga) * t);
  const bl = Math.round(ba + (bb - ba) * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

/** Тело свечи: ниже уровня REF_Y — красные оттенки, выше — зелёные (бычья) или красные (медвежья). */
function candleBodyFill(c: BoardChartCandle, minY: number, maxY: number): string {
  const span = Math.max(maxY - minY, 1e-6);
  const up = c.c >= c.o;
  const greenHi = '#2e7d32';
  const greenLo = '#66bb6a';
  const redHi = '#c62828';
  const redLo = '#b71c1c';
  const redDeep = '#7f0000';

  if (c.c <= REF_Y) {
    const depth = REF_Y - c.c;
    const t = clamp01(depth / (span * 0.35));
    return hexLerp(redHi, redDeep, t);
  }
  if (up) {
    const t = clamp01((c.c - REF_Y) / span);
    return hexLerp(greenHi, greenLo, t * 0.65);
  }
  return hexLerp(redHi, redLo, 0.35);
}

type PlotMenuState =
  | { kind: 'candle'; idx: number; px: number; py: number }
  | { kind: 'empty'; px: number; py: number };

function boundsFromCandles(candles: BoardChartCandle[]): { minY: number; maxY: number } {
  let lo = Infinity;
  let hi = -Infinity;
  for (const c of candles) {
    lo = Math.min(lo, c.l);
    hi = Math.max(hi, c.h);
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { minY: 0, maxY: 1 };
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  return { minY: lo, maxY: hi };
}

function mapPixelToDataY(ly: number, minY: number, maxY: number, innerH: number): number {
  const t = (PLOT_PAD.top + innerH - ly) / innerH;
  return minY + t * (maxY - minY);
}

function hitCandleIndex(lx: number, n: number, innerW: number): number | null {
  if (lx < PLOT_PAD.left || lx > PLOT_PAD.left + innerW) return null;
  if (n <= 0) return null;
  const step = innerW / n;
  const rel = lx - PLOT_PAD.left;
  const i = Math.floor(rel / step);
  return i >= 0 && i < n ? i : null;
}

type Props = {
  chart: BoardXYChart;
  colors: {
    text: string;
    muted: string;
    border: string;
    card: string;
  };
  holdTraceColor: string;
  onMove: (id: string, x: number, y: number) => void;
  dragOriginX?: number;
  dragOriginY?: number;
  onDragActive: (active: boolean) => void;
  onOpenActions: (chart: BoardXYChart) => void;
  onSeriesChange: (id: string, series: BoardXYChartSeries[]) => void;
  onCandlesChange: (id: string, candles: BoardChartCandle[]) => void;
  holdDurationMs?: number;
  boardZoomRef?: React.RefObject<BoardChartShellZoomRef | null>;
  boardViewportRef?: React.MutableRefObject<BoardChartShellViewportRef | null>;
  pinAnimation?: 'in' | 'out' | null;
  onPinAnimationFinished?: () => void;
  hasEventReminder?: boolean;
  isDragHighlighted?: boolean;
  boardSimplified?: boolean;
  linkActive?: boolean;
  isLinkSource?: boolean;
  onLinkTap?: () => void;
  onBoardDragOffsetChange?: (payload: BoardEdgeDragOffsetPayload) => void;
  isMergeHoverTarget?: boolean;
  isMergeDragSource?: boolean;
};

export function BoardCandleChartView({
  chart,
  colors,
  holdTraceColor,
  onMove,
  onDragActive,
  onOpenActions,
  onCandlesChange,
  holdDurationMs = 540,
  boardZoomRef,
  boardViewportRef,
  dragOriginX,
  dragOriginY,
  pinAnimation = null,
  onPinAnimationFinished,
  hasEventReminder = false,
  isDragHighlighted = false,
  boardSimplified = false,
  linkActive = false,
  isLinkSource = false,
  onLinkTap,
  onBoardDragOffsetChange,
  isMergeHoverTarget = false,
  isMergeDragSource = false,
}: Props) {
  const boardHints = useBoardItemHintsVisible();
  const { modalBackdrop, modalSurface } = useTheme();
  const chartLatestRef = useRef(chart);
  chartLatestRef.current = chart;
  const plotRef = useRef<View>(null);
  const plotTapRef = useRef<(pageX: number, pageY: number) => void>(() => {});

  const plotEditRef = useRef<null | { idx: number; startDataY: number }>(null);
  /** Фиксируем шкалу Y на время перетаскивания свечи, чтобы шкала не «прыгала». */
  const [scaleFrozen, setScaleFrozen] = useState<null | { minY: number; maxY: number }>(null);
  const scaleFrozenRef = useRef<null | { minY: number; maxY: number }>(null);
  const plotMovedRef = useRef(false);
  const candleHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const candleHoldIdxRef = useRef<number | null>(null);
  const candleHoldCancelledRef = useRef(false);
  const emptyHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emptyHoldCancelledRef = useRef(false);
  const vertexLongPressHandledRef = useRef(false);
  const candleHoldAnchorRef = useRef<{ lx: number; ly: number } | null>(null);
  const emptyHoldAnchorRef = useRef<{ lx: number; ly: number } | null>(null);

  const [tapHint, setTapHint] = useState<null | { text: string }>(null);
  const tapClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [plotMenu, setPlotMenu] = useState<null | PlotMenuState>(null);
  const [plotMenuScreen, setPlotMenuScreen] = useState<null | { left: number; top: number }>(null);
  const [ohlcEditIdx, setOhlcEditIdx] = useState<number | null>(null);
  const [ohlcDraft, setOhlcDraft] = useState({ o: '', h: '', l: '', c: '' });

  const headerBlockH = 44;
  const chartBodyH = Math.max(120, chart.h - headerBlockH);
  const innerW = Math.max(40, chart.w - PLOT_PAD.left - PLOT_PAD.right);
  const innerH = Math.max(40, chartBodyH - PLOT_PAD.top - PLOT_PAD.bottom);

  const candles = useMemo(() => getBoardCandles(chart), [chart]);

  const { minY, maxY } = useMemo(() => {
    if (scaleFrozen) return scaleFrozen;
    return boundsFromCandles(candles);
  }, [candles, scaleFrozen]);

  const yAxisX = PLOT_PAD.left;
  const y0 = PLOT_PAD.top + innerH;
  const n = candles.length;
  const step = n > 0 ? innerW / n : innerW;

  const mapY = useCallback(
    (y: number) => PLOT_PAD.top + innerH - ((y - minY) / (maxY - minY)) * innerH,
    [minY, maxY, innerH]
  );

  const gridYs = [0.25, 0.5, 0.75].map((t) => y0 - t * innerH);

  const applyCandles = useCallback(
    (next: BoardChartCandle[]) => {
      onCandlesChange(chartLatestRef.current.id, next);
    },
    [onCandlesChange]
  );

  const handlePlotMenuDeleteCandle = useCallback(() => {
    if (plotMenu?.kind !== 'candle') return;
    const idx = plotMenu.idx;
    const cur = [...getBoardCandles(chartLatestRef.current)];
    if (cur.length <= 1) return;
    cur.splice(idx, 1);
    applyCandles(cur);
    setPlotMenu(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [applyCandles, plotMenu]);

  const openOhlcEditor = useCallback((idx: number) => {
    const list = getBoardCandles(chartLatestRef.current);
    const candle = list[idx];
    if (!candle) return;
    setOhlcDraft({
      o: String(candle.o),
      h: String(candle.h),
      l: String(candle.l),
      c: String(candle.c),
    });
    setOhlcEditIdx(idx);
    setPlotMenu(null);
  }, []);

  const saveOhlcEditor = useCallback(() => {
    if (ohlcEditIdx == null) return;
    const o = parseFloat(ohlcDraft.o.replace(',', '.'));
    const h = parseFloat(ohlcDraft.h.replace(',', '.'));
    const l = parseFloat(ohlcDraft.l.replace(',', '.'));
    const c = parseFloat(ohlcDraft.c.replace(',', '.'));
    if (![o, h, l, c].every(Number.isFinite)) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    const h2 = Math.max(h, o, c, l);
    const l2 = Math.min(l, o, c, h2);
    const list = [...getBoardCandles(chartLatestRef.current)];
    const prev = list[ohlcEditIdx];
    if (!prev) return;
    list[ohlcEditIdx] = {
      ...prev,
      o: snapBoardXYValue(o),
      h: snapBoardXYValue(h2),
      l: snapBoardXYValue(l2),
      c: snapBoardXYValue(c),
    };
    applyCandles(list);
    setOhlcEditIdx(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [applyCandles, ohlcDraft, ohlcEditIdx]);

  const handlePlotMenuAddCandle = useCallback(() => {
    const list = getBoardCandles(chartLatestRef.current);
    const last = list[list.length - 1];
    const base = last
      ? { o: last.c, h: last.c + 1, l: last.c - 1, c: last.c }
      : { o: 100, h: 101, l: 99, c: 100 };
    applyCandles([...list, base]);
    setPlotMenu(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [applyCandles]);

  useLayoutEffect(() => {
    if (!plotMenu) {
      setPlotMenuScreen(null);
      return;
    }
    const { width: sw, height: sh } = Dimensions.get('window');
    const menuH = plotMenu.kind === 'empty' ? PLOT_MENU_EMPTY_H : PLOT_MENU_CANDLE_H;
    plotRef.current?.measureInWindow((wx, wy) => {
      const ax = wx + plotMenu.px;
      const ay = wy + plotMenu.py;
      let left = ax - PLOT_MENU_W / 2;
      let top = ay - menuH - 16;
      if (top < 52) top = ay + 18;
      left = Math.max(10, Math.min(left, sw - PLOT_MENU_W - 10));
      top = Math.max(48, Math.min(top, sh - menuH - 32));
      setPlotMenuScreen({ left, top });
    });
  }, [plotMenu]);

  const plotPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt: GestureResponderEvent) => {
          plotMovedRef.current = false;
          vertexLongPressHandledRef.current = false;
          candleHoldCancelledRef.current = false;
          emptyHoldCancelledRef.current = false;
          if (candleHoldTimerRef.current) {
            clearTimeout(candleHoldTimerRef.current);
            candleHoldTimerRef.current = null;
          }
          if (emptyHoldTimerRef.current) {
            clearTimeout(emptyHoldTimerRef.current);
            emptyHoldTimerRef.current = null;
          }
          plotEditRef.current = null;
          scaleFrozenRef.current = null;
          setScaleFrozen(null);

          const lx = evt.nativeEvent.locationX;
          const ly = evt.nativeEvent.locationY;
          if (lx < PLOT_PAD.left || lx > PLOT_PAD.left + innerW || ly < PLOT_PAD.top || ly > PLOT_PAD.top + innerH) {
            return;
          }

          onDragActive(true);
          const sl = getBoardCandles(chartLatestRef.current);
          const ni = sl.length;
          const hi = hitCandleIndex(lx, ni, innerW);

          if (hi !== null) {
            candleHoldAnchorRef.current = { lx, ly };
            candleHoldIdxRef.current = hi;
            candleHoldTimerRef.current = setTimeout(() => {
              candleHoldTimerRef.current = null;
              if (candleHoldCancelledRef.current) return;
              const idx = candleHoldIdxRef.current;
              candleHoldIdxRef.current = null;
              if (idx == null) return;
              const list = getBoardCandles(chartLatestRef.current);
              if (list.length <= 1) {
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                return;
              }
              const a = candleHoldAnchorRef.current;
              candleHoldAnchorRef.current = null;
              vertexLongPressHandledRef.current = true;
              onDragActive(false);
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              if (a) setPlotMenu({ kind: 'candle', idx, px: a.lx, py: a.ly });
            }, holdDurationMs);
            return;
          }

          emptyHoldAnchorRef.current = { lx, ly };
          emptyHoldTimerRef.current = setTimeout(() => {
            emptyHoldTimerRef.current = null;
            if (emptyHoldCancelledRef.current) return;
            const a = emptyHoldAnchorRef.current;
            emptyHoldAnchorRef.current = null;
            vertexLongPressHandledRef.current = true;
            onDragActive(false);
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            if (a) setPlotMenu({ kind: 'empty', px: a.lx, py: a.ly });
          }, holdDurationMs);
        },
        onPanResponderMove: (evt: GestureResponderEvent, g) => {
          if (candleHoldTimerRef.current != null && candleHoldIdxRef.current != null) {
            if (Math.abs(g.dx) > HOLD_MOVE_PX || Math.abs(g.dy) > HOLD_MOVE_PX) {
              clearTimeout(candleHoldTimerRef.current);
              candleHoldTimerRef.current = null;
              candleHoldCancelledRef.current = true;
              const idx = candleHoldIdxRef.current;
              candleHoldIdxRef.current = null;
              if (idx != null) {
                const list = getBoardCandles(chartLatestRef.current);
                const b = boundsFromCandles(list);
                scaleFrozenRef.current = b;
                setScaleFrozen(b);
                const ly = evt.nativeEvent.locationY;
                plotEditRef.current = { idx, startDataY: mapPixelToDataY(ly, b.minY, b.maxY, innerH) };
                plotMovedRef.current = true;
                void Haptics.selectionAsync();
              }
            }
          }
          if (emptyHoldTimerRef.current != null) {
            if (Math.abs(g.dx) > HOLD_MOVE_PX || Math.abs(g.dy) > HOLD_MOVE_PX) {
              clearTimeout(emptyHoldTimerRef.current);
              emptyHoldTimerRef.current = null;
              emptyHoldCancelledRef.current = true;
            }
          }
          if (Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2) plotMovedRef.current = true;

          const edit = plotEditRef.current;
          if (!edit) return;
          const ly = evt.nativeEvent.locationY;
          const fr = scaleFrozenRef.current;
          if (!fr) return;
          const curY = mapPixelToDataY(ly, fr.minY, fr.maxY, innerH);
          const dy = curY - edit.startDataY;
          const list = getBoardCandles(chartLatestRef.current);
          const c = list[edit.idx];
          if (!c) return;
          const next = [...list];
          next[edit.idx] = {
            ...c,
            o: snapBoardXYValue(c.o + dy),
            h: snapBoardXYValue(c.h + dy),
            l: snapBoardXYValue(c.l + dy),
            c: snapBoardXYValue(c.c + dy),
          };
          applyCandles(next);
        },
        onPanResponderRelease: (evt: GestureResponderEvent) => {
          if (candleHoldTimerRef.current) {
            clearTimeout(candleHoldTimerRef.current);
            candleHoldTimerRef.current = null;
            candleHoldIdxRef.current = null;
          }
          if (emptyHoldTimerRef.current) {
            clearTimeout(emptyHoldTimerRef.current);
            emptyHoldTimerRef.current = null;
          }
          const skipTap = vertexLongPressHandledRef.current;
          if (skipTap) vertexLongPressHandledRef.current = false;
          plotEditRef.current = null;
          scaleFrozenRef.current = null;
          setScaleFrozen(null);
          onDragActive(false);
          if (skipTap) return;
          if (linkActive && onLinkTap && !plotMovedRef.current) {
            onLinkTap();
            onBoardDragOffsetChange?.(null);
            return;
          }
          if (!plotMovedRef.current) {
            const { pageX, pageY } = evt.nativeEvent;
            plotTapRef.current(pageX, pageY);
          }
        },
        onPanResponderTerminate: () => {
          if (candleHoldTimerRef.current) {
            clearTimeout(candleHoldTimerRef.current);
            candleHoldTimerRef.current = null;
            candleHoldIdxRef.current = null;
          }
          if (emptyHoldTimerRef.current) {
            clearTimeout(emptyHoldTimerRef.current);
            emptyHoldTimerRef.current = null;
          }
          vertexLongPressHandledRef.current = false;
          plotEditRef.current = null;
          scaleFrozenRef.current = null;
          setScaleFrozen(null);
          onDragActive(false);
        },
      }),
    [
      applyCandles,
      holdDurationMs,
      innerH,
      innerW,
      mapPixelToDataY,
      onDragActive,
      linkActive,
      onLinkTap,
      onBoardDragOffsetChange,
    ]
  );

  useEffect(
    () => () => {
      if (tapClearTimerRef.current) clearTimeout(tapClearTimerRef.current);
    },
    []
  );

  plotTapRef.current = (pageX: number, pageY: number) => {
    plotRef.current?.measureInWindow((winX, winY) => {
      const lx = pageX - winX;
      const ly = pageY - winY;
      if (lx < PLOT_PAD.left || lx > PLOT_PAD.left + innerW || ly < PLOT_PAD.top || ly > PLOT_PAD.top + innerH) {
        setTapHint(null);
        return;
      }
      const sl = getBoardCandles(chartLatestRef.current);
      const ni = sl.length;
      const hi = hitCandleIndex(lx, ni, innerW);
      if (hi == null) {
        setTapHint(null);
        return;
      }
      const c = sl[hi];
      const text = `Свеча ${hi + 1}: O ${c.o}  H ${c.h}  L ${c.l}  C ${c.c}`;
      if (tapClearTimerRef.current) clearTimeout(tapClearTimerRef.current);
      setTapHint({ text });
      tapClearTimerRef.current = setTimeout(() => setTapHint(null), 4500);
      void Haptics.selectionAsync();
    });
  };

  const plotMenuCandleLabel =
    plotMenu?.kind === 'candle' ? `Свеча ${plotMenu.idx + 1}` : '';

  return (
    <>
      <BoardChartShell
        chart={chart}
        colors={colors}
        holdTraceColor={holdTraceColor}
        onMove={onMove}
        dragOriginX={dragOriginX}
        dragOriginY={dragOriginY}
        onDragActive={onDragActive}
        onOpenActions={onOpenActions}
        holdDurationMs={holdDurationMs}
        boardZoomRef={boardZoomRef}
        boardViewportRef={boardViewportRef}
        pinAnimation={pinAnimation}
        onPinAnimationFinished={onPinAnimationFinished}
        hasEventReminder={hasEventReminder}
        isDragHighlighted={isDragHighlighted}
        boardSimplified={boardSimplified}
        linkActive={linkActive}
        isLinkSource={isLinkSource}
        onLinkTap={onLinkTap}
        onBoardDragOffsetChange={onBoardDragOffsetChange}
        isMergeHoverTarget={isMergeHoverTarget}
        isMergeDragSource={isMergeDragSource}
      >
        <>
          <View ref={plotRef} collapsable={false} {...plotPan.panHandlers}>
            <Svg width={chart.w} height={chartBodyH}>
              {gridYs.map((gy, gi) => (
                <Line
                  key={`g-${gi}`}
                  x1={yAxisX}
                  y1={gy}
                  x2={yAxisX + innerW}
                  y2={gy}
                  stroke={colors.muted}
                  strokeOpacity={0.22}
                  strokeWidth={1}
                />
              ))}
              <Line
                x1={yAxisX}
                y1={y0}
                x2={yAxisX + innerW}
                y2={y0}
                stroke={colors.muted}
                strokeOpacity={0.35}
                strokeWidth={1}
              />
              {PRICE_REF_LEVELS.map(({ v, label }) =>
                minY <= v && v <= maxY ? (
                  <React.Fragment key={`ref-${v}`}>
                    <Line
                      x1={yAxisX}
                      y1={mapY(v)}
                      x2={yAxisX + innerW}
                      y2={mapY(v)}
                      stroke={colors.muted}
                      strokeOpacity={v === 0 ? 0.5 : 0.42}
                      strokeWidth={1}
                      strokeDasharray={v === 0 ? '4,4' : v === 1 ? '2,6' : '5,5'}
                    />
                    <SvgText
                      x={yAxisX - 4}
                      y={mapY(v) + 3}
                      fill={colors.muted}
                      fontSize={9}
                      fontWeight="600"
                      textAnchor="end"
                    >
                      {label}
                    </SvgText>
                  </React.Fragment>
                ) : null
              )}
              {candles.map((c, i) => {
                const cx = PLOT_PAD.left + (i + 0.5) * step;
                const bodyW = Math.min(14, step * 0.55);
                const yHi = mapY(c.h);
                const yLo = mapY(c.l);
                const yO = mapY(c.o);
                const yC = mapY(c.c);
                const top = Math.min(yO, yC);
                const bot = Math.max(yO, yC);
                const fill = candleBodyFill(c, minY, maxY);
                const wick = colors.text;
              return (
                <React.Fragment key={`c-${i}`}>
                  <Line x1={cx} y1={yHi} x2={cx} y2={yLo} stroke={wick} strokeWidth={1.2} strokeOpacity={0.85} />
                  <Rect
                    x={cx - bodyW / 2}
                    y={top}
                    width={bodyW}
                    height={Math.max(bot - top, 1)}
                    fill={fill}
                    fillOpacity={0.92}
                    stroke={wick}
                    strokeOpacity={0.22}
                    strokeWidth={0.5}
                  />
                </React.Fragment>
              );
            })}
          </Svg>
        </View>
        {tapHint ? (
          <View style={{ paddingHorizontal: 10, paddingBottom: 6 }}>
            <Text style={{ fontSize: 11, color: colors.text, fontWeight: '600' }} numberOfLines={2}>
              {tapHint.text}
            </Text>
          </View>
        ) : null}
        {boardHints ? (
          <View style={{ paddingHorizontal: 10, paddingBottom: 8, paddingTop: 4, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="information-circle-outline" size={14} color={colors.muted} />
            <Text style={{ fontSize: 10, color: colors.muted, flex: 1 }} numberOfLines={3}>
              Перетащите свечу — сдвиг по цене. Удержание — меню. Линии +1, 0, −1 на шкале. Ниже −1 — краснее. Касание — OHLC.
            </Text>
          </View>
        ) : null}
        </>
      </BoardChartShell>

      <Modal
        visible={plotMenu != null}
        transparent
        animationType="fade"
        onRequestClose={() => setPlotMenu(null)}
        statusBarTranslucent
      >
        <View style={plotMenuStyles.root}>
          <Pressable
            style={[plotMenuStyles.backdrop, { backgroundColor: modalBackdrop }]}
            onPress={() => setPlotMenu(null)}
            accessibilityLabel="Закрыть меню"
          />
          {plotMenu != null && plotMenuScreen ? (
            <View
              style={[plotMenuStyles.bubble, { left: plotMenuScreen.left, top: plotMenuScreen.top, width: PLOT_MENU_W }]}
              pointerEvents="box-none"
            >
              <View
                style={{
                  borderRadius: 14,
                  backgroundColor: modalSurface(colors.card),
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.border,
                  paddingBottom: 4,
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 5 },
                  shadowOpacity: 0.22,
                  shadowRadius: 12,
                  elevation: 16,
                }}
              >
                {plotMenu.kind === 'candle' ? (
                  <>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '800',
                        color: colors.text,
                        paddingHorizontal: 12,
                        paddingTop: 10,
                        paddingBottom: 2,
                      }}
                      numberOfLines={1}
                    >
                      Свеча
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.muted, paddingHorizontal: 12, paddingBottom: 8 }} numberOfLines={1}>
                      {plotMenuCandleLabel}
                    </Text>
                    <Pressable
                      onPress={() => {
                        if (plotMenu.kind === 'candle') openOhlcEditor(plotMenu.idx);
                      }}
                      style={({ pressed }) => [
                        plotMenuStyles.row,
                        { backgroundColor: pressed ? 'rgba(25,118,210,0.1)' : 'transparent' },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Числа OHLC"
                    >
                      <Ionicons name="calculator-outline" size={22} color="#1976d2" />
                      <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, flex: 1 }}>Числа OHLC</Text>
                      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                    </Pressable>
                    <Pressable
                      onPress={handlePlotMenuDeleteCandle}
                      style={({ pressed }) => [
                        plotMenuStyles.row,
                        { backgroundColor: pressed ? 'rgba(198,40,40,0.1)' : 'transparent' },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Удалить свечу"
                    >
                      <Ionicons name="trash-outline" size={22} color="#c62828" />
                      <Text style={{ fontSize: 15, fontWeight: '700', color: '#c62828', flex: 1 }}>Удалить свечу</Text>
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '800',
                        color: colors.text,
                        paddingHorizontal: 12,
                        paddingTop: 10,
                        paddingBottom: 2,
                      }}
                      numberOfLines={1}
                    >
                      Пустое место
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.muted, paddingHorizontal: 12, paddingBottom: 8 }} numberOfLines={2}>
                      Добавить новую свечу в конец ряда.
                    </Text>
                    <Pressable
                      onPress={handlePlotMenuAddCandle}
                      style={({ pressed }) => [
                        plotMenuStyles.row,
                        { backgroundColor: pressed ? 'rgba(25,118,210,0.12)' : 'transparent' },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Новая свеча"
                    >
                      <Ionicons name="add-circle-outline" size={22} color="#1976d2" />
                      <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, flex: 1 }}>Новая свеча</Text>
                      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                    </Pressable>
                  </>
                )}
              </View>
            </View>
          ) : null}
        </View>
      </Modal>

      <Modal
        visible={ohlcEditIdx != null}
        transparent
        animationType="fade"
        onRequestClose={() => setOhlcEditIdx(null)}
        statusBarTranslucent
      >
        <Pressable style={[plotMenuStyles.root, { backgroundColor: modalBackdrop }]} onPress={() => setOhlcEditIdx(null)}>
          <Pressable
            style={{
              margin: 24,
              padding: 16,
              borderRadius: 14,
              backgroundColor: modalSurface(colors.card),
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
            }}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 12 }}>
              OHLC{ohlcEditIdx != null ? ` · свеча ${ohlcEditIdx + 1}` : ''}
            </Text>
            <View style={{ gap: 10 }}>
              {(['o', 'h', 'l', 'c'] as const).map((k) => (
                <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={{ width: 22, fontSize: 14, fontWeight: '700', color: colors.muted }}>
                    {k.toUpperCase()}
                  </Text>
                  <TextInput
                    style={{
                      flex: 1,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.border,
                      borderRadius: 8,
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      fontSize: 15,
                      color: colors.text,
                    }}
                    keyboardType="decimal-pad"
                    value={ohlcDraft[k]}
                    onChangeText={(t) => setOhlcDraft((d) => ({ ...d, [k]: t }))}
                  />
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 16 }}>
              <Pressable onPress={() => setOhlcEditIdx(null)} style={{ paddingVertical: 10, paddingHorizontal: 12 }}>
                <Text style={{ color: colors.muted, fontWeight: '700' }}>Отмена</Text>
              </Pressable>
              <Pressable
                onPress={saveOhlcEditor}
                style={{
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  backgroundColor: '#1976d2',
                  borderRadius: 10,
                }}
              >
                <Text style={{ color: '#fff', fontWeight: '800' }}>Сохранить</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const plotMenuStyles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: { flex: 1 },
  bubble: { position: 'absolute', zIndex: 100 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
});
