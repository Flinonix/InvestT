import type { Market } from '../types';

const KNOWN_MARKETS: Market[] = ['moex', 'crypto', 'global', 'bonds', 'futures', 'funds', 'metals'];

export function holdingKey(market: Market, symbol: string): string {
  return `${market}:${symbol.toUpperCase()}`;
}

export function parseHoldingKey(k: string): { market: Market; symbol: string } | null {
  const i = k.indexOf(':');
  if (i <= 0) return null;
  const m = k.slice(0, i) as Market;
  if (!KNOWN_MARKETS.includes(m)) return null;
  return { market: m, symbol: k.slice(i + 1) };
}
