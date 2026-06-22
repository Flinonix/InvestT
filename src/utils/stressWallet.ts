import type { Holding, Market } from '../types';
import { roundMoney } from './format';

/** Сценарии просадки по сегменту (остальные сегменты без изменений). */
export const STRESS_SCENARIOS = [
  { id: 'c20', label: 'Крипто −20%', market: 'crypto' as const, shock: -0.2 },
  { id: 'm15', label: 'Акции РФ −15%', market: 'moex' as const, shock: -0.15 },
  { id: 'g10', label: 'Мир −10%', market: 'global' as const, shock: -0.1 },
  { id: 'b6', label: 'Облигации −6%', market: 'bonds' as const, shock: -0.06 },
  { id: 'fu12', label: 'Фьючерсы −12%', market: 'futures' as const, shock: -0.12 },
  { id: 'fd8', label: 'ETF РФ −8%', market: 'funds' as const, shock: -0.08 },
] as const;

export type StressScenarioId = (typeof STRESS_SCENARIOS)[number]['id'];

function mtmToDisplay(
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

/** Разбивка стоимости позиций по рынкам и суммарный MTM в валюте отображения. */
export function computeByMarketMtm(
  holdings: Holding[],
  lastPrices: Record<string, number>,
  portfolioDisplayCurrency: 'RUB' | 'USD',
  usdRub: number
): { byMarket: Record<Market, number>; totalMtm: number } {
  const byM: Record<Market, { rub: number; usd: number }> = {
    moex: { rub: 0, usd: 0 },
    crypto: { rub: 0, usd: 0 },
    global: { rub: 0, usd: 0 },
    bonds: { rub: 0, usd: 0 },
    futures: { rub: 0, usd: 0 },
    funds: { rub: 0, usd: 0 },
    metals: { rub: 0, usd: 0 },
  };

  for (const h of holdings) {
    const px = lastPrices[h.key] ?? h.avgCost;
    const gross = h.quantity * px;
    if (h.settlement === 'RUB') {
      byM[h.market].rub += gross;
    } else {
      byM[h.market].usd += gross;
    }
  }

  const byMarket: Record<Market, number> = {
    moex: mtmToDisplay(byM.moex.rub, byM.moex.usd, portfolioDisplayCurrency, usdRub),
    crypto: mtmToDisplay(byM.crypto.rub, byM.crypto.usd, portfolioDisplayCurrency, usdRub),
    global: mtmToDisplay(byM.global.rub, byM.global.usd, portfolioDisplayCurrency, usdRub),
    bonds: mtmToDisplay(byM.bonds.rub, byM.bonds.usd, portfolioDisplayCurrency, usdRub),
    futures: mtmToDisplay(byM.futures.rub, byM.futures.usd, portfolioDisplayCurrency, usdRub),
    funds: mtmToDisplay(byM.funds.rub, byM.funds.usd, portfolioDisplayCurrency, usdRub),
    metals: mtmToDisplay(byM.metals.rub, byM.metals.usd, portfolioDisplayCurrency, usdRub),
  };

  let rub = 0;
  let usd = 0;
  for (const h of holdings) {
    const px = lastPrices[h.key] ?? h.avgCost;
    const gross = h.quantity * px;
    if (h.settlement === 'RUB') rub += gross;
    else usd += gross;
  }
  const totalMtm = mtmToDisplay(rub, usd, portfolioDisplayCurrency, usdRub);

  return { byMarket, totalMtm };
}

export type StressWalletResult = {
  label: string;
  market: Market;
  /** Просадка в валюте отображения (отрицательная). */
  delta: number;
  nextPositions: number;
  nextEquity: number;
  /** Доля сегмента в капитале, % */
  segmentShareOfEquityPct: number;
};

/**
 * Shock применяется только к стоимости выбранного сегмента;
 * свободные средства и другие сегменты не меняются → тот же delta к позициям и к капиталу.
 */
export function computeStressWallet(
  scenarioId: string | null,
  stressIntensity: number,
  byMarket: Record<Market, number>,
  totalEquity: number,
  positionsValue: number
): StressWalletResult | null {
  if (!scenarioId) return null;
  const s = STRESS_SCENARIOS.find((x) => x.id === scenarioId);
  if (!s) return null;
  const seg = byMarket[s.market];
  const shock = s.shock * stressIntensity;
  const delta = seg * shock;
  const nextPositions = Math.max(0, positionsValue + delta);
  const nextEquity = Math.max(0, totalEquity + delta);
  const segmentShareOfEquityPct = totalEquity > 0 ? (seg / totalEquity) * 100 : 0;
  return {
    label: s.label,
    market: s.market,
    delta,
    nextPositions,
    nextEquity,
    segmentShareOfEquityPct,
  };
}
