import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';

/** Анимация «надавливания иголки» при закреплении и снятия при откреплении. */
export function PinStampAnimation({ dir, onFinished }: { dir: 'in' | 'out'; onFinished: () => void }) {
  const translateY = useRef(new Animated.Value(dir === 'in' ? -44 : -10)).current;
  const opacity = useRef(new Animated.Value(dir === 'in' ? 0 : 1)).current;
  const scale = useRef(new Animated.Value(dir === 'in' ? 0.35 : 1)).current;
  const onEndRef = useRef(onFinished);
  onEndRef.current = onFinished;

  useEffect(() => {
    if (dir === 'in') {
      Animated.sequence([
        Animated.parallel([
          Animated.timing(opacity, { toValue: 1, duration: 120, useNativeDriver: true }),
          Animated.spring(translateY, {
            toValue: -12,
            friction: 7,
            tension: 120,
            useNativeDriver: true,
          }),
          Animated.spring(scale, { toValue: 1, friction: 6, tension: 140, useNativeDriver: true }),
        ]),
        Animated.spring(translateY, { toValue: -8, friction: 8, tension: 200, useNativeDriver: true }),
      ]).start(({ finished }) => finished && onEndRef.current());
    } else {
      Animated.parallel([
        Animated.timing(translateY, { toValue: -48, duration: 260, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 240, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 0.45, duration: 260, useNativeDriver: true }),
      ]).start(({ finished }) => finished && onEndRef.current());
    }
  }, [dir, opacity, scale, translateY]);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 4,
        left: 0,
        right: 0,
        alignItems: 'center',
        zIndex: 20,
        transform: [{ translateY }, { scale }],
        opacity,
      }}
    >
      <View style={{ transform: [{ rotate: '-38deg' }] }}>
        <Ionicons name="pin" size={30} color="#6d4c41" />
      </View>
    </Animated.View>
  );
}
