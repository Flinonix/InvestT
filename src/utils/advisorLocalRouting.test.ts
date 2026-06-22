import { describe, expect, it } from 'vitest';
import { detectQuickLocalIntent, shouldFallbackUnknown } from './advisorLocalRouting';

describe('detectQuickLocalIntent', () => {
  it('не перехватывает сравнение', () => {
    expect(detectQuickLocalIntent('сравни лучшие акции')).toBeNull();
  });

  it('ловит убыточные', () => {
    expect(detectQuickLocalIntent('какие убыточные акции в портфеле')).toBe('worst_portfolio');
  });

  it('ловит приветствие без финансов', () => {
    expect(detectQuickLocalIntent('привет как дела')).toBe('how_are_you');
  });

  it('ловит топ акций', () => {
    expect(detectQuickLocalIntent('скинь топ акций рынка')).toBe('top_stocks');
  });
});

describe('shouldFallbackUnknown', () => {
  it('не режет короткий #N при контексте ассистента', () => {
    expect(shouldFallbackUnknown('Разбери #1', '1. SBER (MOEX) — -1%')).toBe(false);
  });

  it('режет пустой шум без финансов', () => {
    expect(shouldFallbackUnknown('какой-то бред короткий', null)).toBe(true);
  });

  it('не режет математику', () => {
    expect(shouldFallbackUnknown('сколько 10 + 5', null)).toBe(false);
  });

  it('не режет чеклист по портфелю', () => {
    expect(shouldFallbackUnknown('чеклист на сегодня по портфелю', null)).toBe(false);
  });

  it('не режет сводку одной строкой', () => {
    expect(shouldFallbackUnknown('кратко портфель одной строкой', null)).toBe(false);
  });

  it('не режет бриф по избранному', () => {
    expect(shouldFallbackUnknown('краткий бриф по моему избранному', null)).toBe(false);
  });

  it('не режет запрос списка отслеживаемых', () => {
    expect(shouldFallbackUnknown('мои отслеживаемые акции что в избранном', null)).toBe(false);
  });

  it('уточнение «разбери это» с контекстом — в разбор', () => {
    expect(
      shouldFallbackUnknown('разбери это прориск', 'Вот анализ вашего портфеля срисками...')
    ).toBe(false);
  });
});
