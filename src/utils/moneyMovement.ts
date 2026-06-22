import { roundMoney } from './format';

/** Комиссия 0.5% от суммы */
export function moneyCommission(amount: number, currency: 'RUB' | 'USD'): number {
  const raw = amount * 0.005;
  return roundMoney(raw, currency === 'RUB' ? 2 : 4);
}

export function netToAccountAfterDeposit(amount: number, currency: 'RUB' | 'USD'): number {
  const c = moneyCommission(amount, currency);
  return roundMoney(amount - c, currency === 'RUB' ? 2 : 4);
}

export function totalDeductedFromAccountOnWithdraw(amount: number, currency: 'RUB' | 'USD'): number {
  const c = moneyCommission(amount, currency);
  return roundMoney(amount + c, currency === 'RUB' ? 2 : 4);
}
