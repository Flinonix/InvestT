import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import type { AchievementDef } from '../utils/profileAchievements';
import { AchievementDetailModal } from './AchievementDetailModal';
import { MedalVisual } from './ProfileMedalVisual';

const COLLAPSED_VISIBLE_MEDALS = 4;

export function ProfileAchievementsSection({
  items,
  pinnedAchievementIds = [],
  onTogglePinAchievement,
  maxPinned = 4,
}: {
  items: AchievementDef[];
  /** Закреплённые на профиле (до `maxPinned`), только earned. */
  pinnedAchievementIds?: string[];
  onTogglePinAchievement?: (id: string) => void;
  maxPinned?: number;
}) {
  const { colors } = useTheme();
  const [tab, setTab] = useState<'all' | 'earned'>('all');
  const [medalsExpanded, setMedalsExpanded] = useState(false);
  const [selected, setSelected] = useState<AchievementDef | null>(null);
  const [earnedAtMap, setEarnedAtMap] = useState<Record<string, number>>({});
  const [earnedMapReady, setEarnedMapReady] = useState(false);
  const EARNED_AT_KEY = '@profile_achievement_earned_at_v1';
  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          marginTop: 14,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 14,
          padding: 14,
        },
        headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
        headTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
        sub: { color: colors.muted, fontSize: 12, marginBottom: 10, lineHeight: 16 },
        tabs: { flexDirection: 'row', gap: 8, marginBottom: 12 },
        tab: {
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        tabOn: { backgroundColor: colors.blue, borderColor: colors.blue },
        tabText: { color: colors.text, fontSize: 12, fontWeight: '700' },
        tabTextOn: { color: '#fff' },
        row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between' },
        cell: { width: '30%', minWidth: 100, alignItems: 'center', marginBottom: 14 },
        title: { color: colors.text, fontSize: 11, fontWeight: '800', textAlign: 'center', marginTop: 6 },
        hint: { color: colors.muted, fontSize: 9, textAlign: 'center', marginTop: 2 },
        barTrack: {
          marginTop: 6,
          width: '100%',
          height: 4,
          borderRadius: 999,
          backgroundColor: colors.border,
          overflow: 'hidden',
        },
        barFill: { height: '100%', borderRadius: 999, backgroundColor: colors.blue },
        expandOval: {
          alignSelf: 'center',
          marginTop: 10,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingVertical: 11,
          paddingHorizontal: 26,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        expandOvalText: { color: colors.blue, fontSize: 13, fontWeight: '800' },
      }),
    [colors]
  );

  useEffect(() => {
    setMedalsExpanded(false);
  }, [tab]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(EARNED_AT_KEY);
        if (!mounted || !raw) {
          setEarnedMapReady(true);
          return;
        }
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object') {
          const next: Record<string, number> = {};
          for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof v === 'number' && Number.isFinite(v) && v > 0) next[k] = v;
          }
          setEarnedAtMap(next);
        }
      } catch {
        // ignore
      } finally {
        if (mounted) setEarnedMapReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!earnedMapReady) return;
    const next = { ...earnedAtMap };
    let changed = false;
    const now = Date.now();
    for (const a of items) {
      if (a.earned && !next[a.id]) {
        next[a.id] = now;
        changed = true;
      }
    }
    if (!changed) return;
    setEarnedAtMap(next);
    void AsyncStorage.setItem(EARNED_AT_KEY, JSON.stringify(next));
  }, [items, earnedAtMap, earnedMapReady]);

  const earnedCount = items.filter((x) => x.earned).length;
  const filtered = tab === 'earned' ? items.filter((x) => x.earned) : items;
  const showMedalsExpandToggle = filtered.length > COLLAPSED_VISIBLE_MEDALS;
  const displayedMedals = useMemo(() => {
    if (!showMedalsExpandToggle || medalsExpanded) return filtered;
    return filtered.slice(0, COLLAPSED_VISIBLE_MEDALS);
  }, [filtered, medalsExpanded, showMedalsExpandToggle]);

  return (
    <View style={styles.wrap}>
      <View style={styles.headRow}>
        <Text style={styles.headTitle}>Достижения</Text>
        <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700' }}>
          {earnedCount}/{items.length}
        </Text>
      </View>
      <Text style={styles.sub}>
        Медали за сделки, пополнения и ранг — как в геймификации брокерских приложений. Прогресс считается по данным
        этого устройства.
      </Text>
      <View style={styles.tabs}>
        <Pressable style={[styles.tab, tab === 'all' && styles.tabOn]} onPress={() => setTab('all')}>
          <Text style={[styles.tabText, tab === 'all' && styles.tabTextOn]}>Все</Text>
        </Pressable>
        <Pressable style={[styles.tab, tab === 'earned' && styles.tabOn]} onPress={() => setTab('earned')}>
          <Text style={[styles.tabText, tab === 'earned' && styles.tabTextOn]}>Получены</Text>
        </Pressable>
      </View>
      <ScrollView horizontal={false} showsVerticalScrollIndicator={false}>
        <View style={styles.row}>
          {displayedMedals.map((a) => (
            <Pressable key={a.id} style={styles.cell} onPress={() => setSelected(a)}>
              <MedalVisual id={a.id} tier={a.tier} icon={a.icon} earned={a.earned} size={76} />
              <Text style={styles.title} numberOfLines={2}>
                {a.title}
              </Text>
              {!a.earned ? (
                <>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${Math.round(a.progress * 100)}%` }]} />
                  </View>
                  <Text style={styles.hint} numberOfLines={2}>
                    {a.progressHint}
                  </Text>
                </>
              ) : (
                <Text style={[styles.hint, { color: colors.green }]}>Получено</Text>
              )}
            </Pressable>
          ))}
        </View>
        {showMedalsExpandToggle ? (
          <Pressable
            style={styles.expandOval}
            onPress={() => setMedalsExpanded((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={medalsExpanded ? 'Свернуть список медалей' : 'Показать все медали'}
          >
            <Text style={styles.expandOvalText}>{medalsExpanded ? 'Свернуть' : 'Развернуть'}</Text>
            <Ionicons name={medalsExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.blue} />
          </Pressable>
        ) : null}
      </ScrollView>
      <AchievementDetailModal
        achievement={selected}
        onClose={() => setSelected(null)}
        pinnedAchievementIds={pinnedAchievementIds}
        onTogglePinAchievement={onTogglePinAchievement}
        maxPinned={maxPinned}
      />
    </View>
  );
}
