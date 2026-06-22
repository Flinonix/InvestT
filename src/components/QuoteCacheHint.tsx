import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../context/ThemeContext';

type Props =
  | {
      variant: 'portfolio';
      failures: number;
      total: number;
      onPress: () => void;
    }
  | {
      variant: 'market';
      staleCount: number;
      total: number;
      onPress: () => void;
    };

/**
 * Компактная подсказка: часть котировок из кэша (портфель или список рынка).
 */
export function QuoteCacheHint(props: Props) {
  const { colors, tokens } = useTheme();

  if (props.variant === 'portfolio') {
    const { failures, total, onPress } = props;
    if (failures <= 0 || total <= 0) return null;
    return (
      <Pressable
        onPress={onPress}
        style={[
          styles.row,
          {
            backgroundColor: colors.surfaceMuted,
            borderColor: colors.border,
            marginBottom: tokens.space.sm,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`Котировки портфеля частично из кэша, ${failures} из ${total}`}
      >
        <Ionicons name="pulse-outline" size={18} color={colors.blue} />
        <Text style={[styles.text, { color: colors.text }]}>
          Портфель: {failures} из {total} цен из кэша — нажмите для обновления
        </Text>
      </Pressable>
    );
  }

  const { staleCount, total, onPress } = props;
  if (staleCount <= 0 || total <= 0) return null;
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.row,
        {
          backgroundColor: colors.surfaceMuted,
          borderColor: colors.border,
          marginBottom: tokens.space.sm,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`Котировки рынка частично из кэша, ${staleCount} из ${total}`}
    >
      <Ionicons name="timer-outline" size={18} color={colors.muted} />
      <Text style={[styles.text, { color: colors.text }]}>
        По списку: {staleCount} из {total} без свежей цены — потяните или нажмите
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, fontSize: 12, fontWeight: '700', lineHeight: 16 },
});
