import type { BoardCard, BoardXYChart, JournalNote } from './journalTypes';
import { cloneStickyEmbedItems, getCardEmbeds, getNoteEmbeds } from './stickyEmbedsUtils';

function duplicateFolderCanvasEmbed(card: BoardCard, newId: (prefix: string) => string): Partial<BoardCard> {
  if (card.folderEmbedKind === 'xyChart' && card.folderXyChart) {
    const ch = duplicateBoardXYChart(card.folderXyChart, newId);
    return { folderEmbedKind: 'xyChart', folderXyChart: { ...ch, x: 0, y: 0 } };
  }
  if (card.folderEmbedKind === 'mathBlock' && card.folderMathBlock) {
    return {
      folderEmbedKind: 'mathBlock',
      folderMathBlock: { ...card.folderMathBlock, id: newId('mb'), x: 0, y: 0, pinned: false },
    };
  }
  if (card.folderEmbedKind === 'boardTable' && card.folderBoardTable) {
    return {
      folderEmbedKind: 'boardTable',
      folderBoardTable: { ...card.folderBoardTable, id: newId('bt'), x: 0, y: 0, pinned: false },
    };
  }
  return {};
}

export { cloneStickyEmbedPayload } from './stickyEmbedsUtils';

export function duplicateJournalNote(note: JournalNote, newId: (prefix: string) => string): JournalNote {
  const now = new Date().toISOString();
  const lines = note.lines?.map((l) => ({ ...l, id: newId('ln') }));
  return {
    ...note,
    id: newId('n'),
    title: note.title.trim() ? `${note.title.trim()} (копия)` : 'Копия',
    pinned: false,
    pinnedAt: undefined,
    createdAt: now,
    updatedAt: now,
    lines,
    ...(getNoteEmbeds(note).length
      ? { stickyEmbeds: cloneStickyEmbedItems(getNoteEmbeds(note)), stickyEmbed: undefined }
      : {}),
  };
}

export function duplicateBoardXYChart(chart: BoardXYChart, newId: (prefix: string) => string): BoardXYChart {
  const now = new Date().toISOString();
  const series =
    chart.series?.map((s) => ({
      ...s,
      id: newId('xys'),
      points: s.points.map((p) => ({ ...p })),
    })) ?? undefined;
  const firstPts = series?.[0]?.points ?? chart.points.map((p) => ({ ...p }));
  const firstStroke = series?.[0]?.strokeColor ?? chart.strokeColor;
  const candles = chart.candles?.map((c) => ({ ...c }));
  const pieSegments = chart.pieSegments?.map((s) => ({ ...s }));
  return {
    ...chart,
    pinned: false,
    id: newId('xy'),
    title: chart.title.trim() ? `${chart.title.trim()} (копия)` : 'Копия',
    points: firstPts,
    strokeColor: firstStroke,
    ...(series ? { series } : {}),
    ...(candles ? { candles } : {}),
    ...(pieSegments ? { pieSegments } : {}),
    x: chart.x + 20,
    y: chart.y + 20,
    createdAt: now,
    updatedAt: now,
  };
}

export function duplicateBoardCard(card: BoardCard, newId: (prefix: string) => string): BoardCard {
  const now = new Date().toISOString();
  const lines = card.lines?.map((l) => ({ ...l, id: newId('ln') }));
  const folderDup =
    card.isFolder === true
      ? {
          folderItems: (card.folderItems ?? []).map((it) => duplicateBoardCard(it, newId)),
        }
      : {};
  const embedDup = duplicateFolderCanvasEmbed(card, newId);
  return {
    ...card,
    id: newId('c'),
    x: card.x + 16,
    y: card.y + 16,
    lines,
    sourceNoteId: undefined,
    createdAt: now,
    updatedAt: now,
    ...embedDup,
    ...folderDup,
    ...(getCardEmbeds(card).length
      ? { stickyEmbeds: cloneStickyEmbedItems(getCardEmbeds(card)), stickyEmbed: undefined }
      : {}),
  };
}
