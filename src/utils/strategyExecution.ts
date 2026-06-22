import type { Market } from '../types';
import { roundMoney } from './format';
import { isRubSettlementMarket } from './marketSettlement';
import { holdingKey } from './portfolio';
import { commissionAmount } from './trading';

export type AllocationInput = { symbol: string; label: string; weightPercent: number };

export type QuantityLineInput = {
  symbol: string;
  label: string;
  market: Market;
  quantity: number;
};

/** Равные доли, сумма ровно 100%. */
export function equalAllocations(picks: { symbol: string; label: string }[]): AllocationInput[] {
  const n = picks.length;
  if (n === 0) return [];
  const base = Math.floor((100 / n) * 100) / 100;
  const out: AllocationInput[] = picks.map((p, i) => ({
    symbol: p.symbol,
    label: p.label,
    weightPercent: i < n - 1 ? base : roundMoney(100 - base * (n - 1), 2),
  }));
  return out;
}

export function normalizeAllocations(allocs: AllocationInput[]): AllocationInput[] {
  const sum = allocs.reduce((s, a) => s + (Number.isFinite(a.weightPercent) ? a.weightPercent : 0), 0);
  if (sum <= 0 || allocs.length === 0) return allocs;
  return allocs.map((a) => ({
    ...a,
    weightPercent: roundMoney((a.weightPercent / sum) * 100, 2),
  }));
}

export type ExecutionLeg = {
  symbol: string;
  displaySymbol: string;
  name: string;
  market: Market;
  quantity: number;
  executedPrice: number;
  /** Сумма сделки до комиссии в валюте расчёта (поле исторически называлось grossRub). */
  grossRub: number;
  commission: number;
  settlement: 'RUB' | 'USD';
};

/**
 * Расчёт покупок по бюджету и долям; цены — из lastPrices (moex:key).
 * Комиссия как в executeTrade по каждой ноге.
 */
export function computeMoexStrategyExecution(
  totalBudgetRub: number,
  allocations: AllocationInput[],
  lastPrices: Record<string, number | undefined>
): { ok: true; legs: ExecutionLeg[]; totalGross: number; totalCommission: number; totalNeed: number } | { ok: false; error: string } {
  if (!Number.isFinite(totalBudgetRub) || totalBudgetRub <= 0) {
    return { ok: false, error: 'Укажите сумму вложений больше 0 ₽.' };
  }
  const norm = normalizeAllocations(allocations);
  if (norm.length === 0) return { ok: false, error: 'Добавьте бумаги в стратегию.' };
  const sumW = norm.reduce((s, a) => s + a.weightPercent, 0);
  if (Math.abs(sumW - 100) > 0.6) {
    return { ok: false, error: `Сумма долей должна быть 100% (сейчас ${sumW.toFixed(1)}%).` };
  }

  const legs: ExecutionLeg[] = [];
  for (const a of norm) {
    const key = holdingKey('moex', a.symbol);
    const px = lastPrices[key];
    if (px == null || !Number.isFinite(px) || px <= 0) {
      return { ok: false, error: `Нет котировки для ${a.symbol}. Потяните обновление на главной или подождите.` };
    }
    const targetGross = roundMoney(totalBudgetRub * (a.weightPercent / 100), 2);
    const qty = roundMoney(targetGross / px, 4);
    if (!Number.isFinite(qty) || qty <= 0) {
      return { ok: false, error: `Слишком мала доля на ${a.symbol} при цене ${px.toFixed(2)} ₽.` };
    }
    const grossRub = roundMoney(qty * px, 2);
    const comm = commissionAmount(grossRub, 'RUB');
    legs.push({
      symbol: a.symbol.toUpperCase(),
      displaySymbol: a.symbol.toUpperCase(),
      name: a.label || a.symbol,
      market: 'moex',
      quantity: qty,
      executedPrice: px,
      grossRub,
      commission: comm,
      settlement: 'RUB',
    });
  }

  const totalGross = roundMoney(legs.reduce((s, l) => s + l.grossRub, 0), 2);
  const totalCommission = roundMoney(legs.reduce((s, l) => s + l.commission, 0), 2);
  const totalNeed = roundMoney(totalGross + totalCommission, 2);
  return { ok: true, legs, totalGross, totalCommission, totalNeed };
}

/**
 * Покупка по заданному количеству бумаг по каждой строке; цены из lastPrices (ключ market:SYMBOL).
 */
export function computeStrategyExecutionFromQuantities(
  lines: QuantityLineInput[],
  lastPrices: Record<string, number | undefined>
): { ok: true; legs: ExecutionLeg[] } | { ok: false; error: string } {
  if (lines.length === 0) return { ok: false, error: 'Добавьте бумаги в стратегию.' };
  const legs: ExecutionLeg[] = [];
  for (const line of lines) {
    const qty = line.quantity;
    if (!Number.isFinite(qty) || qty <= 0) {
      return { ok: false, error: `Укажите количество > 0 для ${line.symbol}.` };
    }
    const key = holdingKey(line.market, line.symbol);
    const px = lastPrices[key];
    if (px == null || !Number.isFinite(px) || px <= 0) {
      return {
        ok: false,
        error: `Нет котировки для ${line.symbol} (${line.market}). Обновите котировки на главной.`,
      };
    }
    const settlement: 'RUB' | 'USD' = isRubSettlementMarket(line.market) ? 'RUB' : 'USD';
    const gross = roundMoney(qty * px, settlement === 'RUB' ? 2 : 6);
    const comm = commissionAmount(gross, settlement);
    legs.push({
      symbol: line.symbol.toUpperCase(),
      displaySymbol: line.symbol.toUpperCase(),
      name: line.label || line.symbol,
      market: line.market,
      quantity: qty,
      executedPrice: px,
      grossRub: gross,
      commission: comm,
      settlement,
    });
  }
  return { ok: true, legs };
}

/**
 * Последовательная проверка, хватит ли брокерских счетов под ноги (как при реальных списаниях).
 */
export function simulateBuyAffordability(
  legs: ExecutionLeg[],
  rub: number,
  usd: number,
  usdtCrypto: number
): { ok: true } | { ok: false; error: string } {
  let r = rub;
  let u = usd;
  let usdt = usdtCrypto;
  const sorted = [...legs].sort((a, b) => {
    const rank = (m: Market) => {
      if (isRubSettlementMarket(m)) return 0;
      if (m === 'crypto') return 2;
      return 1;
    };
    return rank(a.market) - rank(b.market);
  });
  for (const leg of sorted) {
    const settlement = leg.settlement ?? (isRubSettlementMarket(leg.market) ? 'RUB' : 'USD');
    const need = roundMoney(leg.grossRub + leg.commission, settlement === 'RUB' ? 2 : 6);
    if (settlement === 'RUB') {
      if (r < need) {
        return {
          ok: false,
          error: `Недостаточно ₽ на счёте (нужно ещё ${formatNeedShort(need - r)} ₽ для ${leg.symbol}).`,
        };
      }
      r = roundMoney(r - need, 2);
    } else if (leg.market === 'crypto') {
      const fromUsdt = Math.min(usdt, need);
      const rest = roundMoney(need - fromUsdt, 6);
      if (fromUsdt + u < need) {
        return {
          ok: false,
          error: `Недостаточно USDT и $ для покупки ${leg.symbol} (нужно ${need.toFixed(2)} $).`,
        };
      }
      usdt = roundMoney(usdt - fromUsdt, 4);
      u = roundMoney(u - rest, 4);
    } else {
      if (u < need) {
        return {
          ok: false,
          error: `Недостаточно $ на счёте (нужно ${need.toFixed(2)} $ для ${leg.symbol}).`,
        };
      }
      u = roundMoney(u - need, 4);
    }
  }
  return { ok: true };
}

function formatNeedShort(x: number): string {
  return roundMoney(x, 2).toFixed(2);
}
