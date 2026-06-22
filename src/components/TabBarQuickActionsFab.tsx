import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Pressable, StyleSheet, View } from 'react-native';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { TAB_QUICK_ACTIONS, type TabAnchorRect, type TabQuickActionId } from '../navigation/tabBarQuickActions';
import type { TabName } from '../navigation/TabPagerContext';

const BTN = 50;
const GAP = 8;
const EDGE_PAD = 6;

type Props = {
  visible: boolean;
  tabName: TabName | null;
  anchor: TabAnchorRect | null;
  onClose: () => void;
  onSelect: (id: TabQuickActionId) => void;
};

/**
 * Кнопки «как у FAB» над зажатой вкладкой: без модалки, поверх контента.
 */
export function TabBarQuickActionsFab({ visible, tabName, anchor, onClose, onSelect }: Props) {
  const { colors, isDark, tokens } = useTheme();
  const { reduceMotion } = usePrefs();
  const { width: winW } = Dimensions.get('window');
  const backdropOp = useRef(new Animated.Value(0)).current;

  const anchorKey = anchor ? `${Math.round(anchor.pageX)}-${Math.round(anchor.pageY)}` : '';

  const scales = useMemo(() => {
    if (!visible || !tabName || !anchor) return [];
    const list = TAB_QUICK_ACTIONS[tabName];
    return list.map(() => new Animated.Value(reduceMotion ? 1 : 0.2));
  }, [visible, tabName, anchorKey, reduceMotion, anchor]);

  useEffect(() => {
    if (!visible || !anchor || scales.length === 0) {
      backdropOp.setValue(0);
      return;
    }
    backdropOp.setValue(0);
    Animated.timing(backdropOp, {
      toValue: 1,
      duration: reduceMotion ? 80 : 140,
      useNativeDriver: true,
    }).start();
    if (reduceMotion) return;
    Animated.stagger(
      38,
      scales.map((s) =>
        Animated.spring(s, {
          toValue: 1,
          useNativeDriver: true,
          friction: 7,
          tension: 128,
        })
      )
    ).start();
  }, [visible, anchorKey, scales, reduceMotion, backdropOp, anchor]);

  const closeWithAnim = (after?: () => void) => {
    if (scales.length === 0) {
      after?.();
      return;
    }
    Animated.parallel([
      Animated.timing(backdropOp, { toValue: 0, duration: 120, useNativeDriver: true }),
      ...scales.map((s) => Animated.timing(s, { toValue: 0, duration: 100, useNativeDriver: true })),
    ]).start(({ finished }) => {
      if (finished) after?.();
    });
  };

  const handleBackdrop = () => closeWithAnim(onClose);

  const handlePick = (id: TabQuickActionId) => {
    onSelect(id);
    closeWithAnim(onClose);
  };

  const actions = tabName ? TAB_QUICK_ACTIONS[tabName] : [];

  const styles = useMemo(
    () =>
      StyleSheet.create({
        backdrop: {
          ...StyleSheet.absoluteFillObject,
          backgroundColor: 'rgba(0,0,0,0.4)',
        },
        stack: {
          ...StyleSheet.absoluteFillObject,
          pointerEvents: 'box-none',
        },
        fabBtn: {
          width: BTN,
          height: BTN,
          borderRadius: BTN / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.card,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          ...(!isDark
            ? {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.25,
                shadowRadius: 6,
              }
            : { elevation: 12 }),
        },
      }),
    [colors.border, colors.card, isDark]
  );

  if (!visible || !anchor || !tabName || scales.length !== actions.length) {
    return null;
  }

  const cx = anchor.pageX + anchor.width / 2;
  const leftRaw = cx - BTN / 2;
  const left = Math.max(EDGE_PAD, Math.min(leftRaw, winW - BTN - EDGE_PAD));

  return (
    <View style={[StyleSheet.absoluteFillObject, { zIndex: 9999 }]} pointerEvents="box-none">
      <Animated.View style={[styles.backdrop, { opacity: backdropOp }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleBackdrop} accessibilityLabel="Закрыть меню" />
      </Animated.View>
      <View style={styles.stack} pointerEvents="box-none">
        {actions.map((a, i) => {
          const top = anchor.pageY - GAP - (i + 1) * BTN - i * GAP;
          const topClamped = Math.max(EDGE_PAD + tokens.space.sm, top);
          const scale = scales[i];
          return (
            <Animated.View
              key={a.id}
              style={{
                position: 'absolute',
                left,
                top: topClamped,
                transform: [{ scale }],
              }}
            >
              <Pressable
                style={styles.fabBtn}
                onPress={() => handlePick(a.id)}
                accessibilityRole="button"
                accessibilityLabel={a.label}
              >
                <Ionicons name={a.icon as keyof typeof Ionicons.glyphMap} size={24} color={colors.blue} />
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}
