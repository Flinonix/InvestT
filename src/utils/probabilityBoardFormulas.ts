/**
 * Формулы для калькулятора «Теория вероятностей» на доске ежедневника.
 * Ввод — строки из полей; парсинг с поддержкой запятой как десятичного разделителя.
 */

import type { ProbabilityCalculatorSnapshot } from '../journal/journalTypes';

export type ProbabilityPresetId =
  | 'binom_eq'
  | 'binom_le'
  | 'binom_ge'
  | 'comb'
  | 'perm'
  | 'poisson'
  | 'hypergeom'
  | 'bayes';

export type ProbabilityComputeResult =
  | { ok: true; main: string; detail?: string }
  | { ok: false; error: string };

export type ProbabilityPresetFieldDef = {
  key: string;
  label: string;
  placeholder?: string;
};

export type ProbabilityPresetDef = {
  id: ProbabilityPresetId;
  title: string;
  /** Короткая подсказка для списка и свёрнутого стикера */
  shortHelp: string;
  /** Строка с формулой / смыслом */
  formulaLine: string;
  fields: ProbabilityPresetFieldDef[];
  defaultFields: Record<string, string>;
};

function parseNum(raw: string): number | null {
  const t = raw.trim().replace(/\s/g, '').replace(',', '.');
  if (t === '' || t === '-' || t === '+') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function parseIntStrict(raw: string): number | null {
  const n = parseNum(raw);
  if (n == null) return null;
  const i = Math.round(n);
  return Math.abs(n - i) < 1e-9 && i >= 0 ? i : null;
}

/** log C(n,k) для устойчивости */
function logBinomialCoefficient(n: number, k: number): number {
  if (k < 0 || k > n || n < 0) return NaN;
  if (k === 0 || k === n) return 0;
  k = Math.min(k, n - k);
  let s = 0;
  for (let i = 0; i < k; i++) s += Math.log(n - i) - Math.log(i + 1);
  return s;
}

function binomialPMFLog(n: number, k: number, p: number): number {
  if (p <= 0 || p >= 1 || k < 0 || k > n) return NaN;
  return logBinomialCoefficient(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p);
}

function binomialPMF(n: number, k: number, p: number): number {
  const l = binomialPMFLog(n, k, p);
  return Number.isFinite(l) ? Math.exp(l) : NaN;
}

function binomialCDFUpTo(n: number, kMax: number, p: number): number {
  let s = 0;
  for (let i = 0; i <= kMax; i++) {
    const v = binomialPMF(n, i, p);
    if (Number.isFinite(v)) s += v;
  }
  return s;
}

/** Точное C(n,k) для небольших значений; иначе через exp(log) */
function combinationExactOrApprox(n: number, k: number): { value: number; exact: boolean } {
  if (k < 0 || k > n) return { value: NaN, exact: false };
  if (k === 0 || k === n) return { value: 1, exact: true };
  k = Math.min(k, n - k);
  if (n <= 30) {
    let r = 1;
    for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
    return { value: Math.round(r), exact: true };
  }
  const l = logBinomialCoefficient(n, k);
  return { value: Math.exp(l), exact: false };
}

function factorialApprox(n: number): number {
  if (n < 0 || n > 170) return NaN;
  if (n <= 1) return 1;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function poissonPMF(k: number, lambda: number): number {
  if (lambda < 0 || k < 0 || !Number.isInteger(k)) return NaN;
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / factorialApprox(k);
}

function hypergeomPMF(N: number, K: number, n: number, k: number): number {
  if (k < 0 || k > n || k > K || n - k > N - K || N <= 0) return NaN;
  const c1 = combinationExactOrApprox(K, k).value;
  const c2 = combinationExactOrApprox(N - K, n - k).value;
  const c3 = combinationExactOrApprox(N, n).value;
  if (!Number.isFinite(c1) || !Number.isFinite(c2) || !Number.isFinite(c3) || c3 === 0) return NaN;
  return (c1 * c2) / c3;
}

function fmtProb(x: number): string {
  if (!Number.isFinite(x)) return '—';
  if (x < 1e-4 || x > 1 - 1e-4) return x.toExponential(4);
  return (x * 100).toFixed(4) + '% (' + x.toFixed(6) + ')';
}

function fmtNum(x: number): string {
  if (!Number.isFinite(x)) return '—';
  if (Math.abs(x) >= 1e6 || (Math.abs(x) < 1e-4 && x !== 0)) return x.toExponential(6);
  return Number.isInteger(x) && Math.abs(x) < 1e12 ? String(Math.round(x)) : x.toLocaleString('ru-RU', { maximumFractionDigits: 10 });
}

export const PROBABILITY_PRESETS: ProbabilityPresetDef[] = [
  {
    id: 'binom_eq',
    title: 'Биномиальное: P(X = k)',
    shortHelp: 'Ровно k успехов из n',
    formulaLine: 'P(X = k) = C(n,k) · p^k · (1−p)^(n−k)',
    fields: [
      { key: 'n', label: 'n (испытаний)', placeholder: '10' },
      { key: 'k', label: 'k (успехов)', placeholder: '3' },
      { key: 'p', label: 'p (вероятность успеха)', placeholder: '0,5' },
    ],
    defaultFields: { n: '10', k: '3', p: '0.5' },
  },
  {
    id: 'binom_le',
    title: 'Биномиальное: P(X ≤ k)',
    shortHelp: 'Не больше k успехов',
    formulaLine: 'P(X ≤ k) = Σ(i=0..k) C(n,i) p^i (1−p)^(n−i)',
    fields: [
      { key: 'n', label: 'n', placeholder: '10' },
      { key: 'k', label: 'k', placeholder: '4' },
      { key: 'p', label: 'p', placeholder: '0,5' },
    ],
    defaultFields: { n: '10', k: '4', p: '0.5' },
  },
  {
    id: 'binom_ge',
    title: 'Биномиальное: P(X ≥ k)',
    shortHelp: 'Не меньше k успехов',
    formulaLine: 'P(X ≥ k) = 1 − P(X ≤ k−1)',
    fields: [
      { key: 'n', label: 'n', placeholder: '10' },
      { key: 'k', label: 'k', placeholder: '5' },
      { key: 'p', label: 'p', placeholder: '0,5' },
    ],
    defaultFields: { n: '10', k: '5', p: '0.5' },
  },
  {
    id: 'comb',
    title: 'Сочетания C(n, k)',
    shortHelp: 'Сколько способов выбрать k из n',
    formulaLine: 'C(n,k) = n! / (k! (n−k)!)',
    fields: [
      { key: 'n', label: 'n', placeholder: '10' },
      { key: 'k', label: 'k', placeholder: '3' },
    ],
    defaultFields: { n: '10', k: '3' },
  },
  {
    id: 'perm',
    title: 'Размещения A(n, k)',
    shortHelp: 'Упорядоченные k из n',
    formulaLine: 'A(n,k) = n! / (n−k)!',
    fields: [
      { key: 'n', label: 'n', placeholder: '10' },
      { key: 'k', label: 'k', placeholder: '3' },
    ],
    defaultFields: { n: '10', k: '3' },
  },
  {
    id: 'poisson',
    title: 'Пуассон: P(X = k)',
    shortHelp: 'Редкие события, λ — среднее за интервал',
    formulaLine: 'P(X = k) = λ^k e^(−λ) / k!',
    fields: [
      { key: 'lambda', label: 'λ (лямбда)', placeholder: '2' },
      { key: 'k', label: 'k', placeholder: '3' },
    ],
    defaultFields: { lambda: '2', k: '3' },
  },
  {
    id: 'hypergeom',
    title: 'Гипергеометрическое P(X = k)',
    shortHelp: 'Выбор без возвращения из конечной популяции',
    formulaLine: 'P(X=k) = C(K,k) C(N−K,n−k) / C(N,n)',
    fields: [
      { key: 'N', label: 'N (всего)', placeholder: '52' },
      { key: 'K', label: 'K («успешных»)', placeholder: '13' },
      { key: 'n', label: 'n (берём)', placeholder: '5' },
      { key: 'k', label: 'k (успехов в выборке)', placeholder: '2' },
    ],
    defaultFields: { N: '52', K: '13', n: '5', k: '2' },
  },
  {
    id: 'bayes',
    title: 'Формула Байеса P(A|B)',
    shortHelp: 'Апостериорная вероятность гипотезы',
    formulaLine: 'P(A|B) = P(B|A)·P(A) / (P(B|A)P(A) + P(B|¬A)(1−P(A)))',
    fields: [
      { key: 'pA', label: 'P(A)', placeholder: '0,01' },
      { key: 'pBgivenA', label: 'P(B|A)', placeholder: '0,95' },
      { key: 'pBgivenNotA', label: 'P(B|¬A)', placeholder: '0,05' },
    ],
    defaultFields: { pA: '0.01', pBgivenA: '0.95', pBgivenNotA: '0.05' },
  },
];

const PRESET_BY_ID: Record<string, ProbabilityPresetDef> = Object.fromEntries(
  PROBABILITY_PRESETS.map((p) => [p.id, p])
);

export function getProbabilityPreset(id: string): ProbabilityPresetDef | undefined {
  return PRESET_BY_ID[id];
}

export function computeProbabilityResult(presetId: string, fields: Record<string, string>): ProbabilityComputeResult {
  const preset = getProbabilityPreset(presetId);
  if (!preset) return { ok: false, error: 'Неизвестная функция' };

  try {
    switch (preset.id) {
      case 'binom_eq': {
        const n = parseIntStrict(fields.n ?? '');
        const k = parseIntStrict(fields.k ?? '');
        const p = parseNum(fields.p ?? '');
        if (n == null || k == null || p == null) return { ok: false, error: 'Заполните n, k, p' };
        if (n > 500) return { ok: false, error: 'n не больше 500 для точного расчёта' };
        if (k > n || p < 0 || p > 1) return { ok: false, error: 'Нужно 0 ≤ k ≤ n, 0 ≤ p ≤ 1' };
        const px = binomialPMF(n, k, p);
        if (!Number.isFinite(px)) return { ok: false, error: 'Не удалось посчитать' };
        return { ok: true, main: fmtProb(px), detail: `P(X = ${k}) при n=${n}, p=${p}` };
      }
      case 'binom_le': {
        const n = parseIntStrict(fields.n ?? '');
        const k = parseIntStrict(fields.k ?? '');
        const p = parseNum(fields.p ?? '');
        if (n == null || k == null || p == null) return { ok: false, error: 'Заполните n, k, p' };
        if (n > 500) return { ok: false, error: 'n не больше 500' };
        if (k > n || p < 0 || p > 1) return { ok: false, error: 'Проверьте 0 ≤ k ≤ n, p ∈ [0,1]' };
        const cdf = binomialCDFUpTo(n, k, p);
        return { ok: true, main: fmtProb(cdf), detail: `P(X ≤ ${k})` };
      }
      case 'binom_ge': {
        const n = parseIntStrict(fields.n ?? '');
        const k = parseIntStrict(fields.k ?? '');
        const p = parseNum(fields.p ?? '');
        if (n == null || k == null || p == null) return { ok: false, error: 'Заполните n, k, p' };
        if (n > 500) return { ok: false, error: 'n не больше 500' };
        if (k > n || p < 0 || p > 1) return { ok: false, error: 'Проверьте границы' };
        const ple = k <= 0 ? 0 : binomialCDFUpTo(n, k - 1, p);
        const ge = 1 - ple;
        return { ok: true, main: fmtProb(ge), detail: `P(X ≥ ${k}) = 1 − P(X ≤ ${k - 1})` };
      }
      case 'comb': {
        const n = parseIntStrict(fields.n ?? '');
        const k = parseIntStrict(fields.k ?? '');
        if (n == null || k == null) return { ok: false, error: 'Введите целые n и k' };
        if (k > n) return { ok: false, error: 'Нужно k ≤ n' };
        const { value, exact } = combinationExactOrApprox(n, k);
        if (!Number.isFinite(value)) return { ok: false, error: 'Не удалось посчитать' };
        return {
          ok: true,
          main: fmtNum(value) + (exact ? '' : ' (прибл.)'),
          detail: `C(${n}, ${k})`,
        };
      }
      case 'perm': {
        const n = parseIntStrict(fields.n ?? '');
        const k = parseIntStrict(fields.k ?? '');
        if (n == null || k == null) return { ok: false, error: 'Введите целые n и k' };
        if (k > n) return { ok: false, error: 'Нужно k ≤ n' };
        let r = 1;
        for (let i = 0; i < k; i++) r *= n - i;
        return { ok: true, main: fmtNum(r), detail: `A(${n}, ${k})` };
      }
      case 'poisson': {
        const lambda = parseNum(fields.lambda ?? '');
        const k = parseIntStrict(fields.k ?? '');
        if (lambda == null || k == null) return { ok: false, error: 'Заполните λ и k' };
        if (lambda < 0 || k > 300) return { ok: false, error: 'λ ≥ 0, k не больше 300' };
        const px = poissonPMF(k, lambda);
        return { ok: true, main: fmtProb(px), detail: `λ = ${lambda}` };
      }
      case 'hypergeom': {
        const N = parseIntStrict(fields.N ?? '');
        const K = parseIntStrict(fields.K ?? '');
        const n = parseIntStrict(fields.n ?? '');
        const k = parseIntStrict(fields.k ?? '');
        if (N == null || K == null || n == null || k == null) return { ok: false, error: 'Заполните N, K, n, k' };
        if (K > N || n > N || k > K || k > n || n - k > N - K) return { ok: false, error: 'Несовместные параметры' };
        const px = hypergeomPMF(N, K, n, k);
        if (!Number.isFinite(px)) return { ok: false, error: 'Не удалось посчитать' };
        return { ok: true, main: fmtProb(px), detail: `N=${N}, K=${K}, выборка n=${n}` };
      }
      case 'bayes': {
        const pA = parseNum(fields.pA ?? '');
        const pBgivenA = parseNum(fields.pBgivenA ?? '');
        const pBgivenNotA = parseNum(fields.pBgivenNotA ?? '');
        if (pA == null || pBgivenA == null || pBgivenNotA == null) return { ok: false, error: 'Заполните все три вероятности' };
        if (pA < 0 || pA > 1 || pBgivenA < 0 || pBgivenA > 1 || pBgivenNotA < 0 || pBgivenNotA > 1) {
          return { ok: false, error: 'Вероятности должны быть от 0 до 1' };
        }
        const pB = pBgivenA * pA + pBgivenNotA * (1 - pA);
        if (pB <= 0) return { ok: false, error: 'P(B) = 0 — апостериор не определён' };
        const post = (pBgivenA * pA) / pB;
        return {
          ok: true,
          main: fmtProb(post),
          detail: `P(B) = ${fmtProb(pB)}`,
        };
      }
      default:
        return { ok: false, error: 'Неизвестный тип' };
    }
  } catch {
    return { ok: false, error: 'Ошибка вычисления' };
  }
}

export function defaultProbabilitySnapshot(): ProbabilityCalculatorSnapshot {
  const first = PROBABILITY_PRESETS[0]!;
  return {
    presetId: first.id,
    fields: { ...first.defaultFields },
  };
}

export function previewLineForProbability(snapshot: ProbabilityCalculatorSnapshot): string {
  const r = computeProbabilityResult(snapshot.presetId, snapshot.fields);
  if (r.ok) return r.main;
  return '—';
}
