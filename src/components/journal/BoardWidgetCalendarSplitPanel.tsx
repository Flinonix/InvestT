import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ThemeColors } from '../../theme/theme';
import { neumorphicInsetSurface, neumorphicRaisedRow } from '../../theme/softUi';
import type { ThemeTokens } from '../../theme/tokens';
import type { BoardEvent } from '../../journal/journalTypes';
import { NeomorphShadow } from '../ui/NeomorphShadow';

const LEFT_PANEL_BG = '#2C2C34';
const RIGHT_PANEL_LIGHT = '#ffffff';

const WEEKDAYS_RU = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'] as const;

export function isSameCalendarDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

type Colors = {
  text: string;
  muted: string;
  border: string;
  green: string;
  card: string;
  surfaceMuted: string;
};

export type BoardWidgetCalendarSplitPanelProps = {
  widgetId: string;
  events: BoardEvent[];
  colors: Colors;
  themeColors: ThemeColors;
  softUi: boolean;
  isDark: boolean;
  tokens: ThemeTokens;
  onAddEvent: () => void;
  onToggleEventDone: (eventId: string) => void;
  onCollapse: () => void;
};

export function BoardWidgetCalendarSplitPanel({
  widgetId,
  events,
  colors,
  themeColors,
  softUi,
  isDark,
  tokens,
  onAddEvent,
  onToggleEventDone,
  onCollapse,
}: BoardWidgetCalendarSplitPanelProps) {
  const [cursorMonth, setCursorMonth] = useState(() => startOfMonth(new Date()));
  const [selectedDay, setSelectedDay] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  });

  const widgetEvents = useMemo(
    () => events.filter((e) => e.boardWidgetId === widgetId),
    [events, widgetId]
  );

  const eventDayKeys = useMemo(() => {
    const set = new Set<string>();
    for (const e of widgetEvents) {
      const d = new Date(e.at);
      if (!Number.isNaN(d.getTime())) set.add(dayKey(d));
    }
    return set;
  }, [widgetEvents]);

  const monthLabel = useMemo(() => {
    const raw = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(cursorMonth);
    return raw.replace(/^./, (c) => c.toUpperCase());
  }, [cursorMonth]);

  const yearLabel = cursorMonth.getFullYear();

  const calendarCells = useMemo(() => {
    const first = startOfMonth(cursorMonth);
    const startWeekday = first.getDay();
    const daysInMonth = new Date(cursorMonth.getFullYear(), cursorMonth.getMonth() + 1, 0).getDate();
    const cells: ({ kind: 'empty' } | { kind: 'day'; n: number })[] = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ kind: 'empty' });
    for (let n = 1; n <= daysInMonth; n++) cells.push({ kind: 'day', n });
    while (cells.length % 7 !== 0) cells.push({ kind: 'empty' });
    return cells;
  }, [cursorMonth]);

  const dayEvents = useMemo(() => {
    return widgetEvents
      .filter((e) => {
        const d = new Date(e.at);
        return !Number.isNaN(d.getTime()) && isSameCalendarDay(d, selectedDay);
      })
      .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  }, [widgetEvents, selectedDay]);

  const shiftMonth = useCallback((delta: number) => {
    setCursorMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));
  }, []);

  const rightBg = softUi ? themeColors.surfaceElevated : RIGHT_PANEL_LIGHT;
  const rightChrome = softUi ? neumorphicRaisedRow(themeColors, isDark, tokens, false) : {};

  const splitInner = (
    <View style={[styles.split, softUi && { borderRadius: tokens.radii.lg, overflow: 'hidden' }]}>
      <View
        style={[
          styles.left,
          softUi
            ? {
                ...neumorphicInsetSurface('row', themeColors, isDark, tokens),
                backgroundColor: isDark ? themeColors.surfaceElevated : LEFT_PANEL_BG,
              }
            : { backgroundColor: LEFT_PANEL_BG },
        ]}
      >
        <View style={styles.leftHeader}>
          <Pressable onPress={onCollapse} hitSlop={10} style={styles.iconBtn} accessibilityLabel="Свернуть">
            <Ionicons name="chevron-down" size={24} color="#fff" />
          </Pressable>
          <Pressable onPress={onAddEvent} hitSlop={8} style={styles.plusCircle} accessibilityLabel="Добавить событие">
            <Ionicons name="add" size={22} color="#fff" />
          </Pressable>
        </View>
        <Text style={styles.dayNum}>{selectedDay.getDate()}</Text>
        <Text style={styles.dayWeek}>
          {new Intl.DateTimeFormat('ru-RU', { weekday: 'long' }).format(selectedDay).toUpperCase()}
        </Text>
        <ScrollView style={styles.eventList} showsVerticalScrollIndicator={false} nestedScrollEnabled>
          {dayEvents.length === 0 ? (
            <Text style={styles.noEv}>Нет событий</Text>
          ) : (
            dayEvents.map((ev) => {
              const t = new Date(ev.at);
              const timeStr = Number.isNaN(t.getTime())
                ? ''
                : t.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
              const done = ev.calendarDone === true;
              return (
                <Pressable key={ev.id} onPress={() => onToggleEventDone(ev.id)} style={styles.evRow}>
                  <View
                    style={[
                      styles.evDot,
                      { borderColor: '#fff' },
                      done ? { backgroundColor: colors.green, borderColor: colors.green } : null,
                    ]}
                  >
                    {done ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.evTitle, done && styles.evTitleDone]} numberOfLines={2}>
                      {ev.title || 'Событие'}
                    </Text>
                    {timeStr ? <Text style={styles.evTime}>{timeStr}</Text> : null}
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </View>

      <View style={[styles.right, { backgroundColor: rightBg }, !softUi ? {} : rightChrome]}>
        <View style={styles.rightTopRow}>
          <View style={{ flex: 1 }} />
          <View style={styles.yearRow}>
            <Ionicons name="calendar-outline" size={16} color={colors.muted} />
            <Text style={[styles.yearText, { color: colors.text }]}>{yearLabel}</Text>
          </View>
        </View>
        <View style={styles.monthNav}>
          <Pressable onPress={() => shiftMonth(-1)} hitSlop={8}>
            <Ionicons name="chevron-back" size={18} color={colors.muted} />
          </Pressable>
          <Text style={[styles.monthCaps, { color: colors.text }]}>{monthLabel}</Text>
          <Pressable onPress={() => shiftMonth(1)} hitSlop={8}>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        </View>
        <View style={styles.weekRow}>
          {WEEKDAYS_RU.map((d) => (
            <Text key={d} style={[styles.weekCell, { color: colors.muted }]}>
              {d}
            </Text>
          ))}
        </View>
        <View style={styles.grid}>
          {Array.from({ length: Math.ceil(calendarCells.length / 7) }).map((_, row) => (
            <View key={`row-${row}`} style={styles.gridRow}>
              {calendarCells.slice(row * 7, row * 7 + 7).map((c, col) => {
                const idx = row * 7 + col;
                if (c.kind === 'empty') return <View key={`e-${idx}`} style={styles.cell} />;
                const cellDate = new Date(cursorMonth.getFullYear(), cursorMonth.getMonth(), c.n);
                const sel = isSameCalendarDay(cellDate, selectedDay);
                const hasDot = eventDayKeys.has(dayKey(cellDate));
                return (
                  <Pressable
                    key={`d-${c.n}`}
                    onPress={() => setSelectedDay(cellDate)}
                    style={({ pressed }) => [
                      styles.cell,
                      pressed ? { opacity: 0.85 } : null,
                    ]}
                  >
                    <View
                      style={[
                        styles.dayBubble,
                        sel && { backgroundColor: colors.green },
                        !sel && softUi
                          ? {
                              backgroundColor: themeColors.card,
                              ...neumorphicRaisedRow(themeColors, isDark, tokens, false),
                            }
                          : !sel && { backgroundColor: 'transparent' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayBubbleText,
                          { color: sel ? '#fff' : softUi ? colors.text : '#333' },
                          sel && { fontWeight: '800' },
                        ]}
                      >
                        {c.n}
                      </Text>
                    </View>
                    {hasDot ? (
                      <View style={[styles.pip, { backgroundColor: colors.green }]} />
                    ) : (
                      <View style={styles.pipPlaceholder} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </View>
    </View>
  );

  if (softUi) {
    return (
      <NeomorphShadow variant="card" isDark={isDark} tokens={tokens}>
        <View style={{ borderRadius: tokens.radii.card, overflow: 'hidden', flex: 1, minHeight: 260 }}>
          {splitInner}
        </View>
      </NeomorphShadow>
    );
  }

  return <View style={styles.embedRoot}>{splitInner}</View>;
}

const styles = StyleSheet.create({
  embedRoot: { borderRadius: 12, overflow: 'hidden' },
  split: {
    flexDirection: 'row',
    flex: 1,
    minHeight: 260,
  },
  left: {
    width: '40%',
    minWidth: 132,
    paddingHorizontal: 10,
    paddingBottom: 10,
  },
  leftHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    marginBottom: 6,
  },
  iconBtn: { padding: 4 },
  plusCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNum: {
    fontSize: 48,
    fontWeight: '200',
    color: '#fff',
    marginTop: 2,
  },
  dayWeek: {
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 1.1,
    marginBottom: 12,
  },
  eventList: { flexGrow: 1, flexShrink: 1 },
  noEv: { color: 'rgba(255,255,255,0.45)', fontSize: 12, marginTop: 6 },
  evRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 12 },
  evDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  evTitle: { color: '#fff', fontSize: 14, fontWeight: '600' },
  evTitleDone: { opacity: 0.55, textDecorationLine: 'line-through' },
  evTime: { color: 'rgba(255,255,255,0.45)', fontSize: 11, marginTop: 2 },
  right: {
    flex: 1,
    paddingHorizontal: 8,
    paddingBottom: 8,
    paddingTop: 6,
  },
  rightTopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  yearRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  yearText: { fontSize: 13, fontWeight: '700' },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 8,
  },
  monthCaps: { fontSize: 14, fontWeight: '800', letterSpacing: 0.4 },
  weekRow: { flexDirection: 'row', marginBottom: 2 },
  weekCell: {
    flex: 1,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '800',
  },
  grid: {},
  gridRow: { flexDirection: 'row' },
  cell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 2,
  },
  dayBubble: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayBubbleText: { fontSize: 13, fontWeight: '600' },
  pip: { width: 4, height: 4, borderRadius: 2, marginTop: 2 },
  pipPlaceholder: { height: 6 },
});
