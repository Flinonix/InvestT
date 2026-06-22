import type { Transaction } from '../types';
import {
  isCashTransaction,
  isDividendTransaction,
  isFxConversionTransaction,
  isStockTransaction,
} from '../types';

function cell(v: string | number | undefined | null): string {
  const s = v == null ? '' : String(v);
  if (/[",\n\r;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** CSV для учёта / Excel: все типы операций из журнала. */
export function buildTransactionsCsv(transactions: Transaction[]): string {
  const header = [
    'type',
    'at',
    'symbol',
    'market',
    'side',
    'quantity',
    'price',
    'gross',
    'commission',
    'settlement',
    'extra',
  ];
  const rows: string[][] = [header];
  const sorted = [...transactions].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

  for (const t of sorted) {
    if (isStockTransaction(t)) {
      rows.push([
        'stock',
        t.at,
        t.displaySymbol,
        t.market,
        t.side,
        String(t.quantity),
        String(t.executedPrice),
        String(t.grossSettlement),
        String(t.commission),
        t.settlement,
        '',
      ]);
    } else if (isDividendTransaction(t)) {
      rows.push([
        'dividend',
        t.at,
        t.displaySymbol,
        t.market,
        '',
        '',
        '',
        String(t.amount),
        '',
        t.settlement,
        '',
      ]);
    } else if (isFxConversionTransaction(t)) {
      rows.push([
        'fx',
        t.at,
        '',
        '',
        '',
        '',
        '',
        String(t.rubLeg),
        String(t.usdLeg),
        '',
        `rate:${t.rate};dir:${t.direction}`,
      ]);
    } else if (isCashTransaction(t)) {
      rows.push([
        'cash',
        t.at,
        '',
        '',
        t.op,
        '',
        '',
        String(t.amount),
        String(t.commission ?? ''),
        t.currency,
        `card:${t.cardLast4};status:${t.status}`,
      ]);
    }
  }

  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
