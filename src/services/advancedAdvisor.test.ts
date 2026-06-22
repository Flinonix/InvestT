import { describe, expect, it } from 'vitest';
import { ADVISOR_SNAPSHOT_WATCHLIST_LINE_PREFIX } from '../utils/advisorSnapshot';
import { runAdvancedAdvisorDry, type AdvancedAdvisorInput } from './advancedAdvisor';

function baseInput(over: Partial<AdvancedAdvisorInput> = {}): AdvancedAdvisorInput {
  return {
    userText: 'разбери портфель',
    mode: 'quick',
    snapshot: null,
    displayCurrency: 'RUB',
    holdingsCount: 4,
    limitOrdersCount: 2,
    watchlistCount: 1,
    totalEquity: 100_000,
    cashFree: 15_000,
    positionsValue: 85_000,
    unrealizedPnlPercent: -2.5,
    usdRub: 92,
    userScore: 10,
    ratingLevel: 'bronze',
    includeEducationalFooter: false,
    ...over,
  };
}

describe('runAdvancedAdvisorDry (офлайн, без GPT)', () => {
  it('возвращает три ошибки новичка по тексту и снимку', () => {
    const out = runAdvancedAdvisorDry(
      baseInput({
        userText: 'Назови 3 вероятные ошибки новичка в моем портфеле',
        holdingsCount: 2,
        unrealizedPnlPercent: -8,
      })
    );
    expect(out.text).toMatch(/типичные ошибки новичка/i);
    expect(out.text).toMatch(/1\)/);
    expect(out.text).toMatch(/2\)/);
    expect(out.text).toMatch(/3\)/);
    expect(out.summary.keyPoints.join(' ')).toMatch(/rookie/);
    expect(out.simulation.base.line.length).toBe(0);
  });

  it('«в три шага» сжимает прошлый ответ', () => {
    const prev = `Окей, глянул снимок: много бумаг.\n• Первая мысль прориск и концентрацию.\n• Вторая — про кэш как подушку.\n• Третья — про лимитные заявки.\nЕщё текст.`;
    const out = runAdvancedAdvisorDry(
      baseInput({
        userText: 'Разбери это в три простых шага',
        lastAssistantPlain: prev,
      })
    );
    expect(out.text).toMatch(/три простых шага|три шага/i);
    expect(out.text).toMatch(/1\)/);
    expect(out.sources).toContain('local_offline_simplify');
  });

  it('математика уходит в короткий ответ без симуляции', () => {
    const out = runAdvancedAdvisorDry(
      baseInput({
        userText: 'Сколько будет 15% от 200?',
      })
    );
    expect(out.text).toMatch(/30/);
    expect(out.simulation.base.line.length).toBe(0);
    expect(out.sources).toContain('local_math');
  });

  it('полный разбор строит ненулевой риск и сценарии', () => {
    const out = runAdvancedAdvisorDry(baseInput({ userText: 'Общий разбор портфеля' }));
    expect(out.summary.riskScore).toBeGreaterThan(0);
    expect(out.simulation.base.line.length).toBeGreaterThan(5);
    expect(out.text).toMatch(/снимок|позиц/i);
  });

  it('сводка портфеля одной строкой (офлайн)', () => {
    const out = runAdvancedAdvisorDry(
      baseInput({
        userText: 'Кратко мой портфель одной строкой',
        holdingsCount: 3,
        unrealizedPnlPercent: 1.2,
      })
    );
    expect(out.sources).toContain('local_offline_one_liner');
    expect(out.text).toMatch(/одну строку|в одну строку/i);
    expect(out.text).toMatch(/3/);
    expect(out.simulation.base.line.length).toBe(0);
  });

  it('чеклист на сегодня по портфелю', () => {
    const out = runAdvancedAdvisorDry(
      baseInput({
        userText: 'Чеклист на сегодня по портфелю и заявкам',
        holdingsCount: 2,
        limitOrdersCount: 4,
        watchlistCount: 3,
      })
    );
    expect(out.sources).toContain('local_offline_checklist');
    expect(out.text).toMatch(/Чеклист|\[ \]/);
    expect(out.text).toMatch(/лимит|заявк/i);
  });

  it('бриф избранного без строк в снимке — подсказка добавить тикеры', () => {
    const out = runAdvancedAdvisorDry(
      baseInput({
        userText: 'Краткий учебный бриф по избранному',
        watchlistCount: 2,
        snapshot: { lines: ['=== test ==='] },
      })
    );
    expect(out.sources).toContain('local_offline_watchlist_brief_empty');
    expect(out.text).toMatch(/избран/i);
  });

  it('список отслеживаемых (избранное) — перечисляет тикеры', () => {
    const snapLines = [
      `${ADVISOR_SNAPSHOT_WATCHLIST_LINE_PREFIX} (данные).`,
      '  • AAA | Акции РФ | — | последняя 1.00 \u20BD | изм.к базе +1.00% | live | только наблюдение | тренд UI \u25B2',
    ];
    const out = runAdvancedAdvisorDry(
      baseInput({
        userText: 'Мои отслеживаемые акции покажи',
        watchlistCount: 1,
        snapshot: { lines: snapLines },
      })
    );
    expect(out.sources).toContain('local_offline_tracked_list');
    expect(out.text).toMatch(/AAA/);
    expect(out.text).toMatch(/Избранн|избранн/i);
    expect(out.text).toMatch(/фонов|снимок/i);
  });

  it('бриф избранного с строками снимка — перечисляет тикеры', () => {
    const snapLines = [
      `${ADVISOR_SNAPSHOT_WATCHLIST_LINE_PREFIX} (данные).`,
      '  • AAA | Акции РФ | — | последняя 1.00 \u20BD | тренд UI \u25B2',
    ];
    const out = runAdvancedAdvisorDry(
      baseInput({
        userText: 'Анализ моего избранного по снимку',
        watchlistCount: 1,
        snapshot: { lines: snapLines },
      })
    );
    expect(out.sources).toContain('local_offline_watchlist_brief');
    expect(out.text).toMatch(/AAA/);
    expect(out.text).toMatch(/не прогноз|учебн/i);
  });
});
