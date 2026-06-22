import { Ionicons } from '@expo/vector-icons';
import type { CompositeNavigationProp } from '@react-navigation/native';
import { useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { androidFlatListPerf } from '../utils/androidPerf';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AssetIcon } from './AssetIcon';
import { QuoteTick } from './QuoteTick';
import { usePortfolio } from '../context/PortfolioContext';
import { useTheme } from '../context/ThemeContext';
import { useWatchlist } from '../context/WatchlistContext';
import { useMarketQuotes } from '../hooks/useMarketQuotes';
import { FAB_GAP_ABOVE_TAB_BAR, FLOATING_TAB_BAR_EXTRA_PAD } from '../navigation/FloatingMainTabBar';
import { fabShadowStyle } from '../theme/surfaces';
import { softElevation } from '../theme/elevation';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';
import { MARKET_TAB_LABEL } from '../constants/marketPresets';
import { raisedRow } from '../theme/viewStyles';
import type { Market } from '../types';
import { holdingKey } from '../utils/portfolio';

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

const MARKET_ORDER: Market[] = ['moex', 'bonds', 'futures', 'funds', 'crypto', 'global', 'metals'];

function mkDesc(m: Market, label: string, symbol: string): string {
  switch (m) {
    case 'moex':
      return `Акция MOEX: ${label}`;
    case 'bonds':
      return `Облигация (TQOB): ${label}`;
    case 'futures':
      return `Фьючерсы FORTS (RFUD): ${label}`;
    case 'funds':
      return `ETF / БПИФ (TQTF): ${label}`;
    case 'crypto':
      return `Binance Spot: ${symbol}`;
    case 'global':
      return `Мир (Yahoo/Stooq): ${label}`;
    case 'metals':
      return `Металлы MOEX (FORTS): ${label}`;
  }
}

type MarketFilter = 'all' | Market;

function FilterChips({
  value,
  onChange,
  colors,
  isDark,
}: {
  value: MarketFilter;
  onChange: (v: MarketFilter) => void;
  colors: {
    border: string;
    card: string;
    surfaceMuted: string;
    text: string;
    muted: string;
  };
  isDark: boolean;
}) {
  const { tokens } = useTheme();
  const chips: { id: MarketFilter; label: string }[] = [
    { id: 'all', label: 'Все' },
    ...MARKET_ORDER.map((m) => ({ id: m, label: MARKET_TAB_LABEL[m] })),
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{
        gap: tokens.space.sm,
        paddingVertical: tokens.space.xs,
        paddingRight: tokens.space.sm,
      }}
    >
      {chips.map((c) => {
        const on = value === c.id;
        return (
          <Pressable
            key={String(c.id)}
            onPress={() => onChange(c.id)}
            style={[
              {
                paddingHorizontal: tokens.space.md,
                paddingVertical: tokens.space.sm,
                borderRadius: 999,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
                backgroundColor: on ? colors.card : colors.surfaceMuted,
                ...(on ? softElevation(isDark) : {}),
              },
            ]}
          >
            <Text style={{ color: on ? colors.text : colors.muted, fontWeight: '800', fontSize: 13 }}>
              {c.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

type PortfolioQuickFabProps = {
  /** Открыть поиск по тикеру / списку (экран «Рынок»). */
  onOpenSearch?: () => void;
  /** Встроить в нижний ряд (экран «Рынки») — без absolute, вровень с табами. */
  embedBottomBar?: boolean;
};

export function PortfolioQuickFab({ onOpenSearch, embedBottomBar = false }: PortfolioQuickFabProps) {
  const nav = useNavigation<Nav>();
  const { colors, isDark, tokens, softUi, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();
  const { items: watchlist } = useWatchlist();
  const { holdings } = usePortfolio();

  const [dialOpen, setDialOpen] = useState(false);
  const [watchOpen, setWatchOpen] = useState(false);
  const [holdingsOpen, setHoldingsOpen] = useState(false);
  const [watchFilter, setWatchFilter] = useState<MarketFilter>('all');
  const [holdingsFilter, setHoldingsFilter] = useState<MarketFilter>('all');

  const styles = useMemo(
    () =>
      StyleSheet.create({
        fabWrap: embedBottomBar
          ? {
              position: 'relative',
              zIndex: 50,
              elevation: 8,
              alignItems: 'center',
              justifyContent: 'center',
            }
          : {
              position: 'absolute',
              right: tokens.space.lg,
              /** Плавающая капсула табов + зазор, как у FAB в кошельке */
              bottom: insets.bottom + FLOATING_TAB_BAR_EXTRA_PAD + FAB_GAP_ABOVE_TAB_BAR,
              zIndex: 50,
              elevation: 8,
              alignItems: 'flex-end',
            },
        fabMain: {
          width: tokens.space.fab,
          height: tokens.space.fab,
          borderRadius: tokens.space.fab / 2,
          backgroundColor: colors.blue,
          alignItems: 'center',
          justifyContent: 'center',
          ...fabShadowStyle(),
        },
        fabMainOn: {
          backgroundColor: colors.card,
          borderWidth: 2,
          borderColor: colors.blue,
        },
        fabSub: {
          width: tokens.space.xxxxxl,
          height: tokens.space.xxxxxl,
          borderRadius: tokens.space.xxxxxl / 2,
          marginBottom: tokens.space.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.card,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          ...softElevation(isDark),
        },
        backdrop: {
          ...StyleSheet.absoluteFillObject,
          backgroundColor: 'rgba(0,0,0,0.2)',
          zIndex: 40,
        },
        modalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        sheet: {
          backgroundColor: modalSurface(colors.bg),
          borderTopLeftRadius: tokens.radii.xxl,
          borderTopRightRadius: tokens.radii.xxl,
          paddingHorizontal: tokens.space.lg,
          paddingTop: tokens.space.md,
          maxHeight: '88%',
          borderWidth: 1,
          borderColor: colors.border,
        },
        sheetHeader: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: tokens.space.sm,
        },
        sheetTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
        sep: { height: 1, backgroundColor: colors.border },
        marketRow: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.md,
          ...raisedRow(colors, isDark, tokens, softUi),
        },
        marketText: { flex: 1, marginLeft: tokens.space.sm, minWidth: 0 },
        marketTitle: { color: colors.text, fontWeight: '800' },
        marketSub: { color: colors.muted, marginTop: tokens.space.xs, fontSize: 12, fontWeight: '600' },
        marketDesc: { color: colors.muted, marginTop: tokens.space.xs, fontSize: 11, fontWeight: '600' },
        marketArrow: { color: colors.muted, fontSize: 26, marginLeft: tokens.space.sm },
        marketRowEnd: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs },
        empty: { color: colors.muted, paddingVertical: tokens.space.xl, textAlign: 'center', fontSize: 14 },
        filterLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', marginBottom: tokens.space.sm },
      }),
    [colors, embedBottomBar, insets.bottom, isDark, tokens, softUi, modalBackdrop, modalSurface]
  );

  const filteredWatch = useMemo(() => {
    if (watchFilter === 'all') return watchlist;
    return watchlist.filter((w) => w.market === watchFilter);
  }, [watchlist, watchFilter]);

  const watchTargets = useMemo(
    () => filteredWatch.map((w) => ({ market: w.market, symbol: w.symbol })),
    [filteredWatch]
  );
  const { quoteTrend: wTrend, quoteStale: wStale } = useMarketQuotes(watchOpen ? watchTargets : []);

  const boughtHoldings = useMemo(() => holdings.filter((h) => h.quantity > 0), [holdings]);

  const filteredHoldings = useMemo(() => {
    if (holdingsFilter === 'all') return boughtHoldings;
    return boughtHoldings.filter((h) => h.market === holdingsFilter);
  }, [boughtHoldings, holdingsFilter]);

  const holdingsTargets = useMemo(
    () => filteredHoldings.map((h) => ({ market: h.market, symbol: h.symbol })),
    [filteredHoldings]
  );
  const { quoteTrend: hTrend, quoteStale: hStale } = useMarketQuotes(holdingsOpen ? holdingsTargets : []);

  const goInstrument = (market: Market, symbol: string, displaySymbol: string, nameHint: string) => {
    nav.navigate('Instrument', {
      market,
      symbol,
      displaySymbol,
      description: mkDesc(market, nameHint, symbol),
    });
  };

  return (
    <>
      {dialOpen ? (
        <Pressable
          style={[styles.backdrop, { top: 0, left: 0, right: 0, bottom: 0 }]}
          onPress={() => setDialOpen(false)}
        />
      ) : null}

      <View style={styles.fabWrap} pointerEvents="box-none">
        {dialOpen ? (
          <>
            <Pressable
              style={styles.fabSub}
              onPress={() => {
                setDialOpen(false);
                onOpenSearch?.();
              }}
              accessibilityLabel="Поиск по тикеру и списку"
            >
              <Ionicons name="search-outline" size={26} color={colors.blue} />
            </Pressable>
            <Pressable
              style={styles.fabSub}
              onPress={() => {
                setDialOpen(false);
                setWatchOpen(true);
              }}
              accessibilityLabel="Избранное"
            >
              <Ionicons name="star" size={26} color={colors.blue} />
            </Pressable>
            <Pressable
              style={styles.fabSub}
              onPress={() => {
                setDialOpen(false);
                setHoldingsOpen(true);
              }}
              accessibilityLabel="Купленные инструменты"
            >
              <Ionicons name="document-text" size={26} color={colors.green} />
            </Pressable>
          </>
        ) : null}
        <Pressable
          style={[styles.fabMain, dialOpen && styles.fabMainOn]}
          onPress={() => setDialOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={dialOpen ? 'Закрыть меню' : 'Портфель: избранное и покупки'}
        >
          <Ionicons name="briefcase" size={28} color={dialOpen ? colors.blue : '#fff'} />
        </Pressable>
      </View>

      <Modal visible={watchOpen} transparent animationType="slide" onRequestClose={() => setWatchOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setWatchOpen(false)}>
          <Pressable
            style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Избранное</Text>
              <Pressable onPress={() => setWatchOpen(false)} accessibilityLabel="Закрыть">
                <Ionicons name="close" size={28} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={styles.filterLabel}>Категория</Text>
            <FilterChips value={watchFilter} onChange={setWatchFilter} colors={colors} isDark={isDark} />
            {filteredWatch.length === 0 ? (
              <Text style={styles.empty}>
                {watchlist.length === 0
                  ? 'Пока пусто: добавьте тикеры звёздочкой на экране инструмента.'
                  : 'Нет инструментов в этой категории.'}
              </Text>
            ) : (
              <FlatList
                data={filteredWatch}
                keyExtractor={(item) => `${item.market}:${item.symbol}`}
                style={{ marginTop: 12, maxHeight: 420 }}
                {...androidFlatListPerf}
                ItemSeparatorComponent={() => <View style={styles.sep} />}
                renderItem={({ item }) => {
                  const key = holdingKey(item.market, item.symbol);
                  return (
                    <Pressable
                      style={styles.marketRow}
                      onPress={() => {
                        setWatchOpen(false);
                        goInstrument(
                          item.market,
                          item.symbol,
                          item.displaySymbol,
                          item.name?.trim() || item.displaySymbol
                        );
                      }}
                    >
                      <AssetIcon market={item.market} symbol={item.symbol} size={34} />
                      <View style={styles.marketText}>
                        <Text style={styles.marketTitle} numberOfLines={1}>
                          {item.name?.trim() || item.displaySymbol}
                        </Text>
                        <Text style={styles.marketSub} numberOfLines={1}>
                          {item.displaySymbol} · {MARKET_TAB_LABEL[item.market]}
                        </Text>
                        <Text style={styles.marketDesc} numberOfLines={1}>
                          {mkDesc(item.market, item.name?.trim() || item.displaySymbol, item.symbol)}
                        </Text>
                      </View>
                      <View style={styles.marketRowEnd}>
                        <QuoteTick trend={wTrend[key]} colors={colors} stale={!!wStale[key]} />
                        <Text style={styles.marketArrow}>›</Text>
                      </View>
                    </Pressable>
                  );
                }}
              />
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={holdingsOpen} transparent animationType="slide" onRequestClose={() => setHoldingsOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setHoldingsOpen(false)}>
          <Pressable
            style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Мои покупки</Text>
              <Pressable onPress={() => setHoldingsOpen(false)} accessibilityLabel="Закрыть">
                <Ionicons name="close" size={28} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={styles.filterLabel}>Категория</Text>
            <FilterChips value={holdingsFilter} onChange={setHoldingsFilter} colors={colors} isDark={isDark} />
            {filteredHoldings.length === 0 ? (
              <Text style={styles.empty}>
                {boughtHoldings.length === 0
                  ? 'Пока нет открытых позиций.'
                  : 'Нет позиций в этой категории.'}
              </Text>
            ) : (
              <FlatList
                data={filteredHoldings}
                keyExtractor={(item) => item.key}
                style={{ marginTop: 12, maxHeight: 420 }}
                {...androidFlatListPerf}
                ItemSeparatorComponent={() => <View style={styles.sep} />}
                renderItem={({ item }) => {
                  const key = holdingKey(item.market, item.symbol);
                  return (
                    <Pressable
                      style={styles.marketRow}
                      onPress={() => {
                        setHoldingsOpen(false);
                        goInstrument(item.market, item.symbol, item.displaySymbol, item.name);
                      }}
                    >
                      <AssetIcon market={item.market} symbol={item.symbol} size={34} />
                      <View style={styles.marketText}>
                        <Text style={styles.marketTitle} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={styles.marketSub} numberOfLines={1}>
                          {item.displaySymbol} · {item.quantity.toLocaleString('ru-RU', { maximumFractionDigits: 6 })} шт. ·{' '}
                          {MARKET_TAB_LABEL[item.market]}
                        </Text>
                        <Text style={styles.marketDesc} numberOfLines={1}>
                          {mkDesc(item.market, item.name, item.symbol)}
                        </Text>
                      </View>
                      <View style={styles.marketRowEnd}>
                        <QuoteTick trend={hTrend[key]} colors={colors} stale={!!hStale[key]} />
                        <Text style={styles.marketArrow}>›</Text>
                      </View>
                    </Pressable>
                  );
                }}
              />
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
