import { StyleSheet, type ViewStyle } from 'react-native';
import type { ThemeColors } from './theme';
import { cardElevation, softElevation } from './elevation';
import { neumorphicRaised, neumorphicRaisedRow } from './softUi';
import type { ThemeTokens } from './tokens';

/** Карточка с границей (основные блоки). При `softUi` — плоский neumorphic-фон без теней. */
export function cardBase(
  colors: ThemeColors,
  isDark: boolean,
  tokens: ThemeTokens,
  softUi?: boolean,
  /** Совместимость с SoftSurface (отдельный слой без тени). */
  softUiSvgShadow?: boolean
): ViewStyle {
  if (softUi) {
    return neumorphicRaised(colors, isDark, tokens, softUiSvgShadow);
  }
  return {
    backgroundColor: colors.card,
    borderRadius: tokens.radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...cardElevation(isDark),
  };
}

/** Компактный «плавающий» блок (строки рынка, плитки). */
export function raisedRow(
  colors: ThemeColors,
  isDark: boolean,
  tokens: ThemeTokens,
  softUi?: boolean,
  softUiSvgShadow?: boolean
): ViewStyle {
  if (softUi) {
    return neumorphicRaisedRow(colors, isDark, tokens, softUiSvgShadow);
  }
  return {
    backgroundColor: colors.card,
    borderRadius: tokens.radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...softElevation(isDark),
  };
}
