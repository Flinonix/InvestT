import { describe, expect, it } from 'vitest';
import { parseTopRankCommand } from './advisorTopRankCommand';

describe('parseTopRankCommand', () => {
  it('parses разбери #1', () => {
    expect(parseTopRankCommand('Разбери #1')).toEqual({ kind: 'analyze', a: 1, scope: 'all' });
  });

  it('parses разбор #2 (существительное)', () => {
    expect(parseTopRankCommand('разбор #2')).toEqual({ kind: 'analyze', a: 2, scope: 'all' });
  });

  it('parses сравни #1 и #2', () => {
    expect(parseTopRankCommand('Сравни #1 и #2')).toEqual({ kind: 'compare', a: 1, b: 2, scope: 'all' });
  });

  it('учитывает скоуп РФ', () => {
    expect(parseTopRankCommand('разбери #3 из рф')).toEqual({ kind: 'analyze', a: 3, scope: 'rf' });
  });

  it('не ловит произвольный текст', () => {
    expect(parseTopRankCommand('номер один из списка')).toBeNull();
  });
});
