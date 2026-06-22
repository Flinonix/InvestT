import type { ViewStyle } from 'react-native';

/**
 * Лёгкая тень для карточек и панелей — блоки читаются, без «тяжёлой» глубины.
 */
export function cardElevation(isDark: boolean): ViewStyle {
  return {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0.22 : 0.06,
    shadowRadius: 8,
    elevation: 3,
  };
}

/** Ещё мягче — сегменты, чипы, компактные плитки. */
export function softElevation(isDark: boolean): ViewStyle {
  return {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: isDark ? 0.16 : 0.045,
    shadowRadius: 5,
    elevation: 2,
  };
}
