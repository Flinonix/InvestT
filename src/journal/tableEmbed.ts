import type { JournalTableSnapshot } from './journalTypes';
import { shiftFormulaRelative } from '../utils/tableSpreadsheet';

/** Максимум для таблицы на стикере доски (быстрое создание с доски / напоминание). */
export const BOARD_TABLE_MAX_DIM = 32;
/** Максимум для таблицы во вложении обычной заметки. */
export const NOTE_TABLE_MAX_DIM = 6;

/** Редактор стикера в модалке («+ вставить таблицу» под описанием). */
export const STICKY_MODAL_TABLE_MAX_DIM = 8;

export function clampBoardTableDims(rows: number, cols: number) {
  return {
    rows: Math.max(1, Math.min(BOARD_TABLE_MAX_DIM, Math.floor(rows))),
    cols: Math.max(1, Math.min(BOARD_TABLE_MAX_DIM, Math.floor(cols))),
  };
}

export function clampNoteTableDims(rows: number, cols: number) {
  return {
    rows: Math.max(1, Math.min(NOTE_TABLE_MAX_DIM, Math.floor(rows))),
    cols: Math.max(1, Math.min(NOTE_TABLE_MAX_DIM, Math.floor(cols))),
  };
}

export function clampStickyModalTableDims(rows: number, cols: number) {
  return {
    rows: Math.max(1, Math.min(STICKY_MODAL_TABLE_MAX_DIM, Math.floor(rows))),
    cols: Math.max(1, Math.min(STICKY_MODAL_TABLE_MAX_DIM, Math.floor(cols))),
  };
}

/** Пустая таблица с заголовками «Столбец j». */
export function createEmptyTableSnapshot(rows: number, cols: number, maxDim: number): JournalTableSnapshot {
  const r = Math.max(1, Math.min(maxDim, Math.floor(rows)));
  const c = Math.max(1, Math.min(maxDim, Math.floor(cols)));
  const headers = Array.from({ length: c }, (_, j) => `Столбец ${j + 1}`);
  const tableRows = Array.from({ length: r }, () => Array.from({ length: c }, () => ''));
  return { headers, rows: tableRows };
}

/** Изменение размера с сохранением пересечения ячеек. */
export function resizeTableSnapshot(
  prev: JournalTableSnapshot | undefined,
  rows: number,
  cols: number,
  maxDim: number
): JournalTableSnapshot {
  const r = Math.max(1, Math.min(maxDim, Math.floor(rows)));
  const c = Math.max(1, Math.min(maxDim, Math.floor(cols)));
  const headers = Array.from({ length: c }, (_, j) => {
    const h = prev?.headers[j];
    return h != null && String(h).trim() !== '' ? h : `Столбец ${j + 1}`;
  });
  const tableRows = Array.from({ length: r }, (_, ri) =>
    Array.from({ length: c }, (_, ci) => prev?.rows[ri]?.[ci] ?? '')
  );
  return { headers, rows: tableRows };
}

export function patchTableHeader(table: JournalTableSnapshot, colIndex: number, text: string): JournalTableSnapshot {
  const headers = [...table.headers];
  while (headers.length <= colIndex) headers.push(`Столбец ${headers.length + 1}`);
  headers[colIndex] = text;
  return { ...table, headers };
}

export function patchTableCell(
  table: JournalTableSnapshot,
  rowIndex: number,
  colIndex: number,
  text: string
): JournalTableSnapshot {
  const colCount = Math.max(table.headers.length, ...table.rows.map((r) => r.length), colIndex + 1);
  const rows = [...table.rows];
  while (rows.length <= rowIndex) {
    rows.push(Array.from({ length: colCount }, () => ''));
  }
  const next = rows.map((r, ri) => {
    if (ri !== rowIndex) return r;
    const row = [...r];
    while (row.length <= colIndex) row.push('');
    row[colIndex] = text;
    return row;
  });
  return { ...table, rows: next };
}

/** Вставить строку данных: копирует формулы/значения с соседней строки (как при вставке в Excel). */
export function insertDataRowAfter(table: JournalTableSnapshot, afterRowIndex: number, maxDim: number): JournalTableSnapshot {
  if (table.rows.length >= maxDim) return table;
  const cols = Math.max(table.headers.length, ...table.rows.map((r) => r.length), 1);
  const prevRows = table.rows;
  const insertAt = afterRowIndex < 0 ? 0 : Math.min(afterRowIndex + 1, prevRows.length);

  const newRow = Array.from({ length: cols }, (_, c) => {
    if (afterRowIndex < 0) {
      const src = prevRows[0]?.[c] ?? '';
      return shiftFormulaRelative(src, -1, 0);
    }
    const src = prevRows[afterRowIndex]?.[c] ?? '';
    return shiftFormulaRelative(src, 1, 0);
  });

  const rows = [...prevRows];
  rows.splice(insertAt, 0, newRow);
  return { ...table, headers: [...table.headers], rows };
}

/** Удалить строку данных по индексу (0 = первая строка под заголовком). Остаётся минимум одна строка данных. */
export function removeDataRow(table: JournalTableSnapshot, rowIndex: number): JournalTableSnapshot {
  if (rowIndex < 0 || rowIndex >= table.rows.length || table.rows.length <= 1) return table;
  const rows = table.rows.filter((_, i) => i !== rowIndex);
  return { ...table, rows };
}

/** Вставить столбец справа от `afterColIndex`; копирует содержимое с исходного столбца со сдвигом ссылок. */
export function insertColumnAfter(table: JournalTableSnapshot, afterColIndex: number, maxDim: number): JournalTableSnapshot {
  const prevCols = table.headers.length;
  if (prevCols >= maxDim) return table;
  const insertAt = Math.min(afterColIndex + 1, prevCols);
  const srcCol = afterColIndex;
  const headers = [...table.headers];
  headers.splice(insertAt, 0, `Столбец ${headers.length + 1}`);
  headers[insertAt] = shiftFormulaRelative(table.headers[srcCol] ?? '', 0, 1);
  const newCols = headers.length;
  const rows = table.rows.map((r) => {
    const row = [...r];
    while (row.length < prevCols) row.push('');
    row.splice(insertAt, 0, '');
    while (row.length < newCols) row.push('');
    const sliced = row.slice(0, newCols);
    sliced[insertAt] = shiftFormulaRelative(r[srcCol] ?? '', 0, 1);
    return sliced;
  });
  return { ...table, headers, rows };
}

/** Удалить столбец. Остаётся минимум один столбец. */
export function removeColumn(table: JournalTableSnapshot, colIndex: number): JournalTableSnapshot {
  if (colIndex < 0 || colIndex >= table.headers.length || table.headers.length <= 1) return table;
  const headers = table.headers.filter((_, i) => i !== colIndex);
  const rows = table.rows.map((r) => r.filter((_, i) => i !== colIndex));
  return { ...table, headers, rows };
}
