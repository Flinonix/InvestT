import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { createTypography } from '../../theme/typography';

type Props = {
  message?: string;
};

/** Индикатор загрузки с подписью. */
export function LoadingState({ message = 'Загрузка…' }: Props) {
  const { colors, tokens } = useTheme();
  const typography = useMemo(() => createTypography(colors), [colors]);
  const { space } = tokens;
  return (
    <View style={[styles.wrap, { gap: space.sm, padding: space.lg }]} accessibilityRole="progressbar">
      <ActivityIndicator size="large" color={colors.blue} />
      <Text style={[typography.bodyMuted, styles.msg]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  msg: { textAlign: 'center' },
});
