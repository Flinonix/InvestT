import * as Haptics from 'expo-haptics';
import React, { useCallback, useRef } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

const HOLD_SPRING = { friction: 8, tension: 420, useNativeDriver: true } as const;
/** Масштаб в конце фазы «удержание» — элемент чуть увеличивается, затем открывается меню. */
const HOLD_EXPAND_SCALE = 1.068;
const HOLD_EXPAND_MS = 150;

type Props = Omit<PressableProps, 'onPress' | 'onLongPress' | 'style'> & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Обычный тап — сразу (карточка инструмента и т.п.) */
  onShortPress: () => void;
  /** После удержания: анимация, затем меню действий */
  onHoldMenu: () => void;
  rippleColor?: string;
  delayLongPress?: number;
};

/**
 * Короткое нажатие: нативный ripple (Android) / opacity (iOS), немедленный onShortPress.
 * Удержание: тактильный отклик + плавное расширение; в момент достижения пика открывается onHoldMenu,
 * затем лёгкий возврат масштаба к 1.
 */
export function InstrumentTapSurface({
  children,
  style,
  onShortPress,
  onHoldMenu,
  disabled,
  rippleColor = 'rgba(0,0,0,0.1)',
  delayLongPress = 400,
  ...rest
}: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const suppressTapRef = useRef(false);

  const playHoldAnimation = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Animated.timing(scale, {
      toValue: HOLD_EXPAND_SCALE,
      duration: HOLD_EXPAND_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished) return;
      onHoldMenu();
      Animated.spring(scale, { toValue: 1, ...HOLD_SPRING }).start();
    });
  }, [scale, onHoldMenu]);

  const androidRipple =
    Platform.OS === 'android' ? { android_ripple: { color: rippleColor, foreground: true } } : {};

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        {...androidRipple}
        disabled={disabled}
        delayLongPress={delayLongPress}
        onPressIn={() => {
          suppressTapRef.current = false;
        }}
        onLongPress={() => {
          suppressTapRef.current = true;
          playHoldAnimation();
        }}
        onPress={() => {
          if (suppressTapRef.current) {
            suppressTapRef.current = false;
            return;
          }
          onShortPress();
        }}
        style={({ pressed }) => [
          style,
          Platform.OS === 'ios' && pressed && !disabled ? { opacity: 0.88 } : null,
        ]}
        {...rest}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}
