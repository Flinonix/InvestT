/**
 * Локальная маршрутизация чата советника (без GPT): быстрые интенты и «не понял».
 */

import { wantsCompareLexeme } from '../services/advisorCompareIntel';
import { tryAdvisorMathScratchpad } from './advisorMathScratchpad';
import { normalizeUserText } from './advisorUserText';

function isSmallTalkOnly(text: string): boolean {
  const q = normalizeUserText(text);
  if (!q) return false;
  const financeTokens = /(акци|портфел|рынк|крипт|ticker|тикер|облигац|фьючерс|доход|убыт|рис|анализ|ребаланс|сценар)/;
  if (financeTokens.test(q)) return false;
  const smallTalk =
    /(привет|приветик|здравств|hello|hi|how are you|как дела|как ты|как сам|спасибо|thanks|помощь|help|что умеешь|что можешь|продолжай|дальше)/;
  if (!smallTalk.test(q)) return false;
  return q.split(' ').length <= 8;
}

export function detectQuickLocalIntent(
  text: string
): 'greet' | 'how_are_you' | 'top_stocks' | 'capabilities' | 'thanks' | 'continue' | 'worst_portfolio' | null {
  const q = normalizeUserText(text);
  if (wantsCompareLexeme(q)) return null;
  if (isSmallTalkOnly(q)) {
    if (/(как дела|как ты|как сам|how are you)/.test(q)) return 'how_are_you';
    if (/\b(спасибо|благодарю|благодарен|thanks|thx)\b/.test(q)) return 'thanks';
    if (/(кто ты|что ты умеешь|help|помощь|что можешь|какие функции|что умееш)/.test(q)) return 'capabilities';
    if (/(еще|ещё|продолж|дальше|что еще|что ещё|и дальше)/.test(q)) return 'continue';
    return 'greet';
  }
  const hasFinance = /(акци|портфел|рынк|крипт|ticker|тикер|облигац|фьючерс|доход|убыт|рис|анализ)/.test(q);
  const hasGreet = /(привет|приветик|\bздравствуй\b|\bздравствуйте\b|\bхай\b|\bhello\b|\bhi\b|\bprivet\b)/.test(q);
  if (hasGreet && !hasFinance) return 'greet';
  if (/\b(спасибо|благодарю|благодарен|thanks|thx)\b/.test(q)) return 'thanks';
  if (/(кто ты|что ты умеешь|help|помощь|что можешь|какие функции|что умееш)/.test(q)) return 'capabilities';
  if (/(еще|ещё|продолж|дальше|что еще|что ещё|и дальше)/.test(q)) return 'continue';
  if (/(убыточ|просад|хуже всего|минусовые|в моем портфеле.*акци|самые плохие позиции)/.test(q)) return 'worst_portfolio';
  if (/(как дела|как ты|как сам|как настроение|how are you)/.test(q) && !hasFinance) return 'how_are_you';
  if (
    /(топ акц|лучш(ая|ие)|best stock|top stock|топ.*рынк|рынки сегодня|топ.*крипт|лучшие акции|популярн.*акц|какие акции популярны|что сейчас популярно|горячие акции|лидеры роста|gainers)/.test(
      q
    )
  )
    return 'top_stocks';
  return null;
}

export function shouldFallbackUnknown(text: string, lastAssistantPlain: string | null): boolean {
  if (tryAdvisorMathScratchpad(text.trim()) != null) return false;
  const q = normalizeUserText(text);
  if (!q || q.length < 2) return false;
  if (wantsCompareLexeme(q)) return false;
  if (
    lastAssistantPlain &&
    lastAssistantPlain.trim().length > 0 &&
    /#\d+/.test(text) &&
    q.split(/\s+/).filter(Boolean).length <= 8
  ) {
    return false;
  }
  if (/(акци|портфел|рынк|крипт|тикер|risk|анализ|сценар|ребаланс|вход|доход|убыт|прибыл|дивиденд|новост|сравн|бумаг|облигац|etf)/.test(q)) {
    return false;
  }
  const shortFollowUp =
    lastAssistantPlain &&
    lastAssistantPlain.trim().length > 0 &&
    q.split(/\s+/).filter(Boolean).length <= 14;
  if (shortFollowUp) {
    const clarifyVerb = /(?:^|[\s,.:;])(?:разбери|поясни|упрости|сформулируй|разложи|структурируй|перефразируй)(?:\s|$)/i.test(q);
    const clarifyPlan = /(?:^|[\s,.:;])дай\s+план/i.test(q);
    const threeSteps = /три\s+прост|по\s+шагам|пошагов|в\s+три\s+шаг/i.test(q);
    const shorter = /короче|проще|ещ[ёе]\s+раз|повтори|уточни|продолжи|дальше/i.test(q);
    const thisContext = /это/i.test(q) && /шаг|разбор|список|пункт|ошибк|ответ/i.test(q);
    const plainLang = /(?:на|по)\s+(?:русском|понятн)/i.test(q);
    if (clarifyVerb || clarifyPlan || threeSteps || shorter || thisContext || plainLang) {
      return false;
    }
  }
  if (
    /что\s+такое|что\s+за\s|что\s+значит|расскажи(?:\s+мне)?\s+(?:про|об)\s|расскажи\s+про\s+понятие|объясни(?:\s+мне)?|хочу\s+понять|(^|\s)понятие(\s|$)|(^|\s)термин(\s|$)|глоссар|определен|означает|как\s+считается/i.test(
      q
    )
  ) {
    return false;
  }
  /** Чеклист / сводка — отдаём в офлайн-разбор, не в «не понял». */
  if (
    /чеклист|что\s+проверить|на\s+сегодня|утренн\w+\s+чек|вечерн\w+\s+чек|дел\s+на\s+день/i.test(q) &&
    /портфел|заявк|лимит|котиров|риск|кэш|позиц|сделк|бирж|рынок/i.test(q)
  ) {
    return false;
  }
  if (
    /(?:сводк|резюм|кратк\w*|одн\w+\s+строк|одн\w+\s+предлож|в\s+двух\s+слов|tl\s*;?\s*dr)/i.test(q) &&
    /портфел|снимок|позиц|бумаг|акци|счёт|счет|инвест/i.test(q)
  ) {
    return false;
  }
  /** Бриф / разбор избранного — офлайн-ветка в advancedAdvisor. */
  if (
    /(?:избранн|watchlist|наблюд|отслежив)/i.test(q) &&
    /(?:бриф|разбор|анализ|разбери|оцени|что\s+с|рекомендац|прогноз|покупк|продав|стоит\s+ли|монитор)/i.test(q)
  ) {
    return false;
  }
  /** Список отслеживаемых (избранное) — офлайн-ветка. */
  if (
    /(?:избранн|watchlist|вотчлист|наблюд|отслежив|слежу|мониторишь|фонов)/i.test(q) &&
    /(?:список|какие|перечисли|покажи|мои|за\s+какими|что\s+я\s+слежу|что\s+отслеживаю|какие\s+акци|какие\s+тикер|отслеживаемые)/i.test(
      q
    )
  ) {
    return false;
  }
  return q.split(' ').length <= 10;
}
