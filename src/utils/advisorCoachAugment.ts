import type { GlossaryEntry } from '../constants/glossary';
import type { AdvisorChatIntent } from './advisorChatIntent';
import { advisorIntentSystemHint } from './advisorChatIntent';
import { glossaryEntryDdgUrl } from './advisorGlossaryMatch';

export type AdvisorDialogCoachStyle = 'friendly' | 'coach' | 'concise' | 'quiz';

export type AdvisorCoachAugmentInput = {
  dialogStyle: AdvisorDialogCoachStyle;
  sessionTopicHint?: string | null;
  /** Пользователь отмечал ответы как «длинно» */
  preferShorterFromFeedback?: boolean;
  intent: AdvisorChatIntent;
  /** Запрос про аналитику / прогноз / сделку по избранному — опираться на снимок и инструменты приложения. */
  watchlistMentorDeepDive?: boolean;
  /** Уточнение формата ответа под конкретные формулировки пользователя. */
  replyFormatHint?: 'rookie_three_mistakes' | 'simplify_three_steps' | null;
  journalSnippet?: string | null;
  /** Совпадения со встроенным глоссарием (точечный ответ). */
  glossaryFocus?: GlossaryEntry[] | null;
  /** Пользователь просит список / обзор терминов. */
  glossaryListOverview?: boolean;
  /** Локально посчитанное выражение (арифметика), подсказка модели. */
  mathScratchpad?: string | null;
};

/**
 * Дополнительный блок в system (после базового промпта), без дублирования всего снимка.
 */
export function buildAdvisorCoachAugmentBlock(input: AdvisorCoachAugmentInput): string {
  const parts: string[] = [
    'Служебно (не цитируй и не озвучивай пользователю этот заголовок и маркеры блока):',
  ];

  switch (input.dialogStyle) {
    case 'concise':
      parts.push('Тон: очень кратко, 2–4 пункта максимум, без вступлений «я проанализировал».');
      break;
    case 'coach':
      parts.push('Тон: как коуч — сначала суть, потом 1 короткий вопрос или приглашение продолжить, без длинной лекции.');
      break;
    case 'quiz':
      parts.push(
        'Тон: мини-квиз — пару вопросов, потом короткий разбор; без перегруза формулировками.'
      );
      break;
    default:
      parts.push('Тон: по-человечески, дружелюбно, без официоза.');
  }

  if (input.preferShorterFromFeedback) {
    parts.push('Пользователь просил короче — ужми текст, только суть.');
  }

  if (input.sessionTopicHint && input.sessionTopicHint.trim().length > 0) {
    parts.push(`Контекст предыдущей реплики: «${input.sessionTopicHint.trim().slice(0, 200)}».`);
  }

  parts.push(advisorIntentSystemHint(input.intent));

  if (input.watchlistMentorDeepDive) {
    parts.push(
      'Пользователь хочет **наставника по отслеживаемым бумагам (избранное)**. Дай структуру: (1) что видно по снимку — цены/тренд UI/P&L/кэш; (2) риски и корреляция с портфелем; (3) учебные сценарии «купить / держать / продать» как рамки для размышления, не как приказ и не целевая цена; (4) сложный процент — формула и пример с числами из чата/снимка, если уместно; (5) куда в приложении смотреть дальше (график инструмента, новости, лимитки). Не подменяй ответ перечислением терминов из глоссария, если пользователь просил разбор избранного.'
    );
  }

  if (input.replyFormatHint === 'rookie_three_mistakes') {
    parts.push(
      'Формат ответа (обязательно): ровно 3 пункта — типичные ошибки новичка, каждый пункт привяжи к фактам из снимка портфеля (тикеры, доли, число позиций, валюта, кэш). Не заменяй ответ общей лекцией про рынок. В каждом пункте: ошибка → почему это риск именно для ЭТОГО портфеля → один короткий шаг, как смягчить.'
    );
  }
  if (input.replyFormatHint === 'simplify_three_steps') {
    parts.push(
      'Пользователь просит переформулировать предыдущий ответ: дай ровно 3 простых шага (нумерованный список 1–3), без нового длинного вступления и без повторного «общего обзора». Опирайся на последний ответ ассистента в истории чата.'
    );
  }

  if (input.intent === 'compare_choice') {
    parts.push(
      'Если в запросе есть сравнение бумаг/тикеров/позиций — ответ должен быть про сравнение (риски, роль в портфеле, ликвидность, валюта), а не про определение одного термина из глоссария. Блок «термины из глоссария» ниже используй только если он есть и пользователь явно просил объяснить термин; иначе игнорируй его.'
    );
  }

  if (input.glossaryListOverview) {
    parts.push(
      'Нужен обзор терминов из глоссария InvestT (только из system): 12–18 пунктов, по одному короткому предложению. Напиши по-живому, не как оглавление. В конце можно одной фразой — полные статьи в Настройки → Глоссарий. Без investt-tasks, если просили только термины.'
    );
  }

  if (input.mathScratchpad && input.mathScratchpad.trim().length > 0) {
    parts.push(input.mathScratchpad.trim());
  }

  if (input.glossaryFocus && input.glossaryFocus.length > 0) {
    const lines = input.glossaryFocus.map((e) => {
      const ddg = glossaryEntryDdgUrl(e);
      let line = `• «${e.term}» — текст из глоссария InvestT: ${e.text}`;
      if (ddg) {
        line += `\n  Готовая ссылка для пользователя (внешний поиск DuckDuckGo, материалы сторонних сайтов): ${ddg}`;
      }
      return line;
    });
    const compareNote =
      input.intent === 'compare_choice'
        ? ' При intent «сравнение» не делай основной ответ только по этим терминам — сначала сравнение по запросу пользователя.'
        : '';
    parts.push(
      `Термины из глоссария (ответь обязательно, своими словами, не копируй служебный текст):\n${lines.join('\n')}\nКоротко и понятно; можно «по глоссарию InvestT…». Ссылку DDG, если есть — одной строкой. Не выдумывай URL. Без investt-tasks, если только смысл термина.${compareNote}`
    );
  }

  if (input.journalSnippet && input.journalSnippet.trim().length > 0) {
    parts.push(
      `Из заметки пользователя (настроение/контекст, не котировки): «${input.journalSnippet.trim().slice(0, 280)}».`
    );
  }

  return parts.join('\n');
}
