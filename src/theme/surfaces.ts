import type { ViewStyle } from 'react-native';

/** Скругление плавающей капсулы нижнего таббара. */
/** Сильное скругление капсулы (как нижняя панель в Telegram). */
export const FLOATING_TAB_BAR_RADIUS = 30;

/**
 * Нижняя панель табов — без тени и elevation, иначе на Android видна «подложка» под капсулой.
 */
export function floatingTabBarShadow(): ViewStyle {
  return {
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  };
}

/** FAB — заметная, но не грубая тень. */
export function fabShadowStyle(): ViewStyle {
  return {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 5,
  };
}

/** Пилюли (верхние табы «Рынка», фильтры кошелька). */
export function pillControlShadow(): ViewStyle {
  return {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 6,
    elevation: 2,
  };
}
