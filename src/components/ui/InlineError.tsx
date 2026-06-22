import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { createTypography } from '../../theme/typography';

type Props = {
  message: string;
};

/** Сообщение об ошибке (inline). */
export function InlineError({ message }: Props) {
  const { colors, tokens } = useTheme();
  const typography = useMemo(() => createTypography(colors), [colors]);
  const { space, radii } = tokens;
  return (
    <View
      style={[
        styles.wrap,
        {
          padding: space.sm,
          borderRadius: radii.sm,
          backgroundColor: colors.dangerMuted,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
      ]}
      accessibilityRole="alert"
    >
      <Text style={[typography.bodySmall, { color: colors.red }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
  },
});
