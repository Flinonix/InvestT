import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Market } from '../types';

const STORAGE_KEY = '@invest_sim_quote_price_cache_v1';

/** Свежий кэш: не ходим в сеть (кроме forceRefresh). */
export const QUOTE_FRESH_MS = 45_000;
/** Устаревшие записи удаляем с диска. */
const MAX_ENTRY_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type CachedQuoteRow = {
  price: number;
  name: string;
  source: string;
  at: number;
  changePct?: number;
};

const mem = new Map<string, CachedQuoteRow>();
let diskMerged = false;
let loadPromise: Promise<void> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

export function quoteCacheKey(market: Market, symbol: string): string {
  return `${market}:${symbol.toUpperCase().trim()}`;
}

export function isQuoteFresh(row: CachedQuoteRow): boolean {
  return Date.now() - row.at < QUOTE_FRESH_MS;
}

async function loadDiskIntoMemory(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CachedQuoteRow>;
    if (!parsed || typeof parsed !== 'object') return;
    const now = Date.now();
    for (const [k, v] of Object.entries(parsed)) {
      if (
        v &&
        typeof v.price === 'number' &&
        typeof v.name === 'string' &&
        typeof v.source === 'string' &&
        typeof v.at === 'number' &&
        now - v.at < MAX_ENTRY_AGE_MS
      ) {
        mem.set(k, v);
      }
    }
  } catch {
    /* ignore */
  }
}

export async function ensureQuoteCacheHydrated(): Promise<void> {
  if (diskMerged) return;
  if (!loadPromise) {
    loadPromise = (async () => {
      await loadDiskIntoMemory();
      diskMerged = true;
    })();
  }
  await loadPromise;
}

function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const obj: Record<string, CachedQuoteRow> = {};
      for (const [k, v] of mem.entries()) {
        if (Date.now() - v.at < MAX_ENTRY_AGE_MS) obj[k] = v;
      }
      void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
    } catch {
      /* ignore */
    }
  }, 450);
}

export function setQuoteCacheRow(market: Market, symbol: string, row: CachedQuoteRow): void {
  const k = quoteCacheKey(market, symbol);
  mem.set(k, row);
  schedulePersist();
}

export function getQuoteCacheRow(market: Market, symbol: string): CachedQuoteRow | undefined {
  const k = quoteCacheKey(market, symbol);
  const row = mem.get(k);
  if (!row || Date.now() - row.at > MAX_ENTRY_AGE_MS) return undefined;
  return row;
}

export function clearQuoteCacheKey(market: Market, symbol: string): void {
  mem.delete(quoteCacheKey(market, symbol));
  schedulePersist();
}
