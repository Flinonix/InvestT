import type { ThemeColors } from '../theme/theme';

export type MessengerTabBarStyle = 'floating' | 'classic';

export const MESSENGER_TAB_BAR_DEFAULTS = {
  style: 'floating' as MessengerTabBarStyle,
  /** Непрозрачность подложки таббара (альфа) */
  bgAlpha: 0.92,
  /** Множитель силы тени (0 = почти без тени) */
  shadow: 1,
  /** Радиус капсулы (только стиль floating / «Капсула») */
  radius: 32,
};

export function clampMessengerTabBarBgAlpha(n: number): number {
  if (!Number.isFinite(n)) return MESSENGER_TAB_BAR_DEFAULTS.bgAlpha;
  return Math.min(0.98, Math.max(0.35, n));
}

export function clampMessengerTabBarShadow(n: number): number {
  if (!Number.isFinite(n)) return MESSENGER_TAB_BAR_DEFAULTS.shadow;
  return Math.min(1, Math.max(0, n));
}

export function clampMessengerTabBarRadius(n: number): number {
  if (!Number.isFinite(n)) return MESSENGER_TAB_BAR_DEFAULTS.radius;
  return Math.min(40, Math.max(22, Math.round(n)));
}

export function normalizeMessengerTabBarStyle(raw: unknown): MessengerTabBarStyle {
  return raw === 'classic' ? 'classic' : 'floating';
}

/**
 * Подложка таббара мессенджера с учётом Soft UI и прозрачности.
 */
export function messengerTabBarBackgroundColor(
  colors: ThemeColors,
  softUi: boolean,
  isDark: boolean,
  bgAlpha: number
): string {
  const a = clampMessengerTabBarBgAlpha(bgAlpha);
  if (softUi && isDark) {
    return `rgba(24, 28, 39, ${a})`;
  }
  if (softUi && !isDark) {
    return `rgba(238, 240, 248, ${a})`;
  }
  if (isDark) {
    return `rgba(33, 33, 33, ${a})`;
  }
  return `rgba(255, 255, 255, ${a})`;
}

export function messengerTabBarBorderColor(colors: ThemeColors, softUi: boolean, isDark: boolean): string {
  if (softUi) return colors.tabBarBorder;
  return isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)';
}
