import type { JournalTableSnapshot } from '../journal/journalTypes';

/** Ошибка вычисления (как в Excel). */
export const TABLE_ERR = '#ОШИБКА!';

function colLettersToIndex(letters: string): number {
  let n = 0;
  const up = letters.toUpperCase();
  for (let i = 0; i < up.length; i++) {
    const c = up.charCodeAt(i);
    if (c < 65 || c > 90) return -1;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

/** Сдвиг ссылок в формуле (как при копировании вниз/вправо). `$` фиксирует строку или столбец. */
export function shiftFormulaRelative(formula: unknown, deltaExcelRow: number, deltaCol: number): string {
  if (formula == null || typeof formula !== 'string') return '';
  if (!formula.startsWith('=') || (deltaExcelRow === 0 && deltaCol === 0)) return formula;
  const body = formula.slice(1);
  const out = body.replace(/(\$?)([A-Za-z]+)(\$?)(\d+)/g, (full, colAbs, letters, rowAbs, rowDigits) => {
    const c0 = colLettersToIndex(letters);
    if (c0 < 0) return full;
    let r = parseInt(rowDigits, 10);
    let c = c0;
    if (colAbs !== '$') c += deltaCol;
    if (rowAbs !== '$') r += deltaExcelRow;
    if (!Number.isFinite(c) || !Number.isFinite(r) || c < 0 || r < 1 || c > 16383 || r > 1_000_000) return full;
    const colStr = colLettersFromIndex(c);
    const colPart = colAbs === '$' ? `$${letters}` : colStr;
    const rowPart = rowAbs === '$' ? `$${rowDigits}` : String(r);
    return `${colPart}${rowPart}`;
  });
  return `=${out}`;
}

/** Буквы столбца (0 → A, 25 → Z, 26 → AA). */
export function colLettersFromIndex(col0: number): string {
  if (!Number.isFinite(col0) || col0 < 0) return '';
  if (col0 > 16383) return 'XFD';
  let n = col0 + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Excel-строка 1 = заголовки; 2+ = строки данных. */
export function parseA1(ref: string): { excelRow: number; col: number } | null {
  const m = ref.trim().replace(/\$/g, '').match(/^([A-Za-z]+)(\d+)$/);
  if (!m) return null;
  const col = colLettersToIndex(m[1]);
  const excelRow = parseInt(m[2], 10);
  if (col < 0 || !Number.isFinite(excelRow) || excelRow < 1) return null;
  return { excelRow, col };
}

export function cellKey(excelRow: number, col: number): string {
  return `${colLettersFromIndex(col)}${excelRow}`;
}

export function getCellRaw(table: JournalTableSnapshot, excelRow: number, col: number): string {
  if (excelRow === 1) return table.headers[col] ?? '';
  const ri = excelRow - 2;
  return table.rows[ri]?.[col] ?? '';
}

function parseNumberLoose(s: string): number | null {
  const t = s.trim().replace(/\s/g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

type EvalCtx = {
  table: JournalTableSnapshot;
  selfKey: string;
  visiting: Set<string>;
};

type EvalResult = { kind: 'ok'; value: number } | { kind: 'okStr'; value: string } | { kind: 'err' };

function formatNumberForDisplay(x: number): string {
  if (Math.abs(x - Math.round(x)) < 1e-9 && Math.abs(x) < 1e15) return String(Math.round(x));
  return String(Number.isFinite(x) ? Number(x.toPrecision(12)) : x);
}

function isTruthy(r: EvalResult): boolean {
  if (r.kind === 'err') return false;
  if (r.kind === 'okStr') return r.value.length > 0;
  return r.value !== 0 && Number.isFinite(r.value);
}

function evalResultToString(r: EvalResult): string | null {
  if (r.kind === 'err') return null;
  if (r.kind === 'okStr') return r.value;
  return formatNumberForDisplay(r.value);
}

function splitTopLevelCommas(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      out.push(s.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(s.slice(start).trim());
  return out;
}

function rangeBounds(
  a: string,
  b: string
): { r0: number; r1: number; c0: number; c1: number } | null {
  const pa = parseA1(a);
  const pb = parseA1(b);
  if (!pa || !pb) return null;
  return {
    r0: Math.min(pa.excelRow, pb.excelRow),
    r1: Math.max(pa.excelRow, pb.excelRow),
    c0: Math.min(pa.col, pb.col),
    c1: Math.max(pa.col, pb.col),
  };
}

function iterRange(
  table: JournalTableSnapshot,
  a: string,
  b: string,
  fn: (excelRow: number, col: number, raw: string) => void
): boolean {
  const bounds = rangeBounds(a, b);
  if (!bounds) return false;
  const { r0, r1, c0, c1 } = bounds;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      fn(r, c, getCellRaw(table, r, c));
    }
  }
  return true;
}

function cellNumericValue(raw: string, ctx: EvalCtx): number | null {
  const t = raw.trim();
  if (t === '') return null;
  if (t.startsWith('=')) {
    const sub = evaluateFormulaInner(t.slice(1).trim(), ctx);
    if (sub.kind === 'err' || sub.kind === 'okStr') return null;
    return sub.value;
  }
  return parseNumberLoose(t);
}

function applyRangeAgg(fnName: string, inner: string, ctx: EvalCtx): EvalResult {
  const arg = inner.trim();
  const rangeM = arg.match(/^([A-Za-z]+\d+)\s*:\s*([A-Za-z]+\d+)$/i);
  if (!rangeM) return { kind: 'err' };
  const a = rangeM[1]!;
  const b = rangeM[2]!;
  const nums: number[] = [];
  let countNum = 0;
  let countNonEmpty = 0;
  const ok = iterRange(ctx.table, a, b, (r, c, raw) => {
    if (cellKey(r, c) === ctx.selfKey) return;
    const t = raw.trim();
    if (t !== '') countNonEmpty++;
    const n = cellNumericValue(raw, ctx);
    if (n != null) {
      nums.push(n);
      countNum++;
    }
  });
  if (!ok) return { kind: 'err' };
  const up = fnName.toUpperCase();
  if (up === 'SUM' || up === 'СУММ') {
    const s = nums.reduce((x, y) => x + y, 0);
    return { kind: 'ok', value: s };
  }
  if (up === 'AVERAGE' || up === 'СРЗНАЧ') {
    if (nums.length === 0) return { kind: 'err' };
    const s = nums.reduce((x, y) => x + y, 0) / nums.length;
    return { kind: 'ok', value: s };
  }
  if (up === 'MIN' || up === 'МИН') {
    if (nums.length === 0) return { kind: 'err' };
    return { kind: 'ok', value: Math.min(...nums) };
  }
  if (up === 'MAX' || up === 'МАКС') {
    if (nums.length === 0) return { kind: 'err' };
    return { kind: 'ok', value: Math.max(...nums) };
  }
  if (up === 'COUNT' || up === 'СЧЁТ' || up === 'СЧЕТ') {
    return { kind: 'ok', value: countNum };
  }
  if (up === 'COUNTA' || up === 'СЧЁТА' || up === 'СЧЕТА') {
    return { kind: 'ok', value: countNonEmpty };
  }
  if (up === 'PRODUCT' || up === 'ПРОИЗВЕД') {
    if (nums.length === 0) return { kind: 'ok', value: 0 };
    const p = nums.reduce((x, y) => x * y, 1);
    return { kind: 'ok', value: p };
  }
  if (up === 'MEDIAN' || up === 'МЕДИАНА') {
    if (nums.length === 0) return { kind: 'err' };
    const sorted = [...nums].sort((x, y) => x - y);
    const mid = Math.floor(sorted.length / 2);
    const v =
      sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
    return { kind: 'ok', value: v };
  }
  if (up === 'STDEV' || up === 'STDEV.S' || up === 'СТАНДОТКЛОН') {
    if (nums.length < 2) return { kind: 'err' };
    const mean = nums.reduce((x, y) => x + y, 0) / nums.length;
    const v = nums.reduce((s, x) => s + (x - mean) ** 2, 0) / (nums.length - 1);
    return { kind: 'ok', value: Math.sqrt(v) };
  }
  if (up === 'VAR' || up === 'VAR.S' || up === 'ДИСП') {
    if (nums.length < 2) return { kind: 'err' };
    const mean = nums.reduce((x, y) => x + y, 0) / nums.length;
    const v = nums.reduce((s, x) => s + (x - mean) ** 2, 0) / (nums.length - 1);
    return { kind: 'ok', value: v };
  }
  return { kind: 'err' };
}

function resolveRefValue(ref: string, ctx: EvalCtx): EvalResult {
  const p = parseA1(ref);
  if (!p) return { kind: 'err' };
  const key = cellKey(p.excelRow, p.col);
  if (key === ctx.selfKey) return { kind: 'err' };
  if (ctx.visiting.has(key)) return { kind: 'err' };
  const raw = getCellRaw(ctx.table, p.excelRow, p.col);
  ctx.visiting.add(key);
  try {
    const t = raw.trim();
    if (t.startsWith('=')) {
      return evaluateFormulaInner(t.slice(1).trim(), { ...ctx, selfKey: key });
    }
    const n = parseNumberLoose(t);
    if (n != null) return { kind: 'ok', value: n };
    if (t === '') return { kind: 'err' };
    return { kind: 'okStr', value: t };
  } finally {
    ctx.visiting.delete(key);
  }
}

function evaluateArg(expr: string, ctx: EvalCtx): EvalResult {
  return evaluateFormulaInner(expr.trim(), ctx);
}

function applyMultiArgFunction(name: string, inner: string, ctx: EvalCtx): EvalResult {
  const up = name.toUpperCase();
  const args = splitTopLevelCommas(inner);

  if (up === 'PI') {
    if (inner.trim() !== '') return { kind: 'err' };
    return { kind: 'ok', value: Math.PI };
  }

  if (up === 'IF' || up === 'ЕСЛИ') {
    if (args.length !== 3) return { kind: 'err' };
    const cond = evaluateArg(args[0]!, ctx);
    if (cond.kind === 'err') return { kind: 'err' };
    const branch = isTruthy(cond) ? args[1]! : args[2]!;
    return evaluateArg(branch, ctx);
  }

  if (up === 'ROUND' || up === 'ОКРУГЛ') {
    if (args.length !== 2) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    const d = evaluateArg(args[1]!, ctx);
    if (x.kind !== 'ok' || d.kind !== 'ok') return { kind: 'err' };
    const digits = Math.round(d.value);
    if (!Number.isFinite(digits) || digits < 0 || digits > 15) return { kind: 'err' };
    const m = 10 ** digits;
    return { kind: 'ok', value: Math.round(x.value * m) / m };
  }

  if (up === 'ABS') {
    if (args.length !== 1) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    if (x.kind !== 'ok') return { kind: 'err' };
    return { kind: 'ok', value: Math.abs(x.value) };
  }

  if (up === 'SQRT' || up === 'КОРЕНЬ') {
    if (args.length !== 1) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    if (x.kind !== 'ok') return { kind: 'err' };
    if (x.value < 0) return { kind: 'err' };
    return { kind: 'ok', value: Math.sqrt(x.value) };
  }

  if (up === 'NOT' || up === 'НЕ') {
    if (args.length !== 1) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    if (x.kind === 'err') return { kind: 'err' };
    return { kind: 'ok', value: isTruthy(x) ? 0 : 1 };
  }

  if (up === 'MOD' || up === 'ОСТАТ') {
    if (args.length !== 2) return { kind: 'err' };
    const a = evaluateArg(args[0]!, ctx);
    const b = evaluateArg(args[1]!, ctx);
    if (a.kind !== 'ok' || b.kind !== 'ok') return { kind: 'err' };
    if (b.value === 0) return { kind: 'err' };
    return { kind: 'ok', value: a.value % b.value };
  }

  if (up === 'POWER' || up === 'СТЕПЕНЬ') {
    if (args.length !== 2) return { kind: 'err' };
    const a = evaluateArg(args[0]!, ctx);
    const b = evaluateArg(args[1]!, ctx);
    if (a.kind !== 'ok' || b.kind !== 'ok') return { kind: 'err' };
    return { kind: 'ok', value: Math.pow(a.value, b.value) };
  }

  if (up === 'LEN' || up === 'ДЛСТР') {
    if (args.length !== 1) return { kind: 'err' };
    const r = evaluateArg(args[0]!, ctx);
    const s = evalResultToString(r);
    if (s == null) return { kind: 'err' };
    return { kind: 'ok', value: s.length };
  }

  if (up === 'VALUE' || up === 'ЗНАЧ') {
    if (args.length !== 1) return { kind: 'err' };
    const r = evaluateArg(args[0]!, ctx);
    const s = evalResultToString(r);
    if (s == null) return { kind: 'err' };
    const n = parseNumberLoose(s);
    if (n == null) return { kind: 'err' };
    return { kind: 'ok', value: n };
  }

  if (up === 'LN') {
    if (args.length !== 1) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    if (x.kind !== 'ok' || x.value <= 0) return { kind: 'err' };
    return { kind: 'ok', value: Math.log(x.value) };
  }

  if (up === 'LOG') {
    if (args.length === 1) {
      const x = evaluateArg(args[0]!, ctx);
      if (x.kind !== 'ok' || x.value <= 0) return { kind: 'err' };
      return { kind: 'ok', value: Math.log10(x.value) };
    }
    if (args.length === 2) {
      const x = evaluateArg(args[0]!, ctx);
      const b = evaluateArg(args[1]!, ctx);
      if (x.kind !== 'ok' || b.kind !== 'ok' || x.value <= 0 || b.value <= 0 || b.value === 1) return { kind: 'err' };
      return { kind: 'ok', value: Math.log(x.value) / Math.log(b.value) };
    }
    return { kind: 'err' };
  }

  if (up === 'EXP' || up === 'ЭКСП') {
    if (args.length !== 1) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    if (x.kind !== 'ok') return { kind: 'err' };
    return { kind: 'ok', value: Math.exp(x.value) };
  }

  if (up === 'SIN' || up === 'SINH') {
    if (args.length !== 1) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    if (x.kind !== 'ok') return { kind: 'err' };
    if (up === 'SINH') {
      const v = x.value;
      return { kind: 'ok', value: (Math.exp(v) - Math.exp(-v)) / 2 };
    }
    return { kind: 'ok', value: Math.sin(x.value) };
  }
  if (up === 'COS' || up === 'COSH') {
    if (args.length !== 1) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    if (x.kind !== 'ok') return { kind: 'err' };
    if (up === 'COSH') {
      const v = x.value;
      return { kind: 'ok', value: (Math.exp(v) + Math.exp(-v)) / 2 };
    }
    return { kind: 'ok', value: Math.cos(x.value) };
  }
  if (up === 'TAN' || up === 'TANH') {
    if (args.length !== 1) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    if (x.kind !== 'ok') return { kind: 'err' };
    if (up === 'TANH') {
      const v = x.value;
      const ep = Math.exp(v);
      const em = Math.exp(-v);
      return { kind: 'ok', value: (ep - em) / (ep + em) };
    }
    return { kind: 'ok', value: Math.tan(x.value) };
  }

  if (up === 'FLOOR' || up === 'ОКРВНИЗ') {
    if (args.length !== 2) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    const s = evaluateArg(args[1]!, ctx);
    if (x.kind !== 'ok' || s.kind !== 'ok' || s.value === 0) return { kind: 'err' };
    return { kind: 'ok', value: Math.floor(x.value / s.value) * s.value };
  }
  if (up === 'CEILING' || up === 'ОКРВВЕРХ') {
    if (args.length !== 2) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    const s = evaluateArg(args[1]!, ctx);
    if (x.kind !== 'ok' || s.kind !== 'ok' || s.value === 0) return { kind: 'err' };
    return { kind: 'ok', value: Math.ceil(x.value / s.value) * s.value };
  }
  if (up === 'TRUNC' || up === 'ОТБР') {
    if (args.length < 1 || args.length > 2) return { kind: 'err' };
    const x = evaluateArg(args[0]!, ctx);
    if (x.kind !== 'ok') return { kind: 'err' };
    const d = args.length === 2 ? evaluateArg(args[1]!, ctx) : { kind: 'ok' as const, value: 0 };
    if (d.kind !== 'ok') return { kind: 'err' };
    const m = 10 ** Math.max(0, Math.min(15, Math.round(d.value)));
    return { kind: 'ok', value: Math.trunc(x.value * m) / m };
  }

  if (up === 'LEFT' || up === 'ЛЕВСИМВ') {
    if (args.length !== 2) return { kind: 'err' };
    const r = evaluateArg(args[0]!, ctx);
    const n = evaluateArg(args[1]!, ctx);
    const s = evalResultToString(r);
    if (s == null || n.kind !== 'ok') return { kind: 'err' };
    const k = Math.max(0, Math.min(Math.floor(n.value), s.length));
    return { kind: 'okStr', value: s.slice(0, k) };
  }
  if (up === 'RIGHT' || up === 'ПРАВСИМВ') {
    if (args.length !== 2) return { kind: 'err' };
    const r = evaluateArg(args[0]!, ctx);
    const n = evaluateArg(args[1]!, ctx);
    const s = evalResultToString(r);
    if (s == null || n.kind !== 'ok') return { kind: 'err' };
    const k = Math.max(0, Math.min(Math.floor(n.value), s.length));
    return { kind: 'okStr', value: s.slice(-k) };
  }
  if (up === 'MID' || up === 'ПСТР') {
    if (args.length !== 3) return { kind: 'err' };
    const r = evaluateArg(args[0]!, ctx);
    const start = evaluateArg(args[1]!, ctx);
    const ln = evaluateArg(args[2]!, ctx);
    const s = evalResultToString(r);
    if (s == null || start.kind !== 'ok' || ln.kind !== 'ok') return { kind: 'err' };
    const i0 = Math.max(0, Math.floor(start.value) - 1);
    const L = Math.max(0, Math.floor(ln.value));
    return { kind: 'okStr', value: s.slice(i0, i0 + L) };
  }
  if (up === 'UPPER' || up === 'ПРОПИСН') {
    if (args.length !== 1) return { kind: 'err' };
    const r = evaluateArg(args[0]!, ctx);
    const s = evalResultToString(r);
    if (s == null) return { kind: 'err' };
    return { kind: 'okStr', value: s.toUpperCase() };
  }
  if (up === 'LOWER' || up === 'СТРОЧН') {
    if (args.length !== 1) return { kind: 'err' };
    const r = evaluateArg(args[0]!, ctx);
    const s = evalResultToString(r);
    if (s == null) return { kind: 'err' };
    return { kind: 'okStr', value: s.toLowerCase() };
  }
  if (up === 'TRIM' || up === 'СЖПРОБЕЛЫ') {
    if (args.length !== 1) return { kind: 'err' };
    const r = evaluateArg(args[0]!, ctx);
    const s = evalResultToString(r);
    if (s == null) return { kind: 'err' };
    return { kind: 'okStr', value: s.trim().replace(/\s+/g, ' ') };
  }

  if (up === 'AND' || up === 'И') {
    if (args.length === 0) return { kind: 'err' };
    for (const a of args) {
      const r = evaluateArg(a, ctx);
      if (r.kind === 'err') return { kind: 'err' };
      if (!isTruthy(r)) return { kind: 'ok', value: 0 };
    }
    return { kind: 'ok', value: 1 };
  }

  if (up === 'OR' || up === 'ИЛИ') {
    if (args.length === 0) return { kind: 'err' };
    for (const a of args) {
      const r = evaluateArg(a, ctx);
      if (r.kind === 'err') return { kind: 'err' };
      if (isTruthy(r)) return { kind: 'ok', value: 1 };
    }
    return { kind: 'ok', value: 0 };
  }

  if (up === 'CONCATENATE' || up === 'СЦЕПИТЬ' || up === 'CONCAT') {
    if (args.length === 0) return { kind: 'okStr', value: '' };
    let acc = '';
    for (const a of args) {
      const r = evaluateArg(a, ctx);
      const s = evalResultToString(r);
      if (s == null) return { kind: 'err' };
      acc += s;
    }
    return { kind: 'okStr', value: acc };
  }

  if (up === 'VLOOKUP' || up === 'ВПР') {
    if (args.length < 3 || args.length > 4) return { kind: 'err' };
    const lookupRes = evaluateArg(args[0]!, ctx);
    const lookupStr = evalResultToString(lookupRes);
    if (lookupStr == null) return { kind: 'err' };
    const tableArg = args[1]!.trim();
    const rangeM = tableArg.match(/^([^:]+)\s*:\s*([^:]+)$/);
    if (!rangeM) return { kind: 'err' };
    const a = rangeM[1]!.trim().replace(/\$/g, '');
    const b = rangeM[2]!.trim().replace(/\$/g, '');
    const bounds = rangeBounds(a, b);
    if (!bounds) return { kind: 'err' };
    const colIdxRes = evaluateArg(args[2]!, ctx);
    if (colIdxRes.kind !== 'ok') return { kind: 'err' };
    const colIdx = Math.round(colIdxRes.value);
    const span = bounds.c1 - bounds.c0 + 1;
    if (colIdx < 1 || colIdx > span || !Number.isFinite(colIdx)) return { kind: 'err' };
    const targetCol = bounds.c0 + colIdx - 1;

    const lookupNum = parseNumberLoose(lookupStr);

    for (let r = bounds.r0; r <= bounds.r1; r++) {
      const raw0 = getCellRaw(ctx.table, r, bounds.c0);
      const keyCell = cellKey(r, bounds.c0);
      let compareStr: string;
      if (raw0.trim().startsWith('=')) {
        const sub = evaluateFormulaInner(raw0.slice(1).trim(), { ...ctx, selfKey: keyCell });
        const s = evalResultToString(sub);
        if (s == null) continue;
        compareStr = s;
      } else {
        compareStr = raw0.trim();
      }
      const cmpNum = parseNumberLoose(compareStr);
      const match =
        lookupNum != null && cmpNum != null
          ? lookupNum === cmpNum
          : compareStr.trim() === lookupStr.trim();
      if (!match) continue;

      const valRaw = getCellRaw(ctx.table, r, targetCol);
      const vk = cellKey(r, targetCol);
      if (valRaw.trim().startsWith('=')) {
        if (vk === ctx.selfKey) return { kind: 'err' };
        return evaluateFormulaInner(valRaw.slice(1).trim(), { ...ctx, selfKey: vk });
      }
      const n = parseNumberLoose(valRaw);
      if (n != null) return { kind: 'ok', value: n };
      if (valRaw.trim() === '') return { kind: 'err' };
      return { kind: 'okStr', value: valRaw.trim() };
    }
    return { kind: 'err' };
  }

  return { kind: 'err' };
}

function applyFunction(name: string, inner: string, ctx: EvalCtx): EvalResult {
  const multi = applyMultiArgFunction(name, inner, ctx);
  if (multi.kind !== 'err') return multi;
  return applyRangeAgg(name, inner, ctx);
}

/** Сравнение, конкатенация &, арифметика, строки в кавычках, ссылки A1. */
function evaluateArithmetic(expr: string, ctx: EvalCtx): EvalResult {
  const s = expr.replace(/\s/g, '');
  if (s === '') return { kind: 'err' };

  let i = 0;
  const peek = () => s[i];

  function parseAtom(): EvalResult {
    if (peek() === '(') {
      i++;
      const inner = parseComparison();
      if (inner.kind === 'err') return inner;
      if (peek() !== ')') return { kind: 'err' };
      i++;
      return inner;
    }
    const q = peek();
    if (q === '"' || q === "'") {
      i++;
      const quote = q;
      const start = i;
      while (i < s.length && s[i] !== quote) i++;
      if (i >= s.length) return { kind: 'err' };
      const str = s.slice(start, i);
      i++;
      return { kind: 'okStr', value: str };
    }
    const mNum = s.slice(i).match(/^[-+]?(?:\d+\.?\d*|\.\d+)/);
    if (mNum) {
      i += mNum[0].length;
      const n = Number(mNum[0].replace(',', '.'));
      if (!Number.isFinite(n)) return { kind: 'err' };
      return { kind: 'ok', value: n };
    }
    const mRef = s.slice(i).match(/(\$?)([A-Za-z]+)(\$?)(\d+)/);
    if (!mRef) return { kind: 'err' };
    i += mRef[0].length;
    const ref = `${mRef[2]}${mRef[4]}`;
    return resolveRefValue(ref, ctx);
  }

  function parseUnary(): EvalResult {
    if (peek() === '+') {
      i++;
      return parseUnary();
    }
    if (peek() === '-') {
      i++;
      const v = parseUnary();
      if (v.kind === 'err') return v;
      if (v.kind === 'okStr') return { kind: 'err' };
      return { kind: 'ok', value: -v.value };
    }
    return parsePowRight();
  }

  function parsePowRight(): EvalResult {
    let left = parseAtom();
    if (left.kind === 'err') return left;
    if (peek() === '^') {
      i++;
      const right = parseUnary();
      if (right.kind === 'err') return right;
      if (left.kind === 'okStr' || right.kind === 'okStr') return { kind: 'err' };
      return { kind: 'ok', value: Math.pow(left.value, right.value) };
    }
    return left;
  }

  function parseTerm(): EvalResult {
    let left = parseUnary();
    if (left.kind === 'err') return left;
    while (peek() === '*' || peek() === '/') {
      const op = peek()!;
      i++;
      const right = parseUnary();
      if (right.kind === 'err') return right;
      if (left.kind === 'okStr' || right.kind === 'okStr') return { kind: 'err' };
      if (op === '/' && right.value === 0) return { kind: 'err' };
      left = { kind: 'ok', value: op === '*' ? left.value * right.value : left.value / right.value };
    }
    return left;
  }

  function parseExpr(): EvalResult {
    let left = parseTerm();
    if (left.kind === 'err') return left;
    while (peek() === '+' || peek() === '-') {
      const op = peek()!;
      i++;
      const right = parseTerm();
      if (right.kind === 'err') return right;
      if (left.kind === 'okStr' || right.kind === 'okStr') return { kind: 'err' };
      left = { kind: 'ok', value: op === '+' ? left.value + right.value : left.value - right.value };
    }
    return left;
  }

  function parseConcat(): EvalResult {
    let left = parseExpr();
    if (left.kind === 'err') return left;
    while (peek() === '&') {
      i++;
      const right = parseExpr();
      if (right.kind === 'err') return right;
      const a = evalResultToString(left);
      const b = evalResultToString(right);
      if (a == null || b == null) return { kind: 'err' };
      left = { kind: 'okStr', value: a + b };
    }
    return left;
  }

  function parseComparison(): EvalResult {
    let left = parseConcat();
    if (left.kind === 'err') return left;
    const rest = s.slice(i);
    let op: string | null = null;
    let len = 0;
    if (rest.startsWith('==')) {
      op = '==';
      len = 2;
    } else if (rest.startsWith('!=')) {
      op = '!=';
      len = 2;
    } else if (rest.startsWith('<=')) {
      op = '<=';
      len = 2;
    } else if (rest.startsWith('>=')) {
      op = '>=';
      len = 2;
    } else if (rest.startsWith('<')) {
      op = '<';
      len = 1;
    } else if (rest.startsWith('>')) {
      op = '>';
      len = 1;
    }
    if (!op) return left;
    i += len;
    const right = parseConcat();
    if (right.kind === 'err') return right;
    const sa = evalResultToString(left);
    const sb = evalResultToString(right);
    if (sa != null && sb != null) {
      let cmp = false;
      if (op === '==') cmp = sa === sb;
      else if (op === '!=') cmp = sa !== sb;
      else {
        const na = parseNumberLoose(sa);
        const nb = parseNumberLoose(sb);
        if (na != null && nb != null) {
          if (op === '<') cmp = na < nb;
          else if (op === '>') cmp = na > nb;
          else if (op === '<=') cmp = na <= nb;
          else if (op === '>=') cmp = na >= nb;
          else return { kind: 'err' };
        } else {
          if (op === '<') cmp = sa < sb;
          else if (op === '>') cmp = sa > sb;
          else if (op === '<=') cmp = sa <= sb;
          else if (op === '>=') cmp = sa >= sb;
          else return { kind: 'err' };
        }
      }
      return { kind: 'ok', value: cmp ? 1 : 0 };
    }
    if (left.kind !== 'ok' || right.kind !== 'ok') return { kind: 'err' };
    const a = left.value;
    const b = right.value;
    let cmp = false;
    switch (op) {
      case '==':
        cmp = a === b;
        break;
      case '!=':
        cmp = a !== b;
        break;
      case '<':
        cmp = a < b;
        break;
      case '>':
        cmp = a > b;
        break;
      case '<=':
        cmp = a <= b;
        break;
      case '>=':
        cmp = a >= b;
        break;
      default:
        return { kind: 'err' };
    }
    return { kind: 'ok', value: cmp ? 1 : 0 };
  }

  const out = parseComparison();
  if (out.kind === 'err') return out;
  if (i < s.length) return { kind: 'err' };
  return out;
}

function evaluateFormulaInner(expr: string, ctx: EvalCtx): EvalResult {
  const e = expr.trim();
  if (e === '') return { kind: 'err' };

  const funcMatch = e.match(/^(\p{L}+)\s*\(([\s\S]*)$/u);
  if (funcMatch) {
    const name = funcMatch[1]!;
    const rest = funcMatch[2]!;
    let depth = 1;
    let end = -1;
    for (let j = 0; j < rest.length; j++) {
      const ch = rest[j]!;
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }
    if (end < 0) return { kind: 'err' };
    const inner = rest.slice(0, end);
    const after = rest.slice(end + 1).trim();
    if (after !== '') return { kind: 'err' };
    return applyFunction(name, inner, ctx);
  }

  const refOnly = parseA1(e);
  if (refOnly) {
    return resolveRefValue(e, ctx);
  }

  return evaluateArithmetic(e, ctx);
}

/** Вычислить отображаемое значение одной ячейки (заголовок: excelRow 1; данные: excelRow 2+). */
export function evaluateCellDisplay(
  table: JournalTableSnapshot,
  excelRow: number,
  col: number
): string {
  const raw = getCellRaw(table, excelRow, col).trim();
  if (!raw.startsWith('=')) return raw;
  const selfKey = cellKey(excelRow, col);
  const visiting = new Set<string>();
  const res = evaluateFormulaInner(raw.slice(1).trim(), { table, selfKey, visiting });
  if (res.kind === 'err') return TABLE_ERR;
  if (res.kind === 'okStr') return res.value;
  const x = res.value;
  return formatNumberForDisplay(x);
}
