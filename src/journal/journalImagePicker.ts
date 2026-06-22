import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';
import { copyPickedImageToJournalPersistent } from './journalImageStorage';
import type { StickyEmbedPayload } from './journalTypes';

/** Выбор изображения из галереи и сохранение копии для журнала. */
export async function pickStickyImageEmbed(): Promise<StickyEmbedPayload | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Нужен доступ', 'Разрешите доступ к галерее в настройках.');
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    allowsEditing: false,
    quality: 0.88,
  });
  if (result.canceled) return null;
  const uri = result.assets?.[0]?.uri;
  if (!uri) return null;
  const persistent = await copyPickedImageToJournalPersistent(uri);
  if (!persistent) {
    Alert.alert('Не удалось сохранить', 'Попробуйте другое изображение.');
    return null;
  }
  const addedAt = new Date().toISOString();
  return { kind: 'image', image: { uri: persistent, addedAt } };
}
