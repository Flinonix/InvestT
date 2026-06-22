/**
 * Два ряда закрытий на одной шкале: процентное изменение от первой точки каждого ряда
 * (сопоставимы разные цены; последние N точек, N = min длин).
 */
export function buildDualPercentChangePaths(
  closesA: number[],
  closesB: number[],
  width: number,
  height: number
): { pathA: string; pathB: string; min: number; max: number; points: number } | null {
  const valid = (arr: number[]) =>
    Array.isArray(arr) && arr.length >= 2 && arr.every((x) => typeof x === 'number' && Number.isFinite(x) && x > 0);
  if (!valid(closesA) || !valid(closesB)) return null;

  const n = Math.min(closesA.length, closesB.length);
  const a = closesA.slice(-n);
  const b = closesB.slice(-n);
  const firstA = a[0]!;
  const firstB = b[0]!;
  const pctA = a.map((v) => (v / firstA - 1) * 100);
  const pctB = b.map((v) => (v / firstB - 1) * 100);
  const min = Math.min(...pctA, ...pctB);
  const max = Math.max(...pctA, ...pctB);
  const span = Math.max(1e-6, max - min);

  const pathFrom = (series: number[]): string => {
    return series
      .map((v, i) => {
        const x = (i / (series.length - 1)) * width;
        const y = height - ((v - min) / span) * height;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(' ');
  };

  return { pathA: pathFrom(pctA), pathB: pathFrom(pctB), min, max, points: n };
}
