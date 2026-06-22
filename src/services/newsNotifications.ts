import * as Notifications from 'expo-notifications';

const DIGEST_ID = 'invest-news-daily-digest';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function ensureNotificationPermission(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

/** Ежедневно в 9:00 (локальное время) — текст-напоминание открыть раздел. */
export async function scheduleNewsDigestReminder(enabled: boolean): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(DIGEST_ID).catch(() => undefined);
  if (!enabled) return;
  const ok = await ensureNotificationPermission();
  if (!ok) return;
  await Notifications.scheduleNotificationAsync({
    identifier: DIGEST_ID,
    content: {
      title: 'Новости',
      body: 'Сводка рынка и лента — откройте раздел в приложении.',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: 9,
      minute: 0,
    } as Notifications.DailyTriggerInput,
  });
}
