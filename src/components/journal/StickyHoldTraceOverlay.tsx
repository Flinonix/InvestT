import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';

/**
 * Обводка при удержании (стикеры, графики, таблицы, формулы на доске).
 * Только Animated.View — без react-native-svg (Rect/Svg на Android давали краши при монтировании).
 */
export function StickyHoldTraceOverlay({
  w: _w,
  h: _h,
  rx,
  strokeColor,
  progress,
}: {
  w: number;
  h: number;
  rx: number;
  strokeColor: string;
  progress: Animated.Value;
}) {
  const opacity = progress.interpolate({
    inputRange: [0, 0.08, 0.42, 0.52, 0.92, 1],
    outputRange: [0, 1, 1, 1, 0.85, 0],
  });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: rx,
            borderWidth: 2.75,
            borderColor: strokeColor,
            opacity,
          },
        ]}
      />
    </View>
  );
}
