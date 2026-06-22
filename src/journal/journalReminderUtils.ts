import type {
  BoardEvent,
  JournalEventRepeat,
  JournalNote,
  JournalWeekdayExpo,
  StickyEmbedKind,
} from './journalTypes';

/** Порядок: пн … вс → Expo weekday 2…1 */
export const WEEKDAY_TOGGLE_ORDER: { expo: JournalWeekdayExpo; short: string }[] = [
  { expo: 2, short: 'Пн' },
  { expo: 3, short: 'Вт' },
  { expo: 4, short: 'Ср' },
  { expo: 5, short: 'Чт' },
  { expo: 6, short: 'Пт' },
  { expo: 7, short: 'Сб' },
  { expo: 1, short: 'Вс' },
];

export function resolveEventRepeat(ev: BoardEvent): JournalEventRepeat {
  return ev.repeat ?? { kind: 'once' };
}

export function normalizeWeekdayList(days: number[]): JournalWeekdayExpo[] {
  const set = new Set<number>();
  for (const d of days) {
    if (d >= 1 && d <= 7) set.add(d);
  }
  return Array.from(set).sort((a, b) => a - b) as JournalWeekdayExpo[];
}

export function formatBoardEventTargetTag(ev: BoardEvent): string {
  if (ev.xyChartId) return ' · график (холст)';
  if (ev.noteId) return ' · заметка';
  if (ev.stickyEmbedTarget && ev.cardId) {
    const m: Record<string, string> = {
      chart: ' · график',
      orderbook: ' · стакан',
      table: ' · таблица',
      image: ' · фото',
      probability: ' · вероятности',
    };
    return m[ev.stickyEmbedTarget] ?? '';
  }
  if (ev.cardId) return ' · стикер';
  return '';
}

/** Любое напоминание, привязанное к стикеру (весь стикер или вложение). */
export function boardEventHasReminderOnCard(events: readonly BoardEvent[], cardId: string): boolean {
  return events.some((e) => e.cardId === cardId && !e.xyChartId);
}

/** Напоминание на весь стикер (не к вложению и не к графику на холсте). */
export function boardEventHasReminderOnStickyWhole(events: readonly BoardEvent[], cardId: string): boolean {
  return events.some((e) => e.cardId === cardId && !e.xyChartId && !e.stickyEmbedTarget);
}

/** Напоминание на вложение стикера (график, стакан, таблица, фото). */
export function boardEventHasReminderOnStickyEmbed(
  events: readonly BoardEvent[],
  cardId: string,
  kind: StickyEmbedKind
): boolean {
  return events.some((e) => e.cardId === cardId && !e.xyChartId && e.stickyEmbedTarget === kind);
}

export function boardEventHasReminderOnXyChart(events: readonly BoardEvent[], chartId: string): boolean {
  return events.some((e) => e.xyChartId === chartId);
}

export function formatEventScheduleLine(ev: BoardEvent): string {
  const r = resolveEventRepeat(ev);
  const d = new Date(ev.at);
  const t = Number.isFinite(d.getTime())
    ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    : '—';
  const tag = formatBoardEventTargetTag(ev);
  if (r.kind === 'once') {
    return (Number.isFinite(d.getTime()) ? d.toLocaleString('ru-RU') : '—') + tag;
  }
  if (r.kind === 'daily') {
    const skip = r.skipWeekdays?.length ? normalizeWeekdayList(r.skipWeekdays) : [];
    if (!skip.length) return `Каждый день в ${t}${tag}`;
    const labels = skip
      .map((wd) => WEEKDAY_TOGGLE_ORDER.find((x) => x.expo === wd)?.short ?? String(wd))
      .join(', ');
    return `Каждый день в ${t}, не напоминать: ${labels}${tag}`;
  }
  const labels = r.weekdays
    .map((wd) => WEEKDAY_TOGGLE_ORDER.find((x) => x.expo === wd)?.short ?? String(wd))
    .join(', ');
  return `${labels || '—'} · ${t}${tag}`;
}

const ALL_EXPO_WEEKDAYS: JournalWeekdayExpo[] = [1, 2, 3, 4, 5, 6, 7];

export type ReminderScheduleDraft = {
  enabled: boolean;
  mode: 'once' | 'daily' | 'weekly';
  at: Date;
  weekdays: JournalWeekdayExpo[];
  /** Режим «каждый день»: дни недели, когда уведомление не срабатывает. */
  dailySkipWeekdays: JournalWeekdayExpo[];
};

export function reminderDraftFromNote(note: JournalNote | null): ReminderScheduleDraft {
  const defaultAt = new Date(Date.now() + 60 * 60 * 1000);
  if (!note?.reminderAt) {
    return {
      enabled: false,
      mode: 'once',
      at: defaultAt,
      weekdays: [2, 3, 4, 5, 6],
      dailySkipWeekdays: [],
    };
  }
  const r = note.reminderRepeat ?? { kind: 'once' as const };
  const at = new Date(note.reminderAt);
  const safeAt = Number.isFinite(at.getTime()) ? at : defaultAt;
  if (r.kind === 'weekly') {
    return {
      enabled: true,
      mode: 'weekly',
      at: safeAt,
      weekdays: r.weekdays.length ? normalizeWeekdayList(r.weekdays) : [2, 3, 4, 5, 6],
      dailySkipWeekdays: [],
    };
  }
  if (r.kind === 'daily') {
    const skip =
      r.skipWeekdays?.length ? normalizeWeekdayList(r.skipWeekdays) : [];
    return {
      enabled: true,
      mode: 'daily',
      at: safeAt,
      weekdays: [2, 3, 4, 5, 6],
      dailySkipWeekdays: skip,
    };
  }
  return {
    enabled: true,
    mode: 'once',
    at: safeAt,
    weekdays: [2, 3, 4, 5, 6],
    dailySkipWeekdays: [],
  };
}

export function weeklyDaysToDailyIfFull(days: JournalWeekdayExpo[]): JournalEventRepeat {
  if (days.length === 7) return { kind: 'daily' };
  return { kind: 'weekly', weekdays: days };
}

/** Памятка для доски / заметки: вернуть поля reminder или null (выключено). */
export function buildReminderPayload(
  draft: ReminderScheduleDraft
): { reminderAt: string; repeat: JournalEventRepeat } | null {
  if (!draft.enabled) return null;
  const d = new Date(draft.at);
  if (!Number.isFinite(d.getTime())) return null;
  if (draft.mode === 'once') {
    if (d.getTime() <= Date.now()) return null;
    return {
      reminderAt: d.toISOString(),
      repeat: { kind: 'once' },
    };
  }
  if (draft.mode === 'daily') {
    const skip = normalizeWeekdayList(draft.dailySkipWeekdays);
    const activeCount = ALL_EXPO_WEEKDAYS.filter((w) => !skip.includes(w)).length;
    if (activeCount === 0) return null;
    return {
      reminderAt: d.toISOString(),
      repeat: skip.length > 0 ? { kind: 'daily', skipWeekdays: skip } : { kind: 'daily' },
    };
  }
  const wd = normalizeWeekdayList(draft.weekdays);
  if (wd.length === 0) return null;
  return {
    reminderAt: d.toISOString(),
    repeat: weeklyDaysToDailyIfFull(wd),
  };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Локальная дата для поля ввода ГГГГ-ММ-ДД */
export function formatDateForReminderInput(d: Date): string {
  if (!Number.isFinite(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Локальное время ЧЧ:ММ */
export function formatTimeForReminderInput(d: Date): string {
  if (!Number.isFinite(d.getTime())) return '';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * Разбор даты и времени в локальном поясе (поля из UI).
 * Дата: ГГГГ-ММ-ДД, время: Ч:ММ или ЧЧ:ММ
 */
export function parseReminderDateTimeLocal(dateStr: string, timeStr: string): Date | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const tm = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!dm || !tm) return null;
  const y = Number(dm[1]);
  const mo = Number(dm[2]);
  const day = Number(dm[3]);
  const h = Number(tm[1]);
  const mi = Number(tm[2]);
  if (![y, mo, day, h, mi].every(Number.isFinite)) return null;
  if (h < 0 || h > 23 || mi < 0 || mi > 59 || mo < 1 || mo > 12 || day < 1 || day > 31) return null;
  const dt = new Date(y, mo - 1, day, h, mi, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== day) return null;
  return dt;
}

export function formatNoteReminderLine(note: JournalNote): string {
  if (!note.reminderAt) return '';
  const synthetic: BoardEvent = {
    id: 'n',
    title: note.title,
    at: note.reminderAt,
    repeat: note.reminderRepeat,
  };
  return formatEventScheduleLine(synthetic);
}
