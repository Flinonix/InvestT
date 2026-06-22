import type { Market, StockTransaction, Transaction } from '../types';
import {
  isCashTransaction,
  isDividendTransaction,
  isFxConversionTransaction,
  isStockTransaction,
} from '../types';
import { roundMoney } from './format';

const INVEST_RUB_TARGET = 100_000;
const TOPUP_RUB_TARGET = 100_000;

function buyCost(st: StockTransaction): number {
  return Math.max(0, st.grossSettlement + st.commission);
}

/** Сумма покупок бумаг в эквиваленте ₽ */
export function totalStockBuyVolumeRub(transactions: Transaction[], usdRub: number): number {
  const rate = usdRub > 0 && Number.isFinite(usdRub) ? usdRub : 90;
  let sum = 0;
  for (const t of transactions) {
    if (!isStockTransaction(t) || t.side !== 'buy') continue;
    const c = buyCost(t);
    if (t.settlement === 'RUB') sum += c;
    else sum += c * rate;
  }
  return roundMoney(sum, 2);
}

/** Пополнения на брокерский счёт (карта), только завершённые, в ₽ */
export function totalCompletedDepositsRub(transactions: Transaction[], usdRub: number): number {
  const rate = usdRub > 0 && Number.isFinite(usdRub) ? usdRub : 90;
  let sum = 0;
  for (const t of transactions) {
    if (!isCashTransaction(t)) continue;
    if (t.op !== 'deposit') continue;
    if (t.status !== 'completed') continue;
    if (t.currency === 'RUB') sum += t.amount;
    else sum += t.amount * rate;
  }
  return roundMoney(sum, 2);
}

/** Сумма комиссий по сделкам с бумагами, ₽-экв. */
function totalStockCommissionRub(transactions: Transaction[], usdRub: number): number {
  const rate = usdRub > 0 && Number.isFinite(usdRub) ? usdRub : 90;
  let sum = 0;
  for (const t of transactions) {
    if (!isStockTransaction(t)) continue;
    sum += t.settlement === 'RUB' ? t.commission : t.commission * rate;
  }
  return roundMoney(sum, 2);
}

function hasCompletedDeposit(transactions: Transaction[]): boolean {
  return transactions.some(
    (t) => isCashTransaction(t) && t.op === 'deposit' && t.status === 'completed'
  );
}

function hasCompletedWithdraw(transactions: Transaction[]): boolean {
  return transactions.some(
    (t) => isCashTransaction(t) && t.op === 'withdraw' && t.status === 'completed'
  );
}

function countStockTradesOnMarket(transactions: Transaction[], market: Market): number {
  let n = 0;
  for (const t of transactions) {
    if (isStockTransaction(t) && t.market === market) n++;
  }
  return n;
}

function stockTradeOnMarket(transactions: Transaction[], market: Market): boolean {
  return transactions.some((t) => isStockTransaction(t) && t.market === market);
}

export type AchievementTier = 'platinum' | 'gold' | 'silver' | 'bronze' | 'blue' | 'diamond';

export type AchievementDef = {
  id: string;
  title: string;
  description: string;
  tier: AchievementTier;
  /** Ionicons glyph name */
  icon: string;
  earned: boolean;
  /** 0..1 для полоски */
  progress: number;
  progressHint: string;
};

export function buildAchievements(input: {
  transactions: Transaction[];
  holdingsCount: number;
  openSavingsCount: number;
  userScore: number;
  usdRub: number | null;
  hasProfilePhoto?: boolean;
  identityVerified?: boolean;
  totalEquityRub?: number;
  /** Число разных сегментов рынка в портфеле (MOEX, crypto, …) */
  distinctMarketCount?: number;
}): AchievementDef[] {
  const rate = input.usdRub ?? 90;
  const buyRub = totalStockBuyVolumeRub(input.transactions, rate);
  const depRub = totalCompletedDepositsRub(input.transactions, rate);
  const hasAnyBuy = input.transactions.some((t) => isStockTransaction(t) && t.side === 'buy');
  const equityRub = Math.max(0, input.totalEquityRub ?? 0);
  const distinctM = Math.max(0, input.distinctMarketCount ?? 0);
  const stockTrades = input.transactions.filter((t) => isStockTransaction(t)).length;
  const hasSell = input.transactions.some((t) => isStockTransaction(t) && t.side === 'sell');
  const EQUITY_1M = 1_000_000;
  const TRADES_TARGET = 20;
  const TRADES_50_TARGET = 50;
  const TRADES_100_TARGET = 100;
  const commissionRub = totalStockCommissionRub(input.transactions, rate);
  const moexTrades = countStockTradesOnMarket(input.transactions, 'moex');

  const score = input.userScore;

  const list: AchievementDef[] = [
    {
      id: 'first_deposit',
      title: 'Первое пополнение',
      description: 'Зачислите средства на брокерский счёт с карты (завершённое пополнение).',
      tier: 'bronze',
      icon: 'card-outline',
      earned: hasCompletedDeposit(input.transactions),
      progress: hasCompletedDeposit(input.transactions) ? 1 : 0,
      progressHint: hasCompletedDeposit(input.transactions) ? 'Готово' : '«Финансы» → «Кошелёк» → пополнение',
    },
    {
      id: 'first_buy',
      title: 'Первый шаг',
      description: 'Совершите первую покупку бумаг на бирже.',
      tier: 'bronze',
      icon: 'cart-outline',
      earned: hasAnyBuy,
      progress: hasAnyBuy ? 1 : 0,
      progressHint: hasAnyBuy ? 'Готово' : 'Сделайте покупку в разделе «Рынок»',
    },
    {
      id: 'first_sell',
      title: 'Фиксация',
      description: 'Совершите первую продажу бумаг (зафиксируйте результат).',
      tier: 'bronze',
      icon: 'exit-outline',
      earned: hasSell,
      progress: hasSell ? 1 : 0,
      progressHint: hasSell ? 'Готово' : 'Продайте позицию в портфеле',
    },
    {
      id: 'invest_100k',
      title: 'Сотня на бирже',
      description: `Наберите совокупный объём покупок бумаг от ${INVEST_RUB_TARGET.toLocaleString('ru-RU')} ₽ (все сделки за всё время).`,
      tier: 'gold',
      icon: 'trending-up',
      earned: buyRub >= INVEST_RUB_TARGET,
      progress: Math.min(1, buyRub / INVEST_RUB_TARGET),
      progressHint: `${Math.min(buyRub, INVEST_RUB_TARGET).toLocaleString('ru-RU', { maximumFractionDigits: 0 })} / ${INVEST_RUB_TARGET.toLocaleString('ru-RU')} ₽`,
    },
    {
      id: 'topup_100k',
      title: 'Поток капитала',
      description: `Пополните брокерский счёт с карты на сумму от ${TOPUP_RUB_TARGET.toLocaleString('ru-RU')} ₽.`,
      tier: 'silver',
      icon: 'wallet-outline',
      earned: depRub >= TOPUP_RUB_TARGET,
      progress: Math.min(1, depRub / TOPUP_RUB_TARGET),
      progressHint: `${Math.min(depRub, TOPUP_RUB_TARGET).toLocaleString('ru-RU', { maximumFractionDigits: 0 })} / ${TOPUP_RUB_TARGET.toLocaleString('ru-RU')} ₽`,
    },
    {
      id: 'trades_20',
      title: 'Марафон сделок',
      description: `Совершите не менее ${TRADES_TARGET} сделок с бумагами и криптой (покупки и продажи, за всё время).`,
      tier: 'silver',
      icon: 'pulse-outline',
      earned: stockTrades >= TRADES_TARGET,
      progress: Math.min(1, stockTrades / TRADES_TARGET),
      progressHint: `${Math.min(stockTrades, TRADES_TARGET)} / ${TRADES_TARGET} сделок`,
    },
    {
      id: 'trades_50',
      title: 'Полсотни сделок',
      description: `Не менее ${TRADES_50_TARGET} сделок с бумагами и криптой за всё время.`,
      tier: 'gold',
      icon: 'analytics-outline',
      earned: stockTrades >= TRADES_50_TARGET,
      progress: Math.min(1, stockTrades / TRADES_50_TARGET),
      progressHint: `${Math.min(stockTrades, TRADES_50_TARGET)} / ${TRADES_50_TARGET} сделок`,
    },
    {
      id: 'trades_100',
      title: 'Сотня на счёте',
      description: `Не менее ${TRADES_100_TARGET} сделок с бумагами и криптой за всё время.`,
      tier: 'platinum',
      icon: 'speedometer-outline',
      earned: stockTrades >= TRADES_100_TARGET,
      progress: Math.min(1, stockTrades / TRADES_100_TARGET),
      progressHint: `${Math.min(stockTrades, TRADES_100_TARGET)} / ${TRADES_100_TARGET} сделок`,
    },
    {
      id: 'rating_c',
      title: 'Уверенный старт',
      description: 'Достигните рейтинга не ниже C (340+ очков).',
      tier: 'bronze',
      icon: 'shield-outline',
      earned: score >= 340,
      progress: Math.min(1, score / 340),
      progressHint: `${score} / 340 очков`,
    },
    {
      id: 'rating_b',
      title: 'В ритме рынка',
      description: 'Достигните рейтинга не ниже B (520+ очков).',
      tier: 'silver',
      icon: 'star-half-outline',
      earned: score >= 520,
      progress: Math.min(1, score / 520),
      progressHint: `${score} / 520 очков`,
    },
    {
      id: 'rating_a',
      title: 'Мастер портфеля',
      description: 'Достигните рейтинга не ниже A (700+ очков).',
      tier: 'gold',
      icon: 'star-outline',
      earned: score >= 700,
      progress: Math.min(1, score / 700),
      progressHint: `${score} / 700 очков`,
    },
    {
      id: 'rating_s',
      title: 'Легенда рейтинга',
      description: 'Достигните ранга S (900+ очков).',
      tier: 'platinum',
      icon: 'trophy',
      earned: score >= 900,
      progress: Math.min(1, score / 900),
      progressHint: `${score} / 900 очков`,
    },
    {
      id: 'rating_s_plus',
      title: 'Высший пилотаж',
      description: 'Достигните ранга S+ (930+ очков).',
      tier: 'diamond',
      icon: 'rocket-outline',
      earned: score >= 930,
      progress: Math.min(1, score / 930),
      progressHint: `${score} / 930 очков`,
    },
    {
      id: 'rating_s_plus2',
      title: 'Абсолют',
      description: 'Достигните ранга S++ (1000+ очков).',
      tier: 'diamond',
      icon: 'planet-outline',
      earned: score >= 1000,
      progress: Math.min(1, score / 1000),
      progressHint: `${score} / 1000 очков`,
    },
    {
      id: 'rating_s_plus3',
      title: 'Вне шкалы',
      description: 'Достигните ранга S+++ (1050+ очков).',
      tier: 'diamond',
      icon: 'infinite-outline',
      earned: score >= 1050,
      progress: Math.min(1, score / 1050),
      progressHint: `${score} / 1050 очков`,
    },
    {
      id: 'diversified',
      title: 'Диверсифант',
      description: 'Держите одновременно не менее 5 позиций в портфеле.',
      tier: 'blue',
      icon: 'pie-chart-outline',
      earned: input.holdingsCount >= 5,
      progress: Math.min(1, input.holdingsCount / 5),
      progressHint: `${input.holdingsCount} / 5 позиций`,
    },
    {
      id: 'holdings_10',
      title: 'Широкая линия',
      description: 'Не менее 10 открытых позиций в портфеле одновременно.',
      tier: 'gold',
      icon: 'grid-outline',
      earned: input.holdingsCount >= 10,
      progress: Math.min(1, input.holdingsCount / 10),
      progressHint: `${input.holdingsCount} / 10 позиций`,
    },
    {
      id: 'two_markets',
      title: 'Два рынка',
      description: 'Держите позиции минимум в двух разных сегментах (например, РФ и криптовалюта).',
      tier: 'silver',
      icon: 'globe-outline',
      earned: distinctM >= 2,
      progress: Math.min(1, distinctM / 2),
      progressHint: `${distinctM} / 2 сегмента`,
    },
    {
      id: 'three_markets',
      title: 'Три фронта',
      description: 'Позиции минимум в трёх разных сегментах рынка одновременно.',
      tier: 'gold',
      icon: 'earth-outline',
      earned: distinctM >= 3,
      progress: Math.min(1, distinctM / 3),
      progressHint: `${distinctM} / 3 сегмента`,
    },
    {
      id: 'four_markets',
      title: 'Мировой портфель',
      description: 'Позиции минимум в четырёх разных сегментах рынка одновременно.',
      tier: 'platinum',
      icon: 'compass-outline',
      earned: distinctM >= 4,
      progress: Math.min(1, distinctM / 4),
      progressHint: `${distinctM} / 4 сегмента`,
    },
    {
      id: 'saver',
      title: 'Накопитель',
      description: 'Откройте хотя бы один счёт накоплений.',
      tier: 'blue',
      icon: 'layers-outline',
      earned: input.openSavingsCount >= 1,
      progress: input.openSavingsCount >= 1 ? 1 : 0,
      progressHint: input.openSavingsCount >= 1 ? 'Готово' : 'Раздел «Накопления»',
    },
    {
      id: 'savings_duo',
      title: 'Двойной запас',
      description: 'Держите одновременно открытыми два счёта накоплений (копилки и/или накопительные).',
      tier: 'gold',
      icon: 'albums-outline',
      earned: input.openSavingsCount >= 2,
      progress: Math.min(1, input.openSavingsCount / 2),
      progressHint: `${input.openSavingsCount} / 2 счёта`,
    },
    {
      id: 'identity_verified',
      title: 'Проверенный инвестор',
      description: 'Пройдите верификацию профиля (паспортные данные).',
      tier: 'silver',
      icon: 'shield-checkmark-outline',
      earned: !!input.identityVerified,
      progress: input.identityVerified ? 1 : 0,
      progressHint: input.identityVerified ? 'Готово' : 'Откройте профиль и пройдите верификацию',
    },
    {
      id: 'profile_photo',
      title: 'Лицо профиля',
      description: 'Загрузите фото профиля.',
      tier: 'blue',
      icon: 'camera-outline',
      earned: !!input.hasProfilePhoto,
      progress: input.hasProfilePhoto ? 1 : 0,
      progressHint: input.hasProfilePhoto ? 'Готово' : 'Нажмите на аватар и загрузите фото',
    },
    {
      id: 'equity_500k',
      title: 'Полмиллиона',
      description: 'Совокупный капитал портфеля от 500 000 ₽.',
      tier: 'silver',
      icon: 'cash-outline',
      earned: equityRub >= 500_000,
      progress: Math.min(1, equityRub / 500_000),
      progressHint: `${Math.min(equityRub, 500_000).toLocaleString('ru-RU', { maximumFractionDigits: 0 })} / 500 000 ₽`,
    },
    {
      id: 'equity_1m',
      title: 'Миллион на счету',
      description: `Совокупный капитал портфеля от ${EQUITY_1M.toLocaleString('ru-RU')} ₽.`,
      tier: 'gold',
      icon: 'diamond-outline',
      earned: equityRub >= EQUITY_1M,
      progress: Math.min(1, equityRub / EQUITY_1M),
      progressHint: `${Math.min(equityRub, EQUITY_1M).toLocaleString('ru-RU', { maximumFractionDigits: 0 })} / ${EQUITY_1M.toLocaleString('ru-RU')} ₽`,
    },
    {
      id: 'equity_5m',
      title: 'Пятёрка миллионов',
      description: 'Совокупный капитал портфеля от 5 000 000 ₽.',
      tier: 'platinum',
      icon: 'ribbon-outline',
      earned: equityRub >= 5_000_000,
      progress: Math.min(1, equityRub / 5_000_000),
      progressHint: `${Math.min(equityRub, 5_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 0 })} / 5 000 000 ₽`,
    },
    {
      id: 'night_owl',
      title: 'Ночная сессия',
      description: 'Совершите хотя бы одну сделку с криптовалютой (рынок Binance Spot).',
      tier: 'blue',
      icon: 'moon-outline',
      earned: input.transactions.some(
        (t) => isStockTransaction(t) && t.market === 'crypto'
      ),
      progress: input.transactions.some((t) => isStockTransaction(t) && t.market === 'crypto') ? 1 : 0,
      progressHint: 'Рынок → криптовалюта',
    },
    {
      id: 'moex_regular',
      title: 'Зал MOEX',
      description: 'Не менее 10 сделок на российском рынке акций (MOEX).',
      tier: 'silver',
      icon: 'business-outline',
      earned: moexTrades >= 10,
      progress: Math.min(1, moexTrades / 10),
      progressHint: `${Math.min(moexTrades, 10)} / 10 сделок`,
    },
    {
      id: 'bonds_first',
      title: 'Доход облигаций',
      description: 'Совершите сделку на рынке облигаций (TQOB).',
      tier: 'silver',
      icon: 'document-text-outline',
      earned: stockTradeOnMarket(input.transactions, 'bonds'),
      progress: stockTradeOnMarket(input.transactions, 'bonds') ? 1 : 0,
      progressHint: 'Рынок → облигации',
    },
    {
      id: 'futures_first',
      title: 'Плечо и риск',
      description: 'Совершите сделку на рынке фьючерсов (FORTS).',
      tier: 'gold',
      icon: 'flash-outline',
      earned: stockTradeOnMarket(input.transactions, 'futures'),
      progress: stockTradeOnMarket(input.transactions, 'futures') ? 1 : 0,
      progressHint: 'Рынок → фьючерсы',
    },
    {
      id: 'funds_first',
      title: 'В фонды',
      description: 'Совершите сделку с ETF или БПИФ (TQTF).',
      tier: 'silver',
      icon: 'file-tray-stacked-outline',
      earned: stockTradeOnMarket(input.transactions, 'funds'),
      progress: stockTradeOnMarket(input.transactions, 'funds') ? 1 : 0,
      progressHint: 'Рынок → фонды',
    },
    {
      id: 'global_first',
      title: 'За океаном',
      description: 'Совершите сделку на мировом рынке (акции вне РФ).',
      tier: 'silver',
      icon: 'airplane-outline',
      earned: stockTradeOnMarket(input.transactions, 'global'),
      progress: stockTradeOnMarket(input.transactions, 'global') ? 1 : 0,
      progressHint: 'Рынок → мир',
    },
    {
      id: 'metals_first',
      title: 'Металл в портфеле',
      description: 'Совершите сделку на рынке металлов (MOEX).',
      tier: 'gold',
      icon: 'color-wand-outline',
      earned: stockTradeOnMarket(input.transactions, 'metals'),
      progress: stockTradeOnMarket(input.transactions, 'metals') ? 1 : 0,
      progressHint: 'Рынок → металлы',
    },
    {
      id: 'dividend_flow',
      title: 'Денежный поток',
      description: 'Получите дивиденд или купон по бумаге (зачисление в портфель).',
      tier: 'silver',
      icon: 'gift-outline',
      earned: input.transactions.some(isDividendTransaction),
      progress: input.transactions.some(isDividendTransaction) ? 1 : 0,
      progressHint: 'Дивиденды начисляются по расписанию эмитента',
    },
    {
      id: 'fx_converter',
      title: 'Конвертер',
      description: 'Совершите конвертацию между ₽ и $ на брокерских счетах.',
      tier: 'blue',
      icon: 'swap-horizontal-outline',
      earned: input.transactions.some(isFxConversionTransaction),
      progress: input.transactions.some(isFxConversionTransaction) ? 1 : 0,
      progressHint: '«Финансы» → «Кошелёк» → конвертация валют',
    },
    {
      id: 'withdraw_done',
      title: 'Вывод средств',
      description: 'Оформите успешный вывод средств с брокерского счёта на карту.',
      tier: 'silver',
      icon: 'arrow-down-circle-outline',
      earned: hasCompletedWithdraw(input.transactions),
      progress: hasCompletedWithdraw(input.transactions) ? 1 : 0,
      progressHint: hasCompletedWithdraw(input.transactions) ? 'Готово' : '«Финансы» → «Кошелёк» → вывод',
    },
    {
      id: 'commission_club',
      title: 'Клуб комиссий',
      description: 'Совокупные комиссии по сделкам с бумагами свыше 5 000 ₽ (все время).',
      tier: 'blue',
      icon: 'receipt-outline',
      earned: commissionRub >= 5000,
      progress: Math.min(1, commissionRub / 5000),
      progressHint: `${Math.min(commissionRub, 5000).toLocaleString('ru-RU', { maximumFractionDigits: 0 })} / 5 000 ₽`,
    },
    {
      id: 'warren_buffett_50m',
      title: 'Новый Уоррен Баффет',
      description: 'Достигните капитала 50 000 000 ₽.',
      tier: 'diamond',
      icon: 'person-outline',
      earned: equityRub >= 50_000_000,
      progress: Math.min(1, equityRub / 50_000_000),
      progressHint: `${Math.min(equityRub, 50_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 0 })} / 50 000 000 ₽`,
    },
  ];

  return list;
}
