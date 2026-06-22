import type { FlatMarketInstrument } from '../constants/marketPresets';
import { presetCategoryFor } from '../constants/marketPresets';
import { matchAppIntelFeatureId } from '../constants/appProductIntel';
import { normalizeUserText } from '../utils/advisorUserText';
import type { Holding } from '../types';
import {
  findUniquePresetByProductQuery,
  isListedInstrumentForIntelCard,
  matchPresetByIntelSubject,
} from './advisorCompanyIntel';
import {
  englishWikipediaSearchQuery,
  extractWikipediaIntelSubject,
  wikipediaEnglishHintForSubjectPhrase,
} from './wikipediaBrief';
import { wantsCompareLexeme } from './advisorCompareIntel';

export type PublicIntelTarget =
  | { kind: 'app' }
  | { kind: 'app_feature'; featureId: string }
  | { kind: 'wiki'; searchRu: string; searchEn: string; caption: string }
  | { kind: 'company_card'; instrument: FlatMarketInstrument };

function publicIntelTargetForInstrument(p: FlatMarketInstrument): PublicIntelTarget {
  if (isListedInstrumentForIntelCard(p)) return { kind: 'company_card', instrument: p };
  return {
    kind: 'wiki',
    searchRu: p.label,
    searchEn: englishWikipediaSearchQuery(p),
    caption: `${p.label} (${p.symbol})`,
  };
}

/** Совпадение токена из названия пресета с запросом (без ложных «сбер» внутри «сбербанк» для коротких слов). */
function queryMentionsLabelToken(q: string, word: string): boolean {
  const w = word.toLowerCase();
  if (w.length < 4) return false;
  const tokens = q.split(/\s+/).map((x) => x.replace(/^[.,!?;:()«»"'’\-]+|[.,!?;:()«»"'’\-]+$/g, ''));
  if (tokens.some((t) => t === w)) return true;
  if (w.length >= 6) return q.includes(w);
  return false;
}

/**
 * Распознаёт запросы вида «что такое SBER», «расскажи про InvestT», тикеры из пресетов/портфеля.
 * Не обрабатывает сравнение двух объектов — см. parseCompareIntelIntent.
 */
export function parsePublicIntelIntent(
  text: string,
  presets: FlatMarketInstrument[],
  holdings: Holding[]
): PublicIntelTarget | null {
  const q = normalizeUserText(text);
  if (wantsCompareLexeme(q)) return null;
  const mentionsInvestt = /(инвестт|investt|инвест\s*t\b)/.test(q);

  const wantsWiki =
    /(что такое|что за|кто так|расскажи(\s+мне)?\s+про|расскажи\s+о|расскажите\s+про|дай\s+инфу\s+про|дай\s+информаци[юи]\s+про|нужн[ао]\s+инф|нужн[ао]\s+информац|интересует|что\s+знаешь\s+про|что\s+вы\s+знаете\s+про|поясни про|кратко про|объясни(\s+мне)?\s+что\s+такое|опиши(\s+мне)?\s+что\s+такое|опишите\s+про|из википеди|из интернет|из сети|справк|википед|энциклоп|о компании|что известно про|узнай про|найди про|расскажи\s+кратко)/.test(
      q
    );

  const wantsAppPhrase =
    mentionsInvestt ||
    /(что это за (прилож|продукт|сервис)|что за прилож|наше прилож|этот продукт|про это приложени|что за такое invest)/.test(q) ||
    (/(что такое|что за)\s+(это\s+)?(приложени|сервис|продукт)\b/.test(q) && !/(компани|банк|акци|тикер|бумаг)/.test(q));

  if (wantsAppPhrase && (wantsWiki || /(прилож|продукт|сервис)/.test(q))) {
    if (!/(сбер|sber|gazp|акци|тикер|компани|бумаг|эмитент|aapl|apple|btc|lukoil|лукойл)/i.test(q)) {
      return { kind: 'app' };
    }
  }
  if (mentionsInvestt && wantsWiki) return { kind: 'app' };

  if (!wantsWiki && !/(что за компани|что за акци|что за бумаг|что за тикер)/.test(q)) return null;

  if (/(разбери|анализир|купить|продать|лимитн|заявк)/.test(q) && !/(википед|из интернет|справк про)/.test(q)) return null;

  if (wantsWiki) {
    const featId = matchAppIntelFeatureId(q, text);
    if (featId) return { kind: 'app_feature', featureId: featId };
  }

  const shortPresets: { re: RegExp; market: FlatMarketInstrument['market']; symbol: string }[] = [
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
  for (const h of shortPresets) {
    if (h.re.test(text) || h.re.test(q)) {
      const pr = presets.find((p) => p.market === h.market && p.symbol.toUpperCase() === h.symbol.toUpperCase());
      if (pr) return publicIntelTargetForInstrument(pr);
    }
  }

  for (const h of holdings) {
    const sym = h.symbol.toUpperCase();
    if (sym.length < 2) continue;
    const esc = sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${esc}\\b`, 'i').test(text)) {
      const pres = presets.find((p) => p.symbol.toUpperCase() === sym);
      if (pres) {
        return publicIntelTargetForInstrument(pres);
      }
      const fake: FlatMarketInstrument = {
        label: h.name,
        symbol: h.symbol,
        market: h.market,
        cat: presetCategoryFor(h.market, h.symbol),
      };
      return publicIntelTargetForInstrument(fake);
    }
  }

  for (const p of presets) {
    const sym = p.symbol.toUpperCase();
    const esc = sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${esc}\\b`, 'i').test(text)) {
      return publicIntelTargetForInstrument(p);
    }
  }

  const extracted = extractWikipediaIntelSubject(text, q);
  if (extracted && extracted.length >= 2) {
    const el = extracted.toLowerCase();
    const byLabel = presets.find((p) => p.label.toLowerCase() === el || p.symbol.toLowerCase() === el);
    if (byLabel) {
      return publicIntelTargetForInstrument(byLabel);
    }
    const looseEx = findUniquePresetByProductQuery(extracted, presets);
    if (looseEx) return publicIntelTargetForInstrument(looseEx);
    const byNick = matchPresetByIntelSubject(extracted, presets);
    if (byNick) return publicIntelTargetForInstrument(byNick);
    return {
      kind: 'wiki',
      searchRu: extracted,
      searchEn: wikipediaEnglishHintForSubjectPhrase(extracted) ?? '',
      caption: extracted,
    };
  }

  if (wantsWiki || /кратко\s+про/i.test(q)) {
    const stripped = q
      .replace(
        /^(?:что\s+такое|что\s+за|расскажи(?:\s+мне)?\s+про|расскажи(?:\s+мне)?\s+о|инфо\s+про|справка\s+про|кратко\s+про|поясни\s+про|узнай\s+про|найди\s+про|объясни(?:\s+мне)?\s+что\s+такое|опиши(?:\s+мне)?\s+что\s+такое)\s+/i,
        ''
      )
      .trim();
    if (stripped.length >= 2 && stripped.length <= 48) {
      const looseQ = findUniquePresetByProductQuery(stripped, presets);
      if (looseQ) return publicIntelTargetForInstrument(looseQ);
    }
  }

  for (const p of presets) {
    const parts = p.label
      .toLowerCase()
      .split(/[\s&().,/+—\-]+/)
      .filter((w) => w.length >= 4);
    const seen = new Set<string>();
    for (const w of parts) {
      if (seen.has(w)) continue;
      seen.add(w);
      if (queryMentionsLabelToken(q, w)) {
        return publicIntelTargetForInstrument(p);
      }
    }
  }

  return null;
}
