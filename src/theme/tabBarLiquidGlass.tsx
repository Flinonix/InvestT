import { BlurView } from 'expo-blur';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { drawerBlurAndroidProps, drawerMaterialTint } from './drawerPanelBlur';

type Props = {
  isDark: boolean;
  /** Слабее эффект при «Уменьшить анимации». */
  reduceMotion?: boolean;
};

/**
 * Подложка «жидкого стекла» под плавающий таббар (размытие контента под капсулой).
 * На веб не рендерится.
 */
export function TabBarLiquidGlassLayers({ isDark, reduceMotion }: Props) {
  if (Platform.OS === 'web') return null;
  const tint = drawerMaterialTint(isDark);
  const intensity = Math.round(
    (Platform.OS === 'ios' ? 92 : 58) * (reduceMotion ? 0.72 : 1)
  );
  const overlay = isDark ? 'rgba(14, 16, 22, 0.38)' : 'rgba(255, 255, 255, 0.5)';

  return (
    <>
      <BlurView
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        intensity={intensity}
        tint={tint}
        {...drawerBlurAndroidProps()}
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: overlay }]} />
    </>
  );
}
