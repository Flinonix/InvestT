import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';

type Props = {
  /**
   * Устарело: раньше скрывали навсегда в AsyncStorage. Сейчас подсказка снова появляется при каждом заходе на экран.
   * Оставлено для совместимости вызовов.
   */
  storageKey?: string;
  /** Смена ключа (например выбранный рынок) снова показывает подсказку */
  resetKey?: string | number;
  children: React.ReactNode;
};

/**
 * Карточка-подсказка: при включённых подсказках в настройках показывается при заходе на экран;
 * после закрытия скрывается до следующего ухода с экрана и возврата (или смены resetKey).
 */
export function DismissibleHint({ resetKey, children }: Props) {
  const { hintsEnabled } = usePrefs();
  const { colors } = useTheme();
  const [visible, setVisible] = useState(true);

  useFocusEffect(
    useCallback(() => {
      if (hintsEnabled) setVisible(true);
      return () => {};
    }, [hintsEnabled])
  );

  useEffect(() => {
    if (hintsEnabled) setVisible(true);
  }, [resetKey, hintsEnabled]);

  const hide = useCallback(() => {
    setVisible(false);
  }, []);

  const styles = StyleSheet.create({
    wrap: {
      marginTop: 8,
      padding: 12,
      paddingRight: 40,
      borderRadius: 10,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      position: 'relative',
    },
    close: {
      position: 'absolute',
      top: 6,
      right: 6,
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeTxt: { color: colors.muted, fontSize: 22, fontWeight: '300', lineHeight: 24 },
  });

  if (!hintsEnabled || !visible) return null;

  return (
    <View style={styles.wrap}>
      <Pressable accessibilityLabel="Скрыть подсказку" style={styles.close} onPress={hide} hitSlop={8}>
        <Text style={styles.closeTxt}>×</Text>
      </Pressable>
      {children}
    </View>
  );
}
