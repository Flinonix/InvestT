import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import type { AchievementTier } from '../utils/profileAchievements';

export const TIER_GRAD: Record<
  AchievementTier,
  { c1: string; c2: string; c3: string; stroke: string; icon: string }
> = {
  diamond: { c1: '#E0F2FE', c2: '#38BDF8', c3: '#0F172A', stroke: '#93C5FD', icon: '#00112A' },
  platinum: { c1: '#F8FAFC', c2: '#94A3B8', c3: '#475569', stroke: '#E2E8F0', icon: '#0f172a' },
  gold: { c1: '#FFF4C2', c2: '#F5A623', c3: '#B45309', stroke: '#FDE68A', icon: '#422006' },
  silver: { c1: '#F1F5F9', c2: '#94A3B8', c3: '#475569', stroke: '#E2E8F0', icon: '#1e293b' },
  bronze: { c1: '#FED7AA', c2: '#D97706', c3: '#7C2D12', stroke: '#FDBA74', icon: '#431407' },
  blue: { c1: '#BFDBFE', c2: '#3B82F6', c3: '#1E3A8A', stroke: '#93C5FD', icon: '#0c1929' },
};

export function MedalVisual({
  id,
  tier,
  icon,
  earned,
  size,
}: {
  id: string;
  tier: AchievementTier;
  icon: string;
  earned: boolean;
  size: number;
}) {
  const g = TIER_GRAD[tier];
  const gid = `mgrad-${id.replace(/[^a-zA-Z0-9]/g, '')}`;
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.42;
  const iconS = Math.round(size * 0.36);

  return (
    <View style={{ width: size, height: size, opacity: earned ? 1 : 0.42 }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFillObject}>
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={g.c1} />
            <Stop offset="0.5" stopColor={g.c2} />
            <Stop offset="1" stopColor={g.c3} />
          </LinearGradient>
        </Defs>
        <Circle cx={cx} cy={cy} r={r + 2} fill="none" stroke={g.stroke} strokeWidth={2.5} opacity={0.95} />
        <Circle cx={cx} cy={cy} r={r} fill={`url(#${gid})`} />
      </Svg>
      <View
        style={{
          ...StyleSheet.absoluteFillObject,
          alignItems: 'center',
          justifyContent: 'center',
        }}
        pointerEvents="none"
      >
        <Ionicons name={icon as never} size={iconS} color={g.icon} style={{ opacity: 0.92 }} />
        {id === 'warren_buffett_50m' ? (
          <Text
            style={{
              position: 'absolute',
              bottom: size * 0.2,
              color: '#062443',
              fontSize: Math.max(8, size * 0.12),
              fontWeight: '900',
              letterSpacing: 0.5,
            }}
          >
            WB
          </Text>
        ) : null}
      </View>
      {!earned ? (
        <View
          style={{
            position: 'absolute',
            right: 2,
            bottom: 4,
            backgroundColor: 'rgba(0,0,0,0.55)',
            borderRadius: 999,
            padding: 3,
          }}
        >
          <Ionicons name="lock-closed" size={Math.max(10, size * 0.14)} color="#fff" />
        </View>
      ) : null}
    </View>
  );
}
