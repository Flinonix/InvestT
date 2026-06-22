import type { StockTransaction, Transaction } from '../types';
import {
  isCashTransaction,
  isDividendTransaction,
  isFxConversionTransaction,
  isStockTransaction,
} from '../types';

export type DayBucket = {
  dayStartMs: number;
  label: string;
  income: number;
  expense: number;
};

export type CategorySlice = {
  id: 'money' | 'trades' | 'dividends';
  label: string;
  value: number;
};

function dayStartLocalMs(at: string): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

/** Перечень полуночей каждого дня в [startMs, endMs] (локальное время). */
export function enumerateDayStarts(startMs: number, endMs: number): number[] {
  const out: number[] = [];
  const start = new Date(startMs);
  start.setHours(0, 0, 0, 0);
  let t = start.getTime();
  const end = new Date(endMs);
  end.setHours(23, 59, 59, 999);
  const endT = end.getTime();
  while (t <= endT) {
    out.push(t);
    t += 86400000;
  }
  if (out.length === 0) {
    const single = new Date(startMs);
    single.setHours(0, 0, 0, 0);
    out.push(single.getTime());
  }
  return out;
}

function addTransactionToIncomeExpense(
  t: Transaction,
  convertToDisplay: (amount: number, from: 'RUB' | 'USD') => number,
  acc: { income: number; expense: number }
): void {
  if (isCashTransaction(t)) {
    if (t.status !== 'completed') return;
    const comm = t.commission ?? 0;
    if (t.op === 'deposit') {
      const net = Math.max(0, t.amount - comm);
      acc.income += convertToDisplay(net, t.currency);
    } else {
      const net = Math.max(0, t.amount + comm);
      acc.expense += convertToDisplay(net, t.currency);
    }
    return;
  }
  if (isDividendTransaction(t)) {
    acc.income += convertToDisplay(t.amount, t.settlement);
    return;
  }
  if (isFxConversionTransaction(t)) {
    if (t.direction === 'rub_to_usd') {
      acc.expense += convertToDisplay(t.rubLeg, 'RUB');
      acc.income += convertToDisplay(t.usdLeg, 'USD');
    } else {
      acc.expense += convertToDisplay(t.usdLeg, 'USD');
      acc.income += convertToDisplay(t.rubLeg, 'RUB');
    }
    return;
  }
  const st = t as StockTransaction;
  if (st.side === 'buy') {
    const net = Math.max(0, st.grossSettlement + st.commission);
    acc.expense += convertToDisplay(net, st.settlement);
  } else {
    const net = Math.max(0, st.grossSettlement - st.commission);
    acc.income += convertToDisplay(net, st.settlement);
  }
}

/** Доход/расход по календарным дням в выбранном диапазоне (те же правила, что сводка на экране истории). */
export function bucketTransactionsByDay(
  filtered: Transaction[],
  periodStartMs: number,
  periodEndMs: number,
  convertToDisplay: (amount: number, from: 'RUB' | 'USD') => number
): DayBucket[] {
  const dayStarts = enumerateDayStarts(periodStartMs, periodEndMs);
  const map = new Map<number, { income: number; expense: number }>();
  for (const ds of dayStarts) {
    map.set(ds, { income: 0, expense: 0 });
  }

  for (const t of filtered) {
    const atMs = new Date(t.at).getTime();
    if (!Number.isFinite(atMs) || atMs < periodStartMs || atMs > periodEndMs) continue;
    const ds = dayStartLocalMs(t.at);
    let cell = map.get(ds);
    if (!cell) {
      cell = { income: 0, expense: 0 };
      map.set(ds, cell);
    }
    addTransactionToIncomeExpense(t, convertToDisplay, cell);
  }

  return dayStarts.map((dayStartMs) => {
    const cell = map.get(dayStartMs) ?? { income: 0, expense: 0 };
    const d = new Date(dayStartMs);
    const wd = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][d.getDay()] ?? '';
    const label =
      dayStarts.length <= 7
        ? wd
        : `${d.getDate().toString().padStart(2, '0')}.${(d.getMonth() + 1).toString().padStart(2, '0')}`;
    return {
      dayStartMs,
      label,
      income: Math.round(cell.income * 100) / 100,
      expense: Math.round(cell.expense * 100) / 100,
    };
  });
}

/** Объём операций по категориям (для донат-сегментов): деньги+FX, сделки, дивиденды. */
export function categoryActivityVolumes(
  filtered: Transaction[],
  convertToDisplay: (amount: number, from: 'RUB' | 'USD') => number
): CategorySlice[] {
  let money = 0;
  let trades = 0;
  let dividends = 0;

  for (const t of filtered) {
    const acc = { income: 0, expense: 0 };
    addTransactionToIncomeExpense(t, convertToDisplay, acc);
    const vol = acc.income + acc.expense;
    if (isCashTransaction(t) || isFxConversionTransaction(t)) {
      money += vol;
    } else if (isDividendTransaction(t)) {
      dividends += vol;
    } else if (isStockTransaction(t)) {
      trades += vol;
    }
  }

  return [
    { id: 'money', label: 'Деньги', value: Math.round(money * 100) / 100 },
    { id: 'trades', label: 'Сделки', value: Math.round(trades * 100) / 100 },
    { id: 'dividends', label: 'Дивиденды', value: Math.round(dividends * 100) / 100 },
  ];
}
