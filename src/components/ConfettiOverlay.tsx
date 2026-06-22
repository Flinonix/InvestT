import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';

const COLORS_S = ['#F5C451', '#E3A13C', '#FFD08A', '#f85149', '#E77BE2'];
const COLORS_SPLUS = ['#E77BE2', '#44C2E2', '#F5C451', '#9B87F5', '#f85149', '#3fb950'];
const COLORS_SPLUS2 = ['#44C2E2', '#22D3EE', '#67E8F9', '#38BDF8', '#0EA5E9', '#F5C451'];
const COLORS_SPLUS3 = ['#FBBF24', '#F59E0B', '#FDE047', '#FFF2B0', '#F5C451', '#EA580C', '#FFFFFF'];

const MAX_BURST = 110;
const MAX_RAIN = 200;

/** 1 = S … 4 = S+++ — взрыв с центра + дождь; выше ранг → больше частиц */
function tierParams(tier: number) {
  const t = Math.min(4, Math.max(1, Math.round(tier)));
  const burstCount = Math.min(MAX_BURST, 28 + t * 22);
  const rainCount = Math.min(MAX_RAIN, 38 + t * 26);
  const durMul = 1 + (t - 1) * 0.16;
  const palette = t <= 1 ? COLORS_S : t === 2 ? COLORS_SPLUS : t === 3 ? COLORS_SPLUS2 : COLORS_SPLUS3;
  return { burstCount, rainCount, durMul, palette };
}

type Props = {
  active: boolean;
  onAnimationEnd?: () => void;
  /** 1 = S … 4 = S+++ */
  tier?: number;
};

type BurstParticle = {
  endX: number;
  endY: number;
  size: number;
  color: string;
  delay: number;
  duration: number;
  rotate: string;
};

type RainParticle = {
  left: number;
  size: number;
  color: string;
  delay: number;
  duration: number;
  rotate: string;
};

/**
 * Полноэкранный слой: взрыв от центра + падение сверху (pointerEvents="none").
 */
export function ConfettiOverlay({ active, onAnimationEnd, tier = 1 }: Props) {
  const { width, height } = useWindowDimensions();
  const { burstCount, rainCount, durMul, palette } = useMemo(() => tierParams(tier), [tier]);

  const burstProgressPool = useRef<Animated.Value[] | null>(null);
  if (!burstProgressPool.current) {
    burstProgressPool.current = Array.from({ length: MAX_BURST }, () => new Animated.Value(0));
  }
  const burstP = burstProgressPool.current;

  const rainYPool = useRef<Animated.Value[] | null>(null);
  if (!rainYPool.current) {
    rainYPool.current = Array.from({ length: MAX_RAIN }, () => new Animated.Value(-50));
  }
  const rainY = rainYPool.current;

  const cx = width * 0.5;
  const cy = height * 0.34;

  const burstParticles = useMemo((): BurstParticle[] => {
    const list: BurstParticle[] = [];
    for (let i = 0; i < burstCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 90 + Math.random() * (160 + tier * 35);
      const endX = Math.cos(angle) * dist;
      const endY = Math.sin(angle) * dist - 40 * (0.5 + Math.random());
      list.push({
        endX,
        endY,
        size: 6 + Math.random() * (tier >= 3 ? 12 : 10),
        color: palette[i % palette.length],
        delay: Math.random() * 120,
        duration: (520 + Math.random() * 420) * durMul,
        rotate: `${Math.random() * 360}deg`,
      });
    }
    return list;
  }, [burstCount, durMul, palette, tier]);

  const rainParticles = useMemo((): RainParticle[] => {
    const list: RainParticle[] = [];
    for (let i = 0; i < rainCount; i++) {
      list.push({
        left: Math.random() * Math.max(width, 1),
        size: 5 + Math.random() * (tier >= 3 ? 11 : 9),
        color: palette[(i + burstCount) % palette.length],
        delay: 80 + Math.random() * (280 + tier * 70),
        duration: (2100 + Math.random() * 1600) * durMul,
        rotate: `${Math.random() * 360}deg`,
      });
    }
    return list;
  }, [burstCount, durMul, palette, rainCount, tier, width]);

  useEffect(() => {
    if (!active) return;

    for (let i = 0; i < burstCount; i++) {
      burstP[i].setValue(0);
    }
    for (let i = 0; i < rainCount; i++) {
      rainY[i].setValue(-50);
    }

    const burstAnims = burstParticles.map((p, i) =>
      Animated.sequence([
        Animated.delay(p.delay),
        Animated.timing(burstP[i], {
          toValue: 1,
          duration: p.duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ])
    );

    const rainAnims = rainParticles.map((p, i) =>
      Animated.sequence([
        Animated.delay(p.delay),
        Animated.timing(rainY[i], {
          toValue: height + 80,
          duration: p.duration,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    const all = [...burstAnims, ...rainAnims];
    Animated.parallel(all).start(({ finished }) => {
      if (finished) onAnimationEnd?.();
    });
  }, [active, burstCount, burstP, burstParticles, height, onAnimationEnd, rainCount, rainParticles, rainY]);

  if (!active) return null;

  return (
    <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
      {burstParticles.map((p, i) => {
        const tx = burstP[i].interpolate({ inputRange: [0, 1], outputRange: [0, p.endX] });
        const ty = burstP[i].interpolate({ inputRange: [0, 1], outputRange: [0, p.endY] });
        const op = burstP[i].interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0.88] });
        return (
          <Animated.View
            key={`b-${tier}-${i}`}
            style={[
              styles.particle,
              {
                left: cx - p.size / 2,
                top: cy - p.size / 2,
                width: p.size,
                height: p.size * 0.55,
                backgroundColor: p.color,
                opacity: op,
                transform: [{ translateX: tx }, { translateY: ty }, { rotate: p.rotate }],
              },
            ]}
          />
        );
      })}
      {rainParticles.map((p, i) => (
        <Animated.View
          key={`r-${tier}-${i}`}
          style={[
            styles.particle,
            {
              left: p.left,
              width: p.size,
              height: p.size * 0.55,
              backgroundColor: p.color,
              transform: [{ translateY: rainY[i] }, { rotate: p.rotate }],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  particle: {
    position: 'absolute',
    top: 0,
    borderRadius: 2,
  },
});
