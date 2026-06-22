import { describe, expect, it } from 'vitest';
import { formatNewsMetaLine, normalizeNewsPreviewText, onlyRecent24h, parsePubDateMs } from './newsFormat';
import type { RssNewsItem } from '../services/newsRss';

describe('normalizeNewsPreviewText', () => {
  it('strips tags and collapses whitespace', () => {
    expect(normalizeNewsPreviewText('  hello <b>world</b>  ')).toBe('hello world');
  });

  it('decodes common entities', () => {
    expect(normalizeNewsPreviewText('A &amp; B &quot;x&quot;')).toBe('A & B "x"');
  });
});

describe('formatNewsMetaLine', () => {
  it('joins source and unparsable date as-is', () => {
    expect(formatNewsMetaLine({ source: 'РБК', pubDate: 'вчера' })).toBe('РБК · вчера');
  });

  it('omits empty parts', () => {
    expect(formatNewsMetaLine({ source: '', pubDate: '' })).toBe('');
  });
});

describe('onlyRecent24h', () => {
  it('returns all when nothing is recent', () => {
    const old: RssNewsItem = {
      title: 't',
      link: 'https://a',
      pubDate: new Date(Date.now() - 48 * 3600 * 1000).toUTCString(),
    };
    const list = [old];
    expect(onlyRecent24h(list)).toBe(list);
  });
});

describe('parsePubDateMs', () => {
  it('returns null for invalid', () => {
    expect(parsePubDateMs(undefined)).toBeNull();
    expect(parsePubDateMs('not a date')).toBeNull();
  });
});
