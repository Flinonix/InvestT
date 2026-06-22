import { describe, expect, it } from 'vitest';
import { applyAdvisorSoftSafetyPostprocess, extractAdvisorBriefLocal } from './advisorResponsePostprocess';

describe('applyAdvisorSoftSafetyPostprocess', () => {
  it('leaves neutral text', () => {
    expect(applyAdvisorSoftSafetyPostprocess('Диверсификация снижает концентрационный риск.')).toBe(
      'Диверсификация снижает концентрационный риск.'
    );
  });
  it('appends note on guarantee wording', () => {
    const out = applyAdvisorSoftSafetyPostprocess('Это безрисковая стратегия с гарантированным доходом.');
    expect(out).toContain('Напоминание');
    expect(out.length).toBeGreaterThan(50);
  });
  it('does not double-append', () => {
    const once = applyAdvisorSoftSafetyPostprocess('гарантированный доход');
    const twice = applyAdvisorSoftSafetyPostprocess(once);
    expect(twice).toBe(once);
  });
});

describe('extractAdvisorBriefLocal', () => {
  it('returns short as-is', () => {
    expect(extractAdvisorBriefLocal('Один. Два.', 400)).toBe('Один. Два.');
  });
  it('truncates long', () => {
    const long = 'А. '.repeat(80);
    const b = extractAdvisorBriefLocal(long, 30);
    expect(b.length).toBeLessThanOrEqual(35);
    expect(b.endsWith('…')).toBe(true);
  });
});
