import type { BlurViewProps } from 'expo-blur';
import { Platform } from 'react-native';

/** Размытие подложки прозрачного бокового меню (Android: нативный blur на SDK 31+). */
export function drawerBlurAndroidProps(): Pick<BlurViewProps, 'blurMethod' | 'blurReductionFactor'> {
  if (Platform.OS !== 'android') return {};
  return {
    blurMethod: 'dimezisBlurViewSdk31Plus',
    blurReductionFactor: 3,
  };
}

export function drawerMaterialTint(isDark: boolean): NonNullable<BlurViewProps['tint']> {
  if (Platform.OS === 'ios') {
    return isDark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight';
  }
  return isDark ? 'dark' : 'light';
}

export function drawerBlurIntensity(): number {
  const base = Platform.OS === 'ios' ? 72 : 56;
  return base + 12;
}

export function drawerTintOverlay(isDark: boolean): string {
  return isDark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.48)';
}
