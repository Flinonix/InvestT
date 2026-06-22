import { describe, expect, it } from 'vitest';
import { flattenMarketPresets } from '../constants/marketPresets';
import type { Holding } from '../types';
import { holdingKey } from './portfolio';
import {
  computeProductRecommendations,
  detectMarketFilterFromQuery,
  mergeSnapshotWithProductDigest,
  parseProductRecommendationQuery,
  parseProductRecommendationsIntent,
} from './advisorProductRecommendations';

describe('parseProductRecommendationQuery', () => {
  it('matches recommendation phrasing', () => {
    expect(parseProductRecommendationQuery('дай рекомендации по продуктам')?.mode).toBe('balanced');
    expect(parseProductRecommendationQuery('подбор инструментов для портфеля')?.mode).toBe('balanced');
  });

  it('uses momentum for buy-style questions', () => {
    expect(parseProductRecommendationQuery('что сейчас лучше купить')?.mode).toBe('momentum');
    expect(parseProductRecommendationQuery('куда вложить в крипте')?.mode).toBe('momentum');
    expect(parseProductRecommendationQuery('куда вложить в крипте')?.marketFilter).toBe('crypto');
  });

  it('rejects pure news', () => {
    expect(parseProductRecommendationQuery('новости рынка')).toBeNull();
  });

  it('detectMarketFilterFromQuery', () => {
    expect(detectMarketFilterFromQuery('рекомендации по облигациям')).toBe('bonds');
    expect(detectMarketFilterFromQuery('что взять на мосбирже')).toBe('moex');
  });
});

describe('parseProductRecommendationsIntent (compat)', () => {
  it('delegates to parseProductRecommendationQuery', () => {
    expect(parseProductRecommendationsIntent('дай рекомендации по продуктам')).toBe(true);
    expect(parseProductRecommendationsIntent('новости рынка')).toBe(false);
  });
});

describe('computeProductRecommendations', () => {
  it('returns ranked items', () => {
    const presets = flattenMarketPresets().slice(0, 40);
    const sberKey = holdingKey('moex', 'SBER');
    const holdings: Holding[] = [
      {
        key: sberKey,
        symbol: 'SBER',
        displaySymbol: 'SBER',
        market: 'moex',
        name: 'Сбер',
        quantity: 10,
        avgCost: 300,
        settlement: 'RUB',
      },
    ];
    const items = computeProductRecommendations({
      holdings,
      watchlistKeys: new Set(),
      quoteTrend: { [sberKey]: 'up' },
      presets,
      cashPct: 20,
    });
    expect(items.length).toBeGreaterThan(0);
    expect(items.length).toBeLessThanOrEqual(8);
    expect(items[0]!.rank).toBe(1);
  });

  it('momentum mode weights trend more than balanced for same preset', () => {
    const presets = flattenMarketPresets().filter((p) => p.market === 'crypto').slice(0, 6);
    if (presets.length < 2) return;
    const key0 = holdingKey(presets[0]!.market, presets[0]!.symbol);
    const key1 = holdingKey(presets[1]!.market, presets[1]!.symbol);
    const quoteTrend = { [key0]: 'up' as const, [key1]: 'flat' as const };
    const baseInput = {
      holdings: [] as Holding[],
      watchlistKeys: new Set<string>(),
      quoteTrend,
      presets,
      cashPct: 50,
    };
    const bal = computeProductRecommendations({ ...baseInput, mode: 'balanced' });
    const mom = computeProductRecommendations({ ...baseInput, mode: 'momentum' });
    const bal0 = bal.find((i) => i.symbol === presets[0]!.symbol.toUpperCase())?.score ?? 0;
    const mom0 = mom.find((i) => i.symbol === presets[0]!.symbol.toUpperCase())?.score ?? 0;
    expect(mom0).toBeGreaterThanOrEqual(bal0);
  });
});

describe('mergeSnapshotWithProductDigest', () => {
  it('inserts before last line', () => {
    const lines = ['a', 'b', 'END'];
    const m = mergeSnapshotWithProductDigest(lines, ['x', 'y']);
    expect(m.lines).toEqual(['a', 'b', 'x', 'y', 'END']);
  });
});
