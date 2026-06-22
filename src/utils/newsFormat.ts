import type { RssNewsItem } from '../services/newsRss';

export function parsePubDateMs(pubDate?: string): number | null {
  if (!pubDate) return null;
  const ms = Date.parse(pubDate);
  return Number.isFinite(ms) ? ms : null;
}

/** Предпочитает записи за последние 24 ч; если таких нет — возвращает исходный список. */
export function onlyRecent24h(items: RssNewsItem[]): RssNewsItem[] {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const recent = items.filter((x) => {
    const t = parsePubDateMs(x.pubDate);
    return t != null && now - t <= dayMs;
  });
  return recent.length > 0 ? recent : items;
}

/** Одна строка мета: источник и время в одной типографике (`newsMetaLine`). */
export function formatNewsMetaLine(item: Pick<RssNewsItem, 'source' | 'pubDate'>): string {
  const time =
    item.pubDate && item.pubDate.trim()
      ? (() => {
          const ms = Date.parse(item.pubDate);
          if (!Number.isFinite(ms)) return item.pubDate.trim();
          const d = new Date(ms);
          const now = new Date();
          const sameCalendarDay =
            d.getDate() === now.getDate() &&
            d.getMonth() === now.getMonth() &&
            d.getFullYear() === now.getFullYear();
          if (sameCalendarDay) {
            return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
          }
          return d.toLocaleString('ru-RU', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          });
        })()
      : '';
  return [item.source?.trim(), time].filter(Boolean).join(' · ');
}

/** Убирает хвосты HTML/множественные пробелы — превью без «каши» и с нормальным переносом. */
export function normalizeNewsPreviewText(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractHostname(link: string): string | null {
  try {
    const u = new URL(link);
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return null;
  }
}

export function filterNewsByBlockedDomains(items: RssNewsItem[], blocked: string[]): RssNewsItem[] {
  if (blocked.length === 0) return items;
  const blockedSet = new Set(blocked.map((d) => d.trim().toLowerCase()).filter(Boolean));
  return items.filter((item) => {
    const h = extractHostname(item.link);
    if (!h) return true;
    if (blockedSet.has(h)) return false;
    if (blockedSet.has(`www.${h}`)) return false;
    return true;
  });
}

export function buildNewsMatchHaystack(item: RssNewsItem): string {
  return `${item.title} ${item.description ?? ''} ${item.source ?? ''}`.toUpperCase();
}

/** Упоминание тикеров из портфеля / избранного в заголовке или тексте (тикеры от 2 символов). */
export function filterNewsByPortfolioKeywords(items: RssNewsItem[], tickers: string[]): RssNewsItem[] {
  const needles = [...new Set(tickers.map((t) => t.trim().toUpperCase()).filter((t) => t.length >= 2))];
  if (needles.length === 0) return [];
  return items.filter((item) => {
    const hay = buildNewsMatchHaystack(item);
    return needles.some((n) => hay.includes(n));
  });
}
