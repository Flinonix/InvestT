import { useCallback } from 'react';
import type { GestureResponderEvent, PanResponderCallbacks, PanResponderGestureState } from 'react-native';
import { PanResponder } from 'react-native';

/**
 * Создаёт PanResponder для горизонтальных свайпов, которые меняют вкладку.
 *
 * @param onSwipeLeft  вызывается при свайпе влево (достаточная скорость/расстояние)
 * @param onSwipeRight вызывается при свайпе вправо
 * @param options
 *   minDx      минимальное смещение по X (px), default 40
 *   minVx      минимальная скорость по X (px/ms), default 0.3
 *   maxDy      максимальное смещение по Y (px) — при большем вертикальном движении не активируется, default 60
 */
export function useSwipeToTab(
  onSwipeLeft: (() => void) | null,
  onSwipeRight: (() => void) | null,
  options?: { minDx?: number; minVx?: number; maxDy?: number }
) {
  const { minDx = 40, minVx = 0.28, maxDy = 70 } = options ?? {};

  const onMoveShouldSetPanResponder = useCallback(
    (_: GestureResponderEvent, gs: PanResponderGestureState) =>
      Math.abs(gs.dx) > 10 && Math.abs(gs.dx) > Math.abs(gs.dy),
    []
  );

  const onPanResponderRelease = useCallback(
    (_: GestureResponderEvent, gs: PanResponderGestureState) => {
      if (Math.abs(gs.dy) > maxDy) return;
      const absX = Math.abs(gs.dx);
      const absVx = Math.abs(gs.vx);
      const isSignificant = absX >= minDx || absVx >= minVx;
      if (!isSignificant) return;

      if (gs.dx < 0 && onSwipeLeft) {
        onSwipeLeft();
      } else if (gs.dx > 0 && onSwipeRight) {
        onSwipeRight();
      }
    },
    [onSwipeLeft, onSwipeRight, minDx, minVx, maxDy]
  );

  const panResponder = PanResponder.create({
    onMoveShouldSetPanResponder,
    onMoveShouldSetPanResponderCapture: onMoveShouldSetPanResponder,
    onPanResponderRelease,
    onPanResponderTerminate: onPanResponderRelease,
  } as PanResponderCallbacks);

  return panResponder.panHandlers;
}
