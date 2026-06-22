import { Platform } from 'react-native';

/** Слабые Android: меньше соседних страниц в PagerView — меньше RAM и фоновых ре-рендеров. */
export const MAIN_TAB_PAGER_OFFSCREEN = Platform.OS === 'android' ? 1 : 2;

/**
 * Общие флаги FlatList на Android: отсечение за пределами экрана и меньшие пакеты обновления.
 * На iOS не подмешиваем — оставляем дефолты RN.
 */
export const androidFlatListPerf =
  Platform.OS === 'android'
    ? {
        removeClippedSubviews: true,
        maxToRenderPerBatch: 8,
        updateCellsBatchingPeriod: 50,
      }
    : {};

/** Длинные прокручиваемые списки: уже «окно» виртуализации (только Android). */
export const androidFlatListWindowPerf =
  Platform.OS === 'android' ? { windowSize: 7, initialNumToRender: 8 } : {};
