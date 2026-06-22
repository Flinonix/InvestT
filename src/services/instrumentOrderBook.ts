import type { Market } from '../types';
import { fetchBinanceOrderBook } from './binance';
import { fetchMoexSyntheticOrderBook, moexBoardForAppMarket } from './moex';

export type OrderBookDepth = 5 | 10 | 20 | 50 | 100;

export type OrderBookSnapshot = {
  bids: { price: number; qty: number }[];
  asks: { price: number; qty: number }[];
  source: 'moex' | 'binance';
  isSynthetic: boolean;
  note?: string;
};

const BINANCE_DEPTHS: OrderBookDepth[] = [5, 10, 20, 50, 100];

function normalizeDepth(d: number): OrderBookDepth {
  if (BINANCE_DEPTHS.includes(d as OrderBookDepth)) return d as OrderBookDepth;
  return 20;
}

export async function fetchInstrumentOrderBook(
  market: Market,
  symbol: string,
  options?: { depth?: number }
): Promise<OrderBookSnapshot | null> {
  const depth = normalizeDepth(options?.depth ?? 20);
  try {
    if (market === 'crypto') {
      const d = await fetchBinanceOrderBook(symbol, depth);
      return { bids: d.bids, asks: d.asks, source: 'binance', isSynthetic: false };
    }
    const board = moexBoardForAppMarket(market);
    if (!board) return null;
    const d = await fetchMoexSyntheticOrderBook(symbol, board);
    if (!d) return null;
    return {
      bids: d.bids.slice(0, depth),
      asks: d.asks.slice(0, depth),
      source: 'moex',
      isSynthetic: true,
      note:
        'По агрегированным данным MOEX (лучшие цены и глубины). Полный поток заявок в ISS — у подписчиков биржи.',
    };
  } catch {
    return null;
  }
}
