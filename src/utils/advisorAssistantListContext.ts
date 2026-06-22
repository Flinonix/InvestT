import type { Holding, Market } from '../types';
import { holdingKey } from './portfolio';
import type { TopRankCmd } from './advisorTopRankCommand';

export type RankedPickLite = {
  market: Market;
  symbol: string;
  trend: 'up' | 'down' | 'flat';
};

export type { TopRankCmd };

type ListPick = { market: Market; symbol: string };

function normalizeMarketParen(tok: string): Market | null {
  const u = tok.toUpperCase();
  const map: Record<string, Market> = {
    MOEX: 'moex',
    GLOBAL: 'global',
    CRYPTO: 'crypto',
    BONDS: 'bonds',
    FUNDS: 'funds',
    FUTURES: 'futures',
    METALS: 'metals',
  };
  return map[u] ?? null;
}

/** «1. SBER (MOEX) — -5.20%» из ответа про убыточные позиции */
export function parseLosersNumberedLines(text: string): ListPick[] | null {
  const re = /^\s*(\d+)\.\s+(\S+)\s+\(([A-ZА-Я_]+)\)\s*[—\-–]\s*[-\d.]+\s*%/gm;
  const byNum = new Map<number, ListPick>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const n = Number(m[1]);
    const symRaw = m[2]!.replace(/[,:;.]+$/, '');
    const mkt = normalizeMarketParen(m[3]!);
    if (!Number.isFinite(n) || n < 1 || !mkt) continue;
    byNum.set(n, { market: mkt, symbol: symRaw.toUpperCase() });
  }
  if (byNum.size === 0) return null;
  const max = Math.max(...byNum.keys());
  const out: ListPick[] = [];
  for (let i = 1; i <= max; i++) {
    const p = byNum.get(i);
    if (!p) break;
    out.push(p);
  }
  return out.length > 0 ? out : null;
}

type SectionPick = ListPick & { section: 'moex' | 'global' | 'crypto'; idx: number };

/** Нумерация из блоков «РФ:» / «Global:» / «Топ крипто» со стрелками тренда */
export function parseTopMarketNumberedLines(text: string): SectionPick[] | null {
  if (!/Топ акций|Топ крипто/i.test(text)) return null;
  let section: 'moex' | 'global' | 'crypto' | null = null;
  const out: SectionPick[] = [];
  const lineRe = /^\s*(\d+)\.\s+(\S+)\s+\([\u25b2\u25bc\u2022]\)\s*$/;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    const t = line.trim();
    if (/^РФ:\s*$/.test(t)) {
      section = 'moex';
      continue;
    }
    if (/^Global:\s*$/i.test(t)) {
      section = 'global';
      continue;
    }
    if (/Топ крипто-активов/i.test(t)) {
      section = 'crypto';
      continue;
    }
    const m = lineRe.exec(line);
    if (m && section) {
      const symRaw = m[2]!.replace(/[,:;.]+$/, '');
      out.push({
        section,
        market: section,
        idx: Number(m[1]),
        symbol: symRaw.toUpperCase(),
      });
    }
  }
  return out.length > 0 ? out : null;
}

function trendForPick(pick: ListPick, holdings: Holding[], quoteTrend: Record<string, 'up' | 'down' | 'flat'>): 'up' | 'down' | 'flat' {
  const h = holdings.find(
    (x) =>
      x.market === pick.market &&
      (x.symbol.toUpperCase() === pick.symbol || x.displaySymbol.toUpperCase() === pick.symbol)
  );
  const sym = h?.symbol ?? pick.symbol;
  const key = holdingKey(pick.market, sym);
  return quoteTrend[key] ?? 'flat';
}

function toRanked(pick: ListPick, holdings: Holding[], quoteTrend: Record<string, 'up' | 'down' | 'flat'>): RankedPickLite {
  const h = holdings.find(
    (x) =>
      x.market === pick.market &&
      (x.symbol.toUpperCase() === pick.symbol || x.displaySymbol.toUpperCase() === pick.symbol)
  );
  return {
    market: pick.market,
    symbol: h?.displaySymbol ?? h?.symbol ?? pick.symbol,
    trend: trendForPick(pick, holdings, quoteTrend),
  };
}

function pickFromSectionList(
  rows: SectionPick[],
  idx: number,
  scope: TopRankCmd['scope']
): SectionPick | null {
  const want =
    scope === 'rf' ? 'moex' : scope === 'global' ? 'global' : scope === 'crypto' ? 'crypto' : null;
  const pool = want ? rows.filter((r) => r.section === want) : rows;
  if (scope === 'all') {
    const moexHit = rows.find((r) => r.section === 'moex' && r.idx === idx);
    if (moexHit) return moexHit;
    return rows.find((r) => r.section === 'global' && r.idx === idx) ?? rows.find((r) => r.idx === idx) ?? null;
  }
  return pool.find((r) => r.idx === idx) ?? null;
}

/**
 * Сопоставляет «Разбери #N» / «Сравни #N и #M» с последним списком в ответе ассистента
 * (убыточные позиции или топ «Рынки сегодня»), а не только с локальным топом пресетов.
 */
export function tryResolveTopRankAgainstAssistant(
  lastAssistantPlain: string | null,
  cmd: TopRankCmd,
  holdings: Holding[],
  quoteTrend: Record<string, 'up' | 'down' | 'flat'>
): { kind: 'analyze'; pick: RankedPickLite } | { kind: 'compare'; a: RankedPickLite; b: RankedPickLite } | null {
  if (!lastAssistantPlain?.trim()) return null;

  const losers = parseLosersNumberedLines(lastAssistantPlain);
  if (losers && losers.length > 0) {
    if (cmd.kind === 'analyze') {
      const p = losers[cmd.a - 1];
      if (!p) return null;
      return { kind: 'analyze', pick: toRanked(p, holdings, quoteTrend) };
    }
    const a = losers[cmd.a - 1];
    const b = losers[cmd.b - 1];
    if (!a || !b) return null;
    return { kind: 'compare', a: toRanked(a, holdings, quoteTrend), b: toRanked(b, holdings, quoteTrend) };
  }

  const topRows = parseTopMarketNumberedLines(lastAssistantPlain);
  if (topRows && topRows.length > 0) {
    if (cmd.kind === 'analyze') {
      const row = pickFromSectionList(topRows, cmd.a, cmd.scope);
      if (!row) return null;
      const pick: ListPick = { market: row.market, symbol: row.symbol };
      return { kind: 'analyze', pick: toRanked(pick, holdings, quoteTrend) };
    }
    const ra = pickFromSectionList(topRows, cmd.a, cmd.scope);
    const rb = pickFromSectionList(topRows, cmd.b, cmd.scope);
    if (!ra || !rb) return null;
    const pa: ListPick = { market: ra.market, symbol: ra.symbol };
    const pb: ListPick = { market: rb.market, symbol: rb.symbol };
    return { kind: 'compare', a: toRanked(pa, holdings, quoteTrend), b: toRanked(pb, holdings, quoteTrend) };
  }

  return null;
}
