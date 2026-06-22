import type { Transaction } from '../types';
import { isCashTransaction, isStockTransaction } from '../types';

export type ProfileMilestone = {
  id: string;
  title: string;
  subtitle: string;
  /** ISO date or null */
  at: string | null;
  done: boolean;
};

function formatRuDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Вехи: первый депозит, первая сделка, рубеж ₽1 млн по текущей оценке капитала (без исторической даты).
 */
export function buildProfileMilestones(
  transactions: Transaction[],
  totalEquityRub: number
): ProfileMilestone[] {
  let firstDepositAt: string | null = null;
  let firstTradeAt: string | null = null;

  for (const t of transactions) {
    if (isCashTransaction(t) && t.op === 'deposit' && t.status === 'completed') {
      const ms = Date.parse(t.at);
      if (!Number.isFinite(ms)) continue;
      if (!firstDepositAt || ms < Date.parse(firstDepositAt)) firstDepositAt = t.at;
    }
    if (isStockTransaction(t)) {
      const ms = Date.parse(t.at);
      if (!Number.isFinite(ms)) continue;
      if (!firstTradeAt || ms < Date.parse(firstTradeAt)) firstTradeAt = t.at;
    }
  }

  const list: ProfileMilestone[] = [];

  list.push({
    id: 'deposit',
    title: 'Первое пополнение',
    subtitle: firstDepositAt ? `Карта / зачисление` : 'Ещё не было',
    at: firstDepositAt,
    done: !!firstDepositAt,
  });

  list.push({
    id: 'trade',
    title: 'Первая сделка',
    subtitle: firstTradeAt ? 'Покупка или продажа бумаг' : 'Ещё не было',
    at: firstTradeAt,
    done: !!firstTradeAt,
  });

  const millionReached = totalEquityRub >= 1_000_000;
  list.push({
    id: 'million',
    title: 'Капитал от ₽1 млн',
    subtitle: millionReached
      ? 'Текущая оценка портфеля в ₽-экв.: вехи достигнуты'
      : `Сейчас ${Math.round(totalEquityRub).toLocaleString('ru-RU')} ₽ — впереди`,
    at: null,
    done: millionReached,
  });

  return list;
}

export function milestoneDateLabel(m: ProfileMilestone): string {
  if (!m.at) return m.done ? '' : '—';
  return formatRuDate(m.at);
}
