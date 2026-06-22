import type { CardBrand } from './payment';

export type Market = 'moex' | 'crypto' | 'global' | 'bonds' | 'futures' | 'funds' | 'metals';

export type DisplayCurrency = 'RUB' | 'USD';

export interface Instrument {
  symbol: string;
  displaySymbol: string;
  market: Market;
  name: string;
  /** Цена в валюте инструмента: RUB для MOEX, USD (USDT) для crypto/global */
  currency: 'RUB' | 'USD';
  priceSource: string;
}

export interface Holding {
  /** Уникальный ключ: market:symbol */
  key: string;
  symbol: string;
  displaySymbol: string;
  market: Market;
  name: string;
  quantity: number;
  /** Средняя цена входа в валюте инструмента (RUB или USD) */
  avgCost: number;
  settlement: 'RUB' | 'USD';
}

export type TradeSide = 'buy' | 'sell';

/** Сделка с бумагами / криптовалютой */
export interface StockTransaction {
  id: string;
  at: string;
  side: TradeSide;
  symbol: string;
  displaySymbol: string;
  market: Market;
  quantity: number;
  /** Цена исполнения (снимок) в валюте инструмента */
  executedPrice: number;
  /** Сумма сделки в валюте расчёта (до комиссии) */
  grossSettlement: number;
  commission: number;
  settlement: 'RUB' | 'USD';
  /** Контрагент по сделке (другой пользователь) */
  counterpartyUserId?: string;
}

/** Конвертация между рублёвым и долларовым счётами (по курсу ЦБ, с спредом) */
export interface FxConversionTransaction {
  id: string;
  at: string;
  kind: 'fx';
  direction: 'rub_to_usd' | 'usd_to_rub';
  /** Сторона в ₽ (потрачено при покупке USD или получено при продаже USD) */
  rubLeg: number;
  /** Сторона в $ (получено при покупке USD или потрачено при продаже USD) */
  usdLeg: number;
  /** Курс ЦБ ₽ за 1 USD на момент операции */
  rate: number;
}

/** Пополнение / вывод через привязанную карту */
export interface CashTransaction {
  id: string;
  at: string;
  op: 'deposit' | 'withdraw';
  status: 'pending' | 'completed' | 'failed' | 'cancelled';
  cardId: string;
  cardBrand: CardBrand;
  cardLast4: string;
  currency: 'RUB' | 'USD';
  /** Сумма операции (как ввёл пользователь) */
  amount: number;
  /** Комиссия (снимается с брокерского счёта при выводе; с пополнения — до зачисления) */
  commission?: number;
  /** Для вывода в ожидании: ориентировочное время завершения */
  processEndsAt?: string;
  /** Длительность задержки вывода (для прогресс-бара) */
  durationMs?: number;
  completedAt?: string;
  /** Для вывода на кошелёк: с какого брокерского счёта списать (по умолчанию — долларовый) */
  brokerLeg?: 'usd' | 'usdt_crypto';
}

/** Дивиденд / купон по бумаге */
export interface DividendTransaction {
  id: string;
  at: string;
  kind: 'dividend';
  symbol: string;
  displaySymbol: string;
  market: Market;
  amount: number;
  settlement: 'RUB' | 'USD';
}

/** Лимитная заявка (исполняется при достижении цены) */
export interface LimitOrder {
  id: string;
  createdAt: string;
  side: TradeSide;
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
  quantity: number;
  limitPrice: number;
  settlement: 'RUB' | 'USD';
}

export type Transaction = StockTransaction | CashTransaction | DividendTransaction | FxConversionTransaction;

export function isFxConversionTransaction(t: Transaction): t is FxConversionTransaction {
  return 'kind' in t && (t as FxConversionTransaction).kind === 'fx';
}

export function isStockTransaction(t: Transaction): t is StockTransaction {
  return 'side' in t && 'grossSettlement' in t;
}

export function isCashTransaction(t: Transaction): t is CashTransaction {
  return 'op' in t && ((t as CashTransaction).op === 'deposit' || (t as CashTransaction).op === 'withdraw');
}

export function isDividendTransaction(t: Transaction): t is DividendTransaction {
  return 'kind' in t && (t as DividendTransaction).kind === 'dividend';
}

/** Копилка — без %, деньги лежат отдельно; вклад — проценты капитализируются на счёте */
export type SavingsKind = 'piggy' | 'deposit';

/** Расписание автосписания (новое); без frequency используется periodDays (как раньше). */
export type AutoTopUpFrequency = 'legacy_period' | 'weekly' | 'monthly' | 'twice_monthly';

export interface SavingsAutoTopUp {
  enabled: boolean;
  amount: number;
  /** Устаревший режим: каждые N дней */
  periodDays?: number;
  lastTopUpAt?: string;
  frequency?: AutoTopUpFrequency;
  /** Пн=1 … Вс=7 (ISO-подобно) */
  dayOfWeek?: number;
  /** 1–28, число месяца */
  dayOfMonth?: number;
  /** Второе число для «два раза в месяц» */
  secondDayOfMonth?: number;
}

export interface SavingsAccount {
  id: string;
  kind: SavingsKind;
  title: string;
  currency: 'RUB' | 'USD';
  principal: number;
  /** Текущая эффективная % годовых (для вклада обновляется при смене ступени остатка) */
  annualRatePercent: number;
  /** Программа банка (накопительный счёт); у старых сохранений может не быть */
  programId?: string;
  /** Название программы на момент открытия */
  programLabel?: string;
  openedAt: string;
  lastAccruedAt: string;
  status: 'open' | 'closed';
  closedAt?: string;
  /** Только копилка: автоперевод с брокерского счёта */
  autoTopUp?: SavingsAutoTopUp;
  /** Цель накопления в валюте счёта (опционально, для прогресса в UI) */
  goalTarget?: number;
}

/** Движения по счёту накоплений (отдельно от сделок/выводов на карту) */
export type SavingsLedgerKind =
  | 'open'
  | 'top_up'
  | 'withdraw'
  | 'interest'
  | 'auto_top_up'
  | 'close';

export interface SavingsLedgerEntry {
  id: string;
  at: string;
  savingsAccountId: string;
  accountTitle: string;
  kind: SavingsLedgerKind;
  /** Сумма в валюте счёта (всегда ≥ 0) */
  amount: number;
  currency: 'RUB' | 'USD';
  /** Остаток на счёте после операции (если применимо) */
  balanceAfter?: number;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Объём в лотах (MOEX) / базовом активе (Binance), если есть в ответе API. */
  volume?: number;
}

/** 1s — только криптовалюта (Binance). Остальные рынки: от 5m. */
export type CandleTimeframe = '1s' | '1m' | '5m' | '10m' | '15m' | '30m' | '1h' | '1d';

/** Пресеты периода графика на экране инструмента (как в T‑Invest: Д / Н / М / …). */
export type InstrumentChartRange = 'day' | 'week' | 'month' | 'sixMonths' | 'year' | 'all';

/** Шаг свечи (режим «Свечи»); 30 сек на MOEX/Binance фактически = 1 мин (минимум биржи). */
export type CandleStep = '30s' | '1m' | '5m' | '15m' | '30m' | '1h' | '1d';
