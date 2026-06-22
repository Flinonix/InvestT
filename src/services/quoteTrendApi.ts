import type { Market } from '../types';
import {
  computeQuoteTrends,
  priceDiffTrend,
  type QuoteChangeIntervalMinutes,
  type QuoteHistoryPoint,
} from '../utils/quoteTrend';
import { fetchBinanceKlines } from './binance';
import { fetchGlobalCandles, type GlobalCandleInterval } from './globalStocks';
import { fetchMoexCandles, moexBoardForAppMarket, MOEX_BOARD_TQBR } from './moex';

/**
 * Тренд по данным с биржи: текущая цена vs закрытие предыдущей завершённой свечи
 * выбранного интервала (когда локальной истории опросов ещё недостаточно).
 */
export async function fetchTrendFromNetwork(
  market: Market,
  symbol: string,
  currentPrice: number,
  intervalMinutes: QuoteChangeIntervalMinutes
): Promise<'up' | 'down' | 'flat' | undefined> {
  if (!Number.isFinite(currentPrice)) return undefined;
  try {
    if (market === 'crypto') {
      const interval = intervalToBinance(intervalMinutes);
      const candles = await fetchBinanceKlines(symbol, interval, 4);
      if (candles.length < 2) return undefined;
      const baseline = candles[candles.length - 2]!.close;
      return priceDiffTrend(currentPrice, baseline);
    }
    if (market === 'moex' || market === 'bonds' || market === 'futures' || market === 'funds' || market === 'metals') {
      const mins = intervalToMoexMinutes(intervalMinutes);
      const board = moexBoardForAppMarket(market) ?? MOEX_BOARD_TQBR;
      const candles = await fetchMoexCandles(symbol, mins, 4, board);
      if (candles.length < 2) return undefined;
      const baseline = candles[candles.length - 2]!.close;
      return priceDiffTrend(currentPrice, baseline);
    }
    const gMin = intervalToGlobalMinutes(intervalMinutes);
    const candles = await fetchGlobalCandles(symbol, gMin);
    if (candles.length < 2) return undefined;
    const baseline = candles[candles.length - 2]!.close;
    return priceDiffTrend(currentPrice, baseline);
  } catch {
    return undefined;
  }
}

function intervalToBinance(
  intervalMinutes: QuoteChangeIntervalMinutes
): '1m' | '5m' | '15m' | '1h' | '1d' {
  switch (intervalMinutes) {
    case 1:
      return '1m';
    case 5:
      return '5m';
    case 15:
      return '15m';
    case 60:
      return '1h';
    case 1440:
      return '1d';
    default:
      return '5m';
  }
}

function intervalToMoexMinutes(intervalMinutes: QuoteChangeIntervalMinutes): number {
  switch (intervalMinutes) {
    case 1:
      return 1;
    case 5:
      return 5;
    case 15:
      return 15;
    case 60:
      return 60;
    case 1440:
      return 1440;
    default:
      return 5;
  }
}

/** Глобальные акции (Yahoo): для 1 мин используем 5-минутки как ближайший внутридневной шаг */
function intervalToGlobalMinutes(intervalMinutes: QuoteChangeIntervalMinutes): GlobalCandleInterval {
  switch (intervalMinutes) {
    case 1:
      return 5;
    case 5:
      return 5;
    case 15:
      return 15;
    case 60:
      return 60;
    case 1440:
      return 1440;
    default:
      return 5;
  }
}

const TREND_NETWORK_CHUNK = 3;

/**
 * Локальные ▲▼ по истории опросов в приложении; для «дыр» — свечи с биржи, по chunk запросов (стабильнее UI).
 */
export async function buildQuoteTrendMap(
  priceMap: Record<string, number>,
  historyStore: Record<string, QuoteHistoryPoint[]>,
  intervalMinutes: QuoteChangeIntervalMinutes,
  getMeta: (key: string) => { market: Market; symbol: string } | undefined
): Promise<Record<string, 'up' | 'down' | 'flat'>> {
  const local = computeQuoteTrends(priceMap, historyStore, intervalMinutes);
  const missing = Object.keys(priceMap).filter((k) => local[k] === undefined);
  const merged: Record<string, 'up' | 'down' | 'flat'> = { ...local };
  for (let i = 0; i < missing.length; i += TREND_NETWORK_CHUNK) {
    const chunk = missing.slice(i, i + TREND_NETWORK_CHUNK);
    await Promise.all(
      chunk.map(async (k) => {
        const meta = getMeta(k);
        if (!meta) return;
        const p = priceMap[k];
        if (p === undefined) return;
        const t = await fetchTrendFromNetwork(meta.market, meta.symbol, p, intervalMinutes);
        if (t !== undefined) merged[k] = t;
      })
    );
  }
  return merged;
}
