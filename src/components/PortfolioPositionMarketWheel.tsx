import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { FlatList as GHFlatList } from 'react-native-gesture-handler';
import { MARKET_TAB_LABEL } from '../constants/marketPresets';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import type { Market } from '../types';
import { softUiSelectionHaptic } from '../utils/softUiHaptics';

const MARKETS: Market[] = ['moex', 'bonds', 'futures', 'funds', 'crypto', 'global', 'metals'];

export type PortfolioMarketFilter = 'all' | Market;

const FILTERS: PortfolioMarketFilter[] = ['all', ...MARKETS];

const CYCLES = 3;

type Props = {
  value: PortfolioMarketFilter;
  onChange: (v: PortfolioMarketFilter) => void;
};

function filterLabel(f: PortfolioMarketFilter): string {
  if (f === 'all') return 'Все';
  return MARKET_TAB_LABEL[f];
}

/**
 * Горизонтальный «барабан» категорий позиций (как колесо рынка): бесконечная прокрутка по кругу.
 */
export function PortfolioPositionMarketWheel({ value, onChange }: Props) {
  const { colors, tokens, softUi } = useTheme();
  const { softUiIntensity, reduceMotion } = usePrefs();
  const { width: windowWidth } = useWindowDimensions();
  const listRef = useRef<GHFlatList | null>(null);
  const itemW = Math.min(148, Math.max(108, Math.floor(windowWidth * 0.39)));
  const sidePad = Math.max(0, (windowWidth - itemW) / 2);
  const n = FILTERS.length;
  const data = useMemo(
    () => Array.from({ length: n * CYCLES }, (_, i) => FILTERS[i % n]!),
    [n]
  );

  const scrollToFilter = useCallback(
    (f: PortfolioMarketFilter, animated: boolean) => {
      const mi = FILTERS.indexOf(f);
      if (mi < 0) return;
      const index = n + mi;
      listRef.current?.scrollToOffset({
        offset: index * itemW,
        animated,
      });
    },
    [itemW, n]
  );

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      scrollToFilter(value, false);
    });
    return () => cancelAnimationFrame(id);
  }, [value, scrollToFilter]);

  const onMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      let idx = Math.round(x / itemW);
      idx = Math.max(0, Math.min(data.length - 1, idx));
      const mi = idx % n;
      const next = FILTERS[mi]!;
      if (next !== value) onChange(next);

      if (idx < n) {
        listRef.current?.scrollToOffset({ offset: (idx + n) * itemW, animated: false });
      } else if (idx >= 2 * n) {
        listRef.current?.scrollToOffset({ offset: (idx - n) * itemW, animated: false });
      }
    },
    [data.length, itemW, n, onChange, value]
  );

  const getItemLayout = useCallback(
    (_: unknown, index: number) => ({
      length: itemW,
      offset: index * itemW,
      index,
    }),
    [itemW]
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          marginHorizontal: -tokens.space.sm,
        },
        ring: {
          borderRadius: 999,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.card,
          paddingVertical: 9,
          marginTop: 4,
          overflow: 'hidden',
        },
        item: {
          width: itemW,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 8,
          minHeight: 50,
        },
        itemOn: {
          backgroundColor: `${colors.blue}20`,
          borderRadius: 14,
          marginVertical: 2,
        },
        itemLbl: {
          color: colors.muted,
          fontSize: 12,
          fontWeight: '700',
          textAlign: 'center',
        },
        itemLblOn: {
          color: colors.text,
          fontWeight: '900',
          fontSize: 12.5,
        },
      }),
    [colors, itemW, tokens.space.md]
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.ring}>
        <GHFlatList
          ref={listRef}
          data={data}
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item, index) => `${item}-${index}`}
          getItemLayout={getItemLayout}
          snapToInterval={itemW}
          snapToAlignment="start"
          decelerationRate="fast"
          contentContainerStyle={{ paddingHorizontal: sidePad, paddingVertical: 2 }}
          onMomentumScrollEnd={onMomentumScrollEnd}
          renderItem={({ item }: { item: PortfolioMarketFilter }) => {
            const on = item === value;
            return (
              <Pressable
                style={[styles.item, on && styles.itemOn]}
                onPress={() => {
                  softUiSelectionHaptic({ softUi, intensity: softUiIntensity, reduceMotion });
                  onChange(item);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={filterLabel(item)}
              >
                <Text style={[styles.itemLbl, on && styles.itemLblOn]} numberOfLines={2}>
                  {filterLabel(item)}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>
    </View>
  );
}
