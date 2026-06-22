import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Market } from '../types';
import { useTheme } from '../context/ThemeContext';

export type InstrumentMenuTarget = {
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
  description: string;
  /** Подпись экрана для текста заметки */
  sourceLabel: string;
  changePct?: number;
  price?: number;
  /** Если задано вместе с changePct — формат как у теплокарты */
  heatmapTitle?: string;
};

type Props = {
  visible: boolean;
  target: InstrumentMenuTarget | null;
  onClose: () => void;
  onOpenInstrument: () => void;
  onAddNote: () => void;
  onAddBoard: () => void;
};

export function InstrumentActionSheet({
  visible,
  target,
  onClose,
  onOpenInstrument,
  onAddNote,
  onAddBoard,
}: Props) {
  const { colors, modalBackdrop, modalSurface } = useTheme();
  if (!target) return null;

  const sub =
    target.changePct != null && Number.isFinite(target.changePct)
      ? `${target.changePct >= 0 ? '+' : ''}${target.changePct.toFixed(2)}%`
      : undefined;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: modalBackdrop }]} onPress={onClose}>
        <Pressable
          style={[
            styles.card,
            {
              backgroundColor: modalSurface(colors.card),
              borderColor: colors.border,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {target.displaySymbol}
          </Text>
          <Text style={[styles.name, { color: colors.muted }]} numberOfLines={2}>
            {target.name}
          </Text>
          {sub ? (
            <Text style={[styles.pct, { color: target.changePct! >= 0 ? colors.green : colors.red }]}>{sub}</Text>
          ) : null}
          <Text style={[styles.hint, { color: colors.muted }]}>{target.sourceLabel}</Text>

          <Pressable
            style={[styles.row, { borderColor: colors.border }]}
            onPress={onOpenInstrument}
          >
            <Ionicons name="open-outline" size={22} color={colors.text} />
            <Text style={[styles.rowText, { color: colors.text }]}>Открыть карточку</Text>
          </Pressable>
          <Pressable style={[styles.row, { borderColor: colors.border }]} onPress={onAddNote}>
            <Ionicons name="document-text-outline" size={22} color={colors.text} />
            <Text style={[styles.rowText, { color: colors.text }]}>Заметка в ежедневнике</Text>
          </Pressable>
          <Pressable style={[styles.row, { borderColor: colors.border }]} onPress={onAddBoard}>
            <Ionicons name="albums-outline" size={22} color={colors.text} />
            <Text style={[styles.rowText, { color: colors.text }]}>Стикер на доску</Text>
          </Pressable>
          <Pressable style={styles.cancel} onPress={onClose}>
            <Text style={{ color: colors.muted, fontWeight: '700' }}>Отмена</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  card: {
    marginHorizontal: 12,
    marginBottom: 24,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingTop: 18,
  },
  title: { fontSize: 20, fontWeight: '900', paddingHorizontal: 18 },
  name: { fontSize: 14, fontWeight: '600', marginTop: 4, paddingHorizontal: 18 },
  pct: { fontSize: 16, fontWeight: '800', marginTop: 8, paddingHorizontal: 18 },
  hint: { fontSize: 12, fontWeight: '600', marginTop: 8, marginBottom: 8, paddingHorizontal: 18 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowText: { fontSize: 16, fontWeight: '600', flex: 1 },
  cancel: { paddingVertical: 14, alignItems: 'center' },
});
