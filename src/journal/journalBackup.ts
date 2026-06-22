import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import type { JournalPersistV2 } from './journalTypes';
import { parseJournalPersistJson } from './journalStorage';

export async function shareJournalJsonFile(data: JournalPersistV2): Promise<void> {
  const json = JSON.stringify(data);
  const base = FileSystem.documentDirectory;
  if (!base) {
    throw new Error('documentDirectory недоступен');
  }
  const uri = `${base}invest-journal-backup-${Date.now()}.json`;
  await FileSystem.writeAsStringAsync(uri, json, { encoding: FileSystem.EncodingType.UTF8 });
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) return;
  await Sharing.shareAsync(uri, {
    mimeType: 'application/json',
    dialogTitle: 'Резервная копия ежедневника',
  });
}

/** Читает выбранный .json; возвращает строку или null при отмене. */
export async function pickJournalBackupFile(): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: 'application/json',
    copyToCacheDirectory: true,
  });
  if (res.canceled || !res.assets?.[0]?.uri) return null;
  return FileSystem.readAsStringAsync(res.assets[0].uri);
}

export function parseJournalBackupString(raw: string): JournalPersistV2 | null {
  return parseJournalPersistJson(raw);
}
