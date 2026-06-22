import { describe, expect, it } from 'vitest';
import type { JournalNote, JournalNoteListLayoutEntry } from './journalTypes';
import {
  buildNotesDraggableRowsVisibleOnly,
  filterNotesByQuery,
  groupNotesByDate,
  insertEmptyNoteListFolderInLayout,
  moveNoteIntoNoteListFolder,
  moveNoteOutOfNoteListFolder,
  noteListLayoutFromVisibleDrag,
  noteParentFolderIdsFromLayout,
  noteSearchableText,
  reorderRootZoneNotesByPinned,
  resolveNoteListFolderDropHover,
  pullNoteIntoFolderAfterDrop,
  type NotesDraggableDataRow,
  type NotesDraggableRow,
} from './journalNotesList';

function note(partial: Partial<JournalNote> & Pick<JournalNote, 'id' | 'title' | 'body' | 'updatedAt'>): JournalNote {
  const now = new Date().toISOString();
  return {
    color: '#fff',
    createdAt: now,
    ...partial,
  };
}

describe('journalNotesList', () => {
  it('noteSearchableText includes title and lines', () => {
    const t = noteSearchableText(
      note({
        id: '1',
        title: 'Alpha',
        body: '',
        updatedAt: '2026-01-01',
        contentMode: 'tasks',
        lines: [{ id: 'l1', text: 'Beta', done: false }],
      })
    );
    expect(t).toContain('alpha');
    expect(t).toContain('beta');
  });

  it('filterNotesByQuery is case-insensitive', () => {
    const notes = [
      note({ id: 'a', title: 'Hello', body: 'world', updatedAt: '2026-01-01' }),
      note({ id: 'b', title: 'Other', body: 'x', updatedAt: '2026-01-02' }),
    ];
    expect(filterNotesByQuery(notes, 'HELLO').map((n) => n.id)).toEqual(['a']);
    expect(filterNotesByQuery(notes, '').length).toBe(2);
  });

  it('groupNotesByDate buckets by local day', () => {
    const d = new Date();
    const todayIso = d.toISOString();
    const y = new Date(d);
    y.setDate(y.getDate() - 1);
    const yesterdayIso = y.toISOString();
    const notes = [
      note({ id: 't', title: 'T', body: '', updatedAt: todayIso }),
      note({ id: 'y', title: 'Y', body: '', updatedAt: yesterdayIso }),
    ];
    const g = groupNotesByDate(notes);
    expect(g.length).toBeGreaterThanOrEqual(2);
    expect(g[0].label).toBe('Сегодня');
       expect(g[0].notes.some((n) => n.id === 't')).toBe(true);
  });

  it('resolveNoteListFolderDropHover returns null when placeholder past list (no false folder tuck)', () => {
    const folder = { id: 'f1', title: 'F', createdAt: '2026-01-01', updatedAt: '2026-01-01' };
    const na = note({ id: 'a', title: 'A', body: '', updatedAt: '2026-01-01' });
    const rows: NotesDraggableRow[] = [
      { kind: 'section', key: 's1', label: 'Папки' },
      { kind: 'folder', key: 'f-f1', folder },
      { kind: 'section', key: 's2', label: 'Заметки' },
      { kind: 'note', key: 'n-a', note: na, indent: false },
    ];
    expect(resolveNoteListFolderDropHover(rows, rows.length + 3)).toBeNull();
  });

  it('resolveNoteListFolderDropHover does not attach root notes below sec-notes to a folder', () => {
    const folder = { id: 'f1', title: 'F', createdAt: '2026-01-01', updatedAt: '2026-01-01' };
    const na = note({ id: 'a', title: 'A', body: '', updatedAt: '2026-01-01' });
    const nb = note({ id: 'b', title: 'B', body: '', updatedAt: '2026-01-02' });
    const rows: NotesDraggableRow[] = [
      { kind: 'section', key: 'sec-folders', label: 'Папки' },
      { kind: 'folder', key: 'f-f1', folder },
      { kind: 'section', key: 'sec-notes', label: 'Заметки' },
      { kind: 'note', key: 'n-a', note: na, indent: false },
      { kind: 'note', key: 'n-b', note: nb, indent: false },
    ];
    const ixFirstRoot = rows.findIndex((r) => r.kind === 'note' && r.note.id === 'a');
    const ixSecondRoot = rows.findIndex((r) => r.kind === 'note' && r.note.id === 'b');
    expect(resolveNoteListFolderDropHover(rows, ixFirstRoot)).toBeNull();
    expect(resolveNoteListFolderDropHover(rows, ixSecondRoot)).toBeNull();
  });

  it('buildNotesDraggableRowsVisibleOnly hides notes inside folders', () => {
    const n1 = note({ id: 'n1', title: 'R', body: '', updatedAt: '2026-01-01' });
    const n2 = note({ id: 'n2', title: 'In', body: '', updatedAt: '2026-01-02' });
    const layout = [
      { type: 'note' as const, id: 'n1' },
      { type: 'folder' as const, id: 'f1' },
      { type: 'note' as const, id: 'n2' },
    ];
    const folders = [{ id: 'f1', title: 'F', createdAt: '2026-01-01', updatedAt: '2026-01-01' }];
    const rows = buildNotesDraggableRowsVisibleOnly(layout, [n1, n2], folders);
    expect(rows.map((r) => r.key)).toEqual(['f-f1', 'n-n1']);
  });

  it('pullNoteIntoFolderAfterDrop removes root note when tuck folder id is set', () => {
    const folder = { id: 'f1', title: 'F', createdAt: '2026-01-01', updatedAt: '2026-01-01' };
    const na = note({ id: 'a', title: 'A', body: '', updatedAt: '2026-01-01' });
    const rows: NotesDraggableDataRow[] = [
      { kind: 'folder', key: 'f-f1', folder },
      { kind: 'note', key: 'n-a', note: na, indent: false },
    ];
    const next = pullNoteIntoFolderAfterDrop(rows, 1, 'f1');
    expect(next.rows.map((r) => r.kind)).toEqual(['folder']);
    expect(next.tuckMerge).toEqual({ folderId: 'f1', noteId: 'a' });
  });

  it('noteListLayoutFromVisibleDrag leaves other root notes when tucking one into folder', () => {
    const folder = { id: 'f1', title: 'F', createdAt: '2026-01-01', updatedAt: '2026-01-01' };
    const na = note({ id: 'a', title: 'A', body: '', updatedAt: '2026-01-01' });
    const nb = note({ id: 'b', title: 'B', body: '', updatedAt: '2026-01-02' });
    const prevLayout = [
      { type: 'folder' as const, id: 'f1' },
      { type: 'root_zone' as const },
      { type: 'note' as const, id: 'a' },
      { type: 'note' as const, id: 'b' },
    ];
    const visible: NotesDraggableDataRow[] = [
      { kind: 'folder', key: 'f-f1', folder },
      { kind: 'note', key: 'n-a', note: na, indent: false },
      { kind: 'note', key: 'n-b', note: nb, indent: false },
    ];
    const next = noteListLayoutFromVisibleDrag(prevLayout, visible, 1, 'f1');
    const parents = noteParentFolderIdsFromLayout(next);
    expect(parents.get('a')).toBe('f1');
    expect(parents.get('b')).toBeNull();
  });

  it('moveNoteIntoNoteListFolder moves only the chosen note into the folder', () => {
    const layout = [
      { type: 'folder' as const, id: 'f1' },
      { type: 'root_zone' as const },
      { type: 'note' as const, id: 'a' },
      { type: 'note' as const, id: 'b' },
    ];
    const next = moveNoteIntoNoteListFolder(layout, 'f1', 'b');
    const parents = noteParentFolderIdsFromLayout(next);
    expect(parents.get('a')).toBeNull();
    expect(parents.get('b')).toBe('f1');
  });

  it('noteListLayoutFromVisibleDrag merges when note lands under folder after drop on folder', () => {
    const folder = { id: 'f1', title: 'F', createdAt: '2026-01-01', updatedAt: '2026-01-01' };
    const na = note({ id: 'a', title: 'A', body: '', updatedAt: '2026-01-01' });
    const prevLayout = [
      { type: 'note' as const, id: 'a' },
      { type: 'folder' as const, id: 'f1' },
    ];
    const visible: NotesDraggableDataRow[] = [
      { kind: 'note', key: 'n-a', note: na, indent: false },
      { kind: 'folder', key: 'f-f1', folder },
    ];
    const next = noteListLayoutFromVisibleDrag(prevLayout, visible, 0, 'f1');
    expect(
      next.map((e) => (e.type === 'folder' ? `F:${e.id}` : e.type === 'root_zone' ? 'Z' : e.id))
    ).toEqual(['F:f1', 'a']);
  });

  it('moveNoteOutOfNoteListFolder puts note in root before folders', () => {
    const layout = [
      { type: 'folder' as const, id: 'f1' },
      { type: 'note' as const, id: 'a' },
      { type: 'note' as const, id: 'b' },
      { type: 'folder' as const, id: 'f2' },
      { type: 'note' as const, id: 'x' },
    ];
    const next = moveNoteOutOfNoteListFolder(layout, 'f1', 'a');
    expect(
      next.map((e) => (e.type === 'folder' ? `F:${e.id}` : e.type === 'root_zone' ? 'Z' : e.id))
    ).toEqual(['a', 'F:f1', 'b', 'F:f2', 'x']);
  });

  it('insertEmptyNoteListFolderInLayout does not absorb existing notes', () => {
    const layout = [
      { type: 'note' as const, id: 'n1' },
      { type: 'note' as const, id: 'n2' },
    ];
    const next = insertEmptyNoteListFolderInLayout(layout, 'nf');
    expect(
      next.map((e) => (e.type === 'folder' ? `F:${e.id}` : e.type === 'root_zone' ? 'Z' : e.id))
    ).toEqual(['F:nf', 'Z', 'n1', 'n2']);
    const parents = noteParentFolderIdsFromLayout(next);
    expect(parents.get('n1')).toBeNull();
    expect(parents.get('n2')).toBeNull();
  });

  it('insertEmptyNoteListFolderInLayout third folder keeps root notes out of folder 2', () => {
    let layout: JournalNoteListLayoutEntry[] = [
      { type: 'note' as const, id: 'a' },
      { type: 'note' as const, id: 'b' },
    ];
    layout = insertEmptyNoteListFolderInLayout(layout, 'f1');
    layout = insertEmptyNoteListFolderInLayout(layout, 'f2');
    layout = insertEmptyNoteListFolderInLayout(layout, 'f3');
    const parents = noteParentFolderIdsFromLayout(layout);
    expect(parents.get('a')).toBeNull();
    expect(parents.get('b')).toBeNull();
    expect(layout.map((e) => (e.type === 'folder' ? `F:${e.id}` : e.type === 'root_zone' ? 'Z' : e.id))).toEqual([
      'F:f3',
      'F:f2',
      'F:f1',
      'Z',
      'a',
      'b',
    ]);
  });

  it('reorderRootZoneNotesByPinned does not move folder notes to root when layout has root note before folder', () => {
    const nRoot = note({ id: 'r', title: 'R', body: '', updatedAt: '2026-01-01' });
    const nIn = note({ id: 'i', title: 'I', body: '', updatedAt: '2026-01-02' });
    const layout = [
      { type: 'note' as const, id: 'r' },
      { type: 'folder' as const, id: 'f1' },
      { type: 'note' as const, id: 'i' },
    ];
    const notesList = [
      { ...nRoot, pinned: true, pinnedAt: '2026-01-10T00:00:00.000Z' },
      nIn,
    ];
    const next = reorderRootZoneNotesByPinned(layout, notesList);
    const parents = noteParentFolderIdsFromLayout(next);
    expect(parents.get('i')).toBe('f1');
    expect(parents.get('r')).toBeNull();
  });
});
