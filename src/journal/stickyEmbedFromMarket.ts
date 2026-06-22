import type { Candle, Market } from '../types';
import { fetchBinanceKlines } from '../services/binance';
import { fetchInstrumentOrderBook } from '../services/instrumentOrderBook';
import { fetchGlobalCandles } from '../services/globalStocks';
import { fetchMoexCandles, moexBoardForAppMarket, MOEX_BOARD_TQBR } from '../services/moex';
import { chartEmbedPayload, chartSnapshotFromCandles, orderBookEmbedPayload } from './instrumentJournal';
import type { JournalInstrumentRef } from './journalTypes';
import type { StickyEmbedPayload } from './journalTypes';

function journalInstrumentRef(input: {
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
}): JournalInstrumentRef {
  return {
    market: input.market,
    symbol: input.symbol,
    displaySymbol: input.displaySymbol,
    name: input.name,
  };
}

export async function fetchCandlesForStickySnapshot(market: Market, symbol: string): Promise<Candle[]> {
  if (market === 'crypto') {
    return fetchBinanceKlines(symbol, '5m', 96);
  }
  if (market === 'moex' || market === 'bonds' || market === 'futures' || market === 'funds' || market === 'metals') {
    const board = moexBoardForAppMarket(market) ?? MOEX_BOARD_TQBR;
    return fetchMoexCandles(symbol, 5, 96, board);
  }
  return fetchGlobalCandles(symbol, 5);
}

export async function createStickyChartEmbedFromMarket(input: {
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
}): Promise<{ embed: StickyEmbedPayload; instrument: JournalInstrumentRef } | null> {
  const candles = await fetchCandlesForStickySnapshot(input.market, input.symbol);
  if (candles.length < 2) return null;
  const snap = chartSnapshotFromCandles(candles, 'candle', '5 мин');
  return {
    embed: chartEmbedPayload(snap),
    instrument: journalInstrumentRef(input),
  };
}

export async function createStickyOrderBookEmbedFromMarket(input: {
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
}): Promise<{ embed: StickyEmbedPayload; instrument: JournalInstrumentRef } | null> {
  const ob = await fetchInstrumentOrderBook(input.market, input.symbol, { depth: 20 });
  if (!ob || (ob.bids.length === 0 && ob.asks.length === 0)) return null;
  return {
    embed: orderBookEmbedPayload(ob),
    instrument: journalInstrumentRef(input),
  };
}
