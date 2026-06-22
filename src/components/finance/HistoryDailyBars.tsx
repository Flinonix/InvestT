import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { DayBucket } from '../../utils/historyPeriodAggregates';
import { chartGridStroke } from '../../theme/chartTheme';
import type { ThemeColors } from '../../theme/theme';

const CHART_H = 112;
const COL_W = 15;
const GAP = 5;
const PAD = 8;
const MIN_BAR_H = 4;

type Props = {
  buckets: DayBucket[];
  colors: ThemeColors;
  formatShort: (n: number) => string;
};

export function HistoryDailyBars({ buckets, colors, formatShort }: Props) {
  const [selected, setSelected] = useState<number | null>(null);
  const [viewportW, setViewportW] = useState(320);

  const onLayout = (e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    if (width > 0) setViewportW(width);
  };

  const { bars, maxAbs } = useMemo(() => {
    const nets = buckets.map((b) => b.income - b.expense);
    const maxAbs0 = Math.max(1, ...nets.map((n) => Math.abs(n)));
    return { bars: nets, maxAbs: maxAbs0 };
  }, [buckets]);

  const n = Math.max(1, buckets.length);
  const contentW = PAD * 2 + n * COL_W + Math.max(0, n - 1) * GAP;
  const scrolls = contentW > viewportW + 4;
  const grid = chartGridStroke(colors);

  const toggleSelect = (i: number) => {
    setSelected((s) => (s === i ? null : i));
  };

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      <Text style={[styles.title, { color: colors.text }]}>По дням (чистый поток)</Text>
      {scrolls ? (
        <Text style={[styles.hint, { color: colors.muted }]}>
          Прокрутите график, чтобы увидеть все дни периода
        </Text>
      ) : null}
      <ScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { minWidth: Math.max(viewportW, contentW), paddingHorizontal: PAD },
        ]}
      >
        <View style={[styles.chartBlock, { width: contentW - PAD * 2 }]}>
          <View style={[styles.chartArea, { height: CHART_H }]}>
            <View style={[styles.midLine, { backgroundColor: grid }]} />
            {bars.map((net, i) => {
              const hRaw = maxAbs > 0 ? (Math.abs(net) / maxAbs) * (CHART_H / 2 - 10) : 0;
              const h = net === 0 ? 2 : Math.max(MIN_BAR_H, hRaw);
              const pos = net >= 0;
              const isSel = selected === i;
              return (
                <Pressable
                  key={buckets[i]!.dayStartMs}
                  accessibilityRole="button"
                  accessibilityLabel={`День ${buckets[i]!.label}, ${formatShort(net)}`}
                  onPress={() => toggleSelect(i)}
                  style={[styles.col, { width: COL_W, height: CHART_H, marginRight: i < n - 1 ? GAP : 0 }]}
                >
                  <View style={styles.colInner}>
                    {pos ? (
                      <View
                        style={[
                          styles.barUp,
                          {
                            height: h,
                            backgroundColor: colors.green,
                            opacity: isSel ? 1 : 0.88,
                            borderWidth: isSel ? 2 : 0,
                            borderColor: colors.blue,
                          },
                        ]}
                      />
                    ) : (
                      <View
                        style={[
                          styles.barDown,
                          {
                            height: h,
                            backgroundColor: colors.red,
                            opacity: isSel ? 1 : 0.88,
                            borderWidth: isSel ? 2 : 0,
                            borderColor: colors.blue,
                          },
                        ]}
                      />
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.labelsRow}>
            {buckets.map((b, i) => (
              <Pressable
                key={`lab-${b.dayStartMs}`}
                style={[styles.labCol, { width: COL_W, marginRight: i < n - 1 ? GAP : 0 }]}
                onPress={() => toggleSelect(i)}
              >
                <Text style={[styles.axisLab, { color: colors.muted }]} numberOfLines={1}>
                  {b.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
      {selected != null && buckets[selected] ? (
        <View style={[styles.tooltip, { borderColor: colors.border, backgroundColor: colors.card }]}>
          <Text style={[styles.tooltipVal, { color: colors.text }]}>
            {formatShort(buckets[selected]!.income - buckets[selected]!.expense)}
          </Text>
          <Text style={[styles.tooltipSub, { color: colors.muted }]}>{buckets[selected]!.label}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 4 },
  title: { fontWeight: '800', fontSize: 13, marginBottom: 6 },
  hint: { fontSize: 11, fontWeight: '600', marginBottom: 8 },
  scrollContent: { flexGrow: 1 },
  chartBlock: { alignSelf: 'center' },
  chartArea: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    position: 'relative',
  },
  midLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: StyleSheet.hairlineWidth * 2,
    marginTop: -StyleSheet.hairlineWidth,
    opacity: 0.75,
    zIndex: 0,
  },
  col: { zIndex: 1 },
  colInner: {
    width: '100%',
    height: CHART_H,
    position: 'relative',
  },
  barUp: {
    position: 'absolute',
    bottom: CHART_H / 2,
    width: '100%',
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    minHeight: MIN_BAR_H,
  },
  barDown: {
    position: 'absolute',
    top: CHART_H / 2,
    width: '100%',
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    minHeight: MIN_BAR_H,
  },
  labelsRow: { flexDirection: 'row', marginTop: 6, alignItems: 'flex-start' },
  labCol: { alignItems: 'center' },
  axisLab: { fontSize: 10, fontWeight: '700' },
  tooltip: {
    marginTop: 10,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tooltipVal: { fontWeight: '900', fontSize: 15, textAlign: 'center' },
  tooltipSub: { fontWeight: '700', fontSize: 11, textAlign: 'center', marginTop: 2 },
});
