import type { FlatMarketInstrument } from '../constants/marketPresets';
import { MARKET_TAB_LABEL } from '../constants/marketPresets';
import type { Holding, Market } from '../types';
import type { AdvisorIntelPayload, AdvisorIntelSection } from '../types/advisorIntelUi';
import { normalizeUserText } from './advisorUserText';
import { flattenAdvisorIntelPayload } from './advisorIntelFormat';
import { holdingKey } from './portfolio';

export type ProductRecommendationItem = {
  rank: number;
  label: string;
  symbol: string;
  market: Market;
  marketLabel: string;
  score: number;
  factors: string[];
  riskNote: string;
  simulatorHint: string;
};

export type ProductRecommendationMode = 'balanced' | 'momentum';

export type ProductRecommendationInput = {
  holdings: Holding[];
  watchlistKeys: Set<string>;
  quoteTrend: Record<string, 'up' | 'down' | 'flat'>;
  presets: FlatMarketInstrument[];
  /** Доля кэша в капитале, 0–100 */
  cashPct: number;
  /** balanced — диверсификация и портфель; momentum — сильнее вес тренда UI (для «что купить сейчас»). */
  mode?: ProductRecommendationMode;
};

export type ProductRecommendationQuery = {
  mode: ProductRecommendationMode;
  /** Ограничить пресеты одним рынком, если пользователь явно указал */
  marketFilter?: Market;
};

function marketCounts(holdings: Holding[]): Record<Market, number> {
  const out: Partial<Record<Market, number>> = {};
  for (const h of holdings) {
    out[h.market] = (out[h.market] ?? 0) + 1;
  }
  return out as Record<Market, number>;
}

type ScoredPresetRow = {
  p: FlatMarketInstrument;
  score: number;
  factors: string[];
  riskNote: string;
  simulatorHint: string;
};

function pickDiverseTop(scored: ScoredPresetRow[], limit: number, maxPerMarket: number): ScoredPresetRow[] {
  const sorted = [...scored].sort((a, b) => b.score - a.score);
  const out: ScoredPresetRow[] = [];
  const perMarket: Partial<Record<Market, number>> = {};
  for (const row of sorted) {
    const c = perMarket[row.p.market] ?? 0;
    if (c >= maxPerMarket) continue;
    out.push(row);
    perMarket[row.p.market] = c + 1;
    if (out.length >= limit) break;
  }
  if (out.length < limit) {
    for (const row of sorted) {
      if (out.some((x) => x.p.market === row.p.market && x.p.symbol === row.p.symbol)) continue;
      out.push(row);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** Угадать рынок из фразы («что купить в крипте», «акции рф»). */
export function detectMarketFilterFromQuery(text: string): Market | undefined {
  const q = normalizeUserText(text);
  const rules: { re: RegExp; market: Market }[] = [
    { re: /крипт|биткоин|биткойн|ethereum|эфир|эфириум|\bbtc\b|\beth\b|binance/i, market: 'crypto' },
    { re: /облигац|офз|фиксированн.*доход|bond/i, market: 'bonds' },
    { re: /металл|золот|серебр|паллад|платин|forts|срочн/i, market: 'metals' },
    { re: /фьючерс|дериват/i, market: 'futures' },
    { re: /\betf\b|паев.*фонд|биржев.*фонд|funds/i, market: 'funds' },
    { re: /сша|америк|nasdaq|nyse|долларов|миров|global|nvidia|apple|tesla|microsoft/i, market: 'global' },
    {
      re: /мосбирж|moex|акци.*рф|российск.*акц|рф\b|тиньк|сбер|голуб.*фиш|фондов.*рф/i,
      market: 'moex',
    },
  ];
  for (const { re, market } of rules) {
    if (re.test(q) || re.test(text)) return market;
  }
  return undefined;
}

/**
 * Скоринг по пресетам «Рынки»: портфель, избранное, тренды UI, диверсификация.
 * В режиме momentum сильнее учитывается тренд (для запросов «что купить сейчас»).
 */
export function computeProductRecommendations(input: ProductRecommendationInput): ProductRecommendationItem[] {
  const mode: ProductRecommendationMode = input.mode ?? 'balanced';
  const { holdings, watchlistKeys, quoteTrend, presets, cashPct } = input;
  const held = new Set(holdings.map((h) => h.key));
  const mc = marketCounts(holdings);
  const nHold = holdings.length;
  const moexN = mc.moex ?? 0;
  const moexDominant = nHold > 0 && moexN / nHold >= 0.65;

  const scored = presets.map((p) => {
    const key = holdingKey(p.market, p.symbol);
    let score = mode === 'momentum' ? 38 : 48;
    const factors: string[] = [];

    if (!held.has(key)) {
      score += 14;
      factors.push('нет в портфеле — кандидат для анализа');
    } else {
      score -= 6;
      factors.push('уже есть позиция — смотреть долю и риск концентрации');
    }

    if (watchlistKeys.has(key)) {
      score += 11;
      factors.push('в избранном');
    }

    const tr = quoteTrend[key] ?? 'flat';
    if (mode === 'momentum') {
      if (tr === 'up') {
        score += 22;
        factors.push('тренд в приложении вверх — по текущим данным рынка в UI сильнее для идей покупки');
      } else if (tr === 'down') {
        score -= 6;
        factors.push('тренд в приложении вниз — выше риск продолжения слабости по данным UI');
      } else {
        score += 6;
        factors.push('тренд в приложении нейтральный');
      }
    } else {
      if (tr === 'up') {
        score += 5;
        factors.push('тренд в UI: вверх');
      } else if (tr === 'down') {
        score += 4;
        factors.push('тренд в UI: вниз — разбор просадки и рисков');
      } else {
        score += 2;
        factors.push('тренд в UI: боком');
      }
    }

    const mHave = mc[p.market] ?? 0;
    if (nHold === 0) {
      score += 8;
      factors.push('портфель пуст — знакомство с классами активов');
    } else if (mHave === 0) {
      score += 20;
      factors.push(`класс «${MARKET_TAB_LABEL[p.market]}» не представлен — диверсификация`);
    } else if (mHave === 1) {
      score += 6;
      factors.push(`мало инструментов в «${MARKET_TAB_LABEL[p.market]}»`);
    }

    if (moexDominant && p.market !== 'moex') {
      score += 9;
      factors.push('доминируют акции РФ — расширить типы рынков');
    }

    if (p.market === 'bonds' && (mc.bonds ?? 0) === 0 && nHold > 0) {
      score += 5;
      factors.push('фиксированный доход не показан — сравнить с акциями');
    }
    if (p.market === 'crypto' && (mc.crypto ?? 0) === 0 && nHold > 0) {
      score += 5;
      factors.push('крипто не представлена — отдельный профиль волатильности');
    }
    if (p.market === 'funds' && (mc.funds ?? 0) === 0 && nHold > 0) {
      score += 4;
      factors.push('ETF/фонды — пакетная диверсификация');
    }

    if (cashPct > 45) {
      score += 3;
      factors.push('много кэша — можно моделировать ввод в активы маленькими долями');
    } else if (cashPct < 8 && nHold > 0) {
      score -= 4;
      factors.push('мало кэша — проверьте буфер ликвидности');
    }

    score = Math.max(0, Math.min(100, Math.round(score)));

    const riskNote =
      p.market === 'crypto'
        ? 'Высокая волатильность; малые доли позиции.'
        : p.market === 'futures' || p.market === 'metals'
          ? 'Плечо/срочные контракты — повышенный риск.'
          : p.market === 'bonds'
            ? 'Кредитный и ставочный риск эмитента; смотрите дюрацию в карточке.'
            : 'Рыночный и специфический риск эмитента; диверсификация.';

    const simulatorHint = `Откройте ${p.symbol} в «${MARKET_TAB_LABEL[p.market]}», изучите график и смоделируйте сделку малой долей капитала (например 1–3% портфеля).`;

    return { p, score, factors, riskNote, simulatorHint };
  });

  const maxPer = mode === 'momentum' ? 4 : 3;
  const top = pickDiverseTop(scored, 8, maxPer);

  return top.map((row, i) => ({
    rank: i + 1,
    label: row.p.label,
    symbol: row.p.symbol.toUpperCase(),
    market: row.p.market,
    marketLabel: MARKET_TAB_LABEL[row.p.market],
    score: row.score,
    factors: row.factors,
    riskNote: row.riskNote,
    simulatorHint: row.simulatorHint,
  }));
}

/** Вставка перед финальной строкой снимка (маркер конца). */
export function mergeSnapshotWithProductDigest(
  snapshotLines: string[],
  digestLines: string[]
): { lines: string[] } {
  if (snapshotLines.length < 2) {
    return { lines: [...snapshotLines, ...digestLines] };
  }
  const end = snapshotLines[snapshotLines.length - 1]!;
  const body = snapshotLines.slice(0, -1);
  return { lines: [...body, ...digestLines, end] };
}

export function buildProductScoringDigestLines(
  items: ProductRecommendationItem[],
  meta?: { mode: ProductRecommendationMode; marketLabel?: string }
): string[] {
  const modeLine =
    meta?.mode === 'momentum'
      ? 'Режим: усилен вес тренда рынка в интерфейсе приложения (для запросов «что купить / что сейчас сильнее»).'
      : 'Режим: баланс диверсификации и тренда UI.';
  const scopeLine = meta?.marketLabel
    ? `Ограничение: только рынок «${meta.marketLabel}».`
    : 'Охват: все пресеты раздела «Рынки» в приложении.';
  const lines: string[] = [
    '=== Скоринг продуктов (алгоритм InvestT) ===',
    modeLine,
    scopeLine,
    'Оценены пресеты, портфель, избранное и тренды из UI. Не персональная инвестиционная рекомендация и не прогноз цены.',
    'Дай развёрнутые рекомендации по каждому пункту: зачем инструмент, риски класса, разумные шаги в портфеле. Можно добавить блок investt-tasks.',
    '',
  ];
  for (const it of items) {
    lines.push(
      `${it.rank}. ${it.symbol} — ${it.label} (${it.marketLabel}) · балл ${it.score}/100`,
      `   Факторы: ${it.factors.join('; ')}`,
      `   Риски: ${it.riskNote}`,
      ''
    );
  }
  return lines;
}

export function buildProductRecommendationIntelPayload(
  items: ProductRecommendationItem[],
  meta?: { mode: ProductRecommendationMode; marketLabel?: string }
): AdvisorIntelPayload {
  const head =
    meta?.mode === 'momentum'
      ? 'Подборка с упором на текущие тренды в приложении. Проверьте новости и ликвидность перед сделкой.'
      : 'Подборка с учётом диверсификации и трендов в приложении.';
  const scope = meta?.marketLabel ? ` Рынок: ${meta.marketLabel}.` : '';
  const sections: AdvisorIntelSection[] = [
    {
      title: 'Как читать подборку',
      body: `${head}${scope} Откройте тикер в «Рынки», оцените график и долю в портфеле.`,
    },
  ];
  for (const it of items) {
    sections.push({
      title: `${it.rank}. ${it.symbol} · ${it.label}`,
      body: [
        `Рынок: ${it.marketLabel} · условный балл ${it.score}/100`,
        '',
        `Почему в списке: ${it.factors.join(' ')}`,
        '',
        `Риски: ${it.riskNote}`,
        '',
        `Действие: ${it.simulatorHint}`,
      ].join('\n'),
    });
  }
  const syms = items.map((x) => x.symbol);
  const followUpPrompts = [
    ...syms.slice(0, 3).map((s) => `Сравни ${s} и другой тикер из моего портфеля`),
    'Разбери риски портфеля',
    'Новости по моим позициям',
    'Что такое диверсификация',
  ].filter((v, i, a) => a.indexOf(v) === i);
  return { sections, followUpPrompts };
}

export function buildLocalProductRecommendationNarrative(
  items: ProductRecommendationItem[],
  meta?: { mode: ProductRecommendationMode; marketLabel?: string }
): string {
  const modeHint =
    meta?.mode === 'momentum'
      ? 'Упор на текущие тренды в интерфейсе приложения. '
      : 'Учёт диверсификации и трендов. ';
  const scope = meta?.marketLabel ? `Только рынок: ${meta.marketLabel}. ` : '';
  const intro = `${modeHint}${scope}Не гарантия дохода и не призыв к реальным сделкам без вашей оценки рисков.\n\n`;
  const body = items
    .map((it) => {
      return (
        `${it.rank}. ${it.symbol} (${it.label}, ${it.marketLabel}) — балл ${it.score}/100.\n` +
        `${it.factors.join(' ')}\n` +
        `Риски: ${it.riskNote}\n` +
        `Шаг: ${it.simulatorHint}\n`
      );
    })
    .join('\n');
  return intro + body + '\nОткройте тикеры в «Рынки» или запросите у тренера углублённый разбор.';
}

export function flattenProductRecsToAssistantText(intel: AdvisorIntelPayload, narrative: string): string {
  return `${narrative}\n\n---\n${flattenAdvisorIntelPayload(intel)}`;
}

function wantsBuyOrMomentumPhrasing(q: string): boolean {
  return (
    /лучше купить|что купить|купить сейчас|во что вложить|куда вложить|стоит ли покупать|интересн.*покупк|взять сейчас|что взять с рынк|куда сейчас лучше|что сейчас выгодн|на что сейчас смотреть|куда направить капитал|идеи покупок|покупаем ли|какой тикер взять|что бер(ём|ем) на рынк|рынок.*рекоменд|сигнал.*покупк/i.test(
      q
    ) || /что сейчас лучше|сейчас лучше для портфел/i.test(q)
  );
}

/**
 * Запрос на подбор/рекомендации по продуктам (в т.ч. «что купить», по конкретному рынку).
 */
export function parseProductRecommendationQuery(text: string): ProductRecommendationQuery | null {
  const q = normalizeUserText(text);
  if (q.length < 5) return null;
  if (/(новост|википед)/.test(q) && !/портфел|продукт|рынк|инструмент|диверсиф|рекомендац|купить|влож/i.test(q)) {
    return null;
  }

  const buyMomentum = wantsBuyOrMomentumPhrasing(q);
  const general =
    /рекомендац|подбор|подбери|идеи для портфел|идеи в симулятор|скоринг|все продукт|по всем рынк|инструменты из рынк|куда направить капитал в демо|что посмотреть из рынк|диверсификац.*продукт|распредел.*актив|анализ.*рынк|что выбрать из|лучш.*инструмент/i.test(
      q
    ) || (/симулятор|демо/.test(q) && /купить|влож|сделк|собрать портфел/.test(q));

  if (!buyMomentum && !general) return null;

  const marketFilter = detectMarketFilterFromQuery(text);
  const mode: ProductRecommendationMode = buyMomentum ? 'momentum' : 'balanced';

  return { mode, ...(marketFilter ? { marketFilter } : {}) };
}

/** @deprecated используйте parseProductRecommendationQuery */
export function parseProductRecommendationsIntent(text: string): boolean {
  return parseProductRecommendationQuery(text) != null;
}
