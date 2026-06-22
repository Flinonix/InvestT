import { describe, expect, it } from 'vitest';
import type { StockTransaction } from '../types';
import { summarizeFifoAndDividends } from './fifoRealizedPnl';

function st(partial: Omit<StockTransaction, 'id' | 'at'> & { id?: string; at?: string }): StockTransaction {
  return {
    id: partial.id ?? 'x',
    at: partial.at ?? '2024-01-01T10:00:00.000Z',
    side: partial.side,
    symbol: partial.symbol,
    displaySymbol: partial.displaySymbol,
    market: partial.market,
    quantity: partial.quantity,
    executedPrice: partial.executedPrice,
    grossSettlement: partial.grossSettlement,
    commission: partial.commission,
    settlement: partial.settlement,
  };
}

describe('summarizeFifoAndDividends', () => {
  it('buy then full sell: realized = proceeds - cost', () => {
    const tx: StockTransaction[] = [
      st({
        id: '1',
        at: '2024-01-01T10:00:00.000Z',
        side: 'buy',
        market: 'moex',
        symbol: 'SBER',
        displaySymbol: 'SBER',
        quantity: 10,
        executedPrice: 100,
        grossSettlement: 1000,
        commission: 1,
        settlement: 'RUB',
      }),
      st({
        id: '2',
        at: '2024-01-02T10:00:00.000Z',
        side: 'sell',
        market: 'moex',
        symbol: 'SBER',
        displaySymbol: 'SBER',
        quantity: 10,
        executedPrice: 110,
        grossSettlement: 1100,
        commission: 1,
        settlement: 'RUB',
      }),
    ];
    const s = summarizeFifoAndDividends(tx);
    expect(s.realizedPnl.RUB).toBeCloseTo(1100 - 1 - 1000, 5);
  });

  it('partial sell consumes FIFO front', () => {
    const tx: StockTransaction[] = [
      st({
        id: '1',
        side: 'buy',
        at: '2024-01-01T10:00:00.000Z',
        market: 'moex',
        symbol: 'GAZP',
        displaySymbol: 'GAZP',
        quantity: 10,
        executedPrice: 100,
        grossSettlement: 1000,
        commission: 0,
        settlement: 'RUB',
      }),
      st({
        id: '2',
        side: 'buy',
        at: '2024-01-02T10:00:00.000Z',
        market: 'moex',
        symbol: 'GAZP',
        displaySymbol: 'GAZP',
        quantity: 10,
        executedPrice: 200,
        grossSettlement: 2000,
        commission: 0,
        settlement: 'RUB',
      }),
      st({
        id: '3',
        side: 'sell',
        at: '2024-01-03T10:00:00.000Z',
        market: 'moex',
        symbol: 'GAZP',
        displaySymbol: 'GAZP',
        quantity: 10,
        executedPrice: 150,
        grossSettlement: 1500,
        commission: 0,
        settlement: 'RUB',
      }),
    ];
    const s = summarizeFifoAndDividends(tx);
    expect(s.realizedPnl.RUB).toBeCloseTo(500, 5);
  });
});
