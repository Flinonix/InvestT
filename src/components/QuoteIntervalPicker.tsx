import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { QUOTE_CHANGE_INTERVAL_OPTIONS } from '../utils/quoteTrend';

type Props = {
  compact?: boolean;
  /** Чипы в ряд или одна кнопка с выпадающим списком (как «Продукт» на рынке). */
  variant?: 'chips' | 'dropdown';
  /** На всю ширину контейнера (крупнее кнопка выбора периода). */
  wide?: boolean;
};

export function QuoteIntervalPicker({ compact, variant = 'chips', wide }: Props) {
  const { colors, modalBackdrop: scrim, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();
  const { quoteChangeIntervalMinutes, setQuoteChangeIntervalMinutes } = usePrefs();
  const [open, setOpen] = useState(false);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          marginBottom: compact ? 8 : 10,
          ...(wide ? { alignSelf: 'stretch', width: '100%' } : {}),
        },
        label: {
          color: colors.muted,
          fontSize: wide ? 13 : compact ? 11 : 12,
          fontWeight: '700',
          marginBottom: wide ? 6 : 6,
        },
        row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 8 },
        chip: {
          paddingHorizontal: 12,
          paddingVertical: compact ? 6 : 8,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        chipOn: { borderColor: colors.blue, backgroundColor: colors.card },
        chipText: { color: colors.muted, fontSize: compact ? 12 : 13, fontWeight: '800' },
        chipTextOn: { color: colors.text },
        dropBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: wide ? 18 : 14,
          paddingVertical: wide ? 12 : 12,
          borderRadius: wide ? 12 : 12,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          ...(wide ? { alignSelf: 'stretch', width: '100%' } : {}),
        },
        dropBtnText: {
          color: colors.text,
          fontSize: wide ? 16 : compact ? 14 : 15,
          fontWeight: '800',
          flex: 1,
        },
        modalBackdrop: {
          flex: 1,
          backgroundColor: scrim,
          justifyContent: 'flex-end',
        },
        modalSheet: {
          backgroundColor: modalSurface(colors.card),
          borderTopLeftRadius: 16,
          borderTopRightRadius: 16,
          paddingHorizontal: 16,
          paddingTop: 12,
          maxHeight: '72%',
          borderWidth: 1,
          borderColor: colors.border,
          width: '100%',
        },
        modalTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: 8 },
        modalItem: {
          paddingVertical: 14,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
        modalItemText: { color: colors.text, fontSize: 16, fontWeight: '700' },
      }),
    [colors, compact, wide, scrim, modalSurface]
  );

  const currentLabel =
    QUOTE_CHANGE_INTERVAL_OPTIONS.find((o) => o.value === quoteChangeIntervalMinutes)?.label ?? '';

  if (variant === 'dropdown') {
    return (
      <View style={styles.wrap}>
        <Text style={styles.label}>Динамика цены (▲▼) за период</Text>
        <Pressable
          style={styles.dropBtn}
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Выбор периода динамики цены"
        >
          <Text style={styles.dropBtnText}>{currentLabel}</Text>
          <Ionicons name="chevron-down" size={20} color={colors.blue} />
        </Pressable>
        <Modal
          visible={open}
          transparent
          animationType="slide"
          onRequestClose={() => setOpen(false)}
          statusBarTranslucent
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setOpen(false)}>
            <Pressable
              style={[styles.modalSheet, { paddingBottom: 16 + insets.bottom }]}
              onPress={(e) => e.stopPropagation()}
            >
              <Text style={styles.modalTitle}>Период для ▲▼</Text>
              <FlatList
                data={QUOTE_CHANGE_INTERVAL_OPTIONS}
                keyExtractor={(o) => String(o.value)}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item: o }) => {
                  const on = quoteChangeIntervalMinutes === o.value;
                  return (
                    <Pressable
                      style={styles.modalItem}
                      onPress={() => {
                        setQuoteChangeIntervalMinutes(o.value);
                        setOpen(false);
                      }}
                    >
                      <Text style={styles.modalItemText}>{o.label}</Text>
                      {on ? <Ionicons name="checkmark" size={22} color={colors.blue} /> : null}
                    </Pressable>
                  );
                }}
              />
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Динамика цены (▲▼) за период</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {QUOTE_CHANGE_INTERVAL_OPTIONS.map((o) => {
          const on = quoteChangeIntervalMinutes === o.value;
          return (
            <Pressable
              key={o.value}
              style={[styles.chip, on && styles.chipOn]}
              onPress={() => setQuoteChangeIntervalMinutes(o.value)}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
