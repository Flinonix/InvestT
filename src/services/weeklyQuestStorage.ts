import AsyncStorage from '@react-native-async-storage/async-storage';
import { getWeekKey } from '../utils/weekKey';
import { holdingKey } from '../utils/portfolio';
import type { Market } from '../types';

const KEY = '@invest_app_weekly_quests_v2';

export type WeeklyQuestSnapshot = {
  weekKey: string;
  /** Уникальные инструменты (открыли карточку). */
  instrumentKeys: string[];
  /** Хотя бы раз за неделю открыли вкладку «Рынок». */
  marketTabVisited: boolean;
};

async function loadRaw(): Promise<WeeklyQuestSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as WeeklyQuestSnapshot;
    if (!p || typeof p.weekKey !== 'string' || !Array.isArray(p.instrumentKeys)) return null;
    return {
      weekKey: p.weekKey,
      instrumentKeys: p.instrumentKeys.filter((x) => typeof x === 'string'),
      marketTabVisited: !!p.marketTabVisited,
    };
  } catch {
    return null;
  }
}

async function save(s: WeeklyQuestSnapshot): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(s));
}

async function ensureWeek(): Promise<WeeklyQuestSnapshot> {
  const wk = getWeekKey();
  const prev = await loadRaw();
  if (!prev || prev.weekKey !== wk) {
    const next: WeeklyQuestSnapshot = {
      weekKey: wk,
      instrumentKeys: [],
      marketTabVisited: false,
    };
    await save(next);
    return next;
  }
  return prev;
}

export async function recordInstrumentVisit(market: Market, symbol: string): Promise<void> {
  const k = holdingKey(market, symbol);
  const s = await ensureWeek();
  if (s.instrumentKeys.includes(k)) return;
  s.instrumentKeys.push(k);
  await save(s);
}

export async function recordMarketTabVisit(): Promise<void> {
  const s = await ensureWeek();
  if (s.marketTabVisited) return;
  s.marketTabVisited = true;
  await save(s);
}

export async function getWeeklyQuestSnapshot(): Promise<WeeklyQuestSnapshot> {
  return ensureWeek();
}
