import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';

import type { CategorySlice } from '../../utils/historyPeriodAggregates';
import type { ThemeColors } from '../../theme/theme';

type Props = {
  slices: CategorySlice[];
  colors: ThemeColors;
  accentMoney: string;
  accentTrades: string;
  accentDiv: string;
  formatShort: (n: number) => string;
  size?: number;
  strokeWidth?: number;
};

export function HistoryCategoryDonut({
  slices,
  colors,
  accentMoney,
  accentTrades,
  accentDiv,
  formatShort,
  size = 108,
  strokeWidth = 11,
}: Props) {
  const palette = [accentMoney, accentTrades, accentDiv];

  const { r, circ, segments, total } = useMemo(() => {
    const r0 = (size - strokeWidth) / 2;
    const c = 2 * Math.PI * r0;
    const vals = slices.map((s) => Math.max(0, s.value));
    const tot = vals.reduce((a, b) => a + b, 0);
    if (tot <= 0) {
      return { r: r0, circ: c, segments: vals.map(() => 0), total: 0 };
    }
    const segs = vals.map((v) => (v / tot) * c);
    return { r: r0, circ: c, segments: segs, total: tot };
  }, [size, strokeWidth, slices]);

  const rotate = `rotate(-90 ${size / 2} ${size / 2})`;

  const arcItems = useMemo(() => {
    let cum = 0;
    return segments.map((dash, i) => {
      const start = cum;
      cum += dash;
      return { dash, dashOffset: -start, id: slices[i]!.id, color: palette[i] ?? colors.blue };
    });
  }, [segments, slices, palette, colors.blue, circ]);

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: colors.text }]}>Структура операций</Text>
      <View style={styles.row}>
        <View style={styles.donutBox}>
          <Svg width={size} height={size}>
            <G>
              <Circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                stroke={colors.border}
                strokeWidth={strokeWidth}
                fill="none"
                opacity={0.45}
              />
            </G>
            {total > 0
              ? arcItems.map(({ dash, dashOffset, id, color }) => {
                  if (dash <= 0) return null;
                  return (
                    <G key={id}>
                      <Circle
                        cx={size / 2}
                        cy={size / 2}
                        r={r}
                        stroke={color}
                        strokeWidth={strokeWidth}
                        fill="none"
                        strokeDasharray={`${dash} ${circ - dash}`}
                        strokeDashoffset={dashOffset}
                        transform={rotate}
                        strokeLinecap="round"
                      />
                    </G>
                  );
                })
              : null}
          </Svg>
          <View style={[styles.centerText, { width: size, height: size }]} pointerEvents="none">
            <Text style={[styles.centerVal, { color: colors.text }]} numberOfLines={1}>
              {total > 0 ? formatShort(total) : '—'}
            </Text>
            <Text style={[styles.centerSub, { color: colors.muted }]} numberOfLines={1}>
              всего
            </Text>
          </View>
        </View>
        <View style={styles.legend}>
          {slices.map((s, i) => (
            <View key={s.id} style={styles.legendRow}>
              <View style={[styles.dot, { backgroundColor: palette[i] ?? colors.blue }]} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.legLab, { color: colors.muted }]} numberOfLines={1}>
                  {s.label}
                </Text>
                <Text style={[styles.legVal, { color: colors.text }]} numberOfLines={1}>
                  {s.value > 0 ? `${formatShort(s.value)} · ${total > 0 ? ((s.value / total) * 100).toFixed(0) : 0}%` : '—'}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 14 },
  title: { fontWeight: '800', fontSize: 13, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  donutBox: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  centerText: {
    position: 'absolute',
    left: 0,
    top: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerVal: { fontWeight: '900', fontSize: 12 },
  centerSub: { fontWeight: '700', fontSize: 10, marginTop: 2 },
  legend: { flex: 1, gap: 8 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legLab: { fontSize: 11, fontWeight: '700' },
  legVal: { fontSize: 13, fontWeight: '800', marginTop: 2 },
});
