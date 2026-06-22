import type { TextStyle } from 'react-native';
import { darkColors, lightColors, type ThemeColors } from './theme';
import { softDarkColors, softLightColors } from './softUi';

/** Типографика приложения (размеры, межстрочные интервалы, веса). */
export type AppTypography = {
  caption: TextStyle;
  captionStrong: TextStyle;
  body: TextStyle;
  bodySmall: TextStyle;
  bodyMuted: TextStyle;
  title: TextStyle;
  titleLarge: TextStyle;
  headline: TextStyle;
  label: TextStyle;
  numeric: TextStyle;
  numericLarge: TextStyle;
  /** Заголовок карточки новости (превью). */
  newsArticleTitle: TextStyle;
  /** Источник · время в ленте новостей. */
  newsMetaLine: TextStyle;
  /** Краткое описание под заголовком (2 строки, межстрочный интервал). */
  newsPreview: TextStyle;
  /** Заголовок в бегущей строке (компактный, та же иерархия, что у карточки). */
  newsTickerTitle: TextStyle;
  /** Вводный абзац под шапкой экрана «Новости». */
  newsIntro: TextStyle;
  /** Подзаголовок секции (капсом, для группировки блоков). */
  sectionOverline: TextStyle;
};

function scaleNumber(n: number, factor: number): number {
  return Math.round(n * factor * 10) / 10;
}

/** Обычная высота строки (числа, UI — без «прозы» Soft UI). */
function lh(n: number, f: number): number {
  return scaleNumber(n, f);
}

/** Чуть свободнее межстрочник для длинных текстов при Soft UI. */
function lhProse(n: number, f: number, softUi: boolean): number {
  const base = scaleNumber(n, f);
  if (!softUi) return base;
  return Math.round(base * 1.06 * 10) / 10;
}

export function createTypography(colors: ThemeColors, fontScale = 1, softUi = false): AppTypography {
  const f = Math.min(1.4, Math.max(0.9, fontScale));
  return {
    caption: {
      fontSize: scaleNumber(11, f),
      lineHeight: lh(15, f),
      fontWeight: '600',
      color: colors.muted,
    },
    captionStrong: {
      fontSize: scaleNumber(11, f),
      lineHeight: lh(15, f),
      fontWeight: '800',
      color: colors.text,
    },
    body: {
      fontSize: scaleNumber(15, f),
      lineHeight: lh(22, f),
      fontWeight: '500',
      color: colors.text,
    },
    bodySmall: {
      fontSize: scaleNumber(13, f),
      lineHeight: lh(18, f),
      fontWeight: '500',
      color: colors.text,
    },
    bodyMuted: {
      fontSize: scaleNumber(13, f),
      lineHeight: lh(18, f),
      fontWeight: '500',
      color: colors.muted,
    },
    title: {
      fontSize: scaleNumber(17, f),
      lineHeight: lh(24, f),
      fontWeight: '800',
      color: colors.text,
    },
    titleLarge: {
      fontSize: scaleNumber(20, f),
      lineHeight: lh(28, f),
      fontWeight: '800',
      color: colors.text,
    },
    headline: {
      fontSize: scaleNumber(24, f),
      lineHeight: lh(30, f),
      fontWeight: '800',
      letterSpacing: -0.3,
      color: colors.text,
    },
    label: {
      fontSize: scaleNumber(12, f),
      lineHeight: lh(16, f),
      fontWeight: '700',
      color: colors.muted,
    },
    numeric: {
      fontSize: scaleNumber(15, f),
      lineHeight: lh(22, f),
      fontWeight: '800',
      color: colors.text,
      fontVariant: ['tabular-nums'],
    },
    numericLarge: {
      fontSize: scaleNumber(22, f),
      lineHeight: lh(28, f),
      fontWeight: '800',
      color: colors.text,
      fontVariant: ['tabular-nums'],
    },
    newsArticleTitle: {
      fontSize: scaleNumber(15, f),
      lineHeight: lhProse(22, f, softUi),
      fontWeight: '700',
      color: colors.text,
    },
    newsMetaLine: {
      fontSize: scaleNumber(12, f),
      lineHeight: lh(16, f),
      fontWeight: '600',
      color: colors.muted,
    },
    newsPreview: {
      fontSize: scaleNumber(13, f),
      lineHeight: lhProse(18, f, softUi),
      fontWeight: '500',
      color: colors.muted,
    },
    newsTickerTitle: {
      fontSize: scaleNumber(12, f),
      lineHeight: lh(17, f),
      fontWeight: '700',
      color: colors.text,
    },
    newsIntro: {
      fontSize: scaleNumber(14, f),
      lineHeight: lhProse(20, f, softUi),
      fontWeight: '500',
      color: colors.muted,
    },
    sectionOverline: {
      fontSize: scaleNumber(11, f),
      lineHeight: lh(14, f),
      fontWeight: '700',
      letterSpacing: softUi ? 0.72 : 0.55,
      textTransform: 'uppercase',
      color: colors.muted,
    },
  };
}

export function resolveTypography(softUi: boolean, isDark: boolean, fontScale = 1): AppTypography {
  const palette = softUi
    ? isDark
      ? softDarkColors
      : softLightColors
    : isDark
      ? darkColors
      : lightColors;
  return createTypography(palette, fontScale, softUi);
}
