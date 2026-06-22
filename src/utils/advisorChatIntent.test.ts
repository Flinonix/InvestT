import { describe, expect, it } from 'vitest';
import { classifyAdvisorChatIntent, wantsWatchlistMentorDeepDive } from './advisorChatIntent';

describe('classifyAdvisorChatIntent', () => {
  it('detects portfolio review', () => {
    expect(classifyAdvisorChatIntent('Разбери мой портфель')).toBe('portfolio_review');
  });
  it('detects compare', () => {
    expect(classifyAdvisorChatIntent('Сравни SBER и GAZP')).toBe('compare_choice');
  });
  it('compare with portfolio mention beats portfolio_review (no glossary hijack)', () => {
    expect(
      classifyAdvisorChatIntent('Сравни SBER с другим тикером из моего портфеля')
    ).toBe('compare_choice');
  });
  it('detects definition', () => {
    expect(classifyAdvisorChatIntent('Что такое P/E?')).toBe('definition');
    expect(classifyAdvisorChatIntent('расскажи мне про лот')).toBe('definition');
    expect(classifyAdvisorChatIntent('расскажи про понятие дюрация')).toBe('definition');
  });
  it('watchlist deep analysis → portfolio_review (mentor, not glossary-only)', () => {
    expect(classifyAdvisorChatIntent('Сделай анализ моих акций в избранном')).toBe('portfolio_review');
    expect(wantsWatchlistMentorDeepDive('Сделай анализ моих акций в избранном')).toBe(true);
  });
});
