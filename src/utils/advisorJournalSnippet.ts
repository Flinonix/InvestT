import { loadJournal } from '../journal/journalStorage';

/** Одна строка для контекста тренера: самая свежая по updatedAt заметка. */
export async function loadLatestJournalSnippetForCoach(maxLen = 220): Promise<string | null> {
  try {
    const j = await loadJournal();
    const notes = j.notes ?? [];
    if (notes.length === 0) return null;
    const sorted = [...notes].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    const n = sorted[0]!;
    const title = (n.title ?? '').trim() || 'Заметка';
    let body = '';
    if (n.body && n.body.trim()) {
      body = n.body.replace(/\s+/g, ' ').trim();
    } else if (Array.isArray(n.lines) && n.lines.length > 0) {
      body = n.lines
        .map((l) => (typeof l.text === 'string' ? l.text : ''))
        .filter(Boolean)
        .join(' · ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    const snippet = body ? `${title}: ${body}`.slice(0, maxLen) : title.slice(0, maxLen);
    return snippet.length > 0 ? snippet : null;
  } catch {
    return null;
  }
}
