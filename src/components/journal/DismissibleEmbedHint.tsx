import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dismissEmbedGestureHint, loadDismissedEmbedGestureHints } from '../../journal/embedGestureHintsStorage';

type Colors = {
  muted: string;
  border: string;
  blue: string;
};

type Props = {
  /** Уникальный ключ для AsyncStorage. */
  hintId: string;
  /** Показывать только когда true (например, свёрнутый стикер). */
  visible: boolean;
  text: string;
  colors: Colors;
  /** Отступ сверху от контента. */
  marginTop?: number;
};

/**
 * Подсказка по жестам на вложениях / блоках доски: можно закрыть крестиком, запоминается.
 */
export function DismissibleEmbedHint({ hintId, visible, text, colors, marginTop = 6 }: Props) {
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const s = await loadDismissedEmbedGestureHints();
      if (!cancelled) {
        setDismissed(s.has(hintId));
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hintId]);

  const onDismiss = useCallback(() => {
    setDismissed(true);
    void dismissEmbedGestureHint(hintId);
  }, [hintId]);

  if (!visible || !ready || dismissed || !text.trim()) return null;

  return (
    <View
      style={[
        styles.wrap,
        {
          marginTop,
          backgroundColor: `${colors.border}14`,
          borderColor: `${colors.blue}44`,
        },
      ]}
    >
      <Text style={[styles.text, { color: colors.muted }]}>{text}</Text>
      <Pressable
        onPress={onDismiss}
        hitSlop={8}
        accessibilityLabel="Скрыть подсказку"
        style={styles.close}
      >
        <Ionicons name="close-circle" size={20} color={colors.muted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 8,
    paddingLeft: 10,
    paddingRight: 32,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  text: {
    flex: 1,
    fontSize: 10,
    lineHeight: 14,
  },
  close: {
    position: 'absolute',
    top: 4,
    right: 4,
  },
});
