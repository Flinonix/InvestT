import type { Candle, CandleStep, CandleTimeframe, InstrumentChartRange, Market } from '../types';
import { fetchBinanceKlines, fetchBinanceTicker24h } from './binance';
import { fetchGlobalCandles, fetchGlobalLastClose } from './globalStocks';
import {
  fetchMoexBoardPrice,
  fetchMoexCandles,
  moexBoardForAppMarket,
  MOEX_BOARD_RFUD,
  MOEX_BOARD_TQBR,
  MOEX_BOARD_TQOB,
  MOEX_BOARD_TQTF,
} from './moex';
import { fetchGlobalChartByRange } from './globalStocks';
import {
  ensureQuoteCacheHydrated,
  getQuoteCacheRow,
  isQuoteFresh,
  setQuoteCacheRow,
} from './quoteCache';

export type QuoteResult = {
  price: number;
  name: string;
  source: string;
  /** Изменение к базе (биржа/Yahoo), % — для тепловой карты и тренда. */
  changePct?: number;
  /** Курс из кэша (сеть недоступна или ошибка). */
  isStale?: boolean;
  /** Время записи кэша (ms). */
  cachedAt?: number;
};

async function fetchQuoteLive(
  market: Market,
  symbol: string
): Promise<{ price: number; name: string; source: string; changePct?: number }> {
  if (market === 'moex') {
    const q = await fetchMoexBoardPrice(symbol, MOEX_BOARD_TQBR);
    return { price: q.price, name: q.name, source: q.source, changePct: q.changePct };
  }
  if (market === 'bonds') {
    const q = await fetchMoexBoardPrice(symbol, MOEX_BOARD_TQOB);
    return { price: q.price, name: q.name, source: q.source, changePct: q.changePct };
  }
  if (market === 'futures') {
    const q = await fetchMoexBoardPrice(symbol, MOEX_BOARD_RFUD);
    return { price: q.price, name: q.name, source: q.source, changePct: q.changePct };
  }
  if (market === 'funds') {
    const q = await fetchMoexBoardPrice(symbol, MOEX_BOARD_TQTF);
    return { price: q.price, name: q.name, source: q.source, changePct: q.changePct };
  }
  if (market === 'crypto') {
    const q = await fetchBinanceTicker24h(symbol);
    return { price: q.price, name: symbol.toUpperCase(), source: q.source, changePct: q.changePct };
  }
  if (market === 'metals') {
    const q = await fetchMoexBoardPrice(symbol, MOEX_BOARD_RFUD);
    return { price: q.price, name: q.name, source: q.source, changePct: q.changePct };
  }
  const q = await fetchGlobalLastClose(symbol);
  return { price: q.price, name: q.name, source: q.source, changePct: q.changePct };
}

/**
 * Котировка с кэшем (память + AsyncStorage): при ошибке сети возвращает последний успешный курс с `isStale`.
 * `forceRefresh` — всегда запросить сеть, если не удалось — устаревший кэш.
 */
export async function fetchQuote(
  market: Market,
  symbol: string,
  opts?: { forceRefresh?: boolean }
): Promise<QuoteResult> {
  await ensureQuoteCacheHydrated();
  const cached = getQuoteCacheRow(market, symbol);

  if (!opts?.forceRefresh && cached && isQuoteFresh(cached)) {
    return {
      price: cached.price,
      name: cached.name,
      source: cached.source,
      changePct: cached.changePct,
      isStale: false,
      cachedAt: cached.at,
    };
  }

  try {
    const live = await fetchQuoteLive(market, symbol);
    const at = Date.now();
    setQuoteCacheRow(market, symbol, {
      price: live.price,
      name: live.name,
      source: live.source,
      at,
      changePct: live.changePct,
    });
    return { ...live, isStale: false, cachedAt: at };
  } catch {
    if (cached) {
      return {
        price: cached.price,
        name: cached.name,
        source: cached.source,
        changePct: cached.changePct,
        isStale: true,
        cachedAt: cached.at,
      };
    }
    throw new Error('Нет котировки и нет сохранённого курса');
  }
}

function moexMinutesFromStep(step: CandleStep): number {
  switch (step) {
    case '30s':
    case '1m':
      return 1;
    case '5m':
      return 5;
    case '15m':
      return 15;
    case '30m':
      return 30;
    case '1h':
      return 60;
    case '1d':
      return 24;
  }
}

/** Подбираем шаг MOEX под горизонт (слишком мелкий шаг обрезаем). */
function effectiveMoexInterval(range: InstrumentChartRange, step: CandleStep): number {
  let m = moexMinutesFromStep(step);
  if (range === 'week' && m < 5) m = 5;
  if (range === 'month' && m < 15) m = 15;
  if (range === 'sixMonths' && m < 60) m = 60;
  if ((range === 'year' || range === 'all') && m < 24) m = 24;
  return m;
}

function moexLimitForRangeInterval(range: InstrumentChartRange, intervalMin: number): number {
  const cap = 500;
  const spanMin = (() => {
    switch (range) {
      case 'day':
        return 24 * 60;
      case 'week':
        return 7 * 24 * 60;
      case 'month':
        return 31 * 24 * 60;
      case 'sixMonths':
        return 186 * 24 * 60;
      case 'year':
        return 370 * 24 * 60;
      case 'all':
        return 800 * 24 * 60;
      default:
        return 24 * 60;
    }
  })();
  return Math.min(cap, Math.max(30, Math.ceil(spanMin / intervalMin)));
}

function binanceIntervalFromStep(step: CandleStep): '1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '1d' {
  switch (step) {
    case '30s':
    case '1m':
      return '1m';
    case '5m':
      return '5m';
    case '15m':
      return '15m';
    case '30m':
      return '30m';
    case '1h':
      return '1h';
    case '1d':
      return '1d';
  }
}

function binanceLimitForRangeInterval(range: InstrumentChartRange, iv: string): number {
  const spanBars = (() => {
    switch (range) {
      case 'day':
        return iv === '1m' ? 1440 : iv === '5m' ? 288 : 96;
      case 'week':
        return 200;
      case 'month':
        return 120;
      case 'sixMonths':
        return 200;
      case 'year':
        return 400;
      case 'all':
        return 1000;
      default:
        return 200;
    }
  })();
  return Math.min(1000, Math.max(50, spanBars));
}

/** Линия: минимум 1 ч; 24 = дневные свечи MOEX (сутки). */
function normalizeLineIntervalMoex(min: number | undefined): number {
  const m = min ?? 60;
  if (m === 24) return 24;
  return Math.max(60, m);
}

/**
 * Свечи для графика на экране инструмента.
 * Свечи: `candleStep` от 1 мин. Линия: `lineIntervalMin` от 60 мин (или 24 = 1 д).
 */
export async function fetchInstrumentChartCandles(
  market: Market,
  symbol: string,
  range: InstrumentChartRange,
  opts?: { candleMode?: boolean; candleStep?: CandleStep; lineIntervalMin?: number }
): Promise<Candle[]> {
  const useCandleResolution = !!opts?.candleMode;
  const step = opts?.candleStep ?? '1m';

  if (market === 'moex' || market === 'bonds' || market === 'futures' || market === 'funds' || market === 'metals') {
    const board = moexBoardForAppMarket(market) ?? MOEX_BOARD_TQBR;
    if (useCandleResolution) {
      const intervalMin = effectiveMoexInterval(range, step);
      const limit = moexLimitForRangeInterval(range, intervalMin);
      return fetchMoexCandles(symbol, intervalMin, limit, board);
    }
    const lineMin = normalizeLineIntervalMoex(opts?.lineIntervalMin);
    const limit = moexLimitForRangeInterval(range, lineMin);
    return fetchMoexCandles(symbol, lineMin, limit, board);
  }
  if (market === 'crypto') {
    if (useCandleResolution) {
      const iv = binanceIntervalFromStep(step);
      const limit = binanceLimitForRangeInterval(range, iv);
      return fetchBinanceKlines(symbol, iv, limit);
    }
    const lineMin = normalizeLineIntervalMoex(opts?.lineIntervalMin);
    const iv: '1h' | '1d' = lineMin === 24 ? '1d' : '1h';
    const limit = binanceLimitForRangeInterval(range, iv);
    return fetchBinanceKlines(symbol, iv, limit);
  }
  if (useCandleResolution) {
    return fetchGlobalChartByRange(symbol, range);
  }
  const lineMin = normalizeLineIntervalMoex(opts?.lineIntervalMin);
  if (lineMin === 24) {
    return fetchGlobalChartByRange(symbol, range);
  }
  return fetchGlobalCandles(symbol, 60);
}

export async function fetchCandles(
  market: Market,
  symbol: string,
  timeframe: CandleTimeframe = '1m'
): Promise<Candle[]> {
  if (market === 'moex' || market === 'bonds' || market === 'futures' || market === 'funds' || market === 'metals') {
    const board = moexBoardForAppMarket(market) ?? MOEX_BOARD_TQBR;
    const intervalMinutes =
      timeframe === '1m'
        ? 1
        : timeframe === '5m'
          ? 5
          : timeframe === '10m'
            ? 10
            : timeframe === '15m'
              ? 15
              : timeframe === '30m'
                ? 30
                : timeframe === '1h'
                  ? 60
                  : 1440;
    const limit = timeframe === '1d' ? 120 : 120;
    return fetchMoexCandles(symbol, intervalMinutes, limit, board);
  }

  if (market === 'crypto') {
    const interval =
      timeframe === '1s'
        ? '1s'
        : timeframe === '1m'
          ? '1m'
          : timeframe === '5m'
            ? '5m'
            : timeframe === '10m'
              ? '10m'
              : timeframe === '15m'
                ? '15m'
                : timeframe === '30m'
                  ? '30m'
                  : timeframe === '1h'
                    ? '1h'
                    : '1d';
    const limit =
      timeframe === '1d' ? 90 : timeframe === '1s' ? 400 : 120;
    return fetchBinanceKlines(symbol, interval, limit);
  }
  if (timeframe === '1d') return fetchGlobalCandles(symbol, 1440);
  if (timeframe === '1h') return fetchGlobalCandles(symbol, 60);
  if (timeframe === '30m') return fetchGlobalCandles(symbol, 30);
  if (timeframe === '15m') return fetchGlobalCandles(symbol, 15);
  if (timeframe === '10m') return fetchGlobalCandles(symbol, 10);
  return fetchGlobalCandles(symbol, 5);
}
