import { describe, expect, it } from 'vitest';
import type { StockTransaction } from '../types';
import { buildYearReview } from './profileYearReview';

function st(p: Partial<StockTransaction> & Pick<StockTransaction, 'at' | 'side' | 'market'>): StockTransaction {
  return {
    id: Math.random().toString(36),
    displaySymbol: p.displaySymbol ?? 'TEST',
    symbol: p.symbol ?? 'TEST',
    quantity: p.quantity ?? 1,
    executedPrice: p.executedPrice ?? 100,
    grossSettlement: p.grossSettlement ?? 100,
    commission: p.commission ?? 1,
    settlement: p.settlement ?? 'RUB',
    ...p,
  } as StockTransaction;
}

describe('buildYearReview', () => {
  it('counts trades and picks favorite market', () => {
    const year = 2026;
    const txs = [
      st({ at: '2026-03-01T10:00:00.000Z', side: 'buy', market: 'moex', grossSettlement: 1000, commission: 0 }),
      st({ at: '2026-03-02T10:00:00.000Z', side: 'sell', market: 'moex', grossSettlement: 1100, commission: 0 }),
      st({ at: '2026-04-01T10:00:00.000Z', side: 'buy', market: 'crypto', grossSettlement: 500, commission: 0 }),
    ];
    const r = buildYearReview(txs, year, 90);
    expect(r.stockTradesCount).toBe(3);
    expect(r.favoriteMarket).toBe('moex');
    expect(r.hasData).toBe(true);
  });

  it('returns empty state for wrong year', () => {
    const r = buildYearReview([], 2025, 90);
    expect(r.hasData).toBe(false);
    expect(r.stockTradesCount).toBe(0);
  });
});
