import type { FlatMarketInstrument } from '../constants/marketPresets';
import { buildInstrumentFollowUpPrompts, getLocalInstrumentNarrative } from '../constants/instrumentLocalIntel';
import type { Holding } from '../types';
import type { AdvisorIntelNewsItem, AdvisorIntelPayload, AdvisorIntelSection } from '../types/advisorIntelUi';
import { flattenAdvisorIntelPayload } from '../utils/advisorIntelFormat';
import { normalizeUserText } from '../utils/advisorUserText';
import { buildAdvisorCompanyIntelBlock, type AdvisorCompanyIntelBlock } from './advisorCompanyIntel';
import { resolveInstrumentFromUserPhrase } from './advisorInstrumentResolve';

export type AdvisorCompareIntelBlock = AdvisorCompanyIntelBlock & {
  comparePeerChart: { closes: number[]; label: string };
};

/** Тренды из UI (как в разделе «Рынки») для вердикта «что сейчас сильнее по данным приложения». */
export type CompareIntelTrendContext = {
  trendA?: 'up' | 'down' | 'flat';
  trendB?: 'up' | 'down' | 'flat';
};

function clipText(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max).trim()}…`;
}

function chartImpulse(closes: number[]): number {
  if (closes.length < 2) return 0;
  const a = closes[0]!;
  const b = closes[closes.length - 1]!;
  if (a <= 0 || !Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return ((b / a) - 1) * 100;
}

function buildComparePickSection(
  a: FlatMarketInstrument,
  b: FlatMarketInstrument,
  trendA: 'up' | 'down' | 'flat' | undefined,
  trendB: 'up' | 'down' | 'flat' | undefined,
  chartA: number[],
  chartB: number[]
): AdvisorIntelSection {
  const pts = (t?: 'up' | 'down' | 'flat') => (t === 'up' ? 2 : t === 'down' ? 0 : 1);
  let sa = pts(trendA);
  let sb = pts(trendB);
  const ia = chartImpulse(chartA);
  const ib = chartImpulse(chartB);
  sa += Math.max(-2, Math.min(2, Math.round(ia / 8)));
  sb += Math.max(-2, Math.min(2, Math.round(ib / 8)));
  const tie = sa === sb;
  const pickA = sa > sb;
  let body: string;
  if (tie) {
    body =
      'По комбинации тренда из интерфейса и относительного изменения на отрезке мини-графика в приложении оба инструмента выглядят близко. Выбор зависит от горизонта, валюты и допустимого риска; сравните долю в портфеле.';
  } else if (pickA) {
    body =
      `С учётом текущего тренда в UI и динамики мини-графика сильнее по совокупности сигналов выглядит ${a.symbol.toUpperCase()} (${a.label}) по сравнению с ${b.symbol.toUpperCase()}. ` +
      `Это не прогноз цены и не персональная рекомендация брокера: проверьте новости, ликвидность и то, как инструмент ложится на ваш портфель.`;
  } else {
    body =
      `С учётом текущего тренда в UI и динамики мини-графика сильнее по совокупности сигналов выглядит ${b.symbol.toUpperCase()} (${b.label}) по сравнению с ${a.symbol.toUpperCase()}. ` +
      `Это не прогноз цены и не персональная рекомендация брокера: проверьте новости, ликвидность и то, как инструмент ложится на ваш портфель.`;
  }
  return { title: 'Какой вариант сейчас смотрится сильнее по данным приложения', body };
}

/** Сигнал «пользователь хочет сравнить инструменты/варианты» (для маршрутизации до глоссария и портфельных эвристик). */
export function wantsCompareLexeme(q: string): boolean {
  // \b в JS не всегда даёт границу для кириллицы — используем явные якоря.
  return (
    /(?:^|\s)сравн(и|ить|ите|ение|ивая|иваем)(?=\s|$)/.test(q) ||
    /\bvs\b/.test(q) ||
    /\bversus\b/.test(q) ||
    /(?:^|\s)против(?:\s|$)/.test(q) ||
    /чем отличается/.test(q) ||
    /что лучше|или лучше/.test(q) ||
    /(?:^|\s)отличия(?:\s|$)/.test(q) ||
    /(?:^|\s)поставь\s+.+\s+рядом/.test(q) ||
    /(?:^|\s)compare(?:\s|$)/i.test(q) ||
    /\ba\/b\b/i.test(q)
  );
}

/**
 * Два разных ликвидных инструмента из пресетов/портфеля для сравнительной справки в чате.
 */
export function parseCompareIntelIntent(
  text: string,
  presets: FlatMarketInstrument[],
  holdings: Holding[]
): { a: FlatMarketInstrument; b: FlatMarketInstrument } | null {
  const q = normalizeUserText(text);
  if (!wantsCompareLexeme(q)) return null;

  // «Расскажи про сбер и газпром» без сравнения — обрабатывается parsePublicIntelIntent (одна сущность или wiki).
  if (
    /(расскажи\s+про|что такое).*(и|vs|против)/.test(q) &&
    !/(?:^|\s)сравн(и|ить|ите)/.test(q) &&
    !/\bvs\b|versus|против|отличи|лучше/.test(q)
  ) {
    return null;
  }

  let rest = text.trim();
  rest = rest
    .replace(/^(сравни|сравнить|сравните|сравни мне|сравни пожалуйста|чем отличается|что лучше)\s+/i, '')
    .replace(/^(compare|comparison)\s+/i, '')
    .replace(/^между\s+/i, '')
    .trim();

  let left = '';
  let right = '';
  let matched = false;

  const splitRe = /\s+(?:и|vs|versus|против|\/)\s+/i;
  const parts = rest.split(splitRe);
  if (parts.length >= 2) {
    left = parts[0]!.trim();
    right = parts.slice(1).join(' ').trim();
    if (left && right) matched = true;
  }

  if (!matched) {
    const pair = rest.match(/\b([\p{L}][\p{L}\p{N}.\-]{1,14})\s+([\p{L}][\p{L}\p{N}.\-]{1,14})\b/u);
    if (pair) {
      left = pair[1]!.trim();
      right = pair[2]!.trim();
      matched = true;
    }
  }

  if (!matched || !left || !right) return null;

  const a = resolveInstrumentFromUserPhrase(left, text, presets, holdings);
  const b = resolveInstrumentFromUserPhrase(right, text, presets, holdings);
  if (!a || !b) return null;
  if (a.market === b.market && a.symbol.toUpperCase() === b.symbol.toUpperCase()) return null;
  return { a, b };
}

/**
 * Запрос про отличия акций и облигаций без конкретных тикеров (после неудачного parseCompareIntelIntent).
 */
export function parseStockVsBondConceptIntent(text: string): boolean {
  const q = normalizeUserText(text);
  const stock = /акци|акций|акциям|долев|equity|\bstock\b|акционер/.test(q);
  const bond =
    /облигац|офз|bond|\bdebt\b|купон|номинал|погашен|дюрац|duration|fixed income/.test(q);
  if (!stock || !bond) return false;
  const wants =
    /(?:^|\s)сравн(и|ить|ите|ение)/.test(q) ||
    /\bvs\b/.test(q) ||
    /versus/.test(q) ||
    /(?:^|\s)против(?:\s|$)/.test(q) ||
    /чем отличается/.test(q) ||
    /разниц/.test(q) ||
    /(?:^|\s)отличия/.test(q) ||
    /что лучше/.test(q) ||
    /что такое/.test(q) ||
    /в чем разница/.test(q);
  return wants;
}

function pickQuoteSection(sections: AdvisorIntelSection[], titleNeedles: string[]): AdvisorIntelSection | null {
  const low = titleNeedles.map((n) => n.toLowerCase());
  for (const s of sections) {
    const t = s.title.toLowerCase();
    if (low.some((n) => t.includes(n))) return s;
  }
  return null;
}

function mergeNews(a?: AdvisorIntelNewsItem[], b?: AdvisorIntelNewsItem[]): AdvisorIntelNewsItem[] | undefined {
  const seen = new Set<string>();
  const out: AdvisorIntelNewsItem[] = [];
  for (const arr of [a, b]) {
    if (!arr) continue;
    for (const n of arr) {
      const u = n.url.trim();
      if (!u || seen.has(u)) continue;
      seen.add(u);
      out.push(n);
      if (out.length >= 8) return out;
    }
  }
  return out.length ? out : undefined;
}

/**
 * Параллельно собирает две карточки справки и склеивает в один блок сравнения с вердиктом по данным приложения.
 */
export async function buildAdvisorCompareIntelBlock(
  a: FlatMarketInstrument,
  b: FlatMarketInstrument,
  trendCtx?: CompareIntelTrendContext
): Promise<AdvisorCompareIntelBlock> {
  const [ba, bb] = await Promise.all([buildAdvisorCompanyIntelBlock(a), buildAdvisorCompanyIntelBlock(b)]);

  const introBody = [
    `Сравнение по данным InvestT (не персональная инвестиционная рекомендация и не прогноз цены).`,
    '',
    `• ${a.symbol.toUpperCase()} (${a.market}): ${clipText(getLocalInstrumentNarrative(a), 320)}`,
    '',
    `• ${b.symbol.toUpperCase()} (${b.market}): ${clipText(getLocalInstrumentNarrative(b), 320)}`,
    '',
    'Ориентиры для разбора: класс актива и валюта котировки, ликвидность, дивидендная/купонная логика (если есть), чувствительность к макро и курсу, размер позиции в симуляторе и диверсификация.',
  ].join('\n');

  const sections: AdvisorIntelSection[] = [
    { title: `Сравнение: ${a.label} и ${b.label}`, body: introBody },
    buildComparePickSection(
      a,
      b,
      trendCtx?.trendA,
      trendCtx?.trendB,
      ba.chartCloses,
      bb.chartCloses
    ),
  ];

  const descA = ba.intelPayload.sections.find((s) => s.title === 'Готовое описание');
  const descB = bb.intelPayload.sections.find((s) => s.title === 'Готовое описание');
  if (descA) sections.push({ title: `${a.symbol.toUpperCase()}: локально в приложении`, body: descA.body });
  if (descB) sections.push({ title: `${b.symbol.toUpperCase()}: локально в приложении`, body: descB.body });

  const qA = pickQuoteSection(ba.intelPayload.sections, ['котировк', 'цена']);
  const qB = pickQuoteSection(bb.intelPayload.sections, ['котировк', 'цена']);
  if (qA) sections.push({ title: `${a.symbol.toUpperCase()}: рынок`, body: qA.body });
  if (qB) sections.push({ title: `${b.symbol.toUpperCase()}: рынок`, body: qB.body });

  const issA = ba.intelPayload.sections.find((s) => /эмитент|moex iss|фонд \(moex/i.test(s.title));
  const issB = bb.intelPayload.sections.find((s) => /эмитент|moex iss|фонд \(moex/i.test(s.title));
  if (issA) sections.push({ title: `${a.symbol.toUpperCase()}: карточка эмитента`, body: clipText(issA.body, 1200) });
  if (issB) sections.push({ title: `${b.symbol.toUpperCase()}: карточка эмитента`, body: clipText(issB.body, 1200) });

  sections.push({
    title: 'Как продолжить в InvestT',
    body: `• «Новости по ${a.symbol.toUpperCase()}» / «Новости по ${b.symbol.toUpperCase()}»\n• Полный график и сделки в симуляторе\n• Повторить сравнение с другим тикером из «Рынки»`,
  });

  const newsItems = mergeNews(ba.intelPayload.newsItems, bb.intelPayload.newsItems);
  if (newsItems?.length) {
    sections.push({
      title: 'Новости (оба тикера, агрегатор)',
      body: 'Заголовки ниже — не инвестиционная рекомендация. Откройте источник для деталей.',
    });
  }

  const fuRaw = [...buildInstrumentFollowUpPrompts(a), ...buildInstrumentFollowUpPrompts(b)];
  const followUpPrompts = [...new Set(fuRaw)].slice(0, 8);

  const intelPayload: AdvisorIntelPayload = {
    sections,
    ...(newsItems?.length ? { newsItems } : {}),
    followUpPrompts,
  };

  return {
    text: flattenAdvisorIntelPayload(intelPayload),
    chartCloses: ba.chartCloses,
    intelPayload,
    comparePeerChart: {
      closes: bb.chartCloses,
      label: b.symbol.toUpperCase(),
    },
  };
}
