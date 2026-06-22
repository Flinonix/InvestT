import type { DisplayCurrency } from '../types';

export function formatMoney(amount: number, currency: DisplayCurrency): string {
  const abs = Math.abs(amount);
  const opts: Intl.NumberFormatOptions =
    currency === 'RUB'
      ? { minimumFractionDigits: 0, maximumFractionDigits: 0 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  const formatted = new Intl.NumberFormat('ru-RU', opts).format(abs);
  const sign = amount < 0 ? '−' : '';
  const suffix = currency === 'RUB' ? ' ₽' : ' $';
  return `${sign}${formatted}${suffix}`;
}

export function formatPercent(p: number): string {
  const sign = p > 0 ? '+' : p < 0 ? '−' : '';
  return `${sign}${Math.abs(p).toFixed(2)}%`;
}

/** Эквивалент суммы в ₽ в долларах по курсу ЦБ (для подписи под строкой). */
export function formatRubUsdApprox(rubAmount: number, usdRub: number | null): string | null {
  if (usdRub == null || !Number.isFinite(usdRub) || usdRub <= 0) return null;
  const usd = rubAmount / usdRub;
  return `≈ ${usd.toFixed(2)} $`;
}

/** Эквивалент суммы в $ в рублях по курсу ЦБ (когда основной вид портфеля в $). */
export function formatUsdRubApprox(usdAmount: number, usdRub: number | null): string | null {
  if (usdRub == null || !Number.isFinite(usdRub) || usdRub <= 0) return null;
  const rub = usdAmount * usdRub;
  return `≈ ${formatMoney(rub, 'RUB')}`;
}

/** USDT (1:1 к $ в интерфейсе) */
export function formatUsdt(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(abs);
  const sign = amount < 0 ? '−' : '';
  return `${sign}${formatted} USDT`;
}

export function roundMoney(n: number, decimals: number): number {
  const p = 10 ** decimals;
  return Math.round(n * p) / p;
}

/** Дата и время создания для заметок / стикеров (локаль ru-RU). */
export function formatJournalItemCreatedAt(iso: string | undefined | null): string | null {
  if (!iso || typeof iso !== 'string') return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  return d.toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
