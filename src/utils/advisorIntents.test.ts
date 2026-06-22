import { describe, expect, it } from 'vitest';
import {
  buildTradeConfirmDraft,
  detectAdvisorUserLang,
  parseAdvisorReminderRequest,
} from './advisorIntents';

describe('detectAdvisorUserLang', () => {
  it('detects Russian when Cyrillic present', () => {
    expect(detectAdvisorUserLang('What is risk in моём портфеле')).toBe('ru');
  });
  it('detects English for typical English-only queries', () => {
    expect(detectAdvisorUserLang('What are the main risks in my portfolio?')).toBe('en');
  });
  it('defaults to Russian for empty', () => {
    expect(detectAdvisorUserLang('   ')).toBe('ru');
  });
});

describe('buildTradeConfirmDraft', () => {
  it('builds market draft with price', () => {
    const s = buildTradeConfirmDraft(
      { kind: 'market_order', side: 'buy', qty: 10, symbol: 'SBER' },
      { lastPrice: 250.5, settlement: 'RUB', displaySymbol: 'SBER' }
    );
    expect(s).toContain('Покупка 10 SBER');
    expect(s).toContain('250.50');
  });
  it('builds limit draft', () => {
    const s = buildTradeConfirmDraft(
      { kind: 'limit_order', side: 'sell', qty: 2, symbol: 'AAPL', price: 180.25 },
      { settlement: 'USD', displaySymbol: 'AAPL' }
    );
    expect(s).toContain('Лимитная');
    expect(s).toContain('180.2500');
  });
});

describe('parseAdvisorReminderRequest', () => {
  it('parses tomorrow with title', () => {
    const r = parseAdvisorReminderRequest('напомни завтра проверить портфель');
    expect(r).not.toBeNull();
    expect(r!.title).toBe('проверить портфель');
    expect(r!.at.getTime()).toBeGreaterThan(Date.now());
  });
  it('parses in 2 hours', () => {
    const r = parseAdvisorReminderRequest('напомни через 2 часа пересмотреть лимитки');
    expect(r).not.toBeNull();
    expect(r!.title).toContain('пересмотреть');
    const delta = r!.at.getTime() - Date.now();
    expect(delta).toBeGreaterThan(3600_000);
    expect(delta).toBeLessThan(3 * 3600_000);
  });
  it('returns null for unrelated text', () => {
    expect(parseAdvisorReminderRequest('купи 10 sber')).toBeNull();
  });
});
