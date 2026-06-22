import type { TextStyle, ViewStyle } from 'react-native';
import type { ThemeColors } from './theme';
import { neumorphicInput, neumorphicPrimaryButton, neumorphicSecondaryButton } from './softUi';
import type { ThemeTokens } from './tokens';

/** Общие стили полей и кнопок (Auth, Settings, Trade). */
export function textInputBase(
  colors: ThemeColors,
  tokens: ThemeTokens,
  isDark: boolean,
  softUi?: boolean
): TextStyle {
  if (softUi) {
    return neumorphicInput(colors, isDark, tokens);
  }
  return {
    minHeight: tokens.controls.minHeightInput,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: tokens.radii.md,
    paddingHorizontal: tokens.space.md,
    paddingVertical: tokens.space.sm,
    color: colors.text,
    backgroundColor: colors.surfaceMuted,
    fontSize: 16,
  };
}

export function textInputError(colors: ThemeColors): ViewStyle {
  return { borderColor: colors.red, borderWidth: 1 };
}

export function primaryButtonBase(
  colors: ThemeColors,
  tokens: ThemeTokens,
  softUi?: boolean
): ViewStyle {
  if (softUi) {
    return neumorphicPrimaryButton(colors, tokens);
  }
  return {
    minHeight: tokens.controls.minHeightButton,
    justifyContent: 'center',
    paddingVertical: tokens.space.md,
    paddingHorizontal: tokens.space.lg,
    borderRadius: tokens.radii.md,
    alignItems: 'center',
    backgroundColor: colors.blue,
  };
}

export function secondaryButtonBase(
  colors: ThemeColors,
  tokens: ThemeTokens,
  softUi?: boolean,
  /** Для Soft UI теней; при отсутствии берётся светлая схема. */
  isDark?: boolean
): ViewStyle {
  return {
    minHeight: tokens.controls.minHeightButton,
    justifyContent: 'center',
    paddingVertical: tokens.space.md,
    paddingHorizontal: tokens.space.lg,
    borderRadius: softUi ? tokens.radii.pill : tokens.radii.md,
    alignItems: 'center',
    borderWidth: softUi ? 0 : 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    ...(softUi ? neumorphicSecondaryButton(colors, tokens, isDark ?? false) : {}),
  };
}

export const primaryButtonText: TextStyle = {
  color: '#fff',
  fontWeight: '800',
  fontSize: 16,
};

export const secondaryButtonText = (colors: ThemeColors): TextStyle => ({
  color: colors.blue,
  fontWeight: '800',
  fontSize: 16,
});
