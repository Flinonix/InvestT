import { describe, expect, it } from 'vitest';
import {
  parseLosersNumberedLines,
  parseTopMarketNumberedLines,
  tryResolveTopRankAgainstAssistant,
} from './advisorAssistantListContext';

describe('advisorAssistantListContext', () => {
  it('parses убыточные списки с долями', () => {
    const text = `Самые убыточные акции в вашем портфеле сейчас:
1. SBER (MOEX) — -5.20%
2. GAZP (MOEX) — -1.00%

Хотите разбор?`;
    const rows = parseLosersNumberedLines(text);
    expect(rows).toEqual([
      { market: 'moex', symbol: 'SBER' },
      { market: 'moex', symbol: 'GAZP' },
    ]);
  });

  it('разрешает Разбери #1 к первой убыточной', () => {
    const last = `Самые убыточные акции в вашем портфеле сейчас:
1. LKOH (MOEX) — -3.50%
2. YNDX (MOEX) — -2.10%`;
    const r = tryResolveTopRankAgainstAssistant(
      last,
      { kind: 'analyze', a: 1, scope: 'all' },
      [],
      {}
    );
    expect(r?.kind).toBe('analyze');
    if (r?.kind === 'analyze') {
      expect(r.pick.symbol).toBe('LKOH');
      expect(r.pick.market).toBe('moex');
    }
  });

  it('разрешает Сравни #1 и #2 к двум убыточным', () => {
    const last = `1. AAA (GLOBAL) — -1.00%
2. BBB (CRYPTO) — -2.00%`;
    const r = tryResolveTopRankAgainstAssistant(
      last,
      { kind: 'compare', a: 1, b: 2, scope: 'all' },
      [],
      {}
    );
    expect(r?.kind).toBe('compare');
    if (r?.kind === 'compare') {
      expect(r.a.symbol).toBe('AAA');
      expect(r.b.symbol).toBe('BBB');
      expect(r.a.market).toBe('global');
      expect(r.b.market).toBe('crypto');
    }
  });

  it('парсит топ РФ/Global со стрелками', () => {
    const text = `Топ акций (локально из "Рынки сегодня"):

РФ:
1. SBER (\u25b2)
2. GAZP (\u25bc)

Global:
1. AAPL (\u2022)
`;
    const rows = parseTopMarketNumberedLines(text);
    expect(rows?.length).toBe(3);
    expect(rows?.[0]).toMatchObject({ section: 'moex', idx: 1, symbol: 'SBER' });
    expect(rows?.[2]).toMatchObject({ section: 'global', idx: 1, symbol: 'AAPL' });
  });

  it('для топа и scope rf берёт номер из блока РФ', () => {
    const last = `Топ акций (локально):

РФ:
1. X (\u25b2)
2. Y (\u25bc)

Global:
1. Z (\u2022)`;
    const r = tryResolveTopRankAgainstAssistant(
      last,
      { kind: 'analyze', a: 2, scope: 'rf' },
      [],
      {}
    );
    expect(r?.kind).toBe('analyze');
    if (r?.kind === 'analyze') {
      expect(r.pick.symbol).toBe('Y');
      expect(r.pick.market).toBe('moex');
    }
  });
});
