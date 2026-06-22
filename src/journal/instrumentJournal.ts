import type { Candle, Market } from '../types';
import type { OrderBookSnapshot } from '../services/instrumentOrderBook';
import type {
  BoardCard,
  JournalChartDisplayMode,
  JournalChartSnapshot,
  JournalHeatmapSnapshot,
  JournalImageSnapshot,
  JournalInstrumentRef,
  JournalNote,
  JournalTableSnapshot,
  StickyEmbedPayload,
} from './journalTypes';
import { STICKY_PALETTE } from './journalTypes';

export function newJournalId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function buildHeatmapNoteBody(snapshot: JournalHeatmapSnapshot, name?: string): string {
  const pct = `${snapshot.changePct >= 0 ? '+' : ''}${snapshot.changePct.toFixed(2)}%`;
  const parts: string[] = [
    `Карта: ${snapshot.heatmapTitle}`,
    `Изменение на момент заметки: ${pct}`,
  ];
  if (snapshot.price != null && Number.isFinite(snapshot.price)) {
    parts.push(`Цена (снимок): ${snapshot.price}`);
  }
  if (name) parts.push(`Инструмент: ${name}`);
  parts.push('', '—', '');
  return parts.join('\n');
}

export function createJournalNoteFromHeatmap(input: {
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
  heatmapTitle: string;
  changePct: number;
  price?: number;
  noteIndex: number;
}): JournalNote {
  const now = new Date().toISOString();
  const snapshot: JournalHeatmapSnapshot = {
    source: 'heatmap',
    heatmapTitle: input.heatmapTitle,
    changePct: input.changePct,
    capturedAt: now,
    ...(input.price != null && Number.isFinite(input.price) ? { price: input.price } : {}),
  };
  const instrument: JournalInstrumentRef = {
    market: input.market,
    symbol: input.symbol,
    displaySymbol: input.displaySymbol,
    name: input.name,
  };
  return {
    id: newJournalId('n'),
    title: `${input.displaySymbol} — ${input.name}`,
    body: buildHeatmapNoteBody(snapshot, input.name),
    color: STICKY_PALETTE[input.noteIndex % STICKY_PALETTE.length],
    createdAt: now,
    updatedAt: now,
    instrument,
    contextSource: 'heatmap',
    contextSnapshot: snapshot,
  };
}

function buildCatalogNoteBody(input: {
  sourceLabel: string;
  name: string;
  displaySymbol: string;
  changePct?: number;
  price?: number;
}): string {
  const parts: string[] = [
    `Источник: ${input.sourceLabel}`,
    `Инструмент: ${input.name} (${input.displaySymbol})`,
  ];
  if (input.changePct != null && Number.isFinite(input.changePct)) {
    parts.push(`Изменение: ${input.changePct >= 0 ? '+' : ''}${input.changePct.toFixed(2)}%`);
  }
  if (input.price != null && Number.isFinite(input.price)) {
    parts.push(`Цена (снимок): ${input.price}`);
  }
  parts.push('', '—', '');
  return parts.join('\n');
}

export function createJournalNoteFromCatalog(input: {
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
  sourceLabel: string;
  changePct?: number;
  price?: number;
  noteIndex: number;
}): JournalNote {
  const now = new Date().toISOString();
  const body = buildCatalogNoteBody({
    sourceLabel: input.sourceLabel,
    name: input.name,
    displaySymbol: input.displaySymbol,
    changePct: input.changePct,
    price: input.price,
  });
  const instrument: JournalInstrumentRef = {
    market: input.market,
    symbol: input.symbol,
    displaySymbol: input.displaySymbol,
    name: input.name,
  };
  return {
    id: newJournalId('n'),
    title: `${input.displaySymbol} — ${input.name}`,
    body,
    color: STICKY_PALETTE[input.noteIndex % STICKY_PALETTE.length],
    createdAt: now,
    updatedAt: now,
    instrument,
    contextSource: 'manual',
  };
}

export function createBoardCardFromCatalog(input: {
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
  sourceLabel: string;
  changePct?: number;
  price?: number;
  cardIndex: number;
}): BoardCard {
  const body = buildCatalogNoteBody({
    sourceLabel: input.sourceLabel,
    name: input.name,
    displaySymbol: input.displaySymbol,
    changePct: input.changePct,
    price: input.price,
  });
  const instrument: JournalInstrumentRef = {
    market: input.market,
    symbol: input.symbol,
    displaySymbol: input.displaySymbol,
    name: input.name,
  };
  return {
    id: newJournalId('c'),
    title: input.displaySymbol,
    description: body,
    x: 40 + (input.cardIndex % 6) * 30,
    y: 56 + (input.cardIndex % 7) * 32,
    w: 168,
    h: 140,
    color: STICKY_PALETTE[input.cardIndex % STICKY_PALETTE.length],
    instrument,
    contextSource: 'manual',
  };
}

/** Заметка/стикер из произвольного текста (стратегия, рекомендация, подсказка анализа). */
/** Заметка после исполнения рыночной сделки (из экрана заявки). */
export function createJournalNoteFromTradeFill(input: {
  side: 'buy' | 'sell';
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
  quantity: number;
  executedPrice: number;
  settlement: 'RUB' | 'USD';
  noteIndex: number;
}): JournalNote {
  const now = new Date().toISOString();
  const ccy = input.settlement === 'RUB' ? '₽' : '$';
  const dec = input.settlement === 'RUB' ? 2 : 4;
  const body = [
    `${input.side === 'buy' ? 'Покупка' : 'Продажа'} · ${input.quantity} шт. по ${input.executedPrice.toFixed(dec)} ${ccy}`,
    '',
    `Инструмент: ${input.name}`,
  ].join('\n');
  return {
    id: newJournalId('n'),
    title: `${input.displaySymbol} · сделка`,
    body,
    color: STICKY_PALETTE[input.noteIndex % STICKY_PALETTE.length],
    createdAt: now,
    updatedAt: now,
    instrument: {
      market: input.market,
      symbol: input.symbol,
      displaySymbol: input.displaySymbol,
      name: input.name,
    },
    contextSource: 'manual',
  };
}

export function createJournalNoteFromFreeText(input: {
  title: string;
  body: string;
  sourceLabel: string;
  noteIndex: number;
}): JournalNote {
  const now = new Date().toISOString();
  const fullBody = [`Источник: ${input.sourceLabel}`, '', input.body].join('\n');
  return {
    id: newJournalId('n'),
    title: input.title,
    body: fullBody,
    color: STICKY_PALETTE[input.noteIndex % STICKY_PALETTE.length],
    createdAt: now,
    updatedAt: now,
    contextSource: 'manual',
  };
}

export function createBoardCardFromFreeText(input: {
  title: string;
  body: string;
  sourceLabel: string;
  cardIndex: number;
}): BoardCard {
  const fullDesc = [`Источник: ${input.sourceLabel}`, '', input.body].join('\n');
  const title =
    input.title.length > 48 ? `${input.title.slice(0, 45)}…` : input.title;
  return {
    id: newJournalId('c'),
    title,
    description: fullDesc,
    x: 40 + (input.cardIndex % 6) * 30,
    y: 56 + (input.cardIndex % 7) * 32,
    w: 176,
    h: 152,
    color: STICKY_PALETTE[input.cardIndex % STICKY_PALETTE.length],
    contextSource: 'manual',
  };
}

export function createBoardCardFromHeatmap(input: {
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
  heatmapTitle: string;
  changePct: number;
  price?: number;
  cardIndex: number;
}): BoardCard {
  const capturedAt = new Date().toISOString();
  const snapshot: JournalHeatmapSnapshot = {
    source: 'heatmap',
    heatmapTitle: input.heatmapTitle,
    changePct: input.changePct,
    capturedAt,
    ...(input.price != null && Number.isFinite(input.price) ? { price: input.price } : {}),
  };
  const instrument: JournalInstrumentRef = {
    market: input.market,
    symbol: input.symbol,
    displaySymbol: input.displaySymbol,
    name: input.name,
  };
  const body = buildHeatmapNoteBody(snapshot, input.name);
  return {
    id: newJournalId('c'),
    title: input.displaySymbol,
    description: body,
    x: 40 + (input.cardIndex % 6) * 30,
    y: 56 + (input.cardIndex % 7) * 32,
    w: 168,
    h: 140,
    color: STICKY_PALETTE[input.cardIndex % STICKY_PALETTE.length],
    instrument,
    contextSource: 'heatmap',
    contextSnapshot: snapshot,
  };
}

export function chartSnapshotFromCandles(
  candles: Candle[],
  mode: JournalChartDisplayMode,
  rangeLabel: string
): JournalChartSnapshot {
  const capturedAt = new Date().toISOString();
  return {
    mode,
    rangeLabel,
    capturedAt,
    candles: candles.map((c) => ({
      time: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      ...(c.volume != null && Number.isFinite(c.volume) ? { volume: c.volume } : {}),
    })),
  };
}

export function buildBoardCardWithEmbed(input: {
  embed: StickyEmbedPayload;
  title: string;
  description?: string;
  instrument?: JournalInstrumentRef;
  cardIndex: number;
}): BoardCard {
  const color = STICKY_PALETTE[input.cardIndex % STICKY_PALETTE.length];
  return {
    id: newJournalId('c'),
    title: input.title,
    description: input.description ?? '',
    x: 36 + (input.cardIndex % 6) * 26,
    y: 44 + (input.cardIndex % 7) * 24,
    w: 292,
    h: 152,
    color,
    ...(input.instrument ? { instrument: input.instrument } : {}),
    contextSource: 'manual',
    stickyEmbed: input.embed,
  };
}

export function createJournalNoteWithEmbed(input: {
  title: string;
  body: string;
  embed: StickyEmbedPayload;
  instrument?: JournalInstrumentRef;
  noteIndex: number;
}): JournalNote {
  const now = new Date().toISOString();
  return {
    id: newJournalId('n'),
    title: input.title,
    body: input.body,
    color: STICKY_PALETTE[input.noteIndex % STICKY_PALETTE.length],
    createdAt: now,
    updatedAt: now,
    ...(input.instrument ? { instrument: input.instrument, contextSource: 'manual' as const } : {}),
    stickyEmbed: input.embed,
  };
}

export function tableEmbedPayload(table: JournalTableSnapshot): StickyEmbedPayload {
  return { kind: 'table', table };
}

export function orderBookEmbedPayload(snap: OrderBookSnapshot): StickyEmbedPayload {
  return { kind: 'orderbook', orderBook: snap };
}

export function chartEmbedPayload(snapshot: JournalChartSnapshot): StickyEmbedPayload {
  return { kind: 'chart', chart: snapshot };
}

export function imageEmbedPayload(image: JournalImageSnapshot): StickyEmbedPayload {
  return { kind: 'image', image };
}
