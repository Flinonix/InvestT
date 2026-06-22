import type { Market, Transaction } from '../types';
import { isDividendTransaction, isStockTransaction } from '../types';

type LotKey = string;

function lotKey(market: Market, symbol: string): LotKey {
  return `${market}:${symbol}`;
}

export type FifoSummary = {
  realizedPnl: { RUB: number; USD: number };
  dividends: { RUB: number; USD: number };
};

/**
 * Упрощённый FIFO по сделкам: только StockTransaction, по хронологии `at`.
 * Для справки перед налоговым консультантом, не НДФЛ-справка.
 */
export function summarizeFifoAndDividends(transactions: Transaction[]): FifoSummary {
  const fifo = new Map<LotKey, { qty: number; unitCost: number }[]>();
  const out: FifoSummary = {
    realizedPnl: { RUB: 0, USD: 0 },
    dividends: { RUB: 0, USD: 0 },
  };

  const sorted = [...transactions].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  for (const t of sorted) {
    if (isDividendTransaction(t)) {
      if (t.settlement === 'RUB') out.dividends.RUB += t.amount;
      else out.dividends.USD += t.amount;
      continue;
    }
    if (!isStockTransaction(t)) continue;

    const k = lotKey(t.market, t.symbol);
    let queue = fifo.get(k);
    if (!queue) {
      queue = [];
      fifo.set(k, queue);
    }

    if (t.side === 'buy') {
      queue.push({ qty: t.quantity, unitCost: t.executedPrice });
      continue;
    }

    let sellLeft = t.quantity;
    let costMatched = 0;
    while (sellLeft > 1e-12 && queue.length > 0) {
      const head = queue[0];
      const take = Math.min(sellLeft, head.qty);
      costMatched += take * head.unitCost;
      head.qty -= take;
      sellLeft -= take;
      if (head.qty <= 1e-12) queue.shift();
    }

    const proceeds = t.grossSettlement - t.commission;
    const pnl = proceeds - costMatched;
    if (t.settlement === 'RUB') out.realizedPnl.RUB += pnl;
    else out.realizedPnl.USD += pnl;
  }

  return out;
}
