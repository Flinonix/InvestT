import { describe, expect, it } from 'vitest';
import { flattenMarketPresets } from '../constants/marketPresets';
import { parseCompareIntelIntent, parseStockVsBondConceptIntent } from './advisorCompareIntel';

describe('parseCompareIntelIntent', () => {
  const presets = flattenMarketPresets();

  it('parses сравни SBER и GAZP', () => {
    const r = parseCompareIntelIntent('сравни SBER и GAZP', presets, []);
    expect(r).not.toBeNull();
    expect(r!.a.symbol).toBe('SBER');
    expect(r!.b.symbol).toBe('GAZP');
  });

  it('parses BTC vs ETH', () => {
    const r = parseCompareIntelIntent('compare BTC vs ETH', presets, []);
    expect(r).not.toBeNull();
    expect(r!.a.market).toBe('crypto');
    expect(r!.b.market).toBe('crypto');
  });

  it('rejects identical tickers', () => {
    const r = parseCompareIntelIntent('сравни GAZP и GAZP', presets, []);
    expect(r).toBeNull();
  });

  it('returns null without compare cue', () => {
    expect(parseCompareIntelIntent('новости по SBER', presets, [])).toBeNull();
  });
});

describe('parseStockVsBondConceptIntent', () => {
  it('detects conceptual stock vs bond question', () => {
    expect(parseStockVsBondConceptIntent('чем отличается акция от облигации')).toBe(true);
    expect(parseStockVsBondConceptIntent('сравни акции и облигации')).toBe(true);
  });

  it('rejects single asset class', () => {
    expect(parseStockVsBondConceptIntent('что такое облигация')).toBe(false);
    expect(parseStockVsBondConceptIntent('новости по SBER')).toBe(false);
  });
});
