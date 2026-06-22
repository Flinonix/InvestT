import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Market } from '../types';
import { holdingKey } from '../utils/portfolio';

const KEY = '@invest_sim_price_alerts_v1';

export type PriceAlertRule = {
  id: string;
  market: Market;
  symbol: string;
  displaySymbol: string;
  kind: 'gte' | 'lte';
  threshold: number;
  /** После срабатывания сбрасывается в false, пока не включат снова */
  armed: boolean;
};

type Persist = { rules: PriceAlertRule[] };

function parse(raw: string | null): PriceAlertRule[] {
  if (!raw) return [];
  try {
    const p = JSON.parse(raw) as Persist;
    return Array.isArray(p.rules) ? p.rules : [];
  } catch {
    return [];
  }
}

export async function loadPriceAlerts(): Promise<PriceAlertRule[]> {
  const raw = await AsyncStorage.getItem(KEY);
  return parse(raw);
}

export async function savePriceAlerts(rules: PriceAlertRule[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify({ rules } satisfies Persist));
}

export async function addPriceAlert(rule: Omit<PriceAlertRule, 'id' | 'armed'> & { id?: string }): Promise<void> {
  const prev = await loadPriceAlerts();
  const id = rule.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const next: PriceAlertRule[] = [
    ...prev,
    { ...rule, id, armed: true },
  ];
  await savePriceAlerts(next);
}

export async function removePriceAlert(id: string): Promise<void> {
  const prev = await loadPriceAlerts();
  await savePriceAlerts(prev.filter((r) => r.id !== id));
}

export async function setPriceAlertArmed(id: string, armed: boolean): Promise<void> {
  const prev = await loadPriceAlerts();
  await savePriceAlerts(prev.map((r) => (r.id === id ? { ...r, armed } : r)));
}

/**
 * Проверка правил после обновления lastPrices; возвращает сработавшие id.
 */
export async function evaluatePriceAlerts(
  lastPrices: Record<string, number>,
  onFire: (msg: string) => void
): Promise<void> {
  const rules = await loadPriceAlerts();
  if (rules.length === 0) return;
  let changed = false;
  const next = [...rules];
  for (let i = 0; i < next.length; i++) {
    const r = next[i];
    if (!r.armed) continue;
    const k = holdingKey(r.market, r.symbol);
    const price = lastPrices[k];
    if (price == null || !Number.isFinite(price)) continue;
    const hit =
      (r.kind === 'gte' && price >= r.threshold) || (r.kind === 'lte' && price <= r.threshold);
    if (hit) {
      next[i] = { ...r, armed: false };
      changed = true;
      const cmp = r.kind === 'gte' ? '≥' : '≤';
      onFire(`${r.displaySymbol}: цена ${price.toFixed(r.market === 'crypto' ? 4 : 2)} ${cmp} ${r.threshold}`);
    }
  }
  if (changed) await savePriceAlerts(next);
}
