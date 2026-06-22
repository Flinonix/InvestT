import type { BoardCard, JournalNote } from './journalTypes';

let pendingBoardCard: BoardCard | null = null;
let pendingJournalNote: JournalNote | null = null;

export function enqueuePendingBoardCard(card: BoardCard): void {
  pendingBoardCard = card;
}

export function takePendingBoardCard(): BoardCard | null {
  const c = pendingBoardCard;
  pendingBoardCard = null;
  return c;
}

export function enqueuePendingJournalNote(note: JournalNote): void {
  pendingJournalNote = note;
}

export function takePendingJournalNote(): JournalNote | null {
  const n = pendingJournalNote;
  pendingJournalNote = null;
  return n;
}
