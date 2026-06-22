import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { createTypography } from '../../theme/typography';

type Props = {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
};

/** Пустое состояние списка / экрана. */
export function EmptyState({ title, subtitle, icon }: Props) {
  const { colors, tokens } = useTheme();
  const typography = useMemo(() => createTypography(colors), [colors]);
  const { space, radii } = tokens;
  return (
    <View
      style={[
        styles.wrap,
        {
          paddingVertical: space.lg,
          paddingHorizontal: space.md,
          backgroundColor: colors.surfaceMuted,
          borderRadius: radii.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.divider,
        },
      ]}
      accessibilityRole="text"
    >
      {icon ? <View style={{ marginBottom: space.sm }}>{icon}</View> : null}
      <Text style={[typography.title, styles.title]}>{title}</Text>
      {subtitle ? (
        <Text style={[typography.bodyMuted, { marginTop: space.xs, textAlign: 'center' }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { textAlign: 'center' },
});
