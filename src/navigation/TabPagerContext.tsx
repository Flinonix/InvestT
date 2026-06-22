import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Animated } from 'react-native';
import type PagerView from 'react-native-pager-view';

export type TabName = 'Finances' | 'Instruments' | 'Wallet' | 'Profile';

export const TAB_NAMES: TabName[] = ['Finances', 'Instruments', 'Wallet', 'Profile'];
export const TAB_LABELS: Record<TabName, string> = {
  Finances: 'Портфель',
  Instruments: 'Рынок',
  Wallet: 'Финансы',
  Profile: 'Профиль',
};

/** Состояние прокрутки нативного главного PagerView (для синхронной подсветки таббара). */
export type MainPagerScroll = { position: number; offset: number };

export interface TabPagerCtx {
  /** Ref на нативный главный PagerView (setPage из navigateTo). */
  mainPagerRef: React.RefObject<PagerView | null>;
  /** Индекс после завершения перехода (onPageSelected / navigateTo). */
  currentIndex: number;
  /**
   * Дробный индекс (position + offset) — обновляется setValue на onPageScroll; капсула интерполирует без setState.
   */
  fractionalTabIndex: Animated.Value;
  /** Дробное положение главного пейджера (для вложенных экранов). */
  mainPagerScroll: MainPagerScroll;
  /**
   * Тот же индекс, что и currentIndex, но обновляется синхронно в navigateTo / sync.
   */
  pagerIndexRef: React.MutableRefObject<number>;
  /** Переключить вкладку (анимация нативная). */
  navigateTo: (index: number) => void;
  navigateToName: (name: TabName) => void;
  /** Синхронизация state после свайпа нативного PagerView (без повторного setPage). */
  syncPageFromPager: (position: number) => void;
  /** Обновление во время onPageScroll главного PagerView. */
  reportMainPagerScroll: (position: number, offset: number) => void;
}

const Ctx = createContext<TabPagerCtx | null>(null);

export function useTabPager(): TabPagerCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useTabPager: TabPagerProvider missing');
  return c;
}

export function TabPagerProvider({
  children,
  initialIndex = 0,
}: {
  children: React.ReactNode;
  /** Стартовая вкладка из route.params.screen (например Profile из дровера). */
  initialIndex?: number;
}) {
  const mainPagerRef = useRef<PagerView | null>(null);
  const clampedInitial = Math.max(0, Math.min(TAB_NAMES.length - 1, initialIndex));
  const [currentIndex, setCurrentIndex] = useState(clampedInitial);
  const fractionalTabIndex = useRef(new Animated.Value(clampedInitial)).current;
  /** Дробная позиция для экрана «Рынок» (отключение влож. скролла при переходе). */
  const [mainPagerScroll, setMainPagerScroll] = useState<MainPagerScroll>({
    position: clampedInitial,
    offset: 0,
  });
  const pagerIndexRef = useRef(clampedInitial);

  const _applyIndex = useCallback((idx: number) => {
    pagerIndexRef.current = idx;
    setCurrentIndex(idx);
  }, []);

  const reportMainPagerScroll = useCallback(
    (position: number, offset: number) => {
      fractionalTabIndex.setValue(position + offset);
      /**
       * Дробная позиция для таббара — всегда на нативном потоке (Animated).
       * React-state для «Рынка» обновляем только при заметном сдвиге или смене «зоны»
       * (вкладка Instruments по центру vs переход), чтобы не дёргать MarketsScreen на каждом кадре
       * и не рассинхронизировать scrollEnabled вложенного скролла.
       */
      setMainPagerScroll((prev) => {
        const fracPrev = prev.position + prev.offset;
        const fracNext = position + offset;
        const zonePrev = Math.abs(fracPrev - 1) < 0.14;
        const zoneNext = Math.abs(fracNext - 1) < 0.14;
        const zoneCrossed = zonePrev !== zoneNext;
        const largeStep = Math.abs(fracNext - fracPrev) >= 0.02;
        if (!zoneCrossed && !largeStep) {
          return prev;
        }
        return { position, offset };
      });
    },
    [fractionalTabIndex]
  );

  const syncPageFromPager = useCallback(
    (position: number) => {
      const clamped = Math.max(0, Math.min(TAB_NAMES.length - 1, Math.round(position)));
      if (pagerIndexRef.current !== clamped) {
        pagerIndexRef.current = clamped;
        setCurrentIndex(clamped);
      }
      fractionalTabIndex.setValue(clamped);
      setMainPagerScroll({ position: clamped, offset: 0 });
    },
    [fractionalTabIndex]
  );

  const navigateTo = useCallback(
    (target: number) => {
      const clamped = Math.max(0, Math.min(TAB_NAMES.length - 1, target));
      if (pagerIndexRef.current === clamped) return;
      _applyIndex(clamped);
      fractionalTabIndex.setValue(clamped);
      setMainPagerScroll({ position: clamped, offset: 0 });
      mainPagerRef.current?.setPage(clamped);
    },
    [_applyIndex, fractionalTabIndex]
  );

  const navigateToName = useCallback(
    (name: TabName) => {
      const idx = TAB_NAMES.indexOf(name);
      if (idx !== -1) navigateTo(idx);
    },
    [navigateTo]
  );

  const value = useMemo(
    () => ({
      mainPagerRef,
      currentIndex,
      fractionalTabIndex,
      mainPagerScroll,
      pagerIndexRef,
      navigateTo,
      navigateToName,
      syncPageFromPager,
      reportMainPagerScroll,
    }),
    [
      currentIndex,
      fractionalTabIndex,
      mainPagerScroll,
      navigateTo,
      navigateToName,
      syncPageFromPager,
      reportMainPagerScroll,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
