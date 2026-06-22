import { MARKET_TAB_LABEL } from '../constants/marketPresets';
import type { Holding, LimitOrder, Market, SavingsAccount } from '../types';
import { formatMoney, formatPercent, formatUsdt, roundMoney } from './format';
import { holdingKey } from './portfolio';

export type AdvisorSnapshotInput = {
  rub: number;
  usd: number;
  usdtCrypto: number;
  usdRub: number | null;
  cbrRateDate: string | null;
  holdings: Holding[];
  lastPrices: Record<string, number>;
  quoteTrend: Record<string, 'up' | 'down' | 'flat'>;
  /** Изменение к базе (биржа/кэш), % — если есть в портфеле */
  quoteChangePct?: Record<string, number>;
  /** Котировка из кэша при недоступной сети */
  quoteStale?: Record<string, boolean>;
  portfolioInDisplay: {
    totalEquity: number;
    cashFree: number;
    positionsValue: number;
    costBasis: number;
    unrealizedPnl: number;
    unrealizedPnlPercent: number;
  };
  displayCurrency: 'RUB' | 'USD';
  savings: SavingsAccount[];
  limitOrders: LimitOrder[];
  watchlistItems: { market: Market; symbol: string; displaySymbol: string; name?: string }[];
  recentTransactions?: { kind: string; title: string; at: string }[];
  userScore?: number;
  ratingLevel?: string;
  targetEquityPct?: number | null;
  targetCashMinPct?: number | null;
};

const TREND_LABEL: Record<'up' | 'down' | 'flat', string> = {
  up: '▲',
  down: '▼',
  flat: '→',
};

/** Префикс строки снимка: офлайн-разбор извлекает нижеследующие пункты ` • `. */
export const ADVISOR_SNAPSHOT_WATCHLIST_LINE_PREFIX = 'Избранное — наблюдение:';

function watchlistSettlement(market: Market): 'RUB' | 'USD' {
  if (market === 'moex' || market === 'bonds') return 'RUB';
  return 'USD';
}

export function extractWatchlistObservationLines(snapshotLines: string[]): string[] {
  const idx = snapshotLines.findIndex((l) => l.startsWith(ADVISOR_SNAPSHOT_WATCHLIST_LINE_PREFIX));
  if (idx < 0) return [];
  const out: string[] = [];
  for (let j = idx + 1; j < snapshotLines.length; j++) {
    const line = snapshotLines[j];
    if (line.startsWith('  • ')) out.push(line);
    else if (line.trim() === '') continue;
    else break;
  }
  return out;
}

function sortHoldingsByValue(holdings: Holding[], lastPrices: Record<string, number>): Holding[] {
  return [...holdings].sort((a, b) => {
    const pa = lastPrices[a.key] ?? a.avgCost;
    const pb = lastPrices[b.key] ?? b.avgCost;
    const va = Math.abs(a.quantity * pa);
    const vb = Math.abs(b.quantity * pb);
    return vb - va;
  });
}

function marketBuckets(holdings: Holding[]): Record<Market, { count: number }> {
  const out: Partial<Record<Market, { count: number }>> = {};
  for (const h of holdings) {
    if (!out[h.market]) out[h.market] = { count: 0 };
    out[h.market]!.count += 1;
  }
  return out as Record<Market, { count: number }>;
}

/**
 * Расширенный текстовый снимок для ИИ-тренера: кэш, FX, агрегаты, позиции с ценой и трендом,
 * накопления, заявки, избранное. Ограничение по длине — чтобы не раздувать контекст.
 */
export function buildAdvisorSnapshot(input: AdvisorSnapshotInput): { lines: string[] } {
  const {
    rub,
    usd,
    usdtCrypto,
    usdRub,
    cbrRateDate,
    holdings,
    lastPrices,
    quoteTrend,
    quoteChangePct = {},
    quoteStale = {},
    portfolioInDisplay,
    displayCurrency,
    savings,
    limitOrders,
    watchlistItems,
  } = input;

  const lines: string[] = [];
  const dc = displayCurrency;

  lines.push('=== Сводка (актуально на момент запроса) ===');
  lines.push(
    `Курс ЦБ USD/RUB: ${usdRub != null ? usdRub.toFixed(4) : 'н/д'}${cbrRateDate ? ` (дата: ${cbrRateDate})` : ''}.`
  );
  lines.push(
    `Брокерский кэш: ${formatMoney(rub, 'RUB')}, ${formatMoney(usd, 'USD')}; USDT (крипто-счёт): ${formatUsdt(usdtCrypto)}.`
  );
  lines.push(
    `Портфель в валюте отображения (${dc}): капитал ${formatMoney(portfolioInDisplay.totalEquity, dc)}, свободные средства ${formatMoney(portfolioInDisplay.cashFree, dc)}, стоимость позиций ${formatMoney(portfolioInDisplay.positionsValue, dc)}, себестоимость позиций ${formatMoney(portfolioInDisplay.costBasis, dc)}, нереализ. P&L ${formatMoney(portfolioInDisplay.unrealizedPnl, dc)} (${formatPercent(portfolioInDisplay.unrealizedPnlPercent)}).`
  );
  lines.push(
    'Котировки в снимке: позиции и тикеры из избранного подтягиваются при обновлении в приложении; «изм. к базе» — от источника данных (не прогноз); пометка «кэш» — последняя сохранённая цена без свежей сети.'
  );

  const openSavings = savings.filter((s) => s.status === 'open');
  lines.push(`Открытых позиций: ${holdings.length}; открытых счетов накоплений: ${openSavings.length}.`);

  const buckets = marketBuckets(holdings);
  const bucketParts = (Object.keys(buckets) as Market[])
    .map((m) => `${MARKET_TAB_LABEL[m]}: ${buckets[m].count}`)
    .join('; ');
  if (bucketParts) {
    lines.push(`Распределение позиций по рынкам (кол-во): ${bucketParts}.`);
  }
  if (input.userScore != null && input.ratingLevel) {
    lines.push(`Профиль прогресса: рейтинг ${input.ratingLevel}, очки ${Math.round(input.userScore).toLocaleString('ru-RU')}.`);
  }
  if (input.targetEquityPct != null || input.targetCashMinPct != null) {
    lines.push(
      `Личные ориентиры (если заданы): доля рисковых активов ${input.targetEquityPct != null ? `${input.targetEquityPct}%` : 'не задана'}, минимум кэша ${input.targetCashMinPct != null ? `${input.targetCashMinPct}%` : 'не задан'}.`
    );
  }

  if (openSavings.length > 0) {
    lines.push('Накопления (открытые):');
    for (const s of openSavings.slice(0, 8)) {
      const goal =
        s.goalTarget != null && s.goalTarget > 0
          ? `, цель ${formatMoney(s.goalTarget, s.currency)}`
          : '';
      lines.push(
        `  • ${s.title} (${s.kind === 'deposit' ? 'вклад' : 'копилка'}, ${s.currency}): остаток ${formatMoney(s.principal, s.currency)}, ${s.annualRatePercent.toFixed(2)}% годовых${goal}`
      );
    }
    if (openSavings.length > 8) {
      lines.push(`  … ещё ${openSavings.length - 8} счет(ов).`);
    }
  }

  if (limitOrders.length > 0) {
    lines.push(`Активных лимитных заявок: ${limitOrders.length}.`);
    for (const o of limitOrders.slice(0, 6)) {
      const side = o.side === 'buy' ? 'покупка' : 'продажа';
      const ccy = o.settlement === 'RUB' ? '₽' : '$';
      lines.push(
        `  • ${o.displaySymbol} (${MARKET_TAB_LABEL[o.market]}): ${side}, лимит ${o.limitPrice.toFixed(o.settlement === 'RUB' ? 2 : 4)} ${ccy}, объём ${o.quantity}`
      );
    }
    if (limitOrders.length > 6) {
      lines.push(`  … ещё ${limitOrders.length - 6} заявок.`);
    }
  }

  if (watchlistItems.length > 0) {
    lines.push(
      `${ADVISOR_SNAPSHOT_WATCHLIST_LINE_PREFIX} (данные из UI симулятора; тренд (\u25B2\u25BC\u2192) из интерфейса, не прогноз рынка).`
    );
    const holdingKeySet = new Set(holdings.map((h) => h.key));
    for (const w of watchlistItems.slice(0, 15)) {
      const key = holdingKey(w.market, w.symbol);
      const px = lastPrices[key];
      const tr = quoteTrend[key];
      const trend = tr ? TREND_LABEL[tr] : '—';
      const st = watchlistSettlement(w.market);
      const ccy = st === 'RUB' ? '\u20BD' : '$';
      const dec = st === 'RUB' ? 2 : 4;
      const pxStr = px != null && Number.isFinite(px) ? `${px.toFixed(dec)} ${ccy}` : 'нет в UI';
      const rawName = w.name?.trim() ?? '';
      const nm = rawName.length > 0 ? (rawName.length > 40 ? `${rawName.slice(0, 40)}…` : rawName) : '—';
      const chg = quoteChangePct[key];
      const chgStr =
        chg != null && Number.isFinite(chg) ? `изм.к базе ${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%` : 'изм. н/д';
      const stl = quoteStale[key] ? 'кэш' : 'live';
      const inPf = holdingKeySet.has(key) ? 'есть в портфеле' : 'только наблюдение';
      lines.push(
        `  • ${w.displaySymbol} | ${MARKET_TAB_LABEL[w.market]} | ${nm} | последняя ${pxStr} | ${chgStr} | ${stl} | ${inPf} | тренд UI ${trend}`
      );
    }
  }
  if (input.recentTransactions && input.recentTransactions.length > 0) {
    lines.push('Последние операции (до 12):');
    for (const tx of input.recentTransactions.slice(0, 12)) {
      lines.push(`  • ${tx.at} | ${tx.kind} | ${tx.title}`);
    }
  }

  const sorted = sortHoldingsByValue(holdings, lastPrices);
  const maxPos = 18;
  if (sorted.length > 0) {
    lines.push('Позиции (по убыванию оценки):');
    for (const h of sorted.slice(0, maxPos)) {
      const px = lastPrices[h.key] ?? h.avgCost;
      const mtm = roundMoney(h.quantity * px, h.settlement === 'RUB' ? 2 : 4);
      const cost = roundMoney(h.quantity * h.avgCost, h.settlement === 'RUB' ? 2 : 4);
      const pnl = roundMoney(mtm - cost, h.settlement === 'RUB' ? 2 : 4);
      const pct = cost !== 0 ? roundMoney((pnl / Math.abs(cost)) * 100, 2) : 0;
      const ccy = h.settlement === 'RUB' ? '₽' : '$';
      const tr = quoteTrend[h.key];
      const trend = tr ? TREND_LABEL[tr] : '—';
      const fullName = h.name?.trim() || h.displaySymbol;
      const nm = fullName.length > 48 ? `${fullName.slice(0, 48)}…` : fullName;
      const chg = quoteChangePct[h.key];
      const chgStr =
        chg != null && Number.isFinite(chg) ? `изм.к базе ${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%` : 'изм. н/д';
      const stl = quoteStale[h.key] ? 'кэш' : 'live';
      lines.push(
        `  • ${h.displaySymbol} | ${MARKET_TAB_LABEL[h.market]} | ${nm} | кол-во ${h.quantity.toLocaleString('ru-RU', { maximumFractionDigits: 6 })} | последняя ${px.toFixed(h.settlement === 'RUB' ? 2 : 4)} ${ccy} | оценка ${mtm} ${ccy} | P&L ${pnl} ${ccy} (${formatPercent(pct)}) | ${chgStr} | ${stl} | тренд UI: ${trend}`
      );
    }
    if (sorted.length > maxPos) {
      lines.push(`  … ещё ${sorted.length - maxPos} позиций (не перечислены).`);
    }

    const rate = usdRub != null && usdRub > 0 ? usdRub : 90;
    const mtmDc = (h: Holding, px: number): number => {
      const m = h.quantity * px;
      if (dc === 'RUB') return h.settlement === 'RUB' ? m : m * rate;
      return h.settlement === 'USD' ? m : m / rate;
    };

    const te = portfolioInDisplay.totalEquity;
    if (te > 0) {
      const top3 = sorted.slice(0, 3);
      const conc = top3.map((h) => {
        const px = lastPrices[h.key] ?? h.avgCost;
        const v = mtmDc(h, px);
        const pct = (v / te) * 100;
        return `${h.displaySymbol} ~${pct.toFixed(1)}%`;
      });
      lines.push(`Топ-3 концентрации (оценка к капиталу в ${dc}): ${conc.join('; ')}.`);
      const cashPct = (portfolioInDisplay.cashFree / te) * 100;
      lines.push(`Доля кэша (свободные средства к капиталу): ${cashPct.toFixed(1)}%.`);
    }

    let best: { sym: string; pct: number } | null = null;
    let worst: { sym: string; pct: number } | null = null;
    for (const h of sorted) {
      const px = lastPrices[h.key] ?? h.avgCost;
      const cost = h.quantity * h.avgCost;
      if (!Number.isFinite(cost) || Math.abs(cost) < 1e-9) continue;
      const mtm = h.quantity * px;
      const pct = ((mtm - cost) / Math.abs(cost)) * 100;
      if (!Number.isFinite(pct)) continue;
      if (!best || pct > best.pct) best = { sym: h.displaySymbol, pct };
      if (!worst || pct < worst.pct) worst = { sym: h.displaySymbol, pct };
    }
    if (best && worst) {
      lines.push(
        `Лучший / худший по нереализ. P&L % к себестоимости (в валюте позиции): ${best.sym} ${best.pct.toFixed(1)}% · ${worst.sym} ${worst.pct.toFixed(1)}%.`
      );
    }
  }

  lines.push('Конец снимка. Не призыв к сделкам на реальном рынке.');

  return { lines };
}
