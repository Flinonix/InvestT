export type QuoteChangeIntervalMinutes = 1 | 5 | 15 | 60 | 1440;

export const QUOTE_CHANGE_INTERVAL_OPTIONS: { value: QuoteChangeIntervalMinutes; label: string }[] = [
  { value: 1, label: '1 мин' },
  { value: 5, label: '5 мин' },
  { value: 15, label: '15 мин' },
  { value: 60, label: '1 ч' },
  { value: 1440, label: '1 день' },
];

export type QuoteHistoryPoint = { t: number; price: number };

/**
 * Единый порог «плоской» динамики: не мигать ▲▼ из‑за округления котировок.
 * Совпадает по смыслу с сетевым сравнением свечей (см. quoteTrendApi).
 */
export function priceDiffTrend(current: number, baseline: number): 'up' | 'down' | 'flat' {
  const d = current - baseline;
  const eps = Math.max(1e-9 * Math.abs(baseline), 0.005);
  if (Math.abs(d) < eps) return 'flat';
  return d > 0 ? 'up' : 'down';
}

/** Храним ~36 ч минутных отметок (опрос раз в минуту). */
const HISTORY_MAX_AGE_MS = 36 * 60 * 60 * 1000;

export function pushQuoteHistory(
  store: Record<string, QuoteHistoryPoint[]>,
  key: string,
  price: number,
  now: number
): void {
  const arr = store[key] ?? [];
  arr.push({ t: now, price });
  const cutoff = now - HISTORY_MAX_AGE_MS;
  while (arr.length > 0 && arr[0].t < cutoff) {
    arr.shift();
  }
  store[key] = arr;
}

export function removeQuoteHistoryKeys(store: Record<string, QuoteHistoryPoint[]>, keepKeys: Set<string>): void {
  for (const k of Object.keys(store)) {
    if (!keepKeys.has(k)) delete store[k];
  }
}

/**
 * Сравнивает текущую цену с ценой на момент не раньше (now - interval).
 * История по времени по возрастанию.
 */
export function trendFromInterval(
  history: QuoteHistoryPoint[] | undefined,
  currentPrice: number,
  intervalMinutes: QuoteChangeIntervalMinutes
): 'up' | 'down' | 'flat' | undefined {
  if (!history?.length || !Number.isFinite(currentPrice)) return undefined;
  const targetTs = Date.now() - intervalMinutes * 60 * 1000;
  let oldPrice: number | null = null;
  for (const p of history) {
    if (p.t <= targetTs) {
      oldPrice = p.price;
    } else {
      break;
    }
  }
  if (oldPrice === null || !Number.isFinite(oldPrice)) return undefined;
  return priceDiffTrend(currentPrice, oldPrice);
}

export function computeQuoteTrends(
  priceMap: Record<string, number>,
  historyStore: Record<string, QuoteHistoryPoint[]>,
  intervalMinutes: QuoteChangeIntervalMinutes
): Record<string, 'up' | 'down' | 'flat'> {
  const out: Record<string, 'up' | 'down' | 'flat'> = {};
  for (const key of Object.keys(priceMap)) {
    const c = priceMap[key];
    const t = trendFromInterval(historyStore[key], c, intervalMinutes);
    if (t !== undefined) out[key] = t;
  }
  return out;
}
