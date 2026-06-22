import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Path } from 'react-native-svg';
import type { BoardDrawingStroke } from '../../journal/journalTypes';

/** Сглаженная линия для сохранённых штрихов (квадратичные Безье). */
function smoothPathFromPoints(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0]!;
    const d = 0.75;
    return `M ${p.x - d} ${p.y} L ${p.x + d} ${p.y}`;
  }
  if (points.length === 2) {
    const a = points[0]!;
    const b = points[1]!;
    return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  }
  let d = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const q = points[i + 1]!;
    const mx = (p.x + q.x) / 2;
    const my = (p.y + q.y) / 2;
    d += ` Q ${p.x} ${p.y} ${mx} ${my}`;
  }
  const last = points[points.length - 1]!;
  d += ` L ${last.x} ${last.y}`;
  return d;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

type Props = {
  canvasW: number;
  canvasH: number;
  strokes: BoardDrawingStroke[];
  interactive: boolean;
  tool: 'pen' | 'eraser';
  color: string;
  strokeWidth: number;
  onStrokeEnd: (stroke: BoardDrawingStroke) => void;
  onDraftExtentChange?: (bounds: { maxX: number; maxY: number }) => void;
  transformedBoardRef?: React.RefObject<View | null>;
};

const CommittedDrawingPaths = React.memo(function CommittedDrawingPaths({
  strokes,
}: {
  strokes: BoardDrawingStroke[];
}) {
  const paths = useMemo(() => {
    const out: { key: string; d: string; stroke: string; strokeW: number }[] = [];
    for (const s of strokes) {
      if (s.tool !== 'pen') continue;
      const d = smoothPathFromPoints(s.points);
      if (!d) continue;
      out.push({ key: s.id, d, stroke: s.color, strokeW: s.width });
    }
    return out;
  }, [strokes]);

  return (
    <>
      {paths.map((p) => (
        <Path
          key={p.key}
          d={p.d}
          stroke={p.stroke}
          strokeWidth={p.strokeW}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ))}
    </>
  );
});

/**
 * Черновик: инкрементальная строка `d` + один setNativeProps на кадр (без setState на каждое касание).
 * Сохранённые штрихи — отдельный memo-слой.
 */
export function useBoardDrawingLayer({
  canvasW,
  canvasH,
  strokes,
  interactive,
  tool,
  color,
  strokeWidth,
  onStrokeEnd,
  onDraftExtentChange,
  transformedBoardRef,
}: Props): {
  embedded: React.ReactElement | null;
  viewportTouchOverlay: React.ReactElement | null;
} {
  /** Показать слой черновика (только старт/конец штриха — 2 ререндера на линию). */
  const [draftLayerActive, setDraftLayerActive] = useState(false);

  const draftRef = useRef<{ x: number; y: number }[]>([]);
  /** Наращиваемый path `d` без пересборки всего массива точек в строку на каждый кадр. */
  const draftPathDRef = useRef('');
  const draftPathRef = useRef<Path | null>(null);

  const nativeFlushRafRef = useRef<number | null>(null);

  const extentRafRef = useRef<number | null>(null);
  const extentSkipRef = useRef(0);
  const rectRefreshRef = useRef(0);
  const strokeInProgressRef = useRef(false);
  const boardScreenRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);

  const viewportTouchMode = Boolean(transformedBoardRef && interactive);

  const updateBoardScreenRect = useCallback(() => {
    const node = transformedBoardRef?.current;
    if (!node) return;
    node.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) {
        boardScreenRectRef.current = { x, y, w, h };
      }
    });
  }, [transformedBoardRef]);

  useEffect(() => {
    if (!interactive || !viewportTouchMode) return;
    updateBoardScreenRect();
    const id = setInterval(() => updateBoardScreenRect(), 200);
    return () => clearInterval(id);
  }, [interactive, viewportTouchMode, updateBoardScreenRect]);

  const pageToCanvas = useCallback(
    (pageX: number, pageY: number): { x: number; y: number } | null => {
      const r = boardScreenRectRef.current;
      if (!r || r.w < 1 || r.h < 1) return null;
      const x = ((pageX - r.x) / r.w) * canvasW;
      const y = ((pageY - r.y) / r.h) * canvasH;
      return {
        x: clamp(x, 0, canvasW),
        y: clamp(y, 0, canvasH),
      };
    },
    [canvasW, canvasH]
  );

  /** Чуть плотнее точки = визуально плавнее ломаная; нативный flush не чаще 1×/кадр. */
  const minPointDist = useMemo(
    () => Math.max(0.38, Math.min(1.35, strokeWidth * 0.24)),
    [strokeWidth]
  );

  const flushDraftPathNative = useCallback(() => {
    const d = draftPathDRef.current;
    const node = draftPathRef.current as unknown as { setNativeProps?: (p: { d?: string }) => void } | null;
    node?.setNativeProps?.({ d });
  }, []);

  /** После монтирования Path ref — сразу прокинуть `d`. */
  useLayoutEffect(() => {
    if (!draftLayerActive) return;
    flushDraftPathNative();
  }, [draftLayerActive, flushDraftPathNative]);

  /** Не чаще одного нативного обновления `d` на кадр; все точки за кадр уже в draftPathDRef. */
  const scheduleNativePathFlush = useCallback(() => {
    if (nativeFlushRafRef.current != null) return;
    nativeFlushRafRef.current = requestAnimationFrame(() => {
      nativeFlushRafRef.current = null;
      flushDraftPathNative();
    });
  }, [flushDraftPathNative]);

  const notifyDraftExtent = useCallback(() => {
    if (!onDraftExtentChange) return;
    const pts = draftRef.current;
    if (pts.length === 0) return;
    const pad = Math.max(strokeWidth * 2.2, 14);
    let maxX = 0;
    let maxY = 0;
    for (const p of pts) {
      maxX = Math.max(maxX, p.x + pad);
      maxY = Math.max(maxY, p.y + pad);
    }
    onDraftExtentChange({ maxX, maxY });
  }, [onDraftExtentChange, strokeWidth]);

  const scheduleDraftExtent = useCallback(() => {
    if (!onDraftExtentChange) return;
    extentSkipRef.current += 1;
    if (extentSkipRef.current % 4 !== 0) return;
    if (extentRafRef.current != null) return;
    extentRafRef.current = requestAnimationFrame(() => {
      extentRafRef.current = null;
      notifyDraftExtent();
    });
  }, [onDraftExtentChange, notifyDraftExtent]);

  const appendPointToDraft = useCallback(
    (x: number, y: number) => {
      const prev = draftRef.current[draftRef.current.length - 1];
      if (prev && Math.hypot(x - prev.x, y - prev.y) < minPointDist) {
        return;
      }
      draftRef.current.push({ x, y });

      if (draftRef.current.length === 1) {
        draftPathDRef.current = `M ${x} ${y} L ${x + 0.5} ${y}`;
      } else {
        draftPathDRef.current += ` L ${x} ${y}`;
      }

      rectRefreshRef.current += 1;
      if (viewportTouchMode && rectRefreshRef.current % 12 === 0) {
        updateBoardScreenRect();
      }
      scheduleNativePathFlush();
      scheduleDraftExtent();
    },
    [minPointDist, scheduleNativePathFlush, scheduleDraftExtent, updateBoardScreenRect, viewportTouchMode]
  );

  const commit = useCallback(() => {
    if (nativeFlushRafRef.current != null) {
      cancelAnimationFrame(nativeFlushRafRef.current);
      nativeFlushRafRef.current = null;
    }
    if (extentRafRef.current != null) {
      cancelAnimationFrame(extentRafRef.current);
      extentRafRef.current = null;
    }
    extentSkipRef.current = 0;

    const pts = draftRef.current;
    draftRef.current = [];
    draftPathDRef.current = '';
    setDraftLayerActive(false);

    if (pts.length < 1) return;
    const w = tool === 'eraser' ? Math.max(strokeWidth * 2.8, 10) : strokeWidth;
    const stroke: BoardDrawingStroke = {
      id: `draw-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      tool,
      color: tool === 'eraser' ? 'transparent' : color,
      width: w,
      points: pts,
    };
    onStrokeEnd(stroke);
  }, [tool, color, strokeWidth, onStrokeEnd]);

  const beginStrokeViewport = useCallback(
    (pageX: number, pageY: number) => {
      strokeInProgressRef.current = true;
      const applyFirst = (): boolean => {
        const p = pageToCanvas(pageX, pageY);
        if (!p) return false;
        draftRef.current = [];
        draftPathDRef.current = '';
        appendPointToDraft(p.x, p.y);
        setDraftLayerActive(true);
        scheduleDraftExtent();
        return true;
      };
      if (applyFirst()) return;
      const node = transformedBoardRef?.current;
      if (!node) return;
      node.measureInWindow((x, y, w, h) => {
        if (w < 1 || h < 1) return;
        boardScreenRectRef.current = { x, y, w, h };
        if (draftRef.current.length > 0) return;
        applyFirst();
      });
    },
    [transformedBoardRef, pageToCanvas, appendPointToDraft, scheduleDraftExtent]
  );

  const beginStrokeEmbedded = useCallback(
    (localX: number, localY: number) => {
      strokeInProgressRef.current = true;
      draftRef.current = [];
      draftPathDRef.current = '';
      appendPointToDraft(localX, localY);
      setDraftLayerActive(true);
      scheduleDraftExtent();
    },
    [appendPointToDraft, scheduleDraftExtent]
  );

  const pushPointFromViewport = useCallback(
    (pageX: number, pageY: number) => {
      const p = pageToCanvas(pageX, pageY);
      if (!p) {
        updateBoardScreenRect();
        return;
      }
      appendPointToDraft(p.x, p.y);
    },
    [pageToCanvas, appendPointToDraft, updateBoardScreenRect]
  );

  const pushPointEmbedded = useCallback(
    (x: number, y: number) => {
      appendPointToDraft(x, y);
    },
    [appendPointToDraft]
  );

  const pushPointFromViewportRef = useRef(pushPointFromViewport);
  const pushPointEmbeddedRef = useRef(pushPointEmbedded);
  pushPointFromViewportRef.current = pushPointFromViewport;
  pushPointEmbeddedRef.current = pushPointEmbedded;

  const commitEndGesture = useCallback(() => {
    if (!strokeInProgressRef.current) return;
    strokeInProgressRef.current = false;
    commit();
  }, [commit]);

  const drawPanStable = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .enabled(interactive)
        .minPointers(1)
        .maxPointers(1)
        .shouldCancelWhenOutside(false)
        .onStart((e) => {
          if (viewportTouchMode) {
            beginStrokeViewport(e.absoluteX, e.absoluteY);
          } else {
            beginStrokeEmbedded(e.x, e.y);
          }
        })
        .onUpdate((e) => {
          if (viewportTouchMode) {
            pushPointFromViewportRef.current(e.absoluteX, e.absoluteY);
          } else {
            pushPointEmbeddedRef.current(e.x, e.y);
          }
        })
        .onEnd(() => {
          commitEndGesture();
        })
        .onFinalize(() => {
          commitEndGesture();
        }),
    [interactive, viewportTouchMode, beginStrokeViewport, beginStrokeEmbedded, commitEndGesture]
  );

  const canvasValid =
    Number.isFinite(canvasW) &&
    Number.isFinite(canvasH) &&
    canvasW > 0 &&
    canvasH > 0;

  const draftW = tool === 'eraser' ? Math.max(strokeWidth * 2.8, 10) : strokeWidth;
  const draftStroke = tool === 'eraser' ? 'rgba(100,100,120,0.35)' : color;

  if (!canvasValid) {
    return { embedded: null, viewportTouchOverlay: null };
  }

  const svgCommitted = (
    <Svg width={canvasW} height={canvasH} style={StyleSheet.absoluteFill} pointerEvents="none">
      <CommittedDrawingPaths strokes={strokes} />
    </Svg>
  );

  /** Черновик: d обновляется императивно; начальное d нужно для монтирования ref. */
  const svgDraft =
    interactive && draftLayerActive ? (
      <Svg
        width={canvasW}
        height={canvasH}
        style={[StyleSheet.absoluteFill, { zIndex: 1 }]}
        pointerEvents="none"
      >
        <Path
          ref={draftPathRef}
          d="M0 0"
          stroke={draftStroke}
          strokeWidth={draftW}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Svg>
    ) : null;

  const embeddedLayer = (
    <GestureDetector gesture={drawPanStable}>
      <View
        collapsable={false}
        style={[
          {
            position: 'absolute',
            left: 0,
            top: 0,
            width: canvasW,
            height: canvasH,
            zIndex: interactive ? 300 : 44,
          },
        ]}
        pointerEvents={interactive && !viewportTouchMode ? 'auto' : 'none'}
      >
        {svgCommitted}
        {svgDraft}
      </View>
    </GestureDetector>
  );

  if (!viewportTouchMode) {
    return { embedded: embeddedLayer, viewportTouchOverlay: null };
  }

  return {
    embedded: embeddedLayer,
    viewportTouchOverlay: (
      <GestureDetector gesture={drawPanStable}>
        <View
          collapsable={false}
          style={[StyleSheet.absoluteFillObject, { zIndex: 450 }]}
          pointerEvents={interactive ? 'auto' : 'none'}
        />
      </GestureDetector>
    ),
  };
}

export function BoardDrawingLayer(props: Props) {
  const { embedded, viewportTouchOverlay } = useBoardDrawingLayer(props);
  if (!viewportTouchOverlay) {
    return embedded;
  }
  return (
    <>
      {embedded}
      {viewportTouchOverlay}
    </>
  );
}
