import type { NewsCustomQueries } from '../../services/newsUserData';

export type NewsCategoryDef = { id: string; label: string; query: string };

export const BASE_NEWS_CATEGORIES: NewsCategoryDef[] = [
  { id: 'news', label: 'Новости', query: 'фондовый рынок Россия инвестиции сегодня' },
  { id: 'ideas', label: 'Идеи', query: 'инвестиционные идеи аналитиков инвестдомов Россия' },
  { id: 'channels', label: 'Каналы', query: 'закрытый канал инвесторов обзор рынок РФ' },
  { id: 'press', label: 'Пресс-службы', query: 'пресс-релиз компания инвесторы акции Россия' },
  { id: 'live', label: 'Эфиры', query: 'эфир брокер рынок сегодня интервью аналитик' },
];

export function buildNewsCategoryList(custom: NewsCustomQueries): NewsCategoryDef[] {
  const list: NewsCategoryDef[] = [...BASE_NEWS_CATEGORIES];
  if (custom.query1.trim()) {
    list.push({
      id: 'custom1',
      label: custom.label1.trim() || 'Мой запрос 1',
      query: custom.query1.trim(),
    });
  }
  if (custom.query2.trim()) {
    list.push({
      id: 'custom2',
      label: custom.label2.trim() || 'Мой запрос 2',
      query: custom.query2.trim(),
    });
  }
  return list;
}
