import * as Haptics from 'expo-haptics';
import type { SoftUiIntensity } from '../theme/tokens';

/**
 * Лёгкий тактильный отклик для элементов Soft UI: только в режиме «Контрастный» и без «Уменьшить анимации».
 */
export function softUiSelectionHaptic(opts: {
  softUi: boolean;
  intensity: SoftUiIntensity;
  reduceMotion: boolean;
}): void {
  if (!opts.softUi || opts.intensity !== 'strong' || opts.reduceMotion) return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}
