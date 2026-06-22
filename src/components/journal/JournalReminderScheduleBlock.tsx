import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { JournalWeekdayExpo } from '../../journal/journalTypes';
import { useTheme } from '../../context/ThemeContext';
import {
  WEEKDAY_TOGGLE_ORDER,
  normalizeWeekdayList,
  type ReminderScheduleDraft,
} from '../../journal/journalReminderUtils';
import { ReminderCalendarCard, ReminderTimeWheels } from './ReminderScheduleVisualPickers';

type Colors = {
  text: string;
  muted: string;
  border: string;
  blue: string;
  surfaceMuted: string;
  surfaceElevated: string;
};

type Props = {
  draft: ReminderScheduleDraft;
  onChange: (next: ReminderScheduleDraft) => void;
  colors: Colors;
  /** Ref на RN ScrollView модалки — связка с Pan «часов» через blocksExternalGesture. */
  timeWheelBlocksScrollRef?: React.RefObject<ScrollView | null>;
};

export function JournalReminderScheduleBlock({ draft, onChange, colors, timeWheelBlocksScrollRef }: Props) {
  const { modalBackdrop, modalSurface, softUi, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const [skipSheetOpen, setSkipSheetOpen] = useState(false);

  const timezoneLabel = React.useMemo(() => {
    const now = new Date();
    const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local time';
    const offsetMinutes = -now.getTimezoneOffset();
    const sign = offsetMinutes >= 0 ? '+' : '-';
    const hh = Math.floor(Math.abs(offsetMinutes) / 60);
    const mm = Math.abs(offsetMinutes) % 60;
    const gmt = `GMT${sign}${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    return `${tzName} (${gmt})`;
  }, []);

  const todayStart = useMemo(() => {
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return t;
  }, []);

  const setMode = useCallback(
    (mode: ReminderScheduleDraft['mode']) => {
      onChange({ ...draft, mode });
    },
    [draft, onChange]
  );

  const toggleWeekday = useCallback(
    (expo: JournalWeekdayExpo) => {
      const set = new Set(draft.weekdays);
      if (set.has(expo)) set.delete(expo);
      else set.add(expo);
      onChange({ ...draft, weekdays: normalizeWeekdayList([...set]) });
    },
    [draft, onChange]
  );

  const toggleDailySkip = useCallback(
    (expo: JournalWeekdayExpo) => {
      void Haptics.selectionAsync();
      const set = new Set(draft.dailySkipWeekdays);
      if (set.has(expo)) set.delete(expo);
      else set.add(expo);
      onChange({ ...draft, dailySkipWeekdays: normalizeWeekdayList([...set]) });
    },
    [draft, onChange]
  );

  const skipSummary = useMemo(() => {
    const skip = draft.dailySkipWeekdays;
    if (!skip.length) return 'Без исключений — напоминание каждый день';
    const labels = skip
      .map((w) => WEEKDAY_TOGGLE_ORDER.find((x) => x.expo === w)?.short ?? '')
      .filter(Boolean)
      .join(', ');
    return `Не напоминать: ${labels}`;
  }, [draft.dailySkipWeekdays]);

  const pickerColors = {
    text: colors.text,
    muted: colors.muted,
    border: colors.border,
    blue: colors.blue,
    surfaceElevated: colors.surfaceElevated,
    surfaceMuted: colors.surfaceMuted,
  };

  const modePill = (mode: ReminderScheduleDraft['mode'], label: string, icon: React.ComponentProps<typeof Ionicons>['name']) => {
    const active = draft.mode === mode;
    return (
      <Pressable
        key={mode}
        onPress={() => {
          void Haptics.selectionAsync();
          setMode(mode);
        }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: 999,
          backgroundColor: active ? colors.blue : colors.surfaceElevated,
          borderWidth: active ? 0 : StyleSheet.hairlineWidth,
          borderColor: colors.border,
          ...(softUi && active
            ? {
                shadowColor: '#000',
                shadowOpacity: isDark ? 0.35 : 0.18,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 3 },
                elevation: 4,
              }
            : {}),
        }}
      >
        <Ionicons name={icon} size={18} color={active ? '#fff' : colors.muted} />
        <Text style={{ fontWeight: '800', color: active ? '#fff' : colors.text, fontSize: 13 }}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <View
      style={{
        marginBottom: 14,
        paddingVertical: 14,
        paddingHorizontal: 14,
        borderRadius: 16,
        backgroundColor: colors.surfaceMuted,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        ...(softUi
          ? {
              shadowColor: '#000',
              shadowOpacity: isDark ? 0.2 : 0.06,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 4 },
              elevation: 3,
            }
          : {}),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: draft.enabled ? 12 : 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              backgroundColor: `${colors.blue}22`,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="notifications-outline" size={22} color={colors.blue} />
          </View>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>Уведомление</Text>
        </View>
        <Switch
          value={draft.enabled}
          onValueChange={(v) => onChange({ ...draft, enabled: v })}
          trackColor={{ false: colors.border, true: `${colors.blue}88` }}
          thumbColor={draft.enabled ? colors.blue : colors.surfaceElevated}
        />
      </View>
      <Text style={{ fontSize: 11, color: colors.muted, marginBottom: draft.enabled ? 12 : 0, lineHeight: 16 }}>
        Часовой пояс: {timezoneLabel}
      </Text>
      {draft.enabled ? (
        <>
          <Text style={{ fontSize: 12, fontWeight: '800', color: colors.muted, marginBottom: 10, letterSpacing: 0.3 }}>
            ПОВТОР
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            {modePill('once', 'Один раз', 'calendar-outline')}
            {modePill('daily', 'Каждый день', 'repeat-outline')}
            {modePill('weekly', 'По дням недели', 'calendar-number-outline')}
          </View>

          {draft.mode === 'once' ? (
            <>
              <Text style={{ fontSize: 12, fontWeight: '800', color: colors.muted, marginBottom: 8 }}>ДАТА</Text>
              <ReminderCalendarCard
                selected={draft.at}
                onSelect={(d) => onChange({ ...draft, at: d })}
                colors={pickerColors}
                minDate={todayStart}
              />
            </>
          ) : null}

          <Text style={{ fontSize: 12, fontWeight: '800', color: colors.muted, marginTop: draft.mode === 'once' ? 16 : 0, marginBottom: 8 }}>
            ВРЕМЯ
          </Text>
          <ReminderTimeWheels
            date={draft.at}
            onChange={(d) => onChange({ ...draft, at: d })}
            colors={pickerColors}
            timeWheelBlocksScrollRef={timeWheelBlocksScrollRef}
          />

          {draft.mode === 'daily' ? (
            <Pressable
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setSkipSheetOpen(true);
              }}
              style={({ pressed }) => ({
                marginTop: 16,
                paddingVertical: 14,
                paddingHorizontal: 14,
                borderRadius: 14,
                backgroundColor: pressed ? `${colors.blue}18` : colors.surfaceElevated,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: draft.dailySkipWeekdays.length ? colors.blue : colors.border,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              })}
            >
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <Ionicons name="ban-outline" size={20} color={colors.blue} />
                  <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>Исключения по дням</Text>
                </View>
                <Text style={{ fontSize: 12, color: colors.muted, lineHeight: 17 }}>{skipSummary}</Text>
              </View>
              <Ionicons name="chevron-forward" size={22} color={colors.muted} />
            </Pressable>
          ) : null}

          {draft.mode === 'weekly' ? (
            <>
              <Text style={{ fontSize: 12, fontWeight: '800', color: colors.muted, marginTop: 16, marginBottom: 8 }}>
                ДНИ НЕДЕЛИ
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {WEEKDAY_TOGGLE_ORDER.map(({ expo, short }) => {
                  const on = draft.weekdays.includes(expo);
                  return (
                    <Pressable
                      key={expo}
                      onPress={() => toggleWeekday(expo)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                        borderRadius: 12,
                        backgroundColor: on ? colors.blue : colors.surfaceElevated,
                        borderWidth: on ? 0 : StyleSheet.hairlineWidth,
                        borderColor: colors.border,
                        minWidth: 44,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontWeight: '800', fontSize: 13, color: on ? '#fff' : colors.text }}>{short}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
        </>
      ) : null}

      <Modal
        visible={skipSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSkipSheetOpen(false)}
        statusBarTranslucent
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'flex-end' }}
          onPress={() => setSkipSheetOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              paddingBottom: Math.max(insets.bottom, 16),
              paddingTop: 10,
              paddingHorizontal: 18,
              maxHeight: '78%',
              width: '100%',
              maxWidth: 480,
              alignSelf: 'center',
              backgroundColor: modalSurface(colors.surfaceElevated),
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
            }}
          >
            <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginBottom: 14 }} />
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>Без уведомления</Text>
            <Text style={{ fontSize: 13, color: colors.muted, lineHeight: 19, marginBottom: 18 }}>
              Отметьте дни, когда напоминание приходить не должно (например выходные). В остальные дни — каждый день в
              выбранное время.
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginBottom: 20 }}>
              {WEEKDAY_TOGGLE_ORDER.map(({ expo, short }) => {
                const skipped = draft.dailySkipWeekdays.includes(expo);
                return (
                  <Pressable
                    key={expo}
                    onPress={() => toggleDailySkip(expo)}
                    style={{
                      width: (Math.min(winW, 480) - 36 - 60) / 7,
                      minWidth: 40,
                      maxWidth: 52,
                      aspectRatio: 1,
                      borderRadius: 999,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: skipped ? `${colors.blue}35` : colors.surfaceMuted,
                      borderWidth: 2,
                      borderColor: skipped ? colors.blue : colors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '800',
                        color: skipped ? colors.blue : colors.text,
                      }}
                    >
                      {short}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                onPress={() => {
                  onChange({ ...draft, dailySkipWeekdays: [] });
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }}
                style={{
                  flex: 1,
                  paddingVertical: 14,
                  borderRadius: 14,
                  alignItems: 'center',
                  backgroundColor: colors.surfaceMuted,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.border,
                }}
              >
                <Text style={{ fontWeight: '800', color: colors.text }}>Сбросить</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setSkipSheetOpen(false);
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                }}
                style={{
                  flex: 1,
                  paddingVertical: 14,
                  borderRadius: 14,
                  alignItems: 'center',
                  backgroundColor: colors.blue,
                }}
              >
                <Text style={{ fontWeight: '800', color: '#fff' }}>Готово</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}



