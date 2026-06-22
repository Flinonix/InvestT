import type {
  JournalNote,
  JournalNoteListFolder,
  JournalNoteListLayoutEntry,
} from './journalTypes';

export type NoteListRow =
  | { type: 'header'; key: string; label: string }
  | { type: 'note'; key: string; note: JournalNote };

/** Строка для DraggableFlatList во вкладке «Заметки» (категория «Все», без поиска). */
export type NotesDraggableRow =
  | { kind: 'section'; key: string; label: string }
  | { kind: 'folder'; key: string; folder: JournalNoteListFolder }
  | { kind: 'note'; key: string; note: JournalNote; indent: boolean };

/** Строки списка без заголовков секций (для layout и DnD). */
export type NotesDraggableDataRow = Extract<NotesDraggableRow, { kind: 'folder' } | { kind: 'note' }>;

/** Убрать заголовки секций перед логикой порядка / DnD. */
export function stripNoteListDraggableSections(rows: NotesDraggableRow[]): NotesDraggableRow[] {
  return rows.filter((r) => r.kind !== 'section');
}

/** Всегда блок папок, затем заметки (корневые строки списка). */
export function canonicalFolderBlockNotesFirst(rows: NotesDraggableRow[]): NotesDraggableDataRow[] {
  const folders = rows.filter((r): r is Extract<NotesDraggableRow, { kind: 'folder' }> => r.kind === 'folder');
  const notes = rows.filter((r): r is Extract<NotesDraggableRow, { kind: 'note' }> => r.kind === 'note');
  return [...folders, ...notes];
}

/** Заголовки «Папки» / «Заметки» между блоками. */
export function withNoteListSectionHeaders(rows: NotesDraggableRow[]): NotesDraggableRow[] {
  const folders = rows.filter((r): r is Extract<NotesDraggableRow, { kind: 'folder' }> => r.kind === 'folder');
  const notes = rows.filter((r): r is Extract<NotesDraggableRow, { kind: 'note' }> => r.kind === 'note');
  return [
    { kind: 'section', key: 'sec-folders', label: 'Папки' },
    ...folders,
    { kind: 'section', key: 'sec-notes', label: 'Заметки' },
    ...notes,
  ];
}

/** Индекс строки (без секций) для элемента списка с секциями. */
export function noteListStripIndexForDisplayRow(data: NotesDraggableRow[], displayIdx: number): number {
  if (displayIdx < 0 || displayIdx >= data.length) return -1;
  if (data[displayIdx]!.kind === 'section') return -1;
  let s = 0;
  for (let i = 0; i < displayIdx; i++) {
    if (data[i]!.kind !== 'section') s++;
  }
  return s;
}

/** Текст для поиска по заметке (заголовок, тело, строки списков, тикер). */
export function noteSearchableText(note: JournalNote): string {
  const parts: string[] = [note.title, note.body];
  if (note.lines?.length) {
    parts.push(...note.lines.map((l) => l.text));
  }
  if (note.instrument) {
    parts.push(note.instrument.symbol, note.instrument.displaySymbol ?? '', note.instrument.name ?? '');
  }
  return parts.join('\n').toLowerCase();
}

export function filterNotesByQuery(notes: JournalNote[], q: string): JournalNote[] {
  const s = q.trim().toLowerCase();
  if (!s) return notes;
  return notes.filter((n) => noteSearchableText(n).includes(s));
}

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Группировка по `updatedAt`: сегодня / вчера / раньше; внутри группы — по убыванию даты. */
export function groupNotesByDate(notes: JournalNote[]): { label: string; notes: JournalNote[] }[] {
  const now = new Date();
  const t0 = startOfLocalDay(now);
  const tYesterday = t0 - 86400000;
  const today: JournalNote[] = [];
  const yesterday: JournalNote[] = [];
  const older: JournalNote[] = [];
  const sorted = [...notes].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  for (const n of sorted) {
    const t = new Date(n.updatedAt).getTime();
    if (t >= t0) today.push(n);
    else if (t >= tYesterday) yesterday.push(n);
    else older.push(n);
  }
  const out: { label: string; notes: JournalNote[] }[] = [];
  if (today.length) out.push({ label: 'Сегодня', notes: today });
  if (yesterday.length) out.push({ label: 'Вчера', notes: yesterday });
  if (older.length) out.push({ label: 'Раньше', notes: older });
  return out;
}

/** Начальный порядок списка: закреплённые, затем по датам (как в `buildNoteListRows`), только заметки. */
export function buildInitialNoteListLayout(notes: JournalNote[]): JournalNoteListLayoutEntry[] {
  const pinned = notes.filter((n) => n.pinned === true);
  const rest = notes.filter((n) => !n.pinned);
  const groups = groupNotesByDate(rest);
  const rows: JournalNoteListLayoutEntry[] = [];
  const pushSorted = (arr: JournalNote[]) => {
    const sorted = [...arr].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    for (const n of sorted) rows.push({ type: 'note', id: n.id });
  };
  if (pinned.length > 0) {
    const pinnedSorted = [...pinned].sort((a, b) => {
      const ta = new Date(a.pinnedAt ?? a.updatedAt).getTime();
      const tb = new Date(b.pinnedAt ?? b.updatedAt).getTime();
      if (tb !== ta) return tb - ta;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    pushSorted(pinnedSorted);
  }
  for (const g of groups) pushSorted(g.notes);
  return rows;
}

/** Удалить из layout папку и «поднять» вложенные заметки на её место. */
export function removeFolderFromLayout(
  layout: JournalNoteListLayoutEntry[],
  folderId: string
): JournalNoteListLayoutEntry[] {
  const ix = layout.findIndex((e) => e.type === 'folder' && e.id === folderId);
  if (ix < 0) return layout;
  const lifted: JournalNoteListLayoutEntry[] = [];
  let j = ix + 1;
  while (j < layout.length) {
    const x = layout[j]!;
    if (x.type === 'note') {
      lifted.push(x);
      j++;
    } else break;
  }
  return normalizeLayoutRootZones([...layout.slice(0, ix), ...lifted, ...layout.slice(j)]);
}

/** Активная папка при обходе layout: для каждой заметки — id папки или null (корень). */
export function noteParentFolderIdsFromLayout(
  layout: JournalNoteListLayoutEntry[]
): Map<string, string | null> {
  const map = new Map<string, string | null>();
  let currentFolder: string | null = null;
  for (const e of layout) {
    if (e.type === 'folder') {
      currentFolder = e.id;
    } else if (e.type === 'root_zone') {
      currentFolder = null;
    } else {
      map.set(e.id, currentFolder);
    }
  }
  return map;
}

/** Убрать битые id, добавить новые заметки в конец (по убыванию updatedAt среди отсутствующих). */
export function reconcileNoteListLayout(
  layout: JournalNoteListLayoutEntry[],
  notes: JournalNote[],
  validFolderIds: string[]
): JournalNoteListLayoutEntry[] {
  const noteIds = new Set(notes.map((n) => n.id));
  const folderIdSet = new Set(validFolderIds);
  const seen = new Set<string>();
  const out: JournalNoteListLayoutEntry[] = [];
  for (const e of layout) {
    if (e.type === 'root_zone') {
      const key = 'z:root';
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(e);
      continue;
    }
    if (e.type === 'folder') {
      if (!folderIdSet.has(e.id)) continue;
      const key = `f:${e.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(e);
    } else {
      if (!noteIds.has(e.id)) continue;
      const key = `n:${e.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(e);
    }
  }
  const missing = notes.filter((n) => !seen.has(`n:${n.id}`));
  missing.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  const missingEntries: JournalNoteListLayoutEntry[] = missing.map((n) => ({ type: 'note', id: n.id }));
  if (missingEntries.length > 0) {
    const ins = findRootNoteInsertIndex(out);
    out.splice(ins, 0, ...missingEntries);
  }
  return normalizeLayoutRootZones(out);
}

/** Граница «корневые заметки после блока папок»: вставка новых корневых id. */
export function findRootNoteInsertIndex(layout: JournalNoteListLayoutEntry[]): number {
  const rz = layout.findIndex((e) => e.type === 'root_zone');
  if (rz >= 0) {
    let j = rz + 1;
    while (j < layout.length && layout[j]!.type === 'note') j++;
    return j;
  }
  const ff = layout.findIndex((e) => e.type === 'folder');
  return ff === -1 ? layout.length : ff;
}

/**
 * Дочерние заметки папок по тем же правилам, что и `noteParentFolderIdsFromLayout`
 * (учёт `root_zone`). Иначе подряд идущие корневые заметки после блока папок ошибочно
 * попадали в последнюю папку.
 */
function folderChildIdsMapFromLayout(layout: JournalNoteListLayoutEntry[]): Map<string, string[]> {
  const parentMap = noteParentFolderIdsFromLayout(layout);
  const order = new Map<string, number>();
  for (let i = 0; i < layout.length; i++) {
    const e = layout[i]!;
    if (e.type === 'note') order.set(e.id, i);
  }
  const m = new Map<string, string[]>();
  for (const [noteId, folderId] of parentMap) {
    if (folderId == null) continue;
    const arr = m.get(folderId) ?? [];
    arr.push(noteId);
    m.set(folderId, arr);
  }
  for (const ids of m.values()) {
    ids.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  }
  return m;
}

/** Папка под курсором при DnD заметки: слот перед строкой `placeholderIndex` или сразу после предыдущей папки. */
export function resolveNoteListFolderDropHover(
  rows: NotesDraggableRow[],
  placeholderIndex: number
): string | null {
  if (placeholderIndex < 0) return null;
  // За пределами списка (оверскролл) не привязываем к последней папке — иначе при отпускании
  // у края экрана подсветка папки бывает неверной.
  if (placeholderIndex >= rows.length) {
    return null;
  }
  const at = rows[placeholderIndex];
  if (at?.kind === 'section') return null;
  if (at?.kind === 'folder') return at.folder.id;
  if (at?.kind === 'note' && placeholderIndex > 0) {
    for (let j = placeholderIndex - 1; j >= 0; j--) {
      const p = rows[j];
      if (p?.kind === 'section') {
        /** После заголовка «Заметки» идут только корневые заметки — не считаем их над папкой. */
        if (p.key === 'sec-notes') return null;
        continue;
      }
      if (p?.kind === 'folder') return p.folder.id;
      if (p?.kind === 'note') break;
    }
  }
  return null;
}

function extractNoteListFolderBlocksAndTail(layout: JournalNoteListLayoutEntry[]): {
  blocks: JournalNoteListLayoutEntry[][];
  tail: JournalNoteListLayoutEntry[];
} {
  const blocks: JournalNoteListLayoutEntry[][] = [];
  let i = 0;
  while (i < layout.length) {
    const e = layout[i]!;
    if (e.type !== 'folder') break;
    const block: JournalNoteListLayoutEntry[] = [e];
    i++;
    while (i < layout.length && layout[i]!.type === 'note') {
      block.push(layout[i]!);
      i++;
    }
    blocks.push(block);
  }
  return { blocks, tail: layout.slice(i) };
}

/** Закреплённые папки — выше остальных в блоке папок; среди закреплённых — по убыванию `pinnedAt` (новее выше). */
export function reorderNoteListFolderBlocksByPinned(
  layout: JournalNoteListLayoutEntry[],
  folders: JournalNoteListFolder[]
): JournalNoteListLayoutEntry[] {
  const pinMap = new Map(folders.map((f) => [f.id, f.pinned === true]));
  const folderById = new Map(folders.map((f) => [f.id, f]));
  const pinnedAtMs = (id: string): number => {
    const f = folderById.get(id);
    if (!f || f.pinned !== true) return 0;
    return new Date(f.pinnedAt ?? f.updatedAt).getTime();
  };
  const { blocks, tail } = extractNoteListFolderBlocksAndTail(layout);
  if (blocks.length === 0) return layout;
  const orderIdx = new Map(blocks.map((b, ix) => [(b[0] as { type: 'folder'; id: string }).id, ix]));
  const sorted = [...blocks].sort((a, b) => {
    const ida = (a[0] as { type: 'folder'; id: string }).id;
    const idb = (b[0] as { type: 'folder'; id: string }).id;
    const pa = pinMap.get(ida) === true ? 1 : 0;
    const pb = pinMap.get(idb) === true ? 1 : 0;
    if (pa !== pb) return pb - pa;
    if (pa === 1) {
      const da = pinnedAtMs(ida);
      const db = pinnedAtMs(idb);
      if (db !== da) return db - da;
    }
    return (orderIdx.get(ida) ?? 0) - (orderIdx.get(idb) ?? 0);
  });
  const flat = [...sorted.flat(), ...tail];
  return normalizeLayoutRootZones(flat);
}

/**
 * Корневые заметки: закреплённые сверху по `pinnedAt` (новее выше), остальные — прежний порядок.
 * Сохраняет вложенность папок: не опирается на `extractNoteListFolderBlocksAndTail`, если в layout
 * корневые заметки шли до первой папки (иначе заметки из папок ошибочно попадали в корень).
 */
export function reorderRootZoneNotesByPinned(
  layout: JournalNoteListLayoutEntry[],
  notes: JournalNote[]
): JournalNoteListLayoutEntry[] {
  const noteById = new Map(notes.map((n) => [n.id, n]));
  const parentMap = noteParentFolderIdsFromLayout(layout);

  const folderOrder: string[] = [];
  const seenFolder = new Set<string>();
  for (const e of layout) {
    if (e.type === 'folder' && !seenFolder.has(e.id)) {
      seenFolder.add(e.id);
      folderOrder.push(e.id);
    }
  }

  const noteLayoutIndex = new Map<string, number>();
  for (let i = 0; i < layout.length; i++) {
    const e = layout[i]!;
    if (e.type === 'note' && !noteLayoutIndex.has(e.id)) {
      noteLayoutIndex.set(e.id, i);
    }
  }

  const childNotesForFolder = (fid: string): { type: 'note'; id: string }[] => {
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const e of layout) {
      if (e.type !== 'note') continue;
      if (parentMap.get(e.id) !== fid) continue;
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      ids.push(e.id);
    }
    ids.sort((a, b) => (noteLayoutIndex.get(a) ?? 0) - (noteLayoutIndex.get(b) ?? 0));
    return ids.map((id) => ({ type: 'note' as const, id }));
  };

  const uniqueRootOrder: string[] = [];
  const rootSeen = new Set<string>();
  for (const e of layout) {
    if (e.type !== 'note') continue;
    if (parentMap.get(e.id) != null) continue;
    if (rootSeen.has(e.id)) continue;
    rootSeen.add(e.id);
    uniqueRootOrder.push(e.id);
  }

  const orderIdx = new Map(uniqueRootOrder.map((id, i) => [id, i]));
  const sortedRootIds = [...uniqueRootOrder].sort((a, b) => {
    const na = noteById.get(a);
    const nb = noteById.get(b);
    const pa = na?.pinned === true ? 1 : 0;
    const pb = nb?.pinned === true ? 1 : 0;
    if (pa !== pb) return pb - pa;
    if (pa === 1) {
      const ta = new Date(na!.pinnedAt ?? na!.updatedAt).getTime();
      const tb = new Date(nb!.pinnedAt ?? nb!.updatedAt).getTime();
      if (tb !== ta) return tb - ta;
    }
    return (orderIdx.get(a) ?? 0) - (orderIdx.get(b) ?? 0);
  });

  const out: JournalNoteListLayoutEntry[] = [];
  for (const fid of folderOrder) {
    out.push({ type: 'folder', id: fid });
    out.push(...childNotesForFolder(fid));
  }
  if (sortedRootIds.length > 0) {
    out.push({ type: 'root_zone' });
    for (const id of sortedRootIds) {
      out.push({ type: 'note', id });
    }
  }
  return normalizeLayoutRootZones(out);
}

/** Убирает лишние `root_zone` и вставляет маркер перед первой корневой заметкой после папок (если нужно). */
export function normalizeLayoutRootZones(layout: JournalNoteListLayoutEntry[]): JournalNoteListLayoutEntry[] {
  const childMap = folderChildIdsMapFromLayout(layout);
  const stripped = layout.filter((e) => e.type !== 'root_zone');
  const allInFolders = new Set<string>();
  for (const ids of childMap.values()) {
    for (const id of ids) allInFolders.add(id);
  }
  const firstFolderIx = stripped.findIndex((e) => e.type === 'folder');
  if (firstFolderIx < 0) return stripped;
  for (let i = firstFolderIx; i < stripped.length; i++) {
    const e = stripped[i]!;
    if (e.type !== 'note') continue;
    if (!allInFolders.has(e.id)) {
      return [...stripped.slice(0, i), { type: 'root_zone' }, ...stripped.slice(i)];
    }
  }
  return stripped;
}

/**
 * Новая папка сверху списка (пустая).
 * Раньше вставляли [folder, root_zone, …весь layout] — корневые заметки оказывались после строк
 * старых папок и ошибочно приписывались к последней папке перед ними.
 */
export function insertEmptyNoteListFolderInLayout(
  layout: JournalNoteListLayoutEntry[],
  folderId: string
): JournalNoteListLayoutEntry[] {
  const parentMap = noteParentFolderIdsFromLayout(layout);
  const folderOrder: string[] = [];
  const seenFolder = new Set<string>();
  for (const e of layout) {
    if (e.type === 'folder' && !seenFolder.has(e.id)) {
      seenFolder.add(e.id);
      folderOrder.push(e.id);
    }
  }
  const noteLayoutIndex = new Map<string, number>();
  for (let i = 0; i < layout.length; i++) {
    const e = layout[i]!;
    if (e.type === 'note' && !noteLayoutIndex.has(e.id)) {
      noteLayoutIndex.set(e.id, i);
    }
  }
  const childNotesForFolder = (fid: string): JournalNoteListLayoutEntry[] => {
    const ids: string[] = [];
    for (const e of layout) {
      if (e.type !== 'note') continue;
      if (parentMap.get(e.id) !== fid) continue;
      ids.push(e.id);
    }
    ids.sort((a, b) => (noteLayoutIndex.get(a) ?? 0) - (noteLayoutIndex.get(b) ?? 0));
    return ids.map((id) => ({ type: 'note' as const, id }));
  };
  const folderOrderSet = new Set(folderOrder);
  const rootIds: string[] = [];
  const rootSeen = new Set<string>();
  for (const e of layout) {
    if (e.type !== 'note') continue;
    const pid = parentMap.get(e.id);
    const isRoot = pid == null || !folderOrderSet.has(pid);
    if (!isRoot) continue;
    if (rootSeen.has(e.id)) continue;
    rootSeen.add(e.id);
    rootIds.push(e.id);
  }
  rootIds.sort((a, b) => (noteLayoutIndex.get(a) ?? 0) - (noteLayoutIndex.get(b) ?? 0));

  const out: JournalNoteListLayoutEntry[] = [{ type: 'folder', id: folderId }];
  for (const fid of folderOrder) {
    out.push({ type: 'folder', id: fid });
    out.push(...childNotesForFolder(fid));
  }
  if (rootIds.length > 0) {
    out.push({ type: 'root_zone' });
    for (const id of rootIds) {
      out.push({ type: 'note', id });
    }
  }
  return normalizeLayoutRootZones(out);
}

/** Разворачивает layout + справочники в плоский список для DraggableFlatList. */
export function buildNotesDraggableRows(
  layout: JournalNoteListLayoutEntry[],
  notes: JournalNote[],
  folders: JournalNoteListFolder[]
): NotesDraggableRow[] {
  const noteById = new Map(notes.map((n) => [n.id, n]));
  const folderById = new Map(folders.map((f) => [f.id, f]));
  const parentMap = noteParentFolderIdsFromLayout(layout);
  const rows: NotesDraggableRow[] = [];
  for (const e of layout) {
    if (e.type === 'root_zone') continue;
    if (e.type === 'folder') {
      const f = folderById.get(e.id);
      if (!f) continue;
      rows.push({ kind: 'folder', key: `f-${e.id}`, folder: f });
    } else {
      const n = noteById.get(e.id);
      if (!n) continue;
      const p = parentMap.get(e.id) ?? null;
      rows.push({ kind: 'note', key: `n-${e.id}`, note: n, indent: p != null });
    }
  }
  return rows;
}

/**
 * Только папки и корневые заметки — вложенные в папки не показываем в списке
 * (они доступны из модалки папки).
 */
export function buildNotesDraggableRowsVisibleOnly(
  layout: JournalNoteListLayoutEntry[],
  notes: JournalNote[],
  folders: JournalNoteListFolder[]
): NotesDraggableRow[] {
  const noteById = new Map(notes.map((n) => [n.id, n]));
  const folderById = new Map(folders.map((f) => [f.id, f]));
  const parentMap = noteParentFolderIdsFromLayout(layout);
  const folderRows: Extract<NotesDraggableRow, { kind: 'folder' }>[] = [];
  const noteRows: Extract<NotesDraggableRow, { kind: 'note' }>[] = [];
  for (const e of layout) {
    if (e.type === 'root_zone') continue;
    if (e.type === 'folder') {
      const f = folderById.get(e.id);
      if (!f) continue;
      folderRows.push({ kind: 'folder', key: `f-${e.id}`, folder: f });
    } else {
      const p = parentMap.get(e.id) ?? null;
      if (p != null) continue;
      const n = noteById.get(e.id);
      if (!n) continue;
      noteRows.push({ kind: 'note', key: `n-${e.id}`, note: n, indent: false });
    }
  }
  const folderOrderIdx = new Map(folderRows.map((r, i) => [r.folder.id, i]));
  const sortedFolders = [...folderRows].sort((a, b) => {
    const pa = a.folder.pinned === true ? 1 : 0;
    const pb = b.folder.pinned === true ? 1 : 0;
    if (pa !== pb) return pb - pa;
    if (pa === 1) {
      const ta = new Date(a.folder.pinnedAt ?? a.folder.updatedAt).getTime();
      const tb = new Date(b.folder.pinnedAt ?? b.folder.updatedAt).getTime();
      if (tb !== ta) return tb - ta;
    }
    return (folderOrderIdx.get(a.folder.id) ?? 0) - (folderOrderIdx.get(b.folder.id) ?? 0);
  });
  const noteOrderIdx = new Map(noteRows.map((r, i) => [r.note.id, i]));
  const sortedNotes = [...noteRows].sort((a, b) => {
    const pa = a.note.pinned === true ? 1 : 0;
    const pb = b.note.pinned === true ? 1 : 0;
    if (pa !== pb) return pb - pa;
    if (pa === 1) {
      const ta = new Date(a.note.pinnedAt ?? a.note.updatedAt).getTime();
      const tb = new Date(b.note.pinnedAt ?? b.note.updatedAt).getTime();
      if (tb !== ta) return tb - ta;
    }
    return (noteOrderIdx.get(a.note.id) ?? 0) - (noteOrderIdx.get(b.note.id) ?? 0);
  });
  return [...sortedFolders, ...sortedNotes];
}

function visibleRowsKeysEqual(a: NotesDraggableDataRow[], b: NotesDraggableDataRow[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.key !== b[i]!.key) return false;
  }
  return true;
}

/**
 * Восстанавливает полный `noteListLayout` после DnD по сокращённому списку
 * (только папки и корневые заметки). Слияние в папку — только если передан
 * `tuckFolderId` (папка под курсором в конце жеста) и индекс перетаскиваемой
 * корневой заметки в `visibleRows`.
 */
export function noteListLayoutFromVisibleDrag(
  prevLayout: JournalNoteListLayoutEntry[],
  visibleRows: NotesDraggableDataRow[],
  draggedIdx: number,
  tuckFolderId: string | null
): JournalNoteListLayoutEntry[] {
  const { rows: pulled, tuckMerge: merge } = pullNoteIntoFolderAfterDrop(
    visibleRows,
    draggedIdx,
    tuckFolderId
  );
  const pullMutated = !visibleRowsKeysEqual(visibleRows, pulled);
  let work = pulled;
  const childMap = folderChildIdsMapFromLayout(prevLayout);
  if (pullMutated && merge) {
    /** Убрать из корневого блока строк ту же заметку, что ушла в папку (иначе дубликат в layout → все «хвостовые» считаются вложенными). */
    work = work.filter((r) => !(r.kind === 'note' && r.note.id === merge.noteId));
    for (const [fid, ids] of childMap) {
      const ix = ids.indexOf(merge.noteId);
      if (ix >= 0) {
        childMap.set(fid, [...ids.slice(0, ix), ...ids.slice(ix + 1)]);
      }
    }
    const cur = [...(childMap.get(merge.folderId) ?? [])];
    if (!cur.includes(merge.noteId)) {
      childMap.set(merge.folderId, [merge.noteId, ...cur]);
    }
    const tuckFolderIx = work.findIndex((r) => r.kind === 'folder' && r.folder.id === merge.folderId);
    if (tuckFolderIx >= 0) {
      const rm = tuckFolderIx + 1;
      if (work[rm]?.kind === 'note' && work[rm]!.note.id === merge.noteId) {
        work = [...work.slice(0, rm), ...work.slice(rm + 1)];
      }
    }
  }
  const out: JournalNoteListLayoutEntry[] = [];
  const hadFolder = work.some((r) => r.kind === 'folder');
  let i = 0;
  while (i < work.length) {
    const row = work[i]!;
    if (row.kind === 'folder') {
      out.push({ type: 'folder', id: row.folder.id });
      for (const id of childMap.get(row.folder.id) ?? []) {
        out.push({ type: 'note', id });
      }
      i++;
    } else {
      let insertedRootZone = false;
      while (i < work.length) {
        const rn = work[i];
        if (rn?.kind !== 'note') break;
        if (hadFolder && !insertedRootZone) {
          out.push({ type: 'root_zone' });
          insertedRootZone = true;
        }
        out.push({ type: 'note', id: rn.note.id });
        i++;
      }
    }
  }
  return normalizeLayoutRootZones(out);
}

/** Положить заметку в папку списка (убирает её с прежнего места в layout). */
export function moveNoteIntoNoteListFolder(
  layout: JournalNoteListLayoutEntry[],
  folderId: string,
  noteId: string
): JournalNoteListLayoutEntry[] {
  const stripped = layout.filter((e) => !(e.type === 'note' && e.id === noteId));
  const ix = stripped.findIndex((e) => e.type === 'folder' && e.id === folderId);
  if (ix < 0) return layout;
  const existing: string[] = [];
  let j = ix + 1;
  while (j < stripped.length) {
    const x = stripped[j]!;
    if (x.type === 'note') {
      existing.push(x.id);
      j++;
    } else break;
  }
  const head = stripped.slice(0, ix + 1);
  const tail = stripped.slice(ix + 1 + existing.length);
  const children = [noteId, ...existing.filter((id) => id !== noteId)];
  const flat: JournalNoteListLayoutEntry[] = [
    ...head,
    ...children.map((id) => ({ type: 'note' as const, id })),
    ...tail,
  ];
  return normalizeLayoutRootZones(flat);
}

/**
 * Убрать заметку из папки в корень. Корневые id в layout идут только до первой папки — иначе заметка снова
 * считается вложенной.
 */
export function moveNoteOutOfNoteListFolder(
  layout: JournalNoteListLayoutEntry[],
  folderId: string,
  noteId: string
): JournalNoteListLayoutEntry[] {
  const ix = layout.findIndex((e) => e.type === 'folder' && e.id === folderId);
  if (ix < 0) return layout;
  const childIds: string[] = [];
  let j = ix + 1;
  while (j < layout.length) {
    const x = layout[j]!;
    if (x.type === 'note') {
      childIds.push(x.id);
      j++;
    } else break;
  }
  const k = childIds.indexOf(noteId);
  if (k < 0) return layout;
  const remaining = [...childIds.slice(0, k), ...childIds.slice(k + 1)];
  const tail = layout.slice(ix + 1 + childIds.length);
  const withoutLifted: JournalNoteListLayoutEntry[] = [
    ...layout.slice(0, ix),
    { type: 'folder', id: folderId },
    ...remaining.map((id) => ({ type: 'note' as const, id })),
    ...tail,
  ];
  const firstF = withoutLifted.findIndex((e) => e.type === 'folder');
  const insertAt = firstF === -1 ? withoutLifted.length : firstF;
  const lifted: JournalNoteListLayoutEntry = { type: 'note', id: noteId };
  return normalizeLayoutRootZones([
    ...withoutLifted.slice(0, insertAt),
    lifted,
    ...withoutLifted.slice(insertAt),
  ]);
}

/** Преобразует порядок строк Draggable обратно в `noteListLayout`. */
export function draggableRowsToLayout(rows: NotesDraggableRow[]): JournalNoteListLayoutEntry[] {
  const out: JournalNoteListLayoutEntry[] = [];
  for (const r of rows) {
    if (r.kind === 'section') continue;
    if (r.kind === 'folder') out.push({ type: 'folder', id: r.folder.id });
    else out.push({ type: 'note', id: r.note.id });
  }
  return out;
}

/** Id заметок внутри папки списка (в порядке layout), до следующей папки. */
export function noteIdsInNoteListFolder(
  layout: JournalNoteListLayoutEntry[],
  folderId: string
): string[] {
  const ix = layout.findIndex((e) => e.type === 'folder' && e.id === folderId);
  if (ix < 0) return [];
  const ids: string[] = [];
  for (let j = ix + 1; j < layout.length; j++) {
    const e = layout[j]!;
    if (e.type === 'folder' || e.type === 'root_zone') break;
    if (e.type === 'note') ids.push(e.id);
  }
  return ids;
}

/**
 * Убирает корневую заметку из плоского списка и помечает её для вложения в папку `tuckFolderId`
 * (решение о целевой папке принимает UI по hover при DnD).
 */
export type PullNoteIntoFolderAfterDropResult = {
  rows: NotesDraggableDataRow[];
  tuckMerge: { folderId: string; noteId: string } | null;
};

export function pullNoteIntoFolderAfterDrop(
  rows: NotesDraggableDataRow[],
  draggedIdx: number,
  tuckFolderId: string | null
): PullNoteIntoFolderAfterDropResult {
  if (!tuckFolderId || draggedIdx < 0 || draggedIdx >= rows.length) {
    return { rows, tuckMerge: null };
  }
  const dragged = rows[draggedIdx];
  if (!dragged || dragged.kind !== 'note') {
    return { rows, tuckMerge: null };
  }
  const hasFolder = rows.some((r) => r.kind === 'folder' && r.folder.id === tuckFolderId);
  if (!hasFolder) {
    return { rows, tuckMerge: null };
  }
  const copy = [...rows];
  copy.splice(draggedIdx, 1);
  return {
    rows: copy,
    tuckMerge: { folderId: tuckFolderId, noteId: dragged.note.id },
  };
}

export function buildNoteListRows(notes: JournalNote[], options?: { pinnedOnTop?: boolean }): NoteListRow[] {
  const pinnedOnTop = options?.pinnedOnTop === true;
  const pinned = pinnedOnTop ? notes.filter((n) => n.pinned === true) : [];
  const rest = pinnedOnTop ? notes.filter((n) => !n.pinned) : notes;
  const groups = groupNotesByDate(rest);
  const rows: NoteListRow[] = [];
  if (pinned.length > 0) {
    const pinnedSorted = [...pinned].sort((a, b) => {
      const ta = new Date(a.pinnedAt ?? a.updatedAt).getTime();
      const tb = new Date(b.pinnedAt ?? b.updatedAt).getTime();
      if (tb !== ta) return tb - ta;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    rows.push({ type: 'header', key: 'h-pinned', label: 'Закрепленные' });
    for (const n of pinnedSorted) {
      rows.push({ type: 'note', key: `p-${n.id}`, note: n });
    }
  }
  for (const g of groups) {
    rows.push({ type: 'header', key: `h-${g.label}`, label: g.label });
    for (const n of g.notes) {
      rows.push({ type: 'note', key: n.id, note: n });
    }
  }
  return rows;
}
