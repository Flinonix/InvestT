import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Market } from '../types';

const STORAGE_KEY = '@invest_app_active_strategies_v1';

export type ActiveStrategyLeg = {
  symbol: string;
  market: Market;
  quantity: number;
  price: number;
  /** Сумма в валюте расчёта инструмента (как в сделке). */
  grossRub: number;
};

export type ActiveStrategyInstance = {
  id: string;
  /** user strategy id или id шаблона с префиксом t_ */
  sourceId: string;
  sourceKind: 'user' | 'template';
  title: string;
  activatedAt: string;
  /** Фактически списано с брокерского счёта (грязь + комиссии по ногам) */
  totalSpentRub: number;
  legs: ActiveStrategyLeg[];
};

const KNOWN_MARKETS: Market[] = ['moex', 'crypto', 'global', 'bonds', 'futures', 'funds', 'metals'];

function parseLeg(x: unknown): ActiveStrategyLeg | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.symbol !== 'string') return null;
  if (typeof o.quantity !== 'number' || typeof o.price !== 'number' || typeof o.grossRub !== 'number') return null;
  const market =
    typeof o.market === 'string' && KNOWN_MARKETS.includes(o.market as Market) ? (o.market as Market) : 'moex';
  return { symbol: o.symbol, market, quantity: o.quantity, price: o.price, grossRub: o.grossRub };
}

function parseOne(raw: unknown): ActiveStrategyInstance | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || typeof o.sourceId !== 'string' || typeof o.title !== 'string') return null;
  if (o.sourceKind !== 'user' && o.sourceKind !== 'template') return null;
  if (typeof o.activatedAt !== 'string' || typeof o.totalSpentRub !== 'number') return null;
  const legs = Array.isArray(o.legs) ? o.legs.map(parseLeg).filter((x): x is ActiveStrategyLeg => x != null) : [];
  return { id: o.id, sourceId: o.sourceId, sourceKind: o.sourceKind, title: o.title, activatedAt: o.activatedAt, totalSpentRub: o.totalSpentRub, legs };
}

export async function loadActiveStrategies(): Promise<ActiveStrategyInstance[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(parseOne).filter((x): x is ActiveStrategyInstance => x != null && x.title.length > 0);
  } catch {
    return [];
  }
}

export async function saveActiveStrategies(list: ActiveStrategyInstance[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

export function newActiveStrategyId(): string {
  return `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}
