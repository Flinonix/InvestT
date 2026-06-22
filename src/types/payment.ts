export type CardBrand = 'visa' | 'mastercard' | 'mir';

export type CardAccountCurrency = 'RUB' | 'USD';

export interface PaymentCard {
  id: string;
  brand: CardBrand;
  last4: string; // 4 digits
  createdAt: string;
  /** Валюта банковского счёта карты: пополнение/вывод только в этой валюте */
  accountCurrency: CardAccountCurrency;
  /** Имя держателя (как на карте), для отображения */
  holderName?: string;
  /** Месяц истечения 01–12 */
  expiryMonth?: string;
  /** Год истечения, две цифры */
  expiryYear?: string;
  /** Остаток на карте в валюте accountCurrency */
  balanceRub: number;
  balanceUsd: number;
}

