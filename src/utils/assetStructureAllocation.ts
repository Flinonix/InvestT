import type { Holding, Market } from '../types';
import { roundMoney } from './format';

/**
 * Тип актива (не биржа): акции компаний, фонды, облигации и т.д.
 * moex + global → «акции компаний»; metals → «металлы и сырьё».
 */
export type AssetStructureBucket =
  | 'company_stocks'
  | 'etf_funds'
  | 'bonds'
  | 'futures'
  | 'commodities'
  | 'crypto';

export const ASSET_STRUCTURE_ORDER: AssetStructureBucket[] = [
  'company_stocks',
  'etf_funds',
  'bonds',
  'futures',
  'commodities',
  'crypto',
];

export const ASSET_STRUCTURE_LABEL_RU: Record<AssetStructureBucket, string> = {
  company_stocks: 'Акции компаний',
  etf_funds: 'ETF и фонды',
  bonds: 'Облигации',
  futures: 'Фьючерсы',
  commodities: 'Металлы и сырьё',
  crypto: 'Криптовалюта',
};

export const ASSET_STRUCTURE_COLOR: Record<AssetStructureBucket, string> = {
  company_stocks: '#3b82f6',
  etf_funds: '#6366f1',
  bonds: '#0d9488',
  futures: '#ea580c',
  commodities: '#f59e0b',
  crypto: '#f7931a',
};

export function marketToAssetStructureBucket(m: Market): AssetStructureBucket {
  switch (m) {
    case 'moex':
    case 'global':
      return 'company_stocks';
    case 'funds':
      return 'etf_funds';
    case 'bonds':
      return 'bonds';
    case 'futures':
      return 'futures';
    case 'metals':
      return 'commodities';
    case 'crypto':
      return 'crypto';
    default:
      return 'company_stocks';
  }
}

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

/** Стоимость позиций по типам активов (та же валюта отображения, что и для рынков). */
export function computeByAssetStructure(
  holdings: Holding[],
  lastPrices: Record<string, number>,
  portfolioDisplayCurrency: 'RUB' | 'USD',
  usdRub: number
): Record<AssetStructureBucket, number> {
  const buckets: Record<AssetStructureBucket, { rub: number; usd: number }> = {
    company_stocks: { rub: 0, usd: 0 },
    etf_funds: { rub: 0, usd: 0 },
    bonds: { rub: 0, usd: 0 },
    futures: { rub: 0, usd: 0 },
    commodities: { rub: 0, usd: 0 },
    crypto: { rub: 0, usd: 0 },
  };

  for (const h of holdings) {
    const px = lastPrices[h.key] ?? h.avgCost;
    const gross = h.quantity * px;
    const b = marketToAssetStructureBucket(h.market);
    if (h.settlement === 'RUB') buckets[b].rub += gross;
    else buckets[b].usd += gross;
  }

  const out = {} as Record<AssetStructureBucket, number>;
  for (const k of ASSET_STRUCTURE_ORDER) {
    out[k] = mtmToDisplay(buckets[k].rub, buckets[k].usd, portfolioDisplayCurrency, usdRub);
  }
  return out;
}
