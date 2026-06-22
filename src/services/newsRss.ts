import { fetchWithTimeout } from '../utils/fetchWithTimeout';

/** Часть серверов RSS режет запросы без «нормального» клиента. */
const GOOGLE_NEWS_RSS_HEADERS: HeadersInit = {
  Accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5',
  'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.4',
  'User-Agent': 'InvestT/1.0 (Expo; React Native; educational finance tracker)',
};

export type RssNewsItem = {
  title: string;
  link: string;
  pubDate?: string;
  description?: string;
  imageUrl?: string;
  source?: string;
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function stripHtmlTags(input: string): string {
  return input.replace(/<[^>]*>/g, '').trim();
}

function extractTag(block: string, tag: string): string | undefined {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  if (!m) return undefined;
  return decodeHtmlEntities(m[1]).trim();
}

/** Приводит URL к виду, который понимает Image (https). */
function normalizeImageUrl(url: string): string | undefined {
  let u = decodeHtmlEntities(url).trim();
  if (u.startsWith('//')) u = `https:${u}`;
  if (!/^https?:\/\//i.test(u)) return undefined;
  return u;
}

/** Google News часто кладёт превью в description как <img src="//..."> — без схемы. */
function extractImageUrlFromHtml(html?: string): string | undefined {
  if (!html) return undefined;
  const patterns = [
    /<img[^>]+src\s*=\s*["']([^"']+)["']/gi,
    /<img[^>]+src\s*=\s*([^\s>]+)/gi,
  ];
  for (const re of patterns) {
    re.lastIndex = 0;
    const m = re.exec(html);
    if (m?.[1]) {
      const u = normalizeImageUrl(m[1]);
      if (u) return u;
    }
  }
  return undefined;
}

function extractMediaContentUrl(block: string): string | undefined {
  const m =
    block.match(/<media:content[^>]+url\s*=\s*["']([^"']+)["']/i) ??
    block.match(/<media:content[^>]+url\s*=\s*([^\s/>]+)/i);
  if (m?.[1]) return normalizeImageUrl(m[1]);
  return undefined;
}

function extractEnclosureImageUrl(block: string): string | undefined {
  const m = block.match(/<enclosure[^>]+url\s*=\s*["']([^"']+)["'][^>]*>/i);
  if (!m?.[1]) return undefined;
  const type = block.match(/<enclosure[^>]+type\s*=\s*["']([^"']+)["']/i);
  if (type?.[1] && !type[1].toLowerCase().startsWith('image/')) return undefined;
  return normalizeImageUrl(m[1]);
}

function splitTitleAndSource(title: string): { title: string; source?: string } {
  const cleaned = stripHtmlTags(title).trim();
  const i = cleaned.lastIndexOf(' - ');
  if (i <= 0 || i >= cleaned.length - 3) return { title: cleaned };
  const main = cleaned.slice(0, i).trim();
  const source = cleaned.slice(i + 3).trim();
  if (!main || !source) return { title: cleaned };
  return { title: main, source };
}

/** Разбор уже загруженного XML (удобно для тестов и кэша). */
export function parseGoogleNewsRssXml(xml: string, limit = 10): RssNewsItem[] {
  const itemBlocks = xml.split(/<item>/g).slice(1).map((s) => `<item>${s}`);
  const items: RssNewsItem[] = [];

  for (const b of itemBlocks) {
    const title = extractTag(b, 'title');
    const link = extractTag(b, 'link');
    const pubDate = extractTag(b, 'pubDate');
    const descriptionRaw = extractTag(b, 'description');

    if (!title || !link) continue;
    const split = splitTitleAndSource(title);
    const imageUrl =
      extractMediaContentUrl(b) ??
      extractEnclosureImageUrl(b) ??
      extractImageUrlFromHtml(descriptionRaw);
    items.push({
      title: split.title,
      link: link.trim(),
      pubDate,
      description: descriptionRaw ? stripHtmlTags(descriptionRaw) : undefined,
      imageUrl,
      source: split.source,
    });
    if (items.length >= limit) break;
  }

  return items;
}

export type FetchGoogleNewsRssOptions = {
  signal?: AbortSignal;
  /** По умолчанию 28 с — Google News RSS из РФ часто отвечает медленно. */
  timeoutMs?: number;
};

/** Сообщение для UI вместо сырого «Aborted» / Network request failed от fetch. */
export function formatNewsFetchError(err: unknown): string {
  if (!(err instanceof Error)) return 'Не удалось загрузить новости.';
  const name = err.name;
  const m = err.message || '';
  if (name === 'AbortError' || /abort/i.test(m)) {
    return 'Не удалось загрузить новости: таймаут или прерван запрос. Проверьте интернет и попробуйте снова.';
  }
  if (
    /network request failed|failed to fetch|load failed|connection refused|econnrefused|enotfound|etimedout|socket|tls|ssl|certificate/i.test(
      m
    )
  ) {
    return 'Не удалось загрузить новости: нет сети или сервер не ответил. Попробуйте позже.';
  }
  if (/^News RSS:\s*\d+/.test(m)) return m;
  return m.length > 160 ? `${m.slice(0, 160)}…` : m;
}

export async function fetchGoogleNewsRss(
  query: string,
  limit = 10,
  options?: FetchGoogleNewsRssOptions
): Promise<RssNewsItem[]> {
  const q = encodeURIComponent(query);
  const url = `https://news.google.com/rss/search?q=${q}&hl=ru&gl=RU&ceid=RU:ru`;
  const res = await fetchWithTimeout(url, {
    timeoutMs: options?.timeoutMs ?? 28_000,
    signal: options?.signal,
    headers: GOOGLE_NEWS_RSS_HEADERS,
  });
  if (!res.ok) throw new Error(`News RSS: ${res.status}`);
  const xml = await res.text();
  return parseGoogleNewsRssXml(xml, limit);
}
