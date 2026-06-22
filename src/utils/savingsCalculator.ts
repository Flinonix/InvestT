/** Накопительный счёт: капитализация ежедневно, ставка годовых %. */
export function depositFutureValueDailyCompound(
  principal: number,
  annualRatePercent: number,
  days: number
): number {
  if (principal <= 0 || days <= 0) return principal;
  const r = annualRatePercent / 100 / 365;
  return principal * Math.pow(1 + r, days);
}

export function monthsToApproxDays(months: number): number {
  return Math.round(months * (365 / 12));
}

/** Варианты откладывания без процентов (копилка). */
export function piggySavingsVariants(goal: number, months: number) {
  if (!Number.isFinite(goal) || goal <= 0 || !Number.isFinite(months) || months <= 0) {
    return { weekly: 0, biweekly: 0, monthly: 0, twiceMonthly: 0 };
  }
  const weeks = (months * 365) / 12 / 7;
  const perWeek = goal / weeks;
  return {
    weekly: perWeek,
    biweekly: goal / (weeks / 2),
    monthly: goal / months,
    twiceMonthly: goal / (months * 2),
  };
}
