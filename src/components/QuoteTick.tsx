import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import type { ThemeColors } from '../theme/theme';

function trendA11y(t: 'up' | 'down' | 'flat' | undefined): string {
  if (t === 'up') return 'Рост к интервалу';
  if (t === 'down') return 'Падение к интервалу';
  if (t === 'flat') return 'Без изменения к интервалу';
  return 'Тренд не определён';
}

/** ▲▼ к выбранному интервалу (история опросов в приложении или свечи); при stale — ° у кэша. */
export function QuoteTick({
  trend,
  colors,
  stale,
}: {
  trend: 'up' | 'down' | 'flat' | undefined;
  colors: ThemeColors;
  stale?: boolean;
}) {
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const opacityAnim = useRef(new Animated.Value(1)).current;
  const prevTrend = useRef(trend);

  useEffect(() => {
    if (prevTrend.current === trend) return;
    prevTrend.current = trend;

    Animated.sequence([
      Animated.parallel([
        Animated.timing(scaleAnim, { toValue: 1.4, duration: 120, useNativeDriver: true }),
        Animated.timing(opacityAnim, { toValue: 0.4, duration: 80, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 8 }),
        Animated.timing(opacityAnim, { toValue: 1, duration: 120, useNativeDriver: true }),
      ]),
    ]).start();
  }, [trend, scaleAnim, opacityAnim]);

  const color =
    trend === 'up' ? colors.green :
    trend === 'down' ? colors.red :
    colors.muted;

  const symbol =
    trend === 'up' ? '▲' :
    trend === 'down' ? '▼' :
    trend === 'flat' ? '→' : '—';

  const fontSize =
    trend === 'flat' ? 14 :
    trend == null ? 12 : 17;

  const fontWeight = trend == null ? ('600' as const) : ('900' as const);

  const label = stale ? `${trendA11y(trend)}, котировка из кэша` : trendA11y(trend);

  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center' }}
      accessibilityRole="text"
      accessibilityLabel={label}
    >
      <Animated.Text
        style={{
          color,
          fontSize,
          fontWeight,
          transform: [{ scale: scaleAnim }],
          opacity: opacityAnim,
        }}
      >
        {symbol}
      </Animated.Text>
      {stale ? (
        <Animated.Text style={{ color: colors.muted, fontSize: 10, fontWeight: '700', marginLeft: 2 }}>
          °
        </Animated.Text>
      ) : null}
    </View>
  );
}
