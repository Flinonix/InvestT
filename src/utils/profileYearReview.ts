import type { Market, StockTransaction, Transaction } from '../types';
import { isStockTransaction } from '../types';
import { roundMoney } from './format';

const MONTH_NAMES = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function monthKeyFromIso(at: string): string | null {
  const ms = Date.parse(at);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

function inYear(at: string, year: number): boolean {
  const ms = Date.parse(at);
  if (!Number.isFinite(ms)) return false;
  return new Date(ms).getFullYear() === year;
}

function stockGrossRub(st: StockTransaction, usdRub: number): number {
  const rate = usdRub > 0 && Number.isFinite(usdRub) ? usdRub : 90;
  const c = st.grossSettlement + st.commission;
  if (st.settlement === 'RUB') return c;
  return c * rate;
}

/** Поток по сделкам за месяц (продажи − покупки), ₽-экв. — грубый индикатор «доходности» без учёта цены входа. */
function monthTradeFlowRub(stockTxs: StockTransaction[], monthKey: string, usdRub: number): number {
  let net = 0;
  for (const t of stockTxs) {
    if (monthKeyFromIso(t.at) !== monthKey) continue;
    const rub = stockGrossRub(t, usdRub);
    if (t.side === 'sell') net += rub;
    else net -= rub;
  }
  return roundMoney(net, 2);
}

function countTradesInMonth(stockTxs: StockTransaction[], monthKey: string): number {
  let n = 0;
  for (const t of stockTxs) {
    if (monthKeyFromIso(t.at) === monthKey) n++;
  }
  return n;
}

const MARKET_LABEL: Record<Market, string> = {
  moex: 'Российские акции',
  crypto: 'Крипто',
  global: 'Мировой рынок',
  bonds: 'Облигации',
  futures: 'Фьючерсы',
  funds: 'Фонды',
  metals: 'Металлы',
};

export function marketLabelRu(m: Market): string {
  return MARKET_LABEL[m] ?? m;
}

export type YearReviewResult = {
  year: number;
  stockTradesCount: number;
  /** Лучший месяц по чистому потоку сделок (продажи − покупки), ₽-экв. */
  bestMonthKey: string | null;
  bestMonthLabel: string | null;
  bestMonthFlowRub: number | null;
  favoriteMarket: Market | null;
  favoriteMarketLabel: string | null;
  /** Шутливая метрика */
  funnyTitle: string;
  funnyValue: string;
  /** Сумма комиссий за год, ₽-экв. */
  totalCommissionRub: number;
  hasData: boolean;
};

/**
 * Обзор года по транзакциям (локальный календарь).
 */
export function buildYearReview(
  transactions: Transaction[],
  year: number,
  usdRub: number
): YearReviewResult {
  const stockTxs = transactions.filter(isStockTransaction).filter((t) => inYear(t.at, year));
  const stockTradesCount = stockTxs.length;

  const monthKeys = new Set<string>();
  for (const t of stockTxs) {
    const k = monthKeyFromIso(t.at);
    if (k) monthKeys.add(k);
  }

  let bestMonthKey: string | null = null;
  let bestFlow = -Infinity;
  let bestTrades = 0;

  for (const mk of monthKeys) {
    if (!mk.startsWith(`${year}-`)) continue;
    const flow = monthTradeFlowRub(stockTxs, mk, usdRub);
    const trades = countTradesInMonth(stockTxs, mk);
    if (flow > bestFlow || (flow === bestFlow && trades > bestTrades)) {
      bestFlow = flow;
      bestTrades = trades;
      bestMonthKey = mk;
    }
  }

  if (monthKeys.size === 0 && stockTradesCount === 0) {
    return {
      year,
      stockTradesCount: 0,
      bestMonthKey: null,
      bestMonthLabel: null,
      bestMonthFlowRub: null,
      favoriteMarket: null,
      favoriteMarketLabel: null,
      funnyTitle: 'Кружек кофе по ₽200',
      funnyValue: '0',
      totalCommissionRub: 0,
      hasData: false,
    };
  }

  if (bestMonthKey == null && monthKeys.size > 0) {
    const sorted = [...monthKeys].sort();
    bestMonthKey = sorted[sorted.length - 1] ?? null;
  }

  let bestMonthLabel: string | null = null;
  let bestMonthFlowRub: number | null = null;
  if (bestMonthKey) {
    const parts = bestMonthKey.split('-');
    const monthNum = parseInt(parts[1] ?? '1', 10);
    if (monthNum >= 1 && monthNum <= 12) {
      bestMonthLabel = `${MONTH_NAMES[monthNum - 1]} ${year}`;
    }
    bestMonthFlowRub = monthTradeFlowRub(stockTxs, bestMonthKey, usdRub);
  }

  const marketCounts = new Map<Market, number>();
  for (const t of stockTxs) {
    marketCounts.set(t.market, (marketCounts.get(t.market) ?? 0) + 1);
  }
  let favoriteMarket: Market | null = null;
  let maxC = 0;
  for (const [m, c] of marketCounts) {
    if (c > maxC) {
      maxC = c;
      favoriteMarket = m;
    }
  }

  let totalCommissionRub = 0;
  const tickerCounts = new Map<string, number>();
  for (const t of stockTxs) {
    const rate = usdRub > 0 && Number.isFinite(usdRub) ? usdRub : 90;
    totalCommissionRub += t.settlement === 'RUB' ? t.commission : t.commission * rate;
    const key = `${t.displaySymbol}`.trim() || t.symbol;
    tickerCounts.set(key, (tickerCounts.get(key) ?? 0) + 1);
  }
  totalCommissionRub = roundMoney(totalCommissionRub, 2);

  let topTicker = '';
  let topN = 0;
  for (const [sym, c] of tickerCounts) {
    if (c > topN) {
      topN = c;
      topTicker = sym;
    }
  }

  const coffeeCups = Math.max(0, Math.round(totalCommissionRub / 200));
  const funnyTitle = topTicker ? `Самый «любимый» тикер` : 'Кружек кофе по ₽200';
  const funnyValue = topTicker ? `${topTicker} (${topN} сделок)` : String(coffeeCups);

  return {
    year,
    stockTradesCount,
    bestMonthKey,
    bestMonthLabel,
    bestMonthFlowRub,
    favoriteMarket,
    favoriteMarketLabel: favoriteMarket ? marketLabelRu(favoriteMarket) : null,
    funnyTitle,
    funnyValue,
    totalCommissionRub,
    hasData: stockTradesCount > 0 || monthKeys.size > 0,
  };
}
