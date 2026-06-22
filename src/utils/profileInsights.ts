import type { Transaction } from '../types';
import {
  isCashTransaction,
  isDividendTransaction,
  isFxConversionTransaction,
  isStockTransaction,
} from '../types';
import { totalCompletedDepositsRub, totalStockBuyVolumeRub } from './profileAchievements';

export type ProfileGoal = {
  id: string;
  title: string;
  current: number;
  target: number;
  unit: string;
  hint: string;
};

/** Базовые расчётные цели (id совпадают с buildProfileGoals). */
export const PROFILE_GOAL_IDS = ['goal_capital', 'goal_topup', 'goal_rating', 'goal_trades'] as const;
export type ProfileGoalId = (typeof PROFILE_GOAL_IDS)[number];

/** Дополнительные расчётные цели (метрики из портфеля). */
export const EXTENDED_GOAL_IDS = [
  'goal_positions_3',
  'goal_positions_5',
  'goal_savings_1',
  'goal_savings_2',
  'goal_rating_b',
  'goal_rating_a',
  'goal_rating_s',
  'goal_equity_500k',
  'goal_equity_1m',
  'goal_trades_50',
  'goal_trades_100',
  'goal_deposits_500k',
  'goal_buy_volume_300k',
  'goal_crypto_1',
  'goal_fx_1',
  'goal_dividend_1',
] as const;

export type ExtendedGoalId = (typeof EXTENDED_GOAL_IDS)[number];

export const METRIC_GOAL_IDS: string[] = [...PROFILE_GOAL_IDS, ...EXTENDED_GOAL_IDS];

export function isMetricGoalId(id: string): boolean {
  return METRIC_GOAL_IDS.includes(id);
}

export type GoalTemplateEntry = {
  id: string;
  title: string;
  subtitle: string;
  preview: string;
};

/** Каталог шаблонов для списка (лупа) и превью. */
export const PROFILE_GOAL_TEMPLATE_LIST: GoalTemplateEntry[] = [
  {
    id: 'goal_capital',
    title: 'Капитал',
    subtitle: 'Целевая сумма портфеля в ₽',
    preview:
      'Прогресс считается по текущей оценке капитала (₽-экв.) в портфеле. Целевое значение задаётся в параметрах чисел. Удобно отслеживать рост к плану на год или крупной покупке.',
  },
  {
    id: 'goal_topup',
    title: 'Пополнения',
    subtitle: 'Сумма завершённых пополнений с карты',
    preview:
      'Учитываются только успешные пополнения брокерского счёта в ₽-эквиваленте. Помогает дисциплине регулярных взносов.',
  },
  {
    id: 'goal_rating',
    title: 'Рейтинг',
    subtitle: 'Очки рейтинга приложения',
    preview:
      'Целевое число очков задаётся в параметрах. Счётчик растёт за активность: портфель, сделки, накопления и т.д.',
  },
  {
    id: 'goal_trades',
    title: 'Сделки',
    subtitle: 'Количество сделок с бумагами',
    preview:
      'Считаются все сделки покупки и продажи инструментов. Подходит для дисциплины «N сделок в квартал».',
  },
  {
    id: 'goal_positions_3',
    title: 'Три инструмента',
    subtitle: 'Не меньше 3 позиций',
    preview:
      'Минимум три разные позиции в портфеле одновременно — простой шаг к диверсификации.',
  },
  {
    id: 'goal_positions_5',
    title: 'Диверсификация',
    subtitle: 'Не меньше 5 позиций',
    preview:
      'Цель — одновременно держать открытыми не менее пяти разных позиций. Снижает концентрацию риска на один тикер.',
  },
  {
    id: 'goal_savings_1',
    title: 'Первый накопительный',
    subtitle: 'Один открытый счёт',
    preview: 'Откройте хотя бы один счёт в разделе «Накопления» — копилка или накопительный.',
  },
  {
    id: 'goal_savings_2',
    title: 'Накопления',
    subtitle: 'Два открытых счёта',
    preview:
      'Откройте и держите активными хотя бы два счёта накоплений в разделе «Накопления» — для разделения целей.',
  },
  {
    id: 'goal_rating_b',
    title: 'Рейтинг B',
    subtitle: '520+ очков',
    preview:
      'Порог ранга B в приложении. Достижение означает устойчивую активность по портфелю и сделкам.',
  },
  {
    id: 'goal_rating_a',
    title: 'Рейтинг A',
    subtitle: '700+ очков',
    preview: 'Порог ранга A: развитый портфель и регулярная активность в симуляторе.',
  },
  {
    id: 'goal_rating_s',
    title: 'Рейтинг S',
    subtitle: '900+ очков',
    preview: 'Высокий уровень очков рейтинга — близко к «легендарному» рангу S.',
  },
  {
    id: 'goal_equity_500k',
    title: 'Капитал 500 тыс. ₽',
    subtitle: 'Оценка портфеля',
    preview: 'Промежуточный рубеж по капиталу в ₽-эквиваленте.',
  },
  {
    id: 'goal_equity_1m',
    title: 'Капитал 1 млн ₽',
    subtitle: 'Оценка портфеля',
    preview:
      'Ориентир по капиталу: один миллион рублей в ₽-эквиваленте по текущим ценам. Подходит как промежуточный веховый рубеж.',
  },
  {
    id: 'goal_trades_50',
    title: '50 сделок',
    subtitle: 'Объём торговли',
    preview:
      'Цель — совершить не менее 50 сделок с бумагами за всё время. Полезно для тренировки дисциплины и сценариев.',
  },
  {
    id: 'goal_trades_100',
    title: '100 сделок',
    subtitle: 'Объём торговли',
    preview: 'Совокупно не менее 100 сделок покупки и продажи инструментов за всё время.',
  },
  {
    id: 'goal_deposits_500k',
    title: 'Пополнения 500 тыс. ₽',
    subtitle: 'Сумма вводов',
    preview:
      'Совокупный объём успешных пополнений с карты от 500 000 ₽. Отличается от цели «Пополнения» с меньшим порогом.',
  },
  {
    id: 'goal_buy_volume_300k',
    title: 'Покупки на 300 тыс. ₽',
    subtitle: 'Совокупный объём покупок',
    preview:
      'Сумма всех покупок бумаг в ₽-эквиваленте (все времён). Учитываются комиссии в стоимости входа.',
  },
  {
    id: 'goal_crypto_1',
    title: 'Первая сделка в крипте',
    subtitle: 'Binance Spot',
    preview: 'Хотя бы одна сделка с криптовалютой в симуляторе.',
  },
  {
    id: 'goal_fx_1',
    title: 'Конвертация валют',
    subtitle: 'Хотя бы одна FX-операция',
    preview: 'Одна успешная конвертация между ₽ и $ по курсу ЦБ в приложении.',
  },
  {
    id: 'goal_dividend_1',
    title: 'Первые выплаты',
    subtitle: 'Дивиденды или купон',
    preview: 'Хотя бы одна выплата дивидендов или купона по бумагам в истории.',
  },
];

export function goalTemplateById(id: string): GoalTemplateEntry | undefined {
  return PROFILE_GOAL_TEMPLATE_LIST.find((x) => x.id === id);
}

/** Строки «параметров» для превью цели (целевые пороги и текущие значения). */
export type GoalPreviewParamRow = { label: string; value: string };

export function getGoalPreviewParameterRows(
  id: string,
  targets: GoalTargets,
  live: ProfileGoal | undefined
): GoalPreviewParamRow[] {
  const t = { ...DEFAULT_GOAL_TARGETS, ...targets };
  const cur = live?.current ?? 0;
  const fmt = (n: number) => Math.round(n).toLocaleString('ru-RU');

  if (id === 'goal_capital') {
    return [
      { label: 'Целевое значение (капитал)', value: `${fmt(t.capitalRub)} ₽` },
      { label: 'Текущая оценка портфеля', value: `${fmt(cur)} ₽` },
      { label: 'Единица', value: '₽' },
      { label: 'Где менять порог', value: 'Меню цели (зажать) → Редактировать' },
    ];
  }
  if (id === 'goal_topup') {
    return [
      { label: 'Целевая сумма пополнений', value: `${fmt(t.topupRub)} ₽` },
      { label: 'Текущая сумма пополнений', value: `${fmt(cur)} ₽` },
      { label: 'Единица', value: '₽' },
      { label: 'Где менять порог', value: 'Меню цели (зажать) → Редактировать' },
    ];
  }
  if (id === 'goal_rating') {
    return [
      { label: 'Целевые очки рейтинга', value: `${fmt(t.ratingScore)} очк.` },
      { label: 'Текущие очки', value: `${fmt(cur)} очк.` },
      { label: 'Единица', value: 'очк.' },
      { label: 'Где менять порог', value: 'Меню цели (зажать) → Редактировать' },
    ];
  }
  if (id === 'goal_trades') {
    return [
      { label: 'Целевое число сделок', value: `${fmt(t.tradesCount)} шт.` },
      { label: 'Текущее число сделок', value: `${fmt(cur)} шт.` },
      { label: 'Единица', value: 'сд.' },
      { label: 'Где менять порог', value: 'Меню цели (зажать) → Редактировать' },
    ];
  }
  if (id === 'goal_positions_3') {
    return [
      { label: 'Порог (фиксирован)', value: '3 позиции одновременно' },
      { label: 'Сейчас открыто позиций', value: `${fmt(cur)} шт.` },
      { label: 'Единица', value: 'шт.' },
    ];
  }
  if (id === 'goal_positions_5') {
    return [
      { label: 'Порог (фиксирован)', value: '5 позиций одновременно' },
      { label: 'Сейчас открыто позиций', value: `${fmt(cur)} шт.` },
      { label: 'Единица', value: 'шт.' },
    ];
  }
  if (id === 'goal_savings_1') {
    return [
      { label: 'Порог (фиксирован)', value: '1 счёт накоплений' },
      { label: 'Сейчас открыто счетов', value: `${fmt(cur)} шт.` },
      { label: 'Единица', value: 'шт.' },
    ];
  }
  if (id === 'goal_savings_2') {
    return [
      { label: 'Порог (фиксирован)', value: '2 счёта накоплений' },
      { label: 'Сейчас открыто счетов', value: `${fmt(cur)} шт.` },
      { label: 'Единица', value: 'шт.' },
    ];
  }
  if (id === 'goal_rating_b') {
    return [
      { label: 'Порог (фиксирован)', value: '520 очков (ранг B)' },
      { label: 'Текущие очки', value: `${fmt(cur)} очк.` },
      { label: 'Единица', value: 'очк.' },
    ];
  }
  if (id === 'goal_rating_a') {
    return [
      { label: 'Порог (фиксирован)', value: '700 очков (ранг A)' },
      { label: 'Текущие очки', value: `${fmt(cur)} очк.` },
      { label: 'Единица', value: 'очк.' },
    ];
  }
  if (id === 'goal_rating_s') {
    return [
      { label: 'Порог (фиксирован)', value: '900 очков (ранг S)' },
      { label: 'Текущие очки', value: `${fmt(cur)} очк.` },
      { label: 'Единица', value: 'очк.' },
    ];
  }
  if (id === 'goal_equity_500k') {
    return [
      { label: 'Порог (фиксирован)', value: `${fmt(500_000)} ₽ капитала` },
      { label: 'Текущая оценка', value: `${fmt(cur)} ₽` },
      { label: 'Единица', value: '₽' },
    ];
  }
  if (id === 'goal_equity_1m') {
    return [
      { label: 'Порог (фиксирован)', value: `${fmt(1_000_000)} ₽ капитала` },
      { label: 'Текущая оценка', value: `${fmt(cur)} ₽` },
      { label: 'Единица', value: '₽' },
    ];
  }
  if (id === 'goal_trades_50') {
    return [
      { label: 'Порог (фиксирован)', value: '50 сделок за всё время' },
      { label: 'Сейчас сделок', value: `${fmt(cur)} шт.` },
      { label: 'Единица', value: 'сд.' },
    ];
  }
  if (id === 'goal_trades_100') {
    return [
      { label: 'Порог (фиксирован)', value: '100 сделок за всё время' },
      { label: 'Сейчас сделок', value: `${fmt(cur)} шт.` },
      { label: 'Единица', value: 'сд.' },
    ];
  }
  if (id === 'goal_deposits_500k') {
    return [
      { label: 'Порог (фиксирован)', value: `${fmt(500_000)} ₽ пополнений` },
      { label: 'Текущая сумма пополнений', value: `${fmt(cur)} ₽` },
      { label: 'Единица', value: '₽' },
    ];
  }
  if (id === 'goal_buy_volume_300k') {
    return [
      { label: 'Порог (фиксирован)', value: `${fmt(300_000)} ₽ объёма покупок` },
      { label: 'Текущий объём покупок', value: `${fmt(cur)} ₽` },
      { label: 'Единица', value: '₽' },
    ];
  }
  if (id === 'goal_crypto_1') {
    return [
      { label: 'Условие', value: 'Хотя бы 1 сделка (крипто)' },
      { label: 'Прогресс', value: cur >= 1 ? 'Выполнено' : 'Ещё нет' },
      { label: 'Единица', value: 'шт.' },
    ];
  }
  if (id === 'goal_fx_1') {
    return [
      { label: 'Условие', value: 'Хотя бы 1 конвертация ₽ ↔ $' },
      { label: 'Прогресс', value: cur >= 1 ? 'Выполнено' : 'Ещё нет' },
      { label: 'Единица', value: 'шт.' },
    ];
  }
  if (id === 'goal_dividend_1') {
    return [
      { label: 'Условие', value: 'Хотя бы 1 выплата' },
      { label: 'Прогресс', value: cur >= 1 ? 'Выполнено' : 'Ещё нет' },
      { label: 'Единица', value: 'шт.' },
    ];
  }
  return [];
}

/** Подсказка, как перенести логику цели в «свою» цель. */
export function getGoalPreviewAnalogForCustom(id: string): string | null {
  const map: Record<string, string> = {
    goal_capital:
      'Своя цель: в поле «Цель» укажите желаемую сумму в ₽, единица «₽». «Текущее» — ваш старт или прогресс по правилу, которое вы отслеживаете сами.',
    goal_topup:
      'Своя цель: «Цель» — сколько ₽ планируете ввести; единица «₽». «Текущее» — сколько уже ввели (по вашим данным).',
    goal_rating:
      'Своя цель: «Цель» — желаемые очки; единица «очк.». «Текущее» — текущий зачёт по вашей шкале.',
    goal_trades:
      'Своя цель: «Цель» — число сделок; единица «сд.» или «шт.». «Текущее» — сколько сделок уже учитываете.',
    goal_positions_3:
      'Своя цель: «Цель» — 3, единица «шт.» — если считаете число одновременных направлений в портфеле.',
    goal_positions_5:
      'Своя цель: «Цель» — 5, единица «шт.» (например, число позиций/направлений, которые держите одновременно).',
    goal_savings_1:
      'Своя цель: «Цель» — 1, единица «шт.» — например один отдельный «конверт» или счёт под цель.',
    goal_savings_2:
      'Своя цель: «Цель» — 2, единица «шт.» (например, отдельные «копилки» или счета под разные задачи).',
    goal_rating_b:
      'Своя цель: «Цель» — 520 (или ваш порог), единица «очк.» — если ведёте свою шкалу активности.',
    goal_rating_a:
      'Своя цель: «Цель» — 700, единица «очк.» — если фиксируете порог «уровня A» вручную.',
    goal_rating_s:
      'Своя цель: «Цель» — 900, единица «очк.» — для долгосрочного челленджа по активности.',
    goal_equity_500k:
      'Своя цель: «Цель» — 500 000, единица «₽» — промежуточный рубеж капитала.',
    goal_equity_1m:
      'Своя цель: «Цель» — 1 000 000, единица «₽» — копия логики «миллиона на портфеле».',
    goal_trades_50:
      'Своя цель: «Цель» — 50, единица «сд.» — если считаете сделки вручную.',
    goal_trades_100:
      'Своя цель: «Цель» — 100, единица «сд.» — для долгой серии сделок.',
    goal_deposits_500k:
      'Своя цель: «Цель» — 500 000, единица «₽» — если отслеживаете ввод средств по своей методике.',
    goal_buy_volume_300k:
      'Своя цель: «Цель» — 300 000, единица «₽» — если ведёте суммарный объём покупок самостоятельно.',
    goal_crypto_1:
      'Своя цель: отметьте факт «была сделка на крипторынке» единицей «шт.» (0/1).',
    goal_fx_1:
      'Своя цель: единоразовая отметка конвертации валют — «Цель» 1, «Текущее» 0 или 1.',
    goal_dividend_1:
      'Своя цель: отметьте первую выплату — «Цель» 1, единица «шт.».',
  };
  return map[id] ?? null;
}

export type UserCustomGoal = {
  id: string;
  title: string;
  detail: string;
  target: number;
  current: number;
  unit: string;
  createdAt: number;
};

export function newCustomGoalId(): string {
  return `custom_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function mapCustomGoalToProfile(c: UserCustomGoal): ProfileGoal {
  return {
    id: c.id,
    title: c.title,
    current: Math.max(0, c.current),
    target: Math.max(1, c.target),
    unit: c.unit,
    hint: c.detail.trim() ? c.detail : 'Своя цель',
  };
}

export function buildGoalSortOrder(customIds: string[]): string[] {
  return [...METRIC_GOAL_IDS, ...customIds];
}

export function sortProfileGoalsForDisplay(
  goals: ProfileGoal[],
  mainGoalId: string | null,
  favoriteIds: string[],
  sortOrder: string[]
): ProfileGoal[] {
  const favSet = new Set(favoriteIds);
  const rank = (id: string) => {
    const i = sortOrder.indexOf(id);
    if (i >= 0) return i;
    return 10000;
  };
  return [...goals].sort((a, b) => {
    if (mainGoalId && a.id === mainGoalId) return -1;
    if (mainGoalId && b.id === mainGoalId) return 1;
    const af = favSet.has(a.id) ? 1 : 0;
    const bf = favSet.has(b.id) ? 1 : 0;
    if (af !== bf) return bf - af;
    return rank(a.id) - rank(b.id);
  });
}

export type ProfileActivity = {
  id: string;
  icon: string;
  title: string;
  subtitle: string;
  at: string;
  kind: 'cash' | 'trade' | 'fx' | 'dividend';
};

export type GoalTargets = {
  capitalRub: number;
  topupRub: number;
  ratingScore: number;
  tradesCount: number;
};

export const DEFAULT_GOAL_TARGETS: GoalTargets = {
  capitalRub: 500_000,
  topupRub: 100_000,
  ratingScore: 700,
  tradesCount: 20,
};

export function buildProfileGoals(input: {
  totalEquityRub: number;
  transactions: Transaction[];
  userScore: number;
  usdRub: number | null;
  targets?: Partial<GoalTargets>;
}): ProfileGoal[] {
  const depRub = totalCompletedDepositsRub(input.transactions, input.usdRub ?? 90);
  const targets = { ...DEFAULT_GOAL_TARGETS, ...(input.targets ?? {}) };
  return [
    {
      id: 'goal_capital',
      title: `Капитал ${Math.round(targets.capitalRub).toLocaleString('ru-RU')} ₽`,
      current: Math.max(0, input.totalEquityRub),
      target: Math.max(1, targets.capitalRub),
      unit: '₽',
      hint: 'Рост капитала по текущей оценке портфеля',
    },
    {
      id: 'goal_topup',
      title: `Пополнить на ${Math.round(targets.topupRub).toLocaleString('ru-RU')} ₽`,
      current: Math.max(0, depRub),
      target: Math.max(1, targets.topupRub),
      unit: '₽',
      hint: 'Сумма завершённых пополнений',
    },
    {
      id: 'goal_rating',
      title: 'Достичь рейтинга A',
      current: Math.max(0, input.userScore),
      target: Math.max(1, targets.ratingScore),
      unit: 'очк.',
      hint: 'Ранг A начинается с 700 очков',
    },
    {
      id: 'goal_trades',
      title: `Сделать ${Math.round(targets.tradesCount).toLocaleString('ru-RU')} сделок`,
      current: input.transactions.filter((t) => isStockTransaction(t)).length,
      target: Math.max(1, targets.tradesCount),
      unit: 'сд.',
      hint: 'Учитываются сделки покупки и продажи',
    },
  ];
}

export function buildExtendedMetricGoals(input: {
  transactions: Transaction[];
  holdingsCount: number;
  openSavingsCount: number;
  userScore: number;
  totalEquityRub: number;
  usdRub: number | null;
}): ProfileGoal[] {
  const rate = input.usdRub ?? 90;
  const tx = input.transactions;
  const trades = tx.filter((t) => isStockTransaction(t)).length;
  const depRub = totalCompletedDepositsRub(tx, rate);
  const buyVolRub = totalStockBuyVolumeRub(tx, rate);
  const hasCrypto = tx.some((t) => isStockTransaction(t) && t.market === 'crypto');
  const hasFx = tx.some((t) => isFxConversionTransaction(t));
  const hasDividend = tx.some((t) => isDividendTransaction(t));
  const score = Math.max(0, input.userScore);
  const equity = Math.max(0, input.totalEquityRub);
  const yesNo = (ok: boolean) => (ok ? 1 : 0);

  return [
    {
      id: 'goal_positions_3',
      title: '3+ позиций в портфеле',
      current: input.holdingsCount,
      target: 3,
      unit: 'шт.',
      hint: 'Одновременно открытых позиций',
    },
    {
      id: 'goal_positions_5',
      title: '5+ позиций в портфеле',
      current: input.holdingsCount,
      target: 5,
      unit: 'шт.',
      hint: 'Одновременно открытых позиций',
    },
    {
      id: 'goal_savings_1',
      title: 'Счёт накоплений открыт',
      current: input.openSavingsCount >= 1 ? 1 : 0,
      target: 1,
      unit: 'шт.',
      hint: 'Раздел «Накопления»',
    },
    {
      id: 'goal_savings_2',
      title: '2+ счёта накоплений',
      current: input.openSavingsCount,
      target: 2,
      unit: 'шт.',
      hint: 'Открытых счетов в разделе «Накопления»',
    },
    {
      id: 'goal_rating_b',
      title: 'Рейтинг B (520+)',
      current: score,
      target: 520,
      unit: 'очк.',
      hint: 'Порог ранга B',
    },
    {
      id: 'goal_rating_a',
      title: 'Рейтинг A (700+)',
      current: score,
      target: 700,
      unit: 'очк.',
      hint: 'Порог ранга A',
    },
    {
      id: 'goal_rating_s',
      title: 'Рейтинг S (900+)',
      current: score,
      target: 900,
      unit: 'очк.',
      hint: 'Порог ранга S',
    },
    {
      id: 'goal_equity_500k',
      title: 'Капитал 500 000 ₽',
      current: equity,
      target: 500_000,
      unit: '₽',
      hint: 'Оценка портфеля по рынку',
    },
    {
      id: 'goal_equity_1m',
      title: 'Капитал 1 000 000 ₽',
      current: equity,
      target: 1_000_000,
      unit: '₽',
      hint: 'Оценка портфеля по рынку',
    },
    {
      id: 'goal_trades_50',
      title: '50 сделок с бумагами',
      current: trades,
      target: 50,
      unit: 'сд.',
      hint: 'Покупки и продажи',
    },
    {
      id: 'goal_trades_100',
      title: '100 сделок с бумагами',
      current: trades,
      target: 100,
      unit: 'сд.',
      hint: 'Покупки и продажи',
    },
    {
      id: 'goal_deposits_500k',
      title: 'Пополнения 500 000 ₽',
      current: Math.max(0, depRub),
      target: 500_000,
      unit: '₽',
      hint: 'Сумма завершённых пополнений',
    },
    {
      id: 'goal_buy_volume_300k',
      title: 'Покупки на 300 000 ₽ (объём)',
      current: buyVolRub,
      target: 300_000,
      unit: '₽',
      hint: 'Совокупный объём покупок бумаг, ₽-экв.',
    },
    {
      id: 'goal_crypto_1',
      title: 'Первая сделка: крипто',
      current: yesNo(hasCrypto),
      target: 1,
      unit: 'шт.',
      hint: 'Хотя бы одна сделка на рынке crypto',
    },
    {
      id: 'goal_fx_1',
      title: 'Первая конвертация ₽ ↔ $',
      current: yesNo(hasFx),
      target: 1,
      unit: 'шт.',
      hint: 'Конвертация по курсу ЦБ в приложении',
    },
    {
      id: 'goal_dividend_1',
      title: 'Первая выплата (див./купон)',
      current: yesNo(hasDividend),
      target: 1,
      unit: 'шт.',
      hint: 'Зачисление дивидендов или купона',
    },
  ];
}

function formatTime(atIso: string): string {
  const ms = Date.parse(atIso);
  if (!Number.isFinite(ms)) return atIso;
  return new Date(ms).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function buildProfileActivities(
  transactions: Transaction[],
  limit = 10,
  kind: 'all' | 'cash' | 'trade' | 'fx' | 'dividend' = 'all'
): ProfileActivity[] {
  const out: ProfileActivity[] = [];
  for (const t of transactions) {
    if (out.length >= limit) break;
    if (isCashTransaction(t)) {
      if (!(kind === 'all' || kind === 'cash')) continue;
      const opTitle = t.op === 'deposit' ? 'Пополнение счёта' : 'Вывод средств';
      const sign = t.op === 'deposit' ? '+' : '-';
      const ccy = t.currency === 'RUB' ? '₽' : '$';
      out.push({
        id: t.id,
        icon: t.op === 'deposit' ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline',
        title: opTitle,
        subtitle: `${sign}${t.amount.toLocaleString('ru-RU')} ${ccy} • ${t.status}`,
        at: formatTime(t.at),
        kind: 'cash',
      });
      continue;
    }
    if (isFxConversionTransaction(t)) {
      if (!(kind === 'all' || kind === 'fx')) continue;
      out.push({
        id: t.id,
        icon: 'swap-horizontal-outline',
        title: t.direction === 'rub_to_usd' ? 'Конвертация ₽ → $' : 'Конвертация $ → ₽',
        subtitle: `Курс ${t.rate.toLocaleString('ru-RU')} ₽`,
        at: formatTime(t.at),
        kind: 'fx',
      });
      continue;
    }
    if (isDividendTransaction(t)) {
      if (!(kind === 'all' || kind === 'dividend')) continue;
      out.push({
        id: t.id,
        icon: 'cash-outline',
        title: 'Выплата дивидендов/купона',
        subtitle: `${t.displaySymbol} • ${t.amount.toLocaleString('ru-RU')} ${t.settlement === 'RUB' ? '₽' : '$'}`,
        at: formatTime(t.at),
        kind: 'dividend',
      });
      continue;
    }
    if (!(kind === 'all' || kind === 'trade')) continue;
    const side = t.side === 'buy' ? 'Покупка' : 'Продажа';
    out.push({
      id: t.id,
      icon: t.side === 'buy' ? 'trending-up-outline' : 'trending-down-outline',
      title: `${side} ${t.displaySymbol}`,
      subtitle: `${t.quantity.toLocaleString('ru-RU')} шт. • ${t.market.toUpperCase()}`,
      at: formatTime(t.at),
      kind: 'trade',
    });
  }
  return out;
}

