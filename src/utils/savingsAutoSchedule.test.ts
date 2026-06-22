import { describe, expect, it } from 'vitest';
import { shouldRunAutoTopUp } from './savingsAutoSchedule';
import type { SavingsAutoTopUp } from '../types';

describe('shouldRunAutoTopUp', () => {
  it('legacy: срабатывает после N дней', () => {
    const opened = new Date('2026-03-01T12:00:00Z');
    const now = new Date('2026-03-10T12:00:00Z');
    const auto: SavingsAutoTopUp = { enabled: true, amount: 100, periodDays: 7, frequency: 'legacy_period' };
    expect(shouldRunAutoTopUp(now, opened, opened, auto)).toBe(true);
  });

  it('weekly: только в выбранный день недели', () => {
    const opened = new Date('2026-03-02T12:00:00Z'); // Mon
    const wed = new Date('2026-03-04T12:00:00Z'); // Wed
    const auto: SavingsAutoTopUp = { enabled: true, amount: 50, frequency: 'weekly', dayOfWeek: 3 };
    expect(shouldRunAutoTopUp(wed, opened, undefined, auto)).toBe(true);
    const tue = new Date('2026-03-03T12:00:00Z');
    expect(shouldRunAutoTopUp(tue, opened, undefined, auto)).toBe(false);
  });
});
