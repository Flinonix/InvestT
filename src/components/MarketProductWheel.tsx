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

/** Три копии списка: средняя — рабочая зона; крайние — для бесшовного цикла. */
const CYCLES = 3;

type Props = {
  market: Market;
  onChange: (m: Market) => void;
  /** Ref на список категорий — пейджер экрана ставит `waitFor`, чтобы свайп страницы не перехватывал жест колеса. */
  forwardedListRef?: React.MutableRefObject<GHFlatList | null>;
  colors: {
    text: string;
    muted: string;
    border: string;
    card: string;
    blue: string;
    bg: string;
  };
};

export function MarketProductWheel({ market, onChange, forwardedListRef, colors }: Props) {
  const { softUi } = useTheme();
  const { softUiIntensity, reduceMotion } = usePrefs();
  const { width: windowWidth } = useWindowDimensions();
  const listRef = useRef<GHFlatList | null>(null);
  const setListRef = useCallback(
    (node: GHFlatList | null) => {
      listRef.current = node;
      if (forwardedListRef) forwardedListRef.current = node;
    },
    [forwardedListRef]
  );
  const itemW = Math.min(132, Math.max(104, Math.floor(windowWidth * 0.34)));
  const sidePad = Math.max(0, (windowWidth - itemW) / 2);
  const n = MARKETS.length;
  const data = useMemo(
    () => Array.from({ length: n * CYCLES }, (_, i) => MARKETS[i % n]!),
    [n]
  );

  const scrollToMarket = useCallback(
    (m: Market, animated: boolean) => {
      const mi = MARKETS.indexOf(m);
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
      scrollToMarket(market, false);
    });
    return () => cancelAnimationFrame(id);
  }, [market, scrollToMarket]);

  const onMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      let idx = Math.round(x / itemW);
      idx = Math.max(0, Math.min(data.length - 1, idx));
      const mi = idx % n;
      const next = MARKETS[mi]!;
      if (next !== market) onChange(next);

      if (idx < n) {
        listRef.current?.scrollToOffset({ offset: (idx + n) * itemW, animated: false });
      } else if (idx >= 2 * n) {
        listRef.current?.scrollToOffset({ offset: (idx - n) * itemW, animated: false });
      }
    },
    [data.length, itemW, market, n, onChange]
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
          marginHorizontal: -16,
        },
        ring: {
          borderRadius: 999,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.card,
          paddingVertical: 10,
          marginTop: 4,
          overflow: 'hidden',
        },
        item: {
          width: itemW,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 6,
          minHeight: 52,
        },
        itemOn: {
          backgroundColor: `${colors.blue}18`,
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
          fontSize: 13,
        },
      }),
    [colors, itemW]
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.ring}>
        <GHFlatList
          ref={setListRef}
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
          renderItem={({ item }: { item: Market }) => {
            const on = item === market;
            return (
              <Pressable
                style={[styles.item, on && styles.itemOn]}
                onPress={() => {
                  softUiSelectionHaptic({ softUi, intensity: softUiIntensity, reduceMotion });
                  onChange(item);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={MARKET_TAB_LABEL[item]}
              >
                <Text style={[styles.itemLbl, on && styles.itemLblOn]} numberOfLines={2}>
                  {MARKET_TAB_LABEL[item]}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>
    </View>
  );
}
