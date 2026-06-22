import type { FlatMarketInstrument } from '../constants/marketPresets';
import type { AdvisorIntelNewsItem, AdvisorIntelPayload, AdvisorIntelSection } from '../types/advisorIntelUi';
import { flattenAdvisorIntelPayload } from '../utils/advisorIntelFormat';
import {
  fetchMoexCandles,
  fetchMoexCompanyProfile,
  fetchMoexSharePrice,
  MOEX_BOARD_TQBR,
  moexBoardForAppMarket,
  type MoexCompanyProfile,
} from './moex';
import { fetchBinanceKlines, fetchBinanceTicker24h } from './binance';
import { fetchGlobalCandles, fetchGlobalLastClose } from './globalStocks';
import { fetchGoogleNewsRss, formatNewsFetchError } from './newsRss';
import { loadBlockedDomains } from './newsUserData';
import { filterNewsByBlockedDomains, formatNewsMetaLine, normalizeNewsPreviewText, onlyRecent24h } from '../utils/newsFormat';
import { buildInstrumentFollowUpPrompts, getLocalInstrumentNarrative } from '../constants/instrumentLocalIntel';
import { englishWikipediaSearchQuery, wikipediaLookupForRussianUi, type WikipediaBrief } from './wikipediaBrief';
import { fetchDuckDuckGoBrief } from './openWebBrief';
import { withTimeout } from '../utils/withTimeout';

export type AdvisorCompanyIntelBlock = {
  /** Плоский текст: озвучка, копирование, API */
  text: string;
  chartCloses: number[];
  intelPayload: AdvisorIntelPayload;
};

const INTEL_BLOCK_TTL_MS = 5 * 60 * 1000;
const intelBlockCache = new Map<string, { at: number; val: AdvisorCompanyIntelBlock }>();

const LISTED_MARKETS = new Set<FlatMarketInstrument['market']>(['moex', 'global', 'crypto', 'funds']);

export function isListedInstrumentForIntelCard(p: FlatMarketInstrument): boolean {
  return LISTED_MARKETS.has(p.market);
}

/**
 * Один однозначный пресет по короткому запросу («SBMX», «TMOS голубые фишки») — для справки без длинной фразы.
 */
export function findUniquePresetByProductQuery(
  normalizedQuery: string,
  presets: FlatMarketInstrument[]
): FlatMarketInstrument | undefined {
  const n = normalizedQuery
    .replace(/[^\p{L}\p{N}\s./+—\-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (n.length < 2 || n.length > 64) return undefined;
  const cands = presets.filter((p) => {
    const sym = p.symbol.toLowerCase();
    const lab = p.label.toLowerCase();
    if (sym === n) return true;
    if (lab === n) return true;
    if (lab.startsWith(`${n} `) || lab.startsWith(`${n}(`)) return true;
    if (lab.endsWith(` ${n}`) || lab.includes(`(${n})`)) return true;
    return false;
  });
  if (cands.length !== 1) return undefined;
  return cands[0];
}

/** Сопоставить фразу пользователя («сбер», «сбербанк», «роснефть») с пресетом. */
export function matchPresetByIntelSubject(subject: string, presets: FlatMarketInstrument[]): FlatMarketInstrument | undefined {
  const s = subject.trim().toLowerCase().replace(/\s+/g, ' ');
  if (s.length < 2) return undefined;
  const bySym = presets.find((p) => p.symbol.toLowerCase() === s);
  if (bySym) return bySym;
  const byLabel = presets.find((p) => p.label.toLowerCase() === s);
  if (byLabel) return byLabel;
  const byLabelContains = presets.filter((p) => {
    const L = p.label.toLowerCase();
    return s.length >= 4 && L.includes(s);
  });
  if (byLabelContains.length === 1) return byLabelContains[0];
  if (byLabelContains.length > 1) {
    const moexEq = byLabelContains.find((p) => p.market === 'moex' && /^[A-Z]{1,6}$/i.test(p.symbol));
    if (moexEq) return moexEq;
  }
  const moexPrefix = presets.find((p) => p.market === 'moex' && p.label.toLowerCase().startsWith(s));
  if (moexPrefix) return moexPrefix;
  if (/^сбер/.test(s)) return presets.find((p) => p.market === 'moex' && p.symbol === 'SBER');
  if (/^газпр/.test(s)) return presets.find((p) => p.market === 'moex' && p.symbol === 'GAZP');
  if (/^лукойл|^лукоил/.test(s)) return presets.find((p) => p.market === 'moex' && p.symbol === 'LKOH');
  if (/^роснеф/.test(s)) return presets.find((p) => p.market === 'moex' && p.symbol === 'ROSN');
  return undefined;
}

function metricLine(metrics: { label: string; value: string }[], ...needles: string[]): string | null {
  const low = needles.map((n) => n.toLowerCase());
  for (const { label, value } of metrics) {
    const l = label.toLowerCase();
    if (!value?.trim()) continue;
    if (low.some((n) => l.includes(n))) return `${label}: ${value.trim()}`;
  }
  return null;
}

function candlesToCloses(candles: { close: number }[], max = 48): number[] {
  if (candles.length === 0) return [];
  const slice = candles.slice(-max);
  return slice.map((c) => c.close).filter((x) => Number.isFinite(x) && x > 0);
}

function briefSnippet(text: string, max = 520): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf('. ');
  return (sp > 220 ? cut.slice(0, sp + 1) : `${cut}…`).trim();
}

function roughTextOverlap(a: string, b: string): boolean {
  const A = a.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 140);
  const B = b.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 140);
  if (A.length < 28 || B.length < 28) return false;
  return A.includes(B.slice(0, 64)) || B.includes(A.slice(0, 64));
}

function appendRussianWikipediaSection(sections: AdvisorIntelSection[], wiki: WikipediaBrief) {
  sections.push({
    title: 'Википедия (рус.)',
    body: `${wiki.extract}\n\nОткрыть: ${wiki.url}`,
  });
}

/**
 * Собирает блок: краткое описание (несколько источников), биржа/цена/график, идеи в приложении, Википедия, новости.
 * Повторные запросы по тому же тикеру в течение ~5 минут отдаются из памяти (меньше нагрузки на API).
 */
export async function buildAdvisorCompanyIntelBlock(p: FlatMarketInstrument): Promise<AdvisorCompanyIntelBlock> {
  const key = `${p.market}:${p.symbol.toUpperCase()}`;
  const hit = intelBlockCache.get(key);
  if (hit && Date.now() - hit.at < INTEL_BLOCK_TTL_MS) return hit.val;
  const val = await buildAdvisorCompanyIntelBlockUncached(p);
  intelBlockCache.set(key, { at: Date.now(), val });
  return val;
}

async function buildAdvisorCompanyIntelBlockUncached(p: FlatMarketInstrument): Promise<AdvisorCompanyIntelBlock> {
  const cap = `${p.label} (${p.symbol})`;
  const marketRu =
    p.market === 'moex'
      ? 'MOEX, акции РФ (TQBR)'
      : p.market === 'global'
        ? 'Глобальный рынок (Yahoo)'
        : p.market === 'crypto'
          ? 'Крипто (Binance)'
          : p.market === 'funds'
            ? 'MOEX, фонды (TQTF)'
            : String(p.market);

  const sections: AdvisorIntelSection[] = [];
  sections.push({
    title: 'Готовое описание',
    body: getLocalInstrumentNarrative(p),
  });
  sections.push({
    title: 'Обзор',
    body: `${cap}\nРежим: ${marketRu}\n\nДалее — данные биржи и внешние источники. Учебный режим, не рекомендация к сделке.`,
  });

  let chartCloses: number[] = [];
  let profileForIss: MoexCompanyProfile | null = null;
  const enSearch = englishWikipediaSearchQuery(p);

  const [wikiUi, ddgRu, ddgEn] = await Promise.all([
    withTimeout(wikipediaLookupForRussianUi(p.label, enSearch), 18_000, { russian: null as WikipediaBrief | null }),
    withTimeout(fetchDuckDuckGoBrief(p.label), 8_000, null),
    withTimeout(fetchDuckDuckGoBrief(enSearch), 8_000, null),
  ]);

  try {
    if (p.market === 'moex') {
      const board = moexBoardForAppMarket('moex') ?? MOEX_BOARD_TQBR;
      const [profile, pxPack, candles] = await Promise.all([
        withTimeout(fetchMoexCompanyProfile(p.symbol, board), 12_000, null),
        withTimeout(fetchMoexSharePrice(p.symbol).catch(() => null), 10_000, null),
        withTimeout(fetchMoexCandles(p.symbol, 60, 48, board).catch(() => []), 14_000, [] as Awaited<ReturnType<typeof fetchMoexCandles>>),
      ]);
      profileForIss = profile;
      chartCloses = candlesToCloses(candles, 48);
      if (profile) {
        const snip = briefSnippet(profile.aboutText);
        const metricsBody: string[] = [snip];
        if (profile.primaryMetrics.length) {
          metricsBody.push('', ...profile.primaryMetrics.map((m) => `${m.label}: ${m.value}`));
        }
        const founded =
          metricLine(profile.allMetrics, 'основан', 'год образован', 'регистрац', 'дата регистра', 'учрежден') ??
          metricLine(profile.allMetrics, 'деятельност', 'сфер', 'отрасл', 'вид деятельности');
        const indexLine =
          metricLine(profile.allMetrics, 'индекс', 'imoex', 'мосбирж', 'входит в', 'биржевой индекс', 'index') ??
          metricLine(profile.allMetrics, 'листинг', 'listlevel');
        if (founded) metricsBody.push('', founded);
        if (indexLine) metricsBody.push(indexLine);
        sections.push({ title: 'Эмитент (MOEX ISS)', body: metricsBody.join('\n') });
        if (profile.aboutText.replace(/\s+/g, ' ').trim().length > snip.length + 40) {
          sections.push({ title: 'Полное описание в карточке биржи', body: profile.aboutText });
        }
      }
      if (pxPack) {
        sections.push({
          title: 'Котировки',
          body: `${pxPack.price.toFixed(2)} \u20bd${pxPack.changePct != null ? ` (${pxPack.changePct >= 0 ? '+' : ''}${pxPack.changePct.toFixed(2)}% к закрытию)` : ''}\nИсточник: MOEX`,
        });
      } else if (chartCloses.length) {
        sections.push({
          title: 'Котировки',
          body: `По свечам: ${chartCloses[chartCloses.length - 1]!.toFixed(2)} \u20bd`,
        });
      }
    } else if (p.market === 'global') {
      const [px, candles] = await Promise.all([
        withTimeout(fetchGlobalLastClose(p.symbol).catch(() => null), 12_000, null),
        withTimeout(fetchGlobalCandles(p.symbol, 5).catch(() => []), 14_000, [] as Awaited<ReturnType<typeof fetchGlobalCandles>>),
      ]);
      chartCloses = candlesToCloses(candles, 60);
      if (px) {
        sections.push({
          title: 'Котировки',
          body: `${px.name}\nПоследняя цена (${px.source}): ${px.price.toFixed(2)}${px.source.includes('Yahoo') ? ' USD' : ''}${px.changePct != null ? ` (${px.changePct >= 0 ? '+' : ''}${px.changePct.toFixed(2)}%)` : ''}`,
        });
      }
    } else if (p.market === 'crypto') {
      const [t24, kl] = await Promise.all([
        withTimeout(fetchBinanceTicker24h(p.symbol).catch(() => null), 10_000, null),
        withTimeout(fetchBinanceKlines(p.symbol, '1h', 48).catch(() => []), 12_000, [] as Awaited<ReturnType<typeof fetchBinanceKlines>>),
      ]);
      chartCloses = candlesToCloses(kl, 48);
      if (t24) {
        sections.push({
          title: 'Котировки',
          body: `${t24.price.toLocaleString('ru-RU', { maximumFractionDigits: 8 })} USDT\nИзменение 24ч: ${t24.changePct >= 0 ? '+' : ''}${t24.changePct.toFixed(2)}%\nИсточник: Binance`,
        });
      }
    } else if (p.market === 'funds') {
      const board = moexBoardForAppMarket('funds');
      if (board) {
        const [profile, candles] = await Promise.all([
          withTimeout(fetchMoexCompanyProfile(p.symbol, board).catch(() => null), 12_000, null),
          withTimeout(fetchMoexCandles(p.symbol, 24, 40, board).catch(() => []), 14_000, [] as Awaited<ReturnType<typeof fetchMoexCandles>>),
        ]);
        profileForIss = profile;
        chartCloses = candlesToCloses(candles, 40);
        if (profile) {
          sections.push({ title: 'Фонд (MOEX ISS)', body: briefSnippet(profile.aboutText, 900) });
          if (profile.aboutText.replace(/\s+/g, ' ').trim().length > 520) {
            sections.push({ title: 'Полное описание', body: profile.aboutText });
          }
        }
        if (chartCloses.length) {
          sections.push({
            title: 'Котировки',
            body: `По дневным свечам: ${chartCloses[chartCloses.length - 1]!.toFixed(4)}`,
          });
        }
      }
    }
  } catch (e) {
    sections.push({
      title: 'Биржа',
      body: `Не удалось загрузить часть данных: ${e instanceof Error ? e.message : 'ошибка'}.`,
    });
  }

  const ddg = ddgRu ?? ddgEn;
  const issLead = profileForIss ? briefSnippet(profileForIss.aboutText) : '';
  const wikiRuExtract = wikiUi.russian?.extract;
  if (ddg?.text && (!issLead || !roughTextOverlap(issLead, ddg.text)) && (!wikiRuExtract || !roughTextOverlap(wikiRuExtract, ddg.text))) {
    sections.push({
      title: `Ещё из открытых данных (${ddg.source})`,
      body: `${ddg.text}${ddg.url ? `\n\n${ddg.url}` : ''}`,
    });
  }

  if (chartCloses.length >= 2) {
    const first = chartCloses[0]!;
    const last = chartCloses[chartCloses.length - 1]!;
    const ch = ((last - first) / first) * 100;
    sections.push({
      title: 'Динамика на графике',
      body: `Ниже в сообщении — мини-график (${chartCloses.length} точек). Изменение за отрезок: ${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%.`,
    });
  } else {
    sections.push({
      title: 'График',
      body: 'За выбранный период нет точек (нет торгов, таймаут или сеть).',
    });
  }

  const sym = p.symbol.toUpperCase();
  sections.push({
    title: 'В приложении InvestT',
    body: `• Спросить: «Новости по ${sym}»\n• «Сравни ${sym} и GAZP»\n• Открыть тикер в «Рынки»: полный график и сделки в симуляторе`,
  });

  if (wikiUi.russian) {
    appendRussianWikipediaSection(sections, wikiUi.russian);
  } else if (wikiUi.englishArticleUrl) {
    sections.push({
      title: 'Википедия',
      body: `Краткого русскоязычного текста в выдаче нет. Полная статья на английском (оригинал): ${wikiUi.englishArticleUrl}${wikiUi.englishTitle ? `\nЗаголовок: ${wikiUi.englishTitle}` : ''}\n\nТекст на английском в чат не копируем — откройте ссылку в браузере.`,
    });
  }

  let newsItems: AdvisorIntelNewsItem[] | undefined;
  try {
    const blocked = await loadBlockedDomains();
    const q = `${p.label} ${p.symbol} акции компания`.slice(0, 200);
    const itemsRaw = await fetchGoogleNewsRss(q, 14, { timeoutMs: 26_000 });
    let items = filterNewsByBlockedDomains(itemsRaw, blocked);
    items = onlyRecent24h(items).slice(0, 6);
    if (items.length > 0) {
      newsItems = items.map((it) => ({
        title: it.title,
        metaLine: formatNewsMetaLine(it),
        preview: it.description ? normalizeNewsPreviewText(it.description).slice(0, 200) : undefined,
        url: it.link,
      }));
      sections.push({
        title: 'Свежие новости',
        body: 'Заголовки из агрегатора (не рекомендация). Нажмите карточку, чтобы открыть источник.',
      });
    } else {
      sections.push({
        title: 'Новости',
        body: 'По этому запросу заголовков сейчас нет или лента недоступна.',
      });
    }
  } catch (e) {
    sections.push({ title: 'Новости', body: formatNewsFetchError(e) });
  }

  sections.push({
    title: 'Источники',
    body: 'MOEX ISS (если есть), DuckDuckGo, Википедия; котировки — биржи и API приложения.',
  });

  const followUpPrompts = buildInstrumentFollowUpPrompts(p);
  const intelPayload: AdvisorIntelPayload = {
    sections,
    ...(newsItems?.length ? { newsItems } : {}),
    followUpPrompts,
  };
  return { text: flattenAdvisorIntelPayload(intelPayload), chartCloses, intelPayload };
}

/** Для тестов или принудительного обновления после смены логики. */
export function clearAdvisorCompanyIntelBlockCache(): void {
  intelBlockCache.clear();
}
