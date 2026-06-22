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
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { softUiSelectionHaptic } from '../utils/softUiHaptics';

const CYCLES = 3;

export type MarketCategoryTab = { id: string; label: string };

type Props = {
  tabs: MarketCategoryTab[];
  selectedId: string;
  onChange: (id: string) => void;
  /** Пейджер экрана — `waitFor`, чтобы вертикальный скролл не перехватывал карусель. */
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

export function MarketCategoryWheel({ tabs, selectedId, onChange, forwardedListRef, colors }: Props) {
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

  /** Чуть шире плитки продуктов — длинные подписи категорий. */
  const itemW = Math.min(152, Math.max(112, Math.floor(windowWidth * 0.38)));
  const sidePad = Math.max(0, (windowWidth - itemW) / 2);
  const n = tabs.length;

  const data = useMemo(() => {
    if (n === 0) return [];
    return Array.from({ length: n * CYCLES }, (_, i) => tabs[i % n]!);
  }, [n, tabs]);

  const scrollToId = useCallback(
    (id: string, animated: boolean) => {
      if (n === 0) return;
      const mi = tabs.findIndex((t) => t.id === id);
      if (mi < 0) return;
      const index = n + mi;
      listRef.current?.scrollToOffset({
        offset: index * itemW,
        animated,
      });
    },
    [itemW, n, tabs]
  );

  useEffect(() => {
    if (n === 0) return;
    const id = requestAnimationFrame(() => {
      scrollToId(selectedId, false);
    });
    return () => cancelAnimationFrame(id);
  }, [n, selectedId, scrollToId, tabs]);

  const onMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (n === 0) return;
      const x = e.nativeEvent.contentOffset.x;
      let idx = Math.round(x / itemW);
      idx = Math.max(0, Math.min(data.length - 1, idx));
      const mi = idx % n;
      const next = tabs[mi]!;
      if (next.id !== selectedId) onChange(next.id);

      if (idx < n) {
        listRef.current?.scrollToOffset({ offset: (idx + n) * itemW, animated: false });
      } else if (idx >= 2 * n) {
        listRef.current?.scrollToOffset({ offset: (idx - n) * itemW, animated: false });
      }
    },
    [data.length, itemW, n, onChange, selectedId, tabs]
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

  if (n === 0) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.ring}>
        <GHFlatList
          ref={setListRef}
          data={data}
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item, index) => `${item.id}-${index}`}
          getItemLayout={getItemLayout}
          snapToInterval={itemW}
          snapToAlignment="start"
          decelerationRate="fast"
          contentContainerStyle={{ paddingHorizontal: sidePad, paddingVertical: 2 }}
          onMomentumScrollEnd={onMomentumScrollEnd}
          renderItem={({ item }: { item: MarketCategoryTab }) => {
            const on = item.id === selectedId;
            return (
              <Pressable
                style={[styles.item, on && styles.itemOn]}
                onPress={() => {
                  softUiSelectionHaptic({ softUi, intensity: softUiIntensity, reduceMotion });
                  const mi = tabs.findIndex((t) => t.id === item.id);
                  if (mi < 0) return;
                  listRef.current?.scrollToOffset({ offset: (n + mi) * itemW, animated: true });
                  onChange(item.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={item.label}
              >
                <Text style={[styles.itemLbl, on && styles.itemLblOn]} numberOfLines={2}>
                  {item.label}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>
    </View>
  );
}
