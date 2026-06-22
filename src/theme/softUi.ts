import { StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import type { ThemeColors } from './theme';
import type { SoftUiRenderConfig, ThemeTokens } from './tokens';

/** Читает настройки рендера Soft UI из токенов (задаётся в ThemeContext). */
export function getSoftUiRenderConfig(tokens: ThemeTokens): SoftUiRenderConfig {
  return tokens.softUiRender ?? { intensity: 'soft', lite: false };
}

/** Тёмный Soft UI: глубокий синий уголь + голубой акцент (#00e5ff). */
export const softDarkColors: ThemeColors = {
  bg: '#0e1018',
  surfaceMuted: '#141720',
  surfaceElevated: '#1a1e2a',
  card: '#181c27',
  border: '#272d3e',
  divider: '#242a38',
  text: '#e8edf4',
  muted: '#8b909a',
  green: '#3dd68c',
  red: '#ff7a7a',
  blue: '#00e5ff',
  successMuted: 'rgba(61, 214, 140, 0.16)',
  dangerMuted: 'rgba(255, 122, 122, 0.16)',
  focusRing: 'rgba(0, 229, 255, 0.45)',
  tabBar: 'rgba(24, 28, 39, 0.92)',
  tabBarBorder: 'rgba(0, 229, 255, 0.08)',
  headerSurface: 'rgba(14, 16, 24, 0.85)',
};

/** Светлый Soft UI: тёплый серо-голубой фон + оранжевый акцент. */
export const softLightColors: ThemeColors = {
  bg: '#eaecf2',
  surfaceMuted: '#e2e6ee',
  surfaceElevated: '#eef0f8',
  card: '#eaecf2',
  border: '#b8c0d0',
  divider: '#bfc8d6',
  text: '#1a1f2e',
  muted: '#4a5160',
  green: '#1a7f37',
  red: '#d73a49',
  blue: '#ff6b4a',
  successMuted: 'rgba(26, 127, 55, 0.12)',
  dangerMuted: 'rgba(215, 58, 73, 0.12)',
  focusRing: 'rgba(255, 107, 74, 0.4)',
  tabBar: 'rgba(238, 240, 248, 0.94)',
  tabBarBorder: 'rgba(203, 210, 223, 0.6)',
  headerSurface: 'rgba(234, 236, 242, 0.92)',
};

export function softUiTokens(base: ThemeTokens): ThemeTokens {
  return {
    ...base,
    radii: {
      sm: 12,
      md: 14,
      lg: 14,
      xl: 18,
      xxl: 22,
      card: 22,
      pill: 999,
    },
  } as unknown as ThemeTokens;
}

/**
 * Внутренний слой карточки Soft UI. С `useSvgShadow` — тень снаружи (NeomorphShadow); иначе нативная тень.
 */
export function neumorphicRaised(
  colors: ThemeColors,
  isDark: boolean,
  tokens: ThemeTokens,
  useSvgShadow?: boolean
): ViewStyle {
  const cfg = getSoftUiRenderConfig(tokens);
  const strong = cfg.intensity === 'strong';
  const lite = cfg.lite;

  const base: ViewStyle = {
    backgroundColor: colors.card,
    borderRadius: tokens.radii.card,
    borderWidth: 0,
    overflow: 'hidden',
  };

  const topRim =
    strong && !useSvgShadow
      ? {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.9)',
        }
      : strong && useSvgShadow
        ? {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.78)',
          }
        : {};

  if (useSvgShadow) return { ...base, ...topRim };

  const op = isDark ? (lite ? 0.1 : strong ? 0.24 : 0.18) : lite ? 0.04 : strong ? 0.11 : 0.06;
  return {
    ...base,
    ...topRim,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: strong ? 3 : 2 },
    shadowOpacity: op,
    shadowRadius: strong ? (lite ? 5 : 8) : lite ? 4 : 6,
    elevation: strong ? (lite ? 2 : 3) : lite ? 1 : 2,
  };
}

/** Внутренний слой компактных блоков (строки, плитки). */
export function neumorphicRaisedRow(
  colors: ThemeColors,
  isDark: boolean,
  tokens: ThemeTokens,
  useSvgShadow?: boolean
): ViewStyle {
  const cfg = getSoftUiRenderConfig(tokens);
  const strong = cfg.intensity === 'strong';
  const lite = cfg.lite;

  const base: ViewStyle = {
    backgroundColor: colors.card,
    borderRadius: tokens.radii.lg,
    borderWidth: 0,
    overflow: 'hidden',
  };

  const topRim =
    strong && !useSvgShadow
      ? {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.88)',
        }
      : strong && useSvgShadow
        ? {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.72)',
          }
        : {};

  if (useSvgShadow) return { ...base, ...topRim };

  const op = isDark ? (lite ? 0.08 : strong ? 0.2 : 0.14) : lite ? 0.035 : strong ? 0.09 : 0.05;
  return {
    ...base,
    ...topRim,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: strong ? 2 : 1 },
    shadowOpacity: op,
    shadowRadius: strong ? (lite ? 4 : 6) : lite ? 3 : 4,
    elevation: strong ? (lite ? 2 : 3) : lite ? 1 : 2,
  };
}

/** Вдавленная поверхность (секции ввода, вторичные блоки). */
export function neumorphicInsetSurface(
  kind: 'card' | 'row',
  colors: ThemeColors,
  isDark: boolean,
  tokens: ThemeTokens
): ViewStyle {
  const cfg = getSoftUiRenderConfig(tokens);
  const strong = cfg.intensity === 'strong';
  const r = kind === 'card' ? tokens.radii.card : tokens.radii.lg;
  const bg = isDark ? '#0a0b10' : '#d4d8e0';
  return {
    backgroundColor: bg,
    borderRadius: r,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: isDark ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.1)',
    borderTopColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.75)',
    borderBottomColor: isDark ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.08)',
    ...(strong
      ? {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: isDark ? 0.42 : 0.12,
          shadowRadius: 3,
          elevation: 0,
        }
      : {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: isDark ? 0.28 : 0.07,
          shadowRadius: 2,
          elevation: 0,
        }),
  };
}

/** Вдавленное поле (ввод). */
export function neumorphicInput(colors: ThemeColors, isDark: boolean, tokens: ThemeTokens): TextStyle {
  const cfg = getSoftUiRenderConfig(tokens);
  const strong = cfg.intensity === 'strong';
  const fs = Math.round(tokens.typography.body.fontSize);
  return {
    minHeight: tokens.controls.minHeightInput,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: tokens.radii.md,
    paddingHorizontal: tokens.space.md,
    paddingVertical: tokens.space.sm,
    color: colors.text,
    backgroundColor: isDark ? '#0b0d12' : '#cfd4dc',
    fontSize: fs,
    borderColor: isDark ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.1)',
    borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.82)',
    borderBottomColor: isDark ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.08)',
    ...(strong
      ? {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: isDark ? 0.38 : 0.1,
          shadowRadius: 2,
          elevation: 0,
        }
      : isDark
        ? {}
        : {
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.06,
            shadowRadius: 2,
            elevation: 1,
          }),
  };
}

/** Основная кнопка Soft UI — лёгкая тень. */
export function neumorphicPrimaryButton(colors: ThemeColors, tokens: ThemeTokens): ViewStyle {
  const cfg = getSoftUiRenderConfig(tokens);
  const strong = cfg.intensity === 'strong';
  const lite = cfg.lite;
  return {
    minHeight: tokens.controls.minHeightButton,
    justifyContent: 'center',
    paddingVertical: tokens.space.md,
    paddingHorizontal: tokens.space.lg,
    borderRadius: tokens.radii.pill,
    alignItems: 'center',
    backgroundColor: colors.blue,
    shadowColor: colors.blue,
    shadowOffset: { width: 0, height: strong ? 3 : 2 },
    shadowOpacity: lite ? 0.14 : strong ? 0.32 : 0.22,
    shadowRadius: strong ? (lite ? 5 : 8) : 6,
    elevation: strong ? (lite ? 3 : 5) : 4,
  };
}

/** Вторичная кнопка / чип Soft UI — нейтральная тень (зависит от интенсивности и lite). */
export function neumorphicSecondaryButton(colors: ThemeColors, tokens: ThemeTokens, isDark: boolean): ViewStyle {
  const cfg = getSoftUiRenderConfig(tokens);
  const strong = cfg.intensity === 'strong';
  const lite = cfg.lite;
  return {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: strong ? 2 : 1 },
    shadowOpacity: isDark ? (lite ? 0.07 : strong ? 0.18 : 0.12) : lite ? 0.03 : strong ? 0.08 : 0.05,
    shadowRadius: strong ? (lite ? 4 : 6) : lite ? 3 : 4,
    elevation: strong ? (lite ? 2 : 3) : lite ? 1 : 2,
  };
}
