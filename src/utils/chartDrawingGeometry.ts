/** Инструменты рисования поверх графика (полноэкранный режим). */
export type ChartDrawingTool = 'none' | 'ruler' | 'trend' | 'h' | 'ray' | 'fibo' | 'channel';

export type ChartDrawingHit = { idxFrac: number; price: number };

export type ChartUserDrawing =
  | { id: string; kind: 'h'; price: number }
  | { id: string; kind: 'ruler'; i1: number; p1: number; i2: number; p2: number }
  | { id: string; kind: 'trend'; i1: number; p1: number; i2: number; p2: number }
  | { id: string; kind: 'ray'; i1: number; p1: number; i2: number; p2: number }
  | { id: string; kind: 'fibo'; pHigh: number; pLow: number }
  | { id: string; kind: 'channel'; i1: number; p1: number; i2: number; p2: number; i3: number; p3: number };

export function nextDrawingId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

type PlotBox = { innerLeft: number; innerTop: number; plotW: number; priceBottom: number };

export function hitPricePlot(
  x: number,
  y: number,
  plot: PlotBox,
  mode: 'line' | 'candle' | 'heikin' | 'bars',
  n: number,
  min: number,
  max: number
): ChartDrawingHit | null {
  const { innerLeft, plotW, innerTop, priceBottom } = plot;
  if (n < 1 || plotW <= 0) return null;
  if (x < innerLeft || x > innerLeft + plotW || y < innerTop || y > priceBottom) return null;
  const innerH = priceBottom - innerTop;
  if (innerH <= 0) return null;
  const span = max - min || 1;
  const price = min + (1 - (y - innerTop) / innerH) * span;
  let idxFrac: number;
  if (mode === 'line') {
    if (n <= 1) idxFrac = 0;
    else idxFrac = Math.max(0, Math.min(n - 1, ((x - innerLeft) / plotW) * (n - 1)));
  } else {
    const slot = plotW / n;
    idxFrac = Math.max(0, Math.min(n - 1, (x - innerLeft) / slot - 0.5));
  }
  return { idxFrac, price };
}

export function dataToPixel(
  idxFrac: number,
  price: number,
  mode: 'line' | 'candle' | 'heikin' | 'bars',
  n: number,
  min: number,
  max: number,
  plot: PlotBox
): { x: number; y: number } | null {
  if (n < 1) return null;
  const { innerLeft, plotW, innerTop, priceBottom } = plot;
  const innerH = priceBottom - innerTop;
  const span = max - min || 1;
  const y = innerTop + innerH * (1 - (price - min) / span);
  let x: number;
  if (mode === 'line') {
    if (n <= 1) x = innerLeft + plotW / 2;
    else x = innerLeft + (plotW * idxFrac) / (n - 1);
  } else {
    const slot = plotW / n;
    x = innerLeft + (idxFrac + 0.5) * slot;
  }
  return { x, y };
}

/** Отрезок бесконечной прямой внутри прямоугольника (Liang–Barsky). */
export function clipInfiniteLineToRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  left: number,
  top: number,
  right: number,
  bottom: number
): [number, number, number, number] | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return null;
  let u0 = -Infinity;
  let u1 = Infinity;
  const clip = (numerator: number, denominator: number): boolean => {
    if (Math.abs(denominator) < 1e-12) return numerator <= 0;
    const t = numerator / denominator;
    if (denominator > 0) u0 = Math.max(u0, t);
    else u1 = Math.min(u1, t);
    return u0 <= u1;
  };
  if (!clip(left - x1, dx)) return null;
  if (!clip(x1 - right, -dx)) return null;
  if (!clip(top - y1, dy)) return null;
  if (!clip(y1 - bottom, -dy)) return null;
  if (u0 > u1) return null;
  return [x1 + u0 * dx, y1 + u0 * dy, x1 + u1 * dx, y1 + u1 * dy];
}

/** Луч из (x1,y1) в направлении (x2,y2), параметр t ≥ 0. */
export function clipRayToRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  left: number,
  top: number,
  right: number,
  bottom: number
): [number, number, number, number] | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return null;
  let u0 = -Infinity;
  let u1 = Infinity;
  const clip = (numerator: number, denominator: number): boolean => {
    if (Math.abs(denominator) < 1e-12) return numerator <= 0;
    const t = numerator / denominator;
    if (denominator > 0) u0 = Math.max(u0, t);
    else u1 = Math.min(u1, t);
    return u0 <= u1;
  };
  if (!clip(left - x1, dx)) return null;
  if (!clip(x1 - right, -dx)) return null;
  if (!clip(top - y1, dy)) return null;
  if (!clip(y1 - bottom, -dy)) return null;
  const t0 = Math.max(0, u0);
  const t1 = u1;
  if (t0 > t1) return null;
  return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
}

const FIB_RATIOS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

export function fibPrices(pHigh: number, pLow: number): number[] {
  const hi = Math.max(pHigh, pLow);
  const lo = Math.min(pHigh, pLow);
  const r = hi - lo;
  return FIB_RATIOS.map((fr) => hi - fr * r);
}

/** Параллельная прямая через p3 с наклоном p1–p2; возвращает отрезки в прямоугольнике. */
export function channelSegments(
  i1: number,
  p1: number,
  i2: number,
  p2: number,
  i3: number,
  p3: number,
  mode: 'line' | 'candle' | 'heikin' | 'bars',
  n: number,
  min: number,
  max: number,
  plot: PlotBox
): { a: [number, number, number, number]; b: [number, number, number, number] } | null {
  const A = dataToPixel(i1, p1, mode, n, min, max, plot);
  const B = dataToPixel(i2, p2, mode, n, min, max, plot);
  const C = dataToPixel(i3, p3, mode, n, min, max, plot);
  if (!A || !B || !C) return null;
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return null;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const dist = (C.x - A.x) * nx + (C.y - A.y) * ny;
  const A2x = A.x + nx * dist;
  const A2y = A.y + ny * dist;
  const B2x = B.x + nx * dist;
  const B2y = B.y + ny * dist;
  const { innerLeft, innerTop, plotW, priceBottom } = plot;
  const right = innerLeft + plotW;
  const bottom = priceBottom;
  const s1 = clipInfiniteLineToRect(A.x, A.y, B.x, B.y, innerLeft, innerTop, right, bottom);
  const s2 = clipInfiniteLineToRect(A2x, A2y, B2x, B2y, innerLeft, innerTop, right, bottom);
  if (!s1 || !s2) return null;
  return { a: s1, b: s2 };
}
