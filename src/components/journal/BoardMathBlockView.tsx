import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { getProbabilityPreset } from '../../utils/probabilityBoardFormulas';
import type { BoardEdgeDragOffsetPayload, BoardMathBlock } from '../../journal/journalTypes';
import { useBoardItemHintsVisible } from '../../context/BoardItemHintsContext';
import { DismissibleEmbedHint } from './DismissibleEmbedHint';
import { JournalStickyEmbed } from './JournalStickyEmbed';
import { StickyHoldTraceOverlay } from './StickyHoldTraceOverlay';

const HOLD_MS = 520;
const CORNER_RX = 12;
const HOLD_MOVE_PX = 14;
const EDGE = 52;
const STEP = 9;

type BoardZoomBoardRef = {
  nudgePan: (dx: number, dy: number) => void;
  getScale: () => number;
};

type BoardViewportRef = {
  pageX: number;
  pageY: number;
  width: number;
  height: number;
};

type Colors = {
  text: string;
  muted: string;
  border: string;
  blue: string;
  green: string;
  red: string;
  card: string;
};

type Props = {
  block: BoardMathBlock;
  colors: Colors;
  holdTraceColor: string;
  onMove: (id: string, x: number, y: number) => void;
  onDragActive: (active: boolean) => void;
  onOpenActions: (block: BoardMathBlock) => void;
  onSnapshotChange: (id: string, snapshot: BoardMathBlock['snapshot']) => void;
  holdDurationMs?: number;
  expanded: boolean;
  onToggleExpand: (id: string) => void;
  boardZoomRef?: React.RefObject<BoardZoomBoardRef | null>;
  boardViewportRef?: React.MutableRefObject<BoardViewportRef | null>;
  /** Подсветка: этот блок сейчас перетаскивают (с доски). */
  isDragHighlighted?: boolean;
  /** Скрыть на время анимации слияния в папку (как у стикеров). */
  mergeFlyHidden?: boolean;
  boardSimplified?: boolean;
  linkActive?: boolean;
  isLinkSource?: boolean;
  onLinkTap?: () => void;
  onBoardDragOffsetChange?: (payload: BoardEdgeDragOffsetPayload) => void;
  isMergeHoverTarget?: boolean;
  isMergeDragSource?: boolean;
};

export function BoardMathBlockView({
  block,
  colors,
  holdTraceColor,
  onMove,
  onDragActive,
  onOpenActions,
  onSnapshotChange,
  holdDurationMs = HOLD_MS,
  expanded,
  onToggleExpand,
  boardZoomRef,
  boardViewportRef,
  isDragHighlighted = false,
  mergeFlyHidden = false,
  boardSimplified = false,
  linkActive = false,
  isLinkSource = false,
  onLinkTap,
  onBoardDragOffsetChange,
  isMergeHoverTarget = false,
  isMergeDragSource = false,
}: Props) {
  const boardHints = useBoardItemHintsVisible();
  const holdProgress = useRef(new Animated.Value(0)).current;
  const holdAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const holdSucceededRef = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const moved = useRef(false);
  const lastGesture = useRef({ dx: 0, dy: 0 });
  const handlePointerStart = useRef({ x: 0, y: 0 });
  const boardEdgeComp = useRef({ x: 0, y: 0 });
  const posRef = useRef({ x: block.x, y: block.y });
  posRef.current = { x: block.x, y: block.y };
  const blockRef = useRef(block);
  blockRef.current = block;
  const lastTapExpandMsRef = useRef(0);

  const dragTx = useSharedValue(0);
  const dragTy = useSharedValue(0);

  const dragStyle = useAnimatedStyle(() => ({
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
      onOpenActions(blockRef.current);
      holdProgress.setValue(0);
    });
  }, [boardSimplified, cancelHoldAnim, holdDurationMs, holdProgress, onOpenActions]);

  useEffect(() => () => cancelHoldAnim(), [cancelHoldAnim]);

  const [shellPx, setShellPx] = useState({ w: block.w, h: Math.max(block.h, 120) });

  useEffect(() => {
    setShellPx((prev) => ({ w: block.w, h: prev.h }));
  }, [block.w]);

  const onShellLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setShellPx({ w: width, h: height });
  }, []);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt: GestureResponderEvent) => {
          onBoardDragOffsetChange?.(null);
          moved.current = false;
          lastGesture.current = { dx: 0, dy: 0 };
          boardEdgeComp.current = { x: 0, y: 0 };
          handlePointerStart.current = { x: evt.nativeEvent.pageX, y: evt.nativeEvent.pageY };
          dragTx.value = 0;
          dragTy.value = 0;
          start.current = { ...posRef.current };
          if (!block.pinned) onDragActive(true);
          startHoldAnim();
        },
        onPanResponderMove: (evt, g) => {
          const rawDx = evt.nativeEvent.pageX - handlePointerStart.current.x;
          const rawDy = evt.nativeEvent.pageY - handlePointerStart.current.y;
          if (Math.abs(g.dx) > HOLD_MOVE_PX || Math.abs(g.dy) > HOLD_MOVE_PX) {
            cancelHoldAnim();
            moved.current = true;
          }
          lastGesture.current = { dx: rawDx, dy: rawDy };
          if (block.pinned) return;
          if (moved.current) {
            const vp = boardViewportRef?.current;
            const zoom = boardZoomRef?.current;
            if (vp && zoom) {
              const nx = evt.nativeEvent.pageX;
              const ny = evt.nativeEvent.pageY;
              const s = Math.max(0.35, zoom.getScale?.() ?? 1);
              if (ny < vp.pageY + EDGE) {
                zoom.nudgePan(0, STEP);
                boardEdgeComp.current.y -= STEP / s;
              } else if (ny > vp.pageY + vp.height - EDGE) {
                zoom.nudgePan(0, -STEP);
                boardEdgeComp.current.y += STEP / s;
              }
              if (nx < vp.pageX + EDGE) {
                zoom.nudgePan(STEP, 0);
                boardEdgeComp.current.x -= STEP / s;
              } else if (nx > vp.pageX + vp.width - EDGE) {
                zoom.nudgePan(-STEP, 0);
                boardEdgeComp.current.x += STEP / s;
              }
            }
            const ec = boardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            const bx = rawDx / s + ec.x;
            const by = rawDy / s + ec.y;
            dragTx.value = bx;
            dragTy.value = by;
            onBoardDragOffsetChange?.({
              kind: 'mathBlock',
              id: block.id,
              dx: bx,
              dy: by,
            });
          }
        },
        onPanResponderRelease: () => {
          const opened = holdSucceededRef.current;
          cancelHoldAnim();
          holdSucceededRef.current = false;
          if (opened) {
            dragTx.value = 0;
            dragTy.value = 0;
            onBoardDragOffsetChange?.(null);
            onDragActive(false);
            return;
          }
          if (!moved.current) {
            if (linkActive && onLinkTap) {
              onLinkTap();
              dragTx.value = 0;
              dragTy.value = 0;
              onBoardDragOffsetChange?.(null);
              onDragActive(false);
              return;
            }
            const now = Date.now();
            if (now - lastTapExpandMsRef.current < 400) {
              lastTapExpandMsRef.current = 0;
              void Haptics.selectionAsync();
              onToggleExpand(block.id);
            } else {
              lastTapExpandMsRef.current = now;
            }
            dragTx.value = 0;
            dragTy.value = 0;
            onBoardDragOffsetChange?.(null);
            onDragActive(false);
            return;
          }
          if (!block.pinned) {
            const { dx, dy } = lastGesture.current;
            const ec = boardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            onMove(
              block.id,
              Math.round(start.current.x + dx / s + ec.x),
              Math.round(start.current.y + dy / s + ec.y)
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
        onPanResponderTerminate: () => {
          cancelHoldAnim();
          holdSucceededRef.current = false;
          const didMove = moved.current;
          const { dx, dy } = lastGesture.current;
          const ec = boardEdgeComp.current;
          if (didMove && !block.pinned) {
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            onMove(
              block.id,
              Math.round(start.current.x + dx / s + ec.x),
              Math.round(start.current.y + dy / s + ec.y)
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
      block.id,
      block.pinned,
      cancelHoldAnim,
      onDragActive,
      onMove,
      onOpenActions,
      onToggleExpand,
      startHoldAnim,
      boardViewportRef,
      boardZoomRef,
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

  const embedPayload = {
    kind: 'probability' as const,
    probability: block.snapshot,
  };

  return (
    <Reanimated.View
      style={[
        {
          position: 'absolute',
          left: block.x,
          top: block.y,
          width: block.w,
          alignSelf: 'flex-start',
          zIndex: isDragHighlighted ? 22 : isMergeHoverTarget ? 12 : 8,
          elevation: boardSimplified
            ? isDragHighlighted
              ? 10
              : isMergeHoverTarget
                ? 9
                : 5
            : isDragHighlighted
              ? 18
              : isMergeHoverTarget
                ? 14
                : 6,
          opacity: mergeFlyHidden ? 0 : 1,
        },
        dragStyle,
      ]}
      collapsable={false}
      {...pan.panHandlers}
    >
      <Animated.View
        style={{
          transform: [{ scale: Animated.multiply(holdScale, mergeTargetScale) }],
        }}
      >
        <View
          onLayout={onShellLayout}
          style={{
            position: 'relative',
            backgroundColor: colors.card,
            borderRadius: CORNER_RX,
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
                      : StyleSheet.hairlineWidth,
            borderColor: isMergeHoverTarget
              ? 'rgba(33,150,243,0.95)'
              : isMergeDragSource
                ? 'rgba(33,150,243,0.9)'
                : isLinkSource
                  ? colors.blue
                  : boardSimplified && isDragHighlighted
                    ? colors.border
                    : isDragHighlighted
                      ? colors.blue
                      : colors.border,
            padding: 10,
            overflow: 'hidden',
            shadowColor: isMergeHoverTarget ? colors.blue : '#000',
            shadowOpacity: boardSimplified
              ? isMergeHoverTarget
                ? 0.18
                : isDragHighlighted
                  ? 0.08
                  : 0.06
              : isMergeHoverTarget
                ? 0.22
                : isDragHighlighted
                  ? 0.22
                  : 0.1,
            shadowRadius: boardSimplified
              ? isMergeHoverTarget
                ? 10
                : isDragHighlighted
                  ? 4
                  : 3
              : isMergeHoverTarget
                ? 12
                : isDragHighlighted
                  ? 14
                  : 6,
            shadowOffset: { width: 0, height: isDragHighlighted || isMergeHoverTarget ? 6 : 2 },
            elevation: boardSimplified
              ? isMergeHoverTarget
                ? 8
                : isDragHighlighted
                  ? 6
                  : 3
              : isMergeHoverTarget
                ? 12
                : isDragHighlighted
                  ? 14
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
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="calculator-outline" size={18} color={colors.blue} />
              <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                Формула на доске
              </Text>
            </View>
            {block.pinned ? <Ionicons name="pin" size={16} color={colors.muted} /> : null}
          </View>
          <JournalStickyEmbed
            embed={embedPayload}
            width={Math.max(120, block.w - 20)}
            expanded={expanded}
            colors={colors}
            editable={expanded}
            suppressStickyGestureHints
            onProbabilityPresetChange={(presetId) => {
              const def = getProbabilityPreset(presetId);
              if (!def) return;
              onSnapshotChange(block.id, { presetId: def.id, fields: { ...def.defaultFields } });
            }}
            onProbabilityFieldChange={(key, value) => {
              onSnapshotChange(block.id, {
                ...block.snapshot,
                fields: { ...block.snapshot.fields, [key]: value },
              });
            }}
          />
          <DismissibleEmbedHint
            hintId="board_canvas_math_gesture"
            visible={boardHints && !expanded}
            text="Двойной тап — развернуть · удержание — меню"
            colors={{ muted: colors.muted, border: colors.border, blue: colors.blue }}
          />
          <StickyHoldTraceOverlay
            w={shellPx.w}
            h={shellPx.h}
            rx={CORNER_RX}
            strokeColor={holdTraceColor}
            progress={holdProgress}
          />
        </View>
      </Animated.View>
    </Reanimated.View>
  );
}
