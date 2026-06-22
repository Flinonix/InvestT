import {
  GLOSSARY_ENTRIES,
  glossaryWebSearchUrl,
  type GlossaryEntry,
} from '../constants/glossary';

function normalizeForMatch(s: string): string {
  let t = s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}\s&/.+-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Часто пишут «ОФЗ» кириллицей, в глоссарии латиница.
  t = t.replace(/офз/g, 'ofz');
  return t;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export type GlossaryMatchResult = {
  /** Статьи для точного ответа (полный текст подставляется в промпт). */
  focus: GlossaryEntry[];
  /** Пользователь просит список / обзор терминов — не перечислять все тексты в augment. */
  listOverview: boolean;
};

/**
 * Находит статьи глоссария, релевантные сообщению пользователя (и флаг «дай список терминов»).
 */
export function matchGlossaryInUserMessage(userText: string, maxFocus = 5): GlossaryMatchResult {
  const raw = userText.trim();
  if (!raw) return { focus: [], listOverview: false };

  const listOverview =
    /основн(ые|ых)\s+термин|перечисли\s+термин|термин(ы)?\s+из\s+глоссар|что\s+в\s+глоссар|список\s+терминов|скин(ь)?\s+термин|дай\s+термин|ключев(ые|ых)\s+термин/i.test(
      raw
    );

  if (listOverview) {
    return { focus: [], listOverview: true };
  }

  const n = normalizeForMatch(raw);
  if (!n) return { focus: [], listOverview: false };

  const sorted = [...GLOSSARY_ENTRIES].sort((a, b) => b.term.length - a.term.length);
  const out: GlossaryEntry[] = [];
  const seen = new Set<string>();

  for (const e of sorted) {
    const termNorm = normalizeForMatch(e.term);
    if (!termNorm) continue;

    if (n.includes(termNorm)) {
      if (!seen.has(e.term)) {
        out.push(e);
        seen.add(e.term);
      }
      if (out.length >= maxFocus) break;
      continue;
    }

    const segments = termNorm.split(/\s+/).filter(Boolean);
    let matched = false;
    for (const seg of segments) {
      const minLen = /^\d+$/.test(seg) ? 1 : seg.length <= 4 ? 2 : 3;
      if (seg.length < minLen) continue;
      const re = new RegExp(`(^|\\s)${escapeRegExp(seg)}($|\\s)`, 'iu');
      if (re.test(n)) {
        matched = true;
        break;
      }
    }
    if (matched && !seen.has(e.term)) {
      out.push(e);
      seen.add(e.term);
    }
    if (out.length >= maxFocus) break;
  }

  return { focus: out, listOverview: false };
}

/** Готовая ссылка DDG для подсказки модели (только если в статье есть webSearchQuery). */
export function glossaryEntryDdgUrl(e: GlossaryEntry): string | null {
  if (!e.webSearchQuery?.trim()) return null;
  return glossaryWebSearchUrl(e.webSearchQuery.trim());
}
