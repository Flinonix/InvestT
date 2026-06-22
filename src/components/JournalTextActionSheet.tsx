import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';

export type JournalTextMenuTarget = {
  title: string;
  subtitle?: string;
  body: string;
  sourceLabel: string;
};

type Props = {
  visible: boolean;
  target: JournalTextMenuTarget | null;
  onClose: () => void;
  onAddNote: () => void;
  onAddBoard: () => void;
};

export function JournalTextActionSheet({
  visible,
  target,
  onClose,
  onAddNote,
  onAddBoard,
}: Props) {
  const { colors, modalBackdrop, modalSurface } = useTheme();
  if (!target) return null;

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
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={3}>
            {target.title}
          </Text>
          {target.subtitle ? (
            <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={2}>
              {target.subtitle}
            </Text>
          ) : null}
          <Text style={[styles.hint, { color: colors.muted }]}>{target.sourceLabel}</Text>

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
  title: { fontSize: 18, fontWeight: '900', paddingHorizontal: 18 },
  subtitle: { fontSize: 13, fontWeight: '600', marginTop: 6, paddingHorizontal: 18 },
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
