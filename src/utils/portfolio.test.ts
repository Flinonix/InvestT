import { describe, expect, it } from 'vitest';
import { holdingKey } from './portfolio';

describe('holdingKey', () => {
  it('нормализует символ и добавляет рынок', () => {
    expect(holdingKey('moex', 'sber')).toBe('moex:SBER');
    expect(holdingKey('crypto', 'btcusdt')).toBe('crypto:BTCUSDT');
    expect(holdingKey('bonds', 'SU26238RMFS4')).toBe('bonds:SU26238RMFS4');
    expect(holdingKey('futures', 'Si')).toBe('futures:SI');
    expect(holdingKey('funds', 'SBMX')).toBe('funds:SBMX');
  });
});
