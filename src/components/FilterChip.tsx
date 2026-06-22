import React, { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { softElevation } from '../theme/elevation';

export type FilterChipVariant =
  | /** как на экране «Статистика» (периоды) */ 'segment'
  | /** скругление pill, как в «Анализе» */ 'pill'
  | /** как сегменты стиля/риска на «Стратегии»: фон `text` при выборе */ 'segmentInvert';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  variant?: FilterChipVariant;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  /** Для длинных подписей (например уровень риска) */
  numberOfLines?: number;
};

/**
 * Единый чип для фильтров/периодов на аналитических экранах.
 */
export function FilterChip({
  label,
  selected,
  onPress,
  variant = 'segment',
  style,
  accessibilityLabel,
  numberOfLines,
}: Props) {
  const { colors, isDark, tokens, softUi } = useTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        baseSegment: {
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.radii.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
          minHeight: 36,
          justifyContent: 'center',
        },
        onSegment: {
          backgroundColor: colors.card,
          borderColor: colors.blue,
          ...softElevation(isDark),
        },
        basePill: {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: 999,
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          backgroundColor: colors.card,
          minHeight: 36,
          justifyContent: 'center',
          ...softElevation(isDark),
        },
        onPill: {
          borderColor: colors.blue,
          backgroundColor: `${colors.blue}22`,
        },
        baseSegmentInvert: {
          paddingHorizontal: tokens.space.lg,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.space.xl,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
          justifyContent: 'center',
        },
        onSegmentInvert: {
          backgroundColor: colors.text,
          borderColor: colors.text,
        },
        textSegment: { color: colors.muted, fontSize: 12, fontWeight: '700' },
        textSegmentOn: { color: colors.text, fontWeight: '800' },
        textPill: { color: colors.muted, fontSize: 12, fontWeight: '700' },
        textPillOn: { color: colors.blue, fontWeight: '700' },
        textSegmentInvert: { color: colors.text, fontSize: 13, fontWeight: '700' },
        textSegmentInvertOn: { color: colors.bg },
      }),
    [colors, isDark, tokens, softUi]
  );

  const ripple =
    Platform.OS === 'android'
      ? { color: `${colors.blue}33`, borderless: false, foreground: true }
      : undefined;

  if (variant === 'pill') {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={accessibilityLabel ?? label}
        android_ripple={ripple}
        style={[styles.basePill, selected && styles.onPill, style]}
      >
        <Text style={[styles.textPill, selected && styles.textPillOn]}>{label}</Text>
      </Pressable>
    );
  }

  if (variant === 'segmentInvert') {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={accessibilityLabel ?? label}
        android_ripple={ripple}
        style={[styles.baseSegmentInvert, selected && styles.onSegmentInvert, style]}
      >
        <Text
          style={[styles.textSegmentInvert, selected && styles.textSegmentInvertOn]}
          numberOfLines={numberOfLines}
        >
          {label}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      android_ripple={ripple}
      style={[styles.baseSegment, selected && styles.onSegment, style]}
    >
      <Text style={[styles.textSegment, selected && styles.textSegmentOn]}>{label}</Text>
    </Pressable>
  );
}
