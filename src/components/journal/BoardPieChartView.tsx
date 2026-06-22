import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Slider from '@react-native-community/slider';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createNativeWrapper } from 'react-native-gesture-handler';
import {
  Dimensions,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Svg, { G, Path, Text as SvgText } from 'react-native-svg';
import { useBoardItemHintsVisible } from '../../context/BoardItemHintsContext';
import { useTheme } from '../../context/ThemeContext';
import { BOARD_XY_DEFAULT_SERIES_COLORS } from '../../journal/boardXYChart';
import { getBoardPieSegments } from '../../journal/boardChart';
import type {
  BoardChartPieSegment,
  BoardEdgeDragOffsetPayload,
  BoardXYChart,
  BoardXYChartSeries,
} from '../../journal/journalTypes';
import { BoardChartShell, type BoardChartShellViewportRef, type BoardChartShellZoomRef } from './BoardChartShell';

/**
 * Обёртка NativeViewGestureHandler: иначе pan зума доски (`BoardZoomableCanvas`) перехватывает
 * горизонтальное движение раньше ползунка. `disallowInterruption` + раннее ACTIVE — касание закрепляется за слайдером.
 */
const BoardPieSlider = createNativeWrapper(Slider, {
  disallowInterruption: true,
  shouldActivateOnStart: true,
});

const HOLD_MOVE_PX = 14;
const MIN_SEG_VALUE = 0.5;

const PIE_MENU_W = 208;
const PIE_MENU_SEGMENT_H = 108;
const PIE_MENU_CENTER_H = 88;

type PiePlotMenuState =
  | { kind: 'segment'; segIdx: number; px: number; py: number }
  | { kind: 'center'; px: number; py: number };

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function donutSlicePath(
  cx: number,
  cy: number,
  rOut: number,
  rIn: number,
  startDeg: number,
  endDeg: number
): string {
  const sweep = endDeg - startDeg;
  const largeArc = sweep > 180 ? 1 : 0;
  const p1 = polar(cx, cy, rOut, startDeg);
  const p2 = polar(cx, cy, rOut, endDeg);
  const p3 = polar(cx, cy, rIn, endDeg);
  const p4 = polar(cx, cy, rIn, startDeg);
  return [
    `M ${p1.x} ${p1.y}`,
    `A ${rOut} ${rOut} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${rIn} ${rIn} 0 ${largeArc} 0 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

/** Та же система углов, что у `donutSlicePath` / `polar`. */
function touchDegFromLocal(lx: number, ly: number, cx: number, cy: number): number {
  return (Math.atan2(ly - cy, lx - cx) * 180) / Math.PI + 90;
}

function angleInSegment(touchDeg: number, startDeg: number, endDeg: number): boolean {
  for (let k = -2; k <= 2; k++) {
    const t = touchDeg + k * 360;
    if (t >= startDeg && t < endDeg) return true;
  }
  return false;
}

type SliceMeta = {
  d: string;
  color: string;
  label: string;
  value: number;
  segIndex: number;
  startDeg: number;
  endDeg: number;
};

type HitResult =
  | { kind: 'center' }
  | { kind: 'outside' }
  | { kind: 'segment'; segIndex: number }
  | { kind: 'ring_empty' };

/** Меняет вес сектора `i`, остальные пересчитываются пропорционально (сумма та же). */
function redistributeSegmentValues(
  list: BoardChartPieSegment[],
  i: number,
  newVal: number
): BoardChartPieSegment[] {
  const n = list.length;
  const total = list.reduce((s, x) => s + Math.max(0, x.value), 0);
  if (n <= 0 || total <= 0) return list;
  const maxForI = total - MIN_SEG_VALUE * (n - 1);
  const vi = Math.max(MIN_SEG_VALUE, Math.min(maxForI, newVal));
  if (n === 1) {
    return [{ ...list[0], value: vi }];
  }
  const delta = vi - list[i].value;
  const sumO = total - list[i].value;
  const out = list.map((s) => ({ ...s, value: Math.max(0, s.value) }));
  out[i].value = vi;
  if (sumO <= 1e-9) {
    const per = (total - vi) / (n - 1);
    for (let j = 0; j < n; j++) {
      if (j !== i) out[j].value = Math.max(MIN_SEG_VALUE, per);
    }
  } else {
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      out[j].value = Math.max(MIN_SEG_VALUE, list[j].value - delta * (list[j].value / sumO));
    }
  }
  return out;
}

function hitDonut(
  lx: number,
  ly: number,
  cx: number,
  cy: number,
  rOut: number,
  rIn: number,
  slices: SliceMeta[],
  total: number
): HitResult {
  const dx = lx - cx;
  const dy = ly - cy;
  const dist = Math.hypot(dx, dy);
  if (dist < rIn) return { kind: 'center' };
  if (dist > rOut) return { kind: 'outside' };
  const td = touchDegFromLocal(lx, ly, cx, cy);
  for (const s of slices) {
    if (angleInSegment(td, s.startDeg, s.endDeg)) return { kind: 'segment', segIndex: s.segIndex };
  }
  if (total <= 0) return { kind: 'ring_empty' };
  return { kind: 'ring_empty' };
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
  onPieSegmentsChange: (id: string, segments: BoardChartPieSegment[]) => void;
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

export function BoardPieChartView({
  chart,
  colors,
  holdTraceColor,
  onMove,
  onDragActive,
  onOpenActions,
  onPieSegmentsChange,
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

  const segmentHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const segmentHoldIdxRef = useRef<number | null>(null);
  const segmentHoldCancelledRef = useRef(false);
  const centerHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const centerHoldCancelledRef = useRef(false);
  const vertexLongPressHandledRef = useRef(false);
  const plotMovedRef = useRef(false);
  const segmentHoldAnchorRef = useRef<{ lx: number; ly: number } | null>(null);
  const centerHoldAnchorRef = useRef<{ lx: number; ly: number } | null>(null);

  const [tapHint, setTapHint] = useState<null | { text: string }>(null);
  const tapClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [plotMenu, setPlotMenu] = useState<null | PiePlotMenuState>(null);
  const [plotMenuScreen, setPlotMenuScreen] = useState<null | { left: number; top: number }>(null);

  const headerBlockH = 44;
  const chartBodyH = Math.max(120, chart.h - headerBlockH);
  const plotH = chartBodyH - 24;

  const cx0 = chart.w / 2;
  const cy0 = plotH / 2;
  const r0 = Math.min(chart.w, plotH) * 0.36;
  const r0in = r0 * 0.55;

  const segments = useMemo(() => getBoardPieSegments(chart), [chart]);

  const pieTotal = useMemo(
    () => segments.reduce((s, x) => s + Math.max(0, x.value), 0),
    [segments]
  );
  const nSeg = segments.length;

  const { total, sliceMetas } = useMemo(() => {
    const sum = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
    if (sum <= 0) {
      return { total: 0, sliceMetas: [] as SliceMeta[] };
    }
    let start = -90;
    const metas: SliceMeta[] = [];
    segments.forEach((seg, segIndex) => {
      const v = Math.max(0, seg.value);
      const sweep = (v / sum) * 360;
      if (sweep <= 0) return;
      const end = start + sweep;
      metas.push({
        d: donutSlicePath(cx0, cy0, r0, r0in, start, end),
        color: seg.color,
        label: seg.label,
        value: seg.value,
        segIndex,
        startDeg: start,
        endDeg: end,
      });
      start = end;
    });
    return { total: sum, sliceMetas: metas };
  }, [chart.w, cx0, cy0, plotH, r0, r0in, segments]);

  const applySegments = useCallback(
    (next: BoardChartPieSegment[]) => {
      onPieSegmentsChange(chartLatestRef.current.id, next);
    },
    [onPieSegmentsChange]
  );

  const handlePlotMenuDeleteSegment = useCallback(() => {
    if (plotMenu?.kind !== 'segment') return;
    const idx = plotMenu.segIdx;
    const cur = [...getBoardPieSegments(chartLatestRef.current)];
    if (cur.length <= 1) return;
    cur.splice(idx, 1);
    applySegments(cur);
    setPlotMenu(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [applySegments, plotMenu]);

  const onSegmentSliderChange = useCallback(
    (segIndex: number, raw: number) => {
      const list = getBoardPieSegments(chartLatestRef.current);
      const next = redistributeSegmentValues(list, segIndex, raw);
      applySegments(next);
    },
    [applySegments]
  );

  const handlePlotMenuAddSegment = useCallback(() => {
    const list = getBoardPieSegments(chartLatestRef.current);
    const sumNow = list.reduce((s, x) => s + Math.max(0, x.value), 0);
    const color = BOARD_XY_DEFAULT_SERIES_COLORS[list.length % BOARD_XY_DEFAULT_SERIES_COLORS.length];
    const next: BoardChartPieSegment = {
      label: `Сектор ${list.length + 1}`,
      value: Math.max(1, sumNow > 0 ? Math.round(sumNow * 0.12) : 10),
      color,
    };
    applySegments([...list, next]);
    setPlotMenu(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [applySegments]);

  useLayoutEffect(() => {
    if (!plotMenu) {
      setPlotMenuScreen(null);
      return;
    }
    const { width: sw, height: sh } = Dimensions.get('window');
    const menuH = plotMenu.kind === 'center' ? PIE_MENU_CENTER_H : PIE_MENU_SEGMENT_H;
    plotRef.current?.measureInWindow((wx, wy) => {
      const ax = wx + plotMenu.px;
      const ay = wy + plotMenu.py;
      let left = ax - PIE_MENU_W / 2;
      let top = ay - menuH - 16;
      if (top < 52) top = ay + 18;
      left = Math.max(10, Math.min(left, sw - PIE_MENU_W - 10));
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
          segmentHoldCancelledRef.current = false;
          centerHoldCancelledRef.current = false;
          if (segmentHoldTimerRef.current) {
            clearTimeout(segmentHoldTimerRef.current);
            segmentHoldTimerRef.current = null;
          }
          if (centerHoldTimerRef.current) {
            clearTimeout(centerHoldTimerRef.current);
            centerHoldTimerRef.current = null;
          }
          segmentHoldIdxRef.current = null;

          const lx = evt.nativeEvent.locationX;
          const ly = evt.nativeEvent.locationY;
          if (lx < 0 || lx > chart.w || ly < 0 || ly > plotH) return;

          onDragActive(true);
          const hit = hitDonut(lx, ly, cx0, cy0, r0, r0in, sliceMetas, total);

          if (hit.kind === 'segment') {
            segmentHoldAnchorRef.current = { lx, ly };
            segmentHoldIdxRef.current = hit.segIndex;
            segmentHoldTimerRef.current = setTimeout(() => {
              segmentHoldTimerRef.current = null;
              if (segmentHoldCancelledRef.current) return;
              const idx = segmentHoldIdxRef.current;
              segmentHoldIdxRef.current = null;
              if (idx == null) return;
              const list = getBoardPieSegments(chartLatestRef.current);
              if (list.length <= 1) {
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                return;
              }
              const a = segmentHoldAnchorRef.current;
              segmentHoldAnchorRef.current = null;
              vertexLongPressHandledRef.current = true;
              onDragActive(false);
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              if (a) setPlotMenu({ kind: 'segment', segIdx: idx, px: a.lx, py: a.ly });
            }, holdDurationMs);
            return;
          }

          if (hit.kind === 'center') {
            centerHoldAnchorRef.current = { lx, ly };
            centerHoldTimerRef.current = setTimeout(() => {
              centerHoldTimerRef.current = null;
              if (centerHoldCancelledRef.current) return;
              const a = centerHoldAnchorRef.current;
              centerHoldAnchorRef.current = null;
              vertexLongPressHandledRef.current = true;
              onDragActive(false);
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              if (a) setPlotMenu({ kind: 'center', px: a.lx, py: a.ly });
            }, holdDurationMs);
          }
        },
        onPanResponderMove: (_evt: GestureResponderEvent, g) => {
          if (segmentHoldTimerRef.current != null && segmentHoldIdxRef.current != null) {
            if (Math.abs(g.dx) > HOLD_MOVE_PX || Math.abs(g.dy) > HOLD_MOVE_PX) {
              clearTimeout(segmentHoldTimerRef.current);
              segmentHoldTimerRef.current = null;
              segmentHoldCancelledRef.current = true;
              segmentHoldIdxRef.current = null;
            }
          }
          if (centerHoldTimerRef.current != null) {
            if (Math.abs(g.dx) > HOLD_MOVE_PX || Math.abs(g.dy) > HOLD_MOVE_PX) {
              clearTimeout(centerHoldTimerRef.current);
              centerHoldTimerRef.current = null;
              centerHoldCancelledRef.current = true;
            }
          }
          if (Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2) plotMovedRef.current = true;
        },
        onPanResponderRelease: (evt: GestureResponderEvent) => {
          if (segmentHoldTimerRef.current) {
            clearTimeout(segmentHoldTimerRef.current);
            segmentHoldTimerRef.current = null;
            segmentHoldIdxRef.current = null;
          }
          if (centerHoldTimerRef.current) {
            clearTimeout(centerHoldTimerRef.current);
            centerHoldTimerRef.current = null;
          }
          const skipTap = vertexLongPressHandledRef.current;
          if (skipTap) vertexLongPressHandledRef.current = false;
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
          if (segmentHoldTimerRef.current) {
            clearTimeout(segmentHoldTimerRef.current);
            segmentHoldTimerRef.current = null;
            segmentHoldIdxRef.current = null;
          }
          if (centerHoldTimerRef.current) {
            clearTimeout(centerHoldTimerRef.current);
            centerHoldTimerRef.current = null;
          }
          vertexLongPressHandledRef.current = false;
          onDragActive(false);
        },
      }),
    [
      chart.w,
      cx0,
      cy0,
      holdDurationMs,
      onDragActive,
      plotH,
      r0,
      r0in,
      sliceMetas,
      total,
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
      if (lx < 0 || lx > chart.w || ly < 0 || ly > plotH) {
        setTapHint(null);
        return;
      }
      const hit = hitDonut(lx, ly, cx0, cy0, r0, r0in, sliceMetas, total);
      if (hit.kind === 'segment') {
        const list = getBoardPieSegments(chartLatestRef.current);
        const s = list[hit.segIndex];
        if (!s) {
          setTapHint(null);
          return;
        }
        const text = `${s.label}: ${s.value}`;
        if (tapClearTimerRef.current) clearTimeout(tapClearTimerRef.current);
        setTapHint({ text });
        tapClearTimerRef.current = setTimeout(() => setTapHint(null), 4500);
        void Haptics.selectionAsync();
        return;
      }
      setTapHint(null);
    });
  };

  const plotMenuSegmentTitle =
    plotMenu?.kind === 'segment'
      ? getBoardPieSegments(chart)[plotMenu.segIdx]?.label?.trim() || `Сектор ${plotMenu.segIdx + 1}`
      : '';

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
          <Svg width={chart.w} height={plotH}>
            {total <= 0 ? (
              <SvgText x={chart.w / 2} y={plotH / 2} fill={colors.muted} fontSize={12} textAnchor="middle">
                Нет данных
              </SvgText>
            ) : (
              <G>
                {sliceMetas.map((p, i) => (
                  <Path
                    key={`p-${i}`}
                    d={p.d}
                    fill={p.color}
                    fillOpacity={0.92}
                    stroke={colors.border}
                    strokeWidth={0.5}
                  />
                ))}
              </G>
            )}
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
                Удержание на секторе или в центре — меню. Доли — ползунки ниже. Касание по кольцу — подсказка.
              </Text>
            </View>
          ) : null}
          <View style={{ paddingHorizontal: 12, paddingTop: 4 }}>
            {total <= 0
              ? null
              : segments.map((s, i) => {
                  const maxForOne =
                    nSeg <= 1
                      ? Math.max(100, s.value, MIN_SEG_VALUE)
                      : pieTotal - MIN_SEG_VALUE * (nSeg - 1);
                  const vmax = Math.max(MIN_SEG_VALUE + 0.01, maxForOne, s.value);
                  return (
                    <View key={`lg-${i}`} style={{ marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: s.color }} />
                        <Text style={{ fontSize: 11, color: colors.text, flex: 1 }} numberOfLines={1}>
                          {s.label}
                        </Text>
                        <Text style={{ fontSize: 11, color: colors.muted }}>
                          {s.value}
                          {pieTotal > 0 ? ` (${Math.round((Math.max(0, s.value) / pieTotal) * 100)}%)` : ''}
                        </Text>
                      </View>
                      <BoardPieSlider
                        style={{ width: '100%', height: 40 }}
                        minimumValue={MIN_SEG_VALUE}
                        maximumValue={vmax}
                        value={Math.max(MIN_SEG_VALUE, s.value)}
                        step={0.5}
                        minimumTrackTintColor={s.color}
                        maximumTrackTintColor={colors.border}
                        thumbTintColor={s.color}
                        onSlidingStart={() => onDragActive(true)}
                        onSlidingComplete={() => onDragActive(false)}
                        onValueChange={(v) => onSegmentSliderChange(i, v)}
                      />
                    </View>
                  );
                })}
          </View>
        </>
      </BoardChartShell>

      <Modal
        visible={plotMenu != null}
        transparent
        animationType="fade"
        onRequestClose={() => setPlotMenu(null)}
        statusBarTranslucent
      >
        <View style={pieMenuStyles.root}>
          <Pressable
            style={[pieMenuStyles.backdrop, { backgroundColor: modalBackdrop }]}
            onPress={() => setPlotMenu(null)}
            accessibilityLabel="Закрыть меню"
          />
          {plotMenu != null && plotMenuScreen ? (
            <View
              style={[pieMenuStyles.bubble, { left: plotMenuScreen.left, top: plotMenuScreen.top, width: PIE_MENU_W }]}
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
                {plotMenu.kind === 'segment' ? (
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
                      Сектор
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.muted, paddingHorizontal: 12, paddingBottom: 8 }} numberOfLines={2}>
                      «{plotMenuSegmentTitle}»
                    </Text>
                    <Pressable
                      onPress={handlePlotMenuDeleteSegment}
                      style={({ pressed }) => [
                        pieMenuStyles.row,
                        { backgroundColor: pressed ? 'rgba(198,40,40,0.1)' : 'transparent' },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Удалить сектор"
                    >
                      <Ionicons name="trash-outline" size={22} color="#c62828" />
                      <Text style={{ fontSize: 15, fontWeight: '700', color: '#c62828', flex: 1 }}>Удалить сектор</Text>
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
                      Центр
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.muted, paddingHorizontal: 12, paddingBottom: 8 }} numberOfLines={2}>
                      Добавить новый сектор в кольцо.
                    </Text>
                    <Pressable
                      onPress={handlePlotMenuAddSegment}
                      style={({ pressed }) => [
                        pieMenuStyles.row,
                        { backgroundColor: pressed ? 'rgba(25,118,210,0.12)' : 'transparent' },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Новый сектор"
                    >
                      <Ionicons name="add-circle-outline" size={22} color="#1976d2" />
                      <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, flex: 1 }}>Новый сектор</Text>
                      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                    </Pressable>
                  </>
                )}
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </>
  );
}

const pieMenuStyles = StyleSheet.create({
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
