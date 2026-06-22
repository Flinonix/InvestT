import React, { useCallback, useMemo } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { usePrefs } from '../../context/PrefsContext';
import { useTheme } from '../../context/ThemeContext';
import { neumorphicInsetSurface, neumorphicRaised, neumorphicRaisedRow } from '../../theme/softUi';
import { softUiSelectionHaptic } from '../../utils/softUiHaptics';
import { cardBase, raisedRow } from '../../theme/viewStyles';
import { NeomorphShadow } from './NeomorphShadow';

type Variant = 'card' | 'row';

export type SoftSurfaceProps = {
  variant: Variant;
  /** Без внешней SVG-тени (только подложка). */
  flat?: boolean;
  /** Поднятая поверхность или вдавленная (в основном для Soft UI). */
  appearance?: 'elevated' | 'inset';
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  /** По умолчанию `View`; для кнопок-строк: `Pressable`. */
  as?: typeof View | typeof Pressable;
  /** С `as={Pressable}`: лёгкий отклик и haptics (учитывает «Уменьшить анимации»). */
  interactive?: boolean;
} & Record<string, unknown>;

/**
 * Карточка / строка: при Soft UI — внешняя тень через NeomorphShadow (если не `flat` и `elevated`).
 * Иначе — обычный View/Pressable с cardBase / raisedRow.
 */
export function SoftSurface({
  variant,
  flat,
  appearance = 'elevated',
  style,
  children,
  as: Comp = View,
  interactive = false,
  ...rest
}: SoftSurfaceProps) {
  const { colors, isDark, tokens, softUi } = useTheme();
  const { reduceMotion, softUiIntensity } = usePrefs();

  const base = useMemo(() => {
    if (softUi && appearance === 'inset') {
      return neumorphicInsetSurface(variant, colors, isDark, tokens);
    }
    if (!softUi && appearance === 'inset') {
      return {
        backgroundColor: colors.surfaceMuted,
        borderRadius: variant === 'card' ? tokens.radii.card : tokens.radii.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
      };
    }
    if (flat) {
      if (softUi) {
        return variant === 'card'
          ? neumorphicRaised(colors, isDark, tokens, true)
          : neumorphicRaisedRow(colors, isDark, tokens, true);
      }
      return variant === 'card'
        ? {
            backgroundColor: colors.card,
            borderRadius: tokens.radii.card,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
          }
        : {
            backgroundColor: colors.card,
            borderRadius: tokens.radii.lg,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
          };
    }
    return variant === 'card'
      ? cardBase(colors, isDark, tokens, softUi, true)
      : raisedRow(colors, isDark, tokens, softUi, true);
  }, [flat, variant, colors, isDark, tokens, softUi, appearance]);

  const useOuterNeomorph = Boolean(softUi && !flat && appearance === 'elevated');

  const restOnPressIn = (rest as { onPressIn?: (e: GestureResponderEvent) => void }).onPressIn;

  const onPressInMerged = useCallback(
    (e: GestureResponderEvent) => {
      if (interactive && Comp === Pressable) {
        softUiSelectionHaptic({ softUi, intensity: softUiIntensity, reduceMotion });
      }
      restOnPressIn?.(e);
    },
    [interactive, Comp, reduceMotion, restOnPressIn]
  );

  const pressStyle = useCallback(
    (state: PressableStateCallbackType) => {
      const pressed = state.pressed;
      const feedback: ViewStyle =
        interactive && Comp === Pressable
          ? reduceMotion
            ? { opacity: pressed ? 0.88 : 1 }
            : { opacity: pressed ? 0.92 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] }
          : {};
      return [base, style, feedback];
    },
    [interactive, Comp, reduceMotion, base, style]
  );

  const staticStyle = useMemo(() => [base, style], [base, style]);
  const resolvedStyle = interactive && Comp === Pressable ? pressStyle : staticStyle;
  const pressableExtras = Comp === Pressable ? { onPressIn: onPressInMerged } : {};

  if (!softUi) {
    return (
      <Comp {...rest} style={resolvedStyle} {...pressableExtras}>
        {children}
      </Comp>
    );
  }

  if (!useOuterNeomorph) {
    return (
      <Comp {...rest} style={resolvedStyle} {...pressableExtras}>
        {children}
      </Comp>
    );
  }

  return (
    <NeomorphShadow variant={variant} isDark={isDark} tokens={tokens}>
      <Comp {...rest} style={resolvedStyle} {...pressableExtras}>
        {children}
      </Comp>
    </NeomorphShadow>
  );
}
