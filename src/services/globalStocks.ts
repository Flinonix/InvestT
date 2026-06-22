import type { Candle, InstrumentChartRange } from '../types';

/**
 * Зарубежные акции: Yahoo Finance v8 chart (котировки и свечи).
 * Резерв: Stooq (только дневные данные), если Yahoo недоступен.
 */

function normalizeYahooSymbol(input: string): string {
  const s = input.trim();
  const lower = s.toLowerCase();
  if (lower.endsWith('.us')) return s.slice(0, -3).toUpperCase();
  return s.toUpperCase();
}

type YahooChartResult = {
  meta?: {
    regularMarketPrice?: number;
    previousClose?: number;
    longName?: string;
    shortName?: string;
    symbol?: string;
  };
  timestamp?: number[];
  indicators?: { quote?: Array<Record<string, (number | null)[] | undefined>> };
};

async function fetchYahooJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (compatible; InvestApp/1.0; +https://example.com)',
      Accept: 'application/json',
    },
  });
  if (!res.ok) throw new Error(`Yahoo: ${res.status}`);
  return res.json();
}

function parseYahooCandles(chart: { result?: YahooChartResult[] }): Candle[] {
  const r = chart.result?.[0];
  if (!r?.timestamp?.length || !r.indicators?.quote?.[0]) return [];
  const ts = r.timestamp;
  const q = r.indicators.quote[0];
  const open = q.open ?? [];
  const high = q.high ?? [];
  const low = q.low ?? [];
  const close = q.close ?? [];
  const out: Candle[] = [];
  for (let i = 0; i < ts.length; i++) {
    const o = open[i];
    const h = high[i];
    const l = low[i];
    const c = close[i];
    if (typeof o !== 'number' || typeof h !== 'number' || typeof l !== 'number' || typeof c !== 'number') continue;
    if (![o, h, l, c].every((x) => Number.isFinite(x))) continue;
    out.push({ time: ts[i] * 1000, open: o, high: h, low: l, close: c });
  }
  return out;
}

export type GlobalCandleInterval = 5 | 10 | 15 | 30 | 60 | 1440;

function yahooParams(intervalMinutes: GlobalCandleInterval): { interval: string; range: string } {
  switch (intervalMinutes) {
    case 1440:
      return { interval: '1d', range: '2y' };
    case 60:
      return { interval: '1h', range: '3mo' };
    case 30:
      return { interval: '30m', range: '1mo' };
    case 15:
    case 10:
      return { interval: '15m', range: '5d' };
    case 5:
    default:
      return { interval: '5m', range: '5d' };
  }
}

/** График зарубежной акции по пресету периода (Yahoo chart v8). */
export async function fetchGlobalChartByRange(
  symbol: string,
  range: InstrumentChartRange
): Promise<Candle[]> {
  const sym = normalizeYahooSymbol(symbol);
  const params = (() => {
    switch (range) {
      case 'day':
        return { interval: '5m', range: '1d' as const };
      case 'week':
        return { interval: '1h', range: '5d' as const };
      case 'month':
        return { interval: '1d', range: '3mo' as const };
      case 'sixMonths':
        return { interval: '1d', range: '6mo' as const };
      case 'year':
        return { interval: '1d', range: '1y' as const };
      case 'all':
        return { interval: '1d', range: 'max' as const };
    }
  })();
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${params.interval}&range=${params.range}`;
  try {
    const json = (await fetchYahooJson(url)) as { chart?: { result?: YahooChartResult[]; error?: unknown } };
    if (json.chart?.error) throw new Error('Yahoo: ошибка графика');
    const candles = parseYahooCandles(json.chart ?? {});
    if (candles.length > 0) return candles;
  } catch {
    /* fallback */
  }
  const daily = await fetchGlobalCandlesStooqDaily(symbol);
  if (daily.length === 0) return [];
  const now = Date.now();
  const day = 86400000;
  const sliceFrom = (ms: number) => daily.filter((c) => c.time >= now - ms);
  switch (range) {
    case 'day':
    case 'week':
      return sliceFrom(7 * day);
    case 'month':
      return sliceFrom(93 * day);
    case 'sixMonths':
      return sliceFrom(186 * day);
    case 'year':
      return sliceFrom(370 * day);
    case 'all':
    default:
      return daily;
  }
}

export async function fetchGlobalCandles(
  symbol: string,
  intervalMinutes: GlobalCandleInterval = 5
): Promise<Candle[]> {
  const sym = normalizeYahooSymbol(symbol);
  const { interval, range } = yahooParams(intervalMinutes);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${interval}&range=${range}`;
  try {
    const json = (await fetchYahooJson(url)) as { chart?: { result?: YahooChartResult[]; error?: unknown } };
    if (json.chart?.error) throw new Error('Yahoo: ошибка графика');
    const candles = parseYahooCandles(json.chart ?? {});
    if (candles.length > 0) return candles;
  } catch {
    /* fallback */
  }
  return fetchGlobalCandlesStooqDaily(symbol);
}

/** Stooq: только дневные свечи (резерв для графика). */
function normalizeStooqSymbol(input: string): string {
  const s = input.trim().toLowerCase();
  if (s.includes('.')) return s;
  if (/^[a-z]{1,5}$/i.test(s)) return `${s}.us`;
  return s;
}

async function fetchGlobalCandlesStooqDaily(symbol: string): Promise<Candle[]> {
  const stooq = normalizeStooqSymbol(symbol);
  const url = `https://stooq.com/q/d/l/?s=${encodeURIComponent(stooq)}&i=d`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const text = await res.text();
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const out: Candle[] = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(',');
    if (parts.length < 5) continue;
    const date = parts[0];
    const open = parseFloat(parts[1]);
    const high = parseFloat(parts[2]);
    const low = parseFloat(parts[3]);
    const close = parseFloat(parts[4]);
    if (![open, high, low, close].every((x) => Number.isFinite(x))) continue;
    const ts = new Date(`${date}T12:00:00`).getTime();
    if (!Number.isFinite(ts)) continue;
    out.push({ time: ts, open, high, low, close });
  }
  return out;
}

export async function fetchGlobalLastClose(symbol: string): Promise<{
  price: number;
  name: string;
  source: string;
  /** Дневное изменение к previousClose (Yahoo meta), %. */
  changePct?: number;
}> {
  const sym = normalizeYahooSymbol(symbol);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=5d`;
  try {
    const json = (await fetchYahooJson(url)) as {
      chart?: { result?: YahooChartResult[]; error?: { description?: string } };
    };
    if (json.chart?.error) throw new Error(json.chart.error.description ?? 'Yahoo error');
    const meta = json.chart?.result?.[0]?.meta;
    if (!meta) throw new Error('Нет данных');
    const price = meta.regularMarketPrice ?? meta.previousClose;
    if (typeof price !== 'number' || !Number.isFinite(price)) throw new Error('Нет цены');
    const name = (meta.longName || meta.shortName || sym).trim();
    let changePct: number | undefined;
    const prev = meta.previousClose;
    const cur = meta.regularMarketPrice;
    if (typeof cur === 'number' && typeof prev === 'number' && prev > 0 && Number.isFinite(cur)) {
      changePct = ((cur - prev) / prev) * 100;
    }
    return { price, name, source: 'Yahoo Finance', changePct };
  } catch {
    /* Stooq daily last row */
  }
  const daily = await fetchGlobalCandlesStooqDaily(symbol);
  if (daily.length === 0) throw new Error('Нет данных по инструменту');
  const last = daily[daily.length - 1];
  let changePct: number | undefined;
  if (daily.length >= 2) {
    const prev = daily[daily.length - 2]!.close;
    if (prev > 0) changePct = ((last.close - prev) / prev) * 100;
  }
  return { price: last.close, name: sym, source: 'Stooq (отлож.)', changePct };
}
