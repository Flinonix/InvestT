import { describe, expect, it } from 'vitest';
import { isQuoteFresh, quoteCacheKey, QUOTE_FRESH_MS } from './quoteCache';

describe('quoteCacheKey', () => {
  it('нормализует символ', () => {
    expect(quoteCacheKey('moex', 'sber')).toBe('moex:SBER');
    expect(quoteCacheKey('crypto', 'btcusdt')).toBe('crypto:BTCUSDT');
  });
});

describe('isQuoteFresh', () => {
  it('считает свежей запись моложе QUOTE_FRESH_MS', () => {
    const row = { price: 1, name: 'x', source: 't', at: Date.now() - 1000 };
    expect(isQuoteFresh(row)).toBe(true);
  });

  it('считает устаревшей запись старше порога', () => {
    const row = { price: 1, name: 'x', source: 't', at: Date.now() - QUOTE_FRESH_MS - 1 };
    expect(isQuoteFresh(row)).toBe(false);
  });
});
