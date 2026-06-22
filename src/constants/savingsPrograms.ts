/**
 * Программы накопительных счетов в духе продуктов крупных банков РФ: ставка зависит от остатка по ступеням.
 * Не являются коммерческой офертой.
 */

export interface SavingsProgramTier {
  min: number;
  /** Верхняя граница включительно; undefined — без верхнего предела */
  max: number | undefined;
  ratePercent: number;
}

export interface SavingsProgramDef {
  id: string;
  /** Как в интерфейсе банка */
  name: string;
  description: string;
  currency: 'RUB' | 'USD';
  /** Минимум для открытия */
  minBalance: number;
  tiers: SavingsProgramTier[];
}

export const SAVINGS_PROGRAMS: SavingsProgramDef[] = [
  {
    id: 'rub_nc_standard',
    name: 'Накопительный счёт',
    description:
      'Базовая программа: чем больше остаток, тем выше годовая ставка по ступеням; проценты капитализируются ежедневно.',
    currency: 'RUB',
    minBalance: 0,
    tiers: [
      { min: 0, max: 99_999.99, ratePercent: 10 },
      { min: 100_000, max: 499_999.99, ratePercent: 12.5 },
      { min: 500_000, max: undefined, ratePercent: 15 },
    ],
  },
  {
    id: 'rub_nc_prime',
    name: 'Накопительный счёт — СберПрайм',
    description:
      'Повышенные ставки при подключённой опции «СберПрайм». Остаток по ступеням.',
    currency: 'RUB',
    minBalance: 0,
    tiers: [
      { min: 0, max: 99_999.99, ratePercent: 12 },
      { min: 100_000, max: 299_999.99, ratePercent: 14.5 },
      { min: 300_000, max: undefined, ratePercent: 17 },
    ],
  },
  {
    id: 'rub_nc_large',
    name: 'Накопительный счёт — крупный остаток',
    description: 'Повышенная ставка при остатке от 300 000 ₽, как отдельное предложение для крупных сумм.',
    currency: 'RUB',
    minBalance: 300_000,
    tiers: [{ min: 300_000, max: undefined, ratePercent: 16 }],
  },
  {
    id: 'rub_nc_salary',
    name: 'Накопительный счёт — зарплатный',
    description: 'Для клиентов с регулярными поступлениями: умеренный старт и хорошая ставка на средних остатках.',
    currency: 'RUB',
    minBalance: 0,
    tiers: [
      { min: 0, max: 49_999.99, ratePercent: 9.5 },
      { min: 50_000, max: 249_999.99, ratePercent: 13.75 },
      { min: 250_000, max: undefined, ratePercent: 15.75 },
    ],
  },
  {
    id: 'rub_nc_travel',
    name: 'Накопительный счёт — travel',
    description: 'Сбалансированная программа для накопления на поездки: выше ставка на крупных остатках.',
    currency: 'RUB',
    minBalance: 0,
    tiers: [
      { min: 0, max: 149_999.99, ratePercent: 11.25 },
      { min: 150_000, max: 599_999.99, ratePercent: 14.25 },
      { min: 600_000, max: undefined, ratePercent: 16.25 },
    ],
  },
  {
    id: 'rub_nc_pro',
    name: 'Накопительный счёт — PRO',
    description: 'Повышенные ставки при остатках от 1 млн ₽.',
    currency: 'RUB',
    minBalance: 1_000_000,
    tiers: [
      { min: 1_000_000, max: 2_999_999.99, ratePercent: 16.5 },
      { min: 3_000_000, max: undefined, ratePercent: 17.5 },
    ],
  },
  {
    id: 'usd_nc_standard',
    name: 'Накопительный счёт (USD)',
    description: 'Валютный накопительный счёт: ставка по ступеням в зависимости от остатка.',
    currency: 'USD',
    minBalance: 100,
    tiers: [
      { min: 100, max: 4_999.99, ratePercent: 4.5 },
      { min: 5_000, max: 24_999.99, ratePercent: 5.5 },
      { min: 25_000, max: undefined, ratePercent: 6.5 },
    ],
  },
  {
    id: 'usd_nc_prem',
    name: 'Накопительный счёт (USD) — Премиум',
    description: 'Для остатков от 10 000 $ — расширенная шкала ставок.',
    currency: 'USD',
    minBalance: 10_000,
    tiers: [
      { min: 10_000, max: 49_999.99, ratePercent: 6 },
      { min: 50_000, max: undefined, ratePercent: 7.25 },
    ],
  },
  {
    id: 'usd_nc_daily',
    name: 'Накопительный счёт (USD) — Daily',
    description: 'Для ежедневной ликвидности: мягкий порог входа и плавающая ставка.',
    currency: 'USD',
    minBalance: 500,
    tiers: [
      { min: 500, max: 4_999.99, ratePercent: 4.75 },
      { min: 5_000, max: 19_999.99, ratePercent: 5.9 },
      { min: 20_000, max: undefined, ratePercent: 6.75 },
    ],
  },
  {
    id: 'usd_nc_ultra',
    name: 'Накопительный счёт (USD) — Ultra',
    description: 'Для крупных валютных остатков от 100 000 $.',
    currency: 'USD',
    minBalance: 100_000,
    tiers: [{ min: 100_000, max: undefined, ratePercent: 8 }],
  },
];

export function getProgramById(id: string): SavingsProgramDef | undefined {
  return SAVINGS_PROGRAMS.find((p) => p.id === id);
}

export function programsForCurrency(currency: 'RUB' | 'USD'): SavingsProgramDef[] {
  return SAVINGS_PROGRAMS.filter((p) => p.currency === currency);
}

/** Годовая % ставка для текущего остатка (одна ступень покрывает весь остаток) */
export function resolveAnnualRateForProgram(programId: string, principal: number): number {
  const prog = getProgramById(programId);
  if (!prog || principal < prog.minBalance) return 0;
  for (const t of prog.tiers) {
    if (principal >= t.min && (t.max === undefined || principal <= t.max)) {
      return t.ratePercent;
    }
  }
  const last = prog.tiers[prog.tiers.length - 1];
  return last?.ratePercent ?? 0;
}

export function canOpenProgram(programId: string, principal: number): { ok: true } | { ok: false; reason: string } {
  const prog = getProgramById(programId);
  if (!prog) return { ok: false, reason: 'Программа не найдена' };
  if (principal < prog.minBalance) {
    return {
      ok: false,
      reason: `Минимум для открытия: ${prog.currency === 'RUB' ? `${prog.minBalance.toLocaleString('ru-RU')} ₽` : `$${prog.minBalance.toLocaleString('en-US')}`}`,
    };
  }
  return { ok: true };
}

/** Для подписи в UI: макс. ставка по программе */
export function maxRateInProgram(program: SavingsProgramDef): number {
  return Math.max(...program.tiers.map((t) => t.ratePercent));
}
