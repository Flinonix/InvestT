import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@profile_cosmetic_unlocked_at_v1';

export type CosmeticUnlockMap = Record<string, string>;

export async function loadCosmeticUnlockMap(): Promise<CosmeticUnlockMap> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return {};
    const p = JSON.parse(raw) as unknown;
    if (typeof p !== 'object' || p === null) return {};
    return p as CosmeticUnlockMap;
  } catch {
    return {};
  }
}

export async function saveCosmeticUnlockMap(map: CosmeticUnlockMap): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(map));
}

/** Ключи: `a:${avatarFrameId}`, `c:${cardFrameId}` */
export function mergeNewUnlockDates(
  prev: CosmeticUnlockMap,
  unlockedKeys: string[]
): { next: CosmeticUnlockMap; changed: boolean } {
  const now = new Date().toISOString();
  let changed = false;
  const next = { ...prev };
  for (const k of unlockedKeys) {
    if (!next[k]) {
      next[k] = now;
      changed = true;
    }
  }
  return { next, changed };
}
