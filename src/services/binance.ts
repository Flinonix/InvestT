import type { Candle } from '../types';

const BASE = 'https://api.binance.com';

export async function fetchBinancePrice(symbol: string): Promise<{ price: number; source: string }> {
  const s = symbol.toUpperCase();
  const url = `${BASE}/api/v3/ticker/price?symbol=${encodeURIComponent(s)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Binance: ${res.status}`);
  const data = (await res.json()) as { symbol: string; price: string };
  const price = parseFloat(data.price);
  if (!Number.isFinite(price)) throw new Error('Binance: некорректная цена');
  return { price, source: 'Binance' };
}

/** Текущая цена и изменение за 24ч (как в терминале) — одним запросом. */
export async function fetchBinanceTicker24h(symbol: string): Promise<{
  price: number;
  changePct: number;
  source: string;
}> {
  const s = symbol.toUpperCase();
  const url = `${BASE}/api/v3/ticker/24hr?symbol=${encodeURIComponent(s)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Binance: ${res.status}`);
  const data = (await res.json()) as { lastPrice: string; priceChangePercent: string };
  const price = parseFloat(data.lastPrice);
  const changePct = parseFloat(data.priceChangePercent);
  if (!Number.isFinite(price)) throw new Error('Binance: некорректная цена');
  if (!Number.isFinite(changePct)) throw new Error('Binance: нет изменения');
  return { price, changePct, source: 'Binance' };
}

export async function fetchBinanceKlines(
  symbol: string,
  interval: '1s' | '1m' | '3m' | '5m' | '10m' | '15m' | '30m' | '1h' | '1d' = '1m',
  limit = 120
): Promise<Candle[]> {
  const s = symbol.toUpperCase();
  const url = `${BASE}/api/v3/klines?symbol=${encodeURIComponent(s)}&interval=${interval}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Binance klines: ${res.status}`);
  const rows = (await res.json()) as [
    number,
    string,
    string,
    string,
    string,
    string,
    number,
    string,
    number,
    string,
    string,
    string,
  ][];
  return rows.map((k) => {
    const vol = parseFloat(k[5] as string);
    const c: Candle = {
      time: k[0],
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4]),
    };
    if (Number.isFinite(vol) && vol >= 0) c.volume = vol;
    return c;
  });
}

export type BinanceOrderBookLevel = { price: number; qty: number };

export async function fetchBinanceOrderBook(
  symbol: string,
  limit: 5 | 10 | 20 | 50 | 100 | 500 | 1000 | 5000 = 20
): Promise<{ bids: BinanceOrderBookLevel[]; asks: BinanceOrderBookLevel[] }> {
  const s = symbol.toUpperCase();
  const url = `${BASE}/api/v3/depth?symbol=${encodeURIComponent(s)}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Binance depth: ${res.status}`);
  const j = (await res.json()) as { bids: [string, string][]; asks: [string, string][] };
  return {
    bids: j.bids.map(([p, q]) => ({ price: parseFloat(p), qty: parseFloat(q) })),
    asks: j.asks.map(([p, q]) => ({ price: parseFloat(p), qty: parseFloat(q) })),
  };
}
