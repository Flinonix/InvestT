import type { CompositeNavigationProp } from '@react-navigation/native';
import { useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  type LayoutChangeEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AssetIcon } from './AssetIcon';
import type { InstrumentMenuTarget } from './InstrumentActionSheet';
import { InstrumentTapSurface } from './InstrumentTapSurface';
import { useTheme } from '../context/ThemeContext';
import { useMarketQuotes } from '../hooks/useMarketQuotes';
import type { Market } from '../types';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';
import { MARKET_PRESETS } from '../constants/marketPresets';
import { holdingKey } from '../utils/portfolio';
import { consumeBoardWidgetInstrumentPickFromMarket } from '../journal/boardWidgetInstrumentPick';

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

type AssetSegment = 'moex' | 'bonds' | 'futures';
type VolumeFilter = 'up' | 'down';
type TopMarketFilter = 'moex' | 'global';

const TICKER_PICK: { market: Market; symbol: string; label: string }[] = [
  { market: 'moex', symbol: 'SBER', label: 'SBER' },
  { market: 'moex', symbol: 'GAZP', label: 'GAZP' },
  { market: 'moex', symbol: 'LKOH', label: 'LKOH' },
  { market: 'moex', symbol: 'GMKN', label: 'GMKN' },
  { market: 'moex', symbol: 'NLMK', label: 'NLMK' },
  { market: 'moex', symbol: 'SNGS', label: 'SNGS' },
  { market: 'moex', symbol: 'MGNT', label: 'MGNT' },
  { market: 'moex', symbol: 'MOEX', label: 'MOEX' },
  { market: 'moex', symbol: 'TCSG', label: 'TCSG' },
  { market: 'moex', symbol: 'VTBR', label: 'VTBR' },
  { market: 'futures', symbol: 'Si', label: 'Si' },
  { market: 'futures', symbol: 'GD', label: 'Золото' },
  { market: 'futures', symbol: 'MX', label: 'IMOEX' },
];
function formatPct(n: number): string {
  const s = n >= 0 ? '+' : '';
  return `${s}${n.toFixed(2).replace('.', ',')}%`;
}

function formatPrice(n: number, market: Market): string {
  if (market === 'futures' || market === 'crypto') {
    return n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
  }
  return n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

function formatUpdateTime(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function MarketsTodayTab({
  bottomPad = 16,
  onOpenInstrumentMenu,
}: {
  bottomPad?: number;
  onOpenInstrumentMenu?: (target: InstrumentMenuTarget) => void;
}) {
  const nav = useNavigation<Nav>();
  const { colors, isDark } = useTheme();
  const rowRipple = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.07)';
  const [assetSeg, setAssetSeg] = useState<AssetSegment>('moex');
  const [volFilter, setVolFilter] = useState<VolumeFilter>('up');
  const [topMarketFilter, setTopMarketFilter] = useState<TopMarketFilter>('moex');
  const [tickerRowWidth, setTickerRowWidth] = useState(0);
  const tickerX = useRef(new Animated.Value(0)).current;

  const mkDesc = (m: Market, label: string, symbol: string) => {
    switch (m) {
      case 'moex':
        return `Акция MOEX: ${label}`;
      case 'bonds':
        return `Облигация (TQOB): ${label}`;
      case 'futures':
        return `Фьючерсы FORTS (RFUD): ${label}`;
      default:
        return `${label} (${symbol})`;
    }
  };

  const quoteTargets = useMemo(() => {
    const out: { market: Market; symbol: string }[] = [];
    const seen = new Set<string>();
    const push = (m: Market, sym: string) => {
      const k = holdingKey(m, sym);
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ market: m, symbol: sym });
    };
    for (const p of MARKET_PRESETS.moex) push('moex', p.symbol);
    for (const p of MARKET_PRESETS.bonds) push('bonds', p.symbol);
    for (const p of MARKET_PRESETS.futures) push('futures', p.symbol);
    for (const p of MARKET_PRESETS.global) push('global', p.symbol);
    return out;
  }, []);

  const { prices, quoteChangePct, quoteStale, refreshing, onRefresh, lastRefreshAt } =
    useMarketQuotes(quoteTargets);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        scroll: { flex: 1, backgroundColor: colors.bg },
        content: { paddingHorizontal: 12, paddingBottom: bottomPad },
        tickerWrap: { marginTop: 0, marginHorizontal: -12 },
        tickerTrack: {
          overflow: 'hidden',
          paddingHorizontal: 12,
        },
        tickerAnimatedRow: { flexDirection: 'row', alignItems: 'center' },
        tickerRow: { flexDirection: 'row', alignItems: 'center' },
        tickerChip: {
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 12,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.border,
          marginRight: 8,
        },
        tickerLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
        tickerSym: { color: colors.text, fontSize: 13, fontWeight: '800' },
        tickerPct: { fontSize: 13, fontWeight: '800' },
        blockCard: {
          marginTop: 20,
          backgroundColor: colors.card,
          borderRadius: 16,
          padding: 16,
          borderWidth: 1,
          borderColor: colors.border,
        },
        blockKicker: {
          color: colors.muted,
          fontSize: 10,
          fontWeight: '800',
          letterSpacing: 0.6,
          marginBottom: 6,
        },
        blockTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: 12 },
        segRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
        segBtn: {
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        segBtnOn: { backgroundColor: colors.text, borderColor: colors.text },
        segText: { color: colors.text, fontSize: 13, fontWeight: '700' },
        segTextOn: { color: colors.bg },
        row: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 10,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
        },
        rowFirst: { borderTopWidth: 0 },
        rowMid: { flex: 1, marginLeft: 10, minWidth: 0 },
        rowTitle: { color: colors.text, fontWeight: '800' },
        rowSub: { color: colors.muted, fontSize: 12, marginTop: 2, fontWeight: '600' },
        rowEnd: { alignItems: 'flex-end' },
        rowPrice: { color: colors.text, fontWeight: '800' },
        rowCh: { fontSize: 12, fontWeight: '700', marginTop: 2 },
        subHint: { color: colors.muted, fontSize: 11, marginTop: 8, lineHeight: 15 },
        updated: { color: colors.muted, fontSize: 12, marginTop: 10 },
      }),
    [colors, bottomPad]
  );

  useEffect(() => {
    if (tickerRowWidth <= 0) return;
    tickerX.setValue(0);
    const pxPerSecond = 42;
    const duration = Math.max(9000, Math.round((tickerRowWidth / pxPerSecond) * 1000));
    const loop = Animated.loop(
      Animated.timing(tickerX, {
        toValue: -tickerRowWidth,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => {
      loop.stop();
      tickerX.stopAnimation();
    };
  }, [tickerRowWidth, tickerX]);

  const volatileList = useMemo(() => {
    const presets = MARKET_PRESETS[assetSeg];
    const rows = presets
      .map((p) => {
        const key = holdingKey(assetSeg, p.symbol);
        const ch = quoteChangePct[key];
        if (ch == null || !Number.isFinite(ch)) return null;
        return {
          key,
          market: assetSeg,
          symbol: p.symbol,
          label: p.label,
          changePct: ch,
          abs: Math.abs(ch),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x != null)
      .sort((a, b) => b.abs - a.abs);
    return rows;
  }, [assetSeg, quoteChangePct]);

  const volatileTop = volatileList.slice(0, 8);

  const volumeList = useMemo(() => {
    const presets = MARKET_PRESETS.moex;
    const rows = presets
      .map((p) => {
        const key = holdingKey('moex', p.symbol);
        const ch = quoteChangePct[key];
        if (ch == null || !Number.isFinite(ch)) return null;
        const up = volFilter === 'up';
        if (up && ch < 0) return null;
        if (!up && ch > 0) return null;
        return {
          key,
          market: 'moex' as const,
          symbol: p.symbol,
          label: p.label,
          changePct: ch,
          score: Math.abs(ch) * (1 + (p.symbol.charCodeAt(0) % 7) * 0.08),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x != null)
      .sort((a, b) => b.score - a.score);
    return rows;
  }, [quoteChangePct, volFilter]);

  const volumeTop = volumeList.slice(0, 8);

  const timeStr = formatUpdateTime(lastRefreshAt);

  const topStocksList = useMemo(() => {
    const presets = MARKET_PRESETS[topMarketFilter];
    return presets
      .map((p) => {
        const key = holdingKey(topMarketFilter, p.symbol);
        const ch = quoteChangePct[key];
        if (ch == null || !Number.isFinite(ch)) return null;
        return {
          key,
          market: topMarketFilter,
          symbol: p.symbol,
          label: p.label,
          changePct: ch,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x != null)
      .sort((a, b) => b.changePct - a.changePct);
  }, [quoteChangePct, topMarketFilter]);

  const topStocks = topStocksList.slice(0, 8);

  const onTickerRowLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== tickerRowWidth) setTickerRowWidth(w);
  };

  const openInstrument = (m: Market, symbol: string, label: string) => {
    if (
      consumeBoardWidgetInstrumentPickFromMarket({
        market: m,
        symbol,
        displaySymbol: symbol,
        name: label,
      })
    ) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      nav.navigate('Journal');
      return;
    }
    nav.navigate('Instrument', {
      market: m,
      symbol,
      displaySymbol: symbol,
      description: mkDesc(m, label, symbol),
    });
  };

  const buildTodayMenuTarget = (
    m: Market,
    symbol: string,
    label: string,
    changePct?: number,
    price?: number
  ): InstrumentMenuTarget => ({
    market: m,
    symbol,
    displaySymbol: symbol,
    name: label,
    description: mkDesc(m, label, symbol),
    sourceLabel: 'Рынок сегодня',
    changePct,
    price,
  });

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} />}
    >
      <View style={styles.tickerWrap}>
        <View style={styles.tickerTrack}>
          <Animated.View style={[styles.tickerAnimatedRow, { transform: [{ translateX: tickerX }] }]}>
            <View style={styles.tickerRow} onLayout={onTickerRowLayout}>
              {TICKER_PICK.map((t) => {
                const key = holdingKey(t.market, t.symbol);
                const ch = quoteChangePct[key];
                const stale = quoteStale[key];
                const color =
                  ch == null || !Number.isFinite(ch) ? colors.muted : ch >= 0 ? colors.green : colors.red;
                return (
                  <InstrumentTapSurface
                    key={`ticker-first-${key}`}
                    style={styles.tickerChip}
                    rippleColor={rowRipple}
                    onShortPress={() => {
                      const preset =
                        MARKET_PRESETS[t.market].find((p) => p.symbol === t.symbol) ?? {
                          label: t.label,
                          symbol: t.symbol,
                        };
                      openInstrument(t.market, t.symbol, preset.label);
                    }}
                    onHoldMenu={() => {
                      const preset =
                        MARKET_PRESETS[t.market].find((p) => p.symbol === t.symbol) ?? {
                          label: t.label,
                          symbol: t.symbol,
                        };
                      const px = prices[key];
                      const ch = quoteChangePct[key];
                      const fn = onOpenInstrumentMenu ?? ((target: InstrumentMenuTarget) => openInstrument(target.market, target.symbol, target.name));
                      fn(
                        buildTodayMenuTarget(
                          t.market,
                          t.symbol,
                          preset.label,
                          ch != null && Number.isFinite(ch) ? ch : undefined,
                          px
                        )
                      );
                    }}
                  >
                    <View style={styles.tickerLine}>
                      <Text style={styles.tickerSym}>{t.label}</Text>
                      <Text style={[styles.tickerPct, { color }]}>
                        {ch != null && Number.isFinite(ch) ? formatPct(ch) : '—'}
                        {stale ? '°' : ''}
                      </Text>
                    </View>
                  </InstrumentTapSurface>
                );
              })}
            </View>
            <View style={styles.tickerRow}>
              {TICKER_PICK.map((t) => {
                const key = holdingKey(t.market, t.symbol);
                const ch = quoteChangePct[key];
                const stale = quoteStale[key];
                const color =
                  ch == null || !Number.isFinite(ch) ? colors.muted : ch >= 0 ? colors.green : colors.red;
                return (
                  <InstrumentTapSurface
                    key={`ticker-second-${key}`}
                    style={styles.tickerChip}
                    rippleColor={rowRipple}
                    onShortPress={() => {
                      const preset =
                        MARKET_PRESETS[t.market].find((p) => p.symbol === t.symbol) ?? {
                          label: t.label,
                          symbol: t.symbol,
                        };
                      openInstrument(t.market, t.symbol, preset.label);
                    }}
                    onHoldMenu={() => {
                      const preset =
                        MARKET_PRESETS[t.market].find((p) => p.symbol === t.symbol) ?? {
                          label: t.label,
                          symbol: t.symbol,
                        };
                      const px = prices[key];
                      const fn = onOpenInstrumentMenu ?? ((target: InstrumentMenuTarget) => openInstrument(target.market, target.symbol, target.name));
                      fn(
                        buildTodayMenuTarget(
                          t.market,
                          t.symbol,
                          preset.label,
                          ch != null && Number.isFinite(ch) ? ch : undefined,
                          px
                        )
                      );
                    }}
                  >
                    <View style={styles.tickerLine}>
                      <Text style={styles.tickerSym}>{t.label}</Text>
                      <Text style={[styles.tickerPct, { color }]}>
                        {ch != null && Number.isFinite(ch) ? formatPct(ch) : '—'}
                        {stale ? '°' : ''}
                      </Text>
                    </View>
                  </InstrumentTapSurface>
                );
              })}
            </View>
          </Animated.View>
        </View>
      </View>

      <View style={styles.blockCard}>
        <Text style={styles.blockKicker}>ЗА ТЕКУЩУЮ ТОРГОВУЮ СЕССИЮ</Text>
        <Text style={styles.blockTitle}>Наиболее волатильные бумаги</Text>
        <Text style={styles.updated}>Обновили сегодня в {timeStr}</Text>
        <View style={styles.segRow}>
          {(
            [
              ['moex', 'Акции'],
              ['bonds', 'Облигации'],
              ['futures', 'Фьючерсы'],
            ] as const
          ).map(([k, label]) => {
            const on = assetSeg === k;
            return (
              <Pressable
                key={k}
                style={[styles.segBtn, on && styles.segBtnOn]}
                onPress={() => setAssetSeg(k)}
              >
                <Text style={[styles.segText, on && styles.segTextOn]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        {volatileTop.length === 0 ? (
          <Text style={styles.subHint}>Подгружаем котировки…</Text>
        ) : (
          volatileTop.map((row, idx) => {
            const px = prices[row.key];
            return (
              <InstrumentTapSurface
                key={row.key}
                style={[styles.row, idx === 0 && styles.rowFirst]}
                rippleColor={rowRipple}
                onShortPress={() => openInstrument(row.market, row.symbol, row.label)}
                onHoldMenu={() =>
                  (onOpenInstrumentMenu ?? ((target: InstrumentMenuTarget) => openInstrument(target.market, target.symbol, target.name)))(
                    buildTodayMenuTarget(row.market, row.symbol, row.label, row.changePct, px)
                  )
                }
              >
                <AssetIcon market={row.market} symbol={row.symbol} size={36} />
                <View style={styles.rowMid}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {row.label}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {row.symbol}
                  </Text>
                </View>
                <View style={styles.rowEnd}>
                  <Text style={styles.rowPrice}>
                    {px != null && Number.isFinite(px)
                      ? `${formatPrice(px, row.market)} ${row.market === 'futures' ? '' : '₽'}`.trim()
                      : '—'}
                  </Text>
                  <Text
                    style={[
                      styles.rowCh,
                      { color: row.changePct >= 0 ? colors.green : colors.red },
                    ]}
                  >
                    {formatPct(row.changePct)}
                  </Text>
                </View>
              </InstrumentTapSurface>
            );
          })
        )}
      </View>

      <View style={styles.blockCard}>
        <Text style={styles.blockTitle}>Отклонения от средних дневных объёмов</Text>
        <Text style={styles.subHint}>
          Без потока объёмов с биржи показаны инструменты с заметным отклонением доходности за сессию в
          выбранном направлении (прокси к «аномалиям» оборота).
        </Text>
        <View style={styles.segRow}>
          <Pressable
            style={[styles.segBtn, volFilter === 'up' && styles.segBtnOn]}
            onPress={() => setVolFilter('up')}
          >
            <Text style={[styles.segText, volFilter === 'up' && styles.segTextOn]}>Обороты выросли</Text>
          </Pressable>
          <Pressable
            style={[styles.segBtn, volFilter === 'down' && styles.segBtnOn]}
            onPress={() => setVolFilter('down')}
          >
            <Text style={[styles.segText, volFilter === 'down' && styles.segTextOn]}>Обороты упали</Text>
          </Pressable>
        </View>
        {volumeTop.length === 0 ? (
          <Text style={styles.subHint}>Нет данных по выбранному фильтру или котировки ещё грузятся.</Text>
        ) : (
          volumeTop.map((row, idx) => {
            const px = prices[row.key];
            return (
              <InstrumentTapSurface
                key={row.key}
                style={[styles.row, idx === 0 && styles.rowFirst]}
                rippleColor={rowRipple}
                onShortPress={() => openInstrument(row.market, row.symbol, row.label)}
                onHoldMenu={() =>
                  (onOpenInstrumentMenu ?? ((target: InstrumentMenuTarget) => openInstrument(target.market, target.symbol, target.name)))(
                    buildTodayMenuTarget(row.market, row.symbol, row.label, row.changePct, px)
                  )
                }
              >
                <AssetIcon market={row.market} symbol={row.symbol} size={36} />
                <View style={styles.rowMid}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {row.label}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {row.symbol}
                  </Text>
                </View>
                <View style={styles.rowEnd}>
                  <Text style={styles.rowPrice}>
                    {px != null && Number.isFinite(px) ? `${formatPrice(px, 'moex')} ₽` : '—'}
                  </Text>
                  <Text
                    style={[
                      styles.rowCh,
                      { color: row.changePct >= 0 ? colors.green : colors.red },
                    ]}
                  >
                    {formatPct(row.changePct)}
                  </Text>
                </View>
              </InstrumentTapSurface>
            );
          })
        )}
      </View>

      <View style={styles.blockCard}>
        <Text style={styles.blockTitle}>Топ акций</Text>
        <Text style={styles.updated}>Обновили сегодня в {timeStr}</Text>
        <View style={styles.segRow}>
          <Pressable
            style={[styles.segBtn, topMarketFilter === 'moex' && styles.segBtnOn]}
            onPress={() => setTopMarketFilter('moex')}
          >
            <Text style={[styles.segText, topMarketFilter === 'moex' && styles.segTextOn]}>Рынок РФ</Text>
          </Pressable>
          <Pressable
            style={[styles.segBtn, topMarketFilter === 'global' && styles.segBtnOn]}
            onPress={() => setTopMarketFilter('global')}
          >
            <Text style={[styles.segText, topMarketFilter === 'global' && styles.segTextOn]}>Мировой рынок</Text>
          </Pressable>
        </View>
        {topStocks.length === 0 ? (
          <Text style={styles.subHint}>Подгружаем котировки по выбранному рынку…</Text>
        ) : (
          topStocks.map((row, idx) => {
            const px = prices[row.key];
            return (
              <InstrumentTapSurface
                key={row.key}
                style={[styles.row, idx === 0 && styles.rowFirst]}
                rippleColor={rowRipple}
                onShortPress={() => openInstrument(row.market, row.symbol, row.label)}
                onHoldMenu={() =>
                  (onOpenInstrumentMenu ?? ((target: InstrumentMenuTarget) => openInstrument(target.market, target.symbol, target.name)))(
                    buildTodayMenuTarget(row.market, row.symbol, row.label, row.changePct, px)
                  )
                }
              >
                <AssetIcon market={row.market} symbol={row.symbol} size={36} />
                <View style={styles.rowMid}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {row.label}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {row.symbol}
                  </Text>
                </View>
                <View style={styles.rowEnd}>
                  <Text style={styles.rowPrice}>
                    {px != null && Number.isFinite(px)
                      ? `${formatPrice(px, row.market)} ${row.market === 'global' ? '$' : '₽'}`
                      : '—'}
                  </Text>
                  <Text style={[styles.rowCh, { color: row.changePct >= 0 ? colors.green : colors.red }]}>
                    {formatPct(row.changePct)}
                  </Text>
                </View>
              </InstrumentTapSurface>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}
