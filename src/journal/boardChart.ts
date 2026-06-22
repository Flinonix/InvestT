import type {
  BoardChartCandle,
  BoardChartKind,
  BoardChartPieSegment,
  BoardXYChart,
  BoardXYChartPoint,
  BoardXYChartSeries,
} from './journalTypes';

export function getBoardChartKind(chart: BoardXYChart): BoardChartKind {
  return chart.kind ?? 'line';
}

/** Текст по умолчанию: open high low close на строку. */
export const DEFAULT_BOARD_CANDLES_TEXT = `100 105 98 103\n101 106 99 104\n102 107 100 105`;

export function parseBoardCandlesText(text: string): BoardChartCandle[] {
  const lines = text
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: BoardChartCandle[] = [];
  for (const line of lines) {
    const parts = line.split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 4) continue;
    const o = parseFloat(parts[0]);
    const h = parseFloat(parts[1]);
    const l = parseFloat(parts[2]);
    const c = parseFloat(parts[3]);
    if (![o, h, l, c].every(Number.isFinite)) continue;
    const label = parts.length > 4 ? parts.slice(4).join(' ') : undefined;
    out.push({ o, h, l, c, ...(label ? { label } : {}) });
  }
  if (out.length >= 1) return out;
  return [
    { o: 100, h: 105, l: 98, c: 103 },
    { o: 101, h: 106, l: 99, c: 104 },
    { o: 102, h: 107, l: 100, c: 105 },
  ];
}

export function boardCandlesToText(candles: BoardChartCandle[]): string {
  return candles.map((c) => `${c.o} ${c.h} ${c.l} ${c.c}${c.label ? ` ${c.label}` : ''}`).join('\n');
}

export function getBoardCandles(chart: BoardXYChart): BoardChartCandle[] {
  if (chart.candles && chart.candles.length >= 1) return chart.candles;
  return parseBoardCandlesText(DEFAULT_BOARD_CANDLES_TEXT);
}

export function defaultPieSegments(): BoardChartPieSegment[] {
  return [
    { label: 'A', value: 30, color: '#1976d2' },
    { label: 'B', value: 25, color: '#c62828' },
    { label: 'C', value: 45, color: '#2e7d32' },
  ];
}

export function getBoardPieSegments(chart: BoardXYChart): BoardChartPieSegment[] {
  if (chart.pieSegments && chart.pieSegments.length >= 1) return chart.pieSegments;
  return defaultPieSegments();
}

/** Заглушка серии для совместимости полей `points` / `series` у свечного и кругового графика. */
export function placeholderBoardLineCompat(): {
  points: BoardXYChartPoint[];
  series: BoardXYChartSeries[];
  strokeColor: string;
} {
  const points: BoardXYChartPoint[] = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  const strokeColor = '#1976d2';
  return {
    points,
    strokeColor,
    series: [{ id: 's0', label: '—', strokeColor, points: [...points] }],
  };
}
