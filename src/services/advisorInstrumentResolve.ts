import type { FlatMarketInstrument } from '../constants/marketPresets';
import { presetCategoryFor } from '../constants/marketPresets';
import type { Holding } from '../types';
import { normalizeUserText } from '../utils/advisorUserText';
import { findUniquePresetByProductQuery, matchPresetByIntelSubject } from './advisorCompanyIntel';
import { extractWikipediaIntelSubject } from './wikipediaBrief';

const SHORT_PRESET_HINTS: { re: RegExp; market: FlatMarketInstrument['market']; symbol: string }[] = [
  {
    re: /\b(sber|sberp)\b|сбербанк|(?:^|\s)сбер(?:\s|банк|$|[.,!?])/i,
    market: 'moex',
    symbol: 'SBER',
  },
  { re: /\bgazp\b|газпром/i, market: 'moex', symbol: 'GAZP' },
  { re: /\blkoh\b|лукойл/i, market: 'moex', symbol: 'LKOH' },
  { re: /\brosn\b|роснефть/i, market: 'moex', symbol: 'ROSN' },
  { re: /\byndx\b|яндекс/i, market: 'moex', symbol: 'YNDX' },
  { re: /\bmoex\b|мосбирж/i, market: 'moex', symbol: 'MOEX' },
  {
    re: /\baapl\b|(?:^|\s)(apple|эпл|эппл|аппл)(?:\s|$|[.,!?])/i,
    market: 'global',
    symbol: 'AAPL',
  },
  { re: /\bmsft\b|микрософт|microsoft/i, market: 'global', symbol: 'MSFT' },
  { re: /\bbtc(usdt)?\b|биткоин|биткойн/i, market: 'crypto', symbol: 'BTCUSDT' },
  { re: /\beth(usdt)?\b|эфир(иум)?|эфириум/i, market: 'crypto', symbol: 'ETHUSDT' },
  { re: /\btsla\b|тесла/i, market: 'global', symbol: 'TSLA' },
  { re: /\bnvda\b|нвидиа/i, market: 'global', symbol: 'NVDA' },
];

/**
 * Сопоставить короткую фразу («сбер», «GAZP», тикер из портфеля) с инструментом из пресетов.
 */
export function resolveInstrumentFromUserPhrase(
  phraseRaw: string,
  fullUserText: string,
  presets: FlatMarketInstrument[],
  holdings: Holding[]
): FlatMarketInstrument | null {
  const phrase = phraseRaw.trim();
  if (!phrase) return null;
  const q = normalizeUserText(phrase);

  for (const h of SHORT_PRESET_HINTS) {
    if (h.re.test(phrase) || h.re.test(q)) {
      const pr = presets.find((p) => p.market === h.market && p.symbol.toUpperCase() === h.symbol.toUpperCase());
      if (pr) return pr;
    }
  }

  for (const h of holdings) {
    const sym = h.symbol.toUpperCase();
    if (sym.length < 2) continue;
    const esc = sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${esc}\\b`, 'i').test(phrase) || new RegExp(`\\b${esc}\\b`, 'i').test(fullUserText)) {
      const pres = presets.find((p) => p.symbol.toUpperCase() === sym);
      if (pres) return pres;
      return {
        label: h.name,
        symbol: h.symbol,
        market: h.market,
        cat: presetCategoryFor(h.market, h.symbol),
      };
    }
  }

  for (const p of presets) {
    const sym = p.symbol.toUpperCase();
    const esc = sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${esc}\\b`, 'i').test(phrase)) return p;
  }

  const extracted = extractWikipediaIntelSubject(phrase, q);
  if (extracted && extracted.length >= 2) {
    const by = matchPresetByIntelSubject(extracted, presets) ?? findUniquePresetByProductQuery(extracted, presets);
    if (by) return by;
  }

  const loose = findUniquePresetByProductQuery(q, presets);
  if (loose) return loose;

  return matchPresetByIntelSubject(phrase, presets) ?? null;
}
