import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { usePortfolio } from '../context/PortfolioContext';
import { SoftSurface } from './ui/SoftSurface';
import { getWeekKey } from '../utils/weekKey';
import { getWeeklyQuestSnapshot, type WeeklyQuestSnapshot } from '../services/weeklyQuestStorage';
import { isStockTransaction } from '../types';

const QUESTS_COLLAPSED_KEY = '@invest_app_home_quests_collapsed_v1';

function startOfWeekMs(): number {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function WeeklyQuestCard() {
  const { hintsEnabled } = usePrefs();
  const { colors, isDark, tokens, softUi } = useTheme();
  const { transactions } = usePortfolio();
  const [open, setOpen] = useState(true);
  const [snap, setSnap] = useState<WeeklyQuestSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const rotateAnim = useRef(new Animated.Value(open ? 1 : 0)).current;

  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(QUESTS_COLLAPSED_KEY);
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
    void AsyncStorage.setItem(QUESTS_COLLAPSED_KEY, open ? '0' : '1');
  }, [open]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const s = await getWeeklyQuestSnapshot();
      setSnap(s);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const tradesThisWeek = useMemo(() => {
    const t0 = startOfWeekMs();
    let n = 0;
    for (const t of transactions) {
      if (!isStockTransaction(t)) continue;
      const at = new Date(t.at).getTime();
      if (at >= t0) n += 1;
    }
    return n;
  }, [transactions]);

  const weekKey = getWeekKey();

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

  const q1 = (snap?.instrumentKeys.length ?? 0) >= 3;
  const q2 = tradesThisWeek >= 1;
  const q3 = snap?.marketTabVisited === true;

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
        sub: { color: colors.muted, fontSize: 11, marginTop: 2 },
        row: {
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: tokens.space.sm + 2,
          paddingVertical: tokens.space.sm + 2,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        rowLast: { borderBottomWidth: 0 },
        done: { marginTop: 2 },
        textWrap: { flex: 1, minWidth: 0 },
        qTitle: { color: colors.text, fontWeight: '700', fontSize: 14 },
        qMeta: { color: colors.muted, fontSize: 12, marginTop: 4 },
      }),
    [colors, isDark, tokens, softUi]
  );

  return (
    <SoftSurface variant="card" flat style={[styles.card, { alignSelf: 'stretch' }]}>
      <View style={[styles.head, { marginBottom: open ? 10 : 0 }]}>
        <Pressable
          style={styles.headPress}
          onPress={toggleOpen}
          accessibilityRole="button"
          accessibilityLabel={open ? 'Свернуть квесты недели' : 'Развернуть квесты недели'}
        >
          <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
            <Ionicons name="chevron-forward" size={22} color={colors.muted} />
          </Animated.View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title}>Квесты недели</Text>
            {open && hintsEnabled ? (
              <Text style={styles.sub}>
                Неделя с {snap?.weekKey ?? weekKey} · сброс по понедельникам
              </Text>
            ) : null}
          </View>
        </Pressable>
        {open ? (
          <Pressable onPress={() => void load()} hitSlop={8} accessibilityLabel="Обновить">
            <Ionicons name="refresh" size={22} color={colors.blue} />
          </Pressable>
        ) : null}
      </View>

      {open && loading && !snap ? (
        <View style={{ alignItems: 'center', paddingVertical: 16 }}>
          <ActivityIndicator color={colors.blue} />
        </View>
      ) : null}

      {open && !(loading && !snap) ? (
        <>
          <View style={styles.row}>
            <View style={styles.done}>
              <Ionicons name={q1 ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={q1 ? colors.green : colors.muted} />
            </View>
            <View style={styles.textWrap}>
              <Text style={styles.qTitle}>Узнайте рынок</Text>
              <Text style={styles.qMeta}>
                Откройте карточки {Math.min(snap?.instrumentKeys.length ?? 0, 3)}/3 разных инструментов
              </Text>
            </View>
          </View>

          <View style={styles.row}>
            <View style={styles.done}>
              <Ionicons name={q2 ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={q2 ? colors.green : colors.muted} />
            </View>
            <View style={styles.textWrap}>
              <Text style={styles.qTitle}>Сделка</Text>
              <Text style={styles.qMeta}>
                {tradesThisWeek >= 1 ? 'Есть сделка с бумагами на этой неделе' : 'Совершите хотя бы одну сделку с бумагами'}
              </Text>
            </View>
          </View>

          <View style={[styles.row, styles.rowLast]}>
            <View style={styles.done}>
              <Ionicons name={q3 ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={q3 ? colors.green : colors.muted} />
            </View>
            <View style={styles.textWrap}>
              <Text style={styles.qTitle}>Вкладка «Рынок»</Text>
              <Text style={styles.qMeta}>
                {q3 ? 'Вы уже заглядывали на вкладку «Рынок»' : 'Откройте вкладку «Рынок» внизу экрана'}
              </Text>
            </View>
          </View>
        </>
      ) : null}
    </SoftSurface>
  );
}
