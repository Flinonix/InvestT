import type { BoardXYChart, BoardXYChartPoint, BoardXYChartSeries } from './journalTypes';

export const BOARD_XY_DEFAULT_SERIES_COLORS = ['#1976d2', '#c62828', '#2e7d32', '#f57c00', '#6a1b9a', '#00838f'];

/** Шаг привязки координат при редактировании на доске (X и Y). */
export const BOARD_XY_SNAP_STEP = 0.5;

export function snapBoardXYValue(v: number, step: number = BOARD_XY_SNAP_STEP): number {
  if (!Number.isFinite(v)) return v;
  return Math.round(v / step) * step;
}

export function boardXYPointsToText(points: BoardXYChartPoint[]): string {
  return points.map((p) => `${p.x} ${p.y}`).join('\n');
}

/** Строки вида «x y», «x,y», «x;y». */
export function parseBoardXYPointsText(text: string): BoardXYChartPoint[] {
  const lines = text
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: BoardXYChartPoint[] = [];
  for (const line of lines) {
    const parts = line.split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 2) continue;
    const x = parseFloat(parts[0]);
    const y = parseFloat(parts[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) out.push({ x, y });
  }
  return out.length >= 2 ? out : [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ];
}

/**
 * Единый список серий: из `chart.series` или одна серия из `points` / `strokeColor`.
 */
export function getBoardXYChartSeries(chart: BoardXYChart): BoardXYChartSeries[] {
  const list = chart.series;
  if (Array.isArray(list) && list.length > 0) {
    return list.map((ser, i) => {
      const pts = ser.points?.length >= 2 ? ser.points : parseBoardXYPointsText('');
      return {
        id: ser.id || `s-${i}`,
        label: ser.label?.trim() || `Серия ${i + 1}`,
        strokeColor: ser.strokeColor || BOARD_XY_DEFAULT_SERIES_COLORS[i % BOARD_XY_DEFAULT_SERIES_COLORS.length],
        points: pts,
        ...(ser.branchOrigin === true ? { branchOrigin: true as const } : {}),
        ...(ser.hidden === true ? { hidden: true as const } : {}),
      };
    });
  }
  const pts = chart.points?.length >= 2 ? chart.points : parseBoardXYPointsText('');
  return [
    {
      id: 's0',
      label: 'Серия 1',
      strokeColor: chart.strokeColor || BOARD_XY_DEFAULT_SERIES_COLORS[0],
      points: pts,
    },
  ];
}

export function formatBoardXYChartSeriesForEditor(series: BoardXYChartSeries[]): { id: string; label: string; pointsText: string; stroke: string }[] {
  return series.map((s) => ({
    id: s.id,
    label: s.label,
    pointsText: boardXYPointsToText(s.points),
    stroke: s.strokeColor,
  }));
}
