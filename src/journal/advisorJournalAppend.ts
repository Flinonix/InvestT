import { loadJournal, saveJournal } from './journalStorage';
import { STICKY_PALETTE, type JournalNote, type StickyLine } from './journalTypes';

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

/** Добавляет текстовую заметку в журнал (в начало списка). */
export async function appendAdvisorTextNote(title: string, body: string): Promise<void> {
  const t = title.trim().slice(0, 200);
  const b = body.trim();
  if (!t || !b) return;
  const data = await loadJournal();
  const note: JournalNote = {
    id: newId('n'),
    title: t,
    body: b,
    color: STICKY_PALETTE[data.notes.length % STICKY_PALETTE.length] ?? STICKY_PALETTE[0],
    createdAt: nowIso(),
    updatedAt: nowIso(),
    contentMode: 'text',
  };
  data.notes = [note, ...data.notes];
  await saveJournal(data);
}

/** Добавляет заметку в режиме «Задачи» (чеклист). */
export async function appendAdvisorTaskNote(title: string, taskTitles: string[]): Promise<void> {
  const titles = taskTitles.map((x) => x.trim()).filter(Boolean).slice(0, 40);
  if (titles.length === 0) return;
  const data = await loadJournal();
  const lines: StickyLine[] = titles.map((text) => ({ id: newId('ln'), text, done: false }));
  const note: JournalNote = {
    id: newId('n'),
    title: title.trim().slice(0, 200) || 'Задачи от ИИ-тренера',
    body: '',
    color: STICKY_PALETTE[data.notes.length % STICKY_PALETTE.length] ?? STICKY_PALETTE[0],
    createdAt: nowIso(),
    updatedAt: nowIso(),
    contentMode: 'tasks',
    lines,
  };
  data.notes = [note, ...data.notes];
  await saveJournal(data);
}

/** Полный текст переписки (сообщения user/assistant) одной заметкой. */
export async function appendAdvisorChatTranscript(lines: { role: string; content: string }[]): Promise<void> {
  const parts: string[] = [];
  for (const m of lines) {
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    const label = m.role === 'user' ? 'Вы' : 'Тренер';
    parts.push(`${label}:\n${m.content}`);
  }
  const body = parts.join('\n\n—\n\n').trim();
  if (!body) return;
  await appendAdvisorTextNote(`ИИ-тренер — переписка ${new Date().toLocaleString('ru-RU')}`, body);
}

/** Добавляет заметку с изображением (например, скрин симуляции графика). */
export async function appendAdvisorImageNote(title: string, imageUri: string, body = ''): Promise<void> {
  const t = title.trim().slice(0, 200);
  if (!t || !imageUri) return;
  const data = await loadJournal();
  const now = nowIso();
  const note: JournalNote = {
    id: newId('n'),
    title: t,
    body: body.trim(),
    color: STICKY_PALETTE[data.notes.length % STICKY_PALETTE.length] ?? STICKY_PALETTE[0],
    createdAt: now,
    updatedAt: now,
    contentMode: 'text',
    stickyEmbeds: [
      {
        id: newId('emb'),
        payload: { kind: 'image', image: { uri: imageUri, addedAt: now } },
      },
    ],
  };
  data.notes = [note, ...data.notes];
  await saveJournal(data);
}
