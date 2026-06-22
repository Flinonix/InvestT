import type { Transaction } from '../types';
import { isCashTransaction, isStockTransaction } from '../types';

export type ProfileTitleOption = {
  id: string;
  label: string;
  minScore: number;
};

/** Титулы под именем (разблокировка по очкам рейтинга). */
export const PROFILE_TITLE_OPTIONS: ProfileTitleOption[] = [
  { id: 'none', label: 'Без титула', minScore: 0 },
  { id: 'novice', label: 'Новичок', minScore: 180 },
  { id: 'investor', label: 'Инвестор', minScore: 340 },
  { id: 'trader', label: 'Трейдер', minScore: 520 },
  { id: 'strategist', label: 'Стратег', minScore: 700 },
  { id: 'elite', label: 'Элита', minScore: 900 },
  { id: 'legend', label: 'Легенда', minScore: 930 },
];

export function titleOptionById(id: string | null | undefined): ProfileTitleOption | undefined {
  return PROFILE_TITLE_OPTIONS.find((x) => x.id === id);
}

export function isTitleUnlocked(option: ProfileTitleOption, userScore: number): boolean {
  return userScore >= option.minScore;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Ключ месяца YYYY-MM (локальное время). */
export function calendarMonthKey(d = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

function dayKeyFromDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Дни с любой активностью по транзакциям (локальный календарь). */
export function collectActivityDayKeys(transactions: Transaction[]): Set<string> {
  const days = new Set<string>();
  for (const t of transactions) {
    const raw = (t as { at?: string }).at;
    if (!raw) continue;
    const ms = Date.parse(raw);
    if (!Number.isFinite(ms)) continue;
    days.add(dayKeyFromDate(new Date(ms)));
  }
  return days;
}

/**
 * Серия дней подряд с активностью. Если сегодня ещё без операций — считаем с вчера (как в фитнес-трекерах).
 */
export function computeActivityStreak(transactions: Transaction[]): number {
  const days = collectActivityDayKeys(transactions);
  let cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  if (!days.has(dayKeyFromDate(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let streak = 0;
  for (let i = 0; i < 400; i++) {
    const k = dayKeyFromDate(cursor);
    if (days.has(k)) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

/** Сделки с бумагами за текущий календарный месяц. */
export function countStockTradesThisMonth(transactions: Transaction[], now = new Date()): number {
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  let n = 0;
  for (const t of transactions) {
    if (!isStockTransaction(t)) continue;
    const ms = Date.parse(t.at);
    if (!Number.isFinite(ms) || ms < start.getTime()) continue;
    n++;
  }
  return n;
}

export const MONTHLY_TRADE_CHALLENGE_TARGET = 5;

/** Челлендж месяца: сделки + опционально очки за пополнения в месяце. */
export function computeMonthlyChallengeProgress(transactions: Transaction[], now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  let trades = 0;
  let depositRub = 0;
  for (const t of transactions) {
    const ms = Date.parse((t as { at: string }).at);
    if (!Number.isFinite(ms) || ms < start.getTime()) continue;
    if (isStockTransaction(t)) trades++;
    if (isCashTransaction(t) && t.op === 'deposit' && t.status === 'completed' && t.currency === 'RUB') {
      depositRub += t.amount;
    }
  }
  const tradeProgress = Math.min(1, trades / MONTHLY_TRADE_CHALLENGE_TARGET);
  return { trades, tradeProgress, depositRub };
}

/** Порядок рангов для поздравления при повышении (см. ProfileScreen `ratingLevel`). */
export const RANK_ORDER = ['E', 'D', 'C', 'B', 'A', 'S', 'S+', 'S++', 'S+++'] as const;
export type RankOrderId = (typeof RANK_ORDER)[number];

export type MonthBaselinePayload = {
  monthKey: string;
  equity: number;
  score: number;
  /** Сделки с бумагами с начала текущего месяца на момент сохранения базы. */
  tradesInMonth: number;
};

export function buildProfileExportSummary(input: {
  fullName: string;
  email: string;
  ratingLevel: string;
  userScore: number;
  equity: number;
  tradesTotal: number;
  verified: boolean;
  titleLabel: string;
  streak: number;
}): string {
  const lines = [
    `Профиль: ${input.fullName}`,
    `Email: ${input.email}`,
    input.titleLabel ? `Титул: ${input.titleLabel}` : null,
    `Рейтинг: ${input.ratingLevel} (${input.userScore.toLocaleString('ru-RU')} очк.)`,
    `Капитал (оценка): ${Math.round(input.equity).toLocaleString('ru-RU')} ₽`,
    `Сделок с бумагами (всего): ${input.tradesTotal}`,
    `Верификация: ${input.verified ? 'да' : 'нет'}`,
    `Серия активности: ${input.streak} дн.`,
    '',
    'Сводка сформирована в приложении (локальные данные).',
  ];
  return lines.filter(Boolean).join('\n');
}
