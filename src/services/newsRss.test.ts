import { describe, expect, it } from 'vitest';
import { formatNewsFetchError, parseGoogleNewsRssXml } from './newsRss';

describe('formatNewsFetchError', () => {
  it('заменяет AbortError / Aborted на понятный текст', () => {
    const a = new DOMException('Aborted', 'AbortError');
    expect(formatNewsFetchError(a)).toContain('таймаут');
    const b = new Error('Aborted');
    expect(formatNewsFetchError(b)).toContain('таймаут');
  });

  it('пробрасывает обычное сообщение', () => {
    expect(formatNewsFetchError(new Error('News RSS: 503'))).toBe('News RSS: 503');
  });

  it('смягчает типичные сетевые сообщения', () => {
    expect(formatNewsFetchError(new TypeError('Network request failed'))).toContain('сети');
  });
});

describe('parseGoogleNewsRssXml', () => {
  it('нормализует protocol-relative img src (//...) в https', () => {
    const xml = `<?xml version="1.0"?>
<rss><channel>
<item>
<title>Заголовок - Источник</title>
<link>https://news.google.com/articles/foo</link>
<pubDate>Mon, 30 Mar 2026 12:00:00 GMT</pubDate>
<description><![CDATA[<table><tr><td><a href="x"><img src="//t3.gstatic.com/faviconV2?client=SOCIAL&amp;url=https%3A%2F%2Fexample.com" width="80" height="80"></a></td></tr></table>]]></description>
</item>
</channel></rss>`;
    const items = parseGoogleNewsRssXml(xml, 5);
    expect(items).toHaveLength(1);
    expect(items[0].imageUrl).toBe(
      'https://t3.gstatic.com/faviconV2?client=SOCIAL&url=https%3A%2F%2Fexample.com'
    );
  });

  it('берёт картинку из media:content', () => {
    const xml = `<?xml version="1.0"?>
<rss xmlns:media="http://search.yahoo.com/mrss/"><channel>
<item>
<title>T</title>
<link>https://example.com/a</link>
<media:content url="https://cdn.example.com/p.jpg" type="image/jpeg" width="400" height="300"/>
<description>text</description>
</item>
</channel></rss>`;
    const items = parseGoogleNewsRssXml(xml, 5);
    expect(items[0].imageUrl).toBe('https://cdn.example.com/p.jpg');
  });
});
