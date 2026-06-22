import { roundMoney } from './format';

export function commissionAmount(gross: number, settlement: 'RUB' | 'USD'): number {
  const rate = 0.0005;
  const c = gross * rate;
  if (settlement === 'RUB') {
    return roundMoney(Math.max(c, 1), 2);
  }
  return roundMoney(Math.max(c, 0.01), 4);
}
