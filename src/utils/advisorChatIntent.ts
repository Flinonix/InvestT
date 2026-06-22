/**
 * Эвристическая классификация запроса к ИИ-тренеру для подсказок в system prompt.
 */

import { normalizeUserText } from './advisorUserText';
import { wantsCompareLexeme } from '../services/advisorCompareIntel';

export type AdvisorChatIntent =
  | 'portfolio_review'
  | 'concept_lesson'
  | 'compare_choice'
  | 'definition'
  | 'psychology_risk'
  | 'general';

/** Глубокий разбор избранного / отслеживаемых — не подменять глоссарием и «общими терминами». */
export function wantsWatchlistMentorDeepDive(text: string): boolean {
  const q = text.trim();
  if (!q) return false;
  const wl = /(?:избранн|watchlist|отслежив|наблюд(?:а|е|и|ую)?|слежу\s+за|мои\s+тикер|акци.*избранн)/i.test(q);
  const deep =
    /(?:анализ|аналитик|разбор|прогноз|истори|прошл.*цен|график|сложн|процент|купить|продать|держать|стоит\s+ли|риск|прибыл|обуч|наставник|тренер|углуб|сценари|стресс)/i.test(
      q
    );
  return wl && deep;
}

export function classifyAdvisorChatIntent(text: string): AdvisorChatIntent {
  const q = text.trim();
  if (!q) return 'general';
  // Сравнение раньше «портфеля»: иначе «сравни X с Y из портфеля» уходило в portfolio_review и тянуло глоссарий вместо задачи.
  if (wantsCompareLexeme(normalizeUserText(q))) return 'compare_choice';
  if (wantsWatchlistMentorDeepDive(q)) return 'portfolio_review';
  if (
    /портфел|диверсиф|риск.*портф|разбор.*портф|мои позици|мой портф|что скажешь про мой|убыточн|прибыльн.*позиц|(?:ошибк|новичк).*(?:портфел|портф|мои\s+позиц)|(?:портфел|портф|мои\s+позиц).*(?:ошибк|новичк)|три\s+(?:вероятн|типичн|частых?|главн)\s+ошиб/i.test(
      q
    )
  ) {
    return 'portfolio_review';
  }
  if (
    /что\s+такое|что\s+за\s|что\s+значит|расскажи(?:\s+мне)?\s+(?:про|об)\s|расскажи\s+про\s+понятие|объясни(?:\s+мне)?|объясни\s+термин|хочу\s+понять|как\s+считается|(^|\s)понятие(\s|$)|(^|\s)термин(\s|$)|глоссар|означает\s|определен/i.test(
      q
    )
  ) {
    return 'definition';
  }
  if (/волн|страх|паник|fomo|жадност|эмоц|дисциплин|выгоран|не могу решить/i.test(q)) return 'psychology_risk';
  if (/как работает|базов|урок|с чего начать|новичок|обуч/i.test(q)) return 'concept_lesson';
  return 'general';
}

export function advisorIntentSystemHint(intent: AdvisorChatIntent): string {
  switch (intent) {
    case 'portfolio_review':
      return 'Сейчас логичен разбор по снимку — портфель и/или избранное: конкретные факты (тикер, доля, P&L, тренд в UI, кэш). Если просят купить/продать/держать — учебные сценарии и риски, без гарантий цены.';
    case 'compare_choice':
      return 'Сравниваем варианты или два инструмента — сначала выполни сравнение по запросу; не подменяй ответ «лекцией по термину из глоссария», если пользователь просил сравнение тикеров/бумаг. Термин из глоссария — максимум короткая сноска в конце, если уместно.';
    case 'definition':
      return 'Объясняешь термин или глоссарий — отвечай сразу, по-простому, без отговорок.';
    case 'psychology_risk':
      return 'Про эмоции и дисциплину — без морали, только практичные шаги и рамки риска.';
    case 'concept_lesson':
      return 'Ответ-урок: суть → частая ошибка → что попробовать в приложении — коротко.';
    default:
      return 'Общий вопрос — если про портфель, привяжись к снимку; иначе основы простым языком.';
  }
}
