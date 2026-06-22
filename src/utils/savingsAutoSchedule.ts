import type { SavingsAutoTopUp } from '../types';

/** Понедельник = 1 … воскресенье = 7 */
export function getIsoWeekday(d: Date): number {
  const w = d.getDay();
  return w === 0 ? 7 : w;
}

export const WEEKDAY_LABELS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

function sameCalendarMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

function sameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function daysBetween(a: Date, b: Date): number {
  return (b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000);
}

/**
 * Стоит ли выполнить автопополнение при заходе на экран (дата/интервал).
 * Старые сохранения: только periodDays, без frequency.
 */
export function shouldRunAutoTopUp(
  now: Date,
  openedAt: Date,
  lastTopUp: Date | undefined,
  auto: SavingsAutoTopUp
): boolean {
  if (!auto.enabled || auto.amount <= 0) return false;

  const freq = auto.frequency;
  const legacy = !freq || freq === 'legacy_period';

  if (legacy) {
    const pd = auto.periodDays != null && auto.periodDays > 0 ? auto.periodDays : 7;
    const anchor = lastTopUp ?? openedAt;
    return now.getTime() - anchor.getTime() >= pd * 86400000;
  }

  if (freq === 'weekly') {
    const want = auto.dayOfWeek != null && auto.dayOfWeek >= 1 && auto.dayOfWeek <= 7 ? auto.dayOfWeek : 1;
    if (getIsoWeekday(now) !== want) return false;
    if (!lastTopUp) return true;
    return daysBetween(lastTopUp, now) >= 6.5;
  }

  if (freq === 'monthly') {
    const dm = clampDayOfMonth(auto.dayOfMonth ?? 1);
    if (now.getDate() !== dm) return false;
    if (!lastTopUp) return true;
    // уже было списание в этом месяце
    if (sameCalendarMonth(lastTopUp, now)) return false;
    return true;
  }

  if (freq === 'twice_monthly') {
    const d1 = clampDayOfMonth(auto.dayOfMonth ?? 1);
    const d2 = clampDayOfMonth(auto.secondDayOfMonth ?? 15);
    const d = now.getDate();
    if (d !== d1 && d !== d2) return false;
    if (!lastTopUp) return true;
    if (sameCalendarDay(lastTopUp, now)) return false;
    return true;
  }

  return false;
}

function clampDayOfMonth(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(28, Math.max(1, Math.floor(n)));
}

export function describeAutoSchedule(auto: SavingsAutoTopUp): string {
  if (!auto.enabled) return '';
  const amt = auto.amount;
  const freq = auto.frequency;
  if (!freq || freq === 'legacy_period') {
    const pd = auto.periodDays ?? 7;
    return `каждые ${pd} дн. · ${fmtAmt(amt)}`;
  }
  if (freq === 'weekly') {
    const i = (auto.dayOfWeek ?? 1) - 1;
    const label = WEEKDAY_LABELS_SHORT[i] ?? 'Пн';
    return `раз в неделю (${label}) · ${fmtAmt(amt)}`;
  }
  if (freq === 'monthly') {
    return `раз в месяц (${auto.dayOfMonth ?? 1}-е число) · ${fmtAmt(amt)}`;
  }
  if (freq === 'twice_monthly') {
    return `2× в месяц (${auto.dayOfMonth ?? 1} и ${auto.secondDayOfMonth ?? 15}) · ${fmtAmt(amt)}`;
  }
  return '';
}

function fmtAmt(n: number): string {
  return n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}
