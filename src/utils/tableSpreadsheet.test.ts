import { describe, expect, it } from 'vitest';
import { evaluateCellDisplay, colLettersFromIndex, shiftFormulaRelative } from './tableSpreadsheet';

const T = (headers: string[], rows: string[][]) => ({ headers, rows });

describe('tableSpreadsheet', () => {
  it('colLettersFromIndex', () => {
    expect(colLettersFromIndex(0)).toBe('A');
    expect(colLettersFromIndex(25)).toBe('Z');
    expect(colLettersFromIndex(26)).toBe('AA');
  });

  it('shiftFormulaRelative', () => {
    expect(shiftFormulaRelative('=A1+B2', 1, 0)).toBe('=A2+B3');
    expect(shiftFormulaRelative('=$A$1+B2', 1, 0)).toBe('=$A$1+B3');
  });

  it('SUM and IF', () => {
    const table = T(['A', 'B'], [['1', '2'], ['3', '4']]);
    expect(evaluateCellDisplay(table, 2, 0)).toBe('1');
    expect(evaluateCellDisplay(table, 3, 1)).toBe('4');
    const t2 = T(['x'], [['=SUM(A2:A3)']]);
    expect(evaluateCellDisplay(t2, 2, 0)).toBe('0');
    const t3 = T(['x'], [['1'], ['2'], ['=SUM(A2:A3)']]);
    expect(evaluateCellDisplay(t3, 4, 0)).toBe('3');
    const t4 = T(['x'], [['5'], ['=IF(A2>0,10,20)']]);
    expect(evaluateCellDisplay(t4, 3, 0)).toBe('10');
  });

  it('concat and comparison', () => {
    const t = T(['x'], [['="a"&"b"']]);
    expect(evaluateCellDisplay(t, 2, 0)).toBe('ab');
    const t2 = T(['x'], [['=1+2>0']]);
    expect(evaluateCellDisplay(t2, 2, 0)).toBe('1');
  });

  it('COUNTA and PRODUCT', () => {
    const t = T(['h'], [['a'], ['b'], ['=COUNTA(A2:A3)']]);
    expect(evaluateCellDisplay(t, 4, 0)).toBe('2');
    const t2 = T(['h'], [['2'], ['3'], ['=PRODUCT(A2:A3)']]);
    expect(evaluateCellDisplay(t2, 4, 0)).toBe('6');
  });

  it('absolute refs and VLOOKUP', () => {
    const t = T(['h'], [['5'], ['=$A$2+1']]);
    expect(evaluateCellDisplay(t, 3, 0)).toBe('6');
    const v = T(
      ['K', 'V'],
      [
        ['1', 'a'],
        ['2', 'b'],
        ['=VLOOKUP(2,A2:B3,2)'],
      ]
    );
    expect(evaluateCellDisplay(v, 4, 0)).toBe('b');
  });
});
