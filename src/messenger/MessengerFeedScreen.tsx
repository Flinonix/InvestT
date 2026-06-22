import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { SoftSurface } from '../components/ui/SoftSurface';
import { cardBase } from '../theme/viewStyles';
import { messengerPalette } from './messengerPalette';

export function MessengerFeedScreen() {
  const { isDark, softUi, colors, tokens } = useTheme();
  const pal = useMemo(() => messengerPalette(isDark), [isDark]);
  const cardStyle = useMemo(() => cardBase(colors, isDark, tokens, softUi), [colors, isDark, tokens, softUi]);
  const bg = softUi ? colors.bg : pal.listBg;
  const titleC = softUi ? colors.text : pal.title;
  const bodyC = softUi ? colors.muted : pal.subtitle;

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: bg }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {softUi ? (
        <SoftSurface variant="card" style={[styles.card, cardStyle]}>
          <Text style={[styles.title, { color: titleC }]}>Лента</Text>
          <Text style={[styles.body, { color: bodyC }]}>
            Здесь будет социальная лента: посты, реакции, подписки. Пока раздел-заглушка — свайпните к «Чаты» или
            «Люди».
          </Text>
        </SoftSurface>
      ) : (
        <>
          <Text style={[styles.title, { color: titleC }]}>Лента</Text>
          <Text style={[styles.body, { color: bodyC }]}>
            Здесь будет социальная лента: посты, реакции, подписки. Пока раздел-заглушка — свайпните к «Чаты» или
            «Люди».
          </Text>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 20, paddingBottom: 32 },
  card: { padding: 18 },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 10 },
  body: { fontSize: 16, lineHeight: 24 },
});
