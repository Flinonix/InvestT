import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';

type Props = {
  /** Идентификатор для отладки / доступности */
  hintKey: string;
  title: string;
  children: React.ReactNode;
};

/**
 * Баннер с заголовком: при включённых подсказках показывается при каждом заходе на экран, пока пользователь не нажмёт «закрыть».
 */
export function ContextHintBanner({ hintKey, title, children }: Props) {
  const { hintsEnabled } = usePrefs();
  const { colors, tokens } = useTheme();
  const [dismissed, setDismissed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (hintsEnabled) setDismissed(false);
      return () => {};
    }, [hintsEnabled])
  );

  const onDismiss = useCallback(() => {
    setDismissed(true);
  }, []);

  if (!hintsEnabled || dismissed) return null;

  const styles = StyleSheet.create({
    wrap: {
      marginBottom: tokens.space.md,
      padding: tokens.space.md,
      borderRadius: tokens.radii.lg,
      backgroundColor: colors.surfaceMuted,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.sm },
    title: { flex: 1, color: colors.text, fontWeight: '800', fontSize: 15 },
    body: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6 },
  });

  return (
    <View
      style={styles.wrap}
      accessibilityRole="summary"
      accessibilityLabel={`Подсказка: ${title}`}
      testID={hintKey}
    >
      <View style={styles.row}>
        <Ionicons name="information-circle-outline" size={22} color={colors.blue} />
        <Text style={styles.title}>{title}</Text>
        <Pressable onPress={onDismiss} hitSlop={10} accessibilityLabel="Скрыть подсказку">
          <Ionicons name="close" size={22} color={colors.muted} />
        </Pressable>
      </View>
      <Text style={styles.body}>{children}</Text>
    </View>
  );
}
