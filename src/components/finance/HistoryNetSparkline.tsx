import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import type { DayBucket } from '../../utils/historyPeriodAggregates';
import { chartGridStroke } from '../../theme/chartTheme';
import type { ThemeColors } from '../../theme/theme';

const H0 = 56;
const PAD = 6;
const MIN_STEP = 5;

type Props = {
  buckets: DayBucket[];
  colors: ThemeColors;
};

/** Мини-линия по дням: кумулятивный чистый поток за период. При многих точках — горизонтальная прокрутка. */
export function HistoryNetSparkline({ buckets, colors }: Props) {
  const [viewportW, setViewportW] = useState(300);
  const onLayout = (e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    if (width > 0) setViewportW(width);
  };

  const { points, svgW, scrolls } = useMemo(() => {
    const nets = buckets.map((b) => b.income - b.expense);
    let cum = 0;
    const series = nets.map((n) => {
      cum += n;
      return cum;
    });
    if (series.length === 0) return { points: '', svgW: viewportW, scrolls: false };

    const minV = Math.min(...series, 0);
    const maxV = Math.max(...series, 0);
    const span = Math.max(1e-6, maxV - minV);

    const n = series.length;
    const innerMin = n <= 1 ? 0 : (n - 1) * MIN_STEP;
    const innerW = Math.max(viewportW - PAD * 2, innerMin);
    const svgW0 = PAD * 2 + innerW;
    const scrolls0 = svgW0 > viewportW + 2;

    const step = n <= 1 ? 0 : innerW / (n - 1);
    const pts = series
      .map((v, i) => {
        const x = PAD + i * step;
        const t = (v - minV) / span;
        const y = PAD + (1 - t) * (H0 - PAD * 2);
        return `${x},${y}`;
      })
      .join(' ');

    return { points: pts, svgW: svgW0, scrolls: scrolls0 };
  }, [buckets, viewportW]);

  const grid = chartGridStroke(colors);

  const svgInner = (
    <Svg width={svgW} height={H0}>
      <Polyline
        points={`${PAD},${H0 / 2} ${svgW - PAD},${H0 / 2}`}
        fill="none"
        stroke={grid}
        strokeWidth={1}
        opacity={0.5}
      />
      {points ? (
        <Polyline
          points={points}
          fill="none"
          stroke={colors.blue}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </Svg>
  );

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      <Text style={[styles.title, { color: colors.text }]}>Динамика (накопленный итог)</Text>
      {scrolls ? (
        <Text style={[styles.hint, { color: colors.muted }]}>
          Прокрутите, если точек много
        </Text>
      ) : null}
      {scrolls ? (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ minWidth: viewportW }}
        >
          {svgInner}
        </ScrollView>
      ) : (
        svgInner
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 14 },
  title: { fontWeight: '800', fontSize: 13, marginBottom: 6 },
  hint: { fontSize: 11, fontWeight: '600', marginBottom: 6 },
});
