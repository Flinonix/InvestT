import React from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { usePrefs } from '../context/PrefsContext';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
};

/**
 * Статичный поясняющий текст: показывается только при включённых подсказках в настройках.
 * Для «карточек» с крестиком используйте DismissibleHint / ContextHintBanner.
 */
export function HintsSurfaceText({ children, style }: Props) {
  const { hintsEnabled } = usePrefs();
  if (!hintsEnabled) return null;
  return <Text style={style}>{children}</Text>;
}
