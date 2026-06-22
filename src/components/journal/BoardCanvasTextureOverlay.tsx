import React, { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, Pattern, Path, Rect } from 'react-native-svg';
import type { BoardCanvasTexturePattern } from '../../journal/journalTypes';

type Props = {
  width: number;
  height: number;
  pattern: BoardCanvasTexturePattern;
  isDark: boolean;
};

/**
 * Полупрозрачная текстура поверх базового цвета холста (SVG pattern, без растровых файлов).
 */
export function BoardCanvasTextureOverlay({ width, height, pattern, isDark }: Props) {
  const uid = useId().replace(/:/g, '');
  const pid = `tx-${pattern}-${uid}`;
  const stroke = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.14)';
  const strokeSub = isDark ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.09)';

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }

  const patternEl = (() => {
    switch (pattern) {
      case 'grid':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={24} height={24}>
            <Path d="M 24 0 L 0 0 0 24" stroke={stroke} strokeWidth={0.85} fill="none" />
          </Pattern>
        );
      case 'dots':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={22} height={22}>
            <Circle cx={11} cy={11} r={1.35} fill={stroke} />
          </Pattern>
        );
      case 'diagonal':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={18} height={18}>
            <Path d="M 0 18 L 18 0" stroke={stroke} strokeWidth={0.75} />
          </Pattern>
        );
      case 'stripes':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={20} height={20}>
            <Line x1={0} y1={10} x2={20} y2={10} stroke={stroke} strokeWidth={0.75} />
          </Pattern>
        );
      case 'cross':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={24} height={24}>
            <Path d="M 24 0 L 0 0 0 24" stroke={strokeSub} strokeWidth={0.65} fill="none" />
            <Path d="M 0 18 L 18 0" stroke={strokeSub} strokeWidth={0.65} />
          </Pattern>
        );
      case 'graph':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={12} height={12}>
            <Path d="M 12 0 L 0 0 0 12" stroke={strokeSub} strokeWidth={0.5} fill="none" />
          </Pattern>
        );
      case 'canvas':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={44} height={44}>
            <Path d="M 0 44 L 44 0" stroke={strokeSub} strokeWidth={0.55} />
            <Path d="M 0 0 L 44 44" stroke={strokeSub} strokeWidth={0.55} />
          </Pattern>
        );
      case 'speckle':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={36} height={36}>
            <Circle cx={9} cy={7} r={0.75} fill={stroke} />
            <Circle cx={22} cy={14} r={0.85} fill={stroke} />
            <Circle cx={16} cy={24} r={0.7} fill={stroke} />
            <Circle cx={28} cy={28} r={0.8} fill={stroke} />
            <Circle cx={6} cy={26} r={0.65} fill={strokeSub} />
            <Circle cx={30} cy={9} r={0.7} fill={strokeSub} />
          </Pattern>
        );
      case 'hex': {
        const r = 7;
        const w = r * 2 * 0.866; // sqrt(3)/2 * 2r
        const h = r * 1.5;
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={w * 2} height={h * 2}>
            <Path
              d={`M ${w * 0.5} 0 L ${w * 0.5 + r * 0.866} ${r * 0.5} L ${w * 0.5 + r * 0.866} ${r * 1.5} L ${w * 0.5} ${2 * r} L ${w * 0.5 - r * 0.866} ${r * 1.5} L ${w * 0.5 - r * 0.866} ${r * 0.5} Z`}
              stroke={strokeSub}
              strokeWidth={0.55}
              fill="none"
            />
            <Path
              d={`M ${w * 1.5} ${h} L ${w * 1.5 + r * 0.866} ${h + r * 0.5} L ${w * 1.5 + r * 0.866} ${h + r * 1.5} L ${w * 1.5} ${h + 2 * r} L ${w * 1.5 - r * 0.866} ${h + r * 1.5} L ${w * 1.5 - r * 0.866} ${h + r * 0.5} Z`}
              stroke={strokeSub}
              strokeWidth={0.55}
              fill="none"
            />
          </Pattern>
        );
      }
      case 'brick':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={32} height={16}>
            <Path d="M 0 0 L 32 0" stroke={strokeSub} strokeWidth={0.55} />
            <Path d="M 0 16 L 32 16" stroke={strokeSub} strokeWidth={0.55} />
            <Path d="M 16 0 L 16 16" stroke={strokeSub} strokeWidth={0.55} />
            <Path d="M 0 8 L 0 16" stroke={strokeSub} strokeWidth={0.55} />
            <Path d="M 32 0 L 32 8" stroke={strokeSub} strokeWidth={0.55} />
          </Pattern>
        );
      case 'wave':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={48} height={20}>
            <Path
              d="M 0 10 Q 12 4, 24 10 T 48 10"
              stroke={strokeSub}
              strokeWidth={0.65}
              fill="none"
            />
            <Path
              d="M 0 18 Q 12 12, 24 18 T 48 18"
              stroke={strokeSub}
              strokeWidth={0.5}
              fill="none"
              opacity={0.75}
            />
          </Pattern>
        );
      case 'isometric':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={28} height={28}>
            <Path d="M 14 4 L 24 10 L 24 20 L 14 26 L 4 20 L 4 10 Z" stroke={strokeSub} strokeWidth={0.55} fill="none" />
            <Path d="M 14 4 L 14 14 L 4 10" stroke={strokeSub} strokeWidth={0.45} fill="none" opacity={0.85} />
            <Path d="M 14 14 L 24 10" stroke={strokeSub} strokeWidth={0.45} fill="none" opacity={0.85} />
          </Pattern>
        );
      case 'fiber':
        return (
          <Pattern id={pid} patternUnits="userSpaceOnUse" width={6} height={6}>
            <Path d="M -1 7 L 7 -1" stroke={strokeSub} strokeWidth={0.4} />
            <Path d="M 2 8 L 8 2" stroke={strokeSub} strokeWidth={0.35} opacity={0.7} />
          </Pattern>
        );
      default:
        return null;
    }
  })();

  if (!patternEl) return null;

  return (
    <View style={[StyleSheet.absoluteFill, { width, height }]} pointerEvents="none">
      <Svg width={width} height={height}>
        <Defs>{patternEl}</Defs>
        <Rect x={0} y={0} width={width} height={height} fill={`url(#${pid})`} />
      </Svg>
    </View>
  );
}
