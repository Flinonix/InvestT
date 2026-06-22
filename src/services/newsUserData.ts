import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RssNewsItem } from './newsRss';

const KEY_BOOKMARKS = '@invest_news_bookmarks_v1';
const KEY_BLOCKED = '@invest_news_blocked_domains_v1';
const KEY_CUSTOM = '@invest_news_custom_queries_v1';
const KEY_CACHE = '@invest_news_feed_cache_v1';
const KEY_DIGEST = '@invest_news_digest_enabled_v1';

export type NewsBookmark = {
  link: string;
  title: string;
  savedAt: number;
  source?: string;
};

export type NewsCustomQueries = {
  query1: string;
  query2: string;
  label1: string;
  label2: string;
};

export type NewsFeedCachePayload = {
  feeds: Record<string, RssNewsItem[]>;
  updatedAt: number;
  categoryIds: string[];
};

export async function loadBookmarks(): Promise<NewsBookmark[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_BOOKMARKS);
    if (!raw) return [];
    const p = JSON.parse(raw) as NewsBookmark[];
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}

export async function saveBookmarks(items: NewsBookmark[]): Promise<void> {
  await AsyncStorage.setItem(KEY_BOOKMARKS, JSON.stringify(items));
}

export async function isBookmarked(link: string): Promise<boolean> {
  const list = await loadBookmarks();
  return list.some((x) => x.link === link);
}

export async function toggleBookmark(item: Pick<RssNewsItem, 'link' | 'title' | 'source'>): Promise<boolean> {
  const list = await loadBookmarks();
  const i = list.findIndex((x) => x.link === item.link);
  if (i >= 0) {
    list.splice(i, 1);
    await saveBookmarks(list);
    return false;
  }
  list.unshift({
    link: item.link,
    title: item.title,
    source: item.source,
    savedAt: Date.now(),
  });
  await saveBookmarks(list);
  return true;
}

export async function removeBookmark(link: string): Promise<void> {
  const list = await loadBookmarks();
  await saveBookmarks(list.filter((x) => x.link !== link));
}

export async function loadBlockedDomains(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_BLOCKED);
    if (!raw) return [];
    const p = JSON.parse(raw) as string[];
    return Array.isArray(p) ? p.map((s) => s.trim().toLowerCase()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export async function saveBlockedDomains(domains: string[]): Promise<void> {
  const norm = [...new Set(domains.map((d) => d.trim().toLowerCase()).filter(Boolean))];
  await AsyncStorage.setItem(KEY_BLOCKED, JSON.stringify(norm));
}

export async function loadCustomQueries(): Promise<NewsCustomQueries> {
  try {
    const raw = await AsyncStorage.getItem(KEY_CUSTOM);
    if (!raw) {
      return { query1: '', query2: '', label1: '', label2: '' };
    }
    const p = JSON.parse(raw) as Partial<NewsCustomQueries>;
    return {
      query1: typeof p.query1 === 'string' ? p.query1 : '',
      query2: typeof p.query2 === 'string' ? p.query2 : '',
      label1: typeof p.label1 === 'string' ? p.label1 : '',
      label2: typeof p.label2 === 'string' ? p.label2 : '',
    };
  } catch {
    return { query1: '', query2: '', label1: '', label2: '' };
  }
}

export async function saveCustomQueries(q: NewsCustomQueries): Promise<void> {
  await AsyncStorage.setItem(KEY_CUSTOM, JSON.stringify(q));
}

export async function loadFeedCache(): Promise<NewsFeedCachePayload | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY_CACHE);
    if (!raw) return null;
    return JSON.parse(raw) as NewsFeedCachePayload;
  } catch {
    return null;
  }
}

export async function saveFeedCache(payload: NewsFeedCachePayload): Promise<void> {
  await AsyncStorage.setItem(KEY_CACHE, JSON.stringify(payload));
}

export async function loadDigestEnabled(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(KEY_DIGEST);
    return raw === '1';
  } catch {
    return false;
  }
}

export async function saveDigestEnabled(on: boolean): Promise<void> {
  await AsyncStorage.setItem(KEY_DIGEST, on ? '1' : '0');
}
