import * as FileSystem from 'expo-file-system/legacy';

const JOURNAL_IMG_DIR = 'journal-images';

function journalImagesDir(): string | null {
  const base = FileSystem.documentDirectory;
  if (!base) return null;
  return `${base}${JOURNAL_IMG_DIR}/`;
}

/** Копирует выбранное в галерее фото в постоянный каталог приложения. */
export async function copyPickedImageToJournalPersistent(sourceUri: string): Promise<string | null> {
  const dir = journalImagesDir();
  if (!dir) return null;
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  } catch {
    // ignore
  }
  const rawExt = sourceUri.split('.').pop()?.split('?')[0]?.toLowerCase() || 'jpg';
  const ext = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(rawExt) ? rawExt : 'jpg';
  const dest = `${dir}img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  try {
    await FileSystem.copyAsync({ from: sourceUri, to: dest });
    return dest;
  } catch {
    return null;
  }
}

export async function deleteJournalImageFile(uri: string): Promise<void> {
  if (!uri.startsWith('file')) return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // ignore
  }
}
