/**
 * Команды «Разбери #N» / «Сравни #N и #M» по нумерации из последнего списка ассистента или топа рынка.
 */

export type TopRankCmd =
  | { kind: 'analyze'; a: number; scope: 'all' | 'rf' | 'global' | 'crypto' }
  | { kind: 'compare'; a: number; b: number; scope: 'all' | 'rf' | 'global' | 'crypto' };

export function parseTopRankCommand(text: string): TopRankCmd | null {
  const q = text.toLowerCase();
  const scope: TopRankCmd['scope'] =
    /крипт|crypto|btc|eth/.test(q) ? 'crypto' : /global|миров|зарубеж/.test(q) ? 'global' : /рф|росси|moex/.test(q) ? 'rf' : 'all';
  const cmp = /сравн(?:и|ить)?\s*#?(\d+)\s*(?:и|vs|против)\s*#?(\d+)/.exec(q);
  if (cmp) {
    const a = Number(cmp[1]);
    const b = Number(cmp[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) return { kind: 'compare', a, b, scope };
  }
  const one = /(разбер(?:и|ить|ем)|анализ(?:ируй)?|покажи|разбор)\s*#?(\d+)/.exec(q);
  if (one) {
    const a = Number(one[2]);
    if (Number.isFinite(a) && a > 0) return { kind: 'analyze', a, scope };
  }
  return null;
}
