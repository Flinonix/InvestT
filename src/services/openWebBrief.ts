import type { AdvisorIntelPayload, AdvisorIntelSection } from '../types/advisorIntelUi';
import { flattenAdvisorIntelPayload } from '../utils/advisorIntelFormat';
import { fetchWithTimeout } from '../utils/fetchWithTimeout';
import { withTimeout } from '../utils/withTimeout';
import { wikipediaLookupForRussianUi, type WikipediaBrief } from './wikipediaBrief';

export type OpenWebSnippet = {
  text: string;
  source: string;
  url?: string;
};

/** Краткий абстракт из Instant Answer API DuckDuckGo (без ключа). */
export async function fetchDuckDuckGoBrief(query: string): Promise<OpenWebSnippet | null> {
  const q = query.trim().slice(0, 220);
  if (q.length < 2) return null;
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`;
  try {
    const res = await fetchWithTimeout(url, { timeoutMs: 10_000 });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      AbstractText?: string;
      AbstractURL?: string;
      AbstractSource?: string;
    };
    const text = j.AbstractText?.replace(/\s+/g, ' ').trim();
    if (!text || text.length < 35) return null;
    return {
      text: text.length > 1100 ? `${text.slice(0, 1100)}…` : text,
      source: (j.AbstractSource ?? 'DuckDuckGo').trim() || 'DuckDuckGo',
      url: j.AbstractURL?.trim(),
    };
  } catch {
    return null;
  }
}

function normHead(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 160);
}

function textsOverlap(a: string, b: string): boolean {
  const A = normHead(a);
  const B = normHead(b);
  if (A.length < 24 || B.length < 24) return false;
  return A.includes(B.slice(0, 72)) || B.includes(A.slice(0, 72));
}

function appendRussianWiki(sections: AdvisorIntelSection[], wiki: WikipediaBrief) {
  sections.push({
    title: 'Википедия (рус.)',
    body: `${wiki.extract}\n\nОткрыть: ${wiki.url}`,
  });
}

/** Учебные продолжения для энциклопедической справки (не прогноз цены). */
export function buildEncyclopediaFollowUpPrompts(topic: string): string[] {
  const t = topic.trim().slice(0, 80) || 'тема';
  return [
    `Какие основные риски и ограничения связаны с «${t}» в контексте симулятора и рынка?`,
    `Какие сценарии (базовый и стресс) помогут понять «${t}» без персональной рекомендации?`,
    `С чем сравнить «${t}» по классу актива или по смыслу?`,
    `Какие открытые источники ещё полезны про «${t}» (обзорно, не совет к сделке)?`,
  ];
}

export type PublicIntelNarrativeResult = {
  text: string;
  intelPayload: AdvisorIntelPayload;
};

/**
 * Справка «что такое X»: русская Википедия (текст только с ru), DuckDuckGo; без вставки английского текста статей.
 */
export async function buildPublicIntelNarrative(
  searchRu: string,
  searchEn: string | undefined,
  caption: string
): Promise<PublicIntelNarrativeResult> {
  const ru = searchRu.trim();
  const en = (searchEn ?? '').trim();
  const ddgQueries = uniqShort([ru, en && en !== ru ? en : ''].filter(Boolean) as string[]);

  const [wikiUi, ...ddgResults] = await Promise.all([
    withTimeout(wikipediaLookupForRussianUi(ru, en || undefined), 22_000, { russian: null as WikipediaBrief | null }),
    ...ddgQueries.map((q) => withTimeout(fetchDuckDuckGoBrief(q), 10_000, null as OpenWebSnippet | null)),
  ]);

  const ddg = ddgResults.find((x) => x != null) ?? null;
  const sections: AdvisorIntelSection[] = [];

  sections.push({
    title: caption,
    body: 'Учебная справка из открытых источников в сети. Не инвестиционная рекомендация.',
  });

  const wikiRuExtract = wikiUi.russian?.extract;
  if (wikiUi.russian) {
    appendRussianWiki(sections, wikiUi.russian);
  } else if (wikiUi.englishArticleUrl) {
    sections.push({
      title: 'Википедия',
      body: `Краткого русскоязычного текста в выдаче нет. Статья на английском: ${wikiUi.englishArticleUrl}${wikiUi.englishTitle ? `\nЗаголовок: ${wikiUi.englishTitle}` : ''}\n\nТекст на английском в чат не подставляем — откройте ссылку в браузере.`,
    });
  }

  if (ddg?.text && (!wikiRuExtract || !textsOverlap(ddg.text, wikiRuExtract))) {
    sections.push({
      title: `Дополнительно: ${ddg.source}`,
      body: `${ddg.text}${ddg.url ? `\n\n${ddg.url}` : ''}`,
    });
  }

  if (!wikiRuExtract && !ddg?.text && !wikiUi.englishArticleUrl) {
    sections.push({
      title: 'Не нашли текст',
      body: `По запросу «${ru}» не удалось быстро получить сводку (сеть, таймаут или пустой ответ). Попробуйте тикер из «Рынки» (SBER, AAPL) — для многих бумаг есть карточка с биржей.`,
    });
  }

  sections.push({
    title: 'Как пользоваться',
    body:
      'Формулируйте: «что такое …», «расскажи про …», «дай инфу про …». Про разделы: «что такое раздел Рынки в приложении».',
  });

  const followUpPrompts = buildEncyclopediaFollowUpPrompts(caption);
  const intelPayload: AdvisorIntelPayload = { sections, followUpPrompts };
  return { text: flattenAdvisorIntelPayload(intelPayload), intelPayload };
}

function uniqShort(xs: string[]): string[] {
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
