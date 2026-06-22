import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import type { CompositeNavigationProp } from '@react-navigation/native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { fetchQuote } from '../services/quotes';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { SoftSurface } from './ui/SoftSurface';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';
import type { Market } from '../types';

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

const COLLAPSED_KEY = '@invest_app_home_pulse_collapsed_v1';

const PULSE: { market: Market; symbol: string; label: string }[] = [
  { market: 'moex', symbol: 'SBER', label: 'Сбер' },
  { market: 'moex', symbol: 'GAZP', label: 'Газпром' },
  { market: 'crypto', symbol: 'BTCUSDT', label: 'Bitcoin' },
  { market: 'global', symbol: 'AAPL', label: 'Apple' },
];

type Row = { market: Market; symbol: string; label: string; price: number | null; ch: number | null };

function mkDesc(m: Market, label: string, symbol: string): string {
  switch (m) {
    case 'moex':
      return `Акция MOEX: ${label}`;
    case 'crypto':
      return `Binance Spot: ${symbol.toUpperCase()}`;
    case 'global':
      return `Мир (Yahoo/Stooq): ${label}`;
    default:
      return label;
  }
}

export function MarketPulseCard() {
  const nav = useNavigation<Nav>();
  const { hintsEnabled } = usePrefs();
  const { colors, isDark, tokens, softUi } = useTheme();
  const [open, setOpen] = useState(true);
  const [rows, setRows] = useState<Row[]>(() =>
    PULSE.map((p) => ({ ...p, price: null, ch: null }))
  );
  const [loading, setLoading] = useState(true);
  const rotateAnim = useRef(new Animated.Value(open ? 1 : 0)).current;

  const animateChevron = (toOpen: boolean) => {
    Animated.spring(rotateAnim, {
      toValue: toOpen ? 1 : 0,
      useNativeDriver: true,
      speed: 18,
      bounciness: 6,
    }).start();
  };

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    animateChevron(next);
  };

  const chevronRotate = rotateAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });

  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(COLLAPSED_KEY);
        let next = true;
        if (raw === '1') next = false;
        else if (raw === '0') next = true;
        setOpen(next);
        rotateAnim.setValue(next ? 1 : 0);
      } catch {
        /* ignore */
      }
    })();
  }, [rotateAnim]);

  useEffect(() => {
    void AsyncStorage.setItem(COLLAPSED_KEY, open ? '0' : '1');
  }, [open]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        card: {
          marginTop: tokens.space.md,
          padding: tokens.space.lg,
          borderRadius: tokens.radii.card,
        },
        head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
        headPress: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
        title: { color: colors.text, fontSize: 13, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' },
        sub: { color: colors.muted, fontSize: 11, marginTop: 4 },
        row: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingVertical: tokens.space.sm + 2,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.divider,
        },
        left: { flex: 1, minWidth: 0 },
        name: { color: colors.text, fontWeight: '800', fontSize: 15 },
        sym: { color: colors.muted, fontSize: 12, marginTop: 2 },
        right: { alignItems: 'flex-end', marginLeft: 8 },
        price: { color: colors.text, fontWeight: '800', fontSize: 15 },
        ch: { fontSize: 13, fontWeight: '700', marginTop: 2 },
      }),
    [colors, isDark, tokens, softUi]
  );

  const load = useCallback(async () => {
    setLoading(true);
    const next: Row[] = [];
    for (const p of PULSE) {
      try {
        const q = await fetchQuote(p.market, p.symbol);
        next.push({
          ...p,
          price: q.price,
          ch: q.changePct != null && Number.isFinite(q.changePct) ? q.changePct : null,
        });
      } catch {
        next.push({ ...p, price: null, ch: null });
      }
    }
    setRows(next);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  return (
    <SoftSurface variant="card" flat style={[styles.card, { alignSelf: 'stretch' }]}>
      <View style={[styles.head, { marginBottom: open ? 12 : 0 }]}>
        <Pressable
          style={styles.headPress}
          onPress={toggleOpen}
          accessibilityRole="button"
          accessibilityLabel={open ? 'Свернуть снимок рынка' : 'Развернуть снимок рынка'}
        >
          <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
            <Ionicons name="chevron-forward" size={22} color={colors.muted} />
          </Animated.View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title}>Снимок рынка</Text>
            {open && hintsEnabled ? <Text style={styles.sub}>Котировки для ориентира · нажмите на строку</Text> : null}
          </View>
        </Pressable>
        {open ? (
          <Pressable onPress={() => void load()} hitSlop={8} accessibilityLabel="Обновить">
            {loading ? (
              <ActivityIndicator size="small" color={colors.blue} />
            ) : (
              <Ionicons name="refresh" size={22} color={colors.blue} />
            )}
          </Pressable>
        ) : null}
      </View>
      {open ? (
      rows.map((r, idx) => {
        const dec = r.market === 'crypto' && (r.price ?? 0) < 10 ? 4 : 2;
        const ccy = r.market === 'moex' ? '₽' : '$';
        const chColor = (r.ch ?? 0) >= 0 ? colors.green : colors.red;
        return (
          <Pressable
            key={`${r.market}:${r.symbol}`}
            style={({ pressed }) => [styles.row, idx === 0 && { borderTopWidth: 0 }, pressed && { opacity: 0.7 }]}
            onPress={() =>
              nav.navigate('Instrument', {
                market: r.market,
                symbol: r.symbol,
                displaySymbol: r.symbol,
                description: mkDesc(r.market, r.label, r.symbol),
              })
            }
          >
            <View style={styles.left}>
              <Text style={styles.name}>{r.label}</Text>
              <Text style={styles.sym}>{r.symbol}</Text>
            </View>
            <View style={styles.right}>
              <Text style={styles.price}>
                {r.price != null ? `${r.price.toFixed(dec)} ${ccy}` : '—'}
              </Text>
              {r.ch != null && Number.isFinite(r.ch) ? (
                <Text style={[styles.ch, { color: chColor }]}>
                  {r.ch >= 0 ? '+' : ''}
                  {r.ch.toFixed(2)}%
                </Text>
              ) : (
                <Text style={[styles.ch, { color: colors.muted }]}>—</Text>
              )}
            </View>
          </Pressable>
        );
      })
      ) : null}
    </SoftSurface>
  );
}
