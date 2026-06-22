import type { Candle, Market } from '../types';

const ISS = 'https://iss.moex.com/iss';

/** Доска MOEX для ISS (котировки и свечи). */
export type MoexBoard = { engine: string; market: string; board: string };

/**
 * Автоподбор SECID по “короткому” тикеру (часто встречается в пресетах для фьючерсов).
 * Кэшируем, чтобы не тащить список securities каждый раз.
 */
const resolvedSecidCache = new Map<string, string | null>();

export async function resolveSecidForBoard(
  board: MoexBoard,
  input: string
): Promise<string | null> {
  const base = input.toUpperCase();
  const cacheKey = `${board.engine}:${board.market}:${board.board}:${base}`;
  if (resolvedSecidCache.has(cacheKey)) return resolvedSecidCache.get(cacheKey) ?? null;

  try {
    const url = `${ISS}/engines/${board.engine}/markets/${board.market}/boards/${board.board}/securities.json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`MOEX securities: ${res.status}`);
    const json = await res.json();
    const sec = parseTable(json, 'securities');
    if (sec.data.length === 0) {
      resolvedSecidCache.set(cacheKey, null);
      return null;
    }

    const best = (() => {
      for (const row of sec.data) {
        const r = rowObject(sec.columns, row as unknown[]);
        const secid = typeof r.SECID === 'string' ? (r.SECID as string) : '';
        const shortname = typeof r.SHORTNAME === 'string' ? (r.SHORTNAME as string) : '';
        if (!secid) continue;
        const secidU = secid.toUpperCase();
        if (secidU === base) return secid;
        if (secidU.startsWith(base)) return secid;
        if (shortname.toUpperCase().startsWith(base)) return secid;
      }
      return null;
    })();

    resolvedSecidCache.set(cacheKey, best);
    return best;
  } catch {
    resolvedSecidCache.set(cacheKey, null);
    return null;
  }
}

async function fetchMoexBoardPriceBySecid(
  secid: string,
  board: MoexBoard
): Promise<{ price: number; name: string; source: string; changePct?: number }> {
  const id = secid.toUpperCase();
  const url = securityUrl(board, id);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`MOEX: ${res.status}`);
  const json = await res.json();
  try {
    const { price, name } = parseMoexPriceFromJson(json);
    const changePct = parseMoexChangePctFromJson(json);
    return { price, name, source: 'MOEX', changePct };
  } catch {
    // Вне сессии LAST/MARKETPRICE часто пустые — берём последнюю цену закрытия по минутным свечам.
    const name = parseMoexNameFromJson(json);
    try {
      const candles = await fetchMoexCandlesRaw(id, 1, 40, board);
      if (candles.length > 0) {
        const last = candles[candles.length - 1].close;
        if (Number.isFinite(last) && last > 0) {
          return { price: last, name, source: 'MOEX', changePct: undefined };
        }
      }
    } catch {
      /* пробрасываем ниже */
    }
    throw new Error('MOEX: нет котировки (возможно неверный тикер или нет торгов)');
  }
}

export const MOEX_BOARD_TQBR: MoexBoard = { engine: 'stock', market: 'shares', board: 'TQBR' };
export const MOEX_BOARD_TQOB: MoexBoard = { engine: 'stock', market: 'bonds', board: 'TQOB' };
export const MOEX_BOARD_RFUD: MoexBoard = { engine: 'futures', market: 'forts', board: 'RFUD' };
export const MOEX_BOARD_TQTF: MoexBoard = { engine: 'stock', market: 'shares', board: 'TQTF' };

/** Доска MOEX для котировок/свечей по типу рынка приложения */
export function moexBoardForAppMarket(market: Market): MoexBoard | null {
  if (market === 'moex') return MOEX_BOARD_TQBR;
  if (market === 'bonds') return MOEX_BOARD_TQOB;
  if (market === 'futures' || market === 'metals') return MOEX_BOARD_RFUD;
  if (market === 'funds') return MOEX_BOARD_TQTF;
  return null;
}

function securityUrl(board: MoexBoard, secid: string): string {
  return `${ISS}/engines/${board.engine}/markets/${board.market}/boards/${board.board}/securities/${secid}.json`;
}

function candlesUrl(board: MoexBoard, secid: string): string {
  return `${ISS}/engines/${board.engine}/markets/${board.market}/boards/${board.board}/securities/${secid}/candles.json`;
}

function parseTable(json: unknown, tableName: string): { columns: string[]; data: unknown[][] } {
  const root = json as {
    [key: string]: { columns?: string[]; data?: unknown[][] };
  };
  const t = root[tableName];
  if (!t?.columns || !t.data) return { columns: [], data: [] };
  return { columns: t.columns, data: t.data };
}

function rowObject(columns: string[], row: unknown[]): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  columns.forEach((c, i) => {
    o[c] = row[i];
  });
  return o;
}

function aggregateCandlesFrom1m(candles: Candle[], groupSize: number): Candle[] {
  if (groupSize <= 1 || candles.length === 0) return candles;
  const complete = Math.floor(candles.length / groupSize) * groupSize;
  const src = candles.slice(0, complete);
  const out: Candle[] = [];
  for (let i = 0; i < src.length; i += groupSize) {
    const chunk = src.slice(i, i + groupSize);
    let volSum = 0;
    for (const x of chunk) {
      if (typeof x.volume === 'number' && Number.isFinite(x.volume)) volSum += x.volume;
    }
    const agg: Candle = {
      time: chunk[0].time,
      open: chunk[0].open,
      high: Math.max(...chunk.map((c) => c.high)),
      low: Math.min(...chunk.map((c) => c.low)),
      close: chunk[chunk.length - 1].close,
    };
    if (volSum > 0) agg.volume = volSum;
    out.push(agg);
  }
  return out;
}

function moexPositiveNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  if (typeof v === 'string') {
    const n = parseFloat(v.replace(',', '.'));
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

/** Имя из блока securities (для fallback по свечам). */
function parseMoexNameFromJson(json: unknown): string {
  const sec = parseTable(json, 'securities');
  if (sec.data.length === 0) return '—';
  const r = rowObject(sec.columns, sec.data[0] as unknown[]);
  if (typeof r.SHORTNAME === 'string') return r.SHORTNAME as string;
  if (typeof r.SECNAME === 'string') return r.SECNAME as string;
  return '—';
}

/** Изменение к предыдущему закрытию (LAST vs PREVPRICE), % — как в терминале MOEX. */
export function parseMoexChangePctFromJson(json: unknown): number | undefined {
  const md = parseTable(json, 'marketdata');
  if (md.data.length === 0) return undefined;
  const r = rowObject(md.columns, md.data[0] as unknown[]);
  const last =
    moexPositiveNumber(r.LAST) ??
    moexPositiveNumber(r.MARKETPRICE) ??
    moexPositiveNumber(r.LCURRENTPRICE) ??
    moexPositiveNumber(r.WAPRICE);
  const prev = moexPositiveNumber(r.PREVPRICE);
  if (last != null && prev != null && prev > 0) {
    return ((last - prev) / prev) * 100;
  }
  return undefined;
}

function parseMoexPriceFromJson(json: unknown): { price: number; name: string } {
  const sec = parseTable(json, 'securities');
  const md = parseTable(json, 'marketdata');

  let name = '';
  if (sec.data.length > 0) {
    const r = rowObject(sec.columns, sec.data[0] as unknown[]);
    if (typeof r.SHORTNAME === 'string') name = r.SHORTNAME as string;
    else if (typeof r.SECNAME === 'string') name = r.SECNAME as string;
  }

  let price: number | null = null;
  if (md.data.length > 0) {
    const r = rowObject(md.columns, md.data[0] as unknown[]);
    const candidates = [
      r.LAST,
      r.MARKETPRICE,
      r.WAPRICE,
      r.OPEN,
      r.LCURRENTPRICE,
      r.ICLOSE,
      r.CLOSE,
      r.PREVPRICE,
      r.OPENPERIODPRICE,
    ];
    for (const c of candidates) {
      const n = moexPositiveNumber(c);
      if (n != null) {
        price = n;
        break;
      }
    }
  }

  if (price == null || !Number.isFinite(price)) {
    throw new Error('MOEX: нет котировки (возможно неверный тикер или нет торгов)');
  }

  return { price, name: name || '—' };
}

export async function fetchMoexBoardPrice(
  secid: string,
  board: MoexBoard = MOEX_BOARD_TQBR
): Promise<{ price: number; name: string; source: string; changePct?: number }> {
  try {
    return await fetchMoexBoardPriceBySecid(secid, board);
  } catch (e) {
    // Если “короткий” тикер не соответствует SECID, попробуем подобрать SECID в справочнике.
    const resolved = await resolveSecidForBoard(board, secid);
    if (resolved && resolved.toUpperCase() !== secid.toUpperCase()) {
      return await fetchMoexBoardPriceBySecid(resolved, board);
    }
    throw e;
  }
}

export async function fetchMoexSharePrice(secid: string): Promise<{
  price: number;
  name: string;
  source: string;
  changePct?: number;
}> {
  return fetchMoexBoardPrice(secid, MOEX_BOARD_TQBR);
}

export async function fetchMoexMinuteCandles(secid: string, limit = 120): Promise<Candle[]> {
  return fetchMoexCandles(secid, 1, limit);
}

export async function fetchMoexCandles(
  secid: string,
  intervalMinutes: number,
  limit = 120,
  moexBoard: MoexBoard = MOEX_BOARD_TQBR
): Promise<Candle[]> {
  const id = secid.toUpperCase();

  const tryFetch = async (resolvedSecid: string): Promise<Candle[]> => {
    if (intervalMinutes === 5) {
      const need1m = Math.min(500, Math.max(limit * 5, 60));
      const oneM = await fetchMoexCandlesRaw(resolvedSecid, 1, need1m, moexBoard);
      const agg = aggregateCandlesFrom1m(oneM, 5);
      return agg.slice(-limit);
    }
    if (intervalMinutes === 1440) {
      return fetchMoexCandlesRaw(resolvedSecid, 24, limit, moexBoard);
    }
    const iss = intervalMinutes;
    if (![1, 10, 15, 30, 60].includes(iss)) {
      return fetchMoexCandlesRaw(resolvedSecid, 1, limit, moexBoard);
    }
    return fetchMoexCandlesRaw(resolvedSecid, iss, limit, moexBoard);
  };

  try {
    return await tryFetch(id);
  } catch (e) {
    const resolved = await resolveSecidForBoard(moexBoard, secid);
    if (resolved && resolved.toUpperCase() !== id) {
      return await tryFetch(resolved.toUpperCase());
    }
    throw e;
  }
}

async function fetchMoexCandlesRaw(
  secid: string,
  issInterval: number,
  limit: number,
  board: MoexBoard
): Promise<Candle[]> {
  const till = new Date();
  const minutesPerBar = issInterval === 24 ? 1440 : issInterval;
  const spanMin = limit * minutesPerBar * 2;
  const minIntraday = 14 * 24 * 60;
  const minDaily = 400 * 24 * 60;
  const needMin = issInterval === 24 ? Math.max(spanMin, minDaily) : Math.max(spanMin, minIntraday);
  const from = new Date(till.getTime() - needMin * 60 * 1000);
  const fromStr = from.toISOString().slice(0, 10);
  const tillStr = till.toISOString().slice(0, 10);
  const url =
    `${candlesUrl(board, secid)}?interval=${encodeURIComponent(String(issInterval))}&from=${fromStr}&till=${tillStr}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`MOEX candles: ${res.status}`);
  }
  const json = await res.json();
  const t = parseTable(json, 'candles');
  const candles: Candle[] = [];
  for (const row of t.data) {
    const o = rowObject(t.columns, row as unknown[]);
    const begin = o.begin;
    const open = o.open;
    const close = o.close;
    const high = o.high;
    const low = o.low;
    if (typeof begin !== 'string') continue;
    const time = new Date(begin.replace(' ', 'T') + '+03:00').getTime();
    const c = parseFloat(String(close));
    const op = parseFloat(String(open));
    const hi = parseFloat(String(high));
    const lo = parseFloat(String(low));
    if (![c, op, hi, lo].every((x) => Number.isFinite(x))) continue;
    const volRaw = o.volume ?? o.VOLUME ?? o.vol;
    let volume: number | undefined;
    if (typeof volRaw === 'number' && Number.isFinite(volRaw) && volRaw >= 0) volume = volRaw;
    else if (typeof volRaw === 'string') {
      const v = parseFloat(volRaw.replace(',', '.'));
      if (Number.isFinite(v) && v >= 0) volume = v;
    }
    const candle: Candle = { time, open: op, high: hi, low: lo, close: c };
    if (volume !== undefined) candle.volume = volume;
    candles.push(candle);
  }
  return candles.slice(-limit);
}

/** Активность по данным MOEX ISS (реальное время сессии): глубина стакана и число сделок. */
export type MoexMarketActivity = {
  /** Сумма лотов заявок bid + offer (BIDDEPTHT + OFFERDEPTHT). */
  depthLots: number;
  /** Количество сделок за текущую торговую сессию. */
  numTrades: number;
  /** Объём в лотах за день (VOLTODAY). */
  volumeLotsToday: number;
};

export async function fetchMoexMarketActivity(
  inputSymbol: string,
  board: MoexBoard
): Promise<MoexMarketActivity | null> {
  let id = inputSymbol.toUpperCase();
  let res = await fetch(securityUrl(board, id));
  if (!res.ok) {
    const r = await resolveSecidForBoard(board, inputSymbol);
    if (!r) return null;
    id = r.toUpperCase();
    res = await fetch(securityUrl(board, id));
  }
  if (!res.ok) return null;
  const json = await res.json();
  const md = parseTable(json, 'marketdata');
  if (md.data.length === 0) return null;
  const row = rowObject(md.columns, md.data[0] as unknown[]);
  const bid = row.BIDDEPTHT;
  const off = row.OFFERDEPTHT;
  const num = row.NUMTRADES;
  const bidN = typeof bid === 'number' ? bid : parseInt(String(bid ?? '0'), 10) || 0;
  const offN = typeof off === 'number' ? off : parseInt(String(off ?? '0'), 10) || 0;
  const trades = typeof num === 'number' ? num : parseInt(String(num ?? '0'), 10) || 0;
  const volt = row.VOLTODAY;
  const volN = typeof volt === 'number' ? volt : parseInt(String(volt ?? '0'), 10) || 0;
  return { depthLots: bidN + offN, numTrades: trades, volumeLotsToday: volN };
}

/** Уровень стакана (цена, лоты). */
export type MoexOrderBookLevel = { price: number; qty: number };

/**
 * Упрощённый стакан по marketdata MOEX (лучшие bid/offer и глубины).
 * Полный orderbook ISS доступен подписчикам биржи — здесь модель по агрегатам.
 */
export type MoexSyntheticOrderBook = {
  bids: MoexOrderBookLevel[];
  asks: MoexOrderBookLevel[];
};

export async function fetchMoexSyntheticOrderBook(
  inputSymbol: string,
  board: MoexBoard
): Promise<MoexSyntheticOrderBook | null> {
  let id = inputSymbol.toUpperCase();
  let res = await fetch(securityUrl(board, id));
  if (!res.ok) {
    const r = await resolveSecidForBoard(board, inputSymbol);
    if (!r) return null;
    id = r.toUpperCase();
    res = await fetch(securityUrl(board, id));
  }
  if (!res.ok) return null;
  const json = await res.json();
  const sec = parseTable(json, 'securities');
  const md = parseTable(json, 'marketdata');
  if (md.data.length === 0) return null;
  const row = rowObject(md.columns, md.data[0] as unknown[]);
  const bidPx = moexPositiveNumber(row.BID);
  const askPx = moexPositiveNumber(row.OFFER);
  if (bidPx == null || askPx == null) return null;
  const bidDepth = parseInt(String(row.BIDDEPTHT ?? '0'), 10) || 0;
  const askDepth = parseInt(String(row.OFFERDEPTHT ?? '0'), 10) || 0;
  let tick = 0.01;
  if (sec.data.length > 0) {
    const sr = rowObject(sec.columns, sec.data[0] as unknown[]);
    const m = moexPositiveNumber(sr.MINSTEP);
    if (m != null && m > 0) tick = m;
  }
  const levels = 12;
  const bids = buildSyntheticSide(bidPx, bidDepth, tick, levels, 'bid');
  const asks = buildSyntheticSide(askPx, askDepth, tick, levels, 'ask');
  if (bids.length === 0 || asks.length === 0) return null;
  return { bids, asks };
}

function buildSyntheticSide(
  best: number,
  totalLots: number,
  tick: number,
  levels: number,
  side: 'bid' | 'ask'
): MoexOrderBookLevel[] {
  const out: MoexOrderBookLevel[] = [];
  const weights = Array.from({ length: levels }, (_, i) => Math.pow(0.75, i));
  const sumW = weights.reduce((a, b) => a + b, 0);
  let qtys = weights.map((w) => Math.max(1, Math.round(((totalLots || levels * 2) * w) / sumW)));
  if (totalLots > 0) {
    const s = qtys.reduce((a, b) => a + b, 0);
    const scale = totalLots / s;
    qtys = qtys.map((q) => Math.max(1, Math.round(q * scale)));
  }
  for (let i = 0; i < levels; i++) {
    const price = side === 'bid' ? best - i * tick : best + i * tick;
    if (price <= 0) continue;
    out.push({ price: Math.round(price * 1e8) / 1e8, qty: qtys[i] ?? 1 });
  }
  return out;
}

export type MoexDividendRow = {
  registryDateMs: number;
  amountRub: number;
};

export async function fetchMoexDividends(inputSymbol: string, board: MoexBoard): Promise<MoexDividendRow[]> {
  let id = inputSymbol.toUpperCase();
  let res = await fetch(`${ISS}/securities/${encodeURIComponent(id)}/dividends.json?iss.meta=off`);
  if (!res.ok) {
    const r = await resolveSecidForBoard(board, inputSymbol);
    if (!r) return [];
    id = r.toUpperCase();
    res = await fetch(`${ISS}/securities/${encodeURIComponent(id)}/dividends.json?iss.meta=off`);
  }
  if (!res.ok) return [];
  const json = await res.json();
  const t = parseTable(json, 'dividends');
  const out: MoexDividendRow[] = [];
  for (const row of t.data) {
    const o = rowObject(t.columns, row as unknown[]);
    const ds = o.registryclosedate;
    const val = o.value;
    if (typeof ds !== 'string') continue;
    const amt = typeof val === 'number' ? val : parseFloat(String(val ?? '').replace(',', '.'));
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const ms = Date.parse(ds.includes('T') ? ds : `${ds}T12:00:00+03:00`);
    if (!Number.isFinite(ms)) continue;
    out.push({ registryDateMs: ms, amountRub: amt });
  }
  out.sort((a, b) => b.registryDateMs - a.registryDateMs);
  return out;
}

/** Профиль эмитента для блока «О компании»: текст из ISS + капитализация и оборот из marketdata. */
export type MoexCompanyProfile = {
  aboutText: string;
  primaryMetrics: { label: string; value: string }[];
  allMetrics: { label: string; value: string }[];
};

function formatRubCompact(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1e12) return `${(n / 1e12).toFixed(2).replace('.', ',')} трлн ₽`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2).replace('.', ',')} млрд ₽`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2).replace('.', ',')} млн ₽`;
  if (n >= 1e3) return `${Math.round(n / 1000).toLocaleString('ru-RU')} тыс ₽`;
  return `${n.toLocaleString('ru-RU')} ₽`;
}

function formatIntRu(s: string): string {
  const n = parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
  if (Number.isFinite(n)) return n.toLocaleString('ru-RU');
  return s;
}

function buildAboutParagraphFromIssFields(m: Map<string, string>): string {
  const name = m.get('NAME') || m.get('SHORTNAME');
  const typ = m.get('TYPENAME') || m.get('ISSUENAME');
  const isin = m.get('ISIN');
  const issueSize = m.get('ISSUESIZE');
  const issueDate = m.get('ISSUEDATE');
  const listLevel = m.get('LISTLEVEL');
  const parts: string[] = [];
  if (name) {
    parts.push(typ ? `${name} — ${typ}.` : `${name}.`);
  } else if (typ) {
    parts.push(`${typ}.`);
  }
  if (isin) parts.push(`ISIN ${isin}.`);
  if (issueSize) parts.push(`Объём выпуска: ${formatIntRu(issueSize)} шт.`);
  if (issueDate) parts.push(`Дата начала торгов: ${issueDate}.`);
  if (listLevel) parts.push(`Уровень листинга: ${listLevel}.`);
  return parts.join(' ');
}

function parseMoexSecurityDescriptionTable(json: unknown): {
  aboutText: string;
  allMetrics: { label: string; value: string }[];
} {
  const desc = parseTable(json, 'description');
  const byName = new Map<string, string>();
  type Row = { sort: number; label: string; value: string };
  const rows: Row[] = [];
  for (const row of desc.data) {
    const o = rowObject(desc.columns, row as unknown[]);
    const key = String(o.name ?? '');
    const title = String(o.title ?? key);
    const value = String(o.value ?? '').trim();
    const hidden = Number(o.is_hidden) === 1;
    if (!key || !value || hidden) continue;
    byName.set(key, value);
    const sort = Number(o.sort_order ?? 0);
    rows.push({ sort, label: title, value });
  }
  rows.sort((a, b) => a.sort - b.sort);
  return {
    aboutText: buildAboutParagraphFromIssFields(byName),
    allMetrics: rows.map(({ label, value }) => ({ label, value })),
  };
}

/**
 * Карточка «О компании»: описание из `/iss/securities/{SECID}.json`, капитализация и дневной оборот из досок MOEX.
 */
export async function fetchMoexCompanyProfile(
  inputSymbol: string,
  board: MoexBoard
): Promise<MoexCompanyProfile | null> {
  let id = inputSymbol.toUpperCase();
  let boardRes = await fetch(securityUrl(board, id));
  if (!boardRes.ok) {
    const r = await resolveSecidForBoard(board, inputSymbol);
    if (!r) return null;
    id = r.toUpperCase();
    boardRes = await fetch(securityUrl(board, id));
  }
  if (!boardRes.ok) return null;

  const boardJson = await boardRes.json();

  let descPayload: unknown | null = null;
  try {
    const dr = await fetch(`${ISS}/securities/${encodeURIComponent(id)}.json`);
    if (dr.ok) descPayload = await dr.json();
  } catch {
    descPayload = null;
  }

  const parsed = descPayload
    ? parseMoexSecurityDescriptionTable(descPayload)
    : { aboutText: '', allMetrics: [] as { label: string; value: string }[] };

  const sec = parseTable(boardJson, 'securities');
  let fallbackName = '';
  if (sec.data.length > 0) {
    const r = rowObject(sec.columns, sec.data[0] as unknown[]);
    fallbackName = String(r.SECNAME || r.SHORTNAME || '');
  }

  const primaryMetrics: { label: string; value: string }[] = [];
  const md = parseTable(boardJson, 'marketdata');
  if (md.data.length > 0) {
    const r = rowObject(md.columns, md.data[0] as unknown[]);
    const cap = r.ISSUECAPITALIZATION;
    const vol = r.VALTODAY ?? r.VALTODAY_RUR;
    const capN = typeof cap === 'number' ? cap : parseFloat(String(cap ?? ''));
    const volN = typeof vol === 'number' ? vol : parseFloat(String(vol ?? ''));
    if (Number.isFinite(capN) && capN > 0) {
      primaryMetrics.push({ label: 'Капитализация', value: formatRubCompact(capN) });
    }
    if (Number.isFinite(volN) && volN > 0) {
      primaryMetrics.push({ label: 'Дневной объём торгов', value: formatRubCompact(volN) });
    }
  }

  const aboutText =
    parsed.aboutText.trim() ||
    (fallbackName ? `${fallbackName}. Данные Московской биржи.` : `Инструмент ${id} на доске ${board.board}.`);

  if (!aboutText && primaryMetrics.length === 0 && parsed.allMetrics.length === 0) return null;

  return {
    aboutText,
    primaryMetrics,
    allMetrics: parsed.allMetrics,
  };
}
