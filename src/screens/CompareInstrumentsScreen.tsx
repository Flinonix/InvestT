import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InstrumentTapSurface } from '../components/InstrumentTapSurface';
import { QuoteTick } from '../components/QuoteTick';
import { MARKET_PRESETS } from '../constants/marketPresets';
import { useTheme } from '../context/ThemeContext';
import { useInstrumentActionSheet } from '../hooks/useInstrumentActionSheet';
import { useWatchlist } from '../context/WatchlistContext';
import { useMarketQuotes } from '../hooks/useMarketQuotes';
import type { RootStackParamList } from '../navigation/RootNavigator';
import type { DisplayCurrency, Market } from '../types';
import { formatMoney } from '../utils/format';
import { holdingKey } from '../utils/portfolio';

const MAX_SYMBOLS = 5;

function quoteCurrencyForMarket(m: Market): DisplayCurrency {
  if (m === 'crypto' || m === 'global') return 'USD';
  return 'RUB';
}

function presetLabelForSymbol(market: Market, symbol: string): string {
  const list = MARKET_PRESETS[market] ?? [];
  const u = symbol.trim().toUpperCase();
  const hit = list.find((p) => p.symbol.toUpperCase() === u);
  return hit?.label ?? symbol;
}

function mkDescCompare(m: Market, label: string, symbol: string): string {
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
      return `Binance Spot: ${symbol.toUpperCase()}`;
    case 'global':
      return `Мир (Yahoo/Stooq): ${label}`;
    case 'metals':
      return `Металлы MOEX (FORTS): ${label}`;
  }
}

type Props = NativeStackScreenProps<RootStackParamList, 'CompareInstruments'>;

type CompareNav = NativeStackNavigationProp<RootStackParamList>;

export function CompareInstrumentsScreen({ route }: Props) {
  const market = route.params.market;
  const insets = useSafeAreaInsets();
  const nav = useNavigation<CompareNav>();
  const { colors, isDark, tokens } = useTheme();
  const { open: openInstrumentMenu, sheet: instrumentSheet } = useInstrumentActionSheet();
  const rowRipple = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.07)';
  const { items: watchlistItems } = useWatchlist();
  const [draft, setDraft] = useState('');
  const [symbols, setSymbols] = useState<string[]>([]);

  const watchForMarket = useMemo(
    () => watchlistItems.filter((w) => w.market === market).slice(0, 12),
    [watchlistItems, market]
  );

  const targets = useMemo(
    () => symbols.map((s) => ({ market, symbol: s.trim() })).filter((t) => t.symbol.length > 0),
    [market, symbols]
  );

  const { quoteTrend, quoteStale, refreshing, onRefresh, lastRefreshAt, prices } = useMarketQuotes(targets);

  const openRowMenu = useCallback(
    (symbol: string) => {
      const label = presetLabelForSymbol(market, symbol);
      const key = holdingKey(market, symbol);
      openInstrumentMenu({
        market,
        symbol: symbol.trim(),
        displaySymbol: symbol.trim().toUpperCase(),
        name: label,
        description: mkDescCompare(market, label, symbol),
        sourceLabel: 'Сравнение тикеров',
        price: prices[key],
      });
    },
    [market, openInstrumentMenu, prices]
  );

  const addSymbol = useCallback(
    (raw: string) => {
      const u = raw.trim().toUpperCase();
      if (!u) return;
      setSymbols((prev) => {
        if (prev.some((x) => x.toUpperCase() === u)) return prev;
        if (prev.length >= MAX_SYMBOLS) return prev;
        return [...prev, u];
      });
      setDraft('');
    },
    []
  );

  const removeAt = useCallback((idx: number) => {
    setSymbols((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        pad: { paddingHorizontal: tokens.space.lg, paddingTop: tokens.space.md, paddingBottom: insets.bottom + 24 },
        hint: { color: colors.muted, fontSize: 13, lineHeight: 18, marginBottom: tokens.space.md },
        row: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
          marginBottom: tokens.space.md,
        },
        input: {
          flex: 1,
          minHeight: 44,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: tokens.radii.lg,
          paddingHorizontal: tokens.space.md,
          color: colors.text,
          fontWeight: '700',
          backgroundColor: colors.surfaceMuted,
        },
        addBtn: {
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          backgroundColor: colors.blue,
        },
        addBtnText: { color: '#fff', fontWeight: '800' },
        chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm, marginBottom: tokens.space.md },
        chip: {
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.radii.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.card,
        },
        chipText: { color: colors.text, fontWeight: '700', fontSize: 13 },
        tableHead: {
          flexDirection: 'row',
          paddingVertical: tokens.space.sm,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        th: { color: colors.muted, fontWeight: '800', fontSize: 12 },
        tr: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: tokens.space.md,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        sym: { flex: 1.2, color: colors.text, fontWeight: '800', fontSize: 15 },
        px: { flex: 1, color: colors.text, fontWeight: '700', fontSize: 14 },
        trendCol: { width: 88, alignItems: 'flex-end' },
        meta: { color: colors.muted, fontSize: 12, marginTop: tokens.space.md },
      }),
    [colors, insets.bottom, tokens]
  );

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
      <Text style={styles.hint}>
        До {MAX_SYMBOLS} тикеров на выбранном рынке. Котировки обновляются как на экране «Рынок».
      </Text>

      <View style={styles.row}>
        <TextInput
          style={styles.input}
          placeholder="Тикер"
          placeholderTextColor={colors.muted}
          autoCapitalize="characters"
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={() => addSymbol(draft)}
        />
        <Pressable style={styles.addBtn} onPress={() => addSymbol(draft)}>
          <Text style={styles.addBtnText}>Добавить</Text>
        </Pressable>
      </View>

      {watchForMarket.length > 0 ? (
        <View style={styles.chipRow}>
          {watchForMarket.map((w) => (
            <Pressable key={`${w.market}:${w.symbol}`} style={styles.chip} onPress={() => addSymbol(w.displaySymbol)}>
              <Text style={styles.chipText}>{w.displaySymbol}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {symbols.length > 0 ? (
        <View style={{ marginBottom: tokens.space.sm }}>
          {symbols.map((s, i) => (
            <View key={`${s}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
              <Text style={{ flex: 1, color: colors.text, fontWeight: '700' }}>{s}</Text>
              <Pressable onPress={() => removeAt(i)} hitSlop={8}>
                <Ionicons name="close-circle" size={22} color={colors.muted} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <Text style={[styles.hint, { marginBottom: tokens.space.lg }]}>Добавьте тикеры для сравнения.</Text>
      )}

      {targets.length > 0 ? (
        <>
          <View style={styles.tableHead}>
            <Text style={[styles.th, { flex: 1.2 }]}>Тикер</Text>
            <Text style={[styles.th, { flex: 1 }]}>Цена</Text>
            <Text style={[styles.th, styles.trendCol]}>Тренд</Text>
          </View>
          {targets.map((t) => {
            const key = holdingKey(t.market, t.symbol);
            const px = prices[key];
            const label = presetLabelForSymbol(market, t.symbol);
            return (
              <InstrumentTapSurface
                key={key}
                style={styles.tr}
                rippleColor={rowRipple}
                onShortPress={() =>
                  nav.navigate('Instrument', {
                    market: t.market,
                    symbol: t.symbol,
                    displaySymbol: t.symbol.toUpperCase(),
                    description: mkDescCompare(market, label, t.symbol),
                  })
                }
                onHoldMenu={() => openRowMenu(t.symbol)}
                accessibilityLabel={`${label}, ${t.symbol}`}
              >
                <Text style={styles.sym}>{t.symbol}</Text>
                <Text style={styles.px}>
                  {px != null && Number.isFinite(px) ? formatMoney(px, quoteCurrencyForMarket(t.market)) : '—'}
                </Text>
                <View style={styles.trendCol}>
                  <QuoteTick trend={quoteTrend[key]} colors={colors} stale={!!quoteStale[key]} />
                </View>
              </InstrumentTapSurface>
            );
          })}
          <Pressable onPress={onRefresh} style={{ marginTop: tokens.space.md, alignSelf: 'flex-start' }}>
            <Text style={{ color: colors.blue, fontWeight: '800' }}>
              {refreshing ? 'Обновление…' : 'Обновить котировки'}
            </Text>
          </Pressable>
          {lastRefreshAt ? (
            <Text style={styles.meta}>
              Обновлено: {new Date(lastRefreshAt).toLocaleString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
            </Text>
          ) : null}
        </>
      ) : null}

      {refreshing && targets.length === 0 ? <ActivityIndicator color={colors.blue} style={{ marginTop: 16 }} /> : null}
      {instrumentSheet}
    </ScrollView>
  );
}
