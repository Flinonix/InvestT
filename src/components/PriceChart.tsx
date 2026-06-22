import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector, ScrollView as GHScrollView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Polygon,
  Polyline,
  Rect,
  Stop,
  Text as SvgText,
  TSpan,
} from 'react-native-svg';
import type { Candle } from '../types';
import { heikinAshiFromCandles, rsiFromCloses } from '../utils/chartIndicators';
import {
  channelSegments,
  clipInfiniteLineToRect,
  clipRayToRect,
  dataToPixel,
  fibPrices,
  hitPricePlot,
  nextDrawingId,
  type ChartDrawingHit,
  type ChartDrawingTool,
  type ChartUserDrawing,
} from '../utils/chartDrawingGeometry';

export type { ChartDrawingTool, ChartUserDrawing };

const DEFAULT_H = 268;
const VOL_STRIP_H = 22;
const RSI_STRIP_H = 26;
const PAD = 8;
const RIGHT_AXIS = 44;
const BOTTOM_AXIS = 22;
const TOP_PAD = 6;

export type ChartDisplayMode = 'line' | 'candle' | 'heikin' | 'bars';

/** Верхняя граница числа SVG-элементов — иначе на телефоне лагает зум и скролл. */
const MAX_RENDER_POINTS = 520;

const GRID_DIV = 4;
const MA_PERIOD = 20;

function downsampleLineCandles(candles: Candle[], max: number): Candle[] {
  if (candles.length <= max) return candles;
  const n = candles.length;
  const out: Candle[] = [];
  for (let k = 0; k < max; k++) {
    const idx =
      k === 0 ? 0 : k === max - 1 ? n - 1 : Math.round((k / (max - 1)) * (n - 1));
    out.push({ ...candles[idx]! });
  }
  return out;
}

function bucketCandles(candles: Candle[], maxBuckets: number): Candle[] {
  if (candles.length <= maxBuckets) return candles;
  const out: Candle[] = [];
  const bucketSize = candles.length / maxBuckets;
  for (let b = 0; b < maxBuckets; b++) {
    const start = Math.floor(b * bucketSize);
    const end = Math.min(candles.length, Math.ceil((b + 1) * bucketSize));
    if (start >= end) continue;
    const slice = candles.slice(start, end);
    const o = slice[0]!.open;
    const c = slice[slice.length - 1]!.close;
    let h = slice[0]!.high;
    let l = slice[0]!.low;
    for (const x of slice) {
      if (x.high > h) h = x.high;
      if (x.low < l) l = x.low;
    }
    let volSum = 0;
    for (const x of slice) {
      if (typeof x.volume === 'number' && Number.isFinite(x.volume)) volSum += x.volume;
    }
    const row: Candle = { time: slice[0]!.time, open: o, high: h, low: l, close: c };
    if (volSum > 0) row.volume = volSum;
    out.push(row);
  }
  return out;
}

function formatAxisPrice(v: number, decimals: number): string {
  if (!Number.isFinite(v)) return '—';
  return v.toFixed(decimals);
}

function formatPctChange(cur: number, ref: number | null | undefined): string {
  if (ref == null || !Number.isFinite(ref) || ref === 0 || !Number.isFinite(cur)) return '—';
  const p = ((cur - ref) / ref) * 100;
  return `${p >= 0 ? '+' : ''}${p.toFixed(2)}%`;
}

function xAxisLabelsFromCandles(candles: Candle[], maxLabels: number): { t: number; x: number }[] {
  if (candles.length < 2) return [];
  const n = candles.length;
  const out: { t: number; x: number }[] = [];
  const step = Math.max(1, Math.floor((n - 1) / (maxLabels - 1)));
  for (let i = 0; i < maxLabels; i++) {
    const idx = Math.min(n - 1, Math.round((i / (maxLabels - 1)) * (n - 1)));
    out.push({ t: candles[idx]!.time, x: idx / (n - 1) });
  }
  return out;
}

/** Внешнее управление SMA / RSI / полосой объёма (полноэкранный режим и панели). */
export type PriceChartIndicatorsControl = {
  ma: boolean;
  rsi: boolean;
  vol: boolean;
  onMa: (v: boolean) => void;
  onRsi: (v: boolean) => void;
  onVol: (v: boolean) => void;
};

export function PriceChart({
  candles,
  accent,
  caption,
  mode = 'line',
  gridColor = '#30363d',
  mutedColor = '#8b949e',
  upColor,
  downColor,
  height = DEFAULT_H,
  interactive = true,
  intervalTrend,
  intervalLabel,
  tinvestVariant = false,
  priceDecimals = 2,
  enableHorizontalPan = true,
  loading = false,
  refreshing = false,
  /** Фиксированная ширина графика (стикер доски / заметка). */
  widthOverride,
  onLongPressJournal,
  /** Скрыть ряд «Масштаб / SMA / Vol / RSI» (инструменты вынесены наружу). */
  omitToolbar = false,
  /** Управление индикаторами снаружи; иначе внутреннее состояние. */
  chartIndicators,
  /** Верхняя граница зума (щипок и кнопки +/−). По умолчанию 4. */
  maxZoom = 4,
  /** Подсказка жестов в строке масштаба (вкл. в полноэкране). */
  showZoomGestureHint = false,
  /** Кроссхейр следует за пальцем без долгого нажатия (полноэкран). */
  crosshairFingerScrub = false,
  /** Цвета всплывающей подсказки у кроссхейра (SVG). */
  crosshairTooltipColors,
  /** Цвет пунктира кроссхейра и бейджей на осях (как в T‑Invest). */
  crosshairGuideColor = '#58a6ff',
  /** Рисование поверх графика (полноэкран). */
  chartDrawingTool = 'none',
  userDrawings = [] as ChartUserDrawing[],
  onUserDrawingsChange,
  drawingColor = '#0a84ff',
}: {
  candles: Candle[];
  accent: string;
  caption?: string;
  mode?: ChartDisplayMode;
  gridColor?: string;
  mutedColor?: string;
  upColor?: string;
  downColor?: string;
  height?: number;
  interactive?: boolean;
  widthOverride?: number;
  intervalTrend?: 'up' | 'down' | 'flat' | undefined;
  intervalLabel?: string;
  /** Оси справа/снизу, пунктир у последней цены — как в T‑Invest. */
  tinvestVariant?: boolean;
  priceDecimals?: number;
  /** Горизонтальный скролл, если точек много (T‑Invest). */
  enableHorizontalPan?: boolean;
  /** Первичная загрузка (пустые свечи). */
  loading?: boolean;
  /** Обновление при смене периода (поверх графика). */
  refreshing?: boolean;
  /**
   * Долгое удержание на области графика — лёгкая анимация масштаба и колбэк (например, перенос в дневник).
   * Координаты экрана — для позиции всплывающего меню.
   */
  onLongPressJournal?: (pos: { absoluteX: number; absoluteY: number }) => void;
  omitToolbar?: boolean;
  chartIndicators?: PriceChartIndicatorsControl;
  maxZoom?: number;
  showZoomGestureHint?: boolean;
  crosshairFingerScrub?: boolean;
  crosshairTooltipColors?: { fill?: string; text?: string };
  crosshairGuideColor?: string;
  chartDrawingTool?: ChartDrawingTool;
  userDrawings?: ChartUserDrawing[];
  onUserDrawingsChange?: (next: ChartUserDrawing[]) => void;
  drawingColor?: string;
}) {
  const { width: winW } = useWindowDimensions();
  const W =
    widthOverride != null
      ? Math.max(72, widthOverride)
      : Math.min(Math.max(winW - 32, 260), 420);
  const areaGradId = useId().replace(/:/g, '_');
  const crosshairBadgeLabelColor = crosshairTooltipColors?.text ?? '#ffffff';

  const [zoom, setZoom] = useState(1);
  const [crosshairIdx, setCrosshairIdx] = useState<number | null>(null);
  const [drawingDraft, setDrawingDraft] = useState<ChartDrawingHit[]>([]);
  const [drawingDragPreview, setDrawingDragPreview] = useState<ChartDrawingHit | null>(null);
  const drawingDragPreviewRef = useRef<ChartDrawingHit | null>(null);
  const drawingDraftRef = useRef<ChartDrawingHit[]>([]);
  drawingDraftRef.current = drawingDraft;
  const userDrawingsRef = useRef(userDrawings);
  userDrawingsRef.current = userDrawings;
  /** Блокировка горизонтального ScrollView, пока палец на кроссхейре / рисовании (счётчик вложенных жестов). */
  const chartHScrollLockDepthRef = useRef(0);
  const [hChartScrollLocked, setHChartScrollLocked] = useState(false);
  const [maInternal, setMaInternal] = useState(false);
  const [volInternal, setVolInternal] = useState(true);
  const [rsiInternal, setRsiInternal] = useState(false);
  const maEnabled = chartIndicators?.ma ?? maInternal;
  const volStripEnabled = chartIndicators?.vol ?? volInternal;
  const rsiEnabled = chartIndicators?.rsi ?? rsiInternal;
  const setMaEnabled = useCallback(
    (v: boolean) => {
      if (chartIndicators) chartIndicators.onMa(v);
      else setMaInternal(v);
    },
    [chartIndicators]
  );
  const setVolStripEnabled = useCallback(
    (v: boolean) => {
      if (chartIndicators) chartIndicators.onVol(v);
      else setVolInternal(v);
    },
    [chartIndicators]
  );
  const setRsiEnabled = useCallback(
    (v: boolean) => {
      if (chartIndicators) chartIndicators.onRsi(v);
      else setRsiInternal(v);
    },
    [chartIndicators]
  );
  const holdScale = useSharedValue(1);
  const holdStyle = useAnimatedStyle(() => ({
    transform: [{ scale: holdScale.value }],
  }));
  const lastCrosshairIdxRef = useRef<number | null>(null);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const pinchBase = useRef(1);
  const zoomRafRef = useRef<number | null>(null);
  const pendingZoomRef = useRef(1);
  const maxZoomRef = useRef(Math.max(1, maxZoom));
  maxZoomRef.current = Math.max(1, maxZoom);

  const lineData = useMemo(() => {
    if (candles.length === 0 || mode !== 'line') return [] as Candle[];
    return downsampleLineCandles(candles, MAX_RENDER_POINTS);
  }, [candles, mode]);

  const ohlcData = useMemo(() => {
    if (candles.length === 0 || mode === 'line') return [] as Candle[];
    const b = bucketCandles(candles, MAX_RENDER_POINTS);
    if (mode === 'heikin') return heikinAshiFromCandles(b);
    return b;
  }, [candles, mode]);

  /** Единый ряд для оси X, сетки и т.д. */
  const chartSeries = mode === 'line' ? lineData : ohlcData;

  const hasVolumeData = useMemo(
    () => chartSeries.some((c) => typeof c.volume === 'number' && c.volume > 0),
    [chartSeries]
  );

  /** Добавляем высоту полос к контейнеру, чтобы область цены не сжималась при Vol/RSI. */
  const H = useMemo(() => {
    if (!tinvestVariant) return height;
    const v = volStripEnabled && hasVolumeData ? VOL_STRIP_H : 0;
    const r = rsiEnabled ? RSI_STRIP_H : 0;
    return height + v + r;
  }, [height, tinvestVariant, volStripEnabled, hasVolumeData, rsiEnabled]);

  const pinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .enabled(interactive)
        .onBegin(() => {
          pinchBase.current = zoomRef.current;
        })
        .onUpdate((e) => {
          const cap = maxZoomRef.current;
          const z = Math.min(cap, Math.max(1, pinchBase.current * e.scale));
          pendingZoomRef.current = z;
          if (zoomRafRef.current != null) return;
          zoomRafRef.current = requestAnimationFrame(() => {
            zoomRafRef.current = null;
            setZoom(pendingZoomRef.current);
          });
        })
        .onEnd(() => {
          if (zoomRafRef.current != null) {
            cancelAnimationFrame(zoomRafRef.current);
            zoomRafRef.current = null;
          }
          setZoom(pendingZoomRef.current);
        }),
    [interactive]
  );

  const chartW = useMemo(() => {
    if (!tinvestVariant) return W * zoom;
    const n = chartSeries.length;
    const minPx = mode === 'line' ? 4 : 5;
    const baseExpand =
      enableHorizontalPan && n >= 2
        ? Math.max(W, n * minPx + PAD * 2 + RIGHT_AXIS + 16)
        : W;
    return baseExpand * zoom;
  }, [tinvestVariant, enableHorizontalPan, chartSeries.length, mode, W, zoom]);

  /** Пока палец на графике (кроссхейр / рисование), горизонтальный скролл отключается. */
  const chartPointerLocksHScroll = useMemo(
    () =>
      tinvestVariant &&
      (chartW > W || crosshairFingerScrub || chartDrawingTool !== 'none'),
    [tinvestVariant, chartW, W, crosshairFingerScrub, chartDrawingTool]
  );

  const acquireChartHScrollLock = useCallback(() => {
    if (!chartPointerLocksHScroll) return;
    chartHScrollLockDepthRef.current += 1;
    if (chartHScrollLockDepthRef.current === 1) setHChartScrollLocked(true);
  }, [chartPointerLocksHScroll]);

  const releaseChartHScrollLock = useCallback(() => {
    chartHScrollLockDepthRef.current = Math.max(0, chartHScrollLockDepthRef.current - 1);
    if (chartHScrollLockDepthRef.current === 0) setHChartScrollLocked(false);
  }, []);

  const up = upColor ?? accent;
  const down = downColor ?? accent;

  const plotLayout = useMemo(() => {
    const plotW = chartW - PAD * 2 - (tinvestVariant ? RIGHT_AXIS : 0);
    const volBand =
      tinvestVariant && volStripEnabled && hasVolumeData ? VOL_STRIP_H : 0;
    const rsiBand = tinvestVariant && rsiEnabled ? RSI_STRIP_H : 0;
    const innerTop = PAD + TOP_PAD;
    const plotH =
      H - PAD * 2 - (tinvestVariant ? BOTTOM_AXIS : 0) - TOP_PAD - volBand - rsiBand;
    return {
      plotW,
      plotH,
      innerLeft: PAD,
      innerTop,
      volBand,
      rsiBand,
      priceBottom: innerTop + plotH,
    };
  }, [chartW, H, tinvestVariant, volStripEnabled, hasVolumeData, rsiEnabled]);

  const linePath = useMemo(() => {
    if (mode !== 'line' || lineData.length < 2) return null;
    const closes = lineData.map((c) => c.close);
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const span = max - min || 1;
    const { plotW, plotH, innerLeft, innerTop } = plotLayout;
    const pts = closes.map((v, i) => {
      const x = innerLeft + (plotW * i) / (closes.length - 1);
      const y = innerTop + plotH * (1 - (v - min) / span);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    });
    const lastCloseOrig =
      candles.length > 0 ? candles[candles.length - 1]!.close : closes[closes.length - 1]!;
    const lastY = innerTop + plotH * (1 - (lastCloseOrig - min) / span);
    const bottomY = innerTop + plotH;
    const areaPolygon = `${pts.join(' ')} ${(innerLeft + plotW).toFixed(2)},${bottomY.toFixed(2)} ${innerLeft.toFixed(2)},${bottomY.toFixed(2)}`;
    const firstOpen = lineData[0]!.open;
    const periodOpenY = innerTop + plotH * (1 - (firstOpen - min) / span);
    return {
      points: pts.join(' '),
      areaPolygon,
      min,
      max,
      last: lastCloseOrig,
      lastY,
      innerH: plotH,
      innerLeft,
      innerTop,
      plotW,
      closes,
      times: lineData.map((c) => c.time),
      periodOpenY,
      firstOpen,
    };
  }, [candles, lineData, mode, plotLayout]);

  const candleLayout = useMemo(() => {
    if (mode === 'line' || ohlcData.length < 1) return null;
    const n = ohlcData.length;
    const { plotW, plotH, innerLeft, innerTop } = plotLayout;
    const lows = ohlcData.map((c) => c.low);
    const highs = ohlcData.map((c) => c.high);
    const lo = Math.min(...lows);
    const hi = Math.max(...highs);
    const span = hi - lo || 1;
    const yAt = (v: number) => innerTop + plotH * (1 - (v - lo) / span);
    const slot = plotW / n;
    const bodyW = Math.min(12, slot * 0.72);

    const items = ohlcData.map((c, i) => {
      const xCenter = innerLeft + (i + 0.5) * slot;
      const yHigh = yAt(c.high);
      const yLow = yAt(c.low);
      const yOpen = yAt(c.open);
      const yClose = yAt(c.close);
      const top = Math.min(yOpen, yClose);
      const bot = Math.max(yOpen, yClose);
      const bull = c.close >= c.open;
      return {
        xCenter,
        yHigh,
        yLow,
        yOpen,
        yClose,
        top,
        bot,
        bodyW,
        bull,
        xLeft: xCenter - bodyW / 2,
        c,
      };
    });

    const lastClose =
      candles.length > 0 ? candles[candles.length - 1]!.close : ohlcData[ohlcData.length - 1]!.close;
    const periodOpenY = yAt(ohlcData[0]!.open);
    return {
      items,
      min: lo,
      max: hi,
      lastClose,
      innerH: plotH,
      innerLeft,
      innerTop,
      plotW,
      periodOpenY,
    };
  }, [candles, ohlcData, mode, plotLayout]);

  const volumeStripLayout = useMemo(() => {
    if (!tinvestVariant || !volStripEnabled || !hasVolumeData || chartSeries.length < 1) return null;
    const { innerLeft, plotW, priceBottom, volBand } = plotLayout;
    if (volBand <= 0) return null;
    const gap = 2;
    const volTop = priceBottom + gap;
    const volInnerH = Math.max(4, volBand - gap - 2);
    const vols = chartSeries.map((c) =>
      typeof c.volume === 'number' && c.volume > 0 ? c.volume : 0
    );
    const vmax = Math.max(...vols, 1e-9);
    const n = chartSeries.length;
    const items = chartSeries.map((c, i) => {
      const xCenter =
        mode === 'line' && n > 1
          ? innerLeft + (plotW * i) / (n - 1)
          : innerLeft + (i + 0.5) * (plotW / n);
      const slotW = mode === 'line' && n > 1 ? plotW / (n - 1) : plotW / n;
      const bodyW = Math.min(mode === 'line' ? 6 : 12, slotW * 0.72);
      const h = volInnerH * (vols[i]! / vmax);
      const y = volTop + volInnerH - h;
      return {
        x: xCenter - bodyW / 2,
        y,
        w: bodyW,
        h,
        fill: c.close >= c.open ? up : down,
      };
    });
    return { volTop, volInnerH, items };
  }, [tinvestVariant, volStripEnabled, hasVolumeData, chartSeries, plotLayout, mode, up, down]);

  const rsiStripLayout = useMemo(() => {
    if (!tinvestVariant || !rsiEnabled || chartSeries.length < 2) return null;
    const { innerLeft, plotW, priceBottom, volBand, rsiBand } = plotLayout;
    if (rsiBand <= 0) return null;
    const gap = 2;
    const rsiTop = priceBottom + gap + volBand + (volBand > 0 ? gap : 0);
    const rsiInnerH = Math.max(8, rsiBand - 6);
    const closes = chartSeries.map((c) => c.close);
    const rsiVals = rsiFromCloses(closes, 14);
    const n = chartSeries.length;
    const pts: string[] = [];
    for (let i = 0; i < n; i++) {
      const r = rsiVals[i];
      if (r == null) continue;
      const x =
        mode === 'line' && n > 1
          ? innerLeft + (plotW * i) / (n - 1)
          : innerLeft + (i + 0.5) * (plotW / n);
      const y = rsiTop + rsiInnerH * (1 - r / 100);
      pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
    }
    return { points: pts.join(' '), rsiTop, rsiInnerH, rsiVals };
  }, [tinvestVariant, rsiEnabled, chartSeries, plotLayout, mode]);

  const empty =
    (mode === 'line' && (!linePath || lineData.length < 2)) ||
    (mode !== 'line' && (!candleLayout || ohlcData.length < 1));

  const gridY = (t: number) => {
    const ih = linePath?.innerH ?? candleLayout?.innerH ?? H - PAD * 2;
    const top = linePath?.innerTop ?? candleLayout?.innerTop ?? PAD;
    return top + ih * t;
  };

  const yTickVals = useMemo(() => {
    if (mode === 'line' && linePath) {
      const { min, max } = linePath;
      const span = max - min || 1;
      return Array.from({ length: GRID_DIV + 1 }, (_, i) => max - (span * i) / GRID_DIV);
    }
    if (mode !== 'line' && candleLayout) {
      const { min, max } = candleLayout;
      const span = max - min || 1;
      return Array.from({ length: GRID_DIV + 1 }, (_, i) => max - (span * i) / GRID_DIV);
    }
    return Array.from({ length: GRID_DIV + 1 }, () => 0);
  }, [mode, linePath, candleLayout]);

  useEffect(() => {
    setCrosshairIdx(null);
    lastCrosshairIdxRef.current = null;
  }, [mode, candles.length, candles[0]?.time, candles[candles.length - 1]?.time]);

  useEffect(() => {
    drawingDraftRef.current = [];
    setDrawingDraft([]);
    drawingDragPreviewRef.current = null;
    setDrawingDragPreview(null);
  }, [chartDrawingTool, mode, candles.length, candles[0]?.time, candles[candles.length - 1]?.time]);

  useEffect(() => {
    if (chartDrawingTool !== 'none') {
      setCrosshairIdx(null);
      lastCrosshairIdxRef.current = null;
    }
  }, [chartDrawingTool]);

  const plotHitBox = useMemo(() => {
    if (!tinvestVariant) return null;
    return {
      innerLeft: plotLayout.innerLeft,
      innerTop: plotLayout.innerTop,
      plotW: plotLayout.plotW,
      priceBottom: plotLayout.priceBottom,
    };
  }, [tinvestVariant, plotLayout.innerLeft, plotLayout.innerTop, plotLayout.plotW, plotLayout.priceBottom]);

  const plotSeriesMeta = useMemo(() => {
    if (mode === 'line' && linePath) {
      return { n: linePath.closes.length, min: linePath.min, max: linePath.max };
    }
    if (mode !== 'line' && candleLayout) {
      return { n: candleLayout.items.length, min: candleLayout.min, max: candleLayout.max };
    }
    return null;
  }, [mode, linePath, candleLayout]);

  const commitUserDrawing = useCallback(
    (shape: ChartUserDrawing) => {
      onUserDrawingsChange?.([...userDrawingsRef.current, shape]);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [onUserDrawingsChange]
  );

  const clearDrawingPreview = useCallback(() => {
    drawingDragPreviewRef.current = null;
    setDrawingDragPreview(null);
  }, []);

  const handleDrawingTap = useCallback(
    (x: number, y: number) => {
      if (!interactive || chartDrawingTool === 'none' || !plotHitBox || !plotSeriesMeta) return;
      const hit = hitPricePlot(x, y, plotHitBox, mode, plotSeriesMeta.n, plotSeriesMeta.min, plotSeriesMeta.max);
      if (!hit) return;
      clearDrawingPreview();
      const tool = chartDrawingTool;
      const d = drawingDraftRef.current;

      if (tool === 'h') {
        commitUserDrawing({ id: nextDrawingId(), kind: 'h', price: hit.price });
        return;
      }

      if (tool === 'ruler' || tool === 'trend' || tool === 'ray' || tool === 'fibo') {
        if (d.length === 0) {
          const next = [hit];
          drawingDraftRef.current = next;
          setDrawingDraft(next);
          void Haptics.selectionAsync();
          return;
        }
        const a = d[0]!;
        const id = nextDrawingId();
        if (tool === 'ruler') {
          commitUserDrawing({ id, kind: 'ruler', i1: a.idxFrac, p1: a.price, i2: hit.idxFrac, p2: hit.price });
        } else if (tool === 'trend') {
          commitUserDrawing({ id, kind: 'trend', i1: a.idxFrac, p1: a.price, i2: hit.idxFrac, p2: hit.price });
        } else if (tool === 'ray') {
          commitUserDrawing({ id, kind: 'ray', i1: a.idxFrac, p1: a.price, i2: hit.idxFrac, p2: hit.price });
        } else {
          commitUserDrawing({
            id,
            kind: 'fibo',
            pHigh: Math.max(a.price, hit.price),
            pLow: Math.min(a.price, hit.price),
          });
        }
        drawingDraftRef.current = [];
        setDrawingDraft([]);
        return;
      }

      if (tool === 'channel') {
        if (d.length === 0) {
          const next = [hit];
          drawingDraftRef.current = next;
          setDrawingDraft(next);
          void Haptics.selectionAsync();
          return;
        }
        if (d.length === 1) {
          const next = [...d, hit];
          drawingDraftRef.current = next;
          setDrawingDraft(next);
          void Haptics.selectionAsync();
          return;
        }
        const a = d[0]!;
        const b = d[1]!;
        commitUserDrawing({
          id: nextDrawingId(),
          kind: 'channel',
          i1: a.idxFrac,
          p1: a.price,
          i2: b.idxFrac,
          p2: b.price,
          i3: hit.idxFrac,
          p3: hit.price,
        });
        drawingDraftRef.current = [];
        setDrawingDraft([]);
      }
    },
    [interactive, chartDrawingTool, plotHitBox, plotSeriesMeta, mode, commitUserDrawing, clearDrawingPreview]
  );

  const drawingFingerFollow =
    interactive &&
    tinvestVariant &&
    chartDrawingTool !== 'none' &&
    ((chartDrawingTool === 'h' && drawingDraft.length === 0) ||
      ((chartDrawingTool === 'ruler' ||
        chartDrawingTool === 'trend' ||
        chartDrawingTool === 'ray' ||
        chartDrawingTool === 'fibo') &&
        drawingDraft.length === 1) ||
      (chartDrawingTool === 'channel' && drawingDraft.length === 2));

  const handleDrawingMove = useCallback(
    (x: number, y: number) => {
      if (!interactive || chartDrawingTool === 'none' || !tinvestVariant || !plotHitBox || !plotSeriesMeta) return;
      const d = drawingDraftRef.current;
      const tool = chartDrawingTool;
      const ff =
        (tool === 'h' && d.length === 0) ||
        ((tool === 'ruler' || tool === 'trend' || tool === 'ray' || tool === 'fibo') && d.length === 1) ||
        (tool === 'channel' && d.length === 2);
      if (!ff) return;
      const hit = hitPricePlot(x, y, plotHitBox, mode, plotSeriesMeta.n, plotSeriesMeta.min, plotSeriesMeta.max);
      if (!hit) return;
      drawingDragPreviewRef.current = hit;
      setDrawingDragPreview(hit);
    },
    [interactive, chartDrawingTool, tinvestVariant, plotHitBox, plotSeriesMeta, mode]
  );

  const handleDrawingPanEnd = useCallback(() => {
    const preview = drawingDragPreviewRef.current;
    if (!preview || !plotHitBox || !plotSeriesMeta || chartDrawingTool === 'none') {
      clearDrawingPreview();
      return;
    }
    const tool = chartDrawingTool;
    const d = drawingDraftRef.current;
    const ff =
      (tool === 'h' && d.length === 0) ||
      ((tool === 'ruler' || tool === 'trend' || tool === 'ray' || tool === 'fibo') && d.length === 1) ||
      (tool === 'channel' && d.length === 2);
    if (!ff) {
      clearDrawingPreview();
      return;
    }
    drawingDragPreviewRef.current = null;
    setDrawingDragPreview(null);

    if (tool === 'h') {
      commitUserDrawing({ id: nextDrawingId(), kind: 'h', price: preview.price });
      return;
    }
    if ((tool === 'ruler' || tool === 'trend' || tool === 'ray' || tool === 'fibo') && d.length === 1) {
      const a = d[0]!;
      const id = nextDrawingId();
      if (tool === 'ruler') {
        commitUserDrawing({ id, kind: 'ruler', i1: a.idxFrac, p1: a.price, i2: preview.idxFrac, p2: preview.price });
      } else if (tool === 'trend') {
        commitUserDrawing({ id, kind: 'trend', i1: a.idxFrac, p1: a.price, i2: preview.idxFrac, p2: preview.price });
      } else if (tool === 'ray') {
        commitUserDrawing({ id, kind: 'ray', i1: a.idxFrac, p1: a.price, i2: preview.idxFrac, p2: preview.price });
      } else {
        commitUserDrawing({
          id,
          kind: 'fibo',
          pHigh: Math.max(a.price, preview.price),
          pLow: Math.min(a.price, preview.price),
        });
      }
      drawingDraftRef.current = [];
      setDrawingDraft([]);
      return;
    }
    if (tool === 'channel' && d.length === 2) {
      const a = d[0]!;
      const b = d[1]!;
      commitUserDrawing({
        id: nextDrawingId(),
        kind: 'channel',
        i1: a.idxFrac,
        p1: a.price,
        i2: b.idxFrac,
        p2: b.price,
        i3: preview.idxFrac,
        p3: preview.price,
      });
      drawingDraftRef.current = [];
      setDrawingDraft([]);
    }
  }, [chartDrawingTool, plotHitBox, plotSeriesMeta, commitUserDrawing, clearDrawingPreview]);

  const handleTap = useCallback(
    (x: number, y: number) => {
      if (!interactive) return;
      if (chartDrawingTool !== 'none' && tinvestVariant) {
        handleDrawingTap(x, y);
        return;
      }
      let newIdx: number | null = null;
      if (mode === 'line' && linePath) {
        const n = linePath.closes.length;
        const { innerLeft, plotW } = linePath;
        if (n < 1 || x < innerLeft || x > innerLeft + plotW) {
          lastCrosshairIdxRef.current = null;
          setCrosshairIdx(null);
          return;
        }
        if (n === 1) {
          newIdx = 0;
        } else {
          const t = (x - innerLeft) / plotW;
          newIdx = Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))));
        }
      } else if (mode !== 'line' && candleLayout) {
        const n = candleLayout.items.length;
        const { innerLeft, plotW } = candleLayout;
        if (n < 1 || x < innerLeft || x > innerLeft + plotW) {
          lastCrosshairIdxRef.current = null;
          setCrosshairIdx(null);
          return;
        }
        const slot = plotW / n;
        newIdx = Math.max(0, Math.min(n - 1, Math.floor((x - innerLeft) / slot)));
      }
      if (newIdx !== null && newIdx !== lastCrosshairIdxRef.current) {
        lastCrosshairIdxRef.current = newIdx;
        Haptics.selectionAsync().catch(() => {});
      }
      if (newIdx !== null) setCrosshairIdx(newIdx);
    },
    [interactive, mode, linePath, candleLayout, chartDrawingTool, tinvestVariant, handleDrawingTap]
  );

  const resetZoomToOne = useCallback(() => {
    setZoom(1);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }, []);

  /** Блокировка скролла через обёртку тапа только в режиме рисования; кроссхайр-скраб — через Manual ниже. */
  const tapChartHScrollLockWrappers = useMemo(
    () => chartPointerLocksHScroll && chartDrawingTool !== 'none',
    [chartPointerLocksHScroll, chartDrawingTool]
  );

  const tapGesture = useMemo(() => {
    let g = Gesture.Tap().enabled(interactive);
    if (tapChartHScrollLockWrappers) {
      g = g
        .onTouchesDown(() => {
          'worklet';
          runOnJS(acquireChartHScrollLock)();
        })
        .onFinalize(() => {
          'worklet';
          runOnJS(releaseChartHScrollLock)();
        });
    }
    return g.onEnd((e) => {
      'worklet';
      runOnJS(handleTap)(e.x, e.y);
    });
  }, [interactive, handleTap, tapChartHScrollLockWrappers, acquireChartHScrollLock, releaseChartHScrollLock]);

  const effectiveLongPressJournal = chartDrawingTool !== 'none' ? undefined : onLongPressJournal;
  const crosshairPanDelayMs = effectiveLongPressJournal ? 720 : 400;

  const panCrosshairGestureLongPress = useMemo(
    () =>
      Gesture.Pan()
        .enabled(interactive && chartDrawingTool === 'none' && !crosshairFingerScrub)
        .activateAfterLongPress(crosshairPanDelayMs)
        .onBegin(() => {
          'worklet';
          runOnJS(acquireChartHScrollLock)();
        })
        .onUpdate((e) => {
          'worklet';
          runOnJS(handleTap)(e.x, e.y);
        })
        .onFinalize(() => {
          'worklet';
          runOnJS(releaseChartHScrollLock)();
        }),
    [
      interactive,
      chartDrawingTool,
      crosshairFingerScrub,
      handleTap,
      crosshairPanDelayMs,
      acquireChartHScrollLock,
      releaseChartHScrollLock,
    ]
  );

  const panCrosshairGestureScrub = useMemo(
    () =>
      Gesture.Pan()
        .enabled(interactive && chartDrawingTool === 'none' && crosshairFingerScrub)
        .onBegin((e) => {
          'worklet';
          runOnJS(handleTap)(e.x, e.y);
        })
        .onUpdate((e) => {
          'worklet';
          runOnJS(handleTap)(e.x, e.y);
        }),
    [interactive, chartDrawingTool, crosshairFingerScrub, handleTap]
  );

  const tapOrPanRace = useMemo(() => {
    if (crosshairFingerScrub) {
      return Gesture.Race(tapGesture, panCrosshairGestureScrub);
    }
    return Gesture.Race(tapGesture, panCrosshairGestureLongPress);
  }, [crosshairFingerScrub, tapGesture, panCrosshairGestureScrub, panCrosshairGestureLongPress]);

  const doubleTapZoomGesture = useMemo(
    () =>
      Gesture.Tap()
        .numberOfTaps(2)
        .enabled(interactive && chartDrawingTool === 'none')
        .onEnd(() => {
          'worklet';
          runOnJS(resetZoomToOne)();
        }),
    [interactive, chartDrawingTool, resetZoomToOne]
  );

  const crosshairGestures = useMemo(
    () => Gesture.Exclusive(doubleTapZoomGesture, tapOrPanRace),
    [doubleTapZoomGesture, tapOrPanRace]
  );

  const drawingFollowPanGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(drawingFingerFollow)
        .onTouchesDown(() => {
          'worklet';
          runOnJS(acquireChartHScrollLock)();
        })
        .onBegin((e) => {
          'worklet';
          runOnJS(handleDrawingMove)(e.x, e.y);
        })
        .onUpdate((e) => {
          'worklet';
          runOnJS(handleDrawingMove)(e.x, e.y);
        })
        .onEnd(() => {
          'worklet';
          runOnJS(handleDrawingPanEnd)();
        })
        .onFinalize(() => {
          'worklet';
          runOnJS(releaseChartHScrollLock)();
        }),
    [
      drawingFingerFollow,
      handleDrawingMove,
      handleDrawingPanEnd,
      acquireChartHScrollLock,
      releaseChartHScrollLock,
    ]
  );

  const tapOrDrawRace = useMemo(() => {
    if (chartDrawingTool !== 'none' && tinvestVariant) {
      if (drawingFingerFollow) return Gesture.Race(tapGesture, drawingFollowPanGesture);
      return tapGesture;
    }
    return crosshairGestures;
  }, [
    chartDrawingTool,
    tinvestVariant,
    drawingFingerFollow,
    tapGesture,
    drawingFollowPanGesture,
    crosshairGestures,
  ]);

  const journalLongPressHaptic = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, []);

  const journalLongPressGesture = useMemo(() => {
    if (!effectiveLongPressJournal) return null;
    const js = effectiveLongPressJournal;
    return Gesture.LongPress()
      .minDuration(480)
      .maxDistance(14)
      .onStart((e) => {
        'worklet';
        runOnJS(journalLongPressHaptic)();
        holdScale.value = withSequence(
          withSpring(1.045, { damping: 15, stiffness: 320 }),
          withSpring(1, { damping: 17, stiffness: 280 })
        );
        runOnJS(js)({ absoluteX: e.absoluteX, absoluteY: e.absoluteY });
      });
  }, [effectiveLongPressJournal, holdScale, journalLongPressHaptic]);

  const journalOrCrosshairGestures = useMemo(() => {
    if (!journalLongPressGesture) return tapOrDrawRace;
    return Gesture.Exclusive(journalLongPressGesture, tapOrDrawRace);
  }, [journalLongPressGesture, tapOrDrawRace]);

  /** Пока палец на графике в режиме скраба кроссхейра — горизонтальный скролл выключен (только линейка/касание). */
  const chartScrubHScrollLockGesture = useMemo(() => {
    if (!interactive || chartDrawingTool !== 'none' || !crosshairFingerScrub || !chartPointerLocksHScroll) {
      return null;
    }
    return Gesture.Manual()
      .onTouchesDown(() => {
        'worklet';
        runOnJS(acquireChartHScrollLock)();
      })
      .onTouchesUp(() => {
        'worklet';
        runOnJS(releaseChartHScrollLock)();
      })
      .onTouchesCancelled(() => {
        'worklet';
        runOnJS(releaseChartHScrollLock)();
      });
  }, [
    interactive,
    chartDrawingTool,
    crosshairFingerScrub,
    chartPointerLocksHScroll,
    acquireChartHScrollLock,
    releaseChartHScrollLock,
  ]);

  const composedGesture = useMemo(() => {
    const core = Gesture.Simultaneous(pinchGesture, journalOrCrosshairGestures);
    if (chartScrubHScrollLockGesture == null) return core;
    return Gesture.Simultaneous(chartScrubHScrollLockGesture, core);
  }, [pinchGesture, journalOrCrosshairGestures, chartScrubHScrollLockGesture]);

  const crosshairSnapshot = useMemo(() => {
    if (crosshairIdx == null) return null;
    if (mode === 'line' && linePath) {
      const n = linePath.closes.length;
      const idx = Math.min(n - 1, Math.max(0, crosshairIdx));
      const { closes, times, min, max, innerLeft, innerTop, plotW, innerH } = linePath;
      const span = max - min || 1;
      const snapX = innerLeft + (n <= 1 ? plotW / 2 : (plotW * idx) / (n - 1));
      const snapY = innerTop + innerH * (1 - (closes[idx]! - min) / span);
      return {
        kind: 'line' as const,
        snapX,
        snapY,
        time: times[idx]!,
        close: closes[idx]!,
        innerLeft,
        innerTop,
        plotW,
        innerH,
      };
    }
    if (mode !== 'line' && candleLayout) {
      const n = candleLayout.items.length;
      const idx = Math.min(n - 1, Math.max(0, crosshairIdx));
      const it = candleLayout.items[idx]!;
      return {
        kind: 'candle' as const,
        snapX: it.xCenter,
        snapY: it.yClose,
        c: it.c,
        innerLeft: candleLayout.innerLeft,
        innerTop: candleLayout.innerTop,
        plotW: candleLayout.plotW,
        innerH: candleLayout.innerH,
      };
    }
    return null;
  }, [crosshairIdx, mode, linePath, candleLayout]);

  const maOverlayPoints = useMemo(() => {
    if (!maEnabled || !tinvestVariant) return null;
    if (mode === 'line' && linePath) {
      const { innerLeft, innerTop, plotW, innerH, min, max, closes } = linePath;
      const span = max - min || 1;
      const n = closes.length;
      if (n < MA_PERIOD) return null;
      const pts: string[] = [];
      for (let i = MA_PERIOD - 1; i < n; i++) {
        let s = 0;
        for (let j = 0; j < MA_PERIOD; j++) s += closes[i - j]!;
        const avg = s / MA_PERIOD;
        const x = innerLeft + (plotW * i) / (n - 1);
        const y = innerTop + innerH * (1 - (avg - min) / span);
        pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
      }
      return pts.join(' ');
    }
    if (mode !== 'line' && candleLayout) {
      const closes = ohlcData.map((c) => c.close);
      const n = closes.length;
      if (n < MA_PERIOD) return null;
      const { innerLeft, innerTop, plotW, innerH, min, max } = candleLayout;
      const span = max - min || 1;
      const slot = plotW / n;
      const pts: string[] = [];
      for (let i = MA_PERIOD - 1; i < n; i++) {
        let s = 0;
        for (let j = 0; j < MA_PERIOD; j++) s += closes[i - j]!;
        const avg = s / MA_PERIOD;
        const x = innerLeft + (i + 0.5) * slot;
        const y = innerTop + innerH * (1 - (avg - min) / span);
        pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
      }
      return pts.join(' ');
    }
    return null;
  }, [maEnabled, tinvestVariant, mode, linePath, candleLayout, ohlcData]);

  const xTickMeta = useMemo(() => {
    if (!tinvestVariant || chartSeries.length < 2) return [];
    return xAxisLabelsFromCandles(chartSeries, 4);
  }, [tinvestVariant, chartSeries]);

  const formatXAxisLabel = useCallback((t: number) => {
    const d = new Date(t);
    if (Number.isNaN(d.getTime())) return '—';
    const sameYear = chartSeries.length >= 2
      ? new Date(chartSeries[0]!.time).getFullYear() ===
        new Date(chartSeries[chartSeries.length - 1]!.time).getFullYear()
      : true;
    if (!sameYear) {
      return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: '2-digit' });
    }
    const spanMs =
      chartSeries.length >= 2
        ? chartSeries[chartSeries.length - 1]!.time - chartSeries[0]!.time
        : 0;
    const dayMs = 86400000;
    if (spanMs <= dayMs * 2) {
      return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    }
    if (spanMs <= dayMs * 120) {
      return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
    }
    return d.toLocaleDateString('ru-RU', { month: 'short', year: 'numeric' });
  }, [chartSeries]);

  const zoomOut = useCallback(() => {
    setZoom((z) => Math.max(1, Math.round((z - 0.25) * 100) / 100));
  }, []);
  const zoomIn = useCallback(() => {
    const cap = Math.max(1, maxZoom);
    setZoom((z) => Math.min(cap, Math.round((z + 0.25) * 100) / 100));
  }, [maxZoom]);

  const plotRight = chartW - PAD - (tinvestVariant ? RIGHT_AXIS : 0);

  const userDrawingOverlay = useMemo(() => {
    if (empty || !tinvestVariant || !plotHitBox || !plotSeriesMeta) return null;
    const { innerLeft, innerTop, plotW, priceBottom } = plotHitBox;
    const right = innerLeft + plotW;
    const bottom = priceBottom;
    const { n, min, max } = plotSeriesMeta;
    const innerH = priceBottom - innerTop;
    if (innerH <= 0) return null;
    const span = max - min || 1;
    const els: React.ReactNode[] = [];

    const pushRulerLabel = (ax: number, ay: number, bx: number, by: number, p1: number, p2: number) => {
      const midX = (ax + bx) / 2;
      const midY = (ay + by) / 2;
      const dp = p2 - p1;
      const pct = Math.abs(p1) > 1e-12 ? (dp / p1) * 100 : 0;
      const label = `Δ ${dp >= 0 ? '+' : ''}${dp.toFixed(priceDecimals)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
      els.push(
        <SvgText key={`rl-${els.length}`} x={midX + 6} y={midY - 6} fill={drawingColor} fontSize={10} fontWeight="700">
          {label}
        </SvgText>
      );
    };

    for (const dr of userDrawings) {
      if (dr.kind === 'h') {
        const y = innerTop + innerH * (1 - (dr.price - min) / span);
        els.push(
          <Line
            key={dr.id}
            x1={innerLeft}
            y1={y}
            x2={right}
            y2={y}
            stroke={drawingColor}
            strokeWidth={1.2}
            strokeDasharray="6 4"
            opacity={0.95}
          />
        );
      } else if (dr.kind === 'ruler') {
        const A = dataToPixel(dr.i1, dr.p1, mode, n, min, max, plotHitBox);
        const B = dataToPixel(dr.i2, dr.p2, mode, n, min, max, plotHitBox);
        if (A && B) {
          els.push(<Line key={dr.id} x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={drawingColor} strokeWidth={1.5} />);
          els.push(<Circle key={`${dr.id}-a`} cx={A.x} cy={A.y} r={3} fill={drawingColor} />);
          els.push(<Circle key={`${dr.id}-b`} cx={B.x} cy={B.y} r={3} fill={drawingColor} />);
          pushRulerLabel(A.x, A.y, B.x, B.y, dr.p1, dr.p2);
        }
      } else if (dr.kind === 'trend') {
        const A = dataToPixel(dr.i1, dr.p1, mode, n, min, max, plotHitBox);
        const B = dataToPixel(dr.i2, dr.p2, mode, n, min, max, plotHitBox);
        if (A && B) {
          const seg = clipInfiniteLineToRect(A.x, A.y, B.x, B.y, innerLeft, innerTop, right, bottom);
          if (seg) {
            const [xa, ya, xb, yb] = seg;
            els.push(
              <Line key={dr.id} x1={xa} y1={ya} x2={xb} y2={yb} stroke={drawingColor} strokeWidth={1.2} opacity={0.9} />
            );
          }
        }
      } else if (dr.kind === 'ray') {
        const A = dataToPixel(dr.i1, dr.p1, mode, n, min, max, plotHitBox);
        const B = dataToPixel(dr.i2, dr.p2, mode, n, min, max, plotHitBox);
        if (A && B) {
          const seg = clipRayToRect(A.x, A.y, B.x, B.y, innerLeft, innerTop, right, bottom);
          if (seg) {
            const [xa, ya, xb, yb] = seg;
            els.push(
              <Line key={dr.id} x1={xa} y1={ya} x2={xb} y2={yb} stroke={drawingColor} strokeWidth={1.2} opacity={0.9} />
            );
          }
        }
      } else if (dr.kind === 'fibo') {
        const levels = fibPrices(dr.pHigh, dr.pLow);
        levels.forEach((price, i) => {
          const y = innerTop + innerH * (1 - (price - min) / span);
          els.push(
            <Line
              key={`${dr.id}-f${i}`}
              x1={innerLeft}
              y1={y}
              x2={right}
              y2={y}
              stroke={drawingColor}
              strokeWidth={1}
              strokeDasharray={i === 0 || i === levels.length - 1 ? undefined : '4 6'}
              opacity={0.75}
            />
          );
        });
      } else if (dr.kind === 'channel') {
        const ch = channelSegments(dr.i1, dr.p1, dr.i2, dr.p2, dr.i3, dr.p3, mode, n, min, max, plotHitBox);
        if (ch) {
          const [xa, ya, xb, yb] = ch.a;
          const [xc, yc, xd, yd] = ch.b;
          els.push(
            <Line key={`${dr.id}-1`} x1={xa} y1={ya} x2={xb} y2={yb} stroke={drawingColor} strokeWidth={1.1} opacity={0.85} />
          );
          els.push(
            <Line key={`${dr.id}-2`} x1={xc} y1={yc} x2={xd} y2={yd} stroke={drawingColor} strokeWidth={1.1} opacity={0.85} />
          );
        }
      }
    }

    if (drawingDragPreview && chartDrawingTool !== 'none') {
      if (chartDrawingTool === 'h' && drawingDraft.length === 0) {
        const y = innerTop + innerH * (1 - (drawingDragPreview.price - min) / span);
        els.push(
          <Line
            key="pv-h"
            x1={innerLeft}
            y1={y}
            x2={right}
            y2={y}
            stroke={drawingColor}
            strokeWidth={1.2}
            strokeDasharray="6 4"
            opacity={0.72}
          />
        );
        const Ph = dataToPixel(drawingDragPreview.idxFrac, drawingDragPreview.price, mode, n, min, max, plotHitBox);
        if (Ph) {
          els.push(<Circle key="pv-hc" cx={Ph.x} cy={Ph.y} r={4} fill={drawingColor} opacity={0.88} />);
        }
      } else if (
        (chartDrawingTool === 'ruler' ||
          chartDrawingTool === 'trend' ||
          chartDrawingTool === 'ray' ||
          chartDrawingTool === 'fibo') &&
        drawingDraft.length === 1
      ) {
        const a = drawingDraft[0]!;
        const A = dataToPixel(a.idxFrac, a.price, mode, n, min, max, plotHitBox);
        const B = dataToPixel(drawingDragPreview.idxFrac, drawingDragPreview.price, mode, n, min, max, plotHitBox);
        if (A && B) {
          if (chartDrawingTool === 'ruler') {
            els.push(
              <Line
                key="pv-r"
                x1={A.x}
                y1={A.y}
                x2={B.x}
                y2={B.y}
                stroke={drawingColor}
                strokeWidth={1.5}
                strokeDasharray="6 4"
                opacity={0.9}
              />
            );
            els.push(<Circle key="pv-ra" cx={A.x} cy={A.y} r={3} fill={drawingColor} />);
            els.push(<Circle key="pv-rb" cx={B.x} cy={B.y} r={3} fill={drawingColor} />);
            pushRulerLabel(A.x, A.y, B.x, B.y, a.price, drawingDragPreview.price);
          } else if (chartDrawingTool === 'trend') {
            const seg = clipInfiniteLineToRect(A.x, A.y, B.x, B.y, innerLeft, innerTop, right, bottom);
            if (seg) {
              const [xa, ya, xb, yb] = seg;
              els.push(
                <Line
                  key="pv-t"
                  x1={xa}
                  y1={ya}
                  x2={xb}
                  y2={yb}
                  stroke={drawingColor}
                  strokeWidth={1.2}
                  strokeDasharray="6 4"
                  opacity={0.78}
                />
              );
            }
          } else if (chartDrawingTool === 'ray') {
            const seg = clipRayToRect(A.x, A.y, B.x, B.y, innerLeft, innerTop, right, bottom);
            if (seg) {
              const [xa, ya, xb, yb] = seg;
              els.push(
                <Line
                  key="pv-y"
                  x1={xa}
                  y1={ya}
                  x2={xb}
                  y2={yb}
                  stroke={drawingColor}
                  strokeWidth={1.2}
                  strokeDasharray="6 4"
                  opacity={0.78}
                />
              );
            }
          } else {
            const hi = Math.max(a.price, drawingDragPreview.price);
            const lo = Math.min(a.price, drawingDragPreview.price);
            const levels = fibPrices(hi, lo);
            levels.forEach((price, i) => {
              const yy = innerTop + innerH * (1 - (price - min) / span);
              els.push(
                <Line
                  key={`pv-f${i}`}
                  x1={innerLeft}
                  y1={yy}
                  x2={right}
                  y2={yy}
                  stroke={drawingColor}
                  strokeWidth={1}
                  strokeDasharray={i === 0 || i === levels.length - 1 ? undefined : '4 6'}
                  opacity={0.55}
                />
              );
            });
          }
        }
      } else if (chartDrawingTool === 'channel' && drawingDraft.length === 2) {
        const a = drawingDraft[0]!;
        const b = drawingDraft[1]!;
        const ch = channelSegments(
          a.idxFrac,
          a.price,
          b.idxFrac,
          b.price,
          drawingDragPreview.idxFrac,
          drawingDragPreview.price,
          mode,
          n,
          min,
          max,
          plotHitBox
        );
        if (ch) {
          const [xa, ya, xb, yb] = ch.a;
          const [xc, yc, xd, yd] = ch.b;
          els.push(
            <Line
              key="pv-c1"
              x1={xa}
              y1={ya}
              x2={xb}
              y2={yb}
              stroke={drawingColor}
              strokeWidth={1.1}
              strokeDasharray="6 4"
              opacity={0.78}
            />
          );
          els.push(
            <Line
              key="pv-c2"
              x1={xc}
              y1={yc}
              x2={xd}
              y2={yd}
              stroke={drawingColor}
              strokeWidth={1.1}
              strokeDasharray="6 4"
              opacity={0.78}
            />
          );
        }
      }
    }

    drawingDraft.forEach((pt, i) => {
      const P = dataToPixel(pt.idxFrac, pt.price, mode, n, min, max, plotHitBox);
      if (P) {
        els.push(<Circle key={`draft-${i}`} cx={P.x} cy={P.y} r={4} fill={drawingColor} opacity={0.65} />);
      }
    });

    return <>{els}</>;
  }, [
    empty,
    tinvestVariant,
    plotHitBox,
    plotSeriesMeta,
    userDrawings,
    drawingDraft,
    drawingDragPreview,
    chartDrawingTool,
    mode,
    drawingColor,
    priceDecimals,
  ]);

  const svgInner = !empty ? (
    <Svg width={chartW} height={H}>
      {Array.from({ length: GRID_DIV + 1 }, (_, i) => (
        <Line
          key={`hgrid-${i}`}
          x1={PAD}
          y1={gridY(i / GRID_DIV)}
          x2={plotRight}
          y2={gridY(i / GRID_DIV)}
          stroke={gridColor}
          strokeWidth={1}
          opacity={0.85}
        />
      ))}

      {mode === 'line' && linePath && tinvestVariant ? (
        <>
          <Defs>
            <LinearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={accent} stopOpacity={0.38} />
              <Stop offset="1" stopColor={accent} stopOpacity={0.04} />
            </LinearGradient>
          </Defs>
          <Polygon points={linePath.areaPolygon} fill={`url(#${areaGradId})`} />
        </>
      ) : null}

      {tinvestVariant && mode === 'line' && linePath ? (
        <Line
          x1={linePath.innerLeft}
          y1={linePath.periodOpenY}
          x2={linePath.innerLeft + linePath.plotW}
          y2={linePath.periodOpenY}
          stroke={mutedColor}
          strokeWidth={1}
          strokeDasharray="6 8"
          opacity={0.55}
        />
      ) : null}

      {tinvestVariant && mode !== 'line' && candleLayout && ohlcData.length >= 2 ? (
        <Line
          x1={candleLayout.innerLeft}
          y1={candleLayout.periodOpenY}
          x2={candleLayout.innerLeft + candleLayout.plotW}
          y2={candleLayout.periodOpenY}
          stroke={mutedColor}
          strokeWidth={1}
          strokeDasharray="6 8"
          opacity={0.55}
        />
      ) : null}

      {tinvestVariant && xTickMeta.map((m, i) => {
        const plotW = linePath?.plotW ?? candleLayout?.plotW ?? plotLayout.plotW;
        const innerLeft = linePath?.innerLeft ?? candleLayout?.innerLeft ?? plotLayout.innerLeft;
        const innerTop = linePath?.innerTop ?? candleLayout?.innerTop ?? plotLayout.innerTop;
        const priceBottom = plotLayout.priceBottom;
        const x = innerLeft + m.x * plotW;
        return (
          <Line
            key={`vgrid-${i}`}
            x1={x}
            y1={innerTop}
            x2={x}
            y2={priceBottom}
            stroke={gridColor}
            strokeWidth={1}
            opacity={0.35}
          />
        );
      })}

      {tinvestVariant && mode === 'line' && linePath ? (
        <Line
          x1={linePath.innerLeft}
          y1={linePath.lastY}
          x2={linePath.innerLeft + linePath.plotW}
          y2={linePath.lastY}
          stroke={mutedColor}
          strokeWidth={1}
          strokeDasharray="4 6"
          opacity={0.9}
        />
      ) : null}

      {maOverlayPoints ? (
        <Polyline
          points={maOverlayPoints}
          fill="none"
          stroke={mutedColor}
          strokeWidth={1.5}
          opacity={0.82}
        />
      ) : null}

      {mode === 'line' && linePath ? (
        <Polyline points={linePath.points} fill="none" stroke={accent} strokeWidth={2} />
      ) : null}

      {mode === 'bars' && candleLayout
        ? candleLayout.items.map((it, i) => {
            const tick = Math.min(5, it.bodyW * 0.45);
            return (
              <React.Fragment key={i}>
                <Line
                  x1={it.xCenter}
                  y1={it.yHigh}
                  x2={it.xCenter}
                  y2={it.yLow}
                  stroke={it.bull ? up : down}
                  strokeWidth={1.2}
                />
                <Line
                  x1={it.xCenter - tick}
                  y1={it.yOpen}
                  x2={it.xCenter}
                  y2={it.yOpen}
                  stroke={it.bull ? up : down}
                  strokeWidth={1.2}
                />
                <Line
                  x1={it.xCenter}
                  y1={it.yClose}
                  x2={it.xCenter + tick}
                  y2={it.yClose}
                  stroke={it.bull ? up : down}
                  strokeWidth={1.2}
                />
              </React.Fragment>
            );
          })
        : null}

      {(mode === 'candle' || mode === 'heikin') && candleLayout
        ? candleLayout.items.map((it, i) => (
            <React.Fragment key={i}>
              <Line
                x1={it.xCenter}
                y1={it.yHigh}
                x2={it.xCenter}
                y2={it.yLow}
                stroke={it.bull ? up : down}
                strokeWidth={1.2}
              />
              <Rect
                x={it.xLeft}
                y={it.top}
                width={it.bodyW}
                height={Math.max(it.bot - it.top, 0.5)}
                fill={it.bull ? up : down}
                opacity={0.95}
              />
            </React.Fragment>
          ))
        : null}

      {volumeStripLayout
        ? volumeStripLayout.items.map((bar, i) => (
            <Rect
              key={`vol-${i}`}
              x={bar.x}
              y={bar.y}
              width={bar.w}
              height={Math.max(bar.h, 0.5)}
              fill={bar.fill}
              opacity={0.85}
            />
          ))
        : null}

      {rsiStripLayout && rsiStripLayout.points.length > 0 ? (
        <>
          <Line
            x1={plotLayout.innerLeft}
            y1={rsiStripLayout.rsiTop + rsiStripLayout.rsiInnerH * 0.3}
            x2={plotLayout.innerLeft + plotLayout.plotW}
            y2={rsiStripLayout.rsiTop + rsiStripLayout.rsiInnerH * 0.3}
            stroke={mutedColor}
            strokeWidth={1}
            strokeDasharray="4 6"
            opacity={0.35}
          />
          <Line
            x1={plotLayout.innerLeft}
            y1={rsiStripLayout.rsiTop + rsiStripLayout.rsiInnerH * 0.7}
            x2={plotLayout.innerLeft + plotLayout.plotW}
            y2={rsiStripLayout.rsiTop + rsiStripLayout.rsiInnerH * 0.7}
            stroke={mutedColor}
            strokeWidth={1}
            strokeDasharray="4 6"
            opacity={0.35}
          />
          <Polyline
            points={rsiStripLayout.points}
            fill="none"
            stroke={accent}
            strokeWidth={1.25}
            opacity={0.92}
          />
        </>
      ) : null}

      {userDrawingOverlay}

      {crosshairSnapshot && tinvestVariant ? (
        <>
          <Line
            x1={crosshairSnapshot.snapX}
            y1={crosshairSnapshot.innerTop}
            x2={crosshairSnapshot.snapX}
            y2={crosshairSnapshot.innerTop + crosshairSnapshot.innerH}
            stroke={crosshairGuideColor}
            strokeWidth={1}
            strokeDasharray="5 5"
            opacity={0.95}
          />
          <Line
            x1={crosshairSnapshot.innerLeft}
            y1={crosshairSnapshot.snapY}
            x2={crosshairSnapshot.innerLeft + crosshairSnapshot.plotW}
            y2={crosshairSnapshot.snapY}
            stroke={crosshairGuideColor}
            strokeWidth={1}
            strokeDasharray="5 5"
            opacity={0.95}
          />
          <Circle
            cx={crosshairSnapshot.snapX}
            cy={crosshairSnapshot.snapY}
            r={4.5}
            fill="#ffffff"
            stroke={crosshairGuideColor}
            strokeWidth={1.5}
          />
          {(() => {
            const priceStr =
              crosshairSnapshot.kind === 'line'
                ? formatAxisPrice(crosshairSnapshot.close, priceDecimals)
                : formatAxisPrice(crosshairSnapshot.c.close, priceDecimals);
            const timeStr =
              crosshairSnapshot.kind === 'line'
                ? formatXAxisLabel(crosshairSnapshot.time)
                : formatXAxisLabel(crosshairSnapshot.c.time);
            const { innerLeft, plotW, innerTop, innerH } = crosshairSnapshot;
            const badgeH = 18;
            const padX = 8;
            const priceW = Math.max(40, priceStr.length * 7 + padX * 2);
            const priceX = chartW - RIGHT_AXIS + 2;
            const priceY = crosshairSnapshot.snapY - badgeH / 2;
            const timeW = Math.max(36, timeStr.length * 6.5 + padX * 2);
            const timeX = Math.min(
              Math.max(crosshairSnapshot.snapX - timeW / 2, innerLeft + 2),
              innerLeft + plotW - timeW - 2
            );
            const timeY = innerTop + innerH + 3;
            return (
              <>
                <Rect x={priceX} y={priceY} width={priceW} height={badgeH} rx={4} fill={crosshairGuideColor} opacity={0.98} />
                <SvgText
                  x={priceX + priceW / 2}
                  y={priceY + 13}
                  fill={crosshairBadgeLabelColor}
                  fontSize={11}
                  fontWeight="700"
                  textAnchor="middle"
                >
                  {priceStr}
                </SvgText>
                <Rect x={timeX} y={timeY} width={timeW} height={badgeH} rx={4} fill={crosshairGuideColor} opacity={0.98} />
                <SvgText
                  x={timeX + timeW / 2}
                  y={timeY + 13}
                  fill={crosshairBadgeLabelColor}
                  fontSize={10}
                  fontWeight="700"
                  textAnchor="middle"
                >
                  {timeStr}
                </SvgText>
              </>
            );
          })()}
        </>
      ) : null}

      {tinvestVariant && !empty ? (
        <>
          {yTickVals.map((yv, i) => {
            const gy = gridY(i / GRID_DIV);
            const dy = i === 0 ? 11 : i === GRID_DIV ? -2 : 4;
            return (
              <SvgText
                key={`y-${i}`}
                x={chartW - 4}
                y={gy + dy}
                fill={mutedColor}
                fontSize={11}
                fontWeight="600"
                textAnchor="end"
              >
                {formatAxisPrice(yv, priceDecimals)}
              </SvgText>
            );
          })}
          {xTickMeta.map((m, i) => {
            const plotW = linePath?.plotW ?? candleLayout?.plotW ?? chartW;
            const innerLeft = linePath?.innerLeft ?? candleLayout?.innerLeft ?? PAD;
            const x = innerLeft + m.x * plotW;
            const y = H - 6;
            const lab = formatXAxisLabel(m.t);
            return (
              <SvgText key={`x-${i}`} x={x} y={y} fill={mutedColor} fontSize={10} fontWeight="600" textAnchor="middle">
                {lab}
              </SvgText>
            );
          })}
        </>
      ) : null}
    </Svg>
  ) : null;

  const showIntervalBadge = Boolean(intervalLabel) && !tinvestVariant;

  const trendBadge =
    intervalTrend === 'up' ? (
      <Text style={[styles.badgeText, { color: up }]}>▲</Text>
    ) : intervalTrend === 'down' ? (
      <Text style={[styles.badgeText, { color: down }]}>▼</Text>
    ) : intervalTrend === 'flat' ? (
      <Text style={[styles.badgeFlat, { color: mutedColor }]}>→</Text>
    ) : (
      <Text style={[styles.badgeDash, { color: mutedColor }]}>—</Text>
    );

  if (empty && loading) {
    return (
      <View style={styles.wrap}>
        <View style={[styles.skeletonWrap, { height: H, width: W, borderColor: gridColor }]}>
          <ActivityIndicator color={accent} />
          <Text style={[styles.skeletonHint, { color: mutedColor }]}>Загрузка графика…</Text>
        </View>
      </View>
    );
  }

  if (empty && !loading) {
    return (
      <View style={styles.emptyWrap}>
        <View style={[styles.empty, { height: H }]}>
          <Text style={[styles.emptyText, { color: mutedColor }]}>Нет данных для графика</Text>
        </View>
      </View>
    );
  }

  const chartViewport = (
    <View style={{ width: chartW, height: H }}>
      {svgInner}
    </View>
  );
  const chartGestured =
    interactive ? (
      <GestureDetector gesture={composedGesture}>{chartViewport}</GestureDetector>
    ) : (
      chartViewport
    );

  const scrollBlock = (
    <View style={[styles.scrollArea, { width: W }]}>
      {!tinvestVariant ? (
        <GHScrollView
          horizontal
          showsHorizontalScrollIndicator
          nestedScrollEnabled
          removeClippedSubviews
          scrollEventThrottle={32}
          scrollEnabled={!hChartScrollLocked}
          style={{ width: W }}
          contentContainerStyle={{ alignItems: 'center' }}
        >
          {chartGestured}
        </GHScrollView>
      ) : tinvestVariant && chartW > W ? (
        <GHScrollView
          horizontal
          showsHorizontalScrollIndicator
          nestedScrollEnabled
          removeClippedSubviews
          scrollEventThrottle={32}
          scrollEnabled={!hChartScrollLocked}
          style={{ width: W }}
          contentContainerStyle={{ alignItems: 'center' }}
        >
          {chartGestured}
        </GHScrollView>
      ) : (
        <View style={{ width: W, alignItems: 'center' }}>{chartGestured}</View>
      )}
      {showIntervalBadge ? (
        <View style={[styles.cornerBadge, { borderColor: gridColor }]}>
          {trendBadge}
          {intervalLabel ? (
            <Text style={[styles.badgeLbl, { color: mutedColor }]} numberOfLines={1}>
              {intervalLabel}
            </Text>
          ) : null}
        </View>
      ) : null}
      {refreshing && tinvestVariant ? (
        <View style={styles.refreshOverlay} pointerEvents="none">
          <ActivityIndicator color={accent} size="small" />
        </View>
      ) : null}
    </View>
  );

  const showZoom = interactive;

  const zoomHintText = onLongPressJournal
    ? 'Щипок — зум · 2× тап — сброс · удержание — в дневник · долгое + движение — линейка'
    : 'Щипок — зум · 2× тап — сброс · долгое + движение — линейка';

  const zoomControlsRow = (
    <View style={styles.zoomRow}>
      <Text style={[styles.zoomHint, { color: mutedColor }]}>Масштаб</Text>
      <Pressable style={[styles.zoomBtn, { borderColor: gridColor }]} onPress={zoomOut}>
        <Text style={[styles.zoomBtnText, { color: mutedColor }]}>−</Text>
      </Pressable>
      <Text style={[styles.zoomVal, { color: mutedColor }]}>{zoom.toFixed(2)}×</Text>
      <Pressable style={[styles.zoomBtn, { borderColor: gridColor }]} onPress={zoomIn}>
        <Text style={[styles.zoomBtnText, { color: mutedColor }]}>+</Text>
      </Pressable>
      {!omitToolbar && tinvestVariant ? (
        <>
          <Pressable
            style={[
              styles.maToggle,
              { borderColor: maEnabled ? accent : gridColor },
              maEnabled && { backgroundColor: `${accent}14` },
            ]}
            onPress={() => {
              setMaEnabled(!maEnabled);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            }}
            accessibilityRole="button"
            accessibilityLabel={`Скользящее среднее ${MA_PERIOD}, ${maEnabled ? 'включено' : 'выключено'}`}
          >
            <Text style={[styles.maToggleText, { color: maEnabled ? accent : mutedColor }]}>
              SMA({MA_PERIOD})
            </Text>
          </Pressable>
          {hasVolumeData ? (
            <Pressable
              style={[
                styles.maToggle,
                { borderColor: volStripEnabled ? accent : gridColor },
                volStripEnabled && { backgroundColor: `${accent}14` },
              ]}
              onPress={() => {
                setVolStripEnabled(!volStripEnabled);
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              }}
              accessibilityRole="button"
              accessibilityLabel={`Объём под графиком, ${volStripEnabled ? 'включено' : 'выключено'}`}
            >
              <Text style={[styles.maToggleText, { color: volStripEnabled ? accent : mutedColor }]}>
                Vol
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            style={[
              styles.maToggle,
              { borderColor: rsiEnabled ? accent : gridColor },
              rsiEnabled && { backgroundColor: `${accent}14` },
            ]}
            onPress={() => {
              setRsiEnabled(!rsiEnabled);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            }}
            accessibilityRole="button"
            accessibilityLabel={`RSI(14), ${rsiEnabled ? 'включено' : 'выключено'}`}
          >
            <Text style={[styles.maToggleText, { color: rsiEnabled ? accent : mutedColor }]}>
              RSI
            </Text>
          </Pressable>
        </>
      ) : null}
      {showZoomGestureHint ? (
        <Text style={[styles.zoomHint, { color: mutedColor, flex: 1 }]} numberOfLines={omitToolbar ? 2 : 3}>
          {zoomHintText}
        </Text>
      ) : (
        <View style={{ flex: 1 }} />
      )}
    </View>
  );

  const chartBlock = showZoom ? (
    <>
      {zoomControlsRow}
      {scrollBlock}
    </>
  ) : (
    scrollBlock
  );

  const chartBlockWrapped =
    effectiveLongPressJournal != null ? <Animated.View style={holdStyle}>{chartBlock}</Animated.View> : chartBlock;

  return (
    <View style={styles.wrap}>
      {chartBlockWrapped}
      <View style={styles.captionRow}>
        <Text style={[styles.caption, { color: mutedColor, flex: 1 }]}>
          {caption ? `${caption} · ` : ''}
          {mode === 'line' && linePath
            ? `${linePath.last.toFixed(priceDecimals)} · диапазон ${linePath.min.toFixed(priceDecimals)}–${linePath.max.toFixed(priceDecimals)}`
            : null}
          {mode !== 'line' && candleLayout
            ? `${mode === 'heikin' ? 'Heikin-Ashi · ' : mode === 'bars' ? 'Бары · ' : mode === 'candle' ? 'Свечи · ' : ''}O H L C · ${candleLayout.lastClose.toFixed(priceDecimals)} · ${candleLayout.min.toFixed(priceDecimals)}–${candleLayout.max.toFixed(priceDecimals)}`
            : null}
        </Text>
        {crosshairIdx != null && tinvestVariant ? (
          <Pressable
            onPress={() => {
              lastCrosshairIdxRef.current = null;
              setCrosshairIdx(null);
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Сбросить подсказку на графике"
          >
            <Text style={[styles.captionReset, { color: accent }]}>Сбросить</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'stretch',
    paddingHorizontal: 4,
  },
  captionReset: { fontSize: 12, fontWeight: '700' },
  scrollArea: { position: 'relative', alignSelf: 'center' },
  cornerBadge: {
    position: 'absolute',
    top: 6,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  badgeText: { fontSize: 16, fontWeight: '900' },
  badgeFlat: { fontSize: 13, fontWeight: '800' },
  badgeDash: { fontSize: 12, fontWeight: '800' },
  badgeLbl: { fontSize: 10, fontWeight: '700', maxWidth: 80 },
  emptyWrap: { alignItems: 'center' },
  skeletonWrap: {
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#30363d33',
  },
  skeletonHint: { marginTop: 10, fontSize: 13, fontWeight: '600' },
  caption: { fontSize: 12, marginTop: 6, flexShrink: 1 },
  empty: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {},
  refreshOverlay: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 12,
    padding: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  zoomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
    flexWrap: 'wrap',
    alignSelf: 'stretch',
  },
  zoomHint: { fontSize: 11, fontWeight: '600' },
  zoomBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomBtnText: { fontSize: 18, fontWeight: '800' },
  zoomVal: { fontSize: 12, fontWeight: '800', minWidth: 44, textAlign: 'center' },
  maToggle: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  maToggleText: { fontSize: 11, fontWeight: '800' },
});
