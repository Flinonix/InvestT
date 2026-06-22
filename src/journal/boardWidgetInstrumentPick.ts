import type { JournalInstrumentRef } from './journalTypes';

export type BoardWidgetInstrumentPickKind = 'news_headlines' | 'quote_spark';

type Pending = { widgetId: string; kind: BoardWidgetInstrumentPickKind };

let pending: Pending | null = null;
let onPicked: ((instr: JournalInstrumentRef) => void) | null = null;
let pendingExpiresAt = 0;

const TTL_MS = 5 * 60 * 1000;

export function armBoardWidgetInstrumentPick(
  request: Pending,
  callback: (instr: JournalInstrumentRef) => void
) {
  pending = request;
  onPicked = callback;
  pendingExpiresAt = Date.now() + TTL_MS;
}

export function clearBoardWidgetInstrumentPick() {
  pending = null;
  onPicked = null;
  pendingExpiresAt = 0;
}

export function peekBoardWidgetInstrumentPickPending(): Pending | null {
  if (!pending || Date.now() > pendingExpiresAt) {
    clearBoardWidgetInstrumentPick();
    return null;
  }
  return pending;
}

/**
 * Если активен выбор инструмента для виджета ежедневника — применить и вернуть true
 * (экран «Рынок» не открывает карточку инструмента).
 */
export function consumeBoardWidgetInstrumentPickFromMarket(instr: JournalInstrumentRef): boolean {
  if (!pending || !onPicked || Date.now() > pendingExpiresAt) {
    clearBoardWidgetInstrumentPick();
    return false;
  }
  const cb = onPicked;
  clearBoardWidgetInstrumentPick();
  cb(instr);
  return true;
}
