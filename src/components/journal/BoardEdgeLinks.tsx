import React, { useEffect, useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { defaultEdgeKind } from '../../journal/journalBoardEdge';
import type {
  BoardCard,
  BoardEdge,
  BoardEdgeDragOffsetPayload,
  BoardEdgeEndpointKind,
  BoardMathBlock,
  BoardTableBlock,
  BoardXYChart,
} from '../../journal/journalTypes';
import { usePrefs } from '../../context/PrefsContext';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Длина одного цикла пунктира «9 9» для анимации offset. */
const DASH_CYCLE_PX = 18;

/** sagScale меньше — кривая ниже и реже заезжает на стикеры. */
export function boardEdgeCurveControl(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  sagScale = 1
): { cx: number; cy: number } {
  const midX = (ax + bx) / 2;
  const midY = (ay + by) / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const sag = Math.min(56 * sagScale, Math.max(14 * sagScale, len * 0.2 * sagScale));
  return { cx: midX + nx * sag, cy: midY + ny * sag };
}

export function boardEdgeCurvePath(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  sagScale = 1
): string {
  const { cx, cy } = boardEdgeCurveControl(ax, ay, bx, by, sagScale);
  return `M ${ax} ${ay} Q ${cx} ${cy} ${bx} ${by}`;
}

function quadBezierBounds(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  pad: number
): { left: number; top: number; w: number; h: number } {
  let minX = Math.min(x0, cx, x1);
  let maxX = Math.max(x0, cx, x1);
  let minY = Math.min(y0, cy, y1);
  let maxY = Math.max(y0, cy, y1);
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    const o = 1 - u;
    const x = o * o * x0 + 2 * o * u * cx + u * u * x1;
    const y = o * o * y0 + 2 * o * u * cy + u * u * y1;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return {
    left: minX - pad,
    top: minY - pad,
    w: maxX - minX + 2 * pad,
    h: maxY - minY + 2 * pad,
  };
}

function offsetForDrag(
  sticky: BoardEdgeDragOffsetPayload,
  kind: BoardEdgeEndpointKind,
  id: string
): { dx: number; dy: number } {
  if (!sticky || sticky.kind !== kind || sticky.id !== id) return { dx: 0, dy: 0 };
  return { dx: sticky.dx, dy: sticky.dy };
}

type Rect = { x: number; y: number; w: number; h: number };

function boundsForEndpoint(
  kind: BoardEdgeEndpointKind,
  id: string,
  cardById: Map<string, BoardCard>,
  xyChartById: Map<string, BoardXYChart>,
  mathBlockById: Map<string, BoardMathBlock>,
  boardTableById: Map<string, BoardTableBlock>
): Rect | null {
  switch (kind) {
    case 'card': {
      const c = cardById.get(id);
      if (!c) return null;
      return { x: c.x, y: c.y, w: c.w, h: c.h };
    }
    case 'xyChart': {
      const ch = xyChartById.get(id);
      if (!ch) return null;
      return { x: ch.x, y: ch.y, w: ch.w, h: ch.h };
    }
    case 'mathBlock': {
      const m = mathBlockById.get(id);
      if (!m) return null;
      return { x: m.x, y: m.y, w: m.w, h: m.h };
    }
    case 'boardTable': {
      const t = boardTableById.get(id);
      if (!t) return null;
      return { x: t.x, y: t.y, w: t.w, h: t.h };
    }
    default:
      return null;
  }
}

/** Точка на границе прямоугольника по направлению к цели (из центра прямоугольника). */
function rectBoundaryPointToward(rect: Rect, targetX: number, targetY: number): { x: number; y: number } {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const rdx = targetX - cx;
  const rdy = targetY - cy;
  const rlen = Math.hypot(rdx, rdy);
  if (rlen < 1e-9) return { x: cx, y: cy };
  const vx = rdx / rlen;
  const vy = rdy / rlen;
  const left = rect.x;
  const right = rect.x + rect.w;
  const top = rect.y;
  const bottom = rect.y + rect.h;
  const candidates: { t: number; x: number; y: number }[] = [];
  const add = (t: number, x: number, y: number) => {
    if (t > 1e-6) candidates.push({ t, x, y });
  };
  if (Math.abs(vx) > 1e-9) {
    for (const xe of [left, right]) {
      const t = (xe - cx) / vx;
      const yy = cy + t * vy;
      if (t > 1e-6 && yy >= top - 1e-6 && yy <= bottom + 1e-6) {
        add(t, xe, Math.min(bottom, Math.max(top, yy)));
      }
    }
  }
  if (Math.abs(vy) > 1e-9) {
    for (const ye of [top, bottom]) {
      const t = (ye - cy) / vy;
      const xx = cx + t * vx;
      if (t > 1e-6 && xx >= left - 1e-9 && xx <= right + 1e-9) {
        add(t, Math.min(right, Math.max(left, xx)), ye);
      }
    }
  }
  if (candidates.length === 0) return { x: cx, y: cy };
  return candidates.reduce((a, b) => (a.t < b.t ? a : b));
}

function applyDragToRect(rect: Rect, sticky: BoardEdgeDragOffsetPayload, kind: BoardEdgeEndpointKind, id: string): Rect {
  const o = offsetForDrag(sticky, kind, id);
  return { ...rect, x: rect.x + o.dx, y: rect.y + o.dy };
}

const KIND_FALLBACK_ORDER: BoardEdgeEndpointKind[] = ['card', 'xyChart', 'mathBlock', 'boardTable'];

function resolveEndpointRect(
  storedKind: BoardEdgeEndpointKind,
  id: string,
  cardById: Map<string, BoardCard>,
  xyChartById: Map<string, BoardXYChart>,
  mathBlockById: Map<string, BoardMathBlock>,
  boardTableById: Map<string, BoardTableBlock>
): { rect: Rect; kind: BoardEdgeEndpointKind } | null {
  const primary = boundsForEndpoint(storedKind, id, cardById, xyChartById, mathBlockById, boardTableById);
  if (primary) return { rect: primary, kind: storedKind };
  for (const k of KIND_FALLBACK_ORDER) {
    if (k === storedKind) continue;
    const r = boundsForEndpoint(k, id, cardById, xyChartById, mathBlockById, boardTableById);
    if (r) return { rect: r, kind: k };
  }
  return null;
}

type Props = {
  edges: BoardEdge[];
  cardById: Map<string, BoardCard>;
  xyChartById: Map<string, BoardXYChart>;
  mathBlockById: Map<string, BoardMathBlock>;
  boardTableById: Map<string, BoardTableBlock>;
  canvasW: number;
  canvasH: number;
  strokeColor: string;
  strokeWidth?: number;
  stickyEdgeDragOffset: BoardEdgeDragOffsetPayload;
};

/**
 * Связи: концы на **ребре** объектов, линии **под** стикерами (z-index ниже карточек).
 * Анимация пунктира — при включённом режиме; при перетаскивании объекта — пауза.
 */
export function BoardEdgeLinks({
  edges,
  cardById,
  xyChartById,
  mathBlockById,
  boardTableById,
  canvasW,
  canvasH,
  strokeColor,
  strokeWidth = 2,
  stickyEdgeDragOffset,
}: Props) {
  const { boardLinkAnimationsEnabled, reduceMotion, boardSimplifiedMode } = usePrefs();
  const dragActive = stickyEdgeDragOffset != null;
  const fancyDash =
    boardLinkAnimationsEnabled && !reduceMotion && !dragActive && !boardSimplifiedMode;

  const dashOffset = useSharedValue(0);

  useEffect(() => {
    if (fancyDash) {
      cancelAnimation(dashOffset);
      dashOffset.value = 0;
      dashOffset.value = withRepeat(
        withTiming(DASH_CYCLE_PX, { duration: 900, easing: Easing.linear }),
        -1,
        false
      );
    } else {
      cancelAnimation(dashOffset);
      dashOffset.value = 0;
    }
  }, [fancyDash, dashOffset]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: dashOffset.value,
  }));

  const items = useMemo(() => {
    const out: {
      key: string;
      left: number;
      top: number;
      w: number;
      h: number;
      d: string;
    }[] = [];
    const pad = Math.max(10, strokeWidth * 2 + 4);
    const sagScale = 0.52;

    for (const e of edges) {
      const fk = defaultEdgeKind(e.fromKind);
      const tk = defaultEdgeKind(e.toKind);
      const fromR = resolveEndpointRect(fk, e.fromId, cardById, xyChartById, mathBlockById, boardTableById);
      const toR = resolveEndpointRect(tk, e.toId, cardById, xyChartById, mathBlockById, boardTableById);
      if (!fromR || !toR) continue;

      const ra = applyDragToRect(fromR.rect, stickyEdgeDragOffset, fromR.kind, e.fromId);
      const rb = applyDragToRect(toR.rect, stickyEdgeDragOffset, toR.kind, e.toId);

      const cax = ra.x + ra.w / 2;
      const cay = ra.y + ra.h / 2;
      const cbx = rb.x + rb.w / 2;
      const cby = rb.y + rb.h / 2;

      const p1 = rectBoundaryPointToward(ra, cbx, cby);
      const p2 = rectBoundaryPointToward(rb, cax, cay);

      const x1 = p1.x;
      const y1 = p1.y;
      const x2 = p2.x;
      const y2 = p2.y;
      if (![x1, y1, x2, y2].every(Number.isFinite)) continue;

      const { cx, cy } = boardEdgeCurveControl(x1, y1, x2, y2, sagScale);
      const b = quadBezierBounds(x1, y1, cx, cy, x2, y2, pad);
      if (!Number.isFinite(b.w) || !Number.isFinite(b.h) || b.w <= 0 || b.h <= 0) continue;
      const d = `M ${x1 - b.left} ${y1 - b.top} Q ${cx - b.left} ${cy - b.top} ${x2 - b.left} ${y2 - b.top}`;
      out.push({ key: e.id, left: b.left, top: b.top, w: b.w, h: b.h, d });
    }
    return out;
  }, [edges, cardById, xyChartById, mathBlockById, boardTableById, stickyEdgeDragOffset, strokeWidth]);

  if (items.length === 0) return null;

  if (!Number.isFinite(canvasW) || !Number.isFinite(canvasH) || canvasW <= 0 || canvasH <= 0) {
    return null;
  }

  const strokeDasharrayStatic = fancyDash ? `${DASH_CYCLE_PX / 2} ${DASH_CYCLE_PX / 2}` : '6 6';

  return (
    <>
      {items.map((it) => (
        <Svg
          key={it.key}
          pointerEvents="none"
          width={it.w}
          height={it.h}
          style={{
            position: 'absolute',
            left: it.left,
            top: it.top,
            zIndex: 4,
          }}
        >
          {fancyDash ? (
            <AnimatedPath
              d={it.d}
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeDasharray={strokeDasharrayStatic}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              animatedProps={animatedProps}
            />
          ) : (
            <Path
              d={it.d}
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeDasharray={strokeDasharrayStatic}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          )}
        </Svg>
      ))}
    </>
  );
}
