import type { AdvisorPortfolioSnapshot } from './aiAdvisor';
import type { ExternalLiveSignals } from './externalSignals';
import { GLOSSARY_ENTRIES } from '../constants/glossary';
import { detectAdvisorUserLang } from '../utils/advisorIntents';
import { glossaryEntryDdgUrl, matchGlossaryInUserMessage } from '../utils/advisorGlossaryMatch';
import { formatAdvisorMathNumber, tryAdvisorMathScratchpad } from '../utils/advisorMathScratchpad';
import { extractWatchlistObservationLines } from '../utils/advisorSnapshot';
import { normalizeUserText } from '../utils/advisorUserText';
import { wantsWatchlistMentorDeepDive } from '../utils/advisorChatIntent';

export type AdvancedAdvisorMode = 'quick' | 'deep' | 'stress' | 'rebalance';

export type AdvancedAdvisorInput = {
  userText: string;
  mode: AdvancedAdvisorMode;
  snapshot: AdvisorPortfolioSnapshot | null;
  displayCurrency: 'RUB' | 'USD';
  holdingsCount: number;
  limitOrdersCount: number;
  watchlistCount: number;
  totalEquity: number;
  cashFree: number;
  positionsValue: number;
  unrealizedPnlPercent: number;
  usdRub: number | null;
  userScore: number;
  ratingLevel: string;
  targetEquityPct?: number | null;
  targetCashMinPct?: number | null;
  externalLive?: ExternalLiveSignals | null;
  previousSummary?: {
    riskScore?: number;
    baseScenarioPct?: number;
    focus?: string | null;
    mode?: AdvancedAdvisorMode;
  } | null;
  dialogStyle?: 'friendly' | 'coach' | 'concise' | 'quiz';
  userLearning?: {
    preferredDialogStyle?: 'friendly' | 'coach' | 'concise' | 'quiz';
    topIntents?: string[];
    recentReplyHashes?: string[];
  } | null;
  /** Показывать блок «симулятор / источники» в конце текста (по умолчанию true). */
  includeEducationalFooter?: boolean;
  /** Как в экране советника — формат ответа без GPT (локальные шаблоны). */
  replyFormatHint?: 'rookie_three_mistakes' | 'simplify_three_steps' | null;
  /** Предыдущий ответ ассистента (для «в три шага»). */
  lastAssistantPlain?: string | null;
};

export type AdvancedAdvisorOutput = {
  text: string;
  tasks: string[];
  alerts: string[];
  watchlistSuggestions: string[];
  rebalancingOptions: string[];
  sources: string[];
  simulation: {
    bull: { line: number[]; candles: { o: number; h: number; l: number; c: number }[] };
    base: { line: number[]; candles: { o: number; h: number; l: number; c: number }[] };
    bear: { line: number[]; candles: { o: number; h: number; l: number; c: number }[] };
    sideways: { line: number[]; candles: { o: number; h: number; l: number; c: number }[] };
    volatile: { line: number[]; candles: { o: number; h: number; l: number; c: number }[] };
  };
  summary: {
    riskScore: number;
    baseScenarioPct: number;
    focus: string | null;
    mode: AdvancedAdvisorMode;
    keyPoints: string[];
    confidence: number;
    compareScorecard?: { left: string; right: string; leftScore: number; rightScore: number } | null;
    followUps: string[];
  };
};

type ExternalMock = {
  regime: 'risk_on' | 'neutral' | 'risk_off';
  vix: number;
  dxy: number;
  oilBrent: number;
  marketBreadth: number;
  sentiment: 'positive' | 'mixed' | 'negative';
  catalyst: string;
};

function hashInt(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function buildExternalMock(seedText: string): ExternalMock {
  const h = hashInt(seedText);
  const vix = 12 + (h % 2100) / 100;
  const dxy = 97 + ((h >> 3) % 900) / 100;
  const oilBrent = 62 + ((h >> 5) % 4200) / 100;
  const breadth = 35 + ((h >> 7) % 5000) / 100;
  const r = h % 3;
  const regime: ExternalMock['regime'] = r === 0 ? 'risk_on' : r === 1 ? 'neutral' : 'risk_off';
  const sentiment: ExternalMock['sentiment'] = r === 0 ? 'positive' : r === 1 ? 'mixed' : 'negative';
  const catalyst = r === 0 ? 'рост аппетита к риску в глобальных активах' : r === 1 ? 'смешанный новостной фон и боковая динамика' : 'защитный спрос и осторожность участников рынка';
  return { regime, vix, dxy, oilBrent, marketBreadth: breadth, sentiment, catalyst };
}

function riskLabel(pct: number): string {
  if (pct >= 75) return 'высокий';
  if (pct >= 45) return 'умеренный';
  return 'низкий';
}

function computeConcentrationRisk(holdingsCount: number, limitOrdersCount: number): number {
  const base = holdingsCount <= 3 ? 82 : holdingsCount <= 7 ? 62 : holdingsCount <= 12 ? 46 : 34;
  const orderAdj = limitOrdersCount > 8 ? -4 : limitOrdersCount < 2 ? 6 : 0;
  return Math.max(0, Math.min(100, base + orderAdj));
}

function clamp(n: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, n));
}

function extractTickerHints(userText: string): string[] {
  const matches = userText.match(/\b[A-Z]{2,8}(?:\.[A-Z]{1,3})?\b/g) ?? [];
  const uniq: string[] = [];
  for (const m of matches) {
    if (!uniq.includes(m)) uniq.push(m);
    if (uniq.length >= 3) break;
  }
  return uniq;
}

function detectIntent(userText: string): {
  wantsRisk: boolean;
  wantsEntry: boolean;
  wantsCompare: boolean;
  wantsPlan: boolean;
  wantsRebalance: boolean;
} {
  const q = userText.toLowerCase();
  return {
    wantsRisk: /риск|просад|vol|волат|drawdown/.test(q),
    wantsEntry: /вход|точк|entry|когда покупать|докуп/.test(q),
    wantsCompare: /сравн|vs|против|или/.test(q),
    wantsPlan: /план|шаг|что делать|дальше/.test(q),
    wantsRebalance: /ребаланс|структур|доля|перераспредел/.test(q),
  };
}

function makeRng(seed: number): () => number {
  let s = Math.max(1, seed | 0);
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 10_000) / 10_000;
  };
}

function buildLineAndCandles(seed: number, driftPct: number): { line: number[]; candles: { o: number; h: number; l: number; c: number }[] } {
  const rng = makeRng(seed);
  const n = 32;
  let price = 100;
  const line: number[] = [];
  const candles: { o: number; h: number; l: number; c: number }[] = [];
  for (let i = 0; i < n; i++) {
    const o = price;
    const drift = driftPct / n;
    const noise = (rng() - 0.5) * 2.2;
    const c = Math.max(1, o * (1 + (drift + noise * 0.25) / 100));
    const hiPad = Math.abs((rng() - 0.3) * 1.8);
    const loPad = Math.abs((rng() - 0.3) * 1.8);
    const h = Math.max(o, c) * (1 + hiPad / 100);
    const l = Math.min(o, c) * (1 - loPad / 100);
    candles.push({ o, h, l, c });
    line.push(c);
    price = c;
  }
  return { line, candles };
}

function buildLineAndCandlesWithVol(
  seed: number,
  driftPct: number,
  noiseAmp = 2.2
): { line: number[]; candles: { o: number; h: number; l: number; c: number }[] } {
  const rng = makeRng(seed);
  const n = 32;
  let price = 100;
  const line: number[] = [];
  const candles: { o: number; h: number; l: number; c: number }[] = [];
  for (let i = 0; i < n; i++) {
    const o = price;
    const drift = driftPct / n;
    const noise = (rng() - 0.5) * noiseAmp;
    const c = Math.max(1, o * (1 + (drift + noise * 0.25) / 100));
    const hiPad = Math.abs((rng() - 0.3) * (1.2 + noiseAmp * 0.4));
    const loPad = Math.abs((rng() - 0.3) * (1.2 + noiseAmp * 0.4));
    const h = Math.max(o, c) * (1 + hiPad / 100);
    const l = Math.min(o, c) * (1 - loPad / 100);
    candles.push({ o, h, l, c });
    line.push(c);
    price = c;
  }
   return { line, candles };
}

/** Пустые серии: офлайн-ответы (глоссарий, арифметика) не должны подставлять демо-график в чат. */
const EMPTY_ADVISOR_SIMULATION: AdvancedAdvisorOutput['simulation'] = {
  bull: { line: [], candles: [] },
  base: { line: [], candles: [] },
  bear: { line: [], candles: [] },
  sideways: { line: [], candles: [] },
  volatile: { line: [], candles: [] },
};

/** В dry-run без API — сразу ответ из встроенного глоссария, без «разбора портфеля». */
function tryGlossaryDryRunReply(input: AdvancedAdvisorInput): AdvancedAdvisorOutput | null {
  if (inferDryReplyFormatHint(input.userText, input.replyFormatHint, input.lastAssistantPlain) === 'rookie_three_mistakes') {
    return null;
  }
  if (wantsWatchlistMentorDeepDive(input.userText)) return null;
  const { focus, listOverview } = matchGlossaryInUserMessage(input.userText);
  if (!listOverview && focus.length === 0) return null;

  const lines: string[] = [];
  lines.push('Кратко по глоссарию (офлайн, без сети):');
  if (listOverview) {
    lines.push('');
    for (const e of GLOSSARY_ENTRIES.slice(0, 16)) {
      lines.push(`• **${e.term}** — ${e.text.replace(/\s+/g, ' ').trim()}`);
    }
    lines.push('');
    lines.push('Полный текст статей — в Настройки → Глоссарий.');
  } else {
    for (const e of focus) {
      lines.push('');
      lines.push(`**${e.term}** (как в приложении)`);
      lines.push(e.text);
      const ddg = glossaryEntryDdgUrl(e);
      if (ddg) lines.push(`Если углубиться во внешнем поиске: ${ddg}`);
    }
    lines.push('');
    lines.push('Там же в приложении можно открыть полную статью и «В интернете», где есть.');
  }
  lines.push('');
  lines.push('Есть ещё термин — спросите, или перейдём к портфелю?');
  if (input.includeEducationalFooter !== false) {
    lines.push('');
    lines.push('—');
    lines.push('Не персональная инвестиционная рекомендация.');
  }
  return {
    text: lines.join('\n'),
    tasks: [],
    alerts: [],
    watchlistSuggestions: [],
    rebalancingOptions: [],
    sources: ['glossary_builtin'],
    simulation: EMPTY_ADVISOR_SIMULATION,
    summary: {
      riskScore: 0,
      baseScenarioPct: 0,
      focus: focus[0]?.term ?? 'глоссарий',
      mode: input.mode,
      keyPoints: ['glossary'],
      confidence: 100,
      compareScorecard: null,
      followUps: ['Что такое диверсификация?', 'Разбери мой портфель', 'Открой глоссарий в настройках'],
    },
  };
}

/** Dry-run: короткий ответ по арифметике без «разбора портфеля». */
function tryMathDryRunReply(input: AdvancedAdvisorInput): AdvancedAdvisorOutput | null {
  const hit = tryAdvisorMathScratchpad(input.userText);
  if (!hit) return null;

  const lines: string[] = [];
  lines.push(`Понял вас. **${hit.expression}** → **${formatAdvisorMathNumber(hit.value)}**.`);
  lines.push('');
  lines.push('Если нужно разобрать со скобками или процентами — напишите выражение целиком. Есть ещё вопрос?');
  if (input.includeEducationalFooter !== false) {
    lines.push('');
    lines.push('—');
    lines.push('Не персональная инвестиционная рекомендация.');
  }
  return {
    text: lines.join('\n'),
    tasks: [],
    alerts: [],
    watchlistSuggestions: [],
    rebalancingOptions: [],
    sources: ['local_math'],
    simulation: EMPTY_ADVISOR_SIMULATION,
    summary: {
      riskScore: 0,
      baseScenarioPct: 0,
      focus: 'арифметика',
      mode: input.mode,
      keyPoints: ['math'],
      confidence: 100,
      compareScorecard: null,
      followUps: ['Сколько будет 15% от 200?', 'Разбери мой портфель', 'Что такое диверсификация?'],
    },
  };
}

function tryPortfolioOneLinerDryRunReply(input: AdvancedAdvisorInput): AdvancedAdvisorOutput | null {
  const q = normalizeUserText(input.userText);
  if (!/(?:сводк|резюм|кратк\w*|одн\w+\s+строк|одн\w+\s+предлож|в\s+двух\s+слов|tl\s*;?\s*dr)/i.test(q)) {
    return null;
  }
  if (!/(?:портфел|снимок|позиц|бумаг|акци|счёт|счет|инвест|мои\s+деньги)/i.test(q) && input.holdingsCount < 1) {
    return null;
  }
  const cashPct = input.totalEquity > 0 ? (input.cashFree / input.totalEquity) * 100 : 0;
  const eqPct = input.totalEquity > 0 ? (input.positionsValue / input.totalEquity) * 100 : 0;
  const conc = computeConcentrationRisk(input.holdingsCount, input.limitOrdersCount);
  const core =
    input.holdingsCount > 0
      ? `**В одну строку:** ${input.holdingsCount} поз., кэш **~${cashPct.toFixed(0)}%**, в активах **~${eqPct.toFixed(0)}%**, P&L **${input.unrealizedPnlPercent >= 0 ? '+' : ''}${input.unrealizedPnlPercent.toFixed(1)}%**; условная «напряжённость» структуры **~${conc}/100** (учебная оценка по снимку, не прогноз рынка).`
      : `**В одну строку:** портфель пуст — сначала цель по кэшу и размер первой линии, потом набор позиций по плану.`;
  const lines = [
    core,
    '',
    'Нужно развернуть — напишите «разбери риски» или «чеклист на сегодня по портфелю».',
  ];
  if (input.includeEducationalFooter !== false) {
    lines.push('', '—', 'Не персональная инвестиционная рекомендация.');
  }
  return {
    text: lines.join('\n'),
    tasks: ['Записать эту строку в журнал как «снимок дня»', 'Сверить с фактическими заявками'],
    alerts: [],
    watchlistSuggestions: [],
    rebalancingOptions: [],
    sources: ['local_offline_one_liner'],
    simulation: EMPTY_ADVISOR_SIMULATION,
    summary: {
      riskScore: clamp(Math.round(conc * 0.9), 0, 100),
      baseScenarioPct: 0,
      focus: 'сводка',
      mode: input.mode,
      keyPoints: ['one_liner'],
      confidence: 90,
      compareScorecard: null,
      followUps: ['Чеклист на сегодня по портфелю', 'Разбери риски портфеля', 'Три ошибки новичка'],
    },
  };
}

function tryDailyChecklistDryRunReply(input: AdvancedAdvisorInput): AdvancedAdvisorOutput | null {
  const q = normalizeUserText(input.userText);
  if (!/чеклист|что\s+проверить|на\s+сегодня|утренн\w+\s+чек|вечерн\w+\s+чек|дел\s+на\s+день/i.test(q)) {
    return null;
  }
  if (!/портфел|заявк|лимит|котиров|риск|кэш|позиц|сделк|бирж|рынок|инвест/i.test(q)) {
    return null;
  }
  const cashPct = input.totalEquity > 0 ? (input.cashFree / input.totalEquity) * 100 : 0;
  const body: string[] = [
    '**Чеклист на сегодня** (офлайн, по вашему снимку):',
    '',
    `[ ] Котировки и P&L по **${Math.max(1, input.holdingsCount)}** позициям — нет ли резких движений без новостей.`,
    `[ ] Лимитные заявки (**${input.limitOrdersCount}**): цены и объёмы ещё актуальны? Уберите «мёртвые».`,
    `[ ] Кэш **~${cashPct.toFixed(0)}%** от эквити — совпадает с планом на неделю?`,
  ];
  if (input.watchlistCount > 0) {
    body.push(`[ ] Избранное (**${input.watchlistCount}**): что реально рассматриваете к действию, а что — «просто смотрю».`);
  }
  body.push(
    `[ ] Одна заметка в журнале: что сделаете, если рынок даст **−2–3%** против вашего сценария.`,
    '',
    'Отмечайте пункты вручную; при необходимости разверну любой пункт.'
  );
  if (input.includeEducationalFooter !== false) {
    body.push('', '—', 'Не персональная инвестиционная рекомендация.');
  }
  return {
    text: body.join('\n'),
    tasks: [
      'Пройти чеклист и отметить выполненное в журнале',
      'Обновить или отменить одну лишнюю лимитку',
      'Проверить худшую по P&L позицию',
    ],
    alerts: [`Позиций: ${input.holdingsCount}, заявок: ${input.limitOrdersCount}`],
    watchlistSuggestions: [],
    rebalancingOptions: [],
    sources: ['local_offline_checklist'],
    simulation: EMPTY_ADVISOR_SIMULATION,
    summary: {
      riskScore: computeConcentrationRisk(input.holdingsCount, input.limitOrdersCount),
      baseScenarioPct: 0,
      focus: 'чеклист',
      mode: input.mode,
      keyPoints: ['daily_checklist'],
      confidence: 86,
      compareScorecard: null,
      followUps: ['Кратко мой портфель одной строкой', 'Скинь топ акций', 'Новости по портфелю'],
    },
  };
}

function parseTickerFromWatchlistSnapshotLine(line: string): string | null {
  const m = line.match(/^\s*•\s+([^|]+?)\s*\|/u);
  if (!m) return null;
  const t = m[1]!.trim().toUpperCase();
  return t.length > 0 ? t : null;
}

/** Список «за чем наблюдаем» = избранное в приложении (без отдельного фонового ИИ). */
function tryTrackedWatchlistListDryRunReply(input: AdvancedAdvisorInput): AdvancedAdvisorOutput | null {
  const q = normalizeUserText(input.userText);
  if (/(?:^|[\s,.:;])(?:бриф|разбор|анализ|разбери|оцени)(?:\s|$)/i.test(q)) return null;
  const aboutTrack =
    /(?:избранн|watchlist|вотчлист|наблюд|отслежив|отслеживаем|слежу|мониторишь|фонов)/i.test(q);
  const wantsList =
    /(?:список|какие|перечисли|покажи|мои|за\s+какими|что\s+я\s+слежу|что\s+отслеживаю|что\s+в\s+избранн|какие\s+акци|какие\s+тикер|за\s+чем\s+следишь|наблюдаешь\s+за|отслеживаешь|ты\s+смотришь|отслеживаемые)/i.test(
      q
    );
  if (!aboutTrack || !wantsList) return null;

  const rows =
    input.snapshot?.lines != null ? extractWatchlistObservationLines(input.snapshot.lines) : [];
  const tickers = rows.map((r) => parseTickerFromWatchlistSnapshotLine(r)).filter((x): x is string => !!x);

  const head: string[] = [
    '**Отслеживаемые тикеры** в этом режиме — это ваше **«Избранное»** в приложении.',
    '',
    '**Как это работает:** отдельного фонового ИИ, который сам ходит на биржу, нет. Приложение **периодически подтягивает котировки** для позиций и избранного; в этот чат я получаю **снимок** на момент вашего сообщения.',
    '',
  ];

  if (input.watchlistCount <= 0 || rows.length === 0) {
    const lines = [
      ...head,
      'Сейчас **избранное пустое** — добавьте тикеры на экране «Рынки» (звезда), и они появятся здесь.',
      '',
      'Дальше можно написать, например: **«мои отслеживаемые акции»** или **«бриф по избранному»**.',
    ];
    if (input.includeEducationalFooter !== false) lines.push('', '—', 'Не персональная инвестиционная рекомендация.');
    return {
      text: lines.join('\n'),
      tasks: ['Добавить 2–5 тикеров в избранное с коротким тезисом'],
      alerts: [],
      watchlistSuggestions: [],
      rebalancingOptions: [],
      sources: ['local_offline_tracked_list_empty'],
      simulation: EMPTY_ADVISOR_SIMULATION,
      summary: {
        riskScore: 0,
        baseScenarioPct: 0,
        focus: 'отслеживаемые',
        mode: input.mode,
        keyPoints: ['tracked_watchlist_empty'],
        confidence: 96,
        compareScorecard: null,
        followUps: ['Что такое диверсификация?', 'Кратко мой портфель одной строкой', 'Бриф по избранному'],
      },
    };
  }

  const linesOut: string[] = [
    ...head,
    `**Сейчас в избранном (${tickers.length}):**`,
    '',
    ...rows,
    '',
    '**Как спросить по одной бумаге:** напишите тикер одним сообщением (например **SBER**) или фразу **«что сейчас с SBER по снимку?»** — разберу по данным приложения (учебно, без призыва к сделке).',
  ];
  if (input.includeEducationalFooter !== false) linesOut.push('', '—', 'Не персональная инвестиционная рекомендация.');

  const followUps = [
    ...tickers.slice(0, 4).map((t) => `Кратко что с ${t} по снимку?`),
    'Бриф по избранному',
    'Чеклист на сегодня по портфелю',
  ].filter((x, i, a) => a.indexOf(x) === i);

  return {
    text: linesOut.join('\n'),
    tasks: ['Выбрать один тикер из списка и сформулировать тезис наблюдения'],
    alerts: [`Избранное: ${tickers.length} тик.`],
    watchlistSuggestions: [],
    rebalancingOptions: [],
    sources: ['local_offline_tracked_list', 'portfolio_snapshot'],
    simulation: EMPTY_ADVISOR_SIMULATION,
    summary: {
      riskScore: computeConcentrationRisk(input.holdingsCount, input.limitOrdersCount),
      baseScenarioPct: 0,
      focus: 'список отслеживаемых',
      mode: input.mode,
      keyPoints: ['tracked_watchlist', `n=${tickers.length}`],
      confidence: 92,
      compareScorecard: null,
      followUps,
    },
  };
}

function tryWatchlistBriefDryRunReply(input: AdvancedAdvisorInput): AdvancedAdvisorOutput | null {
  const q = normalizeUserText(input.userText);
  const aboutWl = /(?:избранн|watchlist|наблюд|отслежив)/i.test(q);
  const wantsBrief =
    /(?:бриф|разбор|анализ|разбери|оцени|что\s+с(?:\s+моим)?|рекомендац|прогноз|покупк|продав|стоит\s+ли|монитор)/i.test(
      q
    );
  if (!aboutWl || !wantsBrief) return null;

  const rows =
    input.snapshot?.lines != null ? extractWatchlistObservationLines(input.snapshot.lines) : [];
  if (input.watchlistCount <= 0 || rows.length === 0) {
    const lines = [
      '**Избранное для наблюдения** пока пустое или в снимке нет строк по нему. Добавьте тикеры в «Избранное» в приложении — в снимок попадут последняя цена из UI и краткий тренд интерфейса.',
      '',
      'Повторите запрос: дам **учебный каркас** — тезис, риски, связь с кэшем и портфелем, **без прогноза цены**.',
    ];
    if (input.includeEducationalFooter !== false) lines.push('', '—', 'Не персональная инвестиционная рекомендация.');
    return {
      text: lines.join('\n'),
      tasks: ['Добавить 1–3 тикера в избранное', 'Повторить бриф по избранному'],
      alerts: [],
      watchlistSuggestions: ['Держите в избранном инструменты с явным тезисом для практики'],
      rebalancingOptions: [],
      sources: ['local_offline_watchlist_brief_empty'],
      simulation: EMPTY_ADVISOR_SIMULATION,
      summary: {
        riskScore: 0,
        baseScenarioPct: 0,
        focus: 'избранное',
        mode: input.mode,
        keyPoints: ['watchlist_brief_empty'],
        confidence: 94,
        compareScorecard: null,
        followUps: ['Кратко мой портфель одной строкой', 'Чеклист на сегодня по портфелю'],
      },
    };
  }

  const upCount = rows.filter((r) => r.includes('\u25B2')).length;
  const downCount = rows.filter((r) => r.includes('\u25BC')).length;
  const body: string[] = [
    '**Бриф по избранному** (офлайн, по снимку): **не прогноз** и **не призыв к сделке** — только учебные опоры из UI.',
    '',
    ...rows,
    '',
    '**На что смотреть:**',
    `— В строках снимка есть **изм. к базе** (от источника котировки) и пометка **live/кэш** — это учётные данные UI, не инвестиционный прогноз.`,
    `— Иконки тренда в строках (\u25B2/\u25BC/\u2192) — из интерфейса; в снимке ~${upCount} с ростом, ~${downCount} со снижением по этому индикатору (остальное плоско или нет данных).`,
    '— **Тезис:** одной фразой — зачем тикер в наблюдении и при каком условии убираете из плана.',
    '— **Кэш и портфель:** сопоставьте идею с долей кэша и с тем, есть ли уже позиция (доля, корреляция).',
    '— **Сложный процент (учебно):** итог примерно как начальная * (1 + r)^n — подставьте свои r и n в журнале или калькуляторе; это не прогноз рынка.',
    '— **В приложении:** по тикеру — график, вкладка новостей, лимитные заявки для отработки дисциплины.',
    '',
    'Углубить один тикер — напишите его символ отдельным сообщением.',
  ];
  if (input.includeEducationalFooter !== false) body.push('', '—', 'Не персональная инвестиционная рекомендация.');

  return {
    text: body.join('\n'),
    tasks: ['Записать тезис по каждому тикеру из списка', 'Сверить с долей кэша и лимитными заявками'],
    alerts: [`Тикеров в брифе: ${rows.length}`],
    watchlistSuggestions: [],
    rebalancingOptions: [],
    sources: ['local_offline_watchlist_brief', 'portfolio_snapshot'],
    simulation: EMPTY_ADVISOR_SIMULATION,
    summary: {
      riskScore: computeConcentrationRisk(input.holdingsCount, input.limitOrdersCount),
      baseScenarioPct: 0,
      focus: 'бриф избранного',
      mode: input.mode,
      keyPoints: ['watchlist_brief', `rows=${rows.length}`],
      confidence: 84,
      compareScorecard: null,
      followUps: ['Сравни две бумаги по тикерам', 'Назови 3 главных риска портфеля', 'Чеклист на сегодня по портфелю'],
    },
  };
}

type DryFormatHint = 'rookie_three_mistakes' | 'simplify_three_steps' | null;

function inferDryReplyFormatHint(
  userText: string,
  explicit: DryFormatHint | undefined,
  lastAssistantPlain: string | null | undefined
): DryFormatHint {
  if (explicit === 'rookie_three_mistakes' || explicit === 'simplify_three_steps') return explicit;
  const qn = normalizeUserText(userText);
  const last = lastAssistantPlain?.trim() ?? '';
  // Не используем \b: в JS оно не считает кириллицу «словом».
  const wantsThreeSteps =
    /(?:^|[\s,.:;])(?:три|3)\s+прост(?:ых|ого)?\s+шаг/i.test(qn) ||
    /по\s+шагам|пошагов|в\s+три\s+шаг/i.test(qn);
  const wantsRephrase =
    /(?:^|[\s,.:;])(?:разбери|поясни|упрости|сформулируй)(?:\s|$)/i.test(qn) &&
    /это|выше|предыдущ|прошл|ответ|анализ|разбор|список/i.test(qn);
  if (last.length > 0 && (wantsThreeSteps || wantsRephrase)) {
    return 'simplify_three_steps';
  }
  if (
    /(?:три|3)\s+(?:вероятн|типичн|частых?|главн)\s+ошиб|ошибк.*новичк|новичк.*ошибк/i.test(userText) ||
    /(?:ошибк|новичк).*(?:портфел|мои\s+позиц)|(?:портфел|мои\s+позиц).*(?:ошибк|новичк)/i.test(userText)
  ) {
    return 'rookie_three_mistakes';
  }
  return null;
}

function extractStepLinesFromPrevious(prev: string): string[] {
  const out: string[] = [];
  for (const raw of prev.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('```')) continue;
    const cleaned = line.replace(/^(\d+[\).\s]+|[•\-\*]+\s*)/u, '').trim();
    if (cleaned.length >= 14) out.push(cleaned);
    if (out.length >= 6) break;
  }
  return out;
}

function trySimplifyThreeStepsDryRunReply(input: AdvancedAdvisorInput, hint: DryFormatHint): AdvancedAdvisorOutput | null {
  if (hint !== 'simplify_three_steps') return null;
  const prev = input.lastAssistantPlain?.trim() ?? '';
  const candidates = prev.length >= 20 ? extractStepLinesFromPrevious(prev) : [];
  let body: string;
  if (candidates.length >= 3) {
    body = `Вот **три простых шага** по сути прошлого ответа:\n\n1) ${candidates[0]}\n2) ${candidates[1]}\n3) ${candidates[2]}`;
  } else if (prev.length > 100) {
    const oneLine = prev.replace(/\s+/g, ' ').trim();
    const gist = oneLine.length > 200 ? `${oneLine.slice(0, 200)}…` : oneLine;
    body = `Вот **три шага** (офлайн), опираясь на прошлый ответ:\n\n1) **Суть:** ${gist}\n2) **Действие:** выберите одну правку в портфеле или в заявках на эту неделю и запишите число/тикер.\n3) **Проверка:** назначьте дату, когда пересмотрите результат (в журнале или напоминании).`;
  } else {
    body =
      'Вот **три простых шага** (офлайн, без внешнего ИИ):\n\n1) **Главный вывод** из прошлого сообщения — одной фразой в журнале.\n2) **Одно действие** в приложении на эту неделю (позиция, кэш или заявка) — с конкретикой.\n3) **Условие стопа:** когда отменяете идею — тоже фиксируете.';
  }
  const lines = [body, '', 'Напишите, если нужно сузить шаги под один тикер или под риск.'];
  if (input.includeEducationalFooter !== false) {
    lines.push('', '—', 'Не персональная инвестиционная рекомендация.');
  }
  return {
    text: lines.join('\n'),
    tasks: ['Записать 3 шага в ежедневнике', 'Сверить второй шаг с лимитными заявками'],
    alerts: [],
    watchlistSuggestions: [],
    rebalancingOptions: [],
    sources: ['local_offline_simplify'],
    simulation: EMPTY_ADVISOR_SIMULATION,
    summary: {
      riskScore: 0,
      baseScenarioPct: 0,
      focus: 'три шага',
      mode: input.mode,
      keyPoints: ['simplify_steps'],
      confidence: 88,
      compareScorecard: null,
      followUps: ['Разбери риски портфеля', 'Сохрани это в заметки', 'Что такое диверсификация?'],
    },
  };
}

function buildRookieThreeMistakesLines(input: AdvancedAdvisorInput): string[] {
  const h = input.holdingsCount;
  const cashPct = input.totalEquity > 0 ? (input.cashFree / input.totalEquity) * 100 : 0;
  const conc = computeConcentrationRisk(input.holdingsCount, input.limitOrdersCount);
  const pnl = input.unrealizedPnlPercent;
  const orders = input.limitOrdersCount;

  const b1 =
    h <= 0
      ? `**Пустой портфель без плана набора.** Частая ошибка — покупать «что советуют», без доли кэша и без лимитов по сектору. Сначала задайте цель по кэшу и максимальную долю одной бумаги.`
      : conc >= 58 || h <= 2
        ? `**Концентрация.** Сейчас **${h}** поз., оценка «напряжённости» структуры **${conc}/100** — при узком наборе удар по одному активу сильнее. Ограничьте долю одного тикера и одного сектора заранее, а не после просадки.`
        : `**Случайный набор без тезиса.** Даже при **${h}** позициях новички держат бумаги «просто потому что купил». У каждой: зачем в портфеле и при каком условии выходите.`;

  const b2 =
    input.totalEquity <= 0
      ? `**Нет привязки к капиталу.** Когда появятся позиции, сразу решите долю кэша — иначе легко зайти «на всё».`
      : cashPct < 6
        ? `**Почти без кэша** (~**${cashPct.toFixed(0)}%**). Нет буфера на волатильность и комиссии. Держите осознанный резерв, даже если хотите быть «в рынке».`
        : cashPct > 48
          ? `**Очень много кэша** (~**${cashPct.toFixed(0)}%**) при заявленной цели «в рост». Либо это осознанная защита, либо откладывание входа — проверьте, что совпадает с горизонтом.`
          : `**Реакция на просадку без правил.** Зафиксируйте заранее: при какой просадке **уменьшаете** позицию, а не усредняетесь «на автомате».`;

  const b3 =
    pnl <= -6
      ? `**Эмоции на минусе** (P&L **${pnl >= 0 ? '+' : ''}${pnl.toFixed(1)}%**). Не путайте временную просадку и «сломанный тезис». Перечитайте причину покупки; если тезис жив — действуйте по плану, не в пике стресса.`
      : orders > 10
        ? `**Слишком много лимиток** (**${orders}**). Легко потерять контроль. Оставьте несколько осмысленных уровней, уберите «шум».`
        : `**Игнор размера сделки и издержек.** Проверьте, что объём сделки соответствует капиталу и что комиссии не съедают идею на коротком горизонте.`;

  return [b1, b2, b3];
}

function tryRookieThreeMistakesDryRunReply(input: AdvancedAdvisorInput, hint: DryFormatHint): AdvancedAdvisorOutput | null {
  if (hint !== 'rookie_three_mistakes') return null;

  const mistakes = buildRookieThreeMistakesLines(input);
  const lines: string[] = [
    'Три **типичные ошибки новичка** по вашему **текущему снимку** (офлайн, без внешнего ИИ):',
    '',
    `1) ${mistakes[0]}`,
    '',
    `2) ${mistakes[1]}`,
    '',
    `3) ${mistakes[2]}`,
    '',
    'Дальше могу разобрать одну позицию или кэш точечно — напишите тикер или «риски портфеля».',
  ];
  if (input.includeEducationalFooter !== false) {
    lines.push('', '—', 'Не персональная инвестиционная рекомендация.');
  }

  const conc = computeConcentrationRisk(input.holdingsCount, input.limitOrdersCount);
  return {
    text: lines.join('\n'),
    tasks: [
      'Записать в журнале лимит доли на один тикер',
      'Проверить кэш и лимитки на этой неделе',
      'Для худшей по P&L позиции — критерий выхода',
    ],
    alerts: [`Концентрация (эвристика): ${conc}/100`, `Позиций: ${input.holdingsCount}`],
    watchlistSuggestions: [],
    rebalancingOptions: [],
    sources: ['local_offline_rookie_mistakes', 'portfolio_snapshot'],
    simulation: EMPTY_ADVISOR_SIMULATION,
    summary: {
      riskScore: clamp(Math.round(conc * 0.85), 0, 100),
      baseScenarioPct: 0,
      focus: 'ошибки новичка',
      mode: input.mode,
      keyPoints: ['rookie_mistakes', `holdings=${input.holdingsCount}`],
      confidence: 82,
      compareScorecard: null,
      followUps: ['Сравни две бумаги по тикерам', 'Назови главный риск портфеля', 'Что такое диверсификация?'],
    },
  };
}

export function runAdvancedAdvisorDry(input: AdvancedAdvisorInput): AdvancedAdvisorOutput {
  /** Сначала узкие сценарии, чтобы короткие слова («по» и т.д.) не ловились глоссарием. */
  const mathOnly = tryMathDryRunReply(input);
  if (mathOnly) return mathOnly;

  const trackedList = tryTrackedWatchlistListDryRunReply(input);
  if (trackedList) return trackedList;

  const watchBrief = tryWatchlistBriefDryRunReply(input);
  if (watchBrief) return watchBrief;

  const oneLiner = tryPortfolioOneLinerDryRunReply(input);
  if (oneLiner) return oneLiner;

  const checklist = tryDailyChecklistDryRunReply(input);
  if (checklist) return checklist;

  const glossaryOnly = tryGlossaryDryRunReply(input);
  if (glossaryOnly) return glossaryOnly;

  const formatHint = inferDryReplyFormatHint(input.userText, input.replyFormatHint, input.lastAssistantPlain);

  const simplifyOnly = trySimplifyThreeStepsDryRunReply(input, formatHint);
  if (simplifyOnly) return simplifyOnly;

  const rookieOnly = tryRookieThreeMistakesDryRunReply(input, formatHint);
  if (rookieOnly) return rookieOnly;

  const seed = `${input.userText}|${input.userScore}|${input.holdingsCount}|${input.limitOrdersCount}|${input.mode}`;
  const ext = buildExternalMock(seed);
  const h = hashInt(seed);
  const tickers = extractTickerHints(input.userText);
  const intent = detectIntent(input.userText);
  const concentrationRisk = computeConcentrationRisk(input.holdingsCount, input.limitOrdersCount);
  const cashShare = input.totalEquity > 0 ? (input.cashFree / input.totalEquity) * 100 : 0;
  const equityShare = input.totalEquity > 0 ? (input.positionsValue / input.totalEquity) * 100 : 0;
  const pnlTone = input.unrealizedPnlPercent >= 0 ? 'положительный' : 'отрицательный';

  const macroRisk = clamp(
    (ext.regime === 'risk_off' ? 18 : ext.regime === 'neutral' ? 8 : -8) +
      (ext.vix > 22 ? 12 : ext.vix > 17 ? 6 : -3) +
      (ext.sentiment === 'negative' ? 8 : ext.sentiment === 'mixed' ? 3 : -4),
    -20,
    30
  );
  const liveRiskAdj =
    input.externalLive == null
      ? 0
      : (input.externalLive.fearGreed != null ? (input.externalLive.fearGreed < 30 ? 6 : input.externalLive.fearGreed > 70 ? -4 : 0) : 0) +
        (input.externalLive.btc24hPct != null ? (input.externalLive.btc24hPct < -3 ? 5 : input.externalLive.btc24hPct > 3 ? -2 : 0) : 0) +
        (input.externalLive.marketCapChange24hPct != null
          ? (input.externalLive.marketCapChange24hPct < -2 ? 5 : input.externalLive.marketCapChange24hPct > 2 ? -2 : 0)
          : 0);
  const totalRiskScore = clamp(Math.round(concentrationRisk + macroRisk + liveRiskAdj), 0, 100);
  const executionScore = clamp(Math.round(100 - totalRiskScore * 0.45 + (input.limitOrdersCount > 0 ? 8 : -4)), 0, 100);
  const diversificationScore = clamp(Math.round(100 - concentrationRisk + (input.holdingsCount >= 8 ? 12 : 0)), 0, 100);
  const resilienceScore = clamp(
    Math.round(
      45 +
        (input.cashFree > 0 && input.totalEquity > 0 ? (input.cashFree / input.totalEquity) * 30 : 0) -
        Math.max(0, -input.unrealizedPnlPercent) * 0.25 +
        (ext.regime === 'risk_off' ? -6 : 4)
    ),
    0,
    100
  );

  const focus = tickers[0] ?? null;
  const taskPool = focus
    ? [
        `По ${focus}: запишите 2 сценария (базовый/стресс) и критерий отмены каждого.`,
        `По ${focus}: проверьте роль инструмента в портфеле и допустимый риск на позицию.`,
        `По ${focus}: смоделируйте вход/выход частями в приложении и сравните результат.`,
        `По ${focus}: обновите лимитные заявки под текущий режим (${input.mode}).`,
        `По ${focus}: сделайте короткий пост-анализ в журнале (что было верно/ошибка).`,
      ]
    : [
        'Проверить 3 крупнейшие позиции: для каждой записать цель, риск и условие выхода.',
        'Сделать мини-ребаланс: 1 шаг для снижения концентрации и 1 шаг для контроля кэша.',
        'Выбрать 2 тикера из избранного и сравнить их риск/доходность в журнале.',
        'Обновить лимитные заявки: убрать неактуальные и добавить 1 защитный сценарий.',
        'Зафиксировать в журнале итоги недели: что сработало, что изменить в следующем цикле.',
      ];
  const start = h % taskPool.length;
  const tasks = Array.from({ length: Math.min(5, taskPool.length) }, (_, i) => taskPool[(start + i) % taskPool.length]!);

  const alerts = [
    `Риск концентрации: ${riskLabel(concentrationRisk)} (${concentrationRisk}/100).`,
    `Рыночный режим (mock external): ${ext.regime}, VIX ${ext.vix.toFixed(1)}, sentiment ${ext.sentiment}.`,
    `Текущий P&L в портфеле: ${pnlTone} (${input.unrealizedPnlPercent.toFixed(2)}%).`,
  ];
  if (input.unrealizedPnlPercent <= -8) {
    alerts.push('Ускоренная просадка: проверьте размер позиции и качество сценария до новых действий.');
  }
  if (intent.wantsRisk) {
    alerts.push('Запрос сфокусирован на риске: приоритет — ограничение потерь и контроль корреляций.');
  }

  const watchlistSuggestions = [
    'Добавить 1 защитный актив в наблюдение (низкая волатильность).',
    'Добавить 1 инструмент из другого рынка для диверсификации портфеля.',
    'Отмечать в избранном только инструменты с понятным тезисом для практики.',
  ];

  const rebalancingOptions = [
    `Вариант A (консервативный): увеличить долю кэша до ${Math.max(15, Math.round(cashShare + 5))}% и сократить самый рискованный сегмент на 5-10%.`,
    `Вариант B (нейтральный): сохранить кэш около ${Math.round(cashShare)}%, выровнять доли 2-3 крупнейших позиций.`,
    `Вариант C (активный): постепенно нарастить рыночную часть до ${Math.min(85, Math.round(equityShare + 5))}% только при подтверждении сценария.`,
  ];
  if (intent.wantsRebalance) {
    rebalancingOptions.unshift(
      `Пользовательский фокус на ребалансе: удерживать кэш не ниже ${Math.max(10, Math.round(cashShare))}% и выравнивать топ-3 доли до интервала 12-22%.`
    );
  }

  const baseMove = ((h % 900) / 100) * (ext.regime === 'risk_on' ? 1 : ext.regime === 'risk_off' ? -1 : 0.3);
  const bull = baseMove + 3.2;
  const base = baseMove + 0.6;
  const bear = baseMove - 4.1;
  const sideways = (baseMove * 0.2) + (h % 30) / 100 - 0.15;
  const volatile = baseMove + (h % 2 === 0 ? 1 : -1) * 1.2;
  const confidence = clamp(
    Math.round(72 - totalRiskScore * 0.35 + executionScore * 0.25 + (input.mode === 'deep' ? 4 : 0)),
    25,
    92
  );

  let compareScorecard: { left: string; right: string; leftScore: number; rightScore: number } | null = null;
  if (intent.wantsCompare && tickers.length >= 2) {
    const left = tickers[0]!;
    const right = tickers[1]!;
    const leftScore = clamp(Math.round(48 + ((hashInt(left + seed) % 4200) / 100) - totalRiskScore * 0.2), 0, 100);
    const rightScore = clamp(Math.round(48 + ((hashInt(right + seed) % 4200) / 100) - totalRiskScore * 0.2), 0, 100);
    compareScorecard = { left, right, leftScore, rightScore };
  }

  const followUpsPool = [
    'Разобрать это в три простых шага?',
    'Углубиться в риски или в точки входа?',
    'Сравнить ещё пару тикеров?',
    'Сохранить задачи в журнал?',
    'Есть ещё вопрос по портфелю?',
  ];
  const personalized = input.userLearning?.topIntents?.length
    ? [`Продолжим в духе «${input.userLearning.topIntents.slice(0, 2).join('», «')}»?`]
    : [];
  const pool = [...personalized, ...followUpsPool];
  const followUps = Array.from({ length: 3 }, (_, i) => pool[(h + i) % pool.length]!);

  const lines: string[] = [];
  const modeHint =
    input.mode === 'stress'
      ? 'Смотрю ваш портфель в более жёстком сценарии — наглядно, без паники.'
      : input.mode === 'rebalance'
        ? 'Думаю, как сгладить структуру без резких движений.'
        : input.mode === 'deep'
          ? 'Чуть глубже разбираю картину по снимку.'
          : '';

  if (modeHint) {
    lines.push(modeHint);
    lines.push('');
  }

  const opening =
    input.holdingsCount > 0
      ? `Окей, глянул снимок: **${input.holdingsCount}** позиций, кэш около **${cashShare.toFixed(0)}%**, в бумагах **${equityShare.toFixed(0)}%**, нереализованный P&L **${input.unrealizedPnlPercent >= 0 ? '+' : ''}${input.unrealizedPnlPercent.toFixed(1)}%**.`
      : `Окей, в снимке пока **нет позиций** — можно спокойно набрать структуру портфеля.`;
  lines.push(opening);

  lines.push('');
  lines.push(
    `Условный «скор» напряжённости: **${totalRiskScore}/100** (концентрация ${riskLabel(concentrationRisk).toLowerCase()}, **${concentrationRisk}/100**). Это ориентир по снимку, не прогноз рынка.`
  );

  if (ext.regime === 'risk_off') {
    lines.push('Фон по сценарию сейчас осторожный — я бы не разгонял риск без явного плана.');
  } else if (ext.regime === 'risk_on') {
    lines.push('Фон чуть более «в риск» — всё равно смотрите на размер позиций.');
  }

  lines.push('');
  lines.push('Три идеи, что можно сделать дальше:');
  const ideaCandidates: string[] = [];
  for (const v of rebalancingOptions) {
    ideaCandidates.push(v);
    if (ideaCandidates.length >= 2) break;
  }
  if (alerts[0]) ideaCandidates.push(alerts[0]!);
  else if (tasks[0]) ideaCandidates.push(tasks[0]!);
  const seenIdeas = new Set<string>();
  for (const idea of ideaCandidates) {
    if (!idea || seenIdeas.has(idea)) continue;
    seenIdeas.add(idea);
    lines.push(`• ${idea}`);
    if (seenIdeas.size >= 3) break;
  }

  if (compareScorecard) {
    const { left, right, leftScore, rightScore } = compareScorecard;
    const win = leftScore >= rightScore ? left : right;
    lines.push('');
    lines.push(
      `По сравнению **${left}** vs **${right}** условный счёт **${leftScore}** : **${rightScore}** — чуть сильнее смотрится **${win}**, но это не совет покупать.`
    );
  }

  if (input.previousSummary) {
    const prevRisk = input.previousSummary.riskScore;
    const prevBase = input.previousSummary.baseScenarioPct;
    const dRisk = prevRisk != null ? totalRiskScore - prevRisk : null;
    const dBase = prevBase != null ? base - prevBase : null;
    const bits: string[] = [];
    if (dRisk != null && prevRisk != null) bits.push(`риск ${dRisk >= 0 ? '+' : ''}${dRisk.toFixed(0)} п. к прошлому разу`);
    if (dBase != null && prevBase != null) bits.push(`базовый сценарий ${dBase >= 0 ? '+' : ''}${dBase.toFixed(2)} п.п.`);
    if (bits.length) {
      lines.push('');
      lines.push(`К прошлому заходу: ${bits.join(', ')}.`);
    }
  }

  lines.push('');
  lines.push('```investt-tasks');
  lines.push(JSON.stringify(tasks.map((title) => ({ title })), null, 2));
  lines.push('```');
  lines.push('');
  lines.push(`${followUps[0]} Напишите, если нужно что-то ещё.`);

  const sources = ['portfolio_snapshot', 'mock_external_market_data', ...(input.externalLive ? ['live_external_signals'] : [])];
  const userLang = detectAdvisorUserLang(input.userText);
  if (input.includeEducationalFooter !== false) {
    lines.push('');
    lines.push('—');
    lines.push('InvestT: не персональная инвестиционная рекомендация.');
    if (userLang === 'en') {
      lines.push('Not personalized investment advice.');
    }
  }

  return {
    text: lines.join('\n'),
    tasks,
    alerts,
    watchlistSuggestions,
    rebalancingOptions,
    sources,
    simulation: {
      bull: buildLineAndCandles(h + 11, bull),
      base: buildLineAndCandles(h + 29, base),
      bear: buildLineAndCandles(h + 47, bear),
      sideways: buildLineAndCandlesWithVol(h + 71, sideways, 1.4),
      volatile: buildLineAndCandlesWithVol(h + 97, volatile, 4.8),
    },
    summary: {
      riskScore: totalRiskScore,
      baseScenarioPct: base,
      focus,
      mode: input.mode,
      keyPoints: [
        `risk=${totalRiskScore}`,
        `base=${base.toFixed(2)}%`,
        `focus=${focus ?? 'portfolio'}`,
        `mode=${input.mode}`,
      ],
      confidence,
      compareScorecard,
      followUps,
    },
  };
}
