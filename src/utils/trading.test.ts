import { describe, expect, it } from 'vitest';
import { commissionAmount } from './trading';

describe('commissionAmount', () => {
  it('применяет минимум для RUB', () => {
    expect(commissionAmount(100, 'RUB')).toBe(1);
  });
  it('считает процент для крупной суммы RUB', () => {
    expect(commissionAmount(100_000, 'RUB')).toBe(50);
  });
  it('считает для USD с минимумом', () => {
    expect(commissionAmount(10, 'USD')).toBeGreaterThanOrEqual(0.01);
  });
});
