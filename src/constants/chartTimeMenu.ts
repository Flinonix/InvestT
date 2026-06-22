import type { CandleStep, InstrumentChartRange } from '../types';

/** Пресет для режима «Свечи»: от 1 минуты и выше (без 30 сек). */
export type CandleTimePreset = {
  key: string;
  label: string;
  range: InstrumentChartRange;
  step: CandleStep;
};

/** Пресет для режима «Линия»: от 1 часа и выше (часовые и дневные интервалы). */
export type LineTimePreset = {
  key: string;
  label: string;
  range: InstrumentChartRange;
  /** Интервал MOEX в минутах: 60 = 1 ч, 24 = 1 д (дневная свеча). */
  lineIntervalMin: number;
};

export const CANDLE_TIME_PRESETS: CandleTimePreset[] = [
  { key: 'c-d-1m', label: 'День · 1 мин', range: 'day', step: '1m' },
  { key: 'c-d-5m', label: 'День · 5 мин', range: 'day', step: '5m' },
  { key: 'c-d-15m', label: 'День · 15 мин', range: 'day', step: '15m' },
  { key: 'c-d-30m', label: 'День · 30 мин', range: 'day', step: '30m' },
  { key: 'c-d-1h', label: 'День · 1 ч', range: 'day', step: '1h' },
  { key: 'c-w-15m', label: 'Неделя · 15 мин', range: 'week', step: '15m' },
  { key: 'c-w-1h', label: 'Неделя · 1 ч', range: 'week', step: '1h' },
  { key: 'c-w-1d', label: 'Неделя · 1 д', range: 'week', step: '1d' },
  { key: 'c-m-1h', label: 'Месяц · 1 ч', range: 'month', step: '1h' },
  { key: 'c-m-1d', label: 'Месяц · 1 д', range: 'month', step: '1d' },
  { key: 'c-6m-1d', label: '6 мес · 1 д', range: 'sixMonths', step: '1d' },
  { key: 'c-y-1d', label: 'Год · 1 д', range: 'year', step: '1d' },
  { key: 'c-all-1d', label: 'Все · 1 д', range: 'all', step: '1d' },
];

/** Быстрые периоды для чипов над графиком (экран инструмента). */
export const QUICK_CHART_PRESETS_LINE: { key: string; shortLabel: string }[] = [
  { key: 'l-d-1h', shortLabel: 'Д' },
  { key: 'l-w-1d', shortLabel: 'Н' },
  { key: 'l-m-1d', shortLabel: 'М' },
  { key: 'l-y-1d', shortLabel: 'Г' },
  { key: 'l-all-1d', shortLabel: 'Все' },
];

export const QUICK_CHART_PRESETS_CANDLE: { key: string; shortLabel: string }[] = [
  { key: 'c-d-5m', shortLabel: 'Д' },
  { key: 'c-w-1h', shortLabel: 'Н' },
  { key: 'c-m-1d', shortLabel: 'М' },
  { key: 'c-y-1d', shortLabel: 'Г' },
  { key: 'c-all-1d', shortLabel: 'Все' },
];

export const LINE_TIME_PRESETS: LineTimePreset[] = [
  { key: 'l-d-1h', label: 'День · 1 ч', range: 'day', lineIntervalMin: 60 },
  { key: 'l-w-1h', label: 'Неделя · 1 ч', range: 'week', lineIntervalMin: 60 },
  { key: 'l-w-1d', label: 'Неделя · 1 д', range: 'week', lineIntervalMin: 24 },
  { key: 'l-m-1d', label: 'Месяц · 1 д', range: 'month', lineIntervalMin: 24 },
  { key: 'l-6m-1d', label: '6 мес · 1 д', range: 'sixMonths', lineIntervalMin: 24 },
  { key: 'l-y-1d', label: 'Год · 1 д', range: 'year', lineIntervalMin: 24 },
  { key: 'l-all-1d', label: 'Все · 1 д', range: 'all', lineIntervalMin: 24 },
];

export function candlePresetByKey(key: string): CandleTimePreset | undefined {
  return CANDLE_TIME_PRESETS.find((p) => p.key === key);
}

export function linePresetByKey(key: string): LineTimePreset | undefined {
  return LINE_TIME_PRESETS.find((p) => p.key === key);
}
