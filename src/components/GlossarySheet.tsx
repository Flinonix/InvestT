import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GLOSSARY_ENTRIES, glossaryWebSearchUrl } from '../constants/glossary';
import { useTheme } from '../context/ThemeContext';
import { cardBase } from '../theme/viewStyles';

type Props = {
  visible: boolean;
  onClose: () => void;
};

export function GlossarySheet({ visible, onClose }: Props) {
  const { colors, isDark, tokens, softUi, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const close = () => {
    setQ('');
    onClose();
  };

  const styles = useMemo(
    () =>
      StyleSheet.create({
        backdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        sheet: {
          ...cardBase(colors, isDark, tokens, softUi),
          maxHeight: '88%',
          borderTopLeftRadius: 18,
          borderTopRightRadius: 18,
          paddingTop: 12,
          paddingHorizontal: 16,
          paddingBottom: insets.bottom + 12,
          backgroundColor: modalSurface(colors.bg),
        },
        head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
        title: { color: colors.text, fontSize: 18, fontWeight: '800' },
        input: {
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 12,
          paddingHorizontal: 12,
          paddingVertical: 10,
          color: colors.text,
          backgroundColor: colors.card,
          fontSize: 16,
          marginBottom: 12,
        },
        row: {
          paddingVertical: 12,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        term: { color: colors.text, fontWeight: '800', fontSize: 15 },
        text: { color: colors.muted, marginTop: 6, fontSize: 14, lineHeight: 20 },
        empty: { color: colors.muted, textAlign: 'center', paddingVertical: 24 },
        webChip: {
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: 6,
          marginTop: 10,
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderRadius: 10,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.blue,
          backgroundColor: `${colors.blue}12`,
        },
        webChipText: { color: colors.blue, fontSize: 13, fontWeight: '700' },
        listHint: { color: colors.muted, fontSize: 12, marginBottom: 8, lineHeight: 17 },
      }),
    [colors, isDark, insets.bottom, tokens, softUi, modalBackdrop, modalSurface]
  );

  const qn = q.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!qn) return GLOSSARY_ENTRIES;
    return GLOSSARY_ENTRIES.filter(
      (e) => e.term.toLowerCase().includes(qn) || e.text.toLowerCase().includes(qn)
    );
  }, [qn]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.head}>
            <Text style={styles.title}>Глоссарий</Text>
            <Pressable onPress={close} hitSlop={10} accessibilityLabel="Закрыть">
              <Ionicons name="close" size={28} color={colors.muted} />
            </Pressable>
          </View>
          <TextInput
            style={styles.input}
            placeholder="Поиск по термину…"
            placeholderTextColor={colors.muted}
            value={q}
            onChangeText={setQ}
            autoCorrect={false}
          />
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.term}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <Text style={styles.listHint}>
                У части терминов есть кнопка «В интернете» — откроется поиск (DuckDuckGo); материалы сторонних сайтов не являются
                частью InvestT.
              </Text>
            }
            renderItem={({ item }) => (
              <View style={styles.row}>
                <Text style={styles.term}>{item.term}</Text>
                <Text style={styles.text}>{item.text}</Text>
                {item.webSearchQuery ? (
                  <Pressable
                    style={styles.webChip}
                    onPress={() => void Linking.openURL(glossaryWebSearchUrl(item.webSearchQuery!))}
                    accessibilityRole="link"
                    accessibilityLabel={`Искать в интернете: ${item.term}`}
                    accessibilityHint="Открывает браузер с поисковой системой"
                  >
                    <Ionicons name="globe-outline" size={18} color={colors.blue} />
                    <Text style={styles.webChipText}>В интернете</Text>
                  </Pressable>
                ) : null}
              </View>
            )}
            ListEmptyComponent={<Text style={styles.empty}>Ничего не найдено</Text>}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}
