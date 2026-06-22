import type { ThemeColors } from './theme';

/**
 * Единая палитра серий для графиков (аналитика, стратегия, статистика).
 * Не смешивать произвольные hex с этими ролями на соседних экранах.
 */
export function chartSeriesColors(colors: ThemeColors) {
  return {
    primary: colors.blue,
    positive: colors.green,
    negative: colors.red,
    neutral: colors.muted,
  };
}

/** Линии сетки графика (~30% непрозрачности поверх фона). */
export function chartGridStroke(colors: ThemeColors): string {
  const b = colors.border.trim();
  if (b.startsWith('#') && (b.length === 7 || b.length === 9)) {
    return `${b.slice(0, 7)}4D`;
  }
  return colors.border;
}

/** @deprecated используйте chartGridStroke */
export function chartGridColor(colors: ThemeColors, isDark: boolean): string {
  void isDark;
  return chartGridStroke(colors);
}

/** Подписи осей и легенды. */
export function chartAxisColor(colors: ThemeColors): string {
  return colors.muted;
}
