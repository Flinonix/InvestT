import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { usePrefs } from '../../context/PrefsContext';
import { useTheme } from '../../context/ThemeContext';
import { softElevation } from '../../theme/elevation';
import { softUiSelectionHaptic } from '../../utils/softUiHaptics';

export type SegmentedItem = {
  key: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  accessibilityLabel?: string;
};

type Props = {
  items: SegmentedItem[];
  value: string;
  onChange: (key: string) => void;
  /** Акцент для иконки / заливки выбранного сегмента */
  accentColor?: string;
  /** Выбранный сегмент — сплошная заливка акцентом и белый текст */
  filledAccent?: boolean;
  /** Узкие ячейки (например переключатель валюты) */
  compact?: boolean;
  /** Горизонтальный скролл, ячейки фиксированной ширины */
  scrollable?: boolean;
  style?: ViewStyle;
};

/**
 * Верхний сегментированный переключатель: трек с «карточными» выбранными ячейками или заливка акцентом.
 */
export function SegmentedControl({
  items,
  value,
  onChange,
  accentColor,
  filledAccent = false,
  compact = false,
  scrollable = false,
  style,
}: Props) {
  const { colors, isDark, tokens, softUi } = useTheme();
  const { softUiIntensity, reduceMotion } = usePrefs();
  const accent = accentColor ?? colors.blue;

  const trackStyle = useMemo(
    (): ViewStyle => ({
      flexDirection: 'row',
      alignItems: 'stretch',
      borderRadius: compact ? tokens.radii.md : tokens.radii.lg,
      padding: compact ? 3 : 4,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
    }),
    [colors.border, colors.surfaceMuted, compact, tokens.radii.lg, tokens.radii.md]
  );

  const renderCell = (item: SegmentedItem) => {
    const selected = value === item.key;
    return (
      <Pressable
        key={item.key}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={item.accessibilityLabel ?? item.label}
        onPress={() => {
          if (item.key === value) return;
          softUiSelectionHaptic({ softUi, intensity: softUiIntensity, reduceMotion });
          onChange(item.key);
        }}
        style={({ pressed }) => [
          styles.cell,
          compact ? styles.cellCompact : styles.cellNormal,
          scrollable && styles.cellScroll,
          selected &&
            (filledAccent
              ? {
                  backgroundColor: accent,
                  borderRadius: compact ? tokens.radii.sm : tokens.radii.md,
                }
              : {
                  backgroundColor: colors.card,
                  borderRadius: compact ? tokens.radii.sm : tokens.radii.md,
                  ...(softUi ? {} : softElevation(isDark)),
                }),
          !selected && pressed && { opacity: 0.88 },
        ]}
      >
        {item.icon ? (
          <Ionicons
            name={item.icon}
            size={compact ? 15 : 17}
            color={selected ? (filledAccent ? '#fff' : accent) : colors.muted}
            style={item.label ? { marginRight: 6 } : undefined}
          />
        ) : null}
        <Text
          numberOfLines={1}
          style={[
            styles.label,
            { fontSize: compact ? 12 : 13 },
            {
              color: selected ? (filledAccent ? '#fff' : colors.text) : colors.muted,
              fontWeight: selected ? '800' : '600',
            },
          ]}
        >
          {item.label}
        </Text>
      </Pressable>
    );
  };

  const row = <View style={[styles.row, scrollable && styles.rowScroll]}>{items.map(renderCell)}</View>;

  if (scrollable) {
    return (
      <View style={style}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollInner}
          keyboardShouldPersistTaps="handled"
        >
          <View style={trackStyle}>{items.map(renderCell)}</View>
        </ScrollView>
      </View>
    );
  }

  return <View style={[trackStyle, style]}>{row}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch', flex: 1 },
  rowScroll: { flex: undefined },
  scrollInner: { flexGrow: 1 },
  cell: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  cellNormal: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    paddingVertical: 10,
  },
  cellCompact: {
    minWidth: 40,
    minHeight: 34,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  cellScroll: {
    flex: 0,
    minWidth: 76,
    paddingHorizontal: 10,
  },
  label: {
    letterSpacing: 0.15,
    textAlign: 'center',
  },
});
