import AsyncStorage from '@react-native-async-storage/async-storage';
import { normalizeWeekdayList } from './journalReminderUtils';
import type { Market } from '../types';
import type { OrderBookSnapshot } from '../services/instrumentOrderBook';
import {
  BOARD_CANVAS_BACKGROUND_OPTIONS,
  type BoardCanvasBackgroundId,
} from './journalTypes';
import type {
  BoardCard,
  BoardChartCandle,
  BoardChartKind,
  BoardChartPieSegment,
  BoardDrawingStroke,
  BoardEdge,
  BoardMathBlock,
  BoardTableBlock,
  BoardWidget,
  BoardWeatherPlace,
  BoardQuoteViewMode,
  BoardWidgetConfig,
  BoardClockLook,
  BoardClockVariant,
  BoardWidgetKind,
  BoardXYChart,
  BoardXYChartPoint,
  BoardXYChartSeries,
  BoardEvent,
  BoardRecord,
  JournalChartDisplayMode,
  JournalChartSnapshot,
  JournalContextSource,
  JournalHeatmapSnapshot,
  JournalEventRepeat,
  StickyEmbedKind,
  JournalInstrumentRef,
  JournalNote,
  JournalNoteCategory,
  JournalNoteListFolder,
  JournalNoteListLayoutEntry,
  JournalPersistV1,
  JournalPersistV2,
  JournalTableSnapshot,
  ProbabilityCalculatorSnapshot,
  StickyBodyFontFamily,
  StickyBodyFontVariant,
  StickyContentMode,
  StickyEmbedPayload,
  StickyEmbedItem,
  StickyLine,
  JournalStickyDocument,
} from './journalTypes';
import { emptyJournal } from './journalTypes';
import { buildInitialNoteListLayout, reconcileNoteListLayout } from './journalNotesList';
import { normalizeHexColorLoose } from './hexColor';

const MARKETS: Market[] = ['moex', 'crypto', 'global', 'bonds', 'futures', 'funds', 'metals'];

function parseMarket(x: unknown): Market | undefined {
  return typeof x === 'string' && (MARKETS as string[]).includes(x) ? (x as Market) : undefined;
}

function normalizeInstrument(raw: unknown): JournalInstrumentRef | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const market = parseMarket(o.market);
  const symbol = typeof o.symbol === 'string' ? o.symbol : '';
  if (!market || !symbol.trim()) return undefined;
  return {
    market,
    symbol: symbol.trim(),
    displaySymbol: typeof o.displaySymbol === 'string' ? o.displaySymbol : undefined,
    name: typeof o.name === 'string' ? o.name : undefined,
  };
}

function normalizeHeatmapSnapshot(raw: unknown): JournalHeatmapSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  if (o.source !== 'heatmap') return undefined;
  const heatmapTitle = typeof o.heatmapTitle === 'string' ? o.heatmapTitle : '';
  const changePct = typeof o.changePct === 'number' ? o.changePct : NaN;
  const capturedAt = typeof o.capturedAt === 'string' ? o.capturedAt : '';
  if (!heatmapTitle || !Number.isFinite(changePct) || !capturedAt) return undefined;
  const price = typeof o.price === 'number' && Number.isFinite(o.price) ? o.price : undefined;
  return { source: 'heatmap', heatmapTitle, changePct, capturedAt, ...(price !== undefined ? { price } : {}) };
}

function normalizeContextSource(raw: unknown): JournalContextSource | undefined {
  return raw === 'heatmap' || raw === 'manual' ? raw : undefined;
}

function parseCandleLite(raw: unknown): JournalChartSnapshot['candles'][0] | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const time = typeof o.time === 'number' ? o.time : NaN;
  const open = typeof o.open === 'number' ? o.open : NaN;
  const high = typeof o.high === 'number' ? o.high : NaN;
  const low = typeof o.low === 'number' ? o.low : NaN;
  const close = typeof o.close === 'number' ? o.close : NaN;
  if (![time, open, high, low, close].every(Number.isFinite)) return null;
  const volume = typeof o.volume === 'number' && Number.isFinite(o.volume) ? o.volume : undefined;
  return { time, open, high, low, close, ...(volume !== undefined ? { volume } : {}) };
}

function normalizeOrderBookSnap(raw: unknown): OrderBookSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const bids = Array.isArray(o.bids) ? o.bids : [];
  const asks = Array.isArray(o.asks) ? o.asks : [];
  const parseLevel = (x: unknown): { price: number; qty: number } | null => {
    if (!x || typeof x !== 'object') return null;
    const l = x as Record<string, unknown>;
    const price = typeof l.price === 'number' ? l.price : NaN;
    const qty = typeof l.qty === 'number' ? l.qty : NaN;
    if (!Number.isFinite(price) || !Number.isFinite(qty)) return null;
    return { price, qty };
  };
  const bidRows = bids.map(parseLevel).filter((x): x is NonNullable<typeof x> => x != null);
  const askRows = asks.map(parseLevel).filter((x): x is NonNullable<typeof x> => x != null);
  const source = o.source === 'binance' ? 'binance' : 'moex';
  if (bidRows.length === 0 && askRows.length === 0) return undefined;
  return {
    bids: bidRows,
    asks: askRows,
    source,
    isSynthetic: o.isSynthetic === true,
    ...(typeof o.note === 'string' && o.note.trim() ? { note: o.note.trim() } : {}),
  };
}

function normalizeTableSnap(raw: unknown): JournalTableSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const headers = Array.isArray(o.headers)
    ? o.headers.map((h) => (typeof h === 'string' ? h : '')).filter((h) => h.length > 0)
    : [];
  const rowsRaw = Array.isArray(o.rows) ? o.rows : [];
  const rows = rowsRaw.map((row) =>
    Array.isArray(row) ? row.map((c) => (typeof c === 'string' ? c : String(c ?? ''))) : []
  );
  if (headers.length === 0 && rows.length === 0) return undefined;
  return { headers: headers.length > 0 ? headers : [''], rows: rows.length > 0 ? rows : [['']] };
}

function normalizeStickyEmbed(raw: unknown): StickyEmbedPayload | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const kind = o.kind;
  if (kind === 'chart') {
    const ch = o.chart;
    if (!ch || typeof ch !== 'object') return undefined;
    const c = ch as Record<string, unknown>;
    const m = c.mode;
    const mode: JournalChartDisplayMode =
      m === 'line' || m === 'candle' || m === 'heikin' || m === 'bars' ? m : 'line';
    const rangeLabel = typeof c.rangeLabel === 'string' ? c.rangeLabel : '';
    const capturedAt = typeof c.capturedAt === 'string' ? c.capturedAt : new Date().toISOString();
    const arr = Array.isArray(c.candles) ? c.candles : [];
    const candles = arr.map(parseCandleLite).filter((x): x is NonNullable<typeof x> => x != null);
    if (candles.length < 2) return undefined;
    return { kind: 'chart', chart: { mode, rangeLabel, capturedAt, candles } };
  }
  if (kind === 'orderbook') {
    const ob = normalizeOrderBookSnap(o.orderBook);
    if (!ob) return undefined;
    return { kind: 'orderbook', orderBook: ob };
  }
  if (kind === 'table') {
    const tb = normalizeTableSnap(o.table);
    if (!tb) return undefined;
    return { kind: 'table', table: tb };
  }
  if (kind === 'image') {
    const img = o.image;
    if (!img || typeof img !== 'object') return undefined;
    const ir = img as Record<string, unknown>;
    const uri = typeof ir.uri === 'string' ? ir.uri.trim() : '';
    if (!uri) return undefined;
    const addedAt = typeof ir.addedAt === 'string' ? ir.addedAt : new Date().toISOString();
    return { kind: 'image', image: { uri, addedAt } };
  }
  if (kind === 'probability') {
    const pr = o.probability;
    if (!pr || typeof pr !== 'object') return undefined;
    const pobj = pr as Record<string, unknown>;
    const presetId = typeof pobj.presetId === 'string' && pobj.presetId.trim() ? pobj.presetId.trim() : 'binom_eq';
    const fields: Record<string, string> = {};
    const fr = pobj.fields;
    if (fr && typeof fr === 'object') {
      for (const [k, v] of Object.entries(fr as Record<string, unknown>)) {
        if (typeof v === 'string') fields[k] = v;
        else if (typeof v === 'number' && Number.isFinite(v)) fields[k] = String(v);
      }
    }
    const snap: ProbabilityCalculatorSnapshot = { presetId, fields };
    return { kind: 'probability', probability: snap };
  }
  return undefined;
}

function normalizeJournalNote(rawLenient: unknown): JournalNote {
  const raw = rawLenient as Record<string, unknown>;
  const id =
    typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `n-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const stickyEmbeds = normalizeStickyEmbedItemsFromRaw(raw);
  let body = typeof raw.body === 'string' ? raw.body : '';
   const modeRaw = raw.contentMode;
  /** Заметки не используют режим «документ» — при миграции старых данных читаем как обычный текст. */
  const contentMode: StickyContentMode | undefined =
    modeRaw === 'numbered' || modeRaw === 'tasks' ? modeRaw : undefined;

  let lines: StickyLine[] | undefined;
  if (contentMode) {
    const arr = Array.isArray(raw.lines) ? raw.lines : [];
    if (arr.length > 0) {
      lines = arr.map((ln: Record<string, unknown>) => ({
        id: typeof ln.id === 'string' && ln.id ? ln.id : newLineId(),
        text: typeof ln.text === 'string' ? ln.text : '',
        ...(contentMode === 'tasks' ? { done: ln.done === true } : {}),
      }));
    } else if (body.trim()) {
      lines = body.split(/\n/).map((t) => ({
        id: newLineId(),
        text: t,
        ...(contentMode === 'tasks' ? { done: false } : {}),
      }));
      body = '';
    } else {
      lines = [{ id: newLineId(), text: '', ...(contentMode === 'tasks' ? { done: false } : {}) }];
    }
  }

  const reminderAt =
    typeof raw.reminderAt === 'string' && raw.reminderAt.length > 0 ? raw.reminderAt : undefined;
  const reminderRepeat = normalizeReminderRepeat(raw.reminderRepeat);

  return {
    id,
    title: typeof raw.title === 'string' ? raw.title : '',
    body,
    color: typeof raw.color === 'string' ? raw.color : '#fff9c4',
    ...(typeof raw.categoryId === 'string' && raw.categoryId.trim()
      ? { categoryId: raw.categoryId.trim() }
      : {}),
    ...(raw.pinned === true ? { pinned: true } : {}),
    ...(typeof raw.pinnedAt === 'string' && raw.pinnedAt.length > 0 ? { pinnedAt: raw.pinnedAt } : {}),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    instrument: normalizeInstrument(raw.instrument),
    contextSource: normalizeContextSource(raw.contextSource),
    contextSnapshot: normalizeHeatmapSnapshot(raw.contextSnapshot),
    ...(contentMode ? { contentMode, lines } : {}),
    ...(reminderAt ? { reminderAt } : {}),
    ...(reminderRepeat ? { reminderRepeat } : {}),
    ...(stickyEmbeds.length ? { stickyEmbeds } : {}),
    ...(stickyEmbeds.length === 1 ? { stickyEmbed: stickyEmbeds[0]!.payload } : {}),
  };
}

function normalizeJournalNoteListFolder(rawLenient: unknown): JournalNoteListFolder | null {
  if (!rawLenient || typeof rawLenient !== 'object') return null;
  const raw = rawLenient as Record<string, unknown>;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!id || !title) return null;
  const now = new Date().toISOString();
  return {
    id,
    title,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    ...(raw.pinned === true ? { pinned: true } : {}),
    ...(typeof raw.pinnedAt === 'string' && raw.pinnedAt.length > 0 ? { pinnedAt: raw.pinnedAt } : {}),
  };
}

function normalizeJournalNoteListLayout(raw: unknown): JournalNoteListLayoutEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: JournalNoteListLayoutEntry[] = [];
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    if (o.type === 'root_zone') {
      out.push({ type: 'root_zone' });
      continue;
    }
    const id = typeof o.id === 'string' ? o.id.trim() : '';
    if (!id) continue;
    if (o.type === 'folder') out.push({ type: 'folder', id });
    else if (o.type === 'note') out.push({ type: 'note', id });
  }
  return out;
}

function normalizeJournalNoteCategory(rawLenient: unknown): JournalNoteCategory | null {
  if (!rawLenient || typeof rawLenient !== 'object') return null;
  const raw = rawLenient as Record<string, unknown>;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!id || !title) return null;
  const now = new Date().toISOString();
  return {
    id,
    title,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  };
}

const KEY = '@invest_journal_v1';
const OPEN_TAB_KEY = '@invest_journal_open_tab_v1';

export async function setJournalOpenTabPreference(tab: 'notes' | 'board'): Promise<void> {
  await AsyncStorage.setItem(OPEN_TAB_KEY, tab);
}

export async function consumeJournalOpenTabPreference(): Promise<'notes' | 'board' | null> {
  const raw = await AsyncStorage.getItem(OPEN_TAB_KEY);
  if (raw !== 'notes' && raw !== 'board') return null;
  await AsyncStorage.removeItem(OPEN_TAB_KEY);
  return raw;
}

function newLineId(): string {
  return `ln-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeStickyBodyFontSize(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const n = Math.round(raw);
  if (n === 12 || n === 13 || n === 14 || n === 16 || n === 18 || n === 20) return n;
  return undefined;
}

function normalizeStickyBodyFontVariant(raw: unknown): StickyBodyFontVariant | undefined {
  if (raw === 'regular' || raw === 'bold' || raw === 'italic' || raw === 'boldItalic') return raw;
  return undefined;
}

function normalizeStickyBodyTextColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const n = normalizeHexColorLoose(raw);
  if (n === '#333333') return undefined;
  return n;
}

function normalizeStickyBodyFontFamily(raw: unknown): StickyBodyFontFamily | undefined {
  if (
    raw === 'system' ||
    raw === 'serif' ||
    raw === 'georgia' ||
    raw === 'palatino' ||
    raw === 'sans' ||
    raw === 'mono'
  ) {
    return raw;
  }
  return undefined;
}

function normalizeStickyEmbedItemsFromRaw(raw: Record<string, unknown>): StickyEmbedItem[] {
  const items: StickyEmbedItem[] = [];
  const arr = Array.isArray(raw.stickyEmbeds) ? raw.stickyEmbeds : [];
  for (const row of arr) {
    if (!row || typeof row !== 'object') continue;
    const o = row as Record<string, unknown>;
    const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : newLineId().replace('ln-', 'emb-');
    const cand = o.payload !== undefined && o.payload !== null ? o.payload : o;
    const payload = normalizeStickyEmbed(cand);
    if (payload) items.push({ id, payload });
  }
  const legacy = normalizeStickyEmbed(raw.stickyEmbed);
  if (legacy && items.length === 0) {
    items.push({ id: `emb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, payload: legacy });
  }
  return items;
}

function normalizeBoardTableBlock(raw: unknown): BoardTableBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id =
    typeof o.id === 'string' && o.id.trim() ? o.id.trim() : `bt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tb = normalizeTableSnap(o.table);
  if (!tb) return null;
  return {
    id,
    x: typeof o.x === 'number' ? o.x : 40,
    y: typeof o.y === 'number' ? o.y : 40,
    w: typeof o.w === 'number' ? o.w : 280,
    h: typeof o.h === 'number' ? o.h : 220,
    color: typeof o.color === 'string' && o.color.trim() ? o.color : '#e8f5e9',
    table: tb,
    ...(o.pinned === true ? { pinned: true as const } : {}),
  };
}

function normalizeBoardMathBlock(raw: unknown): BoardMathBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id =
    typeof o.id === 'string' && o.id.trim() ? o.id.trim() : `mb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const snapRaw = o.snapshot;
  if (!snapRaw || typeof snapRaw !== 'object') return null;
  const sr = snapRaw as Record<string, unknown>;
  const presetId = typeof sr.presetId === 'string' && sr.presetId.trim() ? sr.presetId.trim() : 'binom_eq';
  const fields: Record<string, string> = {};
  const fr = sr.fields;
  if (fr && typeof fr === 'object') {
    for (const [k, v] of Object.entries(fr as Record<string, unknown>)) {
      if (typeof v === 'string') fields[k] = v;
      else if (typeof v === 'number' && Number.isFinite(v)) fields[k] = String(v);
    }
  }
  const snapshot: ProbabilityCalculatorSnapshot = { presetId, fields };
  return {
    id,
    x: typeof o.x === 'number' ? o.x : 40,
    y: typeof o.y === 'number' ? o.y : 40,
    w: typeof o.w === 'number' ? o.w : 280,
    h: typeof o.h === 'number' ? o.h : 260,
    color: typeof o.color === 'string' && o.color.trim() ? o.color : '#e3f2fd',
    snapshot,
    ...(o.pinned === true ? { pinned: true as const } : {}),
  };
}

function normalizeStickyDocument(raw: unknown): JournalStickyDocument | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const uri = typeof o.uri === 'string' && o.uri.startsWith('file') ? o.uri : undefined;
  if (!uri) return undefined;
  const fileName =
    typeof o.fileName === 'string' && o.fileName.trim() ? o.fileName.trim() : uri.split('/').pop() || 'document';
  const lower = fileName.toLowerCase();
  const formatGuess: JournalStickyDocument['format'] = lower.endsWith('.pdf') ? 'pdf' : 'word';
  const format: JournalStickyDocument['format'] =
    o.format === 'pdf' || o.format === 'word' ? o.format : formatGuess;
  const addedAt = typeof o.addedAt === 'string' && o.addedAt.length > 0 ? o.addedAt : new Date().toISOString();
  return { uri, fileName, format, addedAt };
}

function normalizeBoardCard(raw: Record<string, unknown>): BoardCard {
  const idRaw =
    typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const stickyEmbeds = normalizeStickyEmbedItemsFromRaw(raw);
  const photoFrameOnly = raw.photoFrameOnly === true;

  const legacyText = typeof raw.text === 'string' ? raw.text.trim() : '';
  let title = typeof raw.title === 'string' ? raw.title : '';
  let description = typeof raw.description === 'string' ? raw.description : '';
  if (!title.trim() && !description.trim() && legacyText) {
    const nl = legacyText.indexOf('\n');
    if (nl >= 0) {
      title = legacyText.slice(0, nl).trim() || 'Стикер';
      description = legacyText.slice(nl + 1).trim();
    } else {
      title = legacyText.slice(0, 72).trim() || 'Стикер';
      description = legacyText.length > 72 ? legacyText.slice(72).trim() : '';
    }
  }
  if (stickyEmbeds.length > 0) {
    const first = stickyEmbeds[0]!.payload;
    if (!title.trim() && !(photoFrameOnly && first.kind === 'image')) {
      title = 'Стикер';
    }
  } else if (!title.trim()) {
    title = 'Стикер';
  }

  const modeRaw = raw.contentMode;
  const contentMode: StickyContentMode =
    modeRaw === 'numbered' || modeRaw === 'tasks'
      ? modeRaw
      : modeRaw === 'document'
        ? 'document'
        : 'text';

  const stickyDocumentNorm = normalizeStickyDocument(raw.stickyDocument);

  let lines: StickyLine[] | undefined;
  if (contentMode !== 'text' && contentMode !== 'document') {
    const arr = Array.isArray(raw.lines) ? raw.lines : [];
    if (arr.length > 0) {
      lines = arr.map((ln: Record<string, unknown>) => ({
        id: typeof ln.id === 'string' && ln.id ? ln.id : newLineId(),
        text: typeof ln.text === 'string' ? ln.text : '',
        ...(contentMode === 'tasks' ? { done: ln.done === true } : {}),
      }));
    } else if (description.trim()) {
      lines = description.split(/\n/).map((t) => ({
        id: newLineId(),
        text: t,
        ...(contentMode === 'tasks' ? { done: false } : {}),
      }));
    } else {
      lines = [{ id: newLineId(), text: '', ...(contentMode === 'tasks' ? { done: false } : {}) }];
    }
  }

  const fs = normalizeStickyBodyFontSize(raw.stickyBodyFontSizePx);
  const fv = normalizeStickyBodyFontVariant(raw.stickyBodyFontVariant);
  const ff = normalizeStickyBodyFontFamily(raw.stickyBodyFontFamily);
  const tc = normalizeStickyBodyTextColor(raw.stickyBodyTextColor);
  const defaultW = stickyEmbeds.length > 0 ? 280 : contentMode === 'document' ? 200 : 168;
  const defaultH = stickyEmbeds.length > 0 ? 148 : contentMode === 'document' ? 148 : 120;

  const folderItemsRaw = Array.isArray(raw.folderItems) ? raw.folderItems : [];
  const folderItemsNorm: BoardCard[] | undefined =
    raw.isFolder === true
      ? folderItemsRaw.map((fi) => {
          const c = normalizeBoardCard(fi as Record<string, unknown>);
          const { isFolder: _fold, folderItems: _fi, ...rest } = c;
          return rest as BoardCard;
        })
      : undefined;

  const isFolderCard = folderItemsNorm != null;
  const folderW = typeof raw.w === 'number' ? raw.w : 200;
  const folderH = typeof raw.h === 'number' ? raw.h : 172;

  let folderEmbedExtras: Partial<BoardCard> = {};
  if (!isFolderCard) {
    const fek = raw.folderEmbedKind;
    if (fek === 'xyChart' && raw.folderXyChart && typeof raw.folderXyChart === 'object') {
      const ch = normalizeBoardXYChart(raw.folderXyChart as Record<string, unknown>);
      if (ch) folderEmbedExtras = { folderEmbedKind: 'xyChart', folderXyChart: { ...ch, x: 0, y: 0 } };
    } else if (fek === 'mathBlock' && raw.folderMathBlock) {
      const mb = normalizeBoardMathBlock(raw.folderMathBlock);
      if (mb) folderEmbedExtras = { folderEmbedKind: 'mathBlock', folderMathBlock: { ...mb, x: 0, y: 0 } };
    } else if (fek === 'boardTable' && raw.folderBoardTable) {
      const tb = normalizeBoardTableBlock(raw.folderBoardTable);
      if (tb) folderEmbedExtras = { folderEmbedKind: 'boardTable', folderBoardTable: { ...tb, x: 0, y: 0 } };
    }
  }

  return {
    id: idRaw,
    title: isFolderCard ? title.trim() || `Папка (${folderItemsNorm!.length})` : title,
    description: contentMode === 'text' ? description : '',
    contentMode: contentMode === 'text' ? undefined : contentMode,
    lines,
    ...(contentMode === 'document' && stickyDocumentNorm ? { stickyDocument: stickyDocumentNorm } : {}),
    x: typeof raw.x === 'number' ? raw.x : 0,
    y: typeof raw.y === 'number' ? raw.y : 0,
    w: isFolderCard ? folderW : typeof raw.w === 'number' ? raw.w : defaultW,
    h: isFolderCard ? folderH : typeof raw.h === 'number' ? raw.h : defaultH,
    color: typeof raw.color === 'string' ? raw.color : '#fff9c4',
    pinned: raw.pinned === true,
    sourceNoteId: typeof raw.sourceNoteId === 'string' ? raw.sourceNoteId : undefined,
    instrument: normalizeInstrument(raw.instrument),
    contextSource: normalizeContextSource(raw.contextSource),
    contextSnapshot: normalizeHeatmapSnapshot(raw.contextSnapshot),
    ...(stickyEmbeds.length ? { stickyEmbeds } : {}),
    ...(stickyEmbeds.length === 1 ? { stickyEmbed: stickyEmbeds[0]!.payload } : {}),
    ...(photoFrameOnly &&
    stickyEmbeds.length === 1 &&
    stickyEmbeds[0]!.payload.kind === 'image'
      ? { photoFrameOnly: true }
      : {}),
    ...(fs != null ? { stickyBodyFontSizePx: fs } : {}),
    ...(fv != null ? { stickyBodyFontVariant: fv } : {}),
    ...(ff != null ? { stickyBodyFontFamily: ff } : {}),
    ...(tc != null ? { stickyBodyTextColor: tc } : {}),
    ...(isFolderCard
      ? { isFolder: true as const, folderItems: folderItemsNorm! }
      : {}),
    ...folderEmbedExtras,
  };
}

function normalizeReminderRepeat(raw: unknown): JournalEventRepeat | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const k = o.kind;
  if (k === 'once') return { kind: 'once' };
  if (k === 'daily') {
    const skipRaw = o.skipWeekdays;
    if (Array.isArray(skipRaw) && skipRaw.length > 0) {
      const days = skipRaw.filter((x): x is number => typeof x === 'number' && x >= 1 && x <= 7);
      const norm = normalizeWeekdayList(days);
      if (norm.length > 0) return { kind: 'daily', skipWeekdays: norm };
    }
    return { kind: 'daily' };
  }
  if (k === 'weekly' && Array.isArray(o.weekdays)) {
    const days = o.weekdays.filter((x): x is number => typeof x === 'number' && x >= 1 && x <= 7);
    if (days.length) return { kind: 'weekly', weekdays: normalizeWeekdayList(days) };
  }
  return undefined;
}

function normalizeBoardEvent(raw: unknown): BoardEvent {
  const r = raw as Record<string, unknown>;
  const id =
    typeof r.id === 'string' && r.id.length > 0 ? r.id : `ev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const title = typeof r.title === 'string' ? r.title : '';
  const at = typeof r.at === 'string' ? r.at : new Date().toISOString();
  const repeat = normalizeReminderRepeat(r.repeat);
  const xyChartId =
    typeof r.xyChartId === 'string' && r.xyChartId.length > 0 ? r.xyChartId : undefined;
  const embedRaw = r.stickyEmbedTarget;
  const stickyEmbedTarget: StickyEmbedKind | undefined =
    embedRaw === 'chart' ||
    embedRaw === 'orderbook' ||
    embedRaw === 'table' ||
    embedRaw === 'image' ||
    embedRaw === 'probability'
      ? embedRaw
      : undefined;
  const stickyEmbedItemId =
    typeof r.stickyEmbedItemId === 'string' && r.stickyEmbedItemId.trim() ? r.stickyEmbedItemId.trim() : undefined;
  const boardWidgetId =
    typeof r.boardWidgetId === 'string' && r.boardWidgetId.length > 0 ? r.boardWidgetId : undefined;
  const calendarDone = r.calendarDone === true;
  return {
    id,
    title,
    at,
    ...(boardWidgetId ? { boardWidgetId } : {}),
    ...(calendarDone ? { calendarDone: true } : {}),
    ...(typeof r.cardId === 'string' && r.cardId.length > 0 ? { cardId: r.cardId } : {}),
    ...(typeof r.noteId === 'string' && r.noteId.length > 0 ? { noteId: r.noteId } : {}),
    ...(xyChartId ? { xyChartId } : {}),
    ...(stickyEmbedTarget ? { stickyEmbedTarget } : {}),
    ...(stickyEmbedItemId ? { stickyEmbedItemId } : {}),
    ...(repeat ? { repeat } : {}),
  };
}

const XY_SERIES_DEFAULT_COLORS = ['#1976d2', '#c62828', '#2e7d32', '#f57c00', '#6a1b9a', '#00838f'];

function normalizeBoardXYPointsArray(ptsRaw: unknown): BoardXYChartPoint[] {
  const arr = Array.isArray(ptsRaw) ? ptsRaw : [];
  const points: BoardXYChartPoint[] = [];
  for (const p of arr) {
    if (!p || typeof p !== 'object') continue;
    const o = p as Record<string, unknown>;
    const px = typeof o.x === 'number' ? o.x : NaN;
    const py = typeof o.y === 'number' ? o.y : NaN;
    if (Number.isFinite(px) && Number.isFinite(py)) points.push({ x: px, y: py });
  }
  if (points.length < 2) {
    points.length = 0;
    points.push({ x: 0, y: 0 }, { x: 1, y: 1 });
  }
  return points;
}

function normalizeBoardCandlesArray(raw: unknown): BoardChartCandle[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: BoardChartCandle[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const op = typeof o.o === 'number' && Number.isFinite(o.o) ? o.o : NaN;
    const hp = typeof o.h === 'number' && Number.isFinite(o.h) ? o.h : NaN;
    const lp = typeof o.l === 'number' && Number.isFinite(o.l) ? o.l : NaN;
    const cp = typeof o.c === 'number' && Number.isFinite(o.c) ? o.c : NaN;
    if (![op, hp, lp, cp].every(Number.isFinite)) continue;
    const label = typeof o.label === 'string' && o.label.trim() ? o.label.trim() : undefined;
    out.push({ o: op, h: hp, l: lp, c: cp, ...(label ? { label } : {}) });
  }
  return out.length ? out : undefined;
}

function normalizeBoardPieSegmentsArray(raw: unknown): BoardChartPieSegment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: BoardChartPieSegment[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const label = typeof o.label === 'string' ? o.label : `Сегмент ${i + 1}`;
    const value = typeof o.value === 'number' && Number.isFinite(o.value) ? o.value : 0;
    const color =
      typeof o.color === 'string' && o.color.length > 0 ? o.color : XY_SERIES_DEFAULT_COLORS[i % XY_SERIES_DEFAULT_COLORS.length];
    out.push({ label, value, color });
  }
  return out.length ? out : undefined;
}

function normalizeBoardXYChart(raw: Record<string, unknown>): BoardXYChart | null {
  const id =
    typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `xy-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const title = typeof raw.title === 'string' ? raw.title : 'График';
  const description = typeof raw.description === 'string' ? raw.description : '';
  const xAxisLabel = typeof raw.xAxisLabel === 'string' ? raw.xAxisLabel : 'X';
  const yAxisLabel = typeof raw.yAxisLabel === 'string' ? raw.yAxisLabel : 'Y';
  const strokeColorLegacy = typeof raw.strokeColor === 'string' && raw.strokeColor ? raw.strokeColor : '#1976d2';
  const x = typeof raw.x === 'number' && Number.isFinite(raw.x) ? raw.x : 40;
  const y = typeof raw.y === 'number' && Number.isFinite(raw.y) ? raw.y : 40;
  const w = typeof raw.w === 'number' && Number.isFinite(raw.w) && raw.w > 0 ? raw.w : 280;
  const h = typeof raw.h === 'number' && Number.isFinite(raw.h) && raw.h > 0 ? raw.h : 180;

  const seriesRaw = Array.isArray(raw.series) ? raw.series : [];
  const series: BoardXYChartSeries[] = [];
  for (let i = 0; i < seriesRaw.length; i++) {
    const item = seriesRaw[i];
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const sid = typeof o.id === 'string' && o.id.length > 0 ? o.id : `s-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
    const label = typeof o.label === 'string' ? o.label : `Серия ${i + 1}`;
    const sc =
      typeof o.strokeColor === 'string' && o.strokeColor.length > 0 ? o.strokeColor : XY_SERIES_DEFAULT_COLORS[i % XY_SERIES_DEFAULT_COLORS.length];
    const pts = normalizeBoardXYPointsArray(o.points);
    const branchOrigin = o.branchOrigin === true;
    series.push({
      id: sid,
      label,
      strokeColor: sc,
      points: pts,
      ...(branchOrigin ? { branchOrigin: true as const } : {}),
    });
  }

  if (series.length === 0) {
    const points = normalizeBoardXYPointsArray(raw.points);
    series.push({
      id: 's0',
      label: 'Серия 1',
      strokeColor: strokeColorLegacy,
      points,
    });
  }

  const points = series[0].points;
  const strokeColor = series[0].strokeColor;

  const kindRaw = raw.kind;
  const kind: BoardChartKind | undefined =
    kindRaw === 'line' || kindRaw === 'candle' || kindRaw === 'pie' ? kindRaw : undefined;
  const candles = normalizeBoardCandlesArray(raw.candles);
  const pieSegments = normalizeBoardPieSegmentsArray(raw.pieSegments);

  return {
    id,
    title,
    description,
    xAxisLabel,
    yAxisLabel,
    points,
    x,
    y,
    w,
    h,
    strokeColor,
    series,
    ...(kind ? { kind } : {}),
    ...(candles ? { candles } : {}),
    ...(pieSegments ? { pieSegments } : {}),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    ...(raw.pinned === true ? { pinned: true as const } : {}),
  };
}

function normalizeBoardCanvasBackgroundId(raw: unknown): BoardCanvasBackgroundId | undefined {
  if (typeof raw !== 'string') return undefined;
  return BOARD_CANVAS_BACKGROUND_OPTIONS.some((o) => o.id === raw) ? (raw as BoardCanvasBackgroundId) : undefined;
}

function normalizeEdgeEndpointKind(raw: unknown): import('./journalTypes').BoardEdgeEndpointKind | undefined {
  if (raw === 'card' || raw === 'xyChart' || raw === 'mathBlock' || raw === 'boardTable') return raw;
  return undefined;
}

function normalizeEdgeRaw(raw: unknown): BoardEdge | null {
  const r = raw as Record<string, unknown>;
  const fromId = typeof r.fromId === 'string' ? r.fromId : '';
  const toId = typeof r.toId === 'string' ? r.toId : '';
  if (!fromId || !toId) return null;
  const id =
    typeof r.id === 'string' && r.id.length > 0 ? r.id : `e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fromKind = normalizeEdgeEndpointKind(r.fromKind);
  const toKind = normalizeEdgeEndpointKind(r.toKind);
  return {
    id,
    fromId,
    toId,
    ...(fromKind ? { fromKind } : {}),
    ...(toKind ? { toKind } : {}),
  };
}

function normalizeBoardDrawingPoint(raw: unknown): { x: number; y: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const x = typeof o.x === 'number' && Number.isFinite(o.x) ? o.x : NaN;
  const y = typeof o.y === 'number' && Number.isFinite(o.y) ? o.y : NaN;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

function normalizeBoardDrawingStroke(raw: unknown): BoardDrawingStroke | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === 'string' && o.id.length > 0 ? o.id : '';
  if (!id) return null;
  const toolRaw = o.tool;
  const tool = toolRaw === 'eraser' ? 'eraser' : 'pen';
  const color =
    typeof o.color === 'string' && o.color.trim() ? normalizeHexColorLoose(o.color.trim()) ?? '#2563eb' : '#2563eb';
  const width =
    typeof o.width === 'number' && Number.isFinite(o.width) && o.width > 0 ? Math.min(64, Math.max(0.5, o.width)) : 3;
  const ptsRaw = Array.isArray(o.points) ? o.points : [];
  const points = ptsRaw.map(normalizeBoardDrawingPoint).filter((p): p is { x: number; y: number } => p != null);
  if (points.length < 1) return null;
  return { id, tool, color, width, points };
}

const BOARD_WIDGET_KINDS: BoardWidgetKind[] = [
  'portfolio_balance',
  'calculator',
  'quote_spark',
  'news_headlines',
  'weather',
  'watchlist',
  'clock',
  'economic_calendar',
];

function normalizeBoardClockVariant(raw: unknown): BoardClockVariant | undefined {
  if (raw === 'time' || raw === 'time_date' || raw === 'time_seconds') return raw;
  return undefined;
}

function normalizeBoardClockLook(raw: unknown): BoardClockLook | undefined {
  if (
    raw === 'standard' ||
    raw === 'soft_inset' ||
    raw === 'framed' ||
    raw === 'split' ||
    raw === 'neon'
  ) {
    return raw;
  }
  return undefined;
}

function normalizeBoardWidgetKind(raw: unknown): BoardWidgetKind | null {
  if (typeof raw !== 'string') return null;
  return (BOARD_WIDGET_KINDS as readonly string[]).includes(raw) ? (raw as BoardWidgetKind) : null;
}

function normalizeBoardQuoteView(raw: unknown): BoardQuoteViewMode | undefined {
  if (raw === 'chart' || raw === 'orderbook' || raw === 'candle') return raw;
  return undefined;
}

function normalizeBoardWeatherPlace(raw: unknown): BoardWeatherPlace | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const label = typeof p.label === 'string' ? p.label.trim() : '';
  if (!label) return null;
  const geo = p.geo === true;
  const lat = typeof p.lat === 'number' && Number.isFinite(p.lat) ? p.lat : undefined;
  const lon = typeof p.lon === 'number' && Number.isFinite(p.lon) ? p.lon : undefined;
  return { label, ...(geo ? { geo: true } : {}), ...(lat != null ? { lat } : {}), ...(lon != null ? { lon } : {}) };
}

function normalizeBoardWidgetInstrumentRef(raw: unknown): JournalInstrumentRef | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const market = parseMarket(o.market);
  const symbol = typeof o.symbol === 'string' ? o.symbol.trim() : '';
  if (!market || !symbol) return undefined;
  const displaySymbol = typeof o.displaySymbol === 'string' ? o.displaySymbol : undefined;
  const name = typeof o.name === 'string' ? o.name : undefined;
  return {
    market,
    symbol,
    ...(displaySymbol ? { displaySymbol } : {}),
    ...(name ? { name } : {}),
  };
}

function normalizeBoardWidgetConfig(raw: unknown): BoardWidgetConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const symbol = typeof o.symbol === 'string' ? o.symbol : undefined;
  const city = typeof o.city === 'string' ? o.city : undefined;
  const label = typeof o.label === 'string' ? o.label : undefined;
  const calcDisplay = typeof o.calcDisplay === 'string' ? o.calcDisplay : undefined;
  const quoteView = normalizeBoardQuoteView(o.quoteView);
  const instrument = normalizeBoardWidgetInstrumentRef(o.instrument);
  const weatherPlacesRaw = Array.isArray(o.weatherPlaces) ? o.weatherPlaces : [];
  const weatherPlaces = weatherPlacesRaw.map(normalizeBoardWeatherPlace).filter((x): x is BoardWeatherPlace => x != null);
  const weatherPlaceIndex =
    typeof o.weatherPlaceIndex === 'number' && Number.isFinite(o.weatherPlaceIndex)
      ? Math.max(0, Math.floor(o.weatherPlaceIndex))
      : undefined;
  const clockVariant = normalizeBoardClockVariant(o.clockVariant);
  const clockLook = normalizeBoardClockLook(o.clockLook);
  const out: BoardWidgetConfig = {};
  if (symbol !== undefined) out.symbol = symbol;
  if (city !== undefined) out.city = city;
  if (label !== undefined) out.label = label;
  if (calcDisplay !== undefined) out.calcDisplay = calcDisplay;
  if (weatherPlaces.length > 0) out.weatherPlaces = weatherPlaces;
  if (weatherPlaceIndex !== undefined) out.weatherPlaceIndex = weatherPlaceIndex;
  if (instrument) out.instrument = instrument;
  if (quoteView !== undefined) out.quoteView = quoteView;
  if (clockVariant !== undefined) out.clockVariant = clockVariant;
  if (clockLook !== undefined) out.clockLook = clockLook;
  /** Миграция: только `city` → один слот города */
  if (weatherPlaces.length === 0 && city !== undefined && city.trim()) {
    out.weatherPlaces = [{ label: city.trim() }];
    out.weatherPlaceIndex = 0;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeBoardWidget(raw: unknown): BoardWidget | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === 'string' && o.id.length > 0 ? o.id : '';
  const kind = normalizeBoardWidgetKind(o.kind);
  if (!id || !kind) return null;
  const x = typeof o.x === 'number' && Number.isFinite(o.x) ? o.x : 0;
  const y = typeof o.y === 'number' && Number.isFinite(o.y) ? o.y : 0;
  const w = typeof o.w === 'number' && Number.isFinite(o.w) && o.w > 0 ? Math.min(640, Math.max(80, o.w)) : 178;
  const h = typeof o.h === 'number' && Number.isFinite(o.h) && o.h > 0 ? Math.min(480, Math.max(72, o.h)) : 120;
  const pinned = o.pinned === true;
  const config = normalizeBoardWidgetConfig(o.config);
  return {
    id,
    kind,
    x,
    y,
    w,
    h,
    ...(pinned ? { pinned: true } : {}),
    ...(config ? { config } : {}),
  };
}

function normalizeBoardRecord(rawLenient: unknown): BoardRecord | null {
  const raw = rawLenient as Record<string, unknown>;
  const id =
    typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `b-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const cardsRaw = Array.isArray(raw.cards) ? raw.cards : [];
  const edgesRaw = Array.isArray(raw.edges) ? raw.edges : [];
  const cards = cardsRaw.map((c) => normalizeBoardCard(c as Record<string, unknown>));
  const edges = edgesRaw.map(normalizeEdgeRaw).filter((e): e is BoardEdge => e != null);
  const xyChartsRaw = Array.isArray(raw.xyCharts) ? raw.xyCharts : [];
  const xyCharts = xyChartsRaw
    .map((c) => normalizeBoardXYChart(c as Record<string, unknown>))
    .filter((c): c is BoardXYChart => c != null);
  const mathBlocksRaw = Array.isArray(raw.mathBlocks) ? raw.mathBlocks : [];
  const mathBlocks = mathBlocksRaw
    .map((m) => normalizeBoardMathBlock(m))
    .filter((m): m is BoardMathBlock => m != null);
  const boardTablesRaw = Array.isArray(raw.boardTables) ? raw.boardTables : [];
  const boardTables = boardTablesRaw
    .map((t) => normalizeBoardTableBlock(t))
    .filter((t): t is BoardTableBlock => t != null);
  const boardWidgetsRaw = Array.isArray(raw.boardWidgets) ? raw.boardWidgets : [];
  const boardWidgets = boardWidgetsRaw
    .map((w) => normalizeBoardWidget(w))
    .filter((w): w is BoardWidget => w != null);
  const canvasBackgroundId = normalizeBoardCanvasBackgroundId(raw.canvasBackgroundId);
  const drawingsRaw = Array.isArray(raw.boardDrawings) ? raw.boardDrawings : [];
  const boardDrawings = drawingsRaw
    .map(normalizeBoardDrawingStroke)
    .filter((s): s is BoardDrawingStroke => s != null && s.tool === 'pen');
  const rawBaseWidth = typeof raw.baseWidth === 'number' ? raw.baseWidth : Number(raw.baseWidth);
  const rawBaseHeight = typeof raw.baseHeight === 'number' ? raw.baseHeight : Number(raw.baseHeight);
  const baseWidth = Number.isFinite(rawBaseWidth) ? Math.min(1800, Math.max(600, Math.round(rawBaseWidth))) : undefined;
  const baseHeight = Number.isFinite(rawBaseHeight) ? Math.min(1600, Math.max(480, Math.round(rawBaseHeight))) : undefined;
  const disableSimplifiedToggle = raw.disableSimplifiedToggle === true;
  return {
    id,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Доска',
    cards,
    edges,
    xyCharts,
    mathBlocks,
    boardTables,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    ...(canvasBackgroundId ? { canvasBackgroundId } : {}),
    ...(boardWidgets.length > 0 ? { boardWidgets } : {}),
    ...(boardDrawings.length > 0 ? { boardDrawings } : {}),
    ...(baseWidth != null ? { baseWidth } : {}),
    ...(baseHeight != null ? { baseHeight } : {}),
    ...(disableSimplifiedToggle ? { disableSimplifiedToggle: true } : {}),
  };
}

function migrateV1ToV2(v1: JournalPersistV1): JournalPersistV2 {
  const now = new Date().toISOString();
  const id = `b-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const notesRaw = Array.isArray(v1.notes) ? v1.notes : [];
  const eventsRaw = Array.isArray(v1.events) ? v1.events : [];
  const cardsRaw = Array.isArray(v1.cards) ? v1.cards : [];
  const edgesRaw = Array.isArray(v1.edges) ? v1.edges : [];
  const migratedNotes = notesRaw.map((n) => normalizeJournalNote(n));
  return {
    version: 2,
    notes: migratedNotes,
    noteCategories: [],
    noteListFolders: [],
    noteListLayout: buildInitialNoteListLayout(migratedNotes),
    events: eventsRaw.map((e) => normalizeBoardEvent(e)),
    boards: [
      {
        id,
        title: 'Доска',
        cards: cardsRaw.map((c) => normalizeBoardCard(c as Record<string, unknown>)),
        edges: edgesRaw.map(normalizeEdgeRaw).filter((e): e is BoardEdge => e != null),
        xyCharts: [],
        mathBlocks: [],
        boardTables: [],
        boardWidgets: [],
        createdAt: now,
        updatedAt: now,
      },
    ],
    activeBoardId: id,
    archivedBoards: [],
  };
}

function normalizeJournalPersistV2(p: Record<string, unknown>): JournalPersistV2 {
  const notesRaw = Array.isArray(p.notes) ? p.notes : [];
  const categoriesRaw = Array.isArray(p.noteCategories) ? p.noteCategories : [];
  const eventsRaw = Array.isArray(p.events) ? p.events : [];
  const boardsRaw = Array.isArray(p.boards) ? p.boards : [];
  const archivedRaw = Array.isArray(p.archivedBoards) ? p.archivedBoards : [];
  const boards = boardsRaw.map(normalizeBoardRecord).filter((b): b is BoardRecord => b != null);
  const archivedBoards = archivedRaw.map(normalizeBoardRecord).filter((b): b is BoardRecord => b != null);
  if (boards.length === 0) return emptyJournal();
  let activeBoardId = typeof p.activeBoardId === 'string' && p.activeBoardId ? p.activeBoardId : boards[0].id;
  if (!boards.some((b) => b.id === activeBoardId)) activeBoardId = boards[0].id;
  const foldersRaw = Array.isArray(p.noteListFolders) ? p.noteListFolders : [];
  const noteListFolders = foldersRaw
    .map((f) => normalizeJournalNoteListFolder(f))
    .filter((f): f is JournalNoteListFolder => f != null);
  let noteListLayout = normalizeJournalNoteListLayout(p.noteListLayout);
  const normalizedNotes = notesRaw.map((n) => normalizeJournalNote(n));
  if (noteListLayout.length === 0 && normalizedNotes.length > 0) {
    noteListLayout = buildInitialNoteListLayout(normalizedNotes);
  } else if (noteListLayout.length > 0) {
    noteListLayout = reconcileNoteListLayout(
      noteListLayout,
      normalizedNotes,
      noteListFolders.map((f) => f.id)
    );
  }
  return {
    version: 2,
    notes: normalizedNotes,
    noteCategories: categoriesRaw
      .map((c) => normalizeJournalNoteCategory(c))
      .filter((c): c is JournalNoteCategory => c != null),
    noteListFolders,
    noteListLayout,
    events: eventsRaw.map((e) => normalizeBoardEvent(e)),
    boards,
    activeBoardId,
    archivedBoards,
  };
}

export async function loadJournal(): Promise<JournalPersistV2> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return emptyJournal();
    const p = JSON.parse(raw) as Record<string, unknown>;
    if (p.version === 2) {
      return normalizeJournalPersistV2(p);
    }
    if (p.version === 1) {
      const v1 = p as JournalPersistV1;
      return migrateV1ToV2({
        version: 1,
        notes: Array.isArray(v1.notes) ? v1.notes : [],
        cards: Array.isArray(v1.cards) ? v1.cards : [],
        edges: Array.isArray(v1.edges) ? v1.edges : [],
        events: Array.isArray(v1.events) ? v1.events : [],
      });
    }
    return emptyJournal();
  } catch {
    return emptyJournal();
  }
}

export async function saveJournal(data: JournalPersistV2): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(data));
}

/** Разбор JSON резервной копии / импорта (та же логика, что и при загрузке из AsyncStorage). */
export function parseJournalPersistJson(raw: string): JournalPersistV2 | null {
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    if (p.version === 2) {
      return normalizeJournalPersistV2(p);
    }
    if (p.version === 1) {
      const v1 = p as JournalPersistV1;
      return migrateV1ToV2({
        version: 1,
        notes: Array.isArray(v1.notes) ? v1.notes : [],
        cards: Array.isArray(v1.cards) ? v1.cards : [],
        edges: Array.isArray(v1.edges) ? v1.edges : [],
        events: Array.isArray(v1.events) ? v1.events : [],
      });
    }
    return null;
  } catch {
    return null;
  }
}
