import { describe, expect, it } from 'vitest';
import {
  evaluateSafeArithmetic,
  formatMathScratchpadForCoach,
  tryAdvisorMathScratchpad,
} from './advisorMathScratchpad';

describe('evaluateSafeArithmetic', () => {
  it('evaluates basic ops and parentheses', () => {
    expect(evaluateSafeArithmetic('2+2*3')).toBe(8);
    expect(evaluateSafeArithmetic('(2+2)*3')).toBe(12);
    expect(evaluateSafeArithmetic('10/4')).toBe(2.5);
  });

  it('normalizes percent in expression', () => {
    expect(evaluateSafeArithmetic('200*15%')).toBe(30);
    expect(evaluateSafeArithmetic('15%*200')).toBe(30);
  });

  it('rejects unsafe input', () => {
    expect(evaluateSafeArithmetic('2+alert(1)')).toBeNull();
    expect(evaluateSafeArithmetic('2+constructor')).toBeNull();
  });
});

describe('tryAdvisorMathScratchpad', () => {
  it('parses percent of phrase', () => {
    const r = tryAdvisorMathScratchpad('сколько 15% от 200');
    expect(r).not.toBeNull();
    expect(r!.value).toBe(30);
  });

  it('parses arithmetic with russian noise', () => {
    const r = tryAdvisorMathScratchpad('посчитай сколько будет 2+2*3');
    expect(r).not.toBeNull();
    expect(r!.value).toBe(8);
  });

  it('parses bare expression with trailing equals', () => {
    expect(tryAdvisorMathScratchpad('4+3-4=')?.value).toBe(3);
    expect(tryAdvisorMathScratchpad('4+3-2=')?.value).toBe(5);
    expect(tryAdvisorMathScratchpad('4+3-4')?.value).toBe(3);
    expect(tryAdvisorMathScratchpad(' 4 + 3 - 4 = ')?.value).toBe(3);
  });

  it('parses сколько будет and question mark', () => {
    expect(tryAdvisorMathScratchpad('сколько будет 10/2?')?.value).toBe(5);
    expect(tryAdvisorMathScratchpad('итого: 7+8')?.value).toBe(15);
  });

  it('normalizes unicode minus and multiplication', () => {
    expect(tryAdvisorMathScratchpad('5\u22122\u00d73')?.value).toBe(-1);
  });

  it('returns null for non-math', () => {
    expect(tryAdvisorMathScratchpad('что такое дивиденд')).toBeNull();
  });
});

describe('formatMathScratchpadForCoach', () => {
  it('includes expression and value', () => {
    const s = formatMathScratchpadForCoach({ expression: '(15/100)*(200)', value: 30 });
    expect(s).toContain('(15/100)*(200)');
    expect(s).toContain('30');
    expect(s).toContain('Проверка в приложении');
  });
});
