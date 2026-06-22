import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type ScrollView } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';

const WEEKDAY_HEADERS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

type CalendarColors = {
  text: string;
  muted: string;
  border: string;
  blue: string;
  surfaceElevated: string;
  surfaceMuted: string;
};

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/** Понедельник = 0 … воскресенье = 6 для первого числа месяца */
function mondayIndexOfMonthStart(year: number, monthIndex: number): number {
  const wd = new Date(year, monthIndex, 1).getDay();
  return (wd + 6) % 7;
}

type ReminderCalendarCardProps = {
  selected: Date;
  onSelect: (next: Date) => void;
  colors: CalendarColors;
  /** Только для режима «один раз» — ограничить выбор прошлым нет смысла для напоминания */
  minDate?: Date;
};

export function ReminderCalendarCard({ selected, onSelect, colors, minDate }: ReminderCalendarCardProps) {
  const [view, setView] = useState(() => ({
    y: selected.getFullYear(),
    m: selected.getMonth(),
  }));

  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(new Date(view.y, view.m, 1)),
    [view.y, view.m]
  );

  const grid = useMemo(() => {
    const dim = daysInMonth(view.y, view.m);
    const lead = mondayIndexOfMonthStart(view.y, view.m);
    const cells: ({ day: number } | null)[] = [];
    for (let i = 0; i < lead; i++) cells.push(null);
    for (let d = 1; d <= dim; d++) cells.push({ day: d });
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [view.y, view.m]);

  const shiftMonth = useCallback((delta: number) => {
    setView((v) => {
      const d = new Date(v.y, v.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }, []);

  const pickDay = useCallback(
    (day: number) => {
      const next = new Date(view.y, view.m, day, selected.getHours(), selected.getMinutes(), 0, 0);
      if (minDate) {
        const start = new Date(minDate);
        start.setHours(0, 0, 0, 0);
        if (next.getTime() < start.getTime()) return;
      }
      onSelect(next);
    },
    [view.y, view.m, selected, onSelect, minDate]
  );

  const isSelected = (day: number) =>
    selected.getFullYear() === view.y && selected.getMonth() === view.m && selected.getDate() === day;

  const isToday = (day: number) => {
    const t = new Date();
    return t.getFullYear() === view.y && t.getMonth() === view.m && t.getDate() === day;
  };

  return (
    <View
      style={{
        borderRadius: 16,
        padding: 14,
        backgroundColor: colors.surfaceElevated,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <Pressable
          onPress={() => shiftMonth(-1)}
          hitSlop={12}
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surfaceMuted,
          }}
          accessibilityLabel="Предыдущий месяц"
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text, textTransform: 'capitalize' }}>
          {monthLabel}
        </Text>
        <Pressable
          onPress={() => shiftMonth(1)}
          hitSlop={12}
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surfaceMuted,
          }}
          accessibilityLabel="Следующий месяц"
        >
          <Ionicons name="chevron-forward" size={22} color={colors.text} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', marginBottom: 6 }}>
        {WEEKDAY_HEADERS.map((h) => (
          <View key={h} style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: 11, fontWeight: '800', color: colors.muted }}>{h}</Text>
          </View>
        ))}
      </View>
      {Array.from({ length: Math.ceil(grid.length / 7) }).map((_, row) => (
        <View key={`row-${row}`} style={{ flexDirection: 'row', marginBottom: 4 }}>
          {grid.slice(row * 7, row * 7 + 7).map((cell, j) => {
            const idx = row * 7 + j;
            if (!cell) {
              return <View key={`e-${idx}`} style={{ flex: 1, height: 40, marginHorizontal: 2 }} />;
            }
            const d = cell.day;
            const sel = isSelected(d);
            const today = isToday(d);
            return (
              <Pressable
                key={`d-${d}-${idx}`}
                onPress={() => pickDay(d)}
                style={{ flex: 1, height: 40, marginHorizontal: 2 }}
              >
                <View
                  style={{
                    flex: 1,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: sel ? colors.blue : today ? `${colors.blue}22` : 'transparent',
                    borderWidth: !sel && today ? StyleSheet.hairlineWidth : 0,
                    borderColor: colors.blue,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: sel ? '800' : '700',
                      color: sel ? '#fff' : colors.text,
                    }}
                  >
                    {d}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Пикселей жеста на один шаг (час или минута). */
const SWIPE_PX_PER_STEP = 22;
const TIME_COLUMN_H = 168;
/** Пауза до начала автоповтора стрелок (мс). */
const ARROW_HOLD_DELAY_MS = 400;
/** Интервал шагов при удержании до ускорения (мс). */
const ARROW_REPEAT_SLOW_MS = 72;
/** Через сколько мс удержания перейти на быстрый шаг. */
const ARROW_ACCEL_AFTER_MS = 900;
/** Интервал после ускорения (мс). */
const ARROW_REPEAT_FAST_MS = 36;

type TimeColors = CalendarColors;

type ReminderTimeWheelsProps = {
  date: Date;
  onChange: (next: Date) => void;
  colors: TimeColors;
  /** Ref на ScrollView модалки (из `react-native`) — для `blocksExternalGesture` с RNGH Pan. */
  timeWheelBlocksScrollRef?: React.RefObject<ScrollView | null>;
};

export function ReminderTimeWheels({ date, onChange, colors, timeWheelBlocksScrollRef }: ReminderTimeWheelsProps) {
  const hour = date.getHours();
  const minute = date.getMinutes();

  const dateRef = useRef(date);
  dateRef.current = date;

  const lastEmittedH = useRef(hour);
  const lastEmittedM = useRef(minute);
  const grantH = useRef(hour);
  const grantM = useRef(minute);

  useEffect(() => {
    lastEmittedH.current = hour;
    lastEmittedM.current = minute;
  }, [hour, minute]);

  const emit = useCallback((h: number, m: number) => {
    const d = new Date(dateRef.current);
    d.setHours(h, m, 0, 0);
    onChange(d);
  }, [onChange]);

  const beginHour = useCallback(() => {
    grantH.current = lastEmittedH.current;
  }, []);
  const updateHour = useCallback((translationY: number) => {
    const steps = Math.round(-translationY / SWIPE_PX_PER_STEP);
    const nh = (grantH.current + steps + 240) % 24;
    if (nh !== lastEmittedH.current) {
      lastEmittedH.current = nh;
      emit(nh, lastEmittedM.current);
    }
  }, [emit]);

  const beginMinute = useCallback(() => {
    grantM.current = lastEmittedM.current;
  }, []);
  const updateMinute = useCallback((translationY: number) => {
    const steps = Math.round(-translationY / SWIPE_PX_PER_STEP);
    const nm = (grantM.current + steps + 3600) % 60;
    if (nm !== lastEmittedM.current) {
      lastEmittedM.current = nm;
      emit(lastEmittedH.current, nm);
    }
  }, [emit]);

  const bumpHourBy = useCallback(
    (delta: number, withHaptic = true) => {
      if (withHaptic) void Haptics.selectionAsync();
      const nh = (lastEmittedH.current + delta + 240) % 24;
      lastEmittedH.current = nh;
      emit(nh, lastEmittedM.current);
    },
    [emit]
  );

  const bumpMinuteBy = useCallback(
    (delta: number, withHaptic = true) => {
      if (withHaptic) void Haptics.selectionAsync();
      const nm = (lastEmittedM.current + delta + 3600) % 60;
      lastEmittedM.current = nm;
      emit(lastEmittedH.current, nm);
    },
    [emit]
  );

  const arrowHoldRef = useRef<{
    delay?: ReturnType<typeof setTimeout>;
    interval?: ReturnType<typeof setInterval>;
    accel?: ReturnType<typeof setTimeout>;
  }>({});

  const clearArrowHold = useCallback(() => {
    const h = arrowHoldRef.current;
    if (h.delay) clearTimeout(h.delay);
    if (h.interval) clearInterval(h.interval);
    if (h.accel) clearTimeout(h.accel);
    arrowHoldRef.current = {};
  }, []);

  useEffect(() => () => clearArrowHold(), [clearArrowHold]);

  /** Один тап — первый шаг с хаптиком; удержание — повтор, без хаптика на каждый шаг. */
  const startArrowHold = useCallback(
    (step: (withHaptic: boolean) => void) => {
      clearArrowHold();
      step(true);
      arrowHoldRef.current.delay = setTimeout(() => {
        arrowHoldRef.current.interval = setInterval(() => step(false), ARROW_REPEAT_SLOW_MS);
        arrowHoldRef.current.accel = setTimeout(() => {
          const cur = arrowHoldRef.current.interval;
          if (cur) clearInterval(cur);
          arrowHoldRef.current.interval = setInterval(() => step(false), ARROW_REPEAT_FAST_MS);
          delete arrowHoldRef.current.accel;
        }, ARROW_ACCEL_AFTER_MS);
        delete arrowHoldRef.current.delay;
      }, ARROW_HOLD_DELAY_MS);
    },
    [clearArrowHold]
  );

  const hourPan = useMemo(() => {
    const g = Gesture.Pan()
      .activeOffsetY([-6, 6])
      .failOffsetX([-36, 36])
      .onBegin(() => {
        runOnJS(beginHour)();
      })
      .onUpdate((e) => {
        runOnJS(updateHour)(e.translationY);
      });
    if (timeWheelBlocksScrollRef) {
      g.blocksExternalGesture(timeWheelBlocksScrollRef as never);
    }
    return g;
  }, [beginHour, updateHour, timeWheelBlocksScrollRef]);

  const minutePan = useMemo(() => {
    const g = Gesture.Pan()
      .activeOffsetY([-6, 6])
      .failOffsetX([-36, 36])
      .onBegin(() => {
        runOnJS(beginMinute)();
      })
      .onUpdate((e) => {
        runOnJS(updateMinute)(e.translationY);
      });
    if (timeWheelBlocksScrollRef) {
      g.blocksExternalGesture(timeWheelBlocksScrollRef as never);
    }
    return g;
  }, [beginMinute, updateMinute, timeWheelBlocksScrollRef]);

  const timeColumn = (
    label: string,
    formatted: string,
    gesture: ReturnType<typeof Gesture.Pan>,
    kind: 'hour' | 'minute'
  ) => {
    const stepUp = (haptic: boolean) => (kind === 'hour' ? bumpHourBy(1, haptic) : bumpMinuteBy(1, haptic));
    const stepDown = (haptic: boolean) => (kind === 'hour' ? bumpHourBy(-1, haptic) : bumpMinuteBy(-1, haptic));
    return (
      <View
        style={{
          flex: 1,
          height: TIME_COLUMN_H,
          borderRadius: 14,
          backgroundColor: colors.surfaceMuted,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          overflow: 'hidden',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingVertical: 10,
        }}
        collapsable={false}
      >
        <Pressable
          onPressIn={() => startArrowHold(stepUp)}
          onPressOut={clearArrowHold}
          hitSlop={10}
          style={({ pressed }) => ({ padding: 6, opacity: pressed ? 0.55 : 1 })}
          accessibilityLabel={kind === 'hour' ? 'Час больше' : 'Минута больше'}
        >
          <Ionicons name="chevron-up" size={22} color={colors.blue} />
        </Pressable>
        <GestureDetector gesture={gesture}>
          <View
            style={{ flex: 1, width: '100%', justifyContent: 'center', alignItems: 'center', minHeight: 72 }}
            collapsable={false}
          >
            <Text style={{ fontSize: 11, fontWeight: '800', color: colors.muted, letterSpacing: 0.4 }}>{label}</Text>
            <Text
              style={{
                marginTop: 4,
                fontSize: 44,
                fontWeight: '800',
                color: colors.text,
                fontVariant: ['tabular-nums'],
                lineHeight: 50,
              }}
            >
              {formatted}
            </Text>
          </View>
        </GestureDetector>
        <Pressable
          onPressIn={() => startArrowHold(stepDown)}
          onPressOut={clearArrowHold}
          hitSlop={10}
          style={({ pressed }) => ({ padding: 6, opacity: pressed ? 0.55 : 1 })}
          accessibilityLabel={kind === 'hour' ? 'Час меньше' : 'Минута меньше'}
        >
          <Ionicons name="chevron-down" size={22} color={colors.blue} />
        </Pressable>
      </View>
    );
  };

  return (
    <View
      style={{
        borderRadius: 16,
        paddingVertical: 12,
        paddingHorizontal: 10,
        backgroundColor: colors.surfaceElevated,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 10 }}>
        <Ionicons name="time-outline" size={22} color={colors.blue} />
        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>Время</Text>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.blue, fontVariant: ['tabular-nums'] }}>
          {pad2(hour)}:{pad2(minute)}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        {timeColumn('Часы', pad2(hour), hourPan, 'hour')}
        <Text style={{ fontSize: 28, fontWeight: '800', color: colors.muted, paddingBottom: 8 }}>:</Text>
        {timeColumn('Минуты', pad2(minute), minutePan, 'minute')}
      </View>
    </View>
  );
}
