/** Краткие справки из Википедии (открытый API, без ключа). */

import type { FlatMarketInstrument } from '../constants/marketPresets';
import { fetchWithTimeout } from '../utils/fetchWithTimeout';

/** Англоязычный запрос для en.wikipedia (часть тикеров MOEX). */
const MOEX_SYMBOL_EN: Record<string, string> = {
  SBER: 'Sberbank',
  SBERP: 'Sberbank',
  GAZP: 'Gazprom',
  LKOH: 'Lukoil',
  GMKN: 'Norilsk Nickel',
  NLMK: 'NLMK',
  ROSN: 'Rosneft',
  NVTK: 'Novatek',
  TATN: 'Tatneft',
  TATNP: 'Tatneft',
  CHMF: 'Severstal',
  MAGN: 'Magnitogorsk Iron and Steel Works',
  AFKS: 'AFK Sistema',
  TCSG: 'TCS Group',
  VTBR: 'VTB Bank',
  MGNT: 'Magnit',
  MTSS: 'Mobile TeleSystems',
  MOEX: 'Moscow Exchange',
  PLZL: 'Polyus',
  PIKK: 'PIK Group',
  RTKM: 'Rostelecom',
  YNDX: 'Yandex',
  OZON: 'Ozon',
  VKCO: 'VK (company)',
  AFLT: 'Aeroflot',
  HYDR: 'RusHydro',
  IRAO: 'Inter RAO',
  FEES: 'Federal Grid Company',
  ALRS: 'Alrosa',
  RUAL: 'Rusal',
  X5: 'X5 Retail Group',
  DOMRF: 'Dom.rf',
};

export function englishWikipediaSearchQuery(p: FlatMarketInstrument): string {
  if (p.market === 'crypto') {
    return p.label.replace(/\s*\([^)]*\)/g, '').trim() || p.symbol.replace(/USDT$/i, '');
  }
  if (p.market === 'global') {
    return p.label.split('(')[0].trim();
  }
  if (p.market === 'moex') {
    return MOEX_SYMBOL_EN[p.symbol.toUpperCase()] ?? p.label;
  }
  if (p.market === 'bonds' || p.market === 'funds') {
    return p.label.split(/\s+/)[0] ?? p.label;
  }
  if (p.market === 'futures' || p.market === 'metals') {
    return p.label;
  }
  return p.label;
}

type WikiRestSummary = {
  type?: string;
  title?: string;
  extract?: string;
  content_urls?: { desktop?: { page?: string } };
};

async function wikiSearchTitles(lang: 'ru' | 'en', query: string, limit: number): Promise<string[]> {
  const safeLimit = Math.min(12, Math.max(1, Math.round(limit)));
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query.slice(0, 280)
  )}&format=json&srlimit=${safeLimit}&origin=*`;
  const res = await fetchWithTimeout(url, { timeoutMs: 10_000 });
  if (!res.ok) throw new Error(`Поиск Wikipedia (${lang}): ${res.status}`);
  const j = (await res.json()) as { query?: { search?: { title: string }[] } };
  const list = j.query?.search ?? [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of list) {
    const t = row.title?.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

async function wikiSummaryByTitle(lang: 'ru' | 'en', title: string): Promise<WikiRestSummary | null> {
  const enc = encodeURIComponent(title.replace(/ /g, '_'));
  const res = await fetchWithTimeout(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${enc}`, {
    timeoutMs: 10_000,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Сводка Wikipedia (${lang}): ${res.status}`);
  return (await res.json()) as WikiRestSummary;
}

function normalizeExtract(s: string | undefined): string | null {
  if (!s?.trim()) return null;
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > 1400 ? `${t.slice(0, 1400)}…` : t;
}

/** Подсказка для en.wikipedia по русскому/разговорному названию компании. */
const SUBJECT_EN_HINT: Record<string, string> = {
  сбербанк: 'Sberbank',
  сбер: 'Sberbank',
  роснефть: 'Rosneft',
  газпром: 'Gazprom',
  лукойл: 'Lukoil',
  яндекс: 'Yandex',
  эпл: 'Apple Inc.',
  эппл: 'Apple Inc.',
  аппл: 'Apple Inc.',
  apple: 'Apple Inc.',
  микрософт: 'Microsoft',
  microsoft: 'Microsoft',
  тесла: 'Tesla, Inc.',
  нвидиа: 'Nvidia',
  биткоин: 'Bitcoin',
  биткойн: 'Bitcoin',
  эфириум: 'Ethereum',
  эфир: 'Ethereum',
  золото: 'Gold',
  серебро: 'Silver',
  платина: 'Platinum',
  нефть: 'Petroleum',
  палладий: 'Palladium',
  медь: 'Copper',
  инфляция: 'Inflation',
  дивиденд: 'Dividend',
  облигация: 'Bond (finance)',
  акция: 'Stock',
  фьючерс: 'Futures contract',
};

export function wikipediaEnglishHintForSubjectPhrase(phrase: string): string | undefined {
  const k = phrase.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!k) return undefined;
  if (SUBJECT_EN_HINT[k]) return SUBJECT_EN_HINT[k];
  const first = k.split(/\s+/)[0] ?? '';
  if (first && SUBJECT_EN_HINT[first]) return SUBJECT_EN_HINT[first];
  return undefined;
}

/**
 * Достаёт тему из «что такое X», «расскажи про X», what is X (после normalizeUserText для q необязательно).
 */
export function extractWikipediaIntelSubject(raw: string, normalizedQ: string): string | null {
  const t = raw.trim();
  const stripTail = (s: string) =>
    s
      .replace(/\s+(пожалуйста|плиз|pls|please)\s*$/i, '')
      .replace(/[?!.]+$/g, '')
      .trim();

  const tryPatterns = (s: string): string | null => {
    const patterns: RegExp[] = [
      /^(?:что\s+такое|что\s+за|кто\s+такой|кто\s+такая|кто\s+такие)\s+(.+)$/i,
      /^(?:объясни|опиши)(?:\s+мне)?\s+что\s+такое\s+(.+)$/i,
      /^(?:расскажи(?:\s+мне)?|объясни|опиши)\s+(?:про|о|об)\s+(?:компанию\s+)?(.+)$/i,
      /^(?:инфо|информация|справка)\s+про\s+(.+)$/i,
      /^(?:дай|нужна|нужно)\s+(?:мне\s+)?(?:инфу|информацию|справку)\s+про\s+(.+)$/i,
      /^(?:что\s+знаешь|что\s+вы\s+знаете)\s+про\s+(.+)$/i,
      /^(?:интересует|интересно)\s+(.+)$/i,
      /^(?:поясни|узнай|найди)(?:\s+инфо)?\s+про\s+(.+)$/i,
      /^о\s+компании\s+(.+)$/i,
      /^what\s+is\s+(.+)$/i,
      /^tell\s+me\s+about\s+(.+)$/i,
      /^who\s+is\s+(.+)$/i,
    ];
    const low = s.toLowerCase().trim();
    for (const re of patterns) {
      const m = low.match(re);
      if (m?.[1]) {
        const inner = stripTail(m[1].trim());
        if (inner.length >= 2 && inner.length <= 120) return inner;
      }
    }
    return null;
  };

  const fromRaw = tryPatterns(t.toLowerCase());
  if (fromRaw) return fromRaw;
  return tryPatterns(normalizedQ.trim());
}

async function wikiFirstUsableBrief(lang: 'ru' | 'en', titles: string[], maxChecks: number): Promise<WikipediaBrief | null> {
  const n = Math.min(maxChecks, titles.length);
  for (let i = 0; i < n; i++) {
    const title = titles[i]!;
    try {
      const sum = await wikiSummaryByTitle(lang, title);
      if (!sum?.title) continue;
      if (sum.type === 'disambiguation') continue;
      const ex = normalizeExtract(sum.extract);
      if (ex) {
        return {
          title: sum.title,
          extract: ex,
          url:
            sum.content_urls?.desktop?.page ??
            `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
          lang,
        };
      }
    } catch {
      /* next title */
    }
  }
  return null;
}

function uniqStrings(xs: string[]): string[] {
  const out: string[] = [];
  const s = new Set<string>();
  for (const x of xs) {
    const t = x.trim();
    if (!t || s.has(t)) continue;
    s.add(t);
    out.push(t);
  }
  return out;
}

export type WikipediaBrief = {
  title: string;
  extract: string;
  url: string;
  lang: 'ru' | 'en';
};

/**
 * Ищет статью: сначала ru (несколько результатов поиска, пропуск дизамбигов), затем en.
 */
export async function wikipediaLookupBest(primaryRu: string, primaryEn?: string): Promise<WikipediaBrief | null> {
  const ruQ = primaryRu.trim();
  const rawEn = primaryEn?.trim();
  const explicitEn = rawEn && rawEn.length > 0 ? rawEn : undefined;
  const hintedEn = wikipediaEnglishHintForSubjectPhrase(ruQ);
  const latinSubject = ruQ && !/[а-яё]/i.test(ruQ);
  const enQ = (explicitEn ?? hintedEn ?? (latinSubject ? ruQ : '')).trim();
  if (!ruQ && !enQ) return null;

  const ruVariants = uniqStrings(
    ruQ
      ? [
          ruQ,
          `${ruQ} компания`,
          /^[а-яё\s-]+$/i.test(ruQ) ? `${ruQ} (компания)` : '',
          `${ruQ} организация`,
          ruQ.length <= 8 && /^[а-яё-]+$/i.test(ruQ) ? `${ruQ} банк` : '',
        ].filter(Boolean)
      : []
  );

  try {
    for (const variant of ruVariants.slice(0, 5)) {
      const titles = await wikiSearchTitles('ru', variant, 10);
      const brief = await wikiFirstUsableBrief('ru', titles, 6);
      if (brief) return brief;
    }
  } catch {
    /* continue */
  }

  const ruLatinQueries = uniqStrings(
    [hintedEn, explicitEn, latinSubject ? ruQ : ''].filter(Boolean) as string[]
  );
  try {
    for (const variant of ruLatinQueries.slice(0, 3)) {
      if (/^[а-яё\s]+$/i.test(variant)) continue;
      const titles = await wikiSearchTitles('ru', variant, 10);
      const brief = await wikiFirstUsableBrief('ru', titles, 6);
      if (brief) return brief;
    }
  } catch {
    /* try en */
  }

  const enHasSuffix = /\b(company|corporation|inc\.?|ltd\.?)\b/i.test(enQ);
  const enVariants = uniqStrings(
    enQ ? [enQ, ...(enHasSuffix ? [] : [`${enQ} company`, `${enQ} corporation`])] : []
  );

  try {
    for (const variant of enVariants.slice(0, 3)) {
      const titles = await wikiSearchTitles('en', variant, 10);
      const brief = await wikiFirstUsableBrief('en', titles, 6);
      if (brief) return brief;
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Для UI на русском: тело статьи только с ru.wikipedia; при отсутствии — ссылка на en без вставки английского текста.
 */
export async function wikipediaLookupForRussianUi(
  primaryRu: string,
  primaryEn?: string
): Promise<{ russian: WikipediaBrief | null; englishArticleUrl?: string; englishTitle?: string }> {
  const b = await wikipediaLookupBest(primaryRu, primaryEn);
  if (!b) return { russian: null };
  if (b.lang === 'ru') return { russian: b };
  try {
    const titles = await wikiSearchTitles('ru', b.title, 10);
    const ruBrief = await wikiFirstUsableBrief('ru', titles, 6);
    if (ruBrief) return { russian: ruBrief };
  } catch {
    /* fall through */
  }
  try {
    const stripped = b.title.replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (stripped.length >= 3 && stripped !== b.title) {
      const titles = await wikiSearchTitles('ru', stripped, 8);
      const ruBrief = await wikiFirstUsableBrief('ru', titles, 6);
      if (ruBrief) return { russian: ruBrief };
    }
  } catch {
    /* fall through */
  }
  return { russian: null, englishArticleUrl: b.url, englishTitle: b.title };
}
