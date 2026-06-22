import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'journal_embed_gesture_hints_dismissed_v1';

export async function loadDismissedEmbedGestureHints(): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return new Set();
    const p = JSON.parse(raw) as unknown;
    if (!Array.isArray(p)) return new Set();
    return new Set(p.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

export async function dismissEmbedGestureHint(id: string): Promise<void> {
  const cur = await loadDismissedEmbedGestureHints();
  cur.add(id);
  await AsyncStorage.setItem(KEY, JSON.stringify([...cur]));
}
