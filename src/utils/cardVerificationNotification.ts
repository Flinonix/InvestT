import { Alert, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

const ANDROID_CHANNEL_ID = 'card-verify';

let channelReady = false;

async function ensureAndroidChannel() {
  if (Platform.OS !== 'android' || channelReady) return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: 'Подтверждение карты',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#FF231F7C',
  });
  channelReady = true;
}

/**
 * Показывает локальное уведомление с 4-значным кодом (как «СМС» на устройство).
 * Если разрешения нет — показывает Alert с кодом.
 */
export async function sendCardVerificationCode(code: string): Promise<void> {
  await ensureAndroidChannel();

  let status = (await Notifications.getPermissionsAsync()).status;
  if (status !== 'granted') {
    const req = await Notifications.requestPermissionsAsync();
    status = req.status;
  }

  const title = 'Код подтверждения карты';
  const body = `Введите код в приложении: ${code}`;

  if (status !== 'granted') {
    Alert.alert(title, body);
    return;
  }

  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      data: { type: 'card_verify', code },
      sound: true,
      ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 1, repeats: false },
  });
}
