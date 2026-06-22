/** Базовый шаг сетки (px). Все `themeTokens.space` кратны этому значению. */
export const SPACE_GRID = 4;

/**
 * Единая сетка отступов: только кратно **4px** (крупные отступы часто кратны **8px**).
 * Для `padding` / `margin` / `gap` используйте только ключи `themeTokens.space`.
 * Сложение двух токенов (например `xxxxxl + md`) допустимо, если итог остаётся на сетке.
 */
export const themeTokens = {
  space: {
    /** 4px */
    xs: 4,
    /** 8px */
    sm: 8,
    /** 12px */
    md: 12,
    /** 16px */
    lg: 16,
    /** 20px */
    xl: 20,
    /** 24px */
    xxl: 24,
    /** 32px */
    xxxl: 32,
    /** 40px — секции, отступ над таб-баром */
    xxxxl: 40,
    /** 48px */
    xxxxxl: 48,
    /** 56px — плавающая кнопка (FAB), кратно 4 */
    fab: 56,
    /** 60px — вертикальный зазор для субкнопок над FAB */
    fabStackOffset: 60,
  },
  /** Высоты кнопок и полей (кратно 4px), единый тап-таргет. */
  controls: {
    minHeightButton: 48,
    minHeightInput: 48,
  },
  radii: {
    sm: 8,
    md: 10,
    lg: 12,
    xl: 14,
    xxl: 16,
    /** Карточки главного уровня (портфель, рынок) */
    card: 18,
    pill: 999,
  },
  typography: {
    hero: { fontSize: 24, fontWeight: '800' as const },
    title: { fontSize: 18, fontWeight: '800' as const },
    subtitle: { fontSize: 15, fontWeight: '700' as const },
    body: { fontSize: 15, fontWeight: '600' as const },
    caption: { fontSize: 12, fontWeight: '600' as const },
    label: { fontSize: 11, fontWeight: '700' as const, letterSpacing: 0.4 },
    /** Нижний таб-бар */
    tab: { fontSize: 11, fontWeight: '600' as const },
  },
} as const;

/** Интенсивность неоморфных теней (настройка пользователя). */
export type SoftUiIntensity = 'soft' | 'strong';

/** Параметры рендера Soft UI, прокидываются в `tokens` из ThemeContext. */
export type SoftUiRenderConfig = {
  intensity: SoftUiIntensity;
  /** Упрощённые тени — меньше нагрузка на слабых устройствах. */
  lite: boolean;
};

export type ThemeTokens = typeof themeTokens & { softUiRender?: SoftUiRenderConfig };

function scaleNumber(n: number, factor: number): number {
  return Math.round(n * factor * 10) / 10;
}

/**
 * Масштабирует только типографику токенов, оставляя сетку отступов и радиусы неизменными.
 */
export function scaleThemeTokensTypography(base: ThemeTokens, fontScale: number): ThemeTokens {
  const f = Math.min(1.4, Math.max(0.9, fontScale));
  const { softUiRender, ...rest } = base;
  return {
    ...rest,
    ...(softUiRender ? { softUiRender } : {}),
    typography: {
      hero: { ...base.typography.hero, fontSize: scaleNumber(base.typography.hero.fontSize, f) },
      title: { ...base.typography.title, fontSize: scaleNumber(base.typography.title.fontSize, f) },
      subtitle: { ...base.typography.subtitle, fontSize: scaleNumber(base.typography.subtitle.fontSize, f) },
      body: { ...base.typography.body, fontSize: scaleNumber(base.typography.body.fontSize, f) },
      caption: { ...base.typography.caption, fontSize: scaleNumber(base.typography.caption.fontSize, f) },
      label: { ...base.typography.label, fontSize: scaleNumber(base.typography.label.fontSize, f) },
      tab: { ...base.typography.tab, fontSize: scaleNumber(base.typography.tab.fontSize, f) },
    },
  } as ThemeTokens;
}

/** @deprecated используйте themeTokens.space */
export const SPACING = themeTokens.space;
/** @deprecated используйте themeTokens.radii */
export const RADIUS = themeTokens.radii;
export type SpacingKey = keyof typeof themeTokens.space;
export type RadiusKey = keyof typeof themeTokens.radii;
