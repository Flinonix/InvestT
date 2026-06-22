import { describe, expect, it } from 'vitest';
import { flattenMarketPresets } from '../constants/marketPresets';
import { parsePublicIntelIntent } from './advisorPublicIntel';

describe('parsePublicIntelIntent', () => {
  const presets = flattenMarketPresets();

  it('detects InvestT app explain', () => {
    const r = parsePublicIntelIntent('Что такое InvestT приложение', presets, []);
    expect(r?.kind).toBe('app');
  });

  it('resolves MOEX ticker SBER', () => {
    const r = parsePublicIntelIntent('расскажи про SBER', presets, []);
    expect(r?.kind).toBe('company_card');
    if (r?.kind === 'company_card') expect(r.instrument.symbol).toBe('SBER');
  });

  it('returns null for compare-style phrase (handled elsewhere)', () => {
    const r = parsePublicIntelIntent('сравни SBER и GAZP', presets, []);
    expect(r).toBeNull();
  });
});
