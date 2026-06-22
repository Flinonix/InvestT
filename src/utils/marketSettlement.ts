import type { Market } from '../types';

/** Рублёвые рынки MOEX (акции, облигации, фьючерсы, ETF/БПИФ на Московской бирже) */
export function isRubSettlementMarket(m: Market): boolean {
  return m === 'moex' || m === 'bonds' || m === 'futures' || m === 'funds';
}
