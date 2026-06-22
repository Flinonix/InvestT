import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  Animated,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBoardItemHintsVisible } from '../../context/BoardItemHintsContext';
import { useTheme } from '../../context/ThemeContext';
import type { JournalTableSnapshot } from '../../journal/journalTypes';
import {
  insertColumnAfter,
  insertDataRowAfter,
  patchTableCell,
  patchTableHeader,
  removeColumn,
  removeDataRow,
} from '../../journal/tableEmbed';
import {
  colLettersFromIndex,
  evaluateCellDisplay,
  getCellRaw,
  shiftFormulaRelative,
} from '../../utils/tableSpreadsheet';
import { FORMULA_CATALOG, type FormulaCatalogEntry } from './formulaCatalog';

type EmbedColors = {
  text: string;
  muted: string;
  border: string;
  blue: string;
  green: string;
  red: string;
};

export type TableSelection =
  | { kind: 'none' }
  | { kind: 'cell'; excelRow: number; col: number }
  | { kind: 'column'; col: number }
  | { kind: 'row'; excelRow: number }
  | { kind: 'range'; r0: number; r1: number; c0: number; c1: number };

type Props = {
  tableSnap: JournalTableSnapshot;
  padHeaders: string[];
  colCount: number;
  rows: string[][];
  /** Высота вертикального скролла таблицы (как у вложения стикера). */
  maxTableHeight: number;
  colors: EmbedColors;
  expanded: boolean;
  editable: boolean;
  tableFormulaMode: boolean;
  tableEditKey: string | null;
  setTableEditKey: Dispatch<SetStateAction<string | null>>;
  onTableHeaderChange?: (colIndex: number, text: string) => void;
  onTableCellChange?: (rowIndex: number, colIndex: number, text: string) => void;
  /** Атомарная подстановка таблицы после «Заполнить вниз/вправо». */
  onTableReplace?: (table: JournalTableSnapshot) => void;
  /** Макс. строк и столбцов (как в редакторе размера таблицы). */
  maxTableDim?: number;
};

function excelRowToEditKey(excelRow: number, col: number): string {
  if (excelRow === 1) return `h-${col}`;
  return `d-${excelRow - 2}-${col}`;
}

function parseEditKey(key: string): { excelRow: number; col: number } | null {
  const h = key.match(/^h-(\d+)$/);
  if (h) return { excelRow: 1, col: parseInt(h[1]!, 10) };
  const d = key.match(/^d-(\d+)-(\d+)$/);
  if (d) return { excelRow: 2 + parseInt(d[1]!, 10), col: parseInt(d[2]!, 10) };
  return null;
}

function columnDataRangeLetter(col: number, dataRowCount: number): string {
  const L = colLettersFromIndex(col);
  const lastExcel = Math.max(2, 2 + dataRowCount - 1);
  return `${L}2:${L}${lastExcel}`;
}

function parseCellNumber(raw: string): number | null {
  const t = raw.trim().replace(/\s/g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function SpreadsheetTableView({
  tableSnap,
  padHeaders,
  colCount,
  rows,
  maxTableHeight,
  colors,
  expanded,
  editable,
  tableFormulaMode,
  tableEditKey,
  setTableEditKey,
  onTableHeaderChange,
  onTableCellChange,
  onTableReplace,
  maxTableDim = 32,
}: Props) {
  const boardHints = useBoardItemHintsVisible();
  const { colors: themeColors, modalBackdrop, modalSurface, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [axisMenu, setAxisMenu] = useState<
    | { kind: 'row'; excelRow: number }
    | { kind: 'col'; col: number }
    | null
  >(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [selection, setSelection] = useState<TableSelection>({ kind: 'none' });
  const [formulaBarText, setFormulaBarText] = useState('');
  /** Два тапа по ячейкам: угол 1 → угол 2. */
  const [rangePick, setRangePick] = useState<'idle' | 'first' | 'second'>('idle');
  const [rangeCorner1, setRangeCorner1] = useState<{ excelRow: number; col: number } | null>(null);
  const pickMode = rangePick !== 'idle';
  const [formulaModalVisible, setFormulaModalVisible] = useState(false);
  /** После выбора функции из списка — куда вставить результат и какая функция ждёт диапазон. */
  const [formulaInsert, setFormulaInsert] = useState<{
    fn: string;
    target: { excelRow: number; col: number };
  } | null>(null);

  const showToast = useCallback(
    (msg: string) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToastMessage(msg);
      toastOpacity.setValue(0);
      Animated.timing(toastOpacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
      toastTimerRef.current = setTimeout(() => {
        Animated.timing(toastOpacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(() =>
          setToastMessage(null)
        );
      }, 2200);
    },
    [toastOpacity]
  );

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    []
  );

  const syncFormulaBarFromKey = useCallback(
    (key: string | null) => {
      if (!key) return;
      const p = parseEditKey(key);
      if (!p) return;
      setFormulaBarText(getCellRaw(tableSnap, p.excelRow, p.col));
    },
    [tableSnap]
  );

  useEffect(() => {
    if (tableEditKey) syncFormulaBarFromKey(tableEditKey);
  }, [tableEditKey, tableSnap, syncFormulaBarFromKey]);

  useEffect(() => {
    if (selection.kind !== 'cell') setFormulaBarText('');
  }, [selection]);

  const onRangeCellTap = useCallback(
    (excelRow: number, col: number) => {
      if (rangePick === 'idle') return;
      if (rangePick === 'first') {
        setRangeCorner1({ excelRow, col });
        setRangePick('second');
        return;
      }
      if (rangePick === 'second' && rangeCorner1) {
        const r0 = Math.min(rangeCorner1.excelRow, excelRow);
        const r1 = Math.max(rangeCorner1.excelRow, excelRow);
        const c0 = Math.min(rangeCorner1.col, col);
        const c1 = Math.max(rangeCorner1.col, col);
        const rangeStr = `${colLettersFromIndex(c0)}${r0}:${colLettersFromIndex(c1)}${r1}`;

        if (formulaInsert) {
          const text = `=${formulaInsert.fn}(${rangeStr})`;
          const t = formulaInsert.target;
          if (onTableReplace) {
            let next = tableSnap;
            if (t.excelRow === 1) next = patchTableHeader(next, t.col, text);
            else next = patchTableCell(next, t.excelRow - 2, t.col, text);
            onTableReplace(next);
          } else {
            if (t.excelRow === 1) onTableHeaderChange?.(t.col, text);
            else onTableCellChange?.(t.excelRow - 2, t.col, text);
          }
          setFormulaInsert(null);
          setRangePick('idle');
          setRangeCorner1(null);
          setSelection({ kind: 'cell', excelRow: t.excelRow, col: t.col });
          setTableEditKey(excelRowToEditKey(t.excelRow, t.col));
          setFormulaBarText(text);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          showToast(`Формула ${formulaInsert.fn} вставлена`);
          return;
        }

        setSelection({ kind: 'range', r0, r1, c0, c1 });
        setRangePick('idle');
        setRangeCorner1(null);
        setTableEditKey(null);
      }
    },
    [
      rangePick,
      rangeCorner1,
      setTableEditKey,
      formulaInsert,
      onTableReplace,
      tableSnap,
      onTableHeaderChange,
      onTableCellChange,
      showToast,
    ]
  );

  const cancelRangePick = useCallback(() => {
    setRangePick('idle');
    setRangeCorner1(null);
    setFormulaInsert(null);
    void Keyboard.dismiss();
  }, []);

  const copySelectionToClipboard = useCallback(async () => {
    if (selection.kind !== 'range') return;
    const { r0, r1, c0, c1 } = selection;
    const lines: string[] = [];
    for (let r = r0; r <= r1; r++) {
      const cells: string[] = [];
      for (let c = c0; c <= c1; c++) {
        cells.push(getCellRaw(tableSnap, r, c));
      }
      lines.push(cells.join('\t'));
    }
    await Clipboard.setStringAsync(lines.join('\n'));
  }, [selection, tableSnap]);

  const clampRangeBounds = useCallback((): { r0: number; r1: number; c0: number; c1: number } | null => {
    if (selection.kind !== 'range') return null;
    const lastExcel = rows.length === 0 ? 1 : 2 + rows.length - 1;
    const mc = Math.max(0, colCount - 1);
    const ra = Math.max(1, Math.min(selection.r0, lastExcel));
    const rb = Math.max(1, Math.min(selection.r1, lastExcel));
    const r0 = Math.min(ra, rb);
    const r1 = Math.max(ra, rb);
    const ca = Math.max(0, Math.min(selection.c0, mc));
    const cb = Math.max(0, Math.min(selection.c1, mc));
    const c0 = Math.min(ca, cb);
    const c1 = Math.max(ca, cb);
    return { r0, r1, c0, c1 };
  }, [selection, rows.length, colCount]);

  const fillDownInRange = useCallback(() => {
    if (!onTableReplace) return;
    const b = clampRangeBounds();
    if (!b) return;
    const { r0, r1, c0, c1 } = b;
    if (r1 <= r0) return;
    const H = r1 - r0 + 1;
    let next: JournalTableSnapshot = tableSnap;
    let hitRowLimit = false;
    colLoop: for (let c = c0; c <= c1; c++) {
      const srcTop = getCellRaw(tableSnap, r0, c);
      for (let r = r0 + 1; r <= r1; r++) {
        const delta = r - r0;
        const text = shiftFormulaRelative(srcTop, delta, 0);
        const ri = r - 2;
        if (ri >= maxTableDim) {
          hitRowLimit = true;
          break colLoop;
        }
        next = patchTableCell(next, ri, c, text);
      }
      for (let ei = 1; ei <= H; ei++) {
        const r = r1 + ei;
        const ri = r - 2;
        if (ri >= maxTableDim) {
          hitRowLimit = true;
          break colLoop;
        }
        const srcRow = r0 + ei - 1;
        const src = getCellRaw(tableSnap, srcRow, c);
        const text = shiftFormulaRelative(src, r - srcRow, 0);
        next = patchTableCell(next, ri, c, text);
      }
    }
    onTableReplace(next);
    if (hitRowLimit) showToast('Достигнут лимит строк таблицы');
  }, [onTableReplace, clampRangeBounds, tableSnap, maxTableDim, showToast]);

  const fillRightInRange = useCallback(() => {
    if (!onTableReplace) return;
    const b = clampRangeBounds();
    if (!b) return;
    const { r0, r1, c0, c1 } = b;
    if (c1 <= c0) return;
    const W = c1 - c0 + 1;
    let next: JournalTableSnapshot = tableSnap;
    let hitColLimit = false;
    for (let c = c0 + 1; c <= c1 && !hitColLimit; c++) {
      if (c >= maxTableDim) {
        hitColLimit = true;
        break;
      }
      const deltaCol = c - c0;
      for (let r = r0; r <= r1; r++) {
        const src = getCellRaw(tableSnap, r, c0);
        const text = shiftFormulaRelative(src, 0, deltaCol);
        if (r === 1) next = patchTableHeader(next, c, text);
        else next = patchTableCell(next, r - 2, c, text);
      }
    }
    for (let ei = 1; ei <= W && !hitColLimit; ei++) {
      const c = c1 + ei;
      if (c >= maxTableDim) {
        hitColLimit = true;
        break;
      }
      const srcCol = c0 + ei - 1;
      for (let r = r0; r <= r1; r++) {
        const src = getCellRaw(tableSnap, r, srcCol);
        const text = shiftFormulaRelative(src, 0, c - srcCol);
        if (r === 1) next = patchTableHeader(next, c, text);
        else next = patchTableCell(next, r - 2, c, text);
      }
    }
    onTableReplace(next);
    if (hitColLimit) showToast('Достигнут лимит столбцов таблицы');
  }, [onTableReplace, clampRangeBounds, tableSnap, maxTableDim, showToast]);

  const numberSeriesInRange = useCallback(() => {
    if (!onTableReplace) return;
    const b = clampRangeBounds();
    if (!b) return;
    const { r0, r1, c0, c1 } = b;
    const cells: { r: number; c: number }[] = [];
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        cells.push({ r, c });
      }
    }
    if (cells.length === 0) return;
    const raw0 = getCellRaw(tableSnap, cells[0]!.r, cells[0]!.c);
    const raw1 = cells.length >= 2 ? getCellRaw(tableSnap, cells[1]!.r, cells[1]!.c) : '';
    const n0 = parseCellNumber(raw0);
    const n1 = parseCellNumber(raw1);
    const start = n0 ?? 1;
    const step = cells.length >= 2 && n0 != null && n1 != null ? n1 - n0 : 1;
    let next = tableSnap;
    cells.forEach(({ r, c }, idx) => {
      const v = start + idx * step;
      const s = Number.isInteger(step) && Number.isInteger(start) ? String(Math.round(v)) : String(Number(v.toPrecision(12)));
      if (r === 1) next = patchTableHeader(next, c, s);
      else next = patchTableCell(next, r - 2, c, s);
    });
    onTableReplace(next);
    showToast('Нумерация применена');
  }, [onTableReplace, clampRangeBounds, tableSnap, showToast]);

  const applyAxisMenuAction = useCallback(
    (action: 'add' | 'remove') => {
      if (!onTableReplace || !axisMenu) return;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      if (axisMenu.kind === 'row') {
        const er = axisMenu.excelRow;
        if (action === 'add') {
          const after = er === 1 ? -1 : er - 2;
          const t = insertDataRowAfter(tableSnap, after, maxTableDim);
          if (t.rows.length === tableSnap.rows.length) {
            showToast('Достигнут лимит строк таблицы');
          } else {
            onTableReplace(t);
            showToast('Строка добавлена');
          }
        } else {
          if (er === 1) {
            showToast('Строку заголовков нельзя удалить');
          } else {
            const t = removeDataRow(tableSnap, er - 2);
            if (t.rows.length === tableSnap.rows.length) {
              showToast('Нужна минимум одна строка данных');
            } else {
              onTableReplace(t);
              showToast('Строка удалена');
            }
          }
        }
      } else {
        const col = axisMenu.col;
        if (action === 'add') {
          const t = insertColumnAfter(tableSnap, col, maxTableDim);
          if (t.headers.length === tableSnap.headers.length) {
            showToast('Достигнут лимит столбцов таблицы');
          } else {
            onTableReplace(t);
            showToast('Столбец добавлен');
          }
        } else {
          const t = removeColumn(tableSnap, col);
          if (t.headers.length === tableSnap.headers.length) {
            showToast('Нужен минимум один столбец');
          } else {
            onTableReplace(t);
            showToast('Столбец удалён');
          }
        }
      }
      setAxisMenu(null);
    },
    [axisMenu, onTableReplace, tableSnap, maxTableDim, showToast]
  );

  const openRowAxisMenu = useCallback(
    (excelRow: number) => {
      if (!onTableReplace || !editable || pickMode || formulaInsert) return;
      void Keyboard.dismiss();
      void Haptics.selectionAsync();
      setAxisMenu({ kind: 'row', excelRow });
    },
    [onTableReplace, editable, pickMode, formulaInsert]
  );

  const openColAxisMenu = useCallback(
    (col: number) => {
      if (!onTableReplace || !editable || pickMode || formulaInsert) return;
      void Keyboard.dismiss();
      void Haptics.selectionAsync();
      setAxisMenu({ kind: 'col', col });
    },
    [onTableReplace, editable, pickMode, formulaInsert]
  );

  const applyFormulaBarToCell = useCallback(
    (text: string) => {
      if (selection.kind !== 'cell') return;
      const { excelRow, col } = selection;
      if (excelRow === 1) onTableHeaderChange?.(col, text);
      else onTableCellChange?.(excelRow - 2, col, text);
    },
    [selection, onTableHeaderChange, onTableCellChange]
  );

  const headerShown = (ci: number, raw: string) => {
    const k = `h-${ci}`;
    if (tableEditKey === k) return raw;
    if (tableFormulaMode && raw.trim().startsWith('=')) {
      return evaluateCellDisplay(tableSnap, 1, ci);
    }
    return raw;
  };

  const dataShown = (ri: number, ci: number, raw: string) => {
    const k = `d-${ri}-${ci}`;
    if (tableEditKey === k) return raw;
    if (tableFormulaMode && raw.trim().startsWith('=')) {
      return evaluateCellDisplay(tableSnap, ri + 2, ci);
    }
    return raw;
  };

  const isCellSelected = (excelRow: number, col: number): boolean => {
    if (selection.kind === 'cell') {
      return selection.excelRow === excelRow && selection.col === col;
    }
    if (selection.kind === 'column') {
      return col === selection.col;
    }
    if (selection.kind === 'row') {
      return excelRow === selection.excelRow;
    }
    if (selection.kind === 'range') {
      return (
        excelRow >= selection.r0 &&
        excelRow <= selection.r1 &&
        col >= selection.c0 &&
        col <= selection.c1
      );
    }
    return false;
  };

  const isRangeCornerHighlight = (excelRow: number, col: number): boolean =>
    rangePick === 'second' && rangeCorner1 != null && rangeCorner1.excelRow === excelRow && rangeCorner1.col === col;

  const cornerW = 32;
  const gutterBg = `${colors.blue}14`;

  const insertTemplate = useCallback(
    (tpl: string) => {
      let key = tableEditKey;
      if (!key && selection.kind === 'range') {
        const er = selection.r0;
        const col = selection.c0;
        key = excelRowToEditKey(er, col);
        setTableEditKey(key);
        setSelection({ kind: 'cell', excelRow: er, col });
      }
      if (!key && selection.kind === 'column') {
        key = `d-0-${selection.col}`;
        setTableEditKey(key);
        setSelection({ kind: 'cell', excelRow: 2, col: selection.col });
      }
      if (!key && selection.kind === 'row' && selection.excelRow >= 2) {
        const ri = selection.excelRow - 2;
        key = `d-${ri}-0`;
        setTableEditKey(key);
        setSelection({ kind: 'cell', excelRow: selection.excelRow, col: 0 });
      }
      if (!key) return;
      setFormulaBarText(tpl);
      const p = parseEditKey(key);
      if (!p) return;
      if (onTableReplace) {
        let next = tableSnap;
        if (p.excelRow === 1) next = patchTableHeader(next, p.col, tpl);
        else next = patchTableCell(next, p.excelRow - 2, p.col, tpl);
        onTableReplace(next);
      } else {
        if (p.excelRow === 1) onTableHeaderChange?.(p.col, tpl);
        else onTableCellChange?.(p.excelRow - 2, p.col, tpl);
      }
    },
    [tableEditKey, selection, setTableEditKey, onTableHeaderChange, onTableCellChange, onTableReplace, tableSnap]
  );

  const onFormulaCatalogEntry = useCallback(
    (entry: FormulaCatalogEntry) => {
      setFormulaModalVisible(false);
      if (selection.kind !== 'cell') {
        showToast('Сначала выберите ячейку для результата');
        return;
      }
      if (entry.kind === 'template') {
        insertTemplate(entry.template);
        showToast('Формула вставлена — при необходимости измените ссылки');
        return;
      }
      setFormulaInsert({ fn: entry.fn, target: { excelRow: selection.excelRow, col: selection.col } });
      setRangePick('first');
      setRangeCorner1(null);
      void Keyboard.dismiss();
      showToast(`Укажите диапазон для ${entry.fn} (два тапа)`);
    },
    [selection, insertTemplate, showToast]
  );

  const rangeForSelection = useMemo(() => {
    if (selection.kind === 'column') {
      return columnDataRangeLetter(selection.col, rows.length);
    }
    if (selection.kind === 'row' && selection.excelRow >= 2) {
      const r = selection.excelRow;
      const L0 = colLettersFromIndex(0);
      const L1 = colLettersFromIndex(Math.max(0, colCount - 1));
      return `${L0}${r}:${L1}${r}`;
    }
    if (selection.kind === 'range') {
      const a = `${colLettersFromIndex(selection.c0)}${selection.r0}`;
      const b = `${colLettersFromIndex(selection.c1)}${selection.r1}`;
      return `${a}:${b}`;
    }
    return null;
  }, [selection, rows.length, colCount]);

  const showExcelChrome = tableFormulaMode && expanded;

  const canFillDown = Boolean(
    onTableReplace && selection.kind === 'range' && selection.r1 > selection.r0
  );
  const canFillRight = Boolean(
    onTableReplace && selection.kind === 'range' && selection.c1 > selection.c0
  );
  const canNumberRange = Boolean(onTableReplace && selection.kind === 'range');

  const formulaRangeItems = useMemo(() => FORMULA_CATALOG.filter((e) => e.kind === 'range'), []);
  const formulaTemplateItems = useMemo(() => FORMULA_CATALOG.filter((e) => e.kind === 'template'), []);

  /** Палитра модалки формул; заливки через modalSurface — учитывают «прозрачные модалки». */
  const fm = useMemo(() => {
    const cardBase = isDark ? '#0b1120' : themeColors.card;
    const headerBase = isDark ? '#121a2b' : themeColors.surfaceMuted;
    const scrollBase = isDark ? '#0b1120' : themeColors.card;
    const rowBase = isDark ? '#162032' : themeColors.surfaceMuted;
    return {
      overlay: modalBackdrop,
      card: modalSurface(cardBase),
      header: modalSurface(headerBase),
      scroll: modalSurface(scrollBase),
      row: modalSurface(rowBase),
      rowBorder: isDark ? '#2d3b52' : themeColors.border,
      shadow: '#000',
    };
  }, [modalBackdrop, modalSurface, isDark, themeColors.card, themeColors.surfaceMuted, themeColors.border]);

  return (
    <View style={{ position: 'relative' }}>
      {showExcelChrome && editable ? (
        <View style={{ marginBottom: 8, gap: 6 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <Pressable
              onPress={() => {
                void Keyboard.dismiss();
                setFormulaInsert(null);
                setRangePick('first');
                setRangeCorner1(null);
              }}
              style={({ pressed }) => [
                styles.chip,
                {
                  borderColor: colors.border,
                  backgroundColor: pickMode ? `${colors.green}22` : pressed ? `${colors.blue}22` : `${colors.blue}12`,
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>Диапазон</Text>
            </Pressable>
            {pickMode ? (
              <Pressable onPress={cancelRangePick} style={({ pressed }) => [styles.chip, { borderColor: colors.border, backgroundColor: pressed ? `${colors.red}18` : `${colors.red}10` }]}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>Отмена</Text>
              </Pressable>
            ) : null}
            <Pressable
              disabled={selection.kind !== 'range'}
              onPress={() => void copySelectionToClipboard()}
              style={({ pressed }) => [
                styles.chip,
                {
                  opacity: selection.kind !== 'range' ? 0.45 : 1,
                  borderColor: colors.border,
                  backgroundColor: pressed ? `${colors.blue}22` : `${colors.blue}12`,
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>Копировать</Text>
            </Pressable>
            <Pressable
              disabled={!canFillDown}
              onPress={fillDownInRange}
              style={({ pressed }) => [
                styles.chip,
                {
                  opacity: canFillDown ? 1 : 0.45,
                  borderColor: colors.border,
                  backgroundColor: pressed ? `${colors.blue}22` : `${colors.blue}12`,
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>Заполнить вниз</Text>
            </Pressable>
            <Pressable
              disabled={!canFillRight}
              onPress={fillRightInRange}
              style={({ pressed }) => [
                styles.chip,
                {
                  opacity: canFillRight ? 1 : 0.45,
                  borderColor: colors.border,
                  backgroundColor: pressed ? `${colors.blue}22` : `${colors.blue}12`,
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>Заполнить вправо</Text>
            </Pressable>
            <Pressable
              disabled={!canNumberRange}
              onPress={numberSeriesInRange}
              style={({ pressed }) => [
                styles.chip,
                {
                  opacity: canNumberRange ? 1 : 0.45,
                  borderColor: colors.border,
                  backgroundColor: pressed ? `${colors.blue}22` : `${colors.blue}12`,
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>Нумерация</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                void Keyboard.dismiss();
                setFormulaModalVisible(true);
              }}
              style={({ pressed }) => [
                styles.chip,
                {
                  borderColor: colors.border,
                  backgroundColor: pressed ? `${colors.blue}22` : `${colors.blue}12`,
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>Формулы</Text>
            </Pressable>
          </View>
          {pickMode && boardHints ? (
            <Text style={{ fontSize: 11, color: colors.muted }}>
              {formulaInsert
                ? `Для ${formulaInsert.fn}: первый тап — угол диапазона, второй — противоположный`
                : rangePick === 'first'
                  ? 'Тап по первой ячейке диапазона'
                  : 'Тап по второй ячейке'}
            </Text>
          ) : null}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 6,
              paddingHorizontal: 8,
              borderRadius: 8,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              backgroundColor: `${colors.blue}08`,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: '800', color: colors.muted }}>fx</Text>
            <TextInput
              value={formulaBarText}
              onChangeText={(t) => {
                setFormulaBarText(t);
                applyFormulaBarToCell(t);
              }}
              onFocus={() => {
                if (selection.kind === 'cell') {
                  setTableEditKey(excelRowToEditKey(selection.excelRow, selection.col));
                }
              }}
              editable={editable && selection.kind === 'cell'}
              placeholder="=SUM(A2:A5) или выберите ячейку"
              placeholderTextColor={colors.muted}
              underlineColorAndroid="transparent"
              style={[
                styles.formulaBarInput,
                {
                  flex: 1,
                  fontSize: 13,
                  color: colors.text,
                  fontFamily: 'monospace',
                },
              ]}
            />
          </View>
          {rangeForSelection && editable ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              <Pressable
                onPress={() => insertTemplate(`=SUM(${rangeForSelection})`)}
                style={({ pressed }) => [
                  styles.chip,
                  { borderColor: colors.border, backgroundColor: pressed ? `${colors.blue}22` : `${colors.blue}12` },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>SUM</Text>
              </Pressable>
              <Pressable
                onPress={() => insertTemplate(`=AVERAGE(${rangeForSelection})`)}
                style={({ pressed }) => [
                  styles.chip,
                  { borderColor: colors.border, backgroundColor: pressed ? `${colors.blue}22` : `${colors.blue}12` },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>AVERAGE</Text>
              </Pressable>
              <Pressable
                onPress={() => insertTemplate(`=COUNTA(${rangeForSelection})`)}
                style={({ pressed }) => [
                  styles.chip,
                  { borderColor: colors.border, backgroundColor: pressed ? `${colors.blue}22` : `${colors.blue}12` },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>COUNTA</Text>
              </Pressable>
              <Pressable
                onPress={() => insertTemplate(`=IF(A2>0,1,0)`)}
                style={({ pressed }) => [
                  styles.chip,
                  { borderColor: colors.border, backgroundColor: pressed ? `${colors.blue}22` : `${colors.blue}12` },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>IF</Text>
              </Pressable>
            </ScrollView>
          ) : null}
        </View>
      ) : null}

      <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={expanded}>
        <ScrollView style={{ maxHeight: maxTableHeight }} nestedScrollEnabled>
          <View style={[styles.tableGrid, { borderColor: colors.border }]}>
            {showExcelChrome ? (
              <View style={[styles.tableRow, { backgroundColor: gutterBg }]}>
                <Pressable
                  onPress={() => {
                    if (pickMode) cancelRangePick();
                    else setSelection({ kind: 'none' });
                  }}
                  style={[styles.gutterCorner, { width: cornerW, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.border }]}
                >
                  <Ionicons name="grid-outline" size={14} color={colors.muted} />
                </Pressable>
                {Array.from({ length: colCount }, (_, ci) => (
                  <Pressable
                    key={`col-h-${ci}`}
                    delayLongPress={450}
                    onLongPress={() => openColAxisMenu(ci)}
                    onPress={() => {
                      if (pickMode) return;
                      setSelection({ kind: 'column', col: ci });
                      setTableEditKey(null);
                    }}
                    style={[
                      styles.tableCell,
                      styles.colLetter,
                      {
                        minWidth: 72,
                        flex: 0,
                        backgroundColor:
                          selection.kind === 'column' && selection.col === ci ? `${colors.green}28` : `${colors.blue}10`,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: colors.muted }}>{colLettersFromIndex(ci)}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            <View style={[styles.tableRow, { backgroundColor: `${colors.blue}18` }]}>
              {showExcelChrome ? (
                <Pressable
                  delayLongPress={450}
                  onLongPress={() => openRowAxisMenu(1)}
                  onPress={() => {
                    if (pickMode) return;
                    setSelection({ kind: 'row', excelRow: 1 });
                    setTableEditKey(null);
                  }}
                  style={[
                    styles.rowGutter,
                    {
                      width: cornerW,
                      backgroundColor: selection.kind === 'row' && selection.excelRow === 1 ? `${colors.green}28` : gutterBg,
                      borderRightWidth: StyleSheet.hairlineWidth,
                      borderRightColor: colors.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', color: colors.muted }}>1</Text>
                </Pressable>
              ) : null}
              {padHeaders.slice(0, colCount).map((h, i) => {
                const bgH = isRangeCornerHighlight(1, i)
                  ? `${colors.green}35`
                  : isCellSelected(1, i)
                    ? `${colors.green}18`
                    : undefined;
                if (editable && onTableHeaderChange && pickMode) {
                  return (
                    <Pressable
                      key={`h-${i}`}
                      onPress={() => onRangeCellTap(1, i)}
                      style={[styles.tableCell, { backgroundColor: bgH }]}
                    >
                      <Text style={{ color: colors.text, fontSize: 11, fontWeight: '800' }} numberOfLines={4}>
                        {tableFormulaMode && h.trim().startsWith('=') ? evaluateCellDisplay(tableSnap, 1, i) : h || ' '}
                      </Text>
                    </Pressable>
                  );
                }
                if (editable && onTableHeaderChange) {
                  return (
                    <TextInput
                      key={`h-${i}`}
                      value={headerShown(i, h)}
                      onChangeText={(t) => onTableHeaderChange(i, t)}
                      onFocus={() => {
                        setTableEditKey(`h-${i}`);
                        setSelection({ kind: 'cell', excelRow: 1, col: i });
                        setFormulaBarText(h);
                      }}
                      onBlur={() => setTableEditKey((cur) => (cur === `h-${i}` ? null : cur))}
                      style={[
                        styles.tableCellTextInput,
                        styles.tableHead,
                        {
                          color: colors.text,
                          backgroundColor: isCellSelected(1, i) ? `${colors.green}18` : undefined,
                        },
                      ]}
                      placeholder={`Столбец ${i + 1}`}
                      placeholderTextColor={colors.muted}
                      multiline={false}
                      scrollEnabled
                      underlineColorAndroid="transparent"
                    />
                  );
                }
                return (
                  <Text
                    key={`h-${i}`}
                    style={[
                      styles.tableCell,
                      styles.tableHead,
                      { color: colors.text, backgroundColor: isCellSelected(1, i) ? `${colors.green}18` : undefined },
                    ]}
                  >
                    {tableFormulaMode && h.trim().startsWith('=') ? evaluateCellDisplay(tableSnap, 1, i) : h}
                  </Text>
                );
              })}
            </View>

            {rows.map((row, ri) => {
              const excelRow = ri + 2;
              return (
                <View
                  key={`r-${ri}`}
                  style={[styles.tableRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
                >
                  {showExcelChrome ? (
                    <Pressable
                      delayLongPress={450}
                      onLongPress={() => openRowAxisMenu(excelRow)}
                      onPress={() => {
                        if (pickMode) return;
                        setSelection({ kind: 'row', excelRow });
                        setTableEditKey(null);
                      }}
                      style={[
                        styles.rowGutter,
                        {
                          width: cornerW,
                          backgroundColor:
                            selection.kind === 'row' && selection.excelRow === excelRow ? `${colors.green}28` : gutterBg,
                          borderRightWidth: StyleSheet.hairlineWidth,
                          borderRightColor: colors.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '800', color: colors.muted }}>{excelRow}</Text>
                    </Pressable>
                  ) : null}
                  {Array.from({ length: colCount }, (_, ci) => {
                    const raw = row[ci] ?? '';
                    const bgD = isRangeCornerHighlight(excelRow, ci)
                      ? `${colors.green}35`
                      : isCellSelected(excelRow, ci)
                        ? `${colors.green}18`
                        : undefined;
                    if (editable && onTableCellChange && pickMode) {
                      return (
                        <Pressable
                          key={`c-${ri}-${ci}`}
                          onPress={() => onRangeCellTap(excelRow, ci)}
                          style={[styles.tableCell, { backgroundColor: bgD }]}
                        >
                          <Text style={{ color: colors.text, fontSize: 11 }} numberOfLines={4}>
                            {tableFormulaMode && raw.trim().startsWith('=')
                              ? evaluateCellDisplay(tableSnap, ri + 2, ci)
                              : raw || ' '}
                          </Text>
                        </Pressable>
                      );
                    }
                    if (editable && onTableCellChange) {
                      return (
                        <TextInput
                          key={`c-${ri}-${ci}`}
                          value={dataShown(ri, ci, raw)}
                          onChangeText={(t) => onTableCellChange(ri, ci, t)}
                          onFocus={() => {
                            setTableEditKey(`d-${ri}-${ci}`);
                            setSelection({ kind: 'cell', excelRow, col: ci });
                            setFormulaBarText(raw);
                          }}
                          onBlur={() => setTableEditKey((cur) => (cur === `d-${ri}-${ci}` ? null : cur))}
                          style={[
                            styles.tableCellTextInput,
                            {
                              color: colors.text,
                              backgroundColor: isCellSelected(excelRow, ci) ? `${colors.green}18` : undefined,
                            },
                          ]}
                          placeholder="—"
                          placeholderTextColor={colors.muted}
                          multiline={false}
                          scrollEnabled
                          underlineColorAndroid="transparent"
                        />
                      );
                    }
                    return (
                      <Text
                        key={`c-${ri}-${ci}`}
                        style={[
                          styles.tableCell,
                          {
                            color: colors.text,
                            backgroundColor: isCellSelected(excelRow, ci) ? `${colors.green}18` : undefined,
                          },
                        ]}
                      >
                        {tableFormulaMode && raw.trim().startsWith('=')
                          ? evaluateCellDisplay(tableSnap, ri + 2, ci)
                          : raw}
                      </Text>
                    );
                  })}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </ScrollView>

      <Modal
        visible={formulaModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setFormulaModalVisible(false)}
      >
        <View style={styles.formulaModalRoot} pointerEvents="box-none">
          <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: fm.overlay }]} onPress={() => setFormulaModalVisible(false)} />
          <View
            style={[
              styles.formulaModalCard,
              {
                marginTop: insets.top + 12,
                maxHeight: 560,
                borderColor: fm.rowBorder,
                backgroundColor: fm.card,
                shadowColor: fm.shadow,
              },
            ]}
          >
            <View style={[styles.formulaModalHeader, { borderBottomColor: fm.rowBorder, backgroundColor: fm.header }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <Text style={[styles.formulaModalTitle, { color: colors.text }]} maxFontSizeMultiplier={1.35}>
                  Формулы
                </Text>
                <Pressable
                  onPress={() => setFormulaModalVisible(false)}
                  hitSlop={12}
                  style={({ pressed }) => [styles.formulaModalClose, { opacity: pressed ? 0.65 : 1 }]}
                  accessibilityLabel="Закрыть"
                >
                  <Ionicons name="close" size={26} color={colors.muted} />
                </Pressable>
              </View>
              <Text style={[styles.formulaModalHint, { color: colors.muted }]} maxFontSizeMultiplier={1.35}>
                Сначала выберите ячейку, куда попадёт результат. Для функций с диапазоном затем дважды тапните по углам области.
              </Text>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={[styles.formulaModalScroll, { backgroundColor: fm.scroll }]}
              contentContainerStyle={{ paddingBottom: insets.bottom + 20, paddingHorizontal: 14 }}
              showsVerticalScrollIndicator
              {...(Platform.OS === 'ios' ? { indicatorStyle: 'white' as const } : {})}
            >
              <Text style={[styles.formulaSectionLabel, { color: colors.blue }]}>Функции с диапазоном</Text>
              {formulaRangeItems.map((entry) => (
                <Pressable
                  key={entry.id}
                  onPress={() => onFormulaCatalogEntry(entry)}
                  style={({ pressed }) => [
                    styles.formulaRow,
                    {
                      borderColor: pressed ? `${colors.blue}66` : fm.rowBorder,
                      backgroundColor: pressed ? `${colors.blue}28` : fm.row,
                    },
                  ]}
                >
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.formulaRowName, { color: colors.text }]} maxFontSizeMultiplier={1.3}>
                      {entry.kind === 'range' ? `${entry.fn}(…)` : entry.label}
                    </Text>
                    <Text style={[styles.formulaRowDesc, { color: colors.muted }]} maxFontSizeMultiplier={1.3}>
                      {entry.description}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                </Pressable>
              ))}

              <Text style={[styles.formulaSectionLabel, { color: colors.blue, marginTop: 18 }]}>Готовые шаблоны</Text>
              {formulaTemplateItems.map((entry) => (
                <Pressable
                  key={entry.id}
                  onPress={() => onFormulaCatalogEntry(entry)}
                  style={({ pressed }) => [
                    styles.formulaRow,
                    {
                      borderColor: pressed ? `${colors.blue}66` : fm.rowBorder,
                      backgroundColor: pressed ? `${colors.blue}28` : fm.row,
                    },
                  ]}
                >
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.formulaRowName, { color: colors.text }]} maxFontSizeMultiplier={1.3}>
                      {entry.label}
                    </Text>
                    <Text style={[styles.formulaRowDesc, { color: colors.muted }]} maxFontSizeMultiplier={1.3}>
                      {entry.description}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={axisMenu != null} transparent animationType="fade" onRequestClose={() => setAxisMenu(null)}>
        <View style={{ flex: 1 }}>
          <Pressable
            style={[StyleSheet.absoluteFill, { backgroundColor: modalBackdrop }]}
            onPress={() => setAxisMenu(null)}
          />
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              flexDirection: 'row',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 18,
              paddingBottom: insets.bottom + 28,
              paddingHorizontal: 20,
            }}
            pointerEvents="box-none"
          >
            <Pressable
              accessibilityLabel="Добавить строку или столбец"
              onPress={() => applyAxisMenuAction('add')}
              style={({ pressed }) => [
                styles.fabRound,
                {
                  backgroundColor: pressed ? `${colors.green}55` : `${colors.green}38`,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons name="add" size={30} color={colors.text} />
            </Pressable>
            <Pressable
              accessibilityLabel="Удалить строку или столбец"
              onPress={() => applyAxisMenuAction('remove')}
              style={({ pressed }) => [
                styles.fabRound,
                {
                  backgroundColor: pressed ? `${colors.red}45` : `${colors.red}30`,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons name="trash-outline" size={26} color={colors.text} />
            </Pressable>
          </View>
        </View>
      </Modal>

      {toastMessage ? (
        <Animated.View
          style={[
            styles.toastPill,
            {
              bottom: insets.bottom + 20,
              opacity: toastOpacity,
              borderColor: colors.border,
              backgroundColor: `${colors.blue}f0`,
            },
          ]}
          pointerEvents="none"
        >
          <Text style={[styles.toastLabel, { color: colors.text }]}>{toastMessage}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  formulaModalRoot: {
    flex: 1,
    justifyContent: 'flex-start',
    paddingHorizontal: 16,
  },
  formulaModalCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.45,
    shadowRadius: 32,
    elevation: 22,
  },
  formulaModalHeader: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  formulaModalTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  formulaModalHint: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '500',
  },
  formulaModalClose: {
    padding: 4,
  },
  formulaModalScroll: {
    maxHeight: 440,
  },
  formulaSectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 10,
    marginTop: 4,
  },
  formulaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
  },
  formulaRowName: {
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  formulaRowDesc: {
    marginTop: 5,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  tableGrid: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, overflow: 'hidden', minWidth: 200 },
  tableRow: { flexDirection: 'row', alignItems: 'stretch' },
  tableCell: { flex: 1, minWidth: 72, paddingVertical: 6, paddingHorizontal: 8, fontSize: 11 },
  /** Ячейки таблицы: вертикальное выравнивание текста (Android: без обрезки сверху). */
  tableCellTextInput: {
    flex: 1,
    minWidth: 72,
    minHeight: 40,
    paddingHorizontal: 8,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8,
    fontSize: 11,
    margin: 0,
    ...Platform.select({
      android: {
        textAlignVertical: 'center',
        includeFontPadding: false,
      },
      default: {},
    }),
  },
  tableHead: { fontWeight: '800' },
  formulaBarInput: {
    paddingVertical: Platform.OS === 'android' ? 6 : 4,
    margin: 0,
    ...Platform.select({
      android: {
        textAlignVertical: 'center',
        includeFontPadding: false,
      },
      default: {},
    }),
  },
  colLetter: { paddingVertical: 4, alignItems: 'center', justifyContent: 'center' },
  gutterCorner: { alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  rowGutter: { alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  fabRound: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  toastPill: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '92%',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toastLabel: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
});
