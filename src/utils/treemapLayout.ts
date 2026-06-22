export type TreemapItemInput = {
  key: string;
  symbol: string;
  changePct: number;
  weight?: number;
  onPress: () => void;
  onLongPress?: () => void;
};

export type TreemapRect = { x: number; y: number; w: number; h: number; item: TreemapItemInput };

/**
 * Простой treemap (slice-and-dice): рекурсивное деление по сумме весов.
 * Подходит для мобильной «тепловой карты» в духе T-Bank.
 */
export function layoutTreemap(
  items: TreemapItemInput[],
  width: number,
  height: number,
  gap = 3
): TreemapRect[] {
  if (items.length === 0 || width <= 0 || height <= 0) return [];

  const sorted = [...items].sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1));

  const rects: TreemapRect[] = [];

  function recurse(
    slice: TreemapItemInput[],
    x: number,
    y: number,
    w: number,
    h: number,
    vertical: boolean
  ) {
    if (slice.length === 0) return;
    if (slice.length === 1) {
      const pad = gap / 2;
      const rw = Math.max(0, w - gap);
      const rh = Math.max(0, h - gap);
      rects.push({ x: x + pad, y: y + pad, w: rw, h: rh, item: slice[0]! });
      return;
    }

    const sum = slice.reduce((s, it) => s + (it.weight ?? 1), 0);
    let half = 0;
    let cut = 0;
    const target = sum / 2;
    for (let i = 0; i < slice.length; i++) {
      half += slice[i]!.weight ?? 1;
      if (half >= target) {
        cut = i + 1;
        break;
      }
    }
    cut = Math.min(Math.max(cut, 1), slice.length - 1);
    const left = slice.slice(0, cut);
    const right = slice.slice(cut);
    const lw = left.reduce((s, it) => s + (it.weight ?? 1), 0);
    const ratio = lw / sum;

    if (vertical) {
      const wLeft = w * ratio;
      recurse(left, x, y, wLeft, h, !vertical);
      recurse(right, x + wLeft, y, w - wLeft, h, !vertical);
    } else {
      const hTop = h * ratio;
      recurse(left, x, y, w, hTop, !vertical);
      recurse(right, x, y + hTop, w, h - hTop, !vertical);
    }
  }

  recurse(sorted, 0, 0, width, height, width >= height);

  return rects;
}
