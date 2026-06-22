import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  candlePresetByKey,
  linePresetByKey,
  QUICK_CHART_PRESETS_CANDLE,
  QUICK_CHART_PRESETS_LINE,
} from '../../constants/chartTimeMenu';
import type { ChartDisplayMode } from '../PriceChart';

type Theme = {
  text: string;
  muted: string;
  border: string;
  blue: string;
  card: string;
  surfaceMuted: string;
};

type Props = {
  carouselWidth: number;
  chartMode: ChartDisplayMode;
  onChartModeChange: (m: ChartDisplayMode) => void;
  linePresetKey: string;
  candlePresetKey: string;
  onLinePresetKey: (key: string) => void;
  onCandlePresetKey: (key: string) => void;
  colors: Theme;
  isDark: boolean;
};

const PERIOD_ICONS = [
  'today-outline',
  'calendar-outline',
  'calendar-number-outline',
  'stats-chart-outline',
  'infinite-outline',
] as const;

const ICON_MODE_LINE = 'analytics-outline' as const;
const ICON_MODE_CANDLE = 'bar-chart-outline' as const;
const ICON_MODE_HEIKIN = 'layers-outline' as const;
const ICON_MODE_BARS = 'reorder-four-outline' as const;

const MODE_ITEMS = [
  { mode: 'line' as const, label: 'Линия', icon: ICON_MODE_LINE },
  { mode: 'candle' as const, label: 'Свечи', icon: ICON_MODE_CANDLE },
  { mode: 'heikin' as const, label: 'Heikin', icon: ICON_MODE_HEIKIN },
  { mode: 'bars' as const, label: 'Бары', icon: ICON_MODE_BARS },
];

/** Ширина одной колонки (иконка + подпись). */
const COL_W = 56;
/** Зазор между колонками — шаг snap = COL_W + COL_GAP. */
const COL_GAP = 8;
const SNAP = COL_W + COL_GAP;

const ICON_SIZE = 14;
const RING = 30;

/** Список периодов не сбрасываем при смене только типа OHLC (свечи / Heikin / бары). */
const PERIOD_LIST_KEY_LINE = 'period-line';
const PERIOD_LIST_KEY_OHLC = 'period-ohlc';

export function ChartCarouselControls({
  carouselWidth,
  chartMode,
  onChartModeChange,
  linePresetKey,
  candlePresetKey,
  onLinePresetKey,
  onCandlePresetKey,
  colors,
  isDark,
}: Props) {
  const timeRef = useRef<FlatList>(null);
  const modeRef = useRef<FlatList>(null);

  const isLineMode = chartMode === 'line';
  const timeList = isLineMode ? QUICK_CHART_PRESETS_LINE : QUICK_CHART_PRESETS_CANDLE;
  const currentPresetKey = isLineMode ? linePresetKey : candlePresetKey;
  const timeActiveIndex = Math.max(
    0,
    timeList.findIndex((p) => p.key === currentPresetKey)
  );

  const modeActiveIndex = Math.max(
    0,
    MODE_ITEMS.findIndex((m) => m.mode === chartMode)
  );

  /** Центрируем ячейку ширины SNAP (как у picker), иначе snap и индекс «ломаются» и лист улетает к краю. */
  const timeSidePad = Math.max(0, (carouselWidth - SNAP) / 2);
  const modeSidePad = Math.max(0, (carouselWidth - SNAP) / 2);

  const getSnapItemLayout = useCallback(
    (_: unknown, index: number) => ({
      length: SNAP,
      offset: index * SNAP,
      index,
    }),
    []
  );

  const onTimeScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      const idx = Math.min(
        timeList.length - 1,
        Math.max(0, Math.round(x / SNAP))
      );
      const list = isLineMode ? QUICK_CHART_PRESETS_LINE : QUICK_CHART_PRESETS_CANDLE;
      const item = list[idx];
      if (!item) return;
      const cur = isLineMode ? linePresetKey : candlePresetKey;
      if (item.key === cur) return;
      Haptics.selectionAsync().catch(() => {});
      if (isLineMode) onLinePresetKey(item.key);
      else onCandlePresetKey(item.key);
    },
    [
      timeList.length,
      isLineMode,
      linePresetKey,
      candlePresetKey,
      onLinePresetKey,
      onCandlePresetKey,
    ]
  );

  const onModeScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      const idx = Math.min(
        MODE_ITEMS.length - 1,
        Math.max(0, Math.round(x / SNAP))
      );
      const item = MODE_ITEMS[idx];
      if (!item || item.mode === chartMode) return;
      Haptics.selectionAsync().catch(() => {});
      onChartModeChange(item.mode);
    },
    [chartMode, onChartModeChange]
  );

  const scrollToMode = useCallback(
    (index: number) => {
      const item = MODE_ITEMS[index];
      if (!item) return;
      if (index === modeActiveIndex) return;
      Haptics.selectionAsync().catch(() => {});
      onChartModeChange(item.mode);
    },
    [modeActiveIndex, onChartModeChange]
  );

  const scrollToTime = useCallback(
    (index: number) => {
      const list = isLineMode ? QUICK_CHART_PRESETS_LINE : QUICK_CHART_PRESETS_CANDLE;
      const item = list[index];
      if (!item) return;
      if (index === timeActiveIndex) return;
      timeRef.current?.scrollToOffset({ offset: index * SNAP, animated: true });
      Haptics.selectionAsync().catch(() => {});
      if (isLineMode) onLinePresetKey(item.key);
      else onCandlePresetKey(item.key);
    },
    [isLineMode, timeActiveIndex, onLinePresetKey, onCandlePresetKey]
  );

  const onScrollToIndexFailed = useCallback((info: { index: number }) => {
    setTimeout(() => {
      timeRef.current?.scrollToOffset({ offset: info.index * SNAP, animated: true });
    }, 120);
  }, []);

  const onModeScrollToIndexFailed = useCallback((info: { index: number }) => {
    setTimeout(() => {
      modeRef.current?.scrollToOffset({ offset: info.index * SNAP, animated: true });
    }, 120);
  }, []);

  /** Плавная подскролл к выбранному режиму при смене снаружи или после монтирования. */
  useEffect(() => {
    const idx = Math.max(0, MODE_ITEMS.findIndex((m) => m.mode === chartMode));
    const t = setTimeout(() => {
      modeRef.current?.scrollToOffset({ offset: idx * SNAP, animated: true });
    }, Platform.OS === 'android' ? 50 : 16);
    return () => clearTimeout(t);
  }, [chartMode]);

  /** Плавный переход к сохранённому пресету при смене линия ↔ свечи (список периодов тот же ключ внутри OHLC). */
  useEffect(() => {
    const list = isLineMode ? QUICK_CHART_PRESETS_LINE : QUICK_CHART_PRESETS_CANDLE;
    const key = isLineMode ? linePresetKey : candlePresetKey;
    const idx = Math.max(0, list.findIndex((p) => p.key === key));
    const t = setTimeout(() => {
      timeRef.current?.scrollToOffset({ offset: idx * SNAP, animated: true });
    }, Platform.OS === 'android' ? 50 : 16);
    return () => clearTimeout(t);
  }, [isLineMode, linePresetKey, candlePresetKey]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: { marginBottom: 8 },
        rowLabel: {
          fontSize: 9,
          fontWeight: '800',
          color: colors.muted,
          letterSpacing: 0.6,
          textTransform: 'uppercase',
          marginBottom: 4,
        },
        carouselRowWrap: {
          minHeight: 72,
        },
        modeHit: { padding: 2 },
        timePressPad: { padding: 2 },
        modeRing: {
          width: RING,
          height: RING,
          borderRadius: RING / 2,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        modeRingOn: {
          borderColor: colors.blue,
          backgroundColor: isDark ? 'rgba(88,166,255,0.16)' : 'rgba(9,105,218,0.1)',
        },
        modeRingDim: {
          opacity: 0.42,
        },
        timeCell: {
          width: SNAP,
          alignItems: 'center',
        },
        timeCol: {
          width: COL_W,
          alignItems: 'center',
        },
        timeHit: {
          width: RING,
          height: RING,
          borderRadius: RING / 2,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        timeHitOn: {
          borderColor: colors.blue,
          backgroundColor: isDark ? 'rgba(88,166,255,0.16)' : 'rgba(9,105,218,0.1)',
        },
        timeHitDim: {
          opacity: 0.42,
        },
        periodCaption: {
          marginTop: 3,
          fontSize: 8,
          lineHeight: 10,
          fontWeight: '600',
          color: colors.muted,
          textAlign: 'center',
          width: COL_W,
        },
        periodCaptionOn: {
          color: colors.blue,
          fontWeight: '700',
        },
      }),
    [colors, isDark]
  );

  const renderModeItem = useCallback(
    ({
      item,
      index,
    }: {
      item: (typeof MODE_ITEMS)[number];
      index: number;
    }) => {
      const active = index === modeActiveIndex;
      return (
        <View style={styles.timeCell}>
          <View style={styles.timeCol}>
            <Pressable
              onPress={() => scrollToMode(index)}
              style={styles.modeHit}
              accessibilityRole="button"
              accessibilityLabel={`Режим ${item.label}`}
              accessibilityState={{ selected: active }}
            >
              <View style={[styles.modeRing, active ? styles.modeRingOn : styles.modeRingDim]}>
                <Ionicons
                  name={item.icon}
                  size={ICON_SIZE}
                  color={active ? colors.blue : colors.muted}
                />
              </View>
            </Pressable>
            <Text
              style={[styles.periodCaption, active && styles.periodCaptionOn]}
              numberOfLines={2}
            >
              {item.label}
            </Text>
          </View>
        </View>
      );
    },
    [colors.blue, colors.muted, modeActiveIndex, scrollToMode, styles]
  );

  const renderTimeItem = useCallback(
    ({
      item,
      index,
    }: {
      item: { key: string; shortLabel: string };
      index: number;
    }) => {
      const icon = PERIOD_ICONS[index] ?? 'ellipse-outline';
      const full =
        chartMode === 'line'
          ? linePresetByKey(item.key)?.label
          : candlePresetByKey(item.key)?.label;
      const active = index === timeActiveIndex;
      const caption = full ?? item.shortLabel;
      return (
        <View style={styles.timeCell}>
          <View style={styles.timeCol}>
            <Pressable
              onPress={() => scrollToTime(index)}
              style={styles.timePressPad}
              accessibilityRole="button"
              accessibilityLabel={full ? `${item.shortLabel}, ${full}` : `Период ${item.shortLabel}`}
            >
              <View
                style={[
                  styles.timeHit,
                  active ? styles.timeHitOn : styles.timeHitDim,
                ]}
              >
                <Ionicons
                  name={icon}
                  size={ICON_SIZE}
                  color={active ? colors.blue : colors.muted}
                />
              </View>
            </Pressable>
            <Text
              style={[styles.periodCaption, active && styles.periodCaptionOn]}
              numberOfLines={2}
            >
              {caption}
            </Text>
          </View>
        </View>
      );
    },
    [chartMode, colors.blue, colors.muted, scrollToTime, styles, timeActiveIndex]
  );

  return (
    <View style={styles.wrap}>
      <Text style={styles.rowLabel}>График</Text>

      <View style={styles.carouselRowWrap}>
        <FlatList
          ref={modeRef}
          data={MODE_ITEMS}
          horizontal
          pagingEnabled={false}
          snapToInterval={SNAP}
          snapToAlignment="start"
          decelerationRate="normal"
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => item.mode}
          renderItem={renderModeItem}
          getItemLayout={getSnapItemLayout}
          initialNumToRender={MODE_ITEMS.length}
          onMomentumScrollEnd={onModeScrollEnd}
          onScrollToIndexFailed={onModeScrollToIndexFailed}
          style={{ width: carouselWidth }}
          contentContainerStyle={{ paddingHorizontal: modeSidePad }}
          overScrollMode="never"
        />
      </View>

      <Text style={styles.rowLabel}>Период</Text>
      <View style={styles.carouselRowWrap}>
        <FlatList
          key={isLineMode ? PERIOD_LIST_KEY_LINE : PERIOD_LIST_KEY_OHLC}
          ref={timeRef}
          data={timeList}
          horizontal
          pagingEnabled={false}
          snapToInterval={SNAP}
          snapToAlignment="start"
          decelerationRate="normal"
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => item.key}
          renderItem={renderTimeItem}
          getItemLayout={getSnapItemLayout}
          initialNumToRender={timeList.length}
          onMomentumScrollEnd={onTimeScrollEnd}
          onScrollToIndexFailed={onScrollToIndexFailed}
          style={{ width: carouselWidth }}
          contentContainerStyle={{ paddingHorizontal: timeSidePad }}
          overScrollMode="never"
        />
      </View>
    </View>
  );
}
