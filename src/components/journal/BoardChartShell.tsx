import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent, PanResponder, Text, View, type GestureResponderEvent } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import type { BoardEdgeDragOffsetPayload, BoardXYChart } from '../../journal/journalTypes';
import { BoardPinAndBellCorner } from './BoardPinAndBellCorner';
import { PinStampAnimation } from './PinStampAnimation';
import { StickyHoldTraceOverlay } from './StickyHoldTraceOverlay';

const HOLD_MOVE_PX = 14;
const CHART_CORNER_RX = 12;
const EDGE = 52;
const STEP = 9;

export type BoardChartShellZoomRef = {
  nudgePan: (dx: number, dy: number) => void;
  getScale: () => number;
};

export type BoardChartShellViewportRef = {
  pageX: number;
  pageY: number;
  width: number;
  height: number;
};

type Props = {
  chart: BoardXYChart;
  colors: {
    text: string;
    muted: string;
    border: string;
    card: string;
  };
  holdTraceColor: string;
  onMove: (id: string, x: number, y: number) => void;
  dragOriginX?: number;
  dragOriginY?: number;
  onDragActive: (active: boolean) => void;
  onOpenActions: (chart: BoardXYChart) => void;
  holdDurationMs?: number;
  boardZoomRef?: React.RefObject<BoardChartShellZoomRef | null>;
  boardViewportRef?: React.MutableRefObject<BoardChartShellViewportRef | null>;
  pinAnimation?: 'in' | 'out' | null;
  onPinAnimationFinished?: () => void;
  /** На графике на холсте есть напоминание. */
  hasEventReminder?: boolean;
  /** Этот график сейчас перетаскивают. */
  isDragHighlighted?: boolean;
  boardSimplified?: boolean;
  /** Режим связей: тап по графику выбирает конец связи. */
  linkActive?: boolean;
  /** Этот график выбран первым в режиме связей. */
  isLinkSource?: boolean;
  onLinkTap?: () => void;
  /** Смещение при перетаскивании (линии связей на холсте). */
  onBoardDragOffsetChange?: (payload: BoardEdgeDragOffsetPayload) => void;
  /** Подсветка приёмника при перетаскивании — слияние в папку (как у стикера). */
  isMergeHoverTarget?: boolean;
  isMergeDragSource?: boolean;
  children: React.ReactNode;
};

export function BoardChartShell({
  chart,
  colors,
  holdTraceColor,
  onMove,
  onDragActive,
  onOpenActions,
  holdDurationMs = 540,
  boardZoomRef,
  boardViewportRef,
  pinAnimation = null,
  onPinAnimationFinished,
  hasEventReminder = false,
  isDragHighlighted = false,
  boardSimplified = false,
  linkActive = false,
  isLinkSource = false,
  onLinkTap,
  onBoardDragOffsetChange,
  isMergeHoverTarget = false,
  isMergeDragSource = false,
  children,
  dragOriginX,
  dragOriginY,
}: Props) {
  const posRef = useRef({ x: dragOriginX ?? chart.x, y: dragOriginY ?? chart.y });
  posRef.current = { x: dragOriginX ?? chart.x, y: dragOriginY ?? chart.y };
  const chartLatestRef = useRef(chart);
  chartLatestRef.current = chart;
  const holdSucceededRef = useRef(false);
  const holdProgress = useRef(new Animated.Value(0)).current;
  const holdAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  const handleDragOrigin = useRef({ x: 0, y: 0 });
  const handlePointerStart = useRef({ x: 0, y: 0 });
  const handleBoardEdgeComp = useRef({ x: 0, y: 0 });
  const handleMoved = useRef(false);
  const lastGesture = useRef({ dx: 0, dy: 0 });

  const dragTx = useSharedValue(0);
  const dragTy = useSharedValue(0);

  const outerDragStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dragTx.value }, { translateY: dragTy.value }],
  }));

  const cancelHoldAnim = useCallback(() => {
    holdAnimRef.current?.stop();
    holdAnimRef.current = null;
    holdProgress.stopAnimation();
    holdProgress.setValue(0);
  }, [holdProgress]);

  const startHoldAnim = useCallback(() => {
    cancelHoldAnim();
    holdSucceededRef.current = false;
    holdProgress.setValue(0);
    const anim = Animated.timing(holdProgress, {
      toValue: 1,
      duration: holdDurationMs,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    });
    holdAnimRef.current = anim;
    anim.start(({ finished }) => {
      holdAnimRef.current = null;
      if (!finished) return;
      holdSucceededRef.current = true;
      void Haptics.impactAsync(
        boardSimplified ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium
      );
      onOpenActions(chartLatestRef.current);
      holdProgress.setValue(0);
    });
  }, [boardSimplified, cancelHoldAnim, holdDurationMs, holdProgress, onOpenActions]);

  useEffect(() => () => cancelHoldAnim(), [cancelHoldAnim]);

  const headerHoldPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          onBoardDragOffsetChange?.(null);
          if (!chartLatestRef.current.pinned) onDragActive(true);
          startHoldAnim();
        },
        onPanResponderMove: (_evt: GestureResponderEvent, g) => {
          if (Math.abs(g.dx) > HOLD_MOVE_PX || Math.abs(g.dy) > HOLD_MOVE_PX) {
            cancelHoldAnim();
          }
        },
        onPanResponderRelease: () => {
          const opened = holdSucceededRef.current;
          cancelHoldAnim();
          holdSucceededRef.current = false;
          onDragActive(false);
          if (opened) return;
          if (linkActive && onLinkTap) {
            onLinkTap();
            onBoardDragOffsetChange?.(null);
            return;
          }
        },
        onPanResponderTerminate: () => {
          cancelHoldAnim();
          holdSucceededRef.current = false;
          onDragActive(false);
        },
      }),
    [cancelHoldAnim, onDragActive, startHoldAnim, linkActive, onLinkTap, onBoardDragOffsetChange]
  );

  const dragHandlePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !chartLatestRef.current.pinned,
        onMoveShouldSetPanResponder: () => !chartLatestRef.current.pinned,
        onPanResponderGrant: (evt: GestureResponderEvent) => {
          if (chartLatestRef.current.pinned) return;
          onBoardDragOffsetChange?.(null);
          handleMoved.current = false;
          lastGesture.current = { dx: 0, dy: 0 };
          handleBoardEdgeComp.current = { x: 0, y: 0 };
          handlePointerStart.current = { x: evt.nativeEvent.pageX, y: evt.nativeEvent.pageY };
          dragTx.value = 0;
          dragTy.value = 0;
          handleDragOrigin.current = { ...posRef.current };
          onDragActive(true);
        },
        onPanResponderMove: (evt: GestureResponderEvent, g) => {
          if (chartLatestRef.current.pinned) return;
          const rawDx = evt.nativeEvent.pageX - handlePointerStart.current.x;
          const rawDy = evt.nativeEvent.pageY - handlePointerStart.current.y;
          lastGesture.current = { dx: rawDx, dy: rawDy };
          if (Math.abs(rawDx) > HOLD_MOVE_PX || Math.abs(rawDy) > HOLD_MOVE_PX) {
            handleMoved.current = true;
          }
          if (handleMoved.current) {
            const vp = boardViewportRef?.current;
            const zoom = boardZoomRef?.current;
            if (vp && zoom) {
              const nx = evt.nativeEvent.pageX;
              const ny = evt.nativeEvent.pageY;
              const s = Math.max(0.35, zoom.getScale?.() ?? 1);
              if (ny < vp.pageY + EDGE) {
                zoom.nudgePan(0, STEP);
                handleBoardEdgeComp.current.y -= STEP / s;
              } else if (ny > vp.pageY + vp.height - EDGE) {
                zoom.nudgePan(0, -STEP);
                handleBoardEdgeComp.current.y += STEP / s;
              }
              if (nx < vp.pageX + EDGE) {
                zoom.nudgePan(STEP, 0);
                handleBoardEdgeComp.current.x -= STEP / s;
              } else if (nx > vp.pageX + vp.width - EDGE) {
                zoom.nudgePan(-STEP, 0);
                handleBoardEdgeComp.current.x += STEP / s;
              }
            }
            const ec = handleBoardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            const nextDx = rawDx / s + ec.x;
            const nextDy = rawDy / s + ec.y;
            dragTx.value = nextDx;
            dragTy.value = nextDy;
            onBoardDragOffsetChange?.({
              kind: 'xyChart',
              id: chart.id,
              dx: nextDx,
              dy: nextDy,
            });
          }
        },
        onPanResponderRelease: () => {
          if (!chartLatestRef.current.pinned && handleMoved.current) {
            const { dx, dy } = lastGesture.current;
            const ec = handleBoardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            onMove(
              chart.id,
              Math.round(handleDragOrigin.current.x + dx / s + ec.x),
              Math.round(handleDragOrigin.current.y + dy / s + ec.y)
            );
            requestAnimationFrame(() => {
              dragTx.value = 0;
              dragTy.value = 0;
            });
          } else if (!chartLatestRef.current.pinned && !handleMoved.current && linkActive && onLinkTap) {
            onLinkTap();
          } else {
            dragTx.value = 0;
            dragTy.value = 0;
          }
          onBoardDragOffsetChange?.(null);
          onDragActive(false);
        },
        onPanResponderTerminate: () => {
          if (!chartLatestRef.current.pinned && handleMoved.current) {
            const { dx, dy } = lastGesture.current;
            const ec = handleBoardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            onMove(
              chart.id,
              Math.round(handleDragOrigin.current.x + dx / s + ec.x),
              Math.round(handleDragOrigin.current.y + dy / s + ec.y)
            );
            requestAnimationFrame(() => {
              dragTx.value = 0;
              dragTy.value = 0;
            });
          } else {
            dragTx.value = 0;
            dragTy.value = 0;
          }
          onBoardDragOffsetChange?.(null);
          onDragActive(false);
        },
      }),
    [
      boardViewportRef,
      boardZoomRef,
      chart.id,
      chart.pinned,
      onDragActive,
      onMove,
      dragTx,
      dragTy,
      linkActive,
      onLinkTap,
      onBoardDragOffsetChange,
    ]
  );

  const holdScale = holdProgress.interpolate({
    inputRange: [0, 0.48, 1],
    outputRange: [1, 1.065, 1],
  });

  const mergeTargetScale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (boardSimplified) {
      mergeTargetScale.setValue(isMergeHoverTarget ? 1.03 : 1);
      return;
    }
    Animated.spring(mergeTargetScale, {
      toValue: isMergeHoverTarget ? 1.045 : 1,
      friction: 7,
      tension: 180,
      useNativeDriver: false,
    }).start();
  }, [boardSimplified, isMergeHoverTarget, mergeTargetScale]);

  const [shellPx, setShellPx] = useState({ w: chart.w, h: chart.h });

  useEffect(() => {
    setShellPx((prev) => ({ w: chart.w, h: prev.h }));
  }, [chart.w]);

  const onCardLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setShellPx({ w: width, h: height });
  }, []);

  const pinned = chart.pinned === true;
  const showPinBadge = pinned && pinAnimation == null;
  const headerTopPad = pinned || hasEventReminder ? 18 : 8;

  return (
    <Reanimated.View
      style={[
        {
          position: 'absolute',
          left: chart.x,
          top: chart.y,
          width: chart.w,
          alignSelf: 'flex-start',
          zIndex: isDragHighlighted ? 20 : isMergeHoverTarget ? 8 : 4,
          elevation: boardSimplified
            ? isDragHighlighted
              ? 10
              : isMergeHoverTarget
                ? 8
                : 2
            : isDragHighlighted
              ? 16
              : isMergeHoverTarget
                ? 12
                : 3,
        },
        outerDragStyle,
      ]}
    >
      {pinAnimation && onPinAnimationFinished ? (
        <PinStampAnimation dir={pinAnimation} onFinished={onPinAnimationFinished} />
      ) : null}
      <BoardPinAndBellCorner showPin={showPinBadge} showBell={hasEventReminder} />
      <Animated.View
        onLayout={onCardLayout}
        style={{
          position: 'relative',
          borderRadius: CHART_CORNER_RX,
          borderWidth: isMergeHoverTarget
            ? 3
            : isMergeDragSource
              ? 3
              : boardSimplified && isDragHighlighted
                ? 1
                : isDragHighlighted
                  ? 3
                  : isLinkSource
                    ? 3
                    : pinned
                      ? 2
                      : 1,
          borderColor: isMergeHoverTarget
            ? 'rgba(33,150,243,0.95)'
            : isMergeDragSource
              ? 'rgba(33,150,243,0.9)'
              : isLinkSource
                ? holdTraceColor
                : boardSimplified && isDragHighlighted
                  ? colors.border
                  : isDragHighlighted
                    ? holdTraceColor
                    : pinned
                      ? 'rgba(93,64,55,0.35)'
                      : colors.border,
          backgroundColor: colors.card,
          overflow: 'hidden',
          transform: [{ scale: Animated.multiply(holdScale, mergeTargetScale) }],
          shadowColor: isMergeHoverTarget ? holdTraceColor : '#000',
          shadowOffset: { width: 0, height: pinned ? 3 : 2 },
          shadowOpacity: boardSimplified
            ? isMergeHoverTarget
              ? 0.18
              : isDragHighlighted
                ? 0.08
                : pinned
                  ? 0.08
                  : 0.05
            : isMergeHoverTarget
              ? 0.22
              : isDragHighlighted
                ? 0.2
                : pinned
                  ? 0.14
                  : 0.08,
          shadowRadius: boardSimplified
            ? isMergeHoverTarget
              ? 10
              : isDragHighlighted
                ? 4
                : 2
            : isMergeHoverTarget
              ? 12
              : isDragHighlighted
                ? 14
                : pinned
                  ? 4
                  : 2,
          elevation: boardSimplified
            ? isMergeHoverTarget
              ? 8
              : isDragHighlighted
                ? 6
                : pinned
                  ? 4
                  : 2
            : isMergeHoverTarget
              ? 12
              : isDragHighlighted
                ? 14
                : pinned
                  ? 6
                  : 3,
        }}
      >
        {isMergeDragSource ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 8,
              left: 0,
              right: 0,
              zIndex: 40,
              alignItems: 'center',
            }}
          >
            <View
              style={{
                backgroundColor: 'rgba(33,150,243,0.95)',
                paddingHorizontal: 12,
                paddingVertical: 5,
                borderRadius: 999,
                shadowColor: '#000',
                shadowOpacity: 0.2,
                shadowRadius: 6,
                elevation: 8,
              }}
            >
              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>Отпустите — в папку</Text>
            </View>
          </View>
        ) : null}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            paddingHorizontal: 10,
            paddingTop: headerTopPad,
            paddingBottom: 6,
          }}
        >
          <View style={{ flex: 1, paddingRight: 8 }} {...headerHoldPan.panHandlers}>
            <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }} numberOfLines={1}>
              {chart.title || 'График'}
            </Text>
            {chart.description.trim() ? (
              <Text style={{ fontSize: 11, color: colors.muted, marginTop: 4 }} numberOfLines={3}>
                {chart.description.trim()}
              </Text>
            ) : null}
          </View>
          <View
            {...dragHandlePan.panHandlers}
            style={{ padding: 6, marginTop: -4, marginRight: -4, opacity: pinned ? 0.45 : 1 }}
            accessibilityRole="button"
            accessibilityLabel={pinned ? 'График закреплён' : 'Переместить график'}
          >
            <Ionicons name={pinned ? 'pin' : 'reorder-three'} size={26} color={colors.muted} />
          </View>
        </View>
        <View>{children}</View>
        <StickyHoldTraceOverlay
          w={shellPx.w}
          h={shellPx.h}
          rx={CHART_CORNER_RX}
          strokeColor={holdTraceColor}
          progress={holdProgress}
        />
      </Animated.View>
    </Reanimated.View>
  );
}
