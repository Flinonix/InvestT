import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Dimensions,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import {
  BOARD_XY_DEFAULT_SERIES_COLORS,
  getBoardXYChartSeries,
  snapBoardXYValue,
} from '../../journal/boardXYChart';
import type {
  BoardEdgeDragOffsetPayload,
  BoardXYChart,
  BoardXYChartPoint,
  BoardXYChartSeries,
} from '../../journal/journalTypes';
import { BoardPinAndBellCorner } from './BoardPinAndBellCorner';
import { PinStampAnimation } from './PinStampAnimation';
import { StickyHoldTraceOverlay } from './StickyHoldTraceOverlay';

const HOLD_MOVE_PX = 14;
const CHART_CORNER_RX = 12;
/** Синхронно с JournalScreen BOARD_EDGE_* — автопан у края вьюпорта холста. */
const EDGE = 52;
const STEP = 9;

const VERTEX_HIT_PX = 16;
const SEGMENT_HIT_PX = 14;
const VERTEX_CIRCLE_R = 4.5;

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

type PlotModel = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  innerW: number;
  innerH: number;
  polylines: { id: string; pointsStr: string; color: string }[];
  seriesList: BoardXYChartSeries[];
};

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
  /** Обновление точек серий с холста (живое редактирование). */
  onSeriesChange: (id: string, series: BoardXYChartSeries[]) => void;
  holdDurationMs?: number;
  boardZoomRef?: React.RefObject<BoardZoomBoardRef | null>;
  boardViewportRef?: React.MutableRefObject<BoardViewportRef | null>;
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

const PLOT_PAD = { left: 36, right: 10, top: 10, bottom: 28 };

const nf = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 5 });

function fmtAxis(n: number): string {
  if (!Number.isFinite(n)) return '—';
  return nf.format(n);
}

function yStatsForSeries(s: BoardXYChartSeries): { min: number; max: number; mean: number } {
  const ys = s.points.map((p) => p.y);
  const min = Math.min(...ys);
  const max = Math.max(...ys);
  const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
  return { min, max, mean };
}

function cloneSeries(series: BoardXYChartSeries[]): BoardXYChartSeries[] {
  return series.map((s) => ({
    ...s,
    points: s.points.map((p) => ({ ...p })),
  }));
}

function distToSegmentPx(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { dist: number; t: number; projX: number; projY: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) {
    const d = Math.hypot(px - x1, py - y1);
    return { dist: d, t: 0, projX: x1, projY: y1 };
  }
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return { dist: Math.hypot(px - projX, py - projY), t, projX, projY };
}

type AxisBounds = { minX: number; maxX: number; minY: number; maxY: number };

function computeBoundsFromSeries(seriesList: BoardXYChartSeries[]): AxisBounds {
  const allPts = seriesList.flatMap((s) => s.points);
  const xs = allPts.map((p) => p.x);
  const ys = allPts.map((p) => p.y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

function expandDegenerateBounds(b: AxisBounds): AxisBounds {
  let { minX, maxX, minY, maxY } = b;
  if (minX === maxX) {
    minX -= 1;
    maxX += 1;
  }
  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  }
  return { minX, maxX, minY, maxY };
}

function mapPixelToData(
  lx: number,
  ly: number,
  pm: PlotModel,
  boundsOverride?: AxisBounds | null
): { dataX: number; dataY: number } | null {
  const minX = boundsOverride?.minX ?? pm.minX;
  const maxX = boundsOverride?.maxX ?? pm.maxX;
  const minY = boundsOverride?.minY ?? pm.minY;
  const maxY = boundsOverride?.maxY ?? pm.maxY;
  const { innerW: iw, innerH: ih } = pm;
  if (lx < PLOT_PAD.left || lx > PLOT_PAD.left + iw || ly < PLOT_PAD.top || ly > PLOT_PAD.top + ih) {
    return null;
  }
  const rx = maxX - minX;
  const ry = maxY - minY;
  const dataX = minX + ((lx - PLOT_PAD.left) / iw) * rx;
  const dataY = minY + ((ih - (ly - PLOT_PAD.top)) / ih) * ry;
  return { dataX, dataY };
}

function dataToPixel(p: BoardXYChartPoint, pm: PlotModel, boundsOverride?: AxisBounds | null): { sx: number; sy: number } {
  const minX = boundsOverride?.minX ?? pm.minX;
  const maxX = boundsOverride?.maxX ?? pm.maxX;
  const minY = boundsOverride?.minY ?? pm.minY;
  const maxY = boundsOverride?.maxY ?? pm.maxY;
  const { innerW: iw, innerH: ih } = pm;
  const rx = maxX - minX;
  const ry = maxY - minY;
  const sx = PLOT_PAD.left + ((p.x - minX) / rx) * iw;
  const sy = PLOT_PAD.top + ih - ((p.y - minY) / ry) * ih;
  return { sx, sy };
}

/** Новая линия с пустого места — старт из начала координат (0, 0). */
function newSeriesPointsFromOrigin(): [BoardXYChartPoint, BoardXYChartPoint] {
  return [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ];
}

type LineMenuState =
  | { kind: 'vertex'; seriesIdx: number; pointIdx: number; px: number; py: number }
  | { kind: 'empty'; px: number; py: number };

const LINE_MENU_W = 208;
/** У вершины: заголовок + только «Удалить вершину». */
const LINE_MENU_VERTEX_H = 100;
const LINE_MENU_EMPTY_H = 76;

export function BoardXYChartView({
  chart,
  colors,
  holdTraceColor,
  onMove,
  onDragActive,
  onOpenActions,
  onSeriesChange,
  holdDurationMs = 540,
  boardZoomRef,
  boardViewportRef,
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
  dragOriginX,
  dragOriginY,
}: Props) {
  const { modalBackdrop, modalSurface } = useTheme();
  const posRef = useRef({ x: dragOriginX ?? chart.x, y: dragOriginY ?? chart.y });
  posRef.current = { x: dragOriginX ?? chart.x, y: dragOriginY ?? chart.y };
  const chartLatestRef = useRef(chart);
  chartLatestRef.current = chart;
  const holdSucceededRef = useRef(false);

  const dragTx = useSharedValue(0);
  const dragTy = useSharedValue(0);
  const outerDragStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dragTx.value }, { translateY: dragTy.value }],
  }));

  const holdProgress = useRef(new Animated.Value(0)).current;
  const holdAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const plotRef = useRef<View>(null);
  const plotTapRef = useRef<(pageX: number, pageY: number) => void>(() => {});
  const plotModelRef = useRef<PlotModel | null>(null);
  const [tapHint, setTapHint] = useState<null | { label: string; color: string; x: number; y: number }>(null);
  const tapClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Перетаскивание за иконку */
  const handleDragOrigin = useRef({ x: 0, y: 0 });
  const handlePointerStart = useRef({ x: 0, y: 0 });
  const handleBoardEdgeComp = useRef({ x: 0, y: 0 });
  const handleMoved = useRef(false);
  const lastGesture = useRef({ dx: 0, dy: 0 });

  /** Редактирование графика */
  const plotEditRef = useRef<null | { seriesIdx: number; pointIdx: number }>(null);
  const plotMovedRef = useRef(false);
  const [editHighlight, setEditHighlight] = useState<null | { si: number; pi: number }>(null);
  /** На время перетаскивания вершины — фиксированные min/max, чтобы масштаб не «тянул» остальные точки. */
  const [frozenDragBounds, setFrozenDragBounds] = useState<null | AxisBounds>(null);
  const frozenDragBoundsRef = useRef<null | AxisBounds>(null);
  /** Удержание на вершине → меню линии */
  const vertexHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vertexHoldTargetRef = useRef<null | { si: number; pi: number }>(null);
  const vertexHoldCancelledRef = useRef(false);
  const vertexLongPressHandledRef = useRef(false);
  /** Удержание на пустом месте области графика */
  const emptyHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emptyHoldTargetRef = useRef<null | { lx: number; ly: number }>(null);
  const emptyHoldCancelledRef = useRef(false);
  /** Удержание на сегменте — вставка новой вершины (не при перетаскивании и не при коротком касании). */
  const segmentHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const segmentHoldTargetRef = useRef<null | { si: number; insertAfter: number; dataX: number; dataY: number }>(null);
  const segmentHoldCancelledRef = useRef(false);
  /** После «Новая линия» первое касание по области графика тянет вторую точку (grant не сбрасывает режим). */
  const autoDragSecondPointRef = useRef<null | { seriesIdx: number; pointIdx: number }>(null);

  const [lineMenu, setLineMenu] = useState<null | LineMenuState>(null);
  const [lineMenuScreen, setLineMenuScreen] = useState<null | { left: number; top: number }>(null);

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
      onOpenActions(chartLatestRef.current);
      holdProgress.setValue(0);
    });
  }, [boardSimplified, cancelHoldAnim, holdDurationMs, holdProgress, onOpenActions]);

  useEffect(() => () => cancelHoldAnim(), [cancelHoldAnim]);

  useEffect(
    () => () => {
      if (tapClearTimerRef.current) clearTimeout(tapClearTimerRef.current);
    },
    []
  );

  useEffect(
    () => () => {
      if (vertexHoldTimerRef.current) {
        clearTimeout(vertexHoldTimerRef.current);
        vertexHoldTimerRef.current = null;
      }
      if (emptyHoldTimerRef.current) {
        clearTimeout(emptyHoldTimerRef.current);
        emptyHoldTimerRef.current = null;
      }
      if (segmentHoldTimerRef.current) {
        clearTimeout(segmentHoldTimerRef.current);
        segmentHoldTimerRef.current = null;
      }
    },
    []
  );

  useLayoutEffect(() => {
    if (!lineMenu) {
      setLineMenuScreen(null);
      return;
    }
    const { width: sw, height: sh } = Dimensions.get('window');
    const menuH = lineMenu.kind === 'vertex' ? LINE_MENU_VERTEX_H : LINE_MENU_EMPTY_H;
    plotRef.current?.measureInWindow((wx, wy) => {
      const ax = wx + lineMenu.px;
      const ay = wy + lineMenu.py;
      let left = ax - LINE_MENU_W / 2;
      let top = ay - menuH - 16;
      if (top < 52) {
        top = ay + 18;
      }
      left = Math.max(10, Math.min(left, sw - LINE_MENU_W - 10));
      top = Math.max(48, Math.min(top, sh - menuH - 32));
      setLineMenuScreen({ left, top });
    });
  }, [lineMenu]);

  const headerHoldPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          onBoardDragOffsetChange?.(null);
          if (!chartLatestRef.current.pinned) onDragActive(true);
          startHoldAnim();
        },
        onPanResponderMove: (_evt: GestureResponderEvent, g) => {
          if (Math.abs(g.dx) > HOLD_MOVE_PX || Math.abs(g.dy) > HOLD_MOVE_PX) {
            cancelHoldAnim();
          }
        },
        onPanResponderRelease: () => {
          const opened = holdSucceededRef.current;
          cancelHoldAnim();
          holdSucceededRef.current = false;
          onDragActive(false);
          if (opened) return;
          if (linkActive && onLinkTap) {
            onLinkTap();
            onBoardDragOffsetChange?.(null);
            return;
          }
        },
        onPanResponderTerminate: () => {
          cancelHoldAnim();
          holdSucceededRef.current = false;
          onDragActive(false);
        },
      }),
    [cancelHoldAnim, onDragActive, startHoldAnim, linkActive, onLinkTap, onBoardDragOffsetChange]
  );

  const dragHandlePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !chartLatestRef.current.pinned,
        onMoveShouldSetPanResponder: () => !chartLatestRef.current.pinned,
        onPanResponderGrant: (evt: GestureResponderEvent) => {
          if (chartLatestRef.current.pinned) return;
          onBoardDragOffsetChange?.(null);
          handleMoved.current = false;
          lastGesture.current = { dx: 0, dy: 0 };
          handleBoardEdgeComp.current = { x: 0, y: 0 };
          handlePointerStart.current = { x: evt.nativeEvent.pageX, y: evt.nativeEvent.pageY };
          dragTx.value = 0;
          dragTy.value = 0;
          handleDragOrigin.current = { ...posRef.current };
          onDragActive(true);
        },
        onPanResponderMove: (evt: GestureResponderEvent, g) => {
          if (chartLatestRef.current.pinned) return;
          const rawDx = evt.nativeEvent.pageX - handlePointerStart.current.x;
          const rawDy = evt.nativeEvent.pageY - handlePointerStart.current.y;
          lastGesture.current = { dx: rawDx, dy: rawDy };
          if (Math.abs(rawDx) > HOLD_MOVE_PX || Math.abs(rawDy) > HOLD_MOVE_PX) {
            handleMoved.current = true;
          }
          if (handleMoved.current) {
            const vp = boardViewportRef?.current;
            const zoom = boardZoomRef?.current;
            if (vp && zoom) {
              const nx = evt.nativeEvent.pageX;
              const ny = evt.nativeEvent.pageY;
              const s = Math.max(0.35, zoom.getScale?.() ?? 1);
              if (ny < vp.pageY + EDGE) {
                zoom.nudgePan(0, STEP);
                handleBoardEdgeComp.current.y -= STEP / s;
              } else if (ny > vp.pageY + vp.height - EDGE) {
                zoom.nudgePan(0, -STEP);
                handleBoardEdgeComp.current.y += STEP / s;
              }
              if (nx < vp.pageX + EDGE) {
                zoom.nudgePan(STEP, 0);
                handleBoardEdgeComp.current.x -= STEP / s;
              } else if (nx > vp.pageX + vp.width - EDGE) {
                zoom.nudgePan(-STEP, 0);
                handleBoardEdgeComp.current.x += STEP / s;
              }
            }
            const ec = handleBoardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            const nextDx = rawDx / s + ec.x;
            const nextDy = rawDy / s + ec.y;
            dragTx.value = nextDx;
            dragTy.value = nextDy;
            onBoardDragOffsetChange?.({
              kind: 'xyChart',
              id: chart.id,
              dx: nextDx,
              dy: nextDy,
            });
          }
        },
        onPanResponderRelease: () => {
          if (!chartLatestRef.current.pinned && handleMoved.current) {
            const { dx, dy } = lastGesture.current;
            const ec = handleBoardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            onMove(
              chart.id,
              Math.round(handleDragOrigin.current.x + dx / s + ec.x),
              Math.round(handleDragOrigin.current.y + dy / s + ec.y)
            );
            requestAnimationFrame(() => {
              dragTx.value = 0;
              dragTy.value = 0;
            });
          } else if (!chartLatestRef.current.pinned && !handleMoved.current && linkActive && onLinkTap) {
            onLinkTap();
          } else {
            dragTx.value = 0;
            dragTy.value = 0;
          }
          onBoardDragOffsetChange?.(null);
          onDragActive(false);
        },
        onPanResponderTerminate: () => {
          if (!chartLatestRef.current.pinned && handleMoved.current) {
            const { dx, dy } = lastGesture.current;
            const ec = handleBoardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            onMove(
              chart.id,
              Math.round(handleDragOrigin.current.x + dx / s + ec.x),
              Math.round(handleDragOrigin.current.y + dy / s + ec.y)
            );
            requestAnimationFrame(() => {
              dragTx.value = 0;
              dragTy.value = 0;
            });
          } else {
            dragTx.value = 0;
            dragTy.value = 0;
          }
          onBoardDragOffsetChange?.(null);
          onDragActive(false);
        },
      }),
    [
      boardViewportRef,
      boardZoomRef,
      chart.id,
      chart.pinned,
      onDragActive,
      onMove,
      dragTx,
      dragTy,
      linkActive,
      onLinkTap,
      onBoardDragOffsetChange,
    ]
  );

  const headerBlockH = 44;
  const chartBodyH = Math.max(120, chart.h - headerBlockH);
  const innerW = Math.max(40, chart.w - PLOT_PAD.left - PLOT_PAD.right);
  const innerH = Math.max(40, chartBodyH - PLOT_PAD.top - PLOT_PAD.bottom);

  const [shellPx, setShellPx] = useState({ w: chart.w, h: chart.h });

  useEffect(() => {
    setShellPx((prev) => ({ w: chart.w, h: prev.h }));
  }, [chart.w]);

  const onCardLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setShellPx({ w: width, h: height });
  }, []);

  const seriesList = useMemo(() => getBoardXYChartSeries(chart), [chart]);

  const plotModel = useMemo(() => {
    let minX: number;
    let maxX: number;
    let minY: number;
    let maxY: number;
    const visibleOnly = seriesList.filter((s) => !s.hidden);
    const forBounds = visibleOnly.length > 0 ? visibleOnly : seriesList;
    if (frozenDragBounds) {
      ({ minX, maxX, minY, maxY } = frozenDragBounds);
    } else {
      const allPts = forBounds.flatMap((s) => s.points);
      const xs = allPts.map((p) => p.x);
      const ys = allPts.map((p) => p.y);
      minX = Math.min(...xs);
      maxX = Math.max(...xs);
      minY = Math.min(...ys);
      maxY = Math.max(...ys);
      if (minX === maxX) {
        minX -= 1;
        maxX += 1;
      }
      if (minY === maxY) {
        minY -= 1;
        maxY += 1;
      }
    }
    const rx = maxX - minX;
    const ry = maxY - minY;
    const polylines: { id: string; pointsStr: string; color: string }[] = [];
    for (const s of seriesList) {
      if (s.hidden) continue;
      const parts: string[] = [];
      for (const p of s.points) {
        const px = PLOT_PAD.left + ((p.x - minX) / rx) * innerW;
        const py = PLOT_PAD.top + innerH - ((p.y - minY) / ry) * innerH;
        parts.push(`${px},${py}`);
      }
      polylines.push({ id: s.id, pointsStr: parts.join(' '), color: s.strokeColor });
    }
    return { minX, maxX, minY, maxY, innerW, innerH, polylines, seriesList };
  }, [seriesList, innerW, innerH, frozenDragBounds]);

  plotModelRef.current = plotModel;

  const applySeriesUpdate = useCallback(
    (next: BoardXYChartSeries[]) => {
      onSeriesChange(
        chart.id,
        next.map((s) => ({ ...s, points: s.points.map((p) => ({ ...p })) }))
      );
    },
    [chart.id, onSeriesChange]
  );

  const handleLineMenuAddSeriesFromEmpty = useCallback(() => {
    const cur = cloneSeries(getBoardXYChartSeries(chartLatestRef.current));
    const n = cur.length;
    const id = `s-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const pts = newSeriesPointsFromOrigin();
    const color = BOARD_XY_DEFAULT_SERIES_COLORS[n % BOARD_XY_DEFAULT_SERIES_COLORS.length];
    cur.push({
      id,
      label: `Серия ${n + 1}`,
      strokeColor: color,
      points: [...pts],
    });
    const newIdx = cur.length - 1;
    applySeriesUpdate(cur);
    setLineMenu(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    autoDragSecondPointRef.current = { seriesIdx: newIdx, pointIdx: 1 };
  }, [applySeriesUpdate]);

  const toggleSeriesVisibility = useCallback(
    (seriesIdx: number) => {
      const cur = cloneSeries(getBoardXYChartSeries(chartLatestRef.current));
      const ser = cur[seriesIdx];
      if (!ser) return;
      cur[seriesIdx] = { ...ser, hidden: !ser.hidden };
      applySeriesUpdate(cur);
      void Haptics.selectionAsync();
    },
    [applySeriesUpdate]
  );

  const handleLineMenuDeleteVertex = useCallback(
    (seriesIdx: number, pointIdx: number) => {
      const cur = cloneSeries(getBoardXYChartSeries(chartLatestRef.current));
      const ser = cur[seriesIdx];
      if (!ser || ser.points.length < 2) return;
      if (ser.points.length <= 2) {
        if (cur.length <= 1) {
          Alert.alert('Нельзя удалить', 'На графике должна остаться хотя бы одна линия.');
          return;
        }
        cur.splice(seriesIdx, 1);
      } else {
        ser.points.splice(pointIdx, 1);
      }
      applySeriesUpdate(cur);
      setLineMenu(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [applySeriesUpdate]
  );

  const plotPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt: GestureResponderEvent) => {
          onBoardDragOffsetChange?.(null);
          plotMovedRef.current = false;
          if (segmentHoldTimerRef.current) {
            clearTimeout(segmentHoldTimerRef.current);
            segmentHoldTimerRef.current = null;
          }
          segmentHoldTargetRef.current = null;
          segmentHoldCancelledRef.current = false;
          const pendingAutoDrag = autoDragSecondPointRef.current;
          if (!pendingAutoDrag) {
            plotEditRef.current = null;
            setEditHighlight(null);
          }
          const lx = evt.nativeEvent.locationX;
          const ly = evt.nativeEvent.locationY;
          const pm = plotModelRef.current;
          if (!pm) return;

          const coords = mapPixelToData(lx, ly, pm);
          if (!coords) {
            if (pendingAutoDrag) autoDragSecondPointRef.current = pendingAutoDrag;
            return;
          }

          onDragActive(true);

          if (pendingAutoDrag) {
            const sl = pm.seriesList;
            const { seriesIdx, pointIdx } = pendingAutoDrag;
            if (
              seriesIdx >= 0 &&
              seriesIdx < sl.length &&
              pointIdx >= 0 &&
              pointIdx < sl[seriesIdx].points.length
            ) {
              autoDragSecondPointRef.current = null;
              const vis0 = sl.filter((s) => !s.hidden);
              const fb = expandDegenerateBounds(computeBoundsFromSeries(vis0.length > 0 ? vis0 : sl));
              frozenDragBoundsRef.current = fb;
              setFrozenDragBounds(fb);
              plotEditRef.current = { seriesIdx, pointIdx };
              setEditHighlight({ si: seriesIdx, pi: pointIdx });
              return;
            }
            autoDragSecondPointRef.current = null;
          }

          const { seriesList: sl } = pm;

          let bestVertex: { si: number; pi: number; d2: number } | null = null;
          for (let si = 0; si < sl.length; si++) {
            if (sl[si].hidden) continue;
            const pts = sl[si].points;
            for (let pi = 0; pi < pts.length; pi++) {
              const { sx, sy } = dataToPixel(pts[pi], pm);
              const d2 = (lx - sx) ** 2 + (ly - sy) ** 2;
              if (d2 < VERTEX_HIT_PX * VERTEX_HIT_PX && (!bestVertex || d2 < bestVertex.d2)) {
                bestVertex = { si, pi, d2 };
              }
            }
          }

          if (bestVertex) {
            vertexHoldCancelledRef.current = false;
            vertexHoldTargetRef.current = { si: bestVertex.si, pi: bestVertex.pi };
            if (vertexHoldTimerRef.current) clearTimeout(vertexHoldTimerRef.current);
            vertexHoldTimerRef.current = setTimeout(() => {
              vertexHoldTimerRef.current = null;
              if (vertexHoldCancelledRef.current) return;
              const t = vertexHoldTargetRef.current;
              vertexHoldTargetRef.current = null;
              if (!t) return;
              const pm = plotModelRef.current;
              if (!pm) return;
              const p = pm.seriesList[t.si].points[t.pi];
              const { sx, sy } = dataToPixel(p, pm);
              vertexLongPressHandledRef.current = true;
              onDragActive(false);
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setLineMenu({
                kind: 'vertex',
                seriesIdx: t.si,
                pointIdx: t.pi,
                px: sx,
                py: sy,
              });
            }, holdDurationMs);
            return;
          }

          let bestSeg: { si: number; insertAfter: number; dataX: number; dataY: number; d: number } | null = null;
          for (let si = 0; si < sl.length; si++) {
            if (sl[si].hidden) continue;
            const pts = sl[si].points;
            for (let i = 0; i < pts.length - 1; i++) {
              const a = dataToPixel(pts[i], pm);
              const b = dataToPixel(pts[i + 1], pm);
              const { dist, t } = distToSegmentPx(lx, ly, a.sx, a.sy, b.sx, b.sy);
              if (dist < SEGMENT_HIT_PX && t > 0.02 && t < 0.98) {
                const dataX = pts[i].x + t * (pts[i + 1].x - pts[i].x);
                const dataY = pts[i].y + t * (pts[i + 1].y - pts[i].y);
                if (!bestSeg || dist < bestSeg.d) {
                  bestSeg = { si, insertAfter: i, dataX, dataY, d: dist };
                }
              }
            }
          }

          if (bestSeg) {
            segmentHoldCancelledRef.current = false;
            segmentHoldTargetRef.current = {
              si: bestSeg.si,
              insertAfter: bestSeg.insertAfter,
              dataX: bestSeg.dataX,
              dataY: bestSeg.dataY,
            };
            if (segmentHoldTimerRef.current) clearTimeout(segmentHoldTimerRef.current);
            segmentHoldTimerRef.current = setTimeout(() => {
              segmentHoldTimerRef.current = null;
              if (segmentHoldCancelledRef.current) return;
              const t = segmentHoldTargetRef.current;
              segmentHoldTargetRef.current = null;
              if (!t) return;
              const pm2 = plotModelRef.current;
              if (!pm2) return;
              const next = cloneSeries(pm2.seriesList);
              const ins = t.insertAfter + 1;
              next[t.si].points.splice(ins, 0, {
                x: snapBoardXYValue(t.dataX),
                y: snapBoardXYValue(t.dataY),
              });
              plotEditRef.current = { seriesIdx: t.si, pointIdx: ins };
              setEditHighlight({ si: t.si, pi: ins });
              applySeriesUpdate(next);
              const vis = next.filter((s) => !s.hidden);
              const fb = expandDegenerateBounds(computeBoundsFromSeries(vis.length > 0 ? vis : next));
              frozenDragBoundsRef.current = fb;
              setFrozenDragBounds(fb);
              vertexLongPressHandledRef.current = true;
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            }, holdDurationMs);
            return;
          }

          emptyHoldCancelledRef.current = false;
          emptyHoldTargetRef.current = { lx, ly };
          if (emptyHoldTimerRef.current) clearTimeout(emptyHoldTimerRef.current);
          emptyHoldTimerRef.current = setTimeout(() => {
            emptyHoldTimerRef.current = null;
            if (emptyHoldCancelledRef.current) return;
            const anchor = emptyHoldTargetRef.current;
            emptyHoldTargetRef.current = null;
            if (!anchor) return;
            vertexLongPressHandledRef.current = true;
            onDragActive(false);
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            setLineMenu({ kind: 'empty', px: anchor.lx, py: anchor.ly });
          }, holdDurationMs);
        },
        onPanResponderMove: (evt: GestureResponderEvent, g) => {
          if (segmentHoldTimerRef.current != null && segmentHoldTargetRef.current) {
            if (Math.abs(g.dx) > HOLD_MOVE_PX || Math.abs(g.dy) > HOLD_MOVE_PX) {
              if (segmentHoldTimerRef.current) {
                clearTimeout(segmentHoldTimerRef.current);
                segmentHoldTimerRef.current = null;
              }
              segmentHoldCancelledRef.current = true;
              segmentHoldTargetRef.current = null;
            }
          }
          if (emptyHoldTimerRef.current != null && emptyHoldTargetRef.current) {
            if (Math.abs(g.dx) > HOLD_MOVE_PX || Math.abs(g.dy) > HOLD_MOVE_PX) {
              if (emptyHoldTimerRef.current) {
                clearTimeout(emptyHoldTimerRef.current);
                emptyHoldTimerRef.current = null;
              }
              emptyHoldTargetRef.current = null;
              emptyHoldCancelledRef.current = true;
            }
          }
          if (vertexHoldTimerRef.current != null && vertexHoldTargetRef.current) {
            if (Math.abs(g.dx) > HOLD_MOVE_PX || Math.abs(g.dy) > HOLD_MOVE_PX) {
              if (vertexHoldTimerRef.current) {
                clearTimeout(vertexHoldTimerRef.current);
                vertexHoldTimerRef.current = null;
              }
              vertexHoldCancelledRef.current = true;
              const t = vertexHoldTargetRef.current;
              vertexHoldTargetRef.current = null;
              if (t) {
                plotEditRef.current = { seriesIdx: t.si, pointIdx: t.pi };
                setEditHighlight({ si: t.si, pi: t.pi });
                plotMovedRef.current = true;
                void Haptics.selectionAsync();
              }
            }
          }
          if (Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2) plotMovedRef.current = true;
          const edit = plotEditRef.current;
          if (!edit) return;
          const lx = evt.nativeEvent.locationX;
          const ly = evt.nativeEvent.locationY;
          const pm = plotModelRef.current;
          if (!pm) return;
          if (frozenDragBoundsRef.current == null) {
            const b: AxisBounds = { minX: pm.minX, maxX: pm.maxX, minY: pm.minY, maxY: pm.maxY };
            frozenDragBoundsRef.current = b;
            setFrozenDragBounds(b);
          }
          const mapped = mapPixelToData(lx, ly, pm, frozenDragBoundsRef.current);
          if (!mapped) return;
          const next = cloneSeries(pm.seriesList);
          next[edit.seriesIdx].points[edit.pointIdx] = {
            x: snapBoardXYValue(mapped.dataX),
            y: snapBoardXYValue(mapped.dataY),
          };
          applySeriesUpdate(next);
        },
        onPanResponderRelease: (evt: GestureResponderEvent) => {
          if (vertexHoldTimerRef.current) {
            clearTimeout(vertexHoldTimerRef.current);
            vertexHoldTimerRef.current = null;
            vertexHoldTargetRef.current = null;
          }
          if (emptyHoldTimerRef.current) {
            clearTimeout(emptyHoldTimerRef.current);
            emptyHoldTimerRef.current = null;
            emptyHoldTargetRef.current = null;
          }
          if (segmentHoldTimerRef.current) {
            clearTimeout(segmentHoldTimerRef.current);
            segmentHoldTimerRef.current = null;
            segmentHoldTargetRef.current = null;
          }
          const skipTap = vertexLongPressHandledRef.current;
          if (skipTap) {
            vertexLongPressHandledRef.current = false;
          }
          vertexHoldCancelledRef.current = false;
          emptyHoldCancelledRef.current = false;
          segmentHoldCancelledRef.current = false;

          const hadEdit = plotEditRef.current != null;
          plotEditRef.current = null;
          setEditHighlight(null);
          frozenDragBoundsRef.current = null;
          setFrozenDragBounds(null);
          onDragActive(false);
          if (skipTap) return;
          if (hadEdit) {
            void Haptics.selectionAsync();
          } else if (linkActive && onLinkTap && !plotMovedRef.current) {
            onLinkTap();
            onBoardDragOffsetChange?.(null);
          } else if (!plotMovedRef.current) {
            const { pageX, pageY } = evt.nativeEvent;
            plotTapRef.current(pageX, pageY);
          }
        },
        onPanResponderTerminate: () => {
          if (vertexHoldTimerRef.current) {
            clearTimeout(vertexHoldTimerRef.current);
            vertexHoldTimerRef.current = null;
            vertexHoldTargetRef.current = null;
          }
          if (emptyHoldTimerRef.current) {
            clearTimeout(emptyHoldTimerRef.current);
            emptyHoldTimerRef.current = null;
            emptyHoldTargetRef.current = null;
          }
          if (segmentHoldTimerRef.current) {
            clearTimeout(segmentHoldTimerRef.current);
            segmentHoldTimerRef.current = null;
            segmentHoldTargetRef.current = null;
          }
          vertexLongPressHandledRef.current = false;
          vertexHoldCancelledRef.current = false;
          emptyHoldCancelledRef.current = false;
          segmentHoldCancelledRef.current = false;
          plotEditRef.current = null;
          setEditHighlight(null);
          frozenDragBoundsRef.current = null;
          setFrozenDragBounds(null);
          onDragActive(false);
        },
      }),
    [
      applySeriesUpdate,
      holdDurationMs,
      onDragActive,
      setEditHighlight,
      setLineMenu,
      linkActive,
      onLinkTap,
      onBoardDragOffsetChange,
    ]
  );

  plotTapRef.current = (pageX, pageY) => {
    const { minX, maxX, minY, maxY, innerW: iw, innerH: ih, seriesList: sl } = plotModel;
    plotRef.current?.measureInWindow((winX, winY) => {
      const lx = pageX - winX;
      const ly = pageY - winY;
      if (lx < PLOT_PAD.left || lx > PLOT_PAD.left + iw || ly < PLOT_PAD.top || ly > PLOT_PAD.top + ih) {
        setTapHint(null);
        return;
      }
      const rx = maxX - minX;
      const ry = maxY - minY;
      let bestD2 = Infinity;
      let best: { label: string; color: string; x: number; y: number } | null = null;
      for (const s of sl) {
        if (s.hidden) continue;
        for (const p of s.points) {
          const sx = PLOT_PAD.left + ((p.x - minX) / rx) * iw;
          const sy = PLOT_PAD.top + ih - ((p.y - minY) / ry) * ih;
          const dx = lx - sx;
          const dy = ly - sy;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = { label: s.label, color: s.strokeColor, x: p.x, y: p.y };
          }
        }
      }
      if (best && bestD2 < 28 * 28) {
        if (tapClearTimerRef.current) clearTimeout(tapClearTimerRef.current);
        setTapHint(best);
        tapClearTimerRef.current = setTimeout(() => setTapHint(null), 4500);
        void Haptics.selectionAsync();
      } else {
        setTapHint(null);
      }
    });
  };

  const yAxisX = PLOT_PAD.left;
  const y0 = PLOT_PAD.top + innerH;
  const yTop = PLOT_PAD.top;
  const gridYs = [0.25, 0.5, 0.75].map((t) => y0 - t * innerH);

  const holdScale = holdProgress.interpolate({
    inputRange: [0, 0.48, 1],
    outputRange: [1, 1.065, 1],
  });

  const mergeTargetScale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (boardSimplified) {
      mergeTargetScale.setValue(isMergeHoverTarget ? 1.03 : 1);
      return;
    }
    Animated.spring(mergeTargetScale, {
      toValue: isMergeHoverTarget ? 1.045 : 1,
      friction: 7,
      tension: 180,
      useNativeDriver: false,
    }).start();
  }, [boardSimplified, isMergeHoverTarget, mergeTargetScale]);

  const lineMenuVertexSeriesLabel =
    lineMenu?.kind === 'vertex'
      ? getBoardXYChartSeries(chart)[lineMenu.seriesIdx]?.label?.trim() || `Серия ${lineMenu.seriesIdx + 1}`
      : '';

  const pinned = chart.pinned === true;
  const showPinBadge = pinned && pinAnimation == null;
  const headerTopPad = pinned || hasEventReminder ? 18 : 8;

  return (
    <>
    <Reanimated.View
      style={[
        {
          position: 'absolute',
          left: chart.x,
          top: chart.y,
          width: chart.w,
          alignSelf: 'flex-start',
          zIndex: isDragHighlighted ? 20 : isMergeHoverTarget ? 8 : 4,
          elevation: boardSimplified
            ? isDragHighlighted
              ? 10
              : isMergeHoverTarget
                ? 8
                : 2
            : isDragHighlighted
              ? 16
              : isMergeHoverTarget
                ? 12
                : 3,
        },
        outerDragStyle,
      ]}
    >
      {pinAnimation && onPinAnimationFinished ? (
        <PinStampAnimation dir={pinAnimation} onFinished={onPinAnimationFinished} />
      ) : null}
      <BoardPinAndBellCorner showPin={showPinBadge} showBell={hasEventReminder} />
      <Animated.View
        onLayout={onCardLayout}
        style={{
          position: 'relative',
          borderRadius: CHART_CORNER_RX,
          borderWidth: isMergeHoverTarget
            ? 3
            : isMergeDragSource
              ? 3
              : boardSimplified && isDragHighlighted
                ? 1
                : isDragHighlighted
                  ? 3
                  : isLinkSource
                    ? 3
                    : pinned
                      ? 2
                      : 1,
          borderColor: isMergeHoverTarget
            ? 'rgba(33,150,243,0.95)'
            : isMergeDragSource
              ? 'rgba(33,150,243,0.9)'
              : isLinkSource
                ? holdTraceColor
                : boardSimplified && isDragHighlighted
                  ? colors.border
                  : isDragHighlighted
                    ? holdTraceColor
                    : pinned
                      ? 'rgba(93,64,55,0.35)'
                      : colors.border,
          backgroundColor: colors.card,
          overflow: 'hidden',
          transform: [{ scale: Animated.multiply(holdScale, mergeTargetScale) }],
          shadowColor: isMergeHoverTarget ? holdTraceColor : '#000',
          shadowOffset: { width: 0, height: pinned ? 3 : 2 },
          shadowOpacity: boardSimplified
            ? isMergeHoverTarget
              ? 0.18
              : isDragHighlighted
                ? 0.08
                : pinned
                  ? 0.08
                  : 0.05
            : isMergeHoverTarget
              ? 0.22
              : isDragHighlighted
                ? 0.2
                : pinned
                  ? 0.14
                  : 0.08,
          shadowRadius: boardSimplified
            ? isMergeHoverTarget
              ? 10
              : isDragHighlighted
                ? 4
                : 2
            : isMergeHoverTarget
              ? 12
              : isDragHighlighted
                ? 14
                : pinned
                  ? 4
                  : 2,
          elevation: boardSimplified
            ? isMergeHoverTarget
              ? 8
              : isDragHighlighted
                ? 6
                : pinned
                  ? 4
                  : 2
            : isMergeHoverTarget
              ? 12
              : isDragHighlighted
                ? 14
                : pinned
                  ? 6
                  : 3,
        }}
      >
        {isMergeDragSource ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 8,
              left: 0,
              right: 0,
              zIndex: 40,
              alignItems: 'center',
            }}
          >
            <View
              style={{
                backgroundColor: 'rgba(33,150,243,0.95)',
                paddingHorizontal: 12,
                paddingVertical: 5,
                borderRadius: 999,
                shadowColor: '#000',
                shadowOpacity: 0.2,
                shadowRadius: 6,
                elevation: 8,
              }}
            >
              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>Отпустите — в папку</Text>
            </View>
          </View>
        ) : null}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            paddingHorizontal: 10,
            paddingTop: headerTopPad,
            paddingBottom: 6,
          }}
        >
          <View style={{ flex: 1, paddingRight: 8 }} {...headerHoldPan.panHandlers}>
            <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }} numberOfLines={1}>
              {chart.title || 'График'}
            </Text>
            {chart.description.trim() ? (
              <Text style={{ fontSize: 11, color: colors.muted, marginTop: 4 }} numberOfLines={3}>
                {chart.description.trim()}
              </Text>
            ) : null}
          </View>
          <View
            {...dragHandlePan.panHandlers}
            style={{ padding: 6, marginTop: -4, marginRight: -4, opacity: pinned ? 0.45 : 1 }}
            accessibilityRole="button"
            accessibilityLabel={pinned ? 'График закреплён' : 'Переместить график'}
          >
            <Ionicons name={pinned ? 'pin' : 'reorder-three'} size={26} color={colors.muted} />
          </View>
        </View>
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
            <Line x1={yAxisX} y1={y0} x2={yAxisX} y2={yTop} stroke={colors.muted} strokeWidth={1} />
            <Line x1={yAxisX} y1={y0} x2={yAxisX + innerW} y2={y0} stroke={colors.muted} strokeWidth={1} />
            {plotModel.polylines.map((pl) =>
              pl.pointsStr ? (
                <Polyline
                  key={pl.id}
                  points={pl.pointsStr}
                  fill="none"
                  stroke={pl.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null
            )}
            {seriesList.map((s, si) =>
              s.hidden
                ? null
                : s.points.map((p, pi) => {
                    const { sx, sy } = dataToPixel(p, plotModel);
                    const active = editHighlight?.si === si && editHighlight?.pi === pi;
                    return (
                      <Circle
                        key={`${s.id}-${pi}`}
                        cx={sx}
                        cy={sy}
                        r={active ? 7 : VERTEX_CIRCLE_R}
                        fill={s.strokeColor}
                        fillOpacity={0.92}
                        stroke={colors.card}
                        strokeWidth={1}
                      />
                    );
                  })
            )}
          </Svg>
        </View>
        {seriesList.length >= 1 ? (
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 8,
              paddingHorizontal: 10,
              paddingBottom: 4,
              rowGap: 6,
            }}
          >
            {seriesList.map((s, si) => (
              <Pressable
                key={s.id}
                onPress={() => toggleSeriesVisibility(si)}
                accessibilityRole="button"
                accessibilityLabel={s.hidden ? `Показать ${s.label}` : `Скрыть ${s.label}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: chart.w - 20 }}
              >
                <Ionicons name={s.hidden ? 'eye-off-outline' : 'eye-outline'} size={16} color={colors.muted} />
                <View
                  style={{
                    width: 14,
                    height: 3,
                    borderRadius: 1,
                    backgroundColor: s.strokeColor,
                    opacity: s.hidden ? 0.35 : 1,
                  }}
                />
                <Text
                  style={{ fontSize: 10, color: s.hidden ? colors.muted : colors.text, flexShrink: 1 }}
                  numberOfLines={1}
                >
                  {s.label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={{ paddingHorizontal: 10, paddingBottom: 4 }}>
          {seriesList.map((s) => {
            const st = yStatsForSeries(s);
            return (
              <Text key={`st-${s.id}`} style={{ fontSize: 9, color: colors.muted }} numberOfLines={2}>
                {s.label}: y мин. {fmtAxis(st.min)}, макс. {fmtAxis(st.max)}, средн. {fmtAxis(st.mean)}
              </Text>
            );
          })}
        </View>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: PLOT_PAD.left,
            paddingBottom: 6,
          }}
        >
          <Text style={{ fontSize: 10, color: colors.muted }} numberOfLines={1}>
            {chart.xAxisLabel}
          </Text>
          <Text style={{ fontSize: 10, color: colors.muted }} numberOfLines={1}>
            {chart.yAxisLabel}
          </Text>
        </View>
        {tapHint ? (
          <View style={{ paddingHorizontal: 10, paddingBottom: 8 }}>
            <Text style={{ fontSize: 11, color: tapHint.color, fontWeight: '700' }} numberOfLines={2}>
              {tapHint.label}: x = {fmtAxis(tapHint.x)}, y = {fmtAxis(tapHint.y)}
            </Text>
          </View>
        ) : null}
        <StickyHoldTraceOverlay
          w={shellPx.w}
          h={shellPx.h}
          rx={CHART_CORNER_RX}
          strokeColor={holdTraceColor}
          progress={holdProgress}
        />
      </Animated.View>
    </Reanimated.View>

    <Modal
      visible={lineMenu != null}
      transparent
      animationType="fade"
      onRequestClose={() => setLineMenu(null)}
      statusBarTranslucent
    >
           <View style={styles.lineMenuModalRoot}>
        <Pressable
          style={[styles.lineMenuBackdrop, { backgroundColor: modalBackdrop }]}
          onPress={() => setLineMenu(null)}
          accessibilityLabel="Закрыть меню"
        />
        {lineMenu != null && lineMenuScreen ? (
          <View
            style={[styles.lineMenuBubble, { left: lineMenuScreen.left, top: lineMenuScreen.top, width: LINE_MENU_W }]}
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
              {lineMenu.kind === 'vertex' ? (
                <>
                  <Text
                    style={{ fontSize: 12, fontWeight: '800', color: colors.text, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 2 }}
                    numberOfLines={1}
                  >
                    Вершина
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.muted, paddingHorizontal: 12, paddingBottom: 8 }} numberOfLines={2}>
                    «{lineMenuVertexSeriesLabel}»
                  </Text>
                </>
              ) : (
                <>
                  <Text
                    style={{ fontSize: 12, fontWeight: '800', color: colors.text, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 2 }}
                    numberOfLines={1}
                  >
                    Пустое место
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.muted, paddingHorizontal: 12, paddingBottom: 8 }} numberOfLines={3}>
                    Новая линия выходит из начала координат (0, 0).
                  </Text>
                </>
              )}
              {lineMenu.kind === 'empty' && (
                <Pressable
                  onPress={handleLineMenuAddSeriesFromEmpty}
                  style={({ pressed }) => [
                    styles.lineMenuRow,
                    { backgroundColor: pressed ? 'rgba(25,118,210,0.12)' : 'transparent' },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Новая линия"
                >
                  <Ionicons name="git-branch-outline" size={22} color="#1976d2" />
                  <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, flex: 1 }}>Новая линия</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
              )}
              {lineMenu.kind === 'vertex' ? (
                <Pressable
                  onPress={() => handleLineMenuDeleteVertex(lineMenu.seriesIdx, lineMenu.pointIdx)}
                  style={({ pressed }) => [
                    styles.lineMenuRow,
                    { backgroundColor: pressed ? 'rgba(198,40,40,0.1)' : 'transparent' },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Удалить вершину"
                >
                  <Ionicons name="trash-outline" size={22} color="#c62828" />
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#c62828', flex: 1 }}>Удалить вершину</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  lineMenuModalRoot: {
    flex: 1,
  },
  lineMenuBackdrop: {
    flex: 1,
  },
  lineMenuBubble: {
    position: 'absolute',
    zIndex: 100,
  },
  lineMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
});
