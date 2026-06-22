import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { ProfileHeroBackgroundDef } from '../utils/profileCosmetics';

type Props = {
  width: number;
  height: number;
  def: ProfileHeroBackgroundDef;
};

export function ProfileHeroBackgroundLayer({ width, height, def }: Props) {
  if (!def.gradient.length || width <= 0 || height <= 0) return null;

  const gradId = `hero_bg_${def.id.replace(/[^a-z0-9]/gi, '_')}`;
  const n = def.gradient.length;

  const patternNodes: React.ReactNode[] = [];
  if (def.pattern && width > 0 && height > 0) {
    const { step, size, icon, iconColor, opacity } = def.pattern;
    const cols = Math.ceil(width / step) + 1;
    const rows = Math.ceil(height / step) + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        patternNodes.push(
          <View
            key={`p-${r}-${c}`}
            style={{
              position: 'absolute',
              left: c * step - step * 0.25,
              top: r * step - step * 0.25,
              opacity,
            }}
            pointerEvents="none"
          >
            <Ionicons name={icon as never} size={size} color={iconColor} />
          </View>
        );
      }
    }
  }

  return (
    <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} pointerEvents="none">
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            {def.gradient.map((c, i) => (
              <Stop
                key={i}
                offset={`${(i / Math.max(1, n - 1)) * 100}%`}
                stopColor={c}
                stopOpacity={1}
              />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} fill={`url(#${gradId})`} />
      </Svg>
      {patternNodes}
      {def.accents?.map((a, i) => (
        <View
          key={`a-${i}`}
          style={{
            position: 'absolute',
            top: `${a.topPct}%`,
            left: `${a.leftPct}%`,
            width: a.size + 20,
            height: a.size + 20,
            marginLeft: -(a.size + 20) / 2,
            marginTop: -(a.size + 20) / 2,
            alignItems: 'center',
            justifyContent: 'center',
          }}
          pointerEvents="none"
        >
          {a.glow ? (
            <View
              style={{
                position: 'absolute',
                width: a.size * 1.7,
                height: a.size * 1.7,
                borderRadius: 999,
                backgroundColor: a.glow,
              }}
            />
          ) : null}
          <Ionicons name={a.icon as never} size={a.size} color={a.color} />
        </View>
      ))}
    </View>
  );
}
