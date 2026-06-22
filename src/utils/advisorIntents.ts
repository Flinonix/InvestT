/**
 * Локальные эвристики для ИИ-ассистента: язык, напоминания, черновики сделок.
 */

export type AdvisorUserLang = 'ru' | 'en';

/** Определяет язык последнего сообщения пользователя (для TTS и коротких дисклеймеров). */
export function detectAdvisorUserLang(text: string): AdvisorUserLang {
  const t = text.trim();
  if (!t) return 'ru';
  if (/[а-яё]/i.test(t)) return 'ru';
  if (/\b(what|who|tell me|show me|about|portfolio|summary|risks|stocks|market|news|remind)\b/i.test(t)) {
    return 'en';
  }
  return 'ru';
}

/** Короткий дисклеймер для ответов API (когда отключён полный футер dry-run). */
export function advisorApiDisclaimerFooter(lang: AdvisorUserLang): string {
  if (lang === 'en') {
    return '\n\n—\nNot personal investment advice. Local snapshot on your device.';
  }
  return '\n\n—\nНе персональная инвестиционная рекомендация. Данные с вашего устройства.';
}

export type TradeDraftMarket = {
  kind: 'market_order';
  side: 'buy' | 'sell';
  qty: number;
  symbol: string;
};

export type TradeDraftLimit = {
  kind: 'limit_order' | 'conditional_order';
  side: 'buy' | 'sell';
  qty: number;
  symbol: string;
  price: number;
};

export type TradeDraftAlert = {
  kind: 'price_alert';
  symbol: string;
  threshold: number;
  alertKind: 'gte' | 'lte';
};

export type TradeDraftAction = TradeDraftMarket | TradeDraftLimit | TradeDraftAlert;

export type TradeDraftContext = {
  lastPrice?: number;
  settlement: 'RUB' | 'USD';
  displaySymbol?: string;
};

/** Текстовый черновик сделки перед подтверждением. */
export function buildTradeConfirmDraft(action: TradeDraftAction, ctx: TradeDraftContext): string {
  const sym = (ctx.displaySymbol ?? action.symbol).trim();
  const cur = ctx.settlement === 'RUB' ? '₽' : '$';
  if (action.kind === 'market_order') {
    const lines = [
      'Черновик сделки:',
      `• ${action.side === 'buy' ? 'Покупка' : 'Продажа'} ${action.qty} ${sym}`,
    ];
    const px = ctx.lastPrice;
    if (px != null && Number.isFinite(px)) {
      lines.push(`• Цена по снимку: ${px.toFixed(ctx.settlement === 'RUB' ? 2 : 4)} ${cur}`);
      const gross = action.qty * px;
      lines.push(`• Ориентир суммы: ${gross.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ${cur}`);
    } else {
      lines.push('• Цена: будет взята из снимка при подтверждении');
    }
    return lines.join('\n');
  }
  if (action.kind === 'limit_order' || action.kind === 'conditional_order') {
    const kindLabel = action.kind === 'conditional_order' ? 'Условная заявка' : 'Лимитная заявка';
    return [
      'Черновик сделки:',
      `• ${kindLabel}: ${action.side === 'buy' ? 'покупка' : 'продажа'}`,
      `• Кол-во: ${action.qty} ${sym}`,
      `• Цена: ${action.price.toFixed(ctx.settlement === 'RUB' ? 2 : 4)} ${cur}`,
    ].join('\n');
  }
  if (action.kind === 'price_alert') {
    const cmp = action.alertKind === 'gte' ? '≥' : '≤';
    return ['Черновик уведомления:', `• ${sym} ${cmp} ${action.threshold}`].join('\n');
  }
  return '';
}

export type ParsedAdvisorReminder = { title: string; at: Date };

/**
 * Распознаёт простые фразы напоминания для события ежедневника.
 * Примеры: «напомни завтра проверить портфель», «remind me tomorrow rebalance», «напомни через 2 часа …».
 */
export function parseAdvisorReminderRequest(text: string): ParsedAdvisorReminder | null {
  const raw = text.trim();
  if (!raw) return null;

  if (/^напомни\s+завтра(?=\s|$)/i.test(raw)) {
    const ruTomorrow = /^напомни\s+завтра(?:\s+в\s+(\d{1,2})(?::(\d{2}))?)?\s*(.*)$/i.exec(raw);
    if (ruTomorrow) {
      const title = (ruTomorrow[3] ?? '').trim() || 'Напоминание';
      const h = ruTomorrow[1] != null ? Math.min(23, Math.max(0, parseInt(ruTomorrow[1], 10))) : 9;
      const min = ruTomorrow[2] != null ? Math.min(59, Math.max(0, parseInt(ruTomorrow[2], 10))) : 0;
      const at = new Date();
      at.setDate(at.getDate() + 1);
      at.setHours(h, min, 0, 0);
      return { title: title.slice(0, 200), at };
    }
  }

  const ruDayAfter = /^напомни\s+послезавтра(?=\s|$)(?:\s+в\s+(\d{1,2})(?::(\d{2}))?)?\s*(.*)$/i.exec(raw);
  if (ruDayAfter) {
    const title = (ruDayAfter[3] ?? 'Напоминание').trim() || 'Напоминание';
    const h = ruDayAfter[1] != null ? Math.min(23, Math.max(0, parseInt(ruDayAfter[1], 10))) : 9;
    const min = ruDayAfter[2] != null ? Math.min(59, Math.max(0, parseInt(ruDayAfter[2], 10))) : 0;
    const at = new Date();
    at.setDate(at.getDate() + 2);
    at.setHours(h, min, 0, 0);
    return { title: title.slice(0, 200), at };
  }

  const ruIn = /^напомни\s+через\s+(\d+)\s*(час|часа|часов|мин|минут|минуты|минуту)\s+(.+)$/i.exec(raw);
  if (ruIn) {
    const n = parseInt(ruIn[1]!, 10);
    const unit = ruIn[2]!.toLowerCase();
    const title = (ruIn[3] ?? '').trim() || 'Напоминание';
    if (!Number.isFinite(n) || n <= 0 || n > 24 * 365) return null;
    const ms = unit.startsWith('час') ? n * 3600_000 : n * 60_000;
    const at = new Date(Date.now() + ms);
    return { title: title.slice(0, 200), at };
  }

  const enTomorrow = /^remind me\s+tomorrow(?:\s+at\s+(\d{1,2})(?::(\d{2}))?)?\s*[:\s]+(.+)$/i.exec(raw);
  if (enTomorrow) {
    const title = (enTomorrow[3] ?? 'Reminder').trim() || 'Reminder';
    const h = enTomorrow[1] != null ? Math.min(23, Math.max(0, parseInt(enTomorrow[1], 10))) : 9;
    const min = enTomorrow[2] != null ? Math.min(59, Math.max(0, parseInt(enTomorrow[2], 10))) : 0;
    const at = new Date();
    at.setDate(at.getDate() + 1);
    at.setHours(h, min, 0, 0);
    return { title: title.slice(0, 200), at };
  }

  return null;
}
