import type { BoardDrawingStroke } from './journalTypes';

function newStrokeId(): string {
  return `draw-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function distPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-12) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * dx;
  const qy = ay + t * dy;
  return Math.hypot(px - qx, py - qy);
}

function minDistPointToPolyline(px: number, py: number, poly: { x: number; y: number }[]): number {
  if (poly.length === 0) return Infinity;
  if (poly.length === 1) return Math.hypot(px - poly[0]!.x, py - poly[0]!.y);
  let d = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i]!;
    const b = poly[i + 1]!;
    d = Math.min(d, distPointToSegment(px, py, a.x, a.y, b.x, b.y));
  }
  return d;
}

function segmentTouchesEraser(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  eraserPoly: { x: number; y: number }[],
  r: number
): boolean {
  const samples = 10;
  for (let s = 0; s <= samples; s++) {
    const t = s / samples;
    const px = ax + t * (bx - ax);
    const py = ay + t * (by - ay);
    if (minDistPointToPolyline(px, py, eraserPoly) <= r) return true;
  }
  return false;
}

/**
 * Удаляет участки штрихов кисти, попадающие в коридор ластика (полилиния + радиус).
 * Штрихи с tool !== 'pen' отбрасываются (устаревшие записи ластика).
 */
export function applyEraserToPenStrokes(
  strokes: BoardDrawingStroke[],
  eraser: BoardDrawingStroke
): BoardDrawingStroke[] {
  const eraserPoly = eraser.points;
  if (eraserPoly.length < 1) return strokes.filter((s) => s.tool === 'pen');
  const r = Math.max(4, eraser.width / 2) + 1;

  const out: BoardDrawingStroke[] = [];

  for (const s of strokes) {
    if (s.tool !== 'pen') continue;
    const pts = s.points;
    if (pts.length < 2) continue;

    const bad = new Array(pts.length).fill(false);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      if (minDistPointToPolyline(p.x, p.y, eraserPoly) <= r) bad[i] = true;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      if (segmentTouchesEraser(a.x, a.y, b.x, b.y, eraserPoly, r)) {
        bad[i] = true;
        bad[i + 1] = true;
      }
    }

    let run: { x: number; y: number }[] = [];
    const flush = () => {
      if (run.length >= 2) {
        out.push({
          ...s,
          id: newStrokeId(),
          points: run,
        });
      }
      run = [];
    };

    for (let i = 0; i < pts.length; i++) {
      if (bad[i]) {
        flush();
      } else {
        run.push(pts[i]!);
      }
    }
    flush();
  }

  return out;
}
