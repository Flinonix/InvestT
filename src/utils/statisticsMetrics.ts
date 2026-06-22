import type { Holding, Market, Transaction } from '../types';
import {
  isCashTransaction,
  isDividendTransaction,
  isFxConversionTransaction,
  isStockTransaction,
} from '../types';
import { roundMoney } from './format';

export type ActivityPeriod = 'all' | '30d' | '90d' | '365d';

export function txInActivityPeriod(atIso: string, period: ActivityPeriod): boolean {
  if (period === 'all') return true;
  const ms = Date.parse(atIso);
  if (!Number.isFinite(ms)) return false;
  const days = period === '30d' ? 30 : period === '90d' ? 90 : 365;
  return ms >= Date.now() - days * 86400000;
}

export function mtmToDisplay(
  rubPart: number,
  usdPart: number,
  display: 'RUB' | 'USD',
  usdRub: number
): number {
  if (display === 'RUB') {
    return roundMoney(rubPart + usdPart * usdRub, 2);
  }
  if (usdRub <= 0) return roundMoney(usdPart, 2);
  return roundMoney(usdPart + rubPart / usdRub, 2);
}

export function holdingMtmParts(h: Holding, lastPrice: number): { rub: number; usd: number } {
  const v = h.quantity * lastPrice;
  return h.settlement === 'RUB' ? { rub: v, usd: 0 } : { rub: 0, usd: v };
}

export function holdingPnlParts(h: Holding, lastPrice: number): { rub: number; usd: number } {
  const pnl = h.quantity * (lastPrice - h.avgCost);
  return h.settlement === 'RUB' ? { rub: pnl, usd: 0 } : { rub: 0, usd: pnl };
}

export const MARKET_LABEL_RU: Record<Market, string> = {
  moex: 'Акции РФ',
  crypto: 'Криптовалюта',
  global: 'Мир',
  bonds: 'Облигации',
  futures: 'Фьючерсы',
  funds: 'ETF / фонды',
  metals: 'Металлы',
};

export const MARKET_COLOR: Record<Market, string> = {
  moex: '#3b82f6',
  crypto: '#f7931a',
  global: '#a855f7',
  bonds: '#0d9488',
  futures: '#ea580c',
  funds: '#6366f1',
  metals: '#f59e0b',
};

export function countActivityForPeriod(
  transactions: Transaction[],
  period: ActivityPeriod
): { trades: number; moneyOps: number; divs: number; fx: number } {
  let trades = 0;
  let moneyOps = 0;
  let divs = 0;
  let fx = 0;
  for (const t of transactions) {
    if (!txInActivityPeriod(t.at, period)) continue;
    if (isFxConversionTransaction(t)) {
      fx++;
      moneyOps++;
    } else if (isCashTransaction(t)) {
      moneyOps++;
    } else if (isDividendTransaction(t)) {
      divs++;
    } else if (isStockTransaction(t)) {
      trades++;
    }
  }
  return { trades, moneyOps, divs, fx };
}

export function sumStockCommissionsDisplay(
  transactions: Transaction[],
  period: ActivityPeriod,
  display: 'RUB' | 'USD',
  usdRub: number
): number {
  let rub = 0;
  let usd = 0;
  for (const t of transactions) {
    if (!txInActivityPeriod(t.at, period)) continue;
    if (!isStockTransaction(t)) continue;
    if (t.settlement === 'RUB') rub += t.commission;
    else usd += t.commission;
  }
  return mtmToDisplay(rub, usd, display, usdRub);
}

export function sumCashCommissionsDisplay(
  transactions: Transaction[],
  period: ActivityPeriod,
  display: 'RUB' | 'USD',
  usdRub: number
): number {
  let rub = 0;
  let usd = 0;
  for (const t of transactions) {
    if (!txInActivityPeriod(t.at, period)) continue;
    if (!isCashTransaction(t) || typeof t.commission !== 'number' || t.commission <= 0) continue;
    if (t.currency === 'RUB') rub += t.commission;
    else usd += t.commission;
  }
  return mtmToDisplay(rub, usd, display, usdRub);
}

export function sumDividendsDisplay(
  transactions: Transaction[],
  period: ActivityPeriod,
  display: 'RUB' | 'USD',
  usdRub: number
): number {
  let rub = 0;
  let usd = 0;
  for (const t of transactions) {
    if (!isDividendTransaction(t)) continue;
    if (!txInActivityPeriod(t.at, period)) continue;
    if (t.settlement === 'RUB') rub += t.amount;
    else usd += t.amount;
  }
  return mtmToDisplay(rub, usd, display, usdRub);
}

export function tradingTurnoverDisplay(
  transactions: Transaction[],
  period: ActivityPeriod,
  display: 'RUB' | 'USD',
  usdRub: number
): { buy: number; sell: number } {
  let buy = 0;
  let sell = 0;
  for (const t of transactions) {
    if (!isStockTransaction(t)) continue;
    if (!txInActivityPeriod(t.at, period)) continue;
    const rub = t.settlement === 'RUB' ? t.grossSettlement : 0;
    const usd = t.settlement === 'USD' ? t.grossSettlement : 0;
    const v = mtmToDisplay(rub, usd, display, usdRub);
    if (t.side === 'buy') buy += v;
    else sell += v;
  }
  return { buy: roundMoney(buy, 2), sell: roundMoney(sell, 2) };
}
