export type ThemeColors = {
  bg: string;
  /** Вторичная подложка (вложенные зоны). */
  surfaceMuted: string;
  /** Чуть выше по слою, чем card (вложенные блоки). */
  surfaceElevated: string;
  card: string;
  border: string;
  /** Разделители списков (может совпадать с border). */
  divider: string;
  text: string;
  muted: string;
  green: string;
  red: string;
  blue: string;
  /** Фон успеха (бейджи, подсветка). */
  successMuted: string;
  /** Фон ошибки / опасного действия (подсветка). */
  dangerMuted: string;
  /** Обводка фокуса доступности (кнопки, поля). */
  focusRing: string;
  /** Нижний таб-бар (полупрозрачный слой). */
  tabBar: string;
  tabBarBorder: string;
  /** Шапки stack / drawer. */
  headerSurface: string;
};

export const darkColors: ThemeColors = {
  bg: '#0b0f14',
  surfaceMuted: '#121820',
  surfaceElevated: '#1a222c',
  card: '#161c24',
  border: '#2d3640',
  divider: '#2d3640',
  text: '#e8edf4',
  muted: '#8b95a3',
  green: '#3fb950',
  red: '#f85149',
  blue: '#58a6ff',
  successMuted: 'rgba(63, 185, 80, 0.16)',
  dangerMuted: 'rgba(248, 81, 73, 0.16)',
  focusRing: 'rgba(88, 166, 255, 0.45)',
  tabBar: 'rgba(22, 28, 36, 0.94)',
  tabBarBorder: 'rgba(45, 54, 64, 0.65)',
  headerSurface: 'rgba(22, 28, 36, 0.97)',
};

export const lightColors: ThemeColors = {
  bg: '#f4f6f9',
  surfaceMuted: '#eef1f5',
  surfaceElevated: '#eceff3',
  card: '#ffffff',
  border: '#d0d7de',
  divider: '#d8dee4',
  text: '#1f2328',
  muted: '#656d76',
  green: '#1a7f37',
  red: '#cf222e',
  blue: '#0969da',
  successMuted: 'rgba(26, 127, 55, 0.12)',
  dangerMuted: 'rgba(207, 34, 46, 0.12)',
  focusRing: 'rgba(9, 105, 218, 0.35)',
  tabBar: 'rgba(255, 255, 255, 0.92)',
  tabBarBorder: 'rgba(208, 215, 222, 0.7)',
  headerSurface: 'rgba(255, 255, 255, 0.96)',
};

/** @deprecated use useTheme().colors */
export const colors = darkColors;
