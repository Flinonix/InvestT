import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';

const STORAGE_KEY = '@photo_works_index_v1';

export type PhotoWorkItem = {
  id: string;
  uri: string;
  createdAt: number;
  /** Необязательная подпись */
  title?: string;
};

export async function ensurePhotoWorksDir(): Promise<string> {
  const fsAny = FileSystem as unknown as { documentDirectory?: string; cacheDirectory?: string };
  const base = fsAny.documentDirectory ?? fsAny.cacheDirectory;
  if (!base) throw new Error('Нет каталога для файлов');
  const dir = `${base}photo-works/`;
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

function newId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function loadPhotoWorks(): Promise<PhotoWorkItem[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PhotoWorkItem[];
    if (!Array.isArray(parsed)) return [];
    const kept: PhotoWorkItem[] = [];
    for (const it of parsed) {
      if (!it?.id || !it?.uri || typeof it.createdAt !== 'number') continue;
      try {
        const inf = await FileSystem.getInfoAsync(it.uri);
        if (inf.exists) kept.push(it);
      } catch {
        /* skip */
      }
    }
    if (kept.length !== parsed.length) {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
    }
    return [...kept].sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

async function persistList(items: PhotoWorkItem[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

/**
 * Копирует файл в каталог «мои работы» и добавляет запись в индекс.
 */
export async function copyUriIntoPhotoWorks(sourceUri: string): Promise<PhotoWorkItem> {
  const dir = await ensurePhotoWorksDir();
  const id = newId();
  const dest = `${dir}${id}.jpg`;
  await FileSystem.copyAsync({ from: sourceUri, to: dest });
  const item: PhotoWorkItem = { id, uri: dest, createdAt: Date.now() };
  const list = await loadPhotoWorks();
  await persistList([item, ...list.filter((x) => x.id !== id)]);
  return item;
}

export async function removePhotoWork(id: string): Promise<void> {
  const list = await loadPhotoWorks();
  const item = list.find((x) => x.id === id);
  const next = list.filter((x) => x.id !== id);
  await persistList(next);
  if (item?.uri) {
    try {
      await FileSystem.deleteAsync(item.uri, { idempotent: true });
    } catch {
      /* ignore */
    }
  }
}
