import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { BoardEvent } from './journalTypes';
import { resolveEventRepeat } from './journalReminderUtils';

const PREFIX = 'journal-event-';
const ANDROID_CHANNEL = 'journal-events';

let channelReady = false;

/** IDs напоминаний, которые мы уже планировали — чтобы отменить при удалении события. */
let lastSyncedEventIds: string[] = [];

async function ensureChannel(): Promise<void> {
  if (channelReady || Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
    name: 'Ежедневник',
    importance: Notifications.AndroidImportance.HIGH,
  });
  channelReady = true;
}

export async function ensureJournalNotificationPermission(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  if (status === 'granted') return true;
  const { status: next } = await Notifications.requestPermissionsAsync();
  return next === 'granted';
}

async function cancelAllSlotsForEvent(eventId: string): Promise<void> {
  const tasks: Promise<unknown>[] = [
    Notifications.cancelScheduledNotificationAsync(PREFIX + eventId).catch(() => undefined),
  ];
  for (let w = 1; w <= 7; w++) {
    tasks.push(
      Notifications.cancelScheduledNotificationAsync(`${PREFIX}${eventId}:w:${w}`).catch(() => undefined)
    );
  }
  await Promise.all(tasks);
}

/**
 * Пересоздаёт отложенные уведомления по списку событий.
 */
export async function syncJournalEventNotifications(events: BoardEvent[]): Promise<void> {
  await ensureChannel();
  const ok = await ensureJournalNotificationPermission();
  if (!ok) return;

  const nextIds = new Set(events.map((e) => e.id));

  for (const id of lastSyncedEventIds) {
    if (!nextIds.has(id)) {
      await cancelAllSlotsForEvent(id);
    }
  }

  for (const ev of events) {
    await cancelAllSlotsForEvent(ev.id);
  }

  lastSyncedEventIds = events.map((e) => e.id);

  const androidExtra = Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL } : {};

  for (const ev of events) {
    const repeat = resolveEventRepeat(ev);
    const d = new Date(ev.at);
    if (!Number.isFinite(d.getTime())) continue;

    const content = {
      title: 'Ежедневник',
      body: ev.title,
      sound: true,
      ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL } : {}),
    };

    if (repeat.kind === 'once') {
      const when = d.getTime();
      if (when <= Date.now()) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: PREFIX + ev.id,
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(when),
        },
      });
      continue;
    }

    const hour = d.getHours();
    const minute = d.getMinutes();

    if (repeat.kind === 'daily') {
      const skipSet =
        repeat.skipWeekdays && repeat.skipWeekdays.length > 0
          ? new Set(repeat.skipWeekdays)
          : null;
      if (!skipSet || skipSet.size === 0) {
        await Notifications.scheduleNotificationAsync({
          identifier: PREFIX + ev.id,
          content,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour,
            minute,
            ...androidExtra,
          },
        });
      } else {
        const fireDays = ([1, 2, 3, 4, 5, 6, 7] as const).filter((w) => !skipSet.has(w));
        for (const weekday of fireDays) {
          await Notifications.scheduleNotificationAsync({
            identifier: `${PREFIX}${ev.id}:w:${weekday}`,
            content,
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
              weekday,
              hour,
              minute,
              ...androidExtra,
            },
          });
        }
      }
      continue;
    }

    const days =
      repeat.weekdays.length > 0 ? repeat.weekdays : ([2, 3, 4, 5, 6] as const);
    for (const weekday of days) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${PREFIX}${ev.id}:w:${weekday}`,
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday,
          hour,
          minute,
          ...androidExtra,
        },
      });
    }
  }
}

export async function cancelJournalEventNotification(eventId: string): Promise<void> {
  await cancelAllSlotsForEvent(eventId);
}
