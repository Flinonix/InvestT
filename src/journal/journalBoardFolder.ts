import type { BoardCard, BoardMathBlock, BoardTableBlock, BoardXYChart } from './journalTypes';

/** Доля площади пересечения к меньшему прямоугольнику — порог для «сложить в папку». */
const MERGE_OVERLAP_MIN = 0.22;
/** Ниже порога merge: подсказка «отпустите — объединится» (подсветка цели). */
const MERGE_HINT_OVERLAP_MIN = 0.11;

/** Карта-приёмник с максимальным пересечением при перетаскивании (для подсветки). */
export function findMergeHoverTargetId(
  cards: BoardCard[],
  draggedId: string,
  newX: number,
  newY: number
): string | null {
  const moved = cards.find((c) => c.id === draggedId);
  if (!moved || moved.pinned) return null;
  const ra = { x: newX, y: newY, w: moved.w, h: moved.h };
  let best: { id: string; ratio: number } | null = null;
  for (const other of cards) {
    if (other.id === draggedId || other.pinned) continue;
    const rb = { x: other.x, y: other.y, w: other.w, h: other.h };
    const ratio = overlapRatio(ra, rb);
    if (ratio >= MERGE_HINT_OVERLAP_MIN && (!best || ratio > best.ratio)) {
      best = { id: other.id, ratio };
    }
  }
  return best?.id ?? null;
}

/** Высота зоны развёрнутых вложений под папкой (коорд. доски). */
export const FOLDER_EXPANDED_DROP_H = 200;

/** Прямоугольник для hit-test слияния: шапка папки + полоса вложений (как у развёрнутой папки). */
export function folderMergeHitRect(
  folder: BoardCard,
  dropH = FOLDER_EXPANDED_DROP_H
): { x: number; y: number; w: number; h: number } {
  return { x: folder.x, y: folder.y, w: folder.w, h: folder.h + dropH };
}

/** Точка в координатах доски вне объединённой области папки и зоны вложений. */
export function isPointOutsideFolderCombined(
  boardX: number,
  boardY: number,
  folder: BoardCard,
  dropH = FOLDER_EXPANDED_DROP_H
): boolean {
  const PAD = 28;
  const left = folder.x - PAD;
  const top = folder.y - PAD;
  const right = folder.x + folder.w + PAD;
  const bottom = folder.y + folder.h + dropH + PAD;
  return boardX < left || boardX > right || boardY < top || boardY > bottom;
}

export function stripCardForFolderItem(c: BoardCard): BoardCard {
  const { isFolder: _f, folderItems: _fi, ...rest } = c;
  return {
    ...rest,
    x: 0,
    y: 0,
  };
}

export function flattenFolderItems(card: BoardCard): BoardCard[] {
  if (card.isFolder === true && card.folderItems && card.folderItems.length > 0) {
    return card.folderItems.map(stripCardForFolderItem);
  }
  return [stripCardForFolderItem(card)];
}

function overlapRatio(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): number {
  const ax2 = a.x + a.w;
  const ay2 = a.y + a.h;
  const bx2 = b.x + b.w;
  const by2 = b.y + b.h;
  const ix = Math.max(0, Math.min(ax2, bx2) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(ay2, by2) - Math.max(a.y, b.y));
  const inter = ix * iy;
  if (inter <= 0) return 0;
  const areaA = a.w * a.h;
  const areaB = b.w * b.h;
  const smaller = Math.min(areaA, areaB);
  return smaller > 0 ? inter / smaller : 0;
}

export function shouldMergeOnDrop(
  moved: BoardCard,
  newX: number,
  newY: number,
  other: BoardCard
): boolean {
  if (other.pinned || moved.pinned) return false;
  const ra = { x: newX, y: newY, w: moved.w, h: moved.h };
  const rb = { x: other.x, y: other.y, w: other.w, h: other.h };
  return overlapRatio(ra, rb) >= MERGE_OVERLAP_MIN;
}

/** Как у стикеров: первое совпадение по порядку в `cards` (не «лучшее» пересечение). */
export function findFirstCardMergeTargetForRect(
  cards: BoardCard[],
  rect: { x: number; y: number; w: number; h: number }
): BoardCard | null {
  for (const c of cards) {
    if (c.pinned) continue;
    const rb = { x: c.x, y: c.y, w: c.w, h: c.h };
    if (overlapRatio(rect, rb) >= MERGE_OVERLAP_MIN) return c;
  }
  return null;
}

/** Подсветка цели при перетаскивании — как findMergeHoverTargetId, но для произвольного rect. */
export function findBoardCardMergeHoverBestTargetIdForRect(
  cards: BoardCard[],
  rect: { x: number; y: number; w: number; h: number }
): string | null {
  let best: { id: string; ratio: number } | null = null;
  for (const c of cards) {
    if (c.pinned) continue;
    const ratio = overlapRatio(rect, { x: c.x, y: c.y, w: c.w, h: c.h });
    if (ratio >= MERGE_HINT_OVERLAP_MIN && (!best || ratio > best.ratio)) {
      best = { id: c.id, ratio };
    }
  }
  return best?.id ?? null;
}

export function findFirstCanvasMergeTargetForRect(
  rect: { x: number; y: number; w: number; h: number },
  xyCharts: BoardXYChart[],
  mathBlocks: BoardMathBlock[],
  boardTables: BoardTableBlock[],
  skip?: { kind: CanvasFolderKind; id: string }
): { kind: CanvasFolderKind; id: string } | null {
  for (const c of xyCharts) {
    if (c.pinned) continue;
    if (skip?.kind === 'xyChart' && skip.id === c.id) continue;
    if (overlapRatio(rect, { x: c.x, y: c.y, w: c.w, h: c.h }) >= MERGE_OVERLAP_MIN) {
      return { kind: 'xyChart', id: c.id };
    }
  }
  for (const b of mathBlocks) {
    if (b.pinned) continue;
    if (skip?.kind === 'mathBlock' && skip.id === b.id) continue;
    if (overlapRatio(rect, { x: b.x, y: b.y, w: b.w, h: b.h }) >= MERGE_OVERLAP_MIN) {
      return { kind: 'mathBlock', id: b.id };
    }
  }
  for (const t of boardTables) {
    if (t.pinned) continue;
    if (skip?.kind === 'boardTable' && skip.id === t.id) continue;
    if (overlapRatio(rect, { x: t.x, y: t.y, w: t.w, h: t.h }) >= MERGE_OVERLAP_MIN) {
      return { kind: 'boardTable', id: t.id };
    }
  }
  return null;
}

/** Лучший кандидат для подсветки при перетаскивании (как findMergeHoverTargetId у стикеров). */
export function findBoardCanvasMergeHoverBestTargetForRect(
  rect: { x: number; y: number; w: number; h: number },
  xyCharts: BoardXYChart[],
  mathBlocks: BoardMathBlock[],
  boardTables: BoardTableBlock[],
  skip?: { kind: CanvasFolderKind; id: string }
): { kind: CanvasFolderKind; id: string } | null {
  let best: { kind: CanvasFolderKind; id: string; ratio: number } | null = null;
  for (const c of xyCharts) {
    if (c.pinned) continue;
    if (skip?.kind === 'xyChart' && skip.id === c.id) continue;
    const ratio = overlapRatio(rect, { x: c.x, y: c.y, w: c.w, h: c.h });
    if (ratio >= MERGE_HINT_OVERLAP_MIN && (!best || ratio > best.ratio)) {
      best = { kind: 'xyChart', id: c.id, ratio };
    }
  }
  for (const b of mathBlocks) {
    if (b.pinned) continue;
    if (skip?.kind === 'mathBlock' && skip.id === b.id) continue;
    const ratio = overlapRatio(rect, { x: b.x, y: b.y, w: b.w, h: b.h });
    if (ratio >= MERGE_HINT_OVERLAP_MIN && (!best || ratio > best.ratio)) {
      best = { kind: 'mathBlock', id: b.id, ratio };
    }
  }
  for (const t of boardTables) {
    if (t.pinned) continue;
    if (skip?.kind === 'boardTable' && skip.id === t.id) continue;
    const ratio = overlapRatio(rect, { x: t.x, y: t.y, w: t.w, h: t.h });
    if (ratio >= MERGE_HINT_OVERLAP_MIN && (!best || ratio > best.ratio)) {
      best = { kind: 'boardTable', id: t.id, ratio };
    }
  }
  return best ? { kind: best.kind, id: best.id } : null;
}

export type FolderExtractCanvasPromoted =
  | { kind: 'xyChart'; chart: BoardXYChart }
  | { kind: 'mathBlock'; block: BoardMathBlock }
  | { kind: 'boardTable'; table: BoardTableBlock };

function promoteFolderItemToCanvasIfEmbed(
  item: BoardCard,
  folderX: number,
  folderY: number
): FolderExtractCanvasPromoted | null {
  if (item.folderEmbedKind === 'xyChart' && item.folderXyChart) {
    return {
      kind: 'xyChart',
      chart: {
        ...item.folderXyChart,
        id: item.folderXyChart.id,
        x: Math.round(folderX),
        y: Math.round(folderY),
      },
    };
  }
  if (item.folderEmbedKind === 'mathBlock' && item.folderMathBlock) {
    return {
      kind: 'mathBlock',
      block: {
        ...item.folderMathBlock,
        id: item.folderMathBlock.id,
        x: Math.round(folderX),
        y: Math.round(folderY),
      },
    };
  }
  if (item.folderEmbedKind === 'boardTable' && item.folderBoardTable) {
    return {
      kind: 'boardTable',
      table: {
        ...item.folderBoardTable,
        id: item.folderBoardTable.id,
        x: Math.round(folderX),
        y: Math.round(folderY),
      },
    };
  }
  return null;
}

export function wrapXyChartAsFolderPseudocard(chart: BoardXYChart, wrapperId: string): BoardCard {
  const wrapNow = new Date().toISOString();
  return {
    id: wrapperId,
    title: chart.title.trim() || 'График',
    description: '',
    x: 0,
    y: 0,
    w: chart.w,
    h: chart.h,
    color: '#e3f2fd',
    folderEmbedKind: 'xyChart',
    folderXyChart: { ...chart, x: 0, y: 0 },
    createdAt: wrapNow,
    updatedAt: wrapNow,
  };
}

export function wrapMathBlockAsFolderPseudocard(block: BoardMathBlock, wrapperId: string): BoardCard {
  const wrapNow = new Date().toISOString();
  return {
    id: wrapperId,
    title: 'Формулы',
    description: '',
    x: 0,
    y: 0,
    w: block.w,
    h: block.h,
    color: block.color,
    folderEmbedKind: 'mathBlock',
    folderMathBlock: { ...block, x: 0, y: 0 },
    createdAt: wrapNow,
    updatedAt: wrapNow,
  };
}

export function wrapBoardTableAsFolderPseudocard(table: BoardTableBlock, wrapperId: string): BoardCard {
  const wrapNow = new Date().toISOString();
  return {
    id: wrapperId,
    title: 'Таблица',
    description: '',
    x: 0,
    y: 0,
    w: table.w,
    h: table.h,
    color: table.color,
    folderEmbedKind: 'boardTable',
    folderBoardTable: { ...table, x: 0, y: 0 },
    createdAt: wrapNow,
    updatedAt: wrapNow,
  };
}

/**
 * Новая папка на доске из двух «половин» (как mergeTwoBoardCards), с удалением карт и объектов холста.
 */
export function mergePairIntoBoardFolder(
  cards: BoardCard[],
  xyCharts: BoardXYChart[],
  mathBlocks: BoardMathBlock[],
  boardTables: BoardTableBlock[],
  partsA: BoardCard[],
  partsB: BoardCard[],
  droppedAt: { x: number; y: number },
  anchor: { x: number; y: number },
  removeCardIds: string[],
  removeXyChartIds: string[],
  removeMathBlockIds: string[],
  removeBoardTableIds: string[],
  newId: MergeFolderNewId
): {
  cards: BoardCard[];
  xyCharts: BoardXYChart[];
  mathBlocks: BoardMathBlock[];
  boardTables: BoardTableBlock[];
  newFolderId: string;
} | null {
  if (!partsA.length || !partsB.length) return null;
  const mergedStrip = [...partsA, ...partsB].map(stripCardForFolderItem);
  const folderW = 200;
  const folderH = 172;
  const nx = Math.round((droppedAt.x + anchor.x) / 2 - folderW / 4);
  const ny = Math.round((droppedAt.y + anchor.y) / 2 - folderH / 4);
  const now = new Date().toISOString();
  const fid = newId('fold');
  const folder: BoardCard = {
    id: fid,
    title: `Папка (${mergedStrip.length})`,
    description: '',
    x: Math.max(0, nx),
    y: Math.max(0, ny),
    w: folderW,
    h: folderH,
    color: '#eceff4',
    isFolder: true,
    folderItems: mergedStrip,
    createdAt: now,
    updatedAt: now,
  };

  const removeCardSet = new Set(removeCardIds);
  const nextCards = cards.filter((c) => !removeCardSet.has(c.id)).concat(folder);
  const rmXy = new Set(removeXyChartIds);
  const rmMb = new Set(removeMathBlockIds);
  const rmTb = new Set(removeBoardTableIds);
  return {
    cards: nextCards,
    xyCharts: xyCharts.filter((c) => !rmXy.has(c.id)),
    mathBlocks: mathBlocks.filter((b) => !rmMb.has(b.id)),
    boardTables: boardTables.filter((t) => !rmTb.has(t.id)),
    newFolderId: fid,
  };
}

export type MergeFolderNewId = (prefix: string) => string;

/** Объединяет две карты в одну папку; возвращает новый список карт и id событий для переназначения. */
export function mergeTwoBoardCards(
  cards: BoardCard[],
  movedId: string,
  targetId: string,
  droppedAt: { x: number; y: number },
  newId: MergeFolderNewId
): BoardCard[] {
  const a = cards.find((c) => c.id === movedId);
  const b = cards.find((c) => c.id === targetId);
  if (!a || !b || a.pinned || b.pinned) return cards;

  const itemsA = flattenFolderItems(a);
  const itemsB = flattenFolderItems(b);

  const mergedItems = [...itemsA, ...itemsB];
  const folderW = 200;
  const folderH = 172;
  const nx = Math.round((droppedAt.x + b.x) / 2 - folderW / 4);
  const ny = Math.round((droppedAt.y + b.y) / 2 - folderH / 4);
  const now = new Date().toISOString();

  const folder: BoardCard = {
    id: newId('fold'),
    title: `Папка (${mergedItems.length})`,
    description: '',
    x: Math.max(0, nx),
    y: Math.max(0, ny),
    w: folderW,
    h: folderH,
    color: '#eceff4',
    isFolder: true,
    folderItems: mergedItems,
    createdAt: now,
    updatedAt: now,
  };

  return cards.filter((c) => c.id !== movedId && c.id !== targetId).concat(folder);
}

/** Новая карта (например из заметки) сразу кладётся в существующую папку. */
export function insertBoardCardIntoFolder(
  cards: BoardCard[],
  folderId: string,
  newItem: BoardCard
): BoardCard[] | null {
  const folder = cards.find((c) => c.id === folderId);
  if (!folder?.isFolder) return null;
  const stripped = stripCardForFolderItem(newItem);
  const prev = folder.folderItems ?? [];
  const n = prev.length + 1;
  return cards.map((c) =>
    c.id === folderId ? { ...c, folderItems: [...prev, stripped], title: `Папка (${n})` } : c
  );
}

export type CanvasFolderKind = 'xyChart' | 'mathBlock' | 'boardTable';

export function mergeCanvasIntoFolder(
  cards: BoardCard[],
  xyCharts: BoardXYChart[],
  mathBlocks: BoardMathBlock[],
  boardTables: BoardTableBlock[],
  kind: CanvasFolderKind,
  itemId: string,
  targetFolderId: string,
  newWrapperId: string
): {
  cards: BoardCard[];
  xyCharts: BoardXYChart[];
  mathBlocks: BoardMathBlock[];
  boardTables: BoardTableBlock[];
} | null {
  const folder = cards.find((c) => c.id === targetFolderId);
  if (!folder?.isFolder) return null;
  const folderItemsBase = folder.folderItems ?? [];

  const patchFolder = (wrapper: BoardCard): BoardCard[] => {
    const n = folderItemsBase.length + 1;
    return cards.map((c) =>
      c.id === targetFolderId
        ? {
            ...c,
            folderItems: [...folderItemsBase, stripCardForFolderItem(wrapper)],
            title: `Папка (${n})`,
          }
        : c
    );
  };

  if (kind === 'xyChart') {
    const chart = xyCharts.find((c) => c.id === itemId);
    if (!chart || chart.pinned) return null;
    const wrapper = wrapXyChartAsFolderPseudocard(chart, newWrapperId);
    return {
      cards: patchFolder(wrapper),
      xyCharts: xyCharts.filter((c) => c.id !== itemId),
      mathBlocks,
      boardTables,
    };
  }

  if (kind === 'mathBlock') {
    const block = mathBlocks.find((b) => b.id === itemId);
    if (!block || block.pinned) return null;
    const wrapper = wrapMathBlockAsFolderPseudocard(block, newWrapperId);
    return {
      cards: patchFolder(wrapper),
      xyCharts,
      mathBlocks: mathBlocks.filter((b) => b.id !== itemId),
      boardTables,
    };
  }

  const table = boardTables.find((t) => t.id === itemId);
  if (!table || table.pinned) return null;
  const wrapper = wrapBoardTableAsFolderPseudocard(table, newWrapperId);
  return {
    cards: patchFolder(wrapper),
    xyCharts,
    mathBlocks,
    boardTables: boardTables.filter((t) => t.id !== itemId),
  };
}

export type ExtractFolderItemResult = {
  cards: BoardCard[];
  promoted?: FolderExtractCanvasPromoted;
  /** Оставшийся в папке один холстовый объект — вернуть в список графиков/формул/таблиц, не как карточку. */
  residualPromoted?: FolderExtractCanvasPromoted;
};

function dissolveFolderAfterExtract(
  folder: BoardCard,
  rest: BoardCard[],
  base: BoardCard[],
  placedNormal: BoardCard | null,
  promoted: FolderExtractCanvasPromoted
): ExtractFolderItemResult {
  if (rest.length === 0) {
    return { cards: base, promoted };
  }
  if (rest.length === 1) {
    const residual = promoteFolderItemToCanvasIfEmbed(rest[0]!, folder.x, folder.y);
    if (residual) {
      const out = placedNormal ? [...base, placedNormal] : [...base];
      return { cards: out, promoted, residualPromoted: residual };
    }
    const only = stripCardForFolderItem(rest[0]!);
    const single: BoardCard = {
      ...only,
      x: folder.x,
      y: folder.y,
    };
    const out = placedNormal ? [...base, placedNormal, single] : [...base, single];
    return { cards: out, promoted };
  }
  const newFolder: BoardCard = {
    ...folder,
    folderItems: rest,
    title: `Папка (${rest.length})`,
  };
  const out = placedNormal ? [...base, placedNormal, newFolder] : [...base, newFolder];
  return { cards: out, promoted };
}

/** Вынуть элемент из папки на доску; при одном оставшемся — папка растворяется в одну карту. */
export function extractFolderItemToBoard(
  cards: BoardCard[],
  folderId: string,
  childId: string,
  boardX: number,
  boardY: number
): ExtractFolderItemResult {
  const folder = cards.find((c) => c.id === folderId);
  if (!folder?.isFolder || !folder.folderItems?.length) {
    return { cards };
  }

  const extracted = folder.folderItems.find((c) => c.id === childId);
  if (!extracted) return { cards };

  const rest = folder.folderItems.filter((c) => c.id !== childId);
  const base = cards.filter((c) => c.id !== folderId);

  if (extracted.folderEmbedKind === 'xyChart' && extracted.folderXyChart) {
    const ch = {
      ...extracted.folderXyChart,
      id: extracted.folderXyChart.id,
      x: Math.round(boardX),
      y: Math.round(boardY),
    };
    return dissolveFolderAfterExtract(folder, rest, base, null, { kind: 'xyChart', chart: ch });
  }
  if (extracted.folderEmbedKind === 'mathBlock' && extracted.folderMathBlock) {
    const bl = {
      ...extracted.folderMathBlock,
      id: extracted.folderMathBlock.id,
      x: Math.round(boardX),
      y: Math.round(boardY),
    };
    return dissolveFolderAfterExtract(folder, rest, base, null, { kind: 'mathBlock', block: bl });
  }
  if (extracted.folderEmbedKind === 'boardTable' && extracted.folderBoardTable) {
    const tb = {
      ...extracted.folderBoardTable,
      id: extracted.folderBoardTable.id,
      x: Math.round(boardX),
      y: Math.round(boardY),
    };
    return dissolveFolderAfterExtract(folder, rest, base, null, { kind: 'boardTable', table: tb });
  }

  const placed: BoardCard = {
    ...stripCardForFolderItem(extracted),
    id: extracted.id,
    x: Math.round(boardX),
    y: Math.round(boardY),
    w: extracted.w,
    h: extracted.h,
  };

  if (rest.length === 0) {
    return { cards: [...base, placed] };
  }

  if (rest.length === 1) {
    const residual = promoteFolderItemToCanvasIfEmbed(rest[0]!, folder.x, folder.y);
    if (residual) {
      return { cards: [...base, placed], residualPromoted: residual };
    }
    const only = stripCardForFolderItem(rest[0]!);
    const single: BoardCard = {
      ...only,
      x: folder.x,
      y: folder.y,
    };
    return { cards: [...base, placed, single] };
  }

  const newFolder: BoardCard = {
    ...folder,
    folderItems: rest,
    title: `Папка (${rest.length})`,
  };
  return { cards: [...base, placed, newFolder] };
}

export type UngroupFolderResult = {
  cards: BoardCard[];
  extraXyCharts: BoardXYChart[];
  extraMathBlocks: BoardMathBlock[];
  extraBoardTables: BoardTableBlock[];
};

/** Разгруппировать папку — стикеры на доску; графики/формулы/таблицы — отдельными списками. */
export function ungroupFolder(cards: BoardCard[], folderId: string): UngroupFolderResult {
  const folder = cards.find((c) => c.id === folderId);
  if (!folder?.isFolder) {
    return { cards, extraXyCharts: [], extraMathBlocks: [], extraBoardTables: [] };
  }
  if (!folder.folderItems?.length) {
    return { cards: cards.filter((c) => c.id !== folderId), extraXyCharts: [], extraMathBlocks: [], extraBoardTables: [] };
  }

  const base = cards.filter((c) => c.id !== folderId);
  const gap = 12;
  let dx = 0;
  const placed: BoardCard[] = [];
  const extraXyCharts: BoardXYChart[] = [];
  const extraMathBlocks: BoardMathBlock[] = [];
  const extraBoardTables: BoardTableBlock[] = [];

  folder.folderItems.forEach((item, i) => {
    const yOff = (i % 2) * 24;
    if (item.folderEmbedKind === 'xyChart' && item.folderXyChart) {
      extraXyCharts.push({
        ...item.folderXyChart,
        x: folder.x + dx,
        y: folder.y + yOff,
      });
      dx += Math.min(item.folderXyChart.w, 200) + gap;
      return;
    }
    if (item.folderEmbedKind === 'mathBlock' && item.folderMathBlock) {
      extraMathBlocks.push({
        ...item.folderMathBlock,
        x: folder.x + dx,
        y: folder.y + yOff,
      });
      dx += Math.min(item.folderMathBlock.w, 200) + gap;
      return;
    }
    if (item.folderEmbedKind === 'boardTable' && item.folderBoardTable) {
      extraBoardTables.push({
        ...item.folderBoardTable,
        x: folder.x + dx,
        y: folder.y + yOff,
      });
      dx += Math.min(item.folderBoardTable.w, 200) + gap;
      return;
    }
    placed.push({
      ...stripCardForFolderItem(item),
      id: item.id,
      x: folder.x + dx,
      y: folder.y + yOff,
      w: item.w,
      h: item.h,
    });
    dx += Math.min(item.w, 200) + gap;
  });

  return { cards: [...base, ...placed], extraXyCharts, extraMathBlocks, extraBoardTables };
}
