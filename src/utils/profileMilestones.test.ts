import { describe, expect, it } from 'vitest';
import type { CashTransaction, StockTransaction } from '../types';
import { buildProfileMilestones } from './profileMilestones';

describe('buildProfileMilestones', () => {
  it('orders first deposit and first trade', () => {
    const deposit: CashTransaction = {
      id: '1',
      at: '2025-01-01T12:00:00.000Z',
      op: 'deposit',
      status: 'completed',
      cardId: 'c',
      cardBrand: 'visa',
      cardLast4: '4242',
      currency: 'RUB',
      amount: 10000,
    };
    const trade: StockTransaction = {
      id: '2',
      at: '2025-02-01T12:00:00.000Z',
      side: 'buy',
      symbol: 'SBER',
      displaySymbol: 'SBER',
      market: 'moex',
      quantity: 1,
      executedPrice: 300,
      grossSettlement: 300,
      commission: 0,
      settlement: 'RUB',
    };
    const m = buildProfileMilestones([trade, deposit], 500_000);
    expect(m[0].done).toBe(true);
    expect(m[1].done).toBe(true);
    expect(m[2].done).toBe(false);
  });
});
