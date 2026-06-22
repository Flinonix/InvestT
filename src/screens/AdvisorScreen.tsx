import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as Speech from 'expo-speech';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  Image,
  InteractionManager,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Line as SvgLine, Path, Rect, Text as SvgText } from 'react-native-svg';
import ViewShot from 'react-native-view-shot';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ADVISOR_ANALYSIS_USER_PROMPT } from '../constants/advisorPrompt';
import {
  flattenMarketPresets,
  MARKET_PRESETS,
  MARKET_TAB_LABEL,
  type FlatMarketInstrument,
} from '../constants/marketPresets';
import { FEATURE_FLAGS } from '../constants/featureFlags';
import { buildStockVsBondConceptIntel } from '../constants/stockVsBondIntel';
import { usePortfolio } from '../context/PortfolioContext';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { useWatchlist } from '../context/WatchlistContext';
import { useAuth } from '../context/AuthContext';
import {
  appendAdvisorImageNote,
  appendAdvisorChatTranscript,
  appendAdvisorTaskNote,
  appendAdvisorTextNote,
} from '../journal/advisorJournalAppend';
import { copyPickedImageToJournalPersistent } from '../journal/journalImageStorage';
import type { MainDrawerParamList } from '../navigation/RootNavigator';
import { computeRatingLevel } from '../utils/profileCosmetics';
import { computeDemoUserScore } from '../utils/profileDemoScore';
import { parseAdvisorSuggestedTasks, type AdvisorSuggestedTask } from '../utils/advisorResponseParser';
import {
  applyAdvisorSoftSafetyPostprocess,
  extractAdvisorBriefLocal,
} from '../utils/advisorResponsePostprocess';
import {
  advisorApiDisclaimerFooter,
  buildTradeConfirmDraft,
  detectAdvisorUserLang,
  parseAdvisorReminderRequest,
} from '../utils/advisorIntents';
import { runAdvancedAdvisorDry, type AdvancedAdvisorMode } from '../services/advancedAdvisor';
import { fetchExternalLiveSignals } from '../services/externalSignals';
import type { ExternalLiveSignals } from '../services/externalSignals';
import { addPriceAlert } from '../services/priceAlertStorage';
import { fetchGoogleNewsRss, formatNewsFetchError } from '../services/newsRss';
import { loadBlockedDomains } from '../services/newsUserData';
import {
  filterNewsByBlockedDomains,
  formatNewsMetaLine,
  normalizeNewsPreviewText,
  onlyRecent24h,
} from '../utils/newsFormat';
import { buildAdvisorCompanyIntelBlock } from '../services/advisorCompanyIntel';
import {
  parseCompareIntelIntent,
  buildAdvisorCompareIntelBlock,
  parseStockVsBondConceptIntent,
  wantsCompareLexeme,
} from '../services/advisorCompareIntel';
import { parsePublicIntelIntent } from '../services/advisorPublicIntel';
import { wikipediaLookupForRussianUi } from '../services/wikipediaBrief';
import { buildPublicIntelNarrative } from '../services/openWebBrief';
import { buildInvestTProductSections, getAppIntelPayloadById } from '../constants/appProductIntel';
import { buildDualPercentChangePaths } from '../utils/advisorCompareChart';
import {
  buildLocalProductRecommendationNarrative,
  buildProductRecommendationIntelPayload,
  buildProductScoringDigestLines,
  computeProductRecommendations,
  mergeSnapshotWithProductDigest,
  parseProductRecommendationQuery,
} from '../utils/advisorProductRecommendations';
import { matchAdvisorPolicyLocalReply } from '../utils/advisorPolicyGuards';
import { normalizeUserText } from '../utils/advisorUserText';
import { flattenAdvisorIntelPayload } from '../utils/advisorIntelFormat';
import type { AdvisorIntelPayload } from '../types/advisorIntelUi';
import {
  isAdvisorApiConfigured,
  sendAdvisorReplyStream,
  type AdvisorMessage,
} from '../services/aiAdvisor';
import {
  isCashTransaction,
  isDividendTransaction,
  isFxConversionTransaction,
  isStockTransaction,
  type Holding,
  type Market,
  type Transaction,
} from '../types';
import { AdvisorRichMessageBody } from '../components/advisor/AdvisorRichMessageBody';
import { tryResolveTopRankAgainstAssistant } from '../utils/advisorAssistantListContext';
import { detectQuickLocalIntent, shouldFallbackUnknown } from '../utils/advisorLocalRouting';
import { parseTopRankCommand } from '../utils/advisorTopRankCommand';
import { classifyAdvisorChatIntent, wantsWatchlistMentorDeepDive } from '../utils/advisorChatIntent';
import { matchGlossaryInUserMessage } from '../utils/advisorGlossaryMatch';
import { formatMathScratchpadForCoach, tryAdvisorMathScratchpad } from '../utils/advisorMathScratchpad';
import { loadLatestJournalSnippetForCoach } from '../utils/advisorJournalSnippet';
import { buildAdvisorSnapshot } from '../utils/advisorSnapshot';
import { holdingKey } from '../utils/portfolio';
import { isRubSettlementMarket } from '../utils/marketSettlement';
import { syncJournalEventNotifications } from '../journal/journalNotifications';
import { loadJournal, saveJournal } from '../journal/journalStorage';
import { appendCardToActiveBoard, STICKY_PALETTE, type BoardCard, type BoardEvent } from '../journal/journalTypes';

const CHAT_STORAGE_KEY = '@invest_advisor_chat_v1';
const ADVISOR_LEARN_KEY = '@invest_advisor_learning_v1';
const ADVISOR_VOICE_PREFS_KEY = '@invest_advisor_voice_prefs_v1';
const ADVISOR_PROFILE_KEY = '@invest_advisor_profile_v1';
type SimulationPack = ReturnType<typeof runAdvancedAdvisorDry>['simulation'];

type AdvisorUiMessage = AdvisorMessage & {
  createdAt?: string;
  suggestedTasks?: AdvisorSuggestedTask[];
  simulation?: SimulationPack;
  summary?: ReturnType<typeof runAdvancedAdvisorDry>['summary'];
  quickReplies?: string[];
  /** Показать кнопку открытия модалки выбора двух тикеров для сравнения */
  openComparePicker?: boolean;
  advisorRating?: 'up' | 'down';
  advisorFeedbackTag?: string;
  /** Значения close для мини-графика в карточке компании */
  companyIntelChart?: number[];
  /** Второй мини-график при сравнении двух тикеров */
  compareIntelPeerChart?: { closes: number[]; label: string };
  /** Подписи тикеров для легенды графика и сохранения в журнал */
  compareIntelMeta?: { primaryLabel: string; peerLabel: string };
  /** Показать кнопку «В журнал» для блока справки/подбора */
  intelSaveKind?: 'ticker_compare' | 'asset_class' | 'product_pick';
  /** Блоки справки (компания, энциклопедия, разделы приложения) */
  intelPayload?: AdvisorIntelPayload;
};

function advisorSimulationHasInlineChart(sim: SimulationPack | null | undefined): boolean {
  return (sim?.base?.line?.length ?? 0) >= 2;
}

const WELCOME_ASSISTANT: AdvisorUiMessage = {
  role: 'assistant',
  content:
    'Привет! Я ИИ-тренер: ответы запрашиваются только когда ты отправляешь сообщение или нажимаешь кнопку ниже — фоновых обращений к модели нет. Снимок портфеля подставляется в момент запроса.',
};

const ADVISOR_QUICK_PROMPTS: { label: string; text: string; refreshQuotesFirst?: boolean }[] = [
  { label: 'Риски', text: 'Назови 3 главных риска моего портфеля и как их смягчить короткими шагами.' },
  { label: 'Диверсификация', text: 'Оцени диверсификацию портфеля и предложи 2 конкретных шага.' },
  { label: 'Кэш и цели', text: 'Соответствует ли доля кэша моим целям? Что изменить в 1–2 предложениях.' },
  { label: 'План на неделю', text: 'Составь мини-план обучения на 7 дней по моему текущему портфелю в приложении.' },
  { label: 'Фокус на заявках', text: 'Проверь лимитные заявки и предложи, какие из них стоит пересмотреть.' },
  { label: 'Сводка строкой', text: 'Кратко мой портфель одной строкой по текущему снимку в приложении.' },
  { label: 'Чеклист дня', text: 'Чеклист на сегодня по портфелю: заявки, кэш, позиции и риск.' },
  {
    label: 'Бриф избранного',
    text: 'Краткий учебный бриф по тикерам из моего избранного по снимку: что смотреть в рисках и плане, без прогноза цены и без призыва к покупке.',
    refreshQuotesFirst: true,
  },
  {
    label: 'Отслеживаемые',
    text: 'Мои отслеживаемые акции и тикеры: покажи список из избранного и как к тебе обратиться по каждой бумаге.',
  },
  {
    label: 'Сравнить 2 бумаги',
    text: 'Сравни две бумаги по тикерам: я выберу их в модалке «Сравнить 2 инструмента» и запущу анализ.',
  },
  {
    label: 'Ошибки новичка',
    text: 'Назови ровно 3 вероятные ошибки новичка именно в моём текущем портфеле (по снимку): каждая с привязкой к тикерам/долям и одним шагом, как исправить. Без общего лекционного вступления.',
  },
  { label: 'Новости', text: 'Актуальные новости рынка РФ про ключевые темы; если в портфеле есть бумаги — учти их в запросе.' },
  { label: 'Заметка из ответа', text: 'Сохрани последний ответ ИИ в заметки ежедневника пошагово: название, текст, вложения.' },
  { label: 'Справка', text: 'Что такое InvestT и откуда в приложении берутся данные?' },
  {
    label: 'Подбор продуктов',
    text: 'Дай рекомендации по продуктам из всех рынков приложения с опорой на тренды в интерфейсе и мой портфель.',
    refreshQuotesFirst: true,
  },
];
const MODE_OPTIONS: { id: AdvancedAdvisorMode; label: string }[] = [
  { id: 'quick', label: 'Quick' },
  { id: 'deep', label: 'Deep' },
  { id: 'stress', label: 'Stress' },
  { id: 'rebalance', label: 'Rebalance' },
];
type AnalysisTarget =
  | { kind: 'portfolio_all' }
  | { kind: 'portfolio_instrument'; market: Market; symbol: string; label: string }
  | { kind: 'market_instrument'; market: Market; symbol: string; label: string };
type InstrumentAnalysisTarget = Exclude<AnalysisTarget, { kind: 'portfolio_all' }>;
type LearnRec = { count: number; lastMode: AdvancedAdvisorMode; lastAt: string };
type SimScenario = 'bull' | 'base' | 'bear' | 'sideways' | 'volatile';
type AnalysisSummary = ReturnType<typeof runAdvancedAdvisorDry>['summary'];
type LivePulseTone = 'risk_on' | 'neutral' | 'risk_off';
type DialogStyle = 'friendly' | 'coach' | 'concise' | 'quiz';
type VoiceLang = 'ru-RU' | 'en-US';
type VoicePrefs = {
  enabled: boolean;
  lang: VoiceLang;
  rate: number;
  pitch: number;
  summaryOnly: boolean;
};
type AdvisorLearnProfile = {
  preferredDialogStyle: DialogStyle;
  intentCounts: Record<string, number>;
  recentReplyHashes: string[];
  advisorRatingUp?: number;
  advisorRatingDown?: number;
  advisorFeedbackTags?: Record<string, number>;
};
type TopUiSection = 'analysis' | 'dialog' | 'voice' | 'pulse';
type PendingAction = ActionCommand;
const REQUIRE_CONFIRM_ALL_ACTIONS = true;
type PendingTickerClarification = {
  original: string;
  candidate: string;
  action: ActionCommand;
};

function buildLinePath(line: number[], width: number, height: number): string {
  if (line.length < 2) return '';
  const min = Math.min(...line);
  const max = Math.max(...line);
  const span = Math.max(0.0001, max - min);
  return line
    .map((v, i) => {
      const x = (i / (line.length - 1)) * width;
      const y = height - ((v - min) / span) * height;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
}

function formatTxLine(tx: Transaction): { kind: string; title: string; at: string } {
  const at = new Date(tx.at).toLocaleString('ru-RU');
  if (isStockTransaction(tx)) {
    return {
      kind: tx.side === 'buy' ? 'Сделка BUY' : 'Сделка SELL',
      title: `${tx.displaySymbol} • ${tx.quantity.toLocaleString('ru-RU', { maximumFractionDigits: 6 })} • ${tx.executedPrice.toFixed(tx.settlement === 'RUB' ? 2 : 4)} ${tx.settlement === 'RUB' ? '₽' : '$'}`,
      at,
    };
  }
  if (isCashTransaction(tx)) {
    return {
      kind: tx.op === 'deposit' ? 'Пополнение' : 'Вывод',
      title: `${tx.amount.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ${tx.currency}`,
      at,
    };
  }
  if (isDividendTransaction(tx)) {
    return {
      kind: 'Дивиденд/купон',
      title: `${tx.displaySymbol} • ${tx.amount.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ${tx.settlement}`,
      at,
    };
  }
  if (isFxConversionTransaction(tx)) {
    return {
      kind: 'Конвертация FX',
      title: tx.direction === 'rub_to_usd' ? `${tx.rubLeg.toFixed(2)} ₽ -> ${tx.usdLeg.toFixed(2)} $` : `${tx.usdLeg.toFixed(2)} $ -> ${tx.rubLeg.toFixed(2)} ₽`,
      at,
    };
  }
  return { kind: 'Операция', title: 'Действие в портфеле', at };
}

function toApiHistory(messages: AdvisorUiMessage[]): AdvisorMessage[] {
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

function buildAnalysisPrompt(target: AnalysisTarget, mode: AdvancedAdvisorMode): string {
  const depth =
    mode === 'quick'
      ? 'Короткий формат.'
      : mode === 'deep'
        ? 'Глубокий формат с рисками и мини-планом.'
        : mode === 'stress'
          ? 'Сценарный формат со стресс-тестом.'
          : 'Формат ребаланса с вариантами структуры.';
  if (target.kind === 'portfolio_all') {
    return `${ADVISOR_ANALYSIS_USER_PROMPT} ${depth}`;
  }
  return `Сделай анализ инструмента ${target.label} (${target.symbol}, ${target.market}) по текущему снимку и контексту. Оцени риски, поведение позиции/заявок и дай 3-6 практических шагов. ${depth}`;
}

function targetKey(t: InstrumentAnalysisTarget): string {
  return `${t.market}:${t.symbol.toUpperCase()}`;
}

function detectIntentTags(text: string): string[] {
  const q = text.toLowerCase();
  const tags: string[] = [];
  if (/риск|просад|волат|drawdown/.test(q)) tags.push('risk');
  if (/вход|entry|докуп|когда покупать/.test(q)) tags.push('entry');
  if (/сравн|vs|против|или/.test(q)) tags.push('compare');
  if (/план|шаг|что делать|дальше/.test(q)) tags.push('plan');
  if (/ребаланс|доля|перераспредел/.test(q)) tags.push('rebalance');
  return tags.length > 0 ? tags : ['general'];
}

function shortReplyHash(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return String(Math.abs(h)).slice(0, 8);
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = new Array(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const cur = dp[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + cost);
      prev = cur;
    }
  }
  return dp[n]!;
}

function hasApproxWord(text: string, dictionary: string[], maxDistance = 2): boolean {
  const toks = normalizeUserText(text).split(' ').filter(Boolean);
  for (const t of toks) {
    for (const d of dictionary) {
      if (t === d) return true;
      if (Math.abs(t.length - d.length) > maxDistance) continue;
      if (levenshtein(t, d) <= maxDistance) return true;
    }
  }
  return false;
}

function bestTickerCandidate(
  rawSymbol: string,
  allowed: string[]
): { symbol: string; distance: number } | null {
  const s = rawSymbol.trim().toUpperCase();
  if (!s) return null;
  if (allowed.includes(s)) return { symbol: s, distance: 0 };
  let best: { symbol: string; distance: number } | null = null;
  for (const x of allowed) {
    const d = levenshtein(s, x.toUpperCase());
    if (!best || d < best.distance) best = { symbol: x.toUpperCase(), distance: d };
  }
  if (!best) return null;
  if (best.distance <= 2) return best;
  return null;
}

type MarketNewsScope = 'rf' | 'global' | 'crypto' | 'us' | 'mixed';

function isMarketNewsIntent(q: string): boolean {
  if (/(news|headlines|breaking news|market news)/.test(q)) return true;
  if (/(что в новостях|ленту рынка|рыночн.*новост|свеж(ие|ая) новост|актуальн.*новост|последн.*новост)/.test(q)) {
    return true;
  }
  if (hasApproxWord(q, ['новости', 'новость', 'новостной', 'новостей'], 2)) {
    if (
      (/(разбер|анализир|глубок|сценар|прогноз|оцени|что думаешь).*(новост)/.test(q) || /\bанализ\b.*новост/.test(q)) &&
      !/(скинь|дай|покаж|пришли|лент|заголов|актуаль|свеж|последн|что в новост|новости рынка|получи|загрузи)/.test(q)
    ) {
      return false;
    }
    return true;
  }
  return false;
}

function extractNewsTopicPhrase(raw: string): string | null {
  const t = raw.trim();
  const m =
    /(?:новости|новость|новостей)\s+(?:про|о|об|на тему|насчет|насчёт|по поводу)\s+(.+)/i.exec(t) ??
    /(?:про|о|об|на тему|насчет|насчёт|по поводу|касательно|в области|относительно)\s+(.+)/i.exec(t) ??
    /новост[ияей]*\s+(?:про|о|об|на тему|насчет|насчёт|по поводу)\s+(.+)/i.exec(t);
  if (!m?.[1]) return null;
  let s = m[1].trim();
  s = s.replace(/\b(сегодня|сейчас|пожалуйста|плиз|пож)\b/gi, '').trim();
  return s.length >= 2 ? s.slice(0, 120) : null;
}

function parseMarketNewsRequest(
  text: string,
  knownSymbols: string[],
  portfolioSymbols: string[],
  watchlistSymbols: string[]
): { limit: number; googleQuery: string; contextSummary: string } | null {
  const q = normalizeUserText(text);
  if (!isMarketNewsIntent(q)) return null;

  let limit = 8;
  const lastN = /последн(?:ие|их|няя)?\s+(\d+)/.exec(q);
  const nNews = /(\d+)\s+новост/.exec(q);
  const n = lastN?.[1] ?? nNews?.[1];
  if (n) {
    const v = Number(n);
    if (Number.isFinite(v) && v > 0) limit = Math.min(12, Math.max(3, Math.round(v)));
  }

  let scope: MarketNewsScope = 'mixed';
  if (/крипт|crypto|btc|eth|биткоин|ethereum/.test(q)) scope = 'crypto';
  else if (/сша|америк|nasdaq|nyse|\bdow\b|wall st|уолл стрит/.test(q)) scope = 'us';
  else if (/рф|росси|мосбирж|moex|московск/.test(q)) scope = 'rf';
  else if (/миров|европ|global|еврозон|азиатск/.test(q)) scope = 'global';

  const knownSet = new Set(knownSymbols.map((s) => s.toUpperCase()));
  const tickers = new Set<string>();
  const rawToks = text.match(/\b[A-Za-zА-Яа-яЁё]{2,15}\b/g) ?? [];
  for (const tok of rawToks) {
    const u = tok.toUpperCase().replace(/^Ё/, 'Е');
    if (knownSet.has(u)) tickers.add(u);
  }
  if (/(портфел|мои бумаг|мои акц|мои позиц)/.test(q)) {
    for (const s of portfolioSymbols.slice(0, 10)) tickers.add(s.toUpperCase());
  }
  if (/(избранн|watchlist|вотчлист)/.test(q)) {
    for (const s of watchlistSymbols.slice(0, 10)) tickers.add(s.toUpperCase());
  }

  const topic = extractNewsTopicPhrase(text);

  const parts: string[] = [];
  if (topic) parts.push(topic);
  for (const sym of tickers) parts.push(sym);
  switch (scope) {
    case 'rf':
      parts.push('фондовый рынок Россия Московская биржа');
      break;
    case 'global':
      parts.push('global stock market Europe');
      break;
    case 'crypto':
      parts.push('cryptocurrency bitcoin ethereum market');
      break;
    case 'us':
      parts.push('US stock market Wall Street');
      break;
    default:
      parts.push('фондовый рынок инвестиции сегодня');
  }
  let googleQuery = parts.join(' ').replace(/\s+/g, ' ').trim();
  if (!googleQuery) googleQuery = 'фондовый рынок Россия инвестиции';
  googleQuery = googleQuery.slice(0, 240);

  const scopeRu: Record<MarketNewsScope, string> = {
    rf: 'РФ / MOEX',
    global: 'мировой рынок',
    crypto: 'крипторынок',
    us: 'США',
    mixed: 'общий рынок',
  };
  const ctxBits = [`Фокус: ${scopeRu[scope]}`];
  if (topic) ctxBits.push(`Тема: ${topic}`);
  if (tickers.size) ctxBits.push(`Тикеры: ${[...tickers].join(', ')}`);
  if (/(портфел|мои бумаг|мои акц)/.test(q)) ctxBits.push('Добавлен контекст портфеля');
  if (/(избранн|watchlist|вотчлист)/.test(q)) ctxBits.push('Добавлено избранное');

  return { limit, googleQuery, contextSummary: ctxBits.join('\n') };
}

type ActionCommand =
  | { kind: 'datetime' }
  | { kind: 'note'; text: string }
  | { kind: 'sticker'; text: string }
  | { kind: 'journal_export' }
  | { kind: 'stickers_export' }
  | { kind: 'market_order'; side: 'buy' | 'sell'; qty: number; symbol: string }
  | { kind: 'limit_order'; side: 'buy' | 'sell'; qty: number; symbol: string; price: number }
  | { kind: 'price_alert'; symbol: string; threshold: number; alertKind: 'gte' | 'lte' }
  | { kind: 'conditional_order'; side: 'buy' | 'sell'; qty: number; symbol: string; price: number };

function parseActionCommand(text: string): ActionCommand | null {
  const q = normalizeUserText(text);
  const asksExport = /(экспорт|выгруз|скач)/.test(q) || hasApproxWord(q, ['экспорт', 'выгрузи', 'скачай']);
  const asksJournal = /(журнал|ежедневник|дневник)/.test(q) || hasApproxWord(q, ['журнал', 'ежедневник', 'дневник']);
  const asksSticker = /(стикер|доск|cards?)/.test(q) || hasApproxWord(q, ['стикер', 'доска', 'карточка']);
  const asksBuy = /(купи|покупай|buy)/.test(q) || hasApproxWord(q, ['купи', 'покупай', 'buy']);
  const asksSell = /(продай|sell)/.test(q) || hasApproxWord(q, ['продай', 'sell']);
  if (/(сколько времени|какое время|время|дата|число сегодня|сегодняшняя дата|time now|date now)/.test(q)) {
    return { kind: 'datetime' };
  }
  if (asksExport && asksJournal) {
    return { kind: 'journal_export' };
  }
  if (asksExport && asksSticker) {
    return { kind: 'stickers_export' };
  }
  const note = /(сделай|создай|добавь).*(заметк[ауи]).*/.test(q);
  if (note) {
    const body = text.replace(/.*(заметк[ауи])\s*/i, '').trim();
    return { kind: 'note', text: body || 'Заметка от ИИ-ассистента' };
  }
  const sticker = /(сделай|создай|добавь).*(стикер).*/.test(q);
  if (sticker) {
    const body = text.replace(/.*(стикер)\s*/i, '').trim();
    return { kind: 'sticker', text: body || 'Стикер от ИИ-ассистента' };
  }
  const conditional = /(когда|если).*\b([a-z]{2,10})\b.*(достигнет|выше|ниже|>=|<=)\s*(\d+(?:[.,]\d+)?).*(купи|покупай|buy|продай|sell)\s*(\d+(?:[.,]\d+)?)/i.exec(
    text
  );
  if (conditional) {
    const symbol = conditional[2]!.toUpperCase();
    const price = Number(conditional[4]!.replace(',', '.'));
    const side = /(продай|sell)/i.test(conditional[5]!) ? 'sell' : 'buy';
    const qty = Number(conditional[6]!.replace(',', '.'));
    if (Number.isFinite(price) && Number.isFinite(qty) && price > 0 && qty > 0) {
      return { kind: 'conditional_order', side, qty, symbol, price };
    }
  }
  const limit = /(лимит|лимитную|лимитка).*(купи|покупай|buy|продай|sell)\s*(\d+(?:[.,]\d+)?)\s*([a-z]{2,10}).*(?:по|цене|price)\s*(\d+(?:[.,]\d+)?)/i.exec(
    text
  );
  if (limit) {
    const side = /(продай|sell)/i.test(limit[2]!) ? 'sell' : 'buy';
    const qty = Number(limit[3]!.replace(',', '.'));
    const symbol = limit[4]!.toUpperCase();
    const price = Number(limit[5]!.replace(',', '.'));
    if (Number.isFinite(qty) && Number.isFinite(price) && qty > 0 && price > 0) {
      return { kind: 'limit_order', side, qty, symbol, price };
    }
  }
  const market = /(купи|покупай|buy|продай|sell)\s*(\d+(?:[.,]\d+)?)\s*([a-z]{2,10})/i.exec(text);
  if (market) {
    const side = /(продай|sell)/i.test(market[1]!) || asksSell ? 'sell' : 'buy';
    const qty = Number(market[2]!.replace(',', '.'));
    const symbol = market[3]!.toUpperCase();
    if (Number.isFinite(qty) && qty > 0) {
      return { kind: 'market_order', side, qty, symbol };
    }
  }
  const fallbackMarket = /(\d+(?:[.,]\d+)?)\s*([a-z]{2,10})/i.exec(text);
  if ((asksBuy || asksSell) && fallbackMarket) {
    const side: 'buy' | 'sell' = asksSell ? 'sell' : 'buy';
    const qty = Number(fallbackMarket[1]!.replace(',', '.'));
    const symbol = fallbackMarket[2]!.toUpperCase();
    if (Number.isFinite(qty) && qty > 0) return { kind: 'market_order', side, qty, symbol };
  }
  const alert = /(уведом|сообщи|следи).*(когда|если).*\b([a-z]{2,10})\b.*(выше|ниже|достигнет|>=|<=)\s*(\d+(?:[.,]\d+)?)/i.exec(
    text
  );
  if (alert) {
    const symbol = alert[3]!.toUpperCase();
    const threshold = Number(alert[5]!.replace(',', '.'));
    const alertKind: 'gte' | 'lte' = /(ниже|<=)/i.test(alert[4]!) ? 'lte' : 'gte';
    if (Number.isFinite(threshold) && threshold > 0) {
      return { kind: 'price_alert', symbol, threshold, alertKind };
    }
  }
  return null;
}

function isAdvisorExecutionAction(cmd: ActionCommand): boolean {
  return (
    cmd.kind === 'market_order' ||
    cmd.kind === 'limit_order' ||
    cmd.kind === 'conditional_order' ||
    cmd.kind === 'price_alert'
  );
}

function describeAction(a: ActionCommand): string {
  if (a.kind === 'datetime') return 'показать дату и время устройства';
  if (a.kind === 'note') return `создать заметку: "${a.text.slice(0, 72)}"`;
  if (a.kind === 'sticker') return `создать стикер: "${a.text.slice(0, 72)}"`;
  if (a.kind === 'journal_export') return 'экспортировать ежедневник';
  if (a.kind === 'stickers_export') return 'экспортировать стикеры доски';
  if (a.kind === 'market_order') return `${a.side === 'buy' ? 'купить' : 'продать'} ${a.qty} ${a.symbol} по рынку`;
  if (a.kind === 'limit_order') return `создать лимитную заявку: ${a.side} ${a.qty} ${a.symbol} по ${a.price}`;
  if (a.kind === 'conditional_order') return `создать условную заявку: ${a.side} ${a.qty} ${a.symbol} при ${a.price}`;
  return `поставить уведомление по ${a.symbol} (${a.alertKind === 'gte' ? 'выше/равно' : 'ниже/равно'} ${a.threshold})`;
}

function isActionConfirmText(text: string): boolean {
  const q = normalizeUserText(text);
  return /^(да|ок|окей|подтверждаю|подтвердить|выполняй|execute|confirm)$/.test(q);
}

function isActionCancelText(text: string): boolean {
  const q = normalizeUserText(text);
  return /^(нет|отмена|стоп|cancel)$/.test(q);
}

type NoteWizardTarget = 'journal_note' | 'board_sticker';

type NoteWizardStart =
  | { step: 'pick_destination'; source: 'last_ai' | 'blank'; bodyDraft: string }
  | { step: 'ask_title'; target: NoteWizardTarget; source: 'last_ai' | 'blank'; bodyDraft: string };

type NoteWizardState =
  | NoteWizardStart
  | { step: 'ask_body'; target: NoteWizardTarget; title: string; bodyDraft: string }
  | { step: 'ask_attachment'; title: string; body: string };

function getLastAssistantPlain(msgs: AdvisorUiMessage[]): string | null {
  const m = [...msgs].reverse().find((x) => x.role === 'assistant' && x.content.trim().length > 0);
  return m?.content.trim() ?? null;
}

function defaultTitleFromBody(body: string): string {
  const line = body.split('\n').find((l) => l.trim().length > 0)?.trim() ?? '';
  const t = line.slice(0, 48).trim();
  return t || `ИИ · ${new Date().toLocaleDateString('ru-RU')}`;
}

/** Старт мастера: из ответа ИИ, пустая заметка/стикер или явное «уточни/пошагово». */
function parseNoteWizardStart(text: string, lastAi: string | null): NoteWizardStart | null {
  const q = normalizeUserText(text);
  const verb = /(создай|сделай|добавь|запиши|сохрани|перенеси|хочу|оформи)/.test(q);
  const mentionsJournal =
    /(заметк|ежедневник|журнал|дневник|в заметк)/.test(q) || hasApproxWord(q, ['заметка', 'заметку', 'заметки'], 2);
  const mentionsBoard = /(стикер|на доск|доску|доске|карточк)/.test(q) || hasApproxWord(q, ['стикер'], 2);
  const wizardHint =
    /(уточн|пошаг|мастер|интерактив|нов(ую|ая)|пуст(ую|ая)|с нуля|названи|как назвать|что внутр|что писать)/.test(
      q
    );

  const fromLast =
    !!lastAi &&
    (/(последн|этот|текущий).*(ответ|разбор|сообщен)/.test(q) ||
      /(из|с)\s+(последн|этот).*(ответ|разбор)/.test(q) ||
      /ответа ии|ответ ии|от ии/.test(q) ||
      /(сохрани|запиши|перенеси).*(ответ|разбор|последн|текст)/.test(q) ||
      /(на основе|по)\s+(последн|этот|ответ)/.test(q));

  const restJournal = text.replace(/^[\s\S]*?(заметк[ауи]|ежедневник|дневник)\s*/i, '').trim();
  const restBoard = text.replace(/^[\s\S]*?(стикер)\s*/i, '').trim();

  if (fromLast) {
    if (!mentionsJournal && !mentionsBoard && !/(сохрани|запиши|перенеси|добавь)/.test(q)) return null;
    const bodyDraft = lastAi!;
    if (mentionsJournal && !mentionsBoard) {
      return { step: 'ask_title', target: 'journal_note', source: 'last_ai', bodyDraft };
    }
    if (mentionsBoard && !mentionsJournal) {
      return { step: 'ask_title', target: 'board_sticker', source: 'last_ai', bodyDraft };
    }
    if (mentionsJournal && mentionsBoard) {
      return { step: 'pick_destination', source: 'last_ai', bodyDraft };
    }
    return { step: 'pick_destination', source: 'last_ai', bodyDraft };
  }

  if (!verb && !/(хочу\s+заметку|нужна\s+заметка)/.test(q)) return null;
  if (!mentionsJournal && !mentionsBoard) return null;

  const useBoard = mentionsBoard && !mentionsJournal;
  const rest = useBoard ? restBoard : restJournal;
  const shortRest = rest.length < 12;
  if (!wizardHint && !shortRest && rest.length >= 18) return null;

  const bodyDraft = shortRest ? '' : rest;
  if (mentionsJournal && mentionsBoard) {
    return { step: 'pick_destination', source: 'blank', bodyDraft };
  }
  if (mentionsJournal) {
    return { step: 'ask_title', target: 'journal_note', source: 'blank', bodyDraft };
  }
  return { step: 'ask_title', target: 'board_sticker', source: 'blank', bodyDraft };
}

async function createJournalExportFile(): Promise<string> {
  const data = await loadJournal();
  const base = FileSystem.documentDirectory;
  if (!base) throw new Error('documentDirectory недоступен');
  const uri = `${base}invest-journal-export-${Date.now()}.json`;
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(data), { encoding: FileSystem.EncodingType.UTF8 });
  return uri;
}

async function createStickersExportPdfFile(): Promise<string> {
  const data = await loadJournal();
  const board = data.boards.find((b) => b.id === data.activeBoardId) ?? data.boards[0];
  const rows = (board?.cards ?? [])
    .slice(0, 200)
    .map(
      (c, i) =>
        `<div style="margin:10px 0;padding:10px;border:1px solid #ddd;border-radius:8px;">
          <div style="font-weight:700">${i + 1}. ${(c.title || 'Стикер').replace(/</g, '&lt;')}</div>
          <div style="margin-top:6px;white-space:pre-wrap">${(c.description || '').replace(/</g, '&lt;')}</div>
        </div>`
    )
    .join('');
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;padding:16px"><h2>Экспорт стикеров доски</h2>${rows || '<p>Стикеров нет.</p>'}</body></html>`;
  const out = await Print.printToFileAsync({ html });
  return out.uri;
}

async function createStickersExportSvgFile(): Promise<string> {
  const data = await loadJournal();
  const board = data.boards.find((b) => b.id === data.activeBoardId) ?? data.boards[0];
  const cards = (board?.cards ?? []).slice(0, 24);
  const colW = 380;
  const cardH = 120;
  const gap = 12;
  const cols = 2;
  const rows = Math.max(1, Math.ceil(cards.length / cols));
  const width = colW * cols + gap * (cols + 1);
  const height = rows * (cardH + gap) + gap + 40;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let body = `<text x="16" y="28" font-size="20" font-family="Arial" fill="#111">Экспорт стикеров доски</text>`;
  cards.forEach((c, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = gap + col * (colW + gap);
    const y = 40 + gap + row * (cardH + gap);
    const title = esc(c.title || 'Стикер');
    const desc = esc((c.description || '').slice(0, 120));
    const color = c.color || '#fff9c4';
    body += `<rect x="${x}" y="${y}" width="${colW}" height="${cardH}" rx="12" fill="${color}" stroke="#ddd"/>`;
    body += `<text x="${x + 12}" y="${y + 24}" font-size="16" font-family="Arial" fill="#111">${title}</text>`;
    body += `<text x="${x + 12}" y="${y + 48}" font-size="13" font-family="Arial" fill="#333">${desc}</text>`;
  });
  if (cards.length === 0) body += `<text x="16" y="64" font-size="14" font-family="Arial" fill="#444">Стикеров нет.</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`;
  const base = FileSystem.documentDirectory;
  if (!base) throw new Error('documentDirectory недоступен');
  const uri = `${base}invest-stickers-export-${Date.now()}.svg`;
  await FileSystem.writeAsStringAsync(uri, svg, { encoding: FileSystem.EncodingType.UTF8 });
  return uri;
}

export function AdvisorScreen() {
  const navigation = useNavigation<DrawerNavigationProp<MainDrawerParamList>>();
  const insets = useSafeAreaInsets();
  const { colors, tokens, modalBackdrop, modalSurface } = useTheme();
  const {
    portfolioDisplayCurrency,
    ratingScoreOverride,
    portfolioTargetEquityPct,
    portfolioTargetCashMinPct,
    hintsEnabled,
    advisorAdviceOnly,
    advisorShowEducationalFooters,
    advisorAttachJournalCoach,
  } = usePrefs();
  const { items: watchlistItems } = useWatchlist();
  const {
    rub,
    usd,
    usdtCrypto,
    holdings,
    savings,
    transactions,
    portfolioInDisplay,
    lastPrices,
    quoteTrend,
    quoteChangePct,
    quoteStale,
    usdRub,
    cbrRateDate,
    limitOrders,
    refreshLastPrices,
    executeTrade,
    addLimitOrder,
  } = usePortfolio();
  const { profile } = useAuth();

  const baseUserScore = useMemo(
    () =>
      computeDemoUserScore({
        totalEquity: portfolioInDisplay.totalEquity,
        transactionCount: transactions.length,
        holdingsCount: holdings.length,
        openSavingsCount: savings.filter((x) => x.status === 'open').length,
      }),
    [portfolioInDisplay.totalEquity, transactions.length, holdings.length, savings]
  );
  const userScore = ratingScoreOverride ?? baseUserScore;
  const ratingLevel = useMemo(() => computeRatingLevel(userScore), [userScore]);

  const snapshot = useMemo(
    () =>
      buildAdvisorSnapshot({
        rub,
        usd,
        usdtCrypto,
        usdRub,
        cbrRateDate,
        holdings,
        lastPrices,
        quoteTrend,
        quoteChangePct,
        quoteStale,
        portfolioInDisplay,
        displayCurrency: portfolioDisplayCurrency,
        savings,
        limitOrders,
        watchlistItems: watchlistItems.map((w) => ({
          market: w.market,
          symbol: w.symbol,
          displaySymbol: w.displaySymbol,
          name: w.name,
        })),
        recentTransactions: transactions.slice(0, 12).map(formatTxLine),
        userScore,
        ratingLevel,
        targetEquityPct: portfolioTargetEquityPct,
        targetCashMinPct: portfolioTargetCashMinPct,
      }),
    [
      rub,
      usd,
      usdtCrypto,
      usdRub,
      cbrRateDate,
      holdings,
      lastPrices,
      quoteTrend,
      quoteChangePct,
      quoteStale,
      portfolioInDisplay,
      portfolioDisplayCurrency,
      savings,
      limitOrders,
      watchlistItems,
      transactions,
      userScore,
      ratingLevel,
      portfolioTargetEquityPct,
      portfolioTargetCashMinPct,
    ]
  );

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  /** Не блокировать первый кадр экрана: отложенное обновление котировок + не чаще 90 с (снижает ANR при входе). */
  const advisorScreenRefreshAtRef = useRef(0);
  const advisorPendingInteractionRef = useRef<{ cancel: () => void } | null>(null);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const t = setTimeout(() => {
        if (cancelled) return;
        advisorPendingInteractionRef.current?.cancel();
        advisorPendingInteractionRef.current = InteractionManager.runAfterInteractions(() => {
          advisorPendingInteractionRef.current = null;
          if (cancelled) return;
          const now = Date.now();
          if (now - advisorScreenRefreshAtRef.current < 90_000) return;
          advisorScreenRefreshAtRef.current = now;
          void refreshLastPrices();
        });
      }, 400);
      return () => {
        cancelled = true;
        clearTimeout(t);
        advisorPendingInteractionRef.current?.cancel();
        advisorPendingInteractionRef.current = null;
      };
    }, [refreshLastPrices])
  );

  const glanceCashPct = useMemo(() => {
    if (portfolioInDisplay.totalEquity <= 0) return 0;
    return (portfolioInDisplay.cashFree / portfolioInDisplay.totalEquity) * 100;
  }, [portfolioInDisplay.totalEquity, portfolioInDisplay.cashFree]);

  const [messages, setMessages] = useState<AdvisorUiMessage[]>([WELCOME_ASSISTANT]);
  /** Локально: показать сжатый текст ответа (без повторного запроса к API). */
  const [advisorBriefByKey, setAdvisorBriefByKey] = useState<Record<string, boolean>>({});
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [mode, setMode] = useState<AdvancedAdvisorMode>('deep');
  const [topCollapsed, setTopCollapsed] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [advisorHintClosed, setAdvisorHintClosed] = useState(false);
  const [analyzePickerOpen, setAnalyzePickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [selectedTarget, setSelectedTarget] = useState<AnalysisTarget>({ kind: 'portfolio_all' });
  const [compareMode, setCompareMode] = useState(false);
  const [compareTargets, setCompareTargets] = useState<InstrumentAnalysisTarget[]>([]);
  const [learnMap, setLearnMap] = useState<Record<string, LearnRec>>({});
  const [pendingLearnTargets, setPendingLearnTargets] = useState<InstrumentAnalysisTarget[]>([]);
  const [simulationOpen, setSimulationOpen] = useState(false);
  const [simulationScenario, setSimulationScenario] = useState<SimScenario>('base');
  const [simulationView, setSimulationView] = useState<'line' | 'candles'>('line');
  const [lastSimulation, setLastSimulation] = useState<ReturnType<typeof runAdvancedAdvisorDry>['simulation'] | null>(null);
  const [inlineChartEnabled, setInlineChartEnabled] = useState(true);
  const [lastSummary, setLastSummary] = useState<AnalysisSummary | null>(null);
  const [livePulse, setLivePulse] = useState<ExternalLiveSignals | null>(null);
  const [livePulseLoading, setLivePulseLoading] = useState(false);
  const [dialogStyle, setDialogStyle] = useState<DialogStyle>('friendly');
  const [topUiSection, setTopUiSection] = useState<TopUiSection>('analysis');
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceLang, setVoiceLang] = useState<VoiceLang>('ru-RU');
  const [voiceRate, setVoiceRate] = useState(0.96);
  const [voicePitch, setVoicePitch] = useState(1.0);
  const [voiceSummaryOnly, setVoiceSummaryOnly] = useState(true);
  const [advisorProfile, setAdvisorProfile] = useState<AdvisorLearnProfile>({
    preferredDialogStyle: 'friendly',
    intentCounts: {},
    recentReplyHashes: [],
  });
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [pendingTickerClarification, setPendingTickerClarification] = useState<PendingTickerClarification | null>(null);
  const [noteWizard, setNoteWizard] = useState<NoteWizardState | null>(null);
  const pendingModeRef = useRef<AdvancedAdvisorMode>('deep');
  const fabAnim = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);
  const simShotRef = useRef<InstanceType<typeof ViewShot> | null>(null);

  const portfolioTargets = useMemo<InstrumentAnalysisTarget[]>(
    () =>
      holdings
        .map((h) => ({
          kind: 'portfolio_instrument' as const,
          market: h.market,
          symbol: h.symbol,
          label: `${h.displaySymbol} • ${h.name}`,
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'ru')),
    [holdings]
  );
  const marketTargets = useMemo<InstrumentAnalysisTarget[]>(
    () =>
      flattenMarketPresets()
        .map((x) => ({
          kind: 'market_instrument' as const,
          market: x.market,
          symbol: x.symbol,
          label: `${x.symbol} • ${x.label}`,
        }))
        .slice(0, 500),
    []
  );
  const localTopStocks = useMemo(() => {
    const collect = (m: 'moex' | 'global') =>
      MARKET_PRESETS[m]
        .map((p) => {
          const key = holdingKey(m, p.symbol);
          const px = lastPrices[key];
          const trend = quoteTrend[key] ?? 'flat';
          const rank = trend === 'up' ? 2 : trend === 'flat' ? 1 : 0;
          return {
            market: m,
            symbol: p.symbol,
            label: p.label,
            trend,
            rank,
            price: Number.isFinite(px) ? px : null,
          };
        })
        .sort((a, b) => b.rank - a.rank || a.symbol.localeCompare(b.symbol))
        .slice(0, 6);
    return {
      moex: collect('moex'),
      global: collect('global'),
    };
  }, [lastPrices, quoteTrend]);
  const symbolLookup = useMemo(() => {
    const map = new Map<string, { market: Market; symbol: string; displaySymbol: string; name: string }>();
    for (const h of holdings) {
      map.set(h.symbol.toUpperCase(), {
        market: h.market,
        symbol: h.symbol.toUpperCase(),
        displaySymbol: h.displaySymbol,
        name: h.name,
      });
    }
    for (const p of flattenMarketPresets()) {
      const key = p.symbol.toUpperCase();
      if (!map.has(key)) {
        map.set(key, {
          market: p.market,
          symbol: key,
          displaySymbol: p.symbol,
          name: p.label,
        });
      }
    }
    return map;
  }, [holdings]);
  const knownSymbols = useMemo(() => Array.from(symbolLookup.keys()), [symbolLookup]);
  const portfolioTickerList = useMemo(
    () => [...new Set(holdings.map((h) => h.symbol.toUpperCase()))],
    [holdings]
  );
  const watchlistTickerList = useMemo(
    () => [...new Set(watchlistItems.map((w) => w.symbol.toUpperCase()))],
    [watchlistItems]
  );
  const localPortfolioLosers = useMemo(() => {
    return holdings
      .map((h) => {
        const key = holdingKey(h.market, h.symbol);
        const px = lastPrices[key] ?? h.avgCost;
        const base = h.avgCost > 0 ? ((px - h.avgCost) / h.avgCost) * 100 : 0;
        const pnlPct = Number.isFinite(base) ? base : 0;
        return {
          symbol: h.displaySymbol,
          market: h.market,
          pnlPct,
          price: px,
          avg: h.avgCost,
        };
      })
      .filter((x) => x.pnlPct < 0)
      .sort((a, b) => a.pnlPct - b.pnlPct)
      .slice(0, 6);
  }, [holdings, lastPrices]);
  const queryNorm = pickerQuery.trim().toLowerCase();
  const filteredPortfolioTargets = useMemo(() => {
    if (!queryNorm) return portfolioTargets;
    return portfolioTargets.filter(
      (x) => x.symbol.toLowerCase().includes(queryNorm) || x.label.toLowerCase().includes(queryNorm)
    );
  }, [portfolioTargets, queryNorm]);
  const filteredMarketTargets = useMemo(() => {
    if (!queryNorm) return marketTargets.slice(0, 120);
    return marketTargets
      .filter((x) => x.symbol.toLowerCase().includes(queryNorm) || x.label.toLowerCase().includes(queryNorm))
      .slice(0, 150);
  }, [marketTargets, queryNorm]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        banner: {
          marginHorizontal: tokens.space.lg,
          marginTop: tokens.space.sm,
          padding: tokens.space.md,
          borderRadius: tokens.radii.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        bannerTitle: { color: colors.text, fontWeight: '800', fontSize: 14, marginBottom: 6 },
        bannerBody: { color: colors.muted, fontSize: 13, lineHeight: 18 },
        pulseCard: {
          marginTop: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
          padding: tokens.space.sm,
        },
        pulseHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
        pulseTitle: { color: colors.text, fontWeight: '800', fontSize: 12 },
        pulseTag: {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: tokens.radii.xl,
          paddingHorizontal: 8,
          paddingVertical: 3,
        },
        pulseTagText: { color: colors.text, fontWeight: '800', fontSize: 11 },
        pulseRow: { marginTop: 6, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
        pulseChip: {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          paddingHorizontal: 8,
          paddingVertical: 4,
          backgroundColor: colors.bg,
        },
        pulseChipText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
        quickRow: {
          paddingHorizontal: tokens.space.lg,
          paddingBottom: tokens.space.sm,
        },
        topSectionRow: {
          flexDirection: 'row',
          gap: tokens.space.sm,
          marginTop: tokens.space.sm,
        },
        topSectionScroll: { flexGrow: 0 },
        topSectionBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 6,
          paddingHorizontal: 10,
          borderRadius: tokens.radii.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        topSectionBtnActive: {
          borderColor: colors.blue,
          backgroundColor: `${colors.blue}1a`,
        },
        topSectionBtnText: { color: colors.text, fontSize: 12, fontWeight: '700' },
        topHeaderRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: tokens.space.sm,
        },
        topHeaderTitle: { color: colors.text, fontWeight: '800', fontSize: 14 },
        collapseBtn: {
          width: 34,
          height: 34,
          borderRadius: 17,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        quickBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: tokens.space.sm,
          paddingVertical: tokens.space.md,
          paddingHorizontal: tokens.space.lg,
          borderRadius: tokens.radii.lg,
          backgroundColor: colors.blue,
        },
        pickerModalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        pickerSheet: {
          backgroundColor: modalSurface(colors.card),
          borderTopLeftRadius: tokens.radii.xxl,
          borderTopRightRadius: tokens.radii.xxl,
          borderWidth: 1,
          borderColor: colors.border,
          maxHeight: '85%',
          paddingHorizontal: tokens.space.lg,
          paddingTop: tokens.space.md,
          paddingBottom: Math.max(insets.bottom, tokens.space.md),
        },
        pickerTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: tokens.space.sm },
        pickerInput: {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          color: colors.text,
          backgroundColor: colors.bg,
          marginBottom: tokens.space.sm,
        },
        pickerSectionTitle: {
          color: colors.muted,
          fontSize: 12,
          fontWeight: '700',
          marginTop: tokens.space.sm,
          marginBottom: 6,
        },
        pickerItem: {
          paddingVertical: tokens.space.sm,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        pickerItemText: { color: colors.text, fontSize: 13, fontWeight: '600' },
        pickerSub: { color: colors.muted, fontSize: 11, marginTop: 2 },
        simModalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        simSheet: {
          backgroundColor: modalSurface(colors.card),
          borderTopLeftRadius: tokens.radii.xxl,
          borderTopRightRadius: tokens.radii.xxl,
          borderWidth: 1,
          borderColor: colors.border,
          maxHeight: '82%',
          paddingHorizontal: tokens.space.lg,
          paddingTop: tokens.space.md,
          paddingBottom: Math.max(insets.bottom, tokens.space.md),
        },
        simTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: tokens.space.sm },
        simRow: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm, marginBottom: tokens.space.sm },
        simChartCard: {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: tokens.radii.lg,
          backgroundColor: colors.bg,
          padding: tokens.space.sm,
        },
        simMetaRow: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: tokens.space.sm,
          marginTop: tokens.space.sm,
        },
        simMetaChip: {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: tokens.radii.xl,
          backgroundColor: colors.surfaceMuted,
          paddingVertical: 4,
          paddingHorizontal: 8,
        },
        simMetaChipText: { color: colors.text, fontSize: 11, fontWeight: '700' },
        memoryModalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        memorySheet: {
          backgroundColor: modalSurface(colors.card),
          borderTopLeftRadius: tokens.radii.xxl,
          borderTopRightRadius: tokens.radii.xxl,
          borderWidth: 1,
          borderColor: colors.border,
          maxHeight: '70%',
          paddingHorizontal: tokens.space.lg,
          paddingTop: tokens.space.md,
          paddingBottom: Math.max(insets.bottom, tokens.space.md),
        },
        memoryTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: tokens.space.sm },
        memoryText: { color: colors.text, fontSize: 13, fontWeight: '600', marginBottom: 6 },
        quickBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
        quickHint: {
          marginTop: tokens.space.xs,
          textAlign: 'center',
          color: colors.muted,
          fontSize: 12,
          fontWeight: '600',
        },
        hintCard: {
          marginTop: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
          padding: tokens.space.sm,
        },
        hintCardHead: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 4,
        },
        hintCardTitle: { color: colors.text, fontWeight: '800', fontSize: 12 },
        hintCloseBtn: {
          width: 22,
          height: 22,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
        },
        hintCardBody: { color: colors.muted, fontSize: 12, lineHeight: 16, fontWeight: '600' },
        quickChipsWrap: {
          marginHorizontal: tokens.space.lg,
          marginBottom: tokens.space.sm,
        },
        quickChipsScroll: { flexGrow: 0 },
        quickChipsRow: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: tokens.space.sm,
          paddingVertical: tokens.space.xs,
        },
        quickChip: {
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.radii.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        quickChipText: { color: colors.text, fontWeight: '800', fontSize: 13 },
        modeRow: {
          marginHorizontal: tokens.space.lg,
          marginBottom: tokens.space.sm,
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: tokens.space.sm,
        },
        modeChip: {
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.radii.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        modeChipActive: {
          borderColor: colors.blue,
          backgroundColor: `${colors.blue}1f`,
        },
        modeChipText: { color: colors.text, fontWeight: '700', fontSize: 12 },
        actionBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.radii.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.card,
        },
        actionBtnText: { color: colors.text, fontWeight: '700', fontSize: 12 },
        scroll: { flex: 1 },
        scrollContent: { paddingHorizontal: tokens.space.lg, paddingVertical: tokens.space.md, gap: tokens.space.md },
        bubbleRow: { flexDirection: 'row', justifyContent: 'flex-start', alignItems: 'flex-end', gap: 8 },
        bubbleRowUser: { justifyContent: 'flex-end' },
        bubbleAvatar: {
          width: 24,
          height: 24,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
          marginBottom: 2,
        },
        bubbleAvatarText: { color: colors.muted, fontSize: 10, fontWeight: '800' },
        bubbleAvatarImage: { width: 24, height: 24, borderRadius: 12 },
        bubble: {
          maxWidth: '82%',
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderRadius: 18,
          borderWidth: StyleSheet.hairlineWidth,
        },
        bubbleAssistant: {
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderBottomLeftRadius: 6,
        },
        bubbleUser: {
          backgroundColor: `${colors.blue}1f`,
          borderColor: `${colors.blue}55`,
          borderBottomRightRadius: 6,
        },
        bubbleText: { color: colors.text, fontSize: 15, lineHeight: 21, fontWeight: '600' },
        intelBlocksWrap: { gap: 10, marginTop: 2 },
        intelSectionCard: {
          borderRadius: tokens.radii.md,
          padding: 10,
          backgroundColor: colors.surfaceMuted,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          gap: 6,
        },
        intelSectionTitle: { fontSize: 13, fontWeight: '800', color: colors.text },
        intelSectionBody: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.muted },
        intelNewsCard: {
          marginTop: 2,
          padding: 10,
          borderRadius: tokens.radii.md,
          backgroundColor: colors.bg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        intelNewsTitle: { fontSize: 14, fontWeight: '800', color: colors.text },
        intelNewsMeta: { fontSize: 11, fontWeight: '700', color: colors.muted, marginTop: 4 },
        intelNewsPreview: { fontSize: 12, lineHeight: 18, fontWeight: '600', color: colors.muted, marginTop: 6 },
        intelNewsLink: { fontSize: 12, fontWeight: '800', color: colors.blue, marginTop: 8 },
        intelFollowUpBlock: { marginTop: 10, gap: 6 },
        intelFollowUpLabel: {
          color: colors.muted,
          fontSize: 11,
          fontWeight: '800',
          textTransform: 'uppercase',
          letterSpacing: 0.3,
        },
        bubbleMeta: { marginTop: 4, color: colors.muted, fontSize: 10, fontWeight: '700', textAlign: 'right' },
        bubbleTaskHint: { marginTop: 8, color: colors.muted, fontSize: 12, fontWeight: '700' },
        bubbleChartWrap: {
          marginTop: 8,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          backgroundColor: colors.bg,
          padding: 6,
        },
        scoreCardWrap: {
          marginTop: 8,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          backgroundColor: colors.surfaceMuted,
          padding: 8,
          gap: 4,
        },
        scoreCardTitle: { color: colors.text, fontWeight: '800', fontSize: 12 },
        scoreCardText: { color: colors.muted, fontWeight: '700', fontSize: 12 },
        followUpRow: { marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
        glanceStrip: {
          marginHorizontal: tokens.space.lg,
          marginBottom: tokens.space.sm,
          padding: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
          gap: 6,
        },
        glanceStripTitle: { color: colors.muted, fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
        glanceChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
        glanceChip: {
          color: colors.text,
          fontSize: 12,
          fontWeight: '700',
          paddingVertical: 4,
          paddingHorizontal: 8,
          borderRadius: tokens.radii.md,
          backgroundColor: colors.card,
          overflow: 'hidden',
        },
        rateRow: { marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
        rateHint: { color: colors.muted, fontSize: 11, fontWeight: '700' },
        fabWrap: {
          position: 'absolute',
          right: tokens.space.lg,
          bottom: Math.max(insets.bottom + 80, 92),
          alignItems: 'flex-end',
          gap: tokens.space.sm,
          zIndex: 20,
        },
        fabMain: {
          width: 52,
          height: 52,
          borderRadius: 26,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.blue,
        },
        fabItem: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          borderRadius: tokens.radii.xl,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          backgroundColor: colors.card,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        fabItemText: { color: colors.text, fontWeight: '700', fontSize: 12 },
        fabBackdrop: {
          ...StyleSheet.absoluteFillObject,
          backgroundColor: '#000',
          zIndex: 10,
        },
        inputRow: {
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: tokens.space.sm,
          paddingHorizontal: tokens.space.lg,
          paddingTop: tokens.space.sm,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          backgroundColor: colors.headerSurface,
        },
        input: {
          flex: 1,
          minHeight: 44,
          maxHeight: 120,
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          color: colors.text,
          fontSize: 15,
          fontWeight: '600',
          backgroundColor: colors.bg,
        },
        sendBtn: {
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.blue,
        },
        sendBtnDisabled: { opacity: 0.45 },
      }),
    [colors, tokens, insets.bottom, modalBackdrop, modalSurface]
  );

  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(t);
  }, [messages]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(ADVISOR_LEARN_KEY);
        if (cancelled || !raw) return;
        const parsed = JSON.parse(raw) as Record<string, LearnRec>;
        if (parsed && typeof parsed === 'object') setLearnMap(parsed);
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(ADVISOR_PROFILE_KEY);
        if (cancelled || !raw) return;
        const parsed = JSON.parse(raw) as Partial<AdvisorLearnProfile>;
        if (!parsed || typeof parsed !== 'object') return;
        setAdvisorProfile((prev) => ({
          preferredDialogStyle:
            parsed.preferredDialogStyle === 'coach' ||
            parsed.preferredDialogStyle === 'concise' ||
            parsed.preferredDialogStyle === 'friendly' ||
            parsed.preferredDialogStyle === 'quiz'
              ? parsed.preferredDialogStyle
              : prev.preferredDialogStyle,
          intentCounts: parsed.intentCounts && typeof parsed.intentCounts === 'object' ? parsed.intentCounts : prev.intentCounts,
          recentReplyHashes: Array.isArray(parsed.recentReplyHashes) ? parsed.recentReplyHashes.slice(0, 8) : prev.recentReplyHashes,
          advisorRatingUp: typeof parsed.advisorRatingUp === 'number' ? parsed.advisorRatingUp : prev.advisorRatingUp,
          advisorRatingDown: typeof parsed.advisorRatingDown === 'number' ? parsed.advisorRatingDown : prev.advisorRatingDown,
          advisorFeedbackTags:
            parsed.advisorFeedbackTags && typeof parsed.advisorFeedbackTags === 'object'
              ? parsed.advisorFeedbackTags
              : prev.advisorFeedbackTags,
        }));
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(ADVISOR_VOICE_PREFS_KEY);
        if (cancelled || !raw) return;
        const parsed = JSON.parse(raw) as Partial<VoicePrefs>;
        if (typeof parsed.enabled === 'boolean') setVoiceEnabled(parsed.enabled);
        if (parsed.lang === 'ru-RU' || parsed.lang === 'en-US') setVoiceLang(parsed.lang);
        if (typeof parsed.rate === 'number' && Number.isFinite(parsed.rate)) setVoiceRate(parsed.rate);
        if (typeof parsed.pitch === 'number' && Number.isFinite(parsed.pitch)) setVoicePitch(parsed.pitch);
        if (typeof parsed.summaryOnly === 'boolean') setVoiceSummaryOnly(parsed.summaryOnly);
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    const prefs: VoicePrefs = {
      enabled: voiceEnabled,
      lang: voiceLang,
      rate: voiceRate,
      pitch: voicePitch,
      summaryOnly: voiceSummaryOnly,
    };
    void AsyncStorage.setItem(ADVISOR_VOICE_PREFS_KEY, JSON.stringify(prefs));
  }, [voiceEnabled, voiceLang, voiceRate, voicePitch, voiceSummaryOnly]);

  useEffect(() => {
    Animated.timing(fabAnim, {
      toValue: fabOpen ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [fabAnim, fabOpen]);
  useEffect(() => {
    if (!FEATURE_FLAGS.externalDataLiveSignals) return;
    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | undefined;
    const load = async () => {
      setLivePulseLoading(true);
      try {
        const data = await fetchExternalLiveSignals();
        if (!cancelled) setLivePulse(data);
      } catch {
        if (!cancelled) setLivePulse(null);
      } finally {
        if (!cancelled) setLivePulseLoading(false);
      }
    };
    const task = InteractionManager.runAfterInteractions(() => {
      if (cancelled) return;
      void load();
      intervalId = setInterval(() => void load(), 90_000);
    });
    return () => {
      cancelled = true;
      task.cancel();
      if (intervalId) clearInterval(intervalId);
    };
  }, []);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          onPress={() => {
            Alert.alert('Очистить переписку?', 'История чата будет удалена с устройства.', [
              { text: 'Отмена', style: 'cancel' },
              {
                text: 'Очистить',
                style: 'destructive',
                onPress: () => {
                  setMessages([WELCOME_ASSISTANT]);
                  void AsyncStorage.removeItem(CHAT_STORAGE_KEY);
                },
              },
            ]);
          }}
          hitSlop={12}
          accessibilityLabel="Очистить чат"
        >
          <Ionicons name="trash-outline" size={22} color={colors.text} />
        </Pressable>
      ),
    });
  }, [navigation, colors.text]);

  useEffect(() => {
    let cancelled = false;
    const task = InteractionManager.runAfterInteractions(() => {
      void (async () => {
      try {
        const raw = await AsyncStorage.getItem(CHAT_STORAGE_KEY);
        if (cancelled || !raw) {
          setHydrated(true);
          return;
        }
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed) || parsed.length === 0) {
          setHydrated(true);
          return;
        }
        const cleaned: AdvisorUiMessage[] = [];
        for (const m of parsed) {
          if (
            m &&
            typeof m === 'object' &&
            (m as AdvisorMessage).role &&
            typeof (m as AdvisorMessage).content === 'string'
          ) {
            const role = (m as AdvisorMessage).role;
            if (role === 'user' || role === 'assistant') {
              const suggestedTasks = Array.isArray((m as AdvisorUiMessage).suggestedTasks)
                ? (m as AdvisorUiMessage).suggestedTasks
                    ?.filter((x) => x && typeof x.title === 'string' && x.title.trim().length > 0)
                    .map((x) => ({ title: x.title.trim().slice(0, 500) }))
                : undefined;
              const simulation =
                role === 'assistant' &&
                (m as AdvisorUiMessage).simulation &&
                typeof (m as AdvisorUiMessage).simulation === 'object'
                  ? (m as AdvisorUiMessage).simulation
                  : undefined;
              const summary =
                role === 'assistant' &&
                (m as AdvisorUiMessage).summary &&
                typeof (m as AdvisorUiMessage).summary === 'object'
                  ? (m as AdvisorUiMessage).summary
                  : undefined;
              const ar = (m as AdvisorUiMessage).advisorRating;
              const arOk = ar === 'up' || ar === 'down';
              const aft = (m as AdvisorUiMessage).advisorFeedbackTag;
              cleaned.push({
                role,
                content: (m as AdvisorMessage).content,
                createdAt:
                  typeof (m as AdvisorUiMessage).createdAt === 'string'
                    ? (m as AdvisorUiMessage).createdAt
                    : undefined,
                ...(suggestedTasks ? { suggestedTasks } : {}),
                ...(simulation ? { simulation } : {}),
                ...(summary ? { summary } : {}),
                ...(Array.isArray((m as AdvisorUiMessage).quickReplies)
                  ? { quickReplies: (m as AdvisorUiMessage).quickReplies?.filter((x) => typeof x === 'string').slice(0, 6) }
                  : {}),
                ...((m as AdvisorUiMessage).openComparePicker === true ? { openComparePicker: true } : {}),
                ...(arOk ? { advisorRating: ar, ...(typeof aft === 'string' && aft ? { advisorFeedbackTag: aft } : {}) } : {}),
                ...(Array.isArray((m as AdvisorUiMessage).companyIntelChart) &&
                (m as AdvisorUiMessage).companyIntelChart!.length >= 2 &&
                (m as AdvisorUiMessage).companyIntelChart!.every((x) => typeof x === 'number' && Number.isFinite(x))
                  ? { companyIntelChart: (m as AdvisorUiMessage).companyIntelChart!.slice(0, 120) }
                  : {}),
                ...((): {} | { compareIntelPeerChart: { closes: number[]; label: string } } => {
                  const pc = (m as AdvisorUiMessage).compareIntelPeerChart;
                  if (!pc || typeof pc !== 'object') return {};
                  if (typeof pc.label !== 'string' || !pc.label.trim()) return {};
                  if (!Array.isArray(pc.closes) || pc.closes.length < 2) return {};
                  if (!pc.closes.every((x) => typeof x === 'number' && Number.isFinite(x))) return {};
                  return {
                    compareIntelPeerChart: {
                      label: pc.label.trim().slice(0, 32),
                      closes: pc.closes.slice(0, 120),
                    },
                  };
                })(),
                ...((): {} | { compareIntelMeta: { primaryLabel: string; peerLabel: string } } => {
                  const cm = (m as AdvisorUiMessage).compareIntelMeta;
                  if (!cm || typeof cm !== 'object') return {};
                  if (typeof cm.primaryLabel !== 'string' || typeof cm.peerLabel !== 'string') return {};
                  const a = cm.primaryLabel.trim().slice(0, 32);
                  const b = cm.peerLabel.trim().slice(0, 32);
                  if (!a || !b) return {};
                  return { compareIntelMeta: { primaryLabel: a, peerLabel: b } };
                })(),
                ...((): {} | { intelSaveKind: 'ticker_compare' | 'asset_class' | 'product_pick' } => {
                  const k = (m as AdvisorUiMessage).intelSaveKind;
                  if (k === 'ticker_compare' || k === 'asset_class' || k === 'product_pick') return { intelSaveKind: k };
                  return {};
                })(),
                ...((): {} | { intelPayload: AdvisorIntelPayload } => {
                  const ip = (m as AdvisorUiMessage).intelPayload;
                  if (
                    !ip ||
                    typeof ip !== 'object' ||
                    !Array.isArray(ip.sections) ||
                    ip.sections.length === 0 ||
                    !ip.sections.every((s) => s && typeof s.title === 'string' && typeof s.body === 'string')
                  ) {
                    return {};
                  }
                  const newsItems = Array.isArray(ip.newsItems)
                    ? ip.newsItems.filter(
                        (n) =>
                          n &&
                          typeof n.title === 'string' &&
                          typeof n.url === 'string' &&
                          typeof n.metaLine === 'string'
                      )
                    : undefined;
                  const fu = Array.isArray(ip.followUpPrompts)
                    ? ip.followUpPrompts.filter((x) => typeof x === 'string' && x.trim().length > 0).slice(0, 8)
                    : undefined;
                  return {
                    intelPayload: {
                      sections: ip.sections.slice(0, 24),
                      ...(newsItems?.length ? { newsItems: newsItems.slice(0, 12) } : {}),
                      ...(fu?.length ? { followUpPrompts: fu } : {}),
                    },
                  };
                })(),
              });
            }
          }
        }
        if (cleaned.length > 0) {
          setMessages(cleaned);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setHydrated(true);
      }
      })();
    });
    return () => {
      cancelled = true;
      task.cancel();
    };
  }, []);

  const persistMessages = useCallback((next: AdvisorUiMessage[]) => {
    void AsyncStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(next));
  }, []);

  const applyAdvisorMessageRating = useCallback(
    (messageIndex: number, rating: 'up' | 'down', feedbackTag?: string) => {
      setMessages((prev) => {
        const next = prev.map((msg, i) =>
          i === messageIndex
            ? {
                ...msg,
                advisorRating: rating,
                ...(feedbackTag ? { advisorFeedbackTag: feedbackTag } : {}),
              }
            : msg
        );
        persistMessages(next);
        return next;
      });
      setAdvisorProfile((prev) => {
        const next: AdvisorLearnProfile = {
          preferredDialogStyle: prev.preferredDialogStyle,
          intentCounts: { ...prev.intentCounts },
          recentReplyHashes: [...prev.recentReplyHashes],
          advisorRatingUp: (prev.advisorRatingUp ?? 0) + (rating === 'up' ? 1 : 0),
          advisorRatingDown: (prev.advisorRatingDown ?? 0) + (rating === 'down' ? 1 : 0),
          advisorFeedbackTags: { ...(prev.advisorFeedbackTags ?? {}) },
        };
        if (feedbackTag) {
          next.advisorFeedbackTags![feedbackTag] = (next.advisorFeedbackTags![feedbackTag] ?? 0) + 1;
        }
        void AsyncStorage.setItem(ADVISOR_PROFILE_KEY, JSON.stringify(next));
        return next;
      });
    },
    [persistMessages]
  );
  const stopSpeaking = useCallback(() => {
    Speech.stop();
    setIsSpeaking(false);
  }, []);
  const speakText = useCallback(
    (text: string, utteranceLang?: VoiceLang) => {
      if (!voiceEnabled || !text.trim()) return;
      const prepared = voiceSummaryOnly
        ? text
            .split('\n')
            .map((x) => x.trim())
            .filter(Boolean)
            .slice(0, 3)
            .join('. ')
            .slice(0, 360)
        : text;
      if (!prepared.trim()) return;
      Speech.stop();
      setIsSpeaking(true);
      Speech.speak(prepared, {
        language: utteranceLang ?? voiceLang,
        pitch: voicePitch,
        rate: voiceRate,
        onDone: () => setIsSpeaking(false),
        onStopped: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false),
      });
    },
    [voiceEnabled, voiceSummaryOnly, voiceLang, voicePitch, voiceRate]
  );
  const speakLastReply = useCallback(() => {
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant' && m.content.trim().length > 0);
    if (!lastAssistant) {
      Alert.alert('Нет ответа', 'Сначала получите ответ ИИ-тренера.');
      return;
    }
    speakText(lastAssistant.content);
  }, [messages, speakText]);

  const runRound = useCallback(
    async (userText: string, opts?: { refreshQuotesFirst?: boolean }) => {
      const trimmed = userText.trim();
      if (!trimmed || loading) return;
      if (!FEATURE_FLAGS.aiDryRunMode && !isAdvisorApiConfigured()) {
        Alert.alert(
          'API не настроен',
          'Добавьте в .env переменную EXPO_PUBLIC_ADVISOR_PROXY_URL (ваш бэкенд) или EXPO_PUBLIC_ADVISOR_OPENAI_KEY (только для разработки), перезапустите Expo.'
        );
        return;
      }

      const prevMessages = messages;
      const userMsg: AdvisorUiMessage = { role: 'user', content: trimmed, createdAt: new Date().toISOString() };
      const nextHistory = [...prevMessages, userMsg];
      setInput('');
      setLoading(true);
      const assistantStartedAt = new Date().toISOString();
      setMessages([...nextHistory, { role: 'assistant', content: '', createdAt: assistantStartedAt }]);

      let streamedText = '';
      try {
        let advisorSnapshot = snapshot;
        if (opts?.refreshQuotesFirst) {
          await refreshLastPrices();
          await new Promise<void>((r) => setTimeout(r, 450));
          advisorSnapshot = snapshotRef.current;
        }
        const replySpeechLang: VoiceLang | undefined = detectAdvisorUserLang(trimmed) === 'en' ? 'en-US' : undefined;
        const speakAssistantReply = (s: string) => speakText(s, replySpeechLang);
        const lastAiWizard = getLastAssistantPlain(prevMessages);

        let journalSnippet: string | null = null;
        if (advisorAttachJournalCoach) {
          try {
            journalSnippet = await loadLatestJournalSnippetForCoach();
          } catch {
            journalSnippet = null;
          }
        }
        const { focus: glossaryFocusRaw, listOverview: glossaryListOverviewRaw } =
          matchGlossaryInUserMessage(trimmed);
        const qNorm = normalizeUserText(trimmed);
        const userWantsTickerCompare = wantsCompareLexeme(qNorm);
        const explicitGlossaryAsk =
          /что\s+такое|что\s+за\s|глоссар|список\s+термин|перечисли\s+термин|объясни\s+термин|(^|\s)термин(\s|$)|(^|\s)понятие(\s|$)|расскажи\s+про\s+понятие/i.test(
            trimmed
          );
        const stripGlossaryForCompareTask = userWantsTickerCompare && !explicitGlossaryAsk;
        let glossaryFocus = stripGlossaryForCompareTask ? [] : glossaryFocusRaw;
        let glossaryListOverview = stripGlossaryForCompareTask ? false : glossaryListOverviewRaw;
        /** «Три ошибки новичка» / портфель — не смешивать с подсказками глоссария («расскажи…» и т.д.). */
        const wantsRookieMistakes =
          !userWantsTickerCompare &&
          (/(?:три|3)\s+(?:вероятн|типичн|частых?|главн)?\s*ошиб/i.test(trimmed) ||
            /ошибк.*новичк|новичк.*ошибк/i.test(trimmed) ||
            /(?:ошибк|новичк).*(?:портфел|мои\s+позиц)|(?:портфел|мои\s+позиц).*(?:ошибк|новичк)/i.test(trimmed));
        if (wantsRookieMistakes) {
          glossaryFocus = [];
          glossaryListOverview = false;
        }
        const watchlistMentorDeepDive = !userWantsTickerCompare && wantsWatchlistMentorDeepDive(trimmed);
        if (watchlistMentorDeepDive) {
          glossaryFocus = [];
          glossaryListOverview = false;
        }
        let intent = classifyAdvisorChatIntent(trimmed);
        if (wantsRookieMistakes || watchlistMentorDeepDive) {
          intent = 'portfolio_review';
        }
        if (glossaryListOverview) {
          intent = 'definition';
        } else if (
          glossaryFocus.length > 0 &&
          intent !== 'portfolio_review' &&
          intent !== 'compare_choice'
        ) {
          const shortOrDef =
            trimmed.length <= 48 ||
            /что\s+такое|что\s+за\s|что\s+значит|расскажи|объясни|понятие|термин|глоссар|означает|определен/i.test(
              trimmed
            );
          if (shortOrDef) intent = 'definition';
        }
        if (userWantsTickerCompare) {
          intent = 'compare_choice';
        }
        let replyFormatHint: 'rookie_three_mistakes' | 'simplify_three_steps' | null = null;
        if (
          lastAiWizard &&
          (/\b(?:три|3)\s+(?:простых?\s+)?шаг|\bпо\s+шагам\b|\bпошагов/i.test(qNorm) ||
            (/\b(?:разбери|поясни|упрости|сформулируй)\b/.test(qNorm) &&
              (/\b(?:это|выше|предыдущ|прошл|ответ|анализ|разбор|список)\b/.test(qNorm) ||
                /\bв\s+три\s+прост/.test(qNorm))))
        ) {
          replyFormatHint = 'simplify_three_steps';
        } else if (wantsRookieMistakes) {
          replyFormatHint = 'rookie_three_mistakes';
        }
        const priorUsers = prevMessages.filter((m) => m.role === 'user');
        const sessionTopicHint =
          priorUsers.length > 0 ? priorUsers[priorUsers.length - 1]!.content.trim().slice(0, 160) : null;
        const fbTags = advisorProfile.advisorFeedbackTags;
        const preferShorter =
          (fbTags?.too_long ?? 0) >= 2 || (fbTags?.too_long ?? 0) > (fbTags?.off_topic ?? 0);
        const mathHit = tryAdvisorMathScratchpad(trimmed);
        const coachAugment = {
          dialogStyle: dialogStyle as 'friendly' | 'coach' | 'concise' | 'quiz',
          intent,
          preferShorterFromFeedback: preferShorter,
          sessionTopicHint: sessionTopicHint || null,
          replyFormatHint,
          watchlistMentorDeepDive: watchlistMentorDeepDive || undefined,
          journalSnippet,
          glossaryFocus: glossaryFocus.length > 0 ? glossaryFocus : undefined,
          glossaryListOverview: glossaryListOverview || undefined,
          mathScratchpad: mathHit ? formatMathScratchpadForCoach(mathHit) : undefined,
        };

        const finishNoteWizard = async (w: {
          target: NoteWizardTarget;
          title: string;
          body: string;
        }) => {
          const title = w.title.trim().slice(0, 200) || 'Без названия';
          const body = w.body.trim();
          if (w.target === 'journal_note') {
            await appendAdvisorTextNote(title, body);
            return `Готово: заметка «${title}» в ежедневнике.`;
          }
          const data = await loadJournal();
          const card: BoardCard = {
            id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            title,
            description: body,
            x: 60,
            y: 80,
            w: 200,
            h: 128,
            color: STICKY_PALETTE[data.boards[0]?.cards.length % STICKY_PALETTE.length] ?? STICKY_PALETTE[0]!,
          };
          await saveJournal(appendCardToActiveBoard(data, card));
          return `Готово: стикер «${title}» на активной доске.`;
        };

        if (noteWizard) {
          if (isActionCancelText(trimmed)) {
            setNoteWizard(null);
            const localReply = 'Ок, создание заметки отменено.';
            const finalMessages: AdvisorUiMessage[] = [
              ...nextHistory,
              { role: 'assistant', content: localReply, createdAt: assistantStartedAt, quickReplies: ['Скинь топ акций', 'Что ты умеешь?'] },
            ];
            setMessages(finalMessages);
            persistMessages(finalMessages);
            setLastSimulation(null);
            setLastSummary(null);
            speakAssistantReply(localReply);
            return;
          }

          const q = normalizeUserText(trimmed);
          let localReply = '';
          let quickReplies: string[] = [];

          if (noteWizard.step === 'pick_destination') {
            if (/(в заметк|ежедневник|журнал|дневник)/.test(q) && !/(доск|стикер)/.test(q)) {
              setNoteWizard({
                step: 'ask_title',
                target: 'journal_note',
                source: noteWizard.source,
                bodyDraft: noteWizard.bodyDraft,
              });
              localReply =
                'В заметки. Как назвать? Можно написать «по умолчанию» — возьму первую строку текста или дату.\n\nДальше спрошу про текст и (для заметки) про вложения текстом.';
              quickReplies = ['По умолчанию', 'Отмена'];
            } else if (/(на доск|доск|стикер)/.test(q)) {
              setNoteWizard({
                step: 'ask_title',
                target: 'board_sticker',
                source: noteWizard.source,
                bodyDraft: noteWizard.bodyDraft,
              });
              localReply =
                'На доску. Как назвать стикер? «По умолчанию» — по первой строке текста или дате. Затем уточним текст под заголовком.';
              quickReplies = ['По умолчанию', 'Отмена'];
            } else {
              localReply = 'Выберите: «В заметки» или «На доску» (стикер). Или «отмена».';
              quickReplies = ['В заметки', 'На доску', 'Отмена'];
            }
          } else if (noteWizard.step === 'ask_title') {
            let title = trimmed;
            if (/^(по умолчанию|авто|сам|default)$/i.test(trimmed.trim())) {
              title = noteWizard.bodyDraft.trim() ? defaultTitleFromBody(noteWizard.bodyDraft) : `Заметка ${new Date().toLocaleDateString('ru-RU')}`;
            }
            title = title.trim().slice(0, 200);
            if (!title) {
              localReply = 'Нужно короткое название или «по умолчанию».';
              quickReplies = ['По умолчанию', 'Отмена'];
            } else {
              setNoteWizard({ step: 'ask_body', target: noteWizard.target, title, bodyDraft: noteWizard.bodyDraft });
              const bodyHint =
                noteWizard.bodyDraft.trim().length > 0
                  ? 'Сейчас в черновике есть текст из вашего сообщения или ответа ИИ. Можно отправить «как есть» или вставить свой.'
                  : 'Напишите основной текст заметки или стикера (под заголовком).';
              localReply = `Название: «${title}».\n${bodyHint}`;
              quickReplies =
                noteWizard.bodyDraft.trim().length > 0 ? ['Как есть', 'Отмена'] : ['Отмена'];
            }
          } else if (noteWizard.step === 'ask_body') {
            let body = noteWizard.bodyDraft;
            if (/^(как есть|оставь|без изменений|так|ok)$/i.test(trimmed.trim())) {
              body = noteWizard.bodyDraft;
            } else {
              body = trimmed;
            }
            body = body.trim();
            if (!body) {
              localReply = 'Текст не может быть пустым. Вставьте содержимое или «как есть», если был черновик.';
              quickReplies = noteWizard.bodyDraft.trim() ? ['Как есть', 'Отмена'] : ['Отмена'];
            } else if (noteWizard.target === 'board_sticker') {
              try {
                localReply = await finishNoteWizard({ target: 'board_sticker', title: noteWizard.title, body });
              } catch (e) {
                localReply = `Не удалось сохранить: ${e instanceof Error ? e.message : 'ошибка'}`;
              }
              setNoteWizard(null);
              quickReplies = ['Скинь новости рынка', 'Создай заметку из последнего ответа', 'Что ты умеешь?'];
            } else {
              setNoteWizard({ step: 'ask_attachment', title: noteWizard.title, body });
              localReply =
                'Для заметки: нужно ли добавить блок про вложения (что прикрепить, ссылку, напоминание)? Напишите текст или «без вложений».';
              quickReplies = ['Без вложений', 'Отмена'];
            }
          } else {
            let finalBody = noteWizard.body;
            if (/^(нет|не надо|без влож|пропусти|skip|нету)$/i.test(trimmed.trim())) {
              /* keep body */
            } else {
              finalBody = `${noteWizard.body}\n\n--- Вложения / напоминание ---\n${trimmed.trim()}`;
            }
            try {
              localReply = await finishNoteWizard({ target: 'journal_note', title: noteWizard.title, body: finalBody });
            } catch (e) {
              localReply = `Не удалось сохранить: ${e instanceof Error ? e.message : 'ошибка'}`;
            }
            setNoteWizard(null);
            quickReplies = ['Скинь новости рынка', 'Создай заметку из последнего ответа', 'Что ты умеешь?'];
          }

          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            { role: 'assistant', content: localReply, createdAt: assistantStartedAt, quickReplies },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }

        const qForSave = normalizeUserText(trimmed);
        if (
          /(последн|этот|текущий).*(ответ|разбор|сообщен)/.test(qForSave) &&
          /(сохрани|запиши|перенеси|заметк|стикер|доск|ежедневник)/.test(qForSave) &&
          !lastAiWizard
        ) {
          const localReply =
            'В чате пока нет последнего ответа ИИ с текстом — сначала получите разбор или ответ, затем снова попросите сохранить в заметки или на доску.';
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: localReply,
              createdAt: assistantStartedAt,
              quickReplies: ['Разбери риски портфеля', 'Создай новую заметку пошагово', 'Что ты умеешь?'],
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }

        const wizardStart = parseNoteWizardStart(trimmed, lastAiWizard);
        if (wizardStart) {
          setNoteWizard(wizardStart);
          setPendingAction(null);
          let localReply = '';
          let quickReplies: string[] = [];
          if (wizardStart.step === 'pick_destination') {
            localReply =
              wizardStart.source === 'last_ai'
                ? 'Сохраняем последний ответ ИИ. Куда — в заметки ежедневника или стикер на доску?'
                : 'Новая заметка или стикер. Куда сохранить?';
            quickReplies = ['В заметки', 'На доску', 'Отмена'];
          } else {
            const def = wizardStart.bodyDraft.trim() ? defaultTitleFromBody(wizardStart.bodyDraft) : 'Заметка';
            localReply =
              wizardStart.source === 'last_ai'
                ? `Уточним оформление. Пришлите название или «по умолчанию» (например: «${def}»). Потом — текст ответа ИИ или свой вариант.`
                : `Пришлите название или «по умолчанию». Затем — основной текст${wizardStart.bodyDraft.trim() ? ' (черновик уже есть из сообщения)' : ''}.`;
            quickReplies = ['По умолчанию', 'Отмена'];
          }
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            { role: 'assistant', content: localReply, createdAt: assistantStartedAt, quickReplies },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }

        const reminderReq = parseAdvisorReminderRequest(trimmed);
        if (reminderReq && reminderReq.at.getTime() > Date.now()) {
          const data = await loadJournal();
          const ev: BoardEvent = {
            id: `ai-rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            title: reminderReq.title.slice(0, 200),
            at: reminderReq.at.toISOString(),
          };
          const nextJournal = { ...data, events: [...data.events, ev] };
          await saveJournal(nextJournal);
          await syncJournalEventNotifications(nextJournal.events);
          const localReply = `Событие в ежедневнике: «${ev.title}» на ${new Date(ev.at).toLocaleString('ru-RU')}.\nУведомление запланируется, если разрешены push для приложения.`;
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: localReply,
              createdAt: assistantStartedAt,
              quickReplies: ['Покажи риски портфеля', 'Напомни послезавтра сверить заявки', 'Что ты умеешь?'],
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }

        const quickIntent = detectQuickLocalIntent(trimmed);
        const topRankCmd = parseTopRankCommand(trimmed);
        const actionCmd = parseActionCommand(trimmed);
        if (pendingTickerClarification && isActionCancelText(trimmed)) {
          setPendingTickerClarification(null);
          const localReply = 'Ок, отменил действие с тикером.';
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            { role: 'assistant', content: localReply, createdAt: assistantStartedAt, quickReplies: ['Скинь топ акций', 'Что ты умеешь?'] },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }
        if (pendingTickerClarification && isActionConfirmText(trimmed)) {
          const t = pendingTickerClarification;
          setPendingTickerClarification(null);
          const upgraded: ActionCommand =
            t.action.kind === 'market_order'
              ? { ...t.action, symbol: t.candidate }
              : t.action.kind === 'limit_order'
                ? { ...t.action, symbol: t.candidate }
                : t.action.kind === 'conditional_order'
                  ? { ...t.action, symbol: t.candidate }
                  : t.action.kind === 'price_alert'
                    ? { ...t.action, symbol: t.candidate }
                    : t.action;
          setPendingAction(upgraded);
          const localReply = `Принято: использую тикер ${t.candidate} вместо "${t.original}". Подтверждаете само действие?`;
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            { role: 'assistant', content: `${localReply}\n${describeAction(upgraded)}.\nОтветьте: "подтверждаю" или "отмена".`, createdAt: assistantStartedAt },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }
        if (pendingAction && isActionCancelText(trimmed)) {
          const localReply = 'Ок, действие отменено.';
          setPendingAction(null);
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            { role: 'assistant', content: localReply, createdAt: assistantStartedAt, quickReplies: ['Скинь топ акций', 'Что ты умеешь?'] },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }
        if (pendingAction && isActionConfirmText(trimmed)) {
          const confirmed = pendingAction;
          setPendingAction(null);
          let localReply = '';
          if (advisorAdviceOnly && isAdvisorExecutionAction(confirmed)) {
            localReply =
              'Режим «только советы» включён в настройках — сделка или уведомление из чата не выполнены. Выключите опцию в Настройках → ИИ, если нужно исполнение из приложения.';
            const finalMessages: AdvisorUiMessage[] = [
              ...nextHistory,
              {
                role: 'assistant',
                content: localReply,
                createdAt: assistantStartedAt,
                quickReplies: ['Разбери риски портфеля', 'Сводка по лимиткам', 'Что ты умеешь?'],
              },
            ];
            setMessages(finalMessages);
            persistMessages(finalMessages);
            setLastSimulation(null);
            setLastSummary(null);
            speakAssistantReply(localReply);
            return;
          }
          if (confirmed.kind === 'datetime') {
            const now = new Date();
            localReply = `Сейчас локальное время устройства: ${now.toLocaleTimeString('ru-RU')}.\nДата: ${now.toLocaleDateString('ru-RU')}.`;
          } else if (confirmed.kind === 'note') {
            const title = confirmed.text.length > 48 ? confirmed.text.slice(0, 48) : confirmed.text;
            await appendAdvisorTextNote(title || 'Заметка', confirmed.text);
            localReply = `Подтверждено: заметка добавлена в ежедневник.\nТекст: ${confirmed.text}`;
          } else if (confirmed.kind === 'sticker') {
            const data = await loadJournal();
            const card: BoardCard = {
              id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              title: 'Стикер от ИИ',
              description: confirmed.text,
              x: 60,
              y: 80,
              w: 180,
              h: 120,
              color: STICKY_PALETTE[data.boards[0]?.cards.length % STICKY_PALETTE.length] ?? STICKY_PALETTE[0]!,
            };
            const next = appendCardToActiveBoard(data, card);
            await saveJournal(next);
            localReply = 'Подтверждено: стикер добавлен на активную доску ежедневника.';
          } else if (confirmed.kind === 'journal_export') {
            const uri = await createJournalExportFile();
            const canShare = await Sharing.isAvailableAsync();
            if (canShare) {
              await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Экспорт журнала' });
            }
            localReply = `Подтверждено: экспорт журнала создан.\nФайл: ${uri}`;
          } else if (confirmed.kind === 'stickers_export') {
            const pdfUri = await createStickersExportPdfFile();
            const svgUri = await createStickersExportSvgFile();
            const canShare = await Sharing.isAvailableAsync();
            if (canShare) {
              await Sharing.shareAsync(pdfUri, { mimeType: 'application/pdf', dialogTitle: 'Экспорт стикеров (PDF)' });
              await Sharing.shareAsync(svgUri, { mimeType: 'image/svg+xml', dialogTitle: 'Экспорт стикеров (SVG)' });
            }
            localReply = `Подтверждено: экспорт стикеров создан.\nPDF: ${pdfUri}\nSVG (изображение): ${svgUri}`;
          } else if (confirmed.kind === 'price_alert') {
            const t = symbolLookup.get(confirmed.symbol);
            if (!t) throw new Error(`Не нашел тикер ${confirmed.symbol}`);
            await addPriceAlert({
              market: t.market,
              symbol: t.symbol,
              displaySymbol: t.displaySymbol,
              kind: confirmed.alertKind,
              threshold: confirmed.threshold,
            });
            localReply = `Подтверждено: поставил уведомление по ${t.symbol} (${confirmed.alertKind === 'gte' ? 'выше/равно' : 'ниже/равно'} ${confirmed.threshold}).`;
          } else if (confirmed.kind === 'market_order') {
            const t = symbolLookup.get(confirmed.symbol);
            if (!t) throw new Error(`Не нашел тикер ${confirmed.symbol}`);
            const key = holdingKey(t.market, t.symbol);
            const px = lastPrices[key];
            if (px == null || !Number.isFinite(px)) throw new Error(`Нет цены для ${t.symbol}, попробуйте позже`);
            const res = executeTrade({
              side: confirmed.side,
              market: t.market,
              symbol: t.symbol,
              displaySymbol: t.displaySymbol,
              name: t.name,
              quantity: confirmed.qty,
              executedPrice: px,
              orderMode: 'market',
            });
            if (!res.ok) throw new Error(res.error);
            localReply = `Подтверждено и выполнено: ${confirmed.side === 'buy' ? 'покупка' : 'продажа'} ${confirmed.qty} ${t.symbol} по рынку.`;
          } else {
            const t = symbolLookup.get(confirmed.symbol);
            if (!t) throw new Error(`Не нашел тикер ${confirmed.symbol}`);
            const settlement: 'RUB' | 'USD' = isRubSettlementMarket(t.market) ? 'RUB' : 'USD';
            const res = addLimitOrder({
              side: confirmed.side,
              market: t.market,
              symbol: t.symbol,
              displaySymbol: t.displaySymbol,
              name: t.name,
              quantity: confirmed.qty,
              limitPrice: confirmed.price,
              settlement,
            });
            if (!res.ok) throw new Error(res.error);
            localReply =
              confirmed.kind === 'conditional_order'
                ? `Подтверждено: условная заявка создана — ${confirmed.side} ${confirmed.qty} ${t.symbol} по ${confirmed.price}.`
                : `Подтверждено: лимитная заявка создана — ${confirmed.side} ${confirmed.qty} ${t.symbol} по ${confirmed.price}.`;
          }
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            { role: 'assistant', content: localReply, createdAt: assistantStartedAt, quickReplies: ['Скинь топ акций', 'Какие убыточные в моем портфеле?', 'Что ты умеешь?'] },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }
        if (__DEV__) {
          console.info('[AdvisorIntent]', { text: trimmed, quickIntent, topRankCmd, actionCmd });
        }
        if (actionCmd) {
          let localReply = '';
          try {
            const actionWithTicker = actionCmd;
            const tickerFromAction =
              actionWithTicker.kind === 'market_order' ||
              actionWithTicker.kind === 'limit_order' ||
              actionWithTicker.kind === 'conditional_order' ||
              actionWithTicker.kind === 'price_alert'
                ? actionWithTicker.symbol
                : null;
            if (tickerFromAction) {
              const cand = bestTickerCandidate(tickerFromAction, knownSymbols);
              if (!cand) {
                throw new Error(`Не нашел тикер "${tickerFromAction}". Напишите точнее, например: SBER, AAPL, BTCUSDT.`);
              }
              if (cand.distance > 0) {
                setPendingTickerClarification({
                  original: tickerFromAction,
                  candidate: cand.symbol,
                  action: actionWithTicker,
                });
                localReply = `Похоже, вы имели в виду тикер ${cand.symbol} вместо "${tickerFromAction}". Подтвердите замену: "подтверждаю" или "отмена".`;
                const finalMessages: AdvisorUiMessage[] = [
                  ...nextHistory,
                  { role: 'assistant', content: localReply, createdAt: assistantStartedAt, quickReplies: ['подтверждаю', 'отмена'] },
                ];
                setMessages(finalMessages);
                persistMessages(finalMessages);
                setLastSimulation(null);
                setLastSummary(null);
                speakAssistantReply(localReply);
                return;
              }
            }
            if (advisorAdviceOnly && isAdvisorExecutionAction(actionWithTicker)) {
              localReply =
                'Включён режим «только советы»: сделки, лимитные/условные заявки и ценовые уведомления из чата сейчас не выполняются.\nВыключите опцию в Настройках → «ИИ: только советы», если нужно исполнение из приложения.';
              const finalMessages: AdvisorUiMessage[] = [
                ...nextHistory,
                {
                  role: 'assistant',
                  content: localReply,
                  createdAt: assistantStartedAt,
                  quickReplies: ['Проверь мои лимитки', 'Разбери риски портфеля', 'Что ты умеешь?'],
                },
              ];
              setMessages(finalMessages);
              persistMessages(finalMessages);
              setLastSimulation(null);
              setLastSummary(null);
              speakAssistantReply(localReply);
              return;
            }
            if (REQUIRE_CONFIRM_ALL_ACTIONS && actionCmd.kind !== 'datetime') {
              setPendingAction(actionCmd);
              let draftSuffix = '';
              const ac = actionWithTicker;
              if (isAdvisorExecutionAction(ac)) {
                const sym =
                  ac.kind === 'market_order' || ac.kind === 'limit_order' || ac.kind === 'conditional_order' || ac.kind === 'price_alert'
                    ? ac.symbol
                    : '';
                const t = sym ? symbolLookup.get(sym) : undefined;
                if (t) {
                  const settlement: 'RUB' | 'USD' = isRubSettlementMarket(t.market) ? 'RUB' : 'USD';
                  if (ac.kind === 'market_order') {
                    const key = holdingKey(t.market, t.symbol);
                    const px = lastPrices[key];
                    draftSuffix = buildTradeConfirmDraft(ac, {
                      lastPrice: px,
                      settlement,
                      displaySymbol: t.displaySymbol ?? t.symbol,
                    });
                  } else if (ac.kind === 'limit_order' || ac.kind === 'conditional_order' || ac.kind === 'price_alert') {
                    draftSuffix = buildTradeConfirmDraft(ac, {
                      settlement,
                      displaySymbol: t.displaySymbol ?? t.symbol,
                    });
                  }
                }
              }
              localReply = `Подтвердите действие: ${describeAction(actionCmd)}.\n${draftSuffix ? `${draftSuffix}\n\n` : ''}Ответьте: «подтверждаю» или «отмена».`;
            } else if (actionCmd.kind === 'datetime') {
              const now = new Date();
              localReply = `Сейчас локальное время устройства: ${now.toLocaleTimeString('ru-RU')}.\nДата: ${now.toLocaleDateString('ru-RU')}.`;
            } else if (actionCmd.kind === 'note') {
              const title = actionCmd.text.length > 48 ? actionCmd.text.slice(0, 48) : actionCmd.text;
              await appendAdvisorTextNote(title || 'Заметка', actionCmd.text);
              localReply = `Готово: заметка добавлена в ежедневник.\nТекст: ${actionCmd.text}`;
            } else if (actionCmd.kind === 'sticker') {
              const data = await loadJournal();
              const nowIso = new Date().toISOString();
              const card: BoardCard = {
                id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                title: 'Стикер от ИИ',
                description: actionCmd.text,
                x: 60,
                y: 80,
                w: 180,
                h: 120,
                color: STICKY_PALETTE[data.boards[0]?.cards.length % STICKY_PALETTE.length] ?? STICKY_PALETTE[0]!,
              };
              const next = appendCardToActiveBoard(data, card);
              await saveJournal(next);
              localReply = 'Готово: стикер добавлен на активную доску ежедневника.';
            } else if (actionCmd.kind === 'market_order') {
              if (advisorAdviceOnly) {
                localReply =
                  'Режим «только советы»: рыночная сделка из чата не выполняется. Опишу шаги в приложении или выключите режим в Настройках.';
              } else {
                const t = symbolLookup.get(actionCmd.symbol);
                if (!t) throw new Error(`Не нашел тикер ${actionCmd.symbol}`);
                setPendingAction(actionCmd);
                localReply = `Подтвердите действие: ${actionCmd.side === 'buy' ? 'купить' : 'продать'} ${actionCmd.qty} ${t.symbol} по рынку.\nОтветьте: "подтверждаю" или "отмена".`;
              }
            } else if (actionCmd.kind === 'limit_order' || actionCmd.kind === 'conditional_order') {
              if (advisorAdviceOnly) {
                localReply =
                  'Режим «только советы»: лимитная/условная заявка из чата не создаётся. Могу подсказать параметры заявки.';
              } else {
                const t = symbolLookup.get(actionCmd.symbol);
                if (!t) throw new Error(`Не нашел тикер ${actionCmd.symbol}`);
                setPendingAction(actionCmd);
                localReply =
                  actionCmd.kind === 'conditional_order'
                    ? `Подтвердите действие: когда цена достигнет ${actionCmd.price}, ${actionCmd.side === 'buy' ? 'купить' : 'продать'} ${actionCmd.qty} ${t.symbol}.\nОтветьте: "подтверждаю" или "отмена".`
                    : `Подтвердите действие: лимитная заявка ${actionCmd.side} ${actionCmd.qty} ${t.symbol} по ${actionCmd.price}.\nОтветьте: "подтверждаю" или "отмена".`;
              }
            } else if (actionCmd.kind === 'price_alert') {
              if (advisorAdviceOnly) {
                localReply = 'Режим «только советы»: ценовое уведомление из чата не создаётся.';
              } else {
                const t = symbolLookup.get(actionCmd.symbol);
                if (!t) throw new Error(`Не нашел тикер ${actionCmd.symbol}`);
                await addPriceAlert({
                  market: t.market,
                  symbol: t.symbol,
                  displaySymbol: t.displaySymbol,
                  kind: actionCmd.alertKind,
                  threshold: actionCmd.threshold,
                });
                localReply = `Готово: поставил уведомление по ${t.symbol} (${actionCmd.alertKind === 'gte' ? 'выше/равно' : 'ниже/равно'} ${actionCmd.threshold}).`;
              }
            } else if (actionCmd.kind === 'journal_export') {
              const uri = await createJournalExportFile();
              const canShare = await Sharing.isAvailableAsync();
              if (canShare) {
                await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Экспорт журнала' });
              }
              localReply = `Готово: экспорт журнала создан.\nФайл: ${uri}`;
            } else if (actionCmd.kind === 'stickers_export') {
              const uri = await createStickersExportPdfFile();
              const svgUri = await createStickersExportSvgFile();
              const canShare = await Sharing.isAvailableAsync();
              if (canShare) {
                await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Экспорт стикеров' });
                await Sharing.shareAsync(svgUri, { mimeType: 'image/svg+xml', dialogTitle: 'Экспорт стикеров (SVG)' });
              }
              localReply = `Готово: экспорт стикеров доски создан.\nPDF: ${uri}\nSVG (изображение): ${svgUri}`;
            }
          } catch (e) {
            localReply = `Не удалось выполнить действие: ${e instanceof Error ? e.message : 'неизвестная ошибка'}`;
          }
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: localReply,
              createdAt: assistantStartedAt,
              quickReplies: ['Скинь топ акций', 'Какие убыточные в моем портфеле?', 'Что ты умеешь?'],
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }
        if (quickIntent) {
          let localReply = '';
          let quickReplies: string[] = [
            'Скинь топ акций',
            'Разбери риски портфеля',
            'Сделай план на неделю',
          ];
          if (quickIntent === 'greet') {
            localReply =
              'Привет! Я на связи. Могу дать топ акций (РФ/Global), свежие новости рынка с вашим контекстом, разобрать риск по портфелю или составить план на неделю.';
          } else if (quickIntent === 'thanks') {
            localReply = 'Пожалуйста! Могу продолжить: топ акций, сравнение 2 тикеров или быстрый план действий.';
            quickReplies = ['Сравни SBER и LKOH', 'Скинь топ акций РФ', 'Что делать дальше?'];
          } else if (quickIntent === 'capabilities') {
            localReply =
              'Я умею: 1) быстрый диалог, 2) топ акций из "Рынки сегодня", 3) краткие справки из интернета (Википедия) про InvestT, тикеры из «Рынков» и ваш портфель, 4) новости рынка, 5) заметки/стикеры (в т.ч. из ответа ИИ пошагово), 6) глубокий анализ и стресс-сценарии, 7) сравнение двух тикеров и обзор «акция vs облигация», 8) A/B сценарии, 9) задачи и экспорт. **Отслеживаемые тикеры** — это ваше «Избранное»: напишите «мои отслеживаемые акции» или нажмите чип «Отслеживаемые»; по каждой бумаге можно спросить отдельным сообщением с тикером.';
            quickReplies = ['Мои отслеживаемые акции', 'Что такое InvestT', 'Актуальные новости рынка'];
          } else if (quickIntent === 'continue') {
            const lastAssistant = [...nextHistory].reverse().find((m) => m.role === 'assistant' && m.content.trim().length > 0);
            localReply = lastAssistant
              ? 'Продолжаем. Уточнить риски, точки входа или сразу собрать пошаговый план?'
              : 'Продолжаем. С чего начнем: топ акций, риски портфеля или план действий?';
            quickReplies = ['Уточни риски', 'Дай точки входа', 'Собери план шагов'];
          } else if (quickIntent === 'worst_portfolio') {
            const lines = localPortfolioLosers
              .map((x, i) => `${i + 1}. ${x.symbol} (${x.market.toUpperCase()}) — ${x.pnlPct.toFixed(2)}%`)
              .join('\n');
            localReply = localPortfolioLosers.length
              ? `Самые убыточные акции в вашем портфеле сейчас:\n${lines}\n\nХотите, разберу #1 и дам план снижения риска?`
              : 'Сейчас убыточных акций не найдено или данные еще обновляются. Могу показать топ по рынку вместо этого.';
            quickReplies = localPortfolioLosers.length
              ? ['Разбери #1', 'Сравни #1 и #2', 'Как снизить риск по этим позициям?']
              : ['Скинь топ акций', 'Разбери риски портфеля', 'Обнови данные и повтори'];
          } else if (quickIntent === 'how_are_you') {
            localReply =
              'Все отлично, спасибо! Готов помочь: могу скинуть топ акций из раздела "Рынки сегодня" или сделать разбор по конкретному тикеру.';
            quickReplies = ['Скинь топ акций', 'Разбери мой портфель', 'Что ты умеешь?'];
          } else {
            const wantsCrypto = /крипт|crypto|btc|eth/.test(trimmed.toLowerCase());
            const moex = localTopStocks.moex
              .map((x, i) => `${i + 1}. ${x.symbol} (${x.trend === 'up' ? '▲' : x.trend === 'down' ? '▼' : '•'})`)
              .join('\n');
            const global = localTopStocks.global
              .map((x, i) => `${i + 1}. ${x.symbol} (${x.trend === 'up' ? '▲' : x.trend === 'down' ? '▼' : '•'})`)
              .join('\n');
            const crypto = MARKET_PRESETS.crypto
              .map((p) => {
                const key = holdingKey('crypto', p.symbol);
                const t = quoteTrend[key] ?? 'flat';
                return { symbol: p.symbol, trend: t, rank: t === 'up' ? 2 : t === 'flat' ? 1 : 0 };
              })
              .sort((a, b) => b.rank - a.rank)
              .slice(0, 6)
              .map((x, i) => `${i + 1}. ${x.symbol} (${x.trend === 'up' ? '▲' : x.trend === 'down' ? '▼' : '•'})`)
              .join('\n');
            const best = localTopStocks.moex.concat(localTopStocks.global).sort((a, b) => b.rank - a.rank)[0];
            localReply = wantsCrypto
              ? `Топ крипто-активов (локально):\n${crypto || 'данные загружаются'}\n\nЕсли хотите, сделаю разбор BTC/ETH глубже.`
              : `Топ акций (локально из "Рынки сегодня"):\n\nРФ:\n${moex || 'данные загружаются'}\n\nGlobal:\n${global || 'данные загружаются'}\n\n` +
                `Сейчас лучшая по текущему сигналу: ${best ? `${best.symbol} (${best.market.toUpperCase()})` : 'н/д'}.\n` +
                'Если хотите, сделаю детальный разбор любой из них.';
            quickReplies = wantsCrypto
              ? ['Разбери BTC', 'Сравни BTC и ETH', 'Сделай стресс-сценарий по BTC']
              : ['Разбери #1 из РФ', 'Сравни #1 РФ vs #1 Global', 'Сделай топ на сегодня коротко'];
          }
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            { role: 'assistant', content: localReply, createdAt: assistantStartedAt, quickReplies },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }
        const newsReq = parseMarketNewsRequest(trimmed, knownSymbols, portfolioTickerList, watchlistTickerList);
        if (newsReq) {
          if (__DEV__) console.info('[AdvisorNews]', newsReq);
          let localReply = '';
          try {
            const blocked = await loadBlockedDomains();
            let items = await fetchGoogleNewsRss(newsReq.googleQuery, Math.min(16, newsReq.limit + 6));
            items = filterNewsByBlockedDomains(items, blocked);
            items = onlyRecent24h(items).slice(0, newsReq.limit);
            if (items.length === 0) {
              localReply = `По запросу «${newsReq.googleQuery}» сейчас пусто или лента недоступна. Попробуйте уточнить тему или регион.\n\nУчтённый контекст:\n${newsReq.contextSummary}`;
            } else {
              const body = items
                .map((it, i) => {
                  const meta = formatNewsMetaLine(it);
                  const prev = it.description ? normalizeNewsPreviewText(it.description).slice(0, 200) : '';
                  return `${i + 1}. ${it.title}\n   ${meta}${prev ? `\n   ${prev}` : ''}\n   ${it.link}`;
                })
                .join('\n\n');
              localReply =
                `Актуальные заголовки (Google News — агрегатор; не инвестиционная рекомендация).\n\nПоиск: «${newsReq.googleQuery}»\n${newsReq.contextSummary}\n\n${body}\n\nСсылки открываются во внешнем браузере. Можно писать, например: «новости РФ про нефть», «новости по SBER», «новости по моему портфелю и избранному», «последние 5 новостей крипторынка».`;
            }
          } catch (e) {
            localReply = `Не удалось загрузить новости: ${formatNewsFetchError(e)}`;
          }
          const newsPortfolioQr = holdings.slice(0, 3).map((h) => `Влияние новостей на ${h.displaySymbol ?? h.symbol}`);
          const newsQuick = [
            ...newsPortfolioQr,
            'Новости РФ по моему портфелю',
            'Свежие новости крипторынка',
            'Новости США про Fed',
          ].filter((q, i, a) => a.indexOf(q) === i).slice(0, 5);
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: localReply,
              createdAt: assistantStartedAt,
              quickReplies: newsQuick,
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }
        const policyLocal = matchAdvisorPolicyLocalReply(trimmed);
        if (policyLocal) {
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: policyLocal,
              createdAt: assistantStartedAt,
              quickReplies: ['Сравни SBER и GAZP', 'Разбери риски портфеля', 'Что такое диверсификация'],
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(policyLocal);
          return;
        }
        const flatPresetsIntel = flattenMarketPresets();
        const comparePair = parseCompareIntelIntent(trimmed, flatPresetsIntel, holdings);
        if (comparePair) {
          if (__DEV__) console.info('[AdvisorCompare]', comparePair);
          let localReply = '';
          let companyChart: number[] | undefined;
          let peerChart: { closes: number[]; label: string } | undefined;
          let intelPayloadOut: AdvisorIntelPayload | undefined;
          try {
            const block = await buildAdvisorCompareIntelBlock(comparePair.a, comparePair.b, {
              trendA: quoteTrend[holdingKey(comparePair.a.market, comparePair.a.symbol)] ?? 'flat',
              trendB: quoteTrend[holdingKey(comparePair.b.market, comparePair.b.symbol)] ?? 'flat',
            });
            localReply = block.text;
            if (block.chartCloses.length >= 2) companyChart = block.chartCloses;
            if (block.comparePeerChart.closes.length >= 2) {
              peerChart = block.comparePeerChart;
            }
            intelPayloadOut = block.intelPayload;
          } catch (e) {
            localReply = `Не удалось собрать сравнение: ${e instanceof Error ? e.message : 'ошибка сети'}`;
          }
          const aSym = comparePair.a.symbol.toUpperCase();
          const bSym = comparePair.b.symbol.toUpperCase();
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: localReply,
              createdAt: assistantStartedAt,
              ...(companyChart ? { companyIntelChart: companyChart } : {}),
              ...(peerChart ? { compareIntelPeerChart: peerChart } : {}),
              compareIntelMeta: { primaryLabel: aSym, peerLabel: bSym },
              intelSaveKind: 'ticker_compare',
              ...(intelPayloadOut ? { intelPayload: intelPayloadOut } : {}),
              quickReplies: [
                `Новости по ${aSym}`,
                `Новости по ${bSym}`,
                'Что такое InvestT',
                'Разбери риски портфеля',
              ],
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }
        if (userWantsTickerCompare && !comparePair) {
          const h = holdings;
          const sym = (i: number) => (h[i] ? (h[i]!.displaySymbol ?? h[i]!.symbol) : '');
          const portfolioLine =
            h.length >= 2
              ? `Сейчас в портфеле (примеры): ${h
                  .slice(0, 6)
                  .map((x) => x.displaySymbol ?? x.symbol)
                  .join(', ')}.`
              : h.length === 1
                ? `В портфеле одна позиция (${sym(0)}). Вторую бумагу возьмите из списка «Из рынка» в выборе ниже.`
                : 'Портфель пуст — оба тикера можно выбрать из пресетов «Рынки» в модалке ниже.';
          const howTo =
            'Нажмите «Выбрать тикеры для сравнения»: включите «Сравнить 2 инструмента», отметьте одну строку в блоке «Из портфеля» и одну в «Из рынка» (или обе из любого блока), затем «Запустить анализ». Либо отправьте готовую фразу из подсказок.';
          const localReply =
            `Не хватает второго тикера или формулировка не распознана автоматически.\n\n${portfolioLine}\n\n${howTo}`;
          const quickReplies: string[] = [];
          if (h.length >= 2) {
            quickReplies.push(`Сравни ${sym(0)} и ${sym(1)}`);
          }
          if (h.length >= 3) {
            quickReplies.push(`Сравни ${sym(0)} и ${sym(2)}`);
          }
          quickReplies.push('Сравни SBER и GAZP');
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: localReply,
              createdAt: assistantStartedAt,
              openComparePicker: true,
              quickReplies: quickReplies.slice(0, 3),
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }
        if (parseStockVsBondConceptIntent(trimmed)) {
          if (__DEV__) console.info('[AdvisorIntel]', 'stock_vs_bond_concept');
          const pack = buildStockVsBondConceptIntel();
          const conceptQuick = [...(pack.intelPayload.followUpPrompts ?? [])].filter(Boolean).slice(0, 5);
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: pack.text,
              createdAt: assistantStartedAt,
              intelPayload: pack.intelPayload,
              intelSaveKind: 'asset_class',
              quickReplies: conceptQuick.length
                ? conceptQuick
                : ['Сравни SBER и GAZP', 'Что такое InvestT', 'Разбери риски портфеля'],
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(pack.text);
          return;
        }
        const productRecQuery = parseProductRecommendationQuery(trimmed);
        if (productRecQuery) {
          if (__DEV__) console.info('[AdvisorIntel]', 'product_recommendations', productRecQuery);
          const watchKeys = new Set(watchlistItems.map((w) => holdingKey(w.market, w.symbol)));
          const cashPct =
            portfolioInDisplay.totalEquity > 0
              ? (portfolioInDisplay.cashFree / portfolioInDisplay.totalEquity) * 100
              : 45;
          const presetsForPick = productRecQuery.marketFilter
            ? flatPresetsIntel.filter((p) => p.market === productRecQuery.marketFilter)
            : flatPresetsIntel;
          if (presetsForPick.length === 0) {
            const mLab = productRecQuery.marketFilter
              ? MARKET_TAB_LABEL[productRecQuery.marketFilter]
              : 'рынке';
            const emptyMsg = `В каталоге «Рынки» пока нет пресетов для «${mLab}». Попробуйте запрос без указания рынка или другой сегмент.`;
            const finalMessages: AdvisorUiMessage[] = [
              ...nextHistory,
              {
                role: 'assistant',
                content: emptyMsg,
                createdAt: assistantStartedAt,
                quickReplies: ['Подбор продуктов', 'Что такое InvestT', 'Разбери риски портфеля'],
              },
            ];
            setMessages(finalMessages);
            persistMessages(finalMessages);
            setLastSimulation(null);
            setLastSummary(null);
            speakAssistantReply(emptyMsg);
            return;
          }
          const marketLabelMeta = productRecQuery.marketFilter
            ? MARKET_TAB_LABEL[productRecQuery.marketFilter]
            : undefined;
          const pickMeta = { mode: productRecQuery.mode, marketLabel: marketLabelMeta };
          const items = computeProductRecommendations({
            holdings,
            watchlistKeys: watchKeys,
            quoteTrend,
            presets: presetsForPick,
            cashPct,
            mode: productRecQuery.mode,
          });
          const digestLines = buildProductScoringDigestLines(items, pickMeta);
          const intelPayloadPick = buildProductRecommendationIntelPayload(items, pickMeta);
          const mergedSnap = mergeSnapshotWithProductDigest(advisorSnapshot.lines, digestLines);
          const pickQuick = (intelPayloadPick.followUpPrompts ?? []).slice(0, 5);

          const canStreamRec = !FEATURE_FLAGS.aiDryRunMode && isAdvisorApiConfigured();
          if (!canStreamRec) {
            const localNarrative = buildLocalProductRecommendationNarrative(items, pickMeta);
            const finalMessages: AdvisorUiMessage[] = [
              ...nextHistory,
              {
                role: 'assistant',
                content: localNarrative,
                createdAt: assistantStartedAt,
                intelPayload: intelPayloadPick,
                intelSaveKind: 'product_pick',
                quickReplies: pickQuick,
              },
            ];
            setMessages(finalMessages);
            persistMessages(finalMessages);
            setLastSimulation(null);
            setLastSummary(null);
            speakAssistantReply(localNarrative);
            return;
          }

          let streamRec = '';
          await sendAdvisorReplyStream(
            toApiHistory(nextHistory),
            advisorSnapshot,
            {
              onDelta: (chunk) => {
                streamRec += chunk;
                setMessages([
                  ...nextHistory,
                  {
                    role: 'assistant',
                    content: streamRec,
                    createdAt: assistantStartedAt,
                    intelPayload: intelPayloadPick,
                    intelSaveKind: 'product_pick',
                  },
                ]);
              },
            },
            { snapshotOverride: mergedSnap, coachAugment }
          );

          const apiPick = parseAdvisorSuggestedTasks(streamRec.trim());
          let apiPickBody = applyAdvisorSoftSafetyPostprocess(apiPick.displayText.trim() || streamRec.trim());
          if (advisorShowEducationalFooters) {
            apiPickBody += advisorApiDisclaimerFooter(detectAdvisorUserLang(trimmed));
          }
          const finalPick: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: apiPickBody,
              createdAt: assistantStartedAt,
              ...(apiPick.tasks.length > 0 ? { suggestedTasks: apiPick.tasks } : {}),
              intelPayload: intelPayloadPick,
              intelSaveKind: 'product_pick',
              quickReplies: pickQuick,
            },
          ];
          setMessages(finalPick);
          persistMessages(finalPick);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(applyAdvisorSoftSafetyPostprocess(apiPick.displayText.trim() || streamRec.trim()));
          return;
        }
        /** Справка из Википедии/веб не должна перехватывать термины из встроенного глоссария (иначе «что такое лот» → пустой wiki). */
        const intelTarget =
          glossaryFocus.length > 0 || glossaryListOverview
            ? null
            : parsePublicIntelIntent(trimmed, flatPresetsIntel, holdings);
        if (intelTarget) {
          if (__DEV__) console.info('[AdvisorIntel]', intelTarget);
          let localReply = '';
          let companyChart: number[] | undefined;
          let intelPayloadOut: AdvisorIntelPayload | undefined;
          try {
            if (intelTarget.kind === 'app') {
              const sections = buildInvestTProductSections();
              const wikiMx = await wikipediaLookupForRussianUi('Московская биржа', 'Moscow Exchange');
              if (wikiMx.russian) {
                sections.push({
                  title: 'Справочно: Московская биржа (Википедия, рус.)',
                  body: `${wikiMx.russian.extract}\n\n${wikiMx.russian.url}`,
                });
              } else if (wikiMx.englishArticleUrl) {
                sections.push({
                  title: 'Справочно: Московская биржа',
                  body: `Краткого русскоязычного текста нет. Статья на английском: ${wikiMx.englishArticleUrl}${wikiMx.englishTitle ? `\n${wikiMx.englishTitle}` : ''}`,
                });
              }
              intelPayloadOut = {
                sections,
                followUpPrompts: [
                  'Что такое раздел Рынки в приложении?',
                  'Какие риски у симуляции портфеля?',
                  'Что такое SBER кратко?',
                  'Как ИИ-тренер использует снимок портфеля?',
                ],
              };
              localReply = flattenAdvisorIntelPayload(intelPayloadOut);
            } else if (intelTarget.kind === 'app_feature') {
              const pack = getAppIntelPayloadById(intelTarget.featureId);
              const base = pack ?? {
                sections: [{ title: 'Раздел', body: 'Описание для этого раздела пока не добавлено.' }],
              };
              intelPayloadOut = {
                ...base,
                followUpPrompts: [
                  'Что такое InvestT?',
                  'Что такое SBER?',
                  'Разбери риски портфеля',
                  'Что такое золото как актив?',
                ],
              };
              localReply = flattenAdvisorIntelPayload(intelPayloadOut);
            } else if (intelTarget.kind === 'company_card') {
              const block = await buildAdvisorCompanyIntelBlock(intelTarget.instrument);
              localReply = block.text;
              companyChart = block.chartCloses.length >= 2 ? block.chartCloses : undefined;
              intelPayloadOut = block.intelPayload;
            } else {
              const narrative = await buildPublicIntelNarrative(
                intelTarget.searchRu,
                intelTarget.searchEn,
                intelTarget.caption
              );
              localReply = narrative.text;
              intelPayloadOut = narrative.intelPayload;
            }
          } catch (e) {
            localReply = `Не удалось загрузить данные из интернета: ${e instanceof Error ? e.message : 'ошибка сети'}`;
          }
          const symUp = intelTarget.kind === 'company_card' ? intelTarget.instrument.symbol.toUpperCase() : '';
          const intelQuick =
            intelTarget.kind === 'company_card'
              ? [
                  `Новости по ${symUp}`,
                  `Сравни ${symUp} и GAZP`,
                  'Что такое золото',
                  'Что такое раздел Рынки в приложении',
                ]
              : intelTarget.kind === 'app_feature'
                ? ['Что такое SBER', 'Что такое InvestT', 'Кратко про TMOS']
                : ['Что такое Сбербанк', 'Объясни что такое инфляция', 'Что такое InvestT'];
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: localReply,
              createdAt: assistantStartedAt,
              ...(companyChart ? { companyIntelChart: companyChart } : {}),
              ...(intelPayloadOut ? { intelPayload: intelPayloadOut } : {}),
              quickReplies: intelQuick,
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }
        if (shouldFallbackUnknown(trimmed, lastAiWizard)) {
          const localReply =
            'Пока не до конца понял запрос или у меня еще нет такого навыка. Попробуйте переформулировать.\n\nЯ точно умею:\n- "Скинь топ акций" / "какие акции популярны"\n- "Что такое InvestT" / "что за приложение"\n- "Что такое Сбербанк" / "расскажи про SBER из Википедии"\n- "Сравни две бумаги" (откроется выбор тикеров) / "Сравни SBER и GAZP" / "BTC vs ETH"\n- "Рекомендации по продуктам" / чип «Подбор продуктов»\n- "Актуальные новости рынка" / "новости РФ про нефть"\n- "Сохрани последний ответ в заметки" / "создай заметку пошагово"\n- "Какие у меня самые убыточные акции"\n- "Разбери #1" / "Сравни #1 и #2"\n- "Разбери риски портфеля"';
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: localReply,
              createdAt: assistantStartedAt,
              quickReplies: [
                'Сравни две бумаги по тикерам',
                'Скинь топ акций',
                'Какие у меня самые убыточные акции?',
              ],
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          setLastSummary(null);
          speakAssistantReply(localReply);
          return;
        }
        if (topRankCmd) {
          const cryptoRanked = MARKET_PRESETS.crypto
            .map((p) => {
              const key = holdingKey('crypto', p.symbol);
              const trend = quoteTrend[key] ?? 'flat';
              const rank = trend === 'up' ? 2 : trend === 'flat' ? 1 : 0;
              return { market: 'crypto' as const, symbol: p.symbol, label: p.label, trend, rank };
            })
            .sort((a, b) => b.rank - a.rank);
          const ranked =
            topRankCmd.scope === 'rf'
              ? [...localTopStocks.moex]
              : topRankCmd.scope === 'global'
                ? [...localTopStocks.global]
                : topRankCmd.scope === 'crypto'
                  ? cryptoRanked
                  : [...localTopStocks.moex, ...localTopStocks.global].sort((a, b) => b.rank - a.rank);
          const fromAssistantList = tryResolveTopRankAgainstAssistant(
            lastAiWizard,
            topRankCmd,
            holdings,
            quoteTrend as Record<string, 'up' | 'down' | 'flat'>
          );
          if (topRankCmd.kind === 'analyze') {
            const pick =
              fromAssistantList?.kind === 'analyze'
                ? fromAssistantList.pick
                : ranked[topRankCmd.a - 1]
                  ? {
                      symbol: ranked[topRankCmd.a - 1]!.symbol,
                      market: ranked[topRankCmd.a - 1]!.market,
                      trend: ranked[topRankCmd.a - 1]!.trend,
                    }
                  : undefined;
            const localReply = pick
              ? `Разбор #${topRankCmd.a}: ${pick.symbol} (${pick.market.toUpperCase()}).\nТекущий сигнал: ${pick.trend === 'up' ? 'положительный' : pick.trend === 'down' ? 'слабый' : 'нейтральный'}.\nМогу продолжить глубоким анализом по этому инструменту.`
              : `Не нашел позицию #${topRankCmd.a} в списке из прошлого сообщения или в выбранном скоупе (${topRankCmd.scope}). Попросите список убыточных / «Скинь топ акций» и снова нажмите номер.`;
            const finalMessages: AdvisorUiMessage[] = [
              ...nextHistory,
              {
                role: 'assistant',
                content: localReply,
                createdAt: assistantStartedAt,
                quickReplies: pick
                  ? [`Сделай глубокий анализ ${pick.symbol}`, `Сравни ${pick.symbol} с #2`, 'Покажи риски по нему']
                  : ['Какие у меня самые убыточные акции?', 'Скинь топ акций', 'Сделай топ РФ'],
              },
            ];
            setMessages(finalMessages);
            persistMessages(finalMessages);
            setLastSimulation(null);
            speakAssistantReply(localReply);
            return;
          }
          const a =
            fromAssistantList?.kind === 'compare'
              ? fromAssistantList.a
              : ranked[topRankCmd.a - 1]
                ? {
                    symbol: ranked[topRankCmd.a - 1]!.symbol,
                    market: ranked[topRankCmd.a - 1]!.market,
                    trend: ranked[topRankCmd.a - 1]!.trend,
                  }
                : undefined;
          const b =
            fromAssistantList?.kind === 'compare'
              ? fromAssistantList.b
              : ranked[topRankCmd.b - 1]
                ? {
                    symbol: ranked[topRankCmd.b - 1]!.symbol,
                    market: ranked[topRankCmd.b - 1]!.market,
                    trend: ranked[topRankCmd.b - 1]!.trend,
                  }
                : undefined;
          const localReply =
            a && b
              ? `Сравнение #${topRankCmd.a} vs #${topRankCmd.b}: ${a.symbol} (${a.market.toUpperCase()}) и ${b.symbol} (${b.market.toUpperCase()}).\nСигнал: ${a.symbol}=${a.trend}, ${b.symbol}=${b.trend}.\nЕсли хотите, запущу полный A/B анализ с задачами.`
              : `Не могу сравнить #${topRankCmd.a} и #${topRankCmd.b}: номера не совпали со списком из прошлого ответа или вне скоупа (${topRankCmd.scope}).`;
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: localReply,
              createdAt: assistantStartedAt,
              quickReplies:
                a && b
                  ? [`Сделай A/B анализ ${a.symbol} vs ${b.symbol}`, 'Добавь задачи по сравнению', 'Открой сценарии и графики']
                  : ['Какие у меня самые убыточные акции?', 'Скинь топ акций', 'Сравни две бумаги по тикерам'],
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(null);
          speakAssistantReply(localReply);
          return;
        }
        if (FEATURE_FLAGS.aiDryRunMode) {
          let externalLive: Awaited<ReturnType<typeof fetchExternalLiveSignals>> | null = null;
          if (FEATURE_FLAGS.externalDataLiveSignals) {
            try {
              externalLive = await fetchExternalLiveSignals();
            } catch {
              externalLive = null;
            }
          }
          const dry = runAdvancedAdvisorDry({
            userText: trimmed,
            mode,
            snapshot: advisorSnapshot,
            displayCurrency: portfolioDisplayCurrency,
            holdingsCount: holdings.length,
            limitOrdersCount: limitOrders.length,
            watchlistCount: watchlistItems.length,
            totalEquity: portfolioInDisplay.totalEquity,
            cashFree: portfolioInDisplay.cashFree,
            positionsValue: portfolioInDisplay.positionsValue,
            unrealizedPnlPercent: portfolioInDisplay.unrealizedPnlPercent,
            usdRub,
            userScore,
            ratingLevel,
            targetEquityPct: portfolioTargetEquityPct,
            targetCashMinPct: portfolioTargetCashMinPct,
            externalLive,
            previousSummary: lastSummary,
            dialogStyle,
            includeEducationalFooter: advisorShowEducationalFooters,
            replyFormatHint,
            lastAssistantPlain: lastAiWizard,
            userLearning: {
              preferredDialogStyle: advisorProfile.preferredDialogStyle,
              topIntents: Object.entries(advisorProfile.intentCounts)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3)
                .map(([k]) => k),
              recentReplyHashes: advisorProfile.recentReplyHashes,
            },
          });
          const parsedDry = parseAdvisorSuggestedTasks(dry.text);
          streamedText = applyAdvisorSoftSafetyPostprocess(parsedDry.displayText.trim());
          const holdingNewsQr = holdings.slice(0, 3).map((h) => `Новости по ${h.displaySymbol ?? h.symbol}`);
          const dryQuickReplies = [
            ...holdingNewsQr,
            'Что изменилось с прошлым разбором?',
            'Напомни завтра проверить лимитки',
            'Сводка риска и кэша одним абзацем',
          ].filter((q, i, a) => a.indexOf(q) === i).slice(0, 5);
          const finalMessages: AdvisorUiMessage[] = [
            ...nextHistory,
            {
              role: 'assistant',
              content: streamedText,
              createdAt: assistantStartedAt,
              suggestedTasks:
                parsedDry.tasks.length > 0
                  ? parsedDry.tasks
                  : dry.tasks.map((title) => ({ title })),
              simulation: dry.simulation,
              summary: dry.summary,
              ...((dry.summary.followUps?.length ?? 0) > 0 ? {} : { quickReplies: dryQuickReplies }),
            },
          ];
          setMessages(finalMessages);
          persistMessages(finalMessages);
          setLastSimulation(advisorSimulationHasInlineChart(dry.simulation) ? dry.simulation : null);
          setLastSummary(dry.summary);
          speakAssistantReply(streamedText);
          const tags = detectIntentTags(trimmed);
          setAdvisorProfile((prev) => {
            const intentCounts = { ...prev.intentCounts };
            for (const t of tags) intentCounts[t] = (intentCounts[t] ?? 0) + 1;
            const recentReplyHashes = [shortReplyHash(streamedText), ...prev.recentReplyHashes.filter((x) => x !== shortReplyHash(streamedText))].slice(0, 8);
            const next: AdvisorLearnProfile = { preferredDialogStyle: dialogStyle, intentCounts, recentReplyHashes };
            void AsyncStorage.setItem(ADVISOR_PROFILE_KEY, JSON.stringify(next));
            return next;
          });
          if (pendingLearnTargets.length > 0) {
            const now = new Date().toISOString();
            const nextLearn = { ...learnMap };
            for (const t of pendingLearnTargets) {
              const k = targetKey(t);
              const prev = nextLearn[k];
              nextLearn[k] = {
                count: (prev?.count ?? 0) + 1,
                lastAt: now,
                lastMode: pendingModeRef.current,
              };
            }
            setLearnMap(nextLearn);
            void AsyncStorage.setItem(ADVISOR_LEARN_KEY, JSON.stringify(nextLearn));
            setPendingLearnTargets([]);
          }
          return;
        }
        await sendAdvisorReplyStream(
          toApiHistory(nextHistory),
          advisorSnapshot,
          {
            onDelta: (chunk) => {
              streamedText += chunk;
              setMessages([...nextHistory, { role: 'assistant', content: streamedText, createdAt: assistantStartedAt }]);
            },
          },
          { coachAugment }
        );

        const apiDisplay = parseAdvisorSuggestedTasks(streamedText.trim());
        let apiBody = applyAdvisorSoftSafetyPostprocess(apiDisplay.displayText.trim() || streamedText.trim());
        if (advisorShowEducationalFooters) {
          apiBody += advisorApiDisclaimerFooter(detectAdvisorUserLang(trimmed));
        }
        const finalMessages: AdvisorUiMessage[] = [
          ...nextHistory,
          {
            role: 'assistant',
            content: apiBody,
            createdAt: assistantStartedAt,
            ...(apiDisplay.tasks.length > 0 ? { suggestedTasks: apiDisplay.tasks } : {}),
          },
        ];
        setMessages(finalMessages);
        persistMessages(finalMessages);
        setLastSimulation(null);
        speakAssistantReply(applyAdvisorSoftSafetyPostprocess(apiDisplay.displayText.trim() || streamedText.trim()));
        if (pendingLearnTargets.length > 0) {
          const now = new Date().toISOString();
          const nextLearn = { ...learnMap };
          for (const t of pendingLearnTargets) {
            const k = targetKey(t);
            const prev = nextLearn[k];
            nextLearn[k] = {
              count: (prev?.count ?? 0) + 1,
              lastAt: now,
              lastMode: pendingModeRef.current,
            };
          }
          setLearnMap(nextLearn);
          void AsyncStorage.setItem(ADVISOR_LEARN_KEY, JSON.stringify(nextLearn));
          setPendingLearnTargets([]);
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Неизвестная ошибка';
        Alert.alert('Не удалось получить ответ', msg);
        setMessages(prevMessages);
        persistMessages(prevMessages);
        setInput(trimmed);
      } finally {
        setLoading(false);
      }
    },
    [
      loading,
      messages,
      persistMessages,
      mode,
      snapshot,
      portfolioDisplayCurrency,
      holdings,
      limitOrders.length,
      watchlistItems,
      quoteTrend,
      portfolioInDisplay.totalEquity,
      portfolioInDisplay.cashFree,
      portfolioInDisplay.positionsValue,
      portfolioInDisplay.unrealizedPnlPercent,
      usdRub,
      userScore,
      ratingLevel,
      portfolioTargetEquityPct,
      portfolioTargetCashMinPct,
      pendingLearnTargets,
      learnMap,
      lastSummary,
      dialogStyle,
      speakText,
      advisorProfile,
      pendingAction,
      pendingTickerClarification,
      noteWizard,
      advisorAdviceOnly,
      advisorShowEducationalFooters,
      advisorAttachJournalCoach,
      knownSymbols,
      portfolioTickerList,
      watchlistTickerList,
      symbolLookup,
      lastPrices,
      executeTrade,
      addLimitOrder,
      refreshLastPrices,
    ]
  );

  const onSend = useCallback(() => {
    void runRound(input);
  }, [input, runRound]);

  const onAnalyzePortfolio = useCallback(() => {
    setAnalyzePickerOpen(true);
    setPickerQuery('');
  }, []);
  const runSelectedAnalysis = useCallback(() => {
    if (compareMode && compareTargets.length !== 2) {
      Alert.alert('Выберите 2 инструмента', 'Для режима сравнения нужно выбрать ровно два инструмента.');
      return;
    }
    let prompt = buildAnalysisPrompt(selectedTarget, mode);
    const learnTargets: InstrumentAnalysisTarget[] = [];
    if (compareMode && compareTargets.length === 2) {
      const a = compareTargets[0];
      const b = compareTargets[1];
      prompt =
        `Сравни два инструмента: ${a.label} (${a.symbol}, ${a.market}) и ${b.label} (${b.symbol}, ${b.market}). ` +
        `Сделай сравнение рисков, волатильности, возможной роли в портфеле; по данным снимка и трендам UI скажи, какой вариант сейчас выглядит сильнее для идей покупки (без гарантий и целевой цены). Затем дай 4-8 шагов. ` +
        `Режим: ${mode}.`;
      learnTargets.push(a, b);
    } else if (selectedTarget.kind !== 'portfolio_all') {
      const rec = learnMap[targetKey(selectedTarget)];
      if (rec) {
        prompt += ` Дополнительный контекст обучения: этот инструмент уже анализировался ${rec.count} раз(а), последний режим ${rec.lastMode}. Учитывай прогресс и не повторяй дословно прошлые шаги.`;
      }
      learnTargets.push(selectedTarget);
    }
    setPendingLearnTargets(learnTargets);
    pendingModeRef.current = mode;
    setAnalyzePickerOpen(false);
    void runRound(prompt);
  }, [selectedTarget, mode, runRound, compareMode, compareTargets, learnMap]);

  const rerunWithFreshSnapshot = useCallback(() => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) {
      Alert.alert('Пока нечего повторять', 'Сначала отправьте любой запрос в чат.');
      return;
    }
    void runRound(lastUser.content);
  }, [messages, runRound]);

  const saveLastReply = useCallback(async () => {
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant' && m.content.trim().length > 0);
    if (!lastAssistant) {
      Alert.alert('Нет ответа', 'Сначала получите ответ ИИ-тренера.');
      return;
    }
    try {
      await appendAdvisorTextNote(`Разбор ИИ-тренера ${new Date().toLocaleString('ru-RU')}`, lastAssistant.content);
      Alert.alert('Сохранено', 'Последний ответ добавлен в заметки журнала.');
    } catch (e) {
      Alert.alert('Не удалось сохранить', e instanceof Error ? e.message : 'Ошибка');
    }
  }, [messages]);

  const saveChatToJournal = useCallback(async () => {
    try {
      await appendAdvisorChatTranscript(messages);
      Alert.alert('Сохранено', 'Переписка добавлена в заметки журнала.');
    } catch (e) {
      Alert.alert('Не удалось сохранить', e instanceof Error ? e.message : 'Ошибка');
    }
  }, [messages]);

  const saveSuggestedTasks = useCallback(async () => {
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant' && (m.suggestedTasks?.length ?? 0) > 0);
    const tasks = lastAssistant?.suggestedTasks ?? [];
    if (tasks.length === 0) {
      Alert.alert('Задач нет', 'Попросите ИИ составить задачи — например «сделай план на неделю».');
      return;
    }
    try {
      await appendAdvisorTaskNote(`Задачи от ИИ ${new Date().toLocaleDateString('ru-RU')}`, tasks.map((t) => t.title));
      Alert.alert('Сохранено', `Добавлено задач: ${tasks.length}.`);
    } catch (e) {
      Alert.alert('Не удалось сохранить', e instanceof Error ? e.message : 'Ошибка');
    }
  }, [messages]);
  const saveSimulationToJournal = useCallback(async () => {
    try {
      const uri = await simShotRef.current?.capture?.();
      if (!uri) {
        Alert.alert('Не удалось сохранить', 'Сначала откройте график симуляции.');
        return;
      }
      const persistent = await copyPickedImageToJournalPersistent(uri);
      if (!persistent) {
        Alert.alert('Не удалось сохранить', 'Не удалось перенести изображение в хранилище приложения.');
        return;
      }
      await appendAdvisorImageNote(
        `Симуляция ${simulationScenario.toUpperCase()} ${new Date().toLocaleDateString('ru-RU')}`,
        persistent,
        'Скрин графика/свечей из ИИ-симуляции.'
      );
      Alert.alert('Сохранено', 'График симуляции добавлен в журнал как изображение.');
    } catch (e) {
      Alert.alert('Ошибка', e instanceof Error ? e.message : 'Не удалось сохранить график.');
    }
  }, [simulationScenario]);
  const exportAnalysisBundleToJournal = useCallback(async () => {
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant' && m.content.trim().length > 0);
    if (!lastAssistant) {
      Alert.alert('Нет анализа', 'Сначала получите ответ ИИ-тренера.');
      return;
    }
    try {
      await appendAdvisorTextNote(
        `Экспорт анализа ${new Date().toLocaleString('ru-RU')}`,
        `${lastAssistant.content}\n\nИсточники: ${(lastSummary?.keyPoints ?? []).join(' | ')}`
      );
      const uri = await simShotRef.current?.capture?.();
      if (uri) {
        const persistent = await copyPickedImageToJournalPersistent(uri);
        if (persistent) {
          await appendAdvisorImageNote(
            `График анализа ${new Date().toLocaleDateString('ru-RU')}`,
            persistent,
            'Экспорт из ИИ-тренера.'
          );
        }
      }
      const tasks = lastAssistant.suggestedTasks?.map((t) => t.title) ?? [];
      if (tasks.length > 0) {
        await appendAdvisorTaskNote(`Задачи из анализа ${new Date().toLocaleDateString('ru-RU')}`, tasks);
      }
      Alert.alert('Экспорт готов', 'Текст, график и задачи сохранены в журнал.');
    } catch (e) {
      Alert.alert('Ошибка экспорта', e instanceof Error ? e.message : 'Не удалось экспортировать анализ.');
    }
  }, [messages, lastSummary]);
  const toggleCompareTarget = useCallback((item: InstrumentAnalysisTarget) => {
    setCompareTargets((prev) => {
      const k = targetKey(item);
      if (prev.some((x) => targetKey(x) === k)) return prev.filter((x) => targetKey(x) !== k);
      if (prev.length >= 2) return [prev[1]!, item];
      return [...prev, item];
    });
  }, []);

  const canSend = input.trim().length > 0 && !loading && hydrated;
  const simData = lastSimulation ? lastSimulation[simulationScenario] : null;
  const scenarioPct = useMemo(() => {
    if (!lastSimulation) return { bull: 0, base: 0, bear: 0, sideways: 0, volatile: 0 };
    const calc = (line: number[]) => {
      if (line.length < 2 || line[0] === 0) return 0;
      return ((line[line.length - 1]! - line[0]!) / line[0]!) * 100;
    };
    return {
      bull: calc(lastSimulation.bull.line),
      base: calc(lastSimulation.base.line),
      bear: calc(lastSimulation.bear.line),
      sideways: calc(lastSimulation.sideways.line),
      volatile: calc(lastSimulation.volatile.line),
    };
  }, [lastSimulation]);
  const simLineMinMax = useMemo(() => {
    if (!simData || simData.line.length === 0) return { min: 0, max: 0 };
    return { min: Math.min(...simData.line), max: Math.max(...simData.line) };
  }, [simData]);
  const linePath = useMemo(() => {
    if (!simData || simData.line.length < 2) return '';
    const w = 320;
    const h = 170;
    const min = Math.min(...simData.line);
    const max = Math.max(...simData.line);
    const span = Math.max(0.0001, max - min);
    return simData.line
      .map((v, i) => {
        const x = (i / (simData.line.length - 1)) * w;
        const y = h - ((v - min) / span) * h;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(' ');
  }, [simData]);
  const backdropOpacity = fabAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 0.22] });
  const fabItemOpacity = fabAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
  const fabItemTranslate = fabAnim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  const pulseTone: LivePulseTone = useMemo(() => {
    if (!livePulse) return 'neutral';
    const fg = livePulse.fearGreed ?? 50;
    const b = livePulse.btc24hPct ?? 0;
    const cap = livePulse.marketCapChange24hPct ?? 0;
    const score = (fg < 30 ? -2 : fg > 70 ? 2 : 0) + (b < -2 ? -2 : b > 2 ? 1 : 0) + (cap < -1.5 ? -2 : cap > 1.5 ? 1 : 0);
    return score <= -2 ? 'risk_off' : score >= 2 ? 'risk_on' : 'neutral';
  }, [livePulse]);
  const pulseToneLabel =
    pulseTone === 'risk_on' ? 'RISK-ON' : pulseTone === 'risk_off' ? 'RISK-OFF' : 'NEUTRAL';
  const topIntents = useMemo(
    () =>
      Object.entries(advisorProfile.intentCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5),
    [advisorProfile.intentCounts]
  );
  const resetAdvisorMemory = useCallback(() => {
    const empty: AdvisorLearnProfile = {
      preferredDialogStyle: 'friendly',
      intentCounts: {},
      recentReplyHashes: [],
      advisorRatingUp: 0,
      advisorRatingDown: 0,
      advisorFeedbackTags: {},
    };
    setAdvisorProfile(empty);
    void AsyncStorage.removeItem(ADVISOR_PROFILE_KEY);
    setMemoryOpen(false);
    Alert.alert('Память ИИ сброшена', 'Профиль обучения очищен.');
  }, []);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      {!isAdvisorApiConfigured() && !FEATURE_FLAGS.aiDryRunMode ? (
        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>Подключение модели</Text>
          <Text style={styles.bannerBody}>
            Создайте файл .env с EXPO_PUBLIC_ADVISOR_PROXY_URL (рекомендуется) или EXPO_PUBLIC_ADVISOR_OPENAI_KEY для
            тестов. Перезапустите bundler после изменения переменных.
          </Text>
        </View>
      ) : (
        <View style={styles.quickRow}>
          <View style={styles.topHeaderRow}>
            <Text style={styles.topHeaderTitle}>ИИ-тренер</Text>
            <Pressable
              style={styles.collapseBtn}
              onPress={() => setTopCollapsed((v) => !v)}
              accessibilityLabel={topCollapsed ? 'Показать верхнюю панель' : 'Скрыть верхнюю панель'}
            >
              <Ionicons name={topCollapsed ? 'chevron-down' : 'chevron-up'} size={18} color={colors.text} />
            </Pressable>
          </View>
          {!topCollapsed ? (
            <>
          <Pressable
            style={({ pressed }) => [styles.quickBtn, pressed && { opacity: 0.88 }]}
            onPress={onAnalyzePortfolio}
            disabled={loading || !hydrated}
            accessibilityLabel="Проанализировать портфель"
          >
            <Ionicons name="analytics-outline" size={22} color="#fff" />
            <Text style={styles.quickBtnText}>Выбрать объект анализа</Text>
          </Pressable>
          <Text style={styles.quickHint}>
            Сейчас:{' '}
            {compareMode
              ? `сравнение (${compareTargets.length}/2)`
              : selectedTarget.kind === 'portfolio_all'
                ? 'весь портфель'
                : `${selectedTarget.symbol} (${MARKET_TAB_LABEL[selectedTarget.market]})`}
          </Text>
          {selectedTarget.kind !== 'portfolio_all' && learnMap[targetKey(selectedTarget)] ? (
            <Text style={styles.quickHint}>
              Память мини-ИИ: {learnMap[targetKey(selectedTarget)]!.count} анализ(ов), последний режим {learnMap[targetKey(selectedTarget)]!.lastMode}.
            </Text>
          ) : null}
          {lastSummary ? (
            <Text style={styles.quickHint}>Confidence: {lastSummary.confidence}%</Text>
          ) : null}
          {lastSummary?.compareScorecard ? (
            <Text style={styles.quickHint}>
              A/B: {lastSummary.compareScorecard.left} {lastSummary.compareScorecard.leftScore}/100 vs {lastSummary.compareScorecard.right} {lastSummary.compareScorecard.rightScore}/100
            </Text>
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.topSectionScroll}>
          <View style={styles.topSectionRow}>
            {(
              [
                { id: 'analysis', icon: 'analytics-outline', label: 'Анализ' },
                { id: 'dialog', icon: 'chatbubble-ellipses-outline', label: 'Диалог' },
                { id: 'voice', icon: 'volume-high-outline', label: 'Голос' },
                { id: 'pulse', icon: 'speedometer-outline', label: 'Pulse' },
              ] as const
            ).map((x) => (
              <Pressable
                key={x.id}
                style={[styles.topSectionBtn, topUiSection === x.id && styles.topSectionBtnActive]}
                onPress={() => setTopUiSection(x.id)}
              >
                <Ionicons name={x.icon} size={14} color={colors.text} />
                <Text style={styles.topSectionBtnText}>{x.label}</Text>
              </Pressable>
            ))}
          </View>
          </ScrollView>
          {topUiSection === 'dialog' ? (
            <View style={[styles.modeRow, { marginHorizontal: 0, marginBottom: 0, marginTop: 8 }]}>
            {(
              [
                { id: 'friendly', label: 'Friendly' },
                { id: 'coach', label: 'Coach' },
                { id: 'concise', label: 'Concise' },
                { id: 'quiz', label: 'Quiz' },
              ] as const
            ).map((x) => (
              <Pressable
                key={x.id}
                style={[styles.modeChip, dialogStyle === x.id && styles.modeChipActive]}
                onPress={() => setDialogStyle(x.id)}
              >
                <Text style={styles.modeChipText}>{x.label}</Text>
              </Pressable>
            ))}
            </View>
          ) : null}
          {topUiSection === 'voice' ? (
            <>
          <View style={[styles.modeRow, { marginHorizontal: 0, marginBottom: 0, marginTop: 8 }]}>
            {(
              [
                { id: 'ru-RU', label: 'RU' },
                { id: 'en-US', label: 'EN' },
              ] as const
            ).map((x) => (
              <Pressable
                key={x.id}
                style={[styles.modeChip, voiceLang === x.id && styles.modeChipActive]}
                onPress={() => setVoiceLang(x.id)}
              >
                <Text style={styles.modeChipText}>Voice {x.label}</Text>
              </Pressable>
            ))}
            <Pressable
              style={[styles.modeChip, voiceSummaryOnly && styles.modeChipActive]}
              onPress={() => setVoiceSummaryOnly((v) => !v)}
            >
              <Text style={styles.modeChipText}>{voiceSummaryOnly ? 'Короткая озвучка' : 'Полная озвучка'}</Text>
            </Pressable>
          </View>
          <View style={[styles.modeRow, { marginHorizontal: 0, marginBottom: 0, marginTop: 8 }]}>
            {(
              [
                { id: 0.9, label: 'Rate 0.9' },
                { id: 0.96, label: 'Rate 1.0' },
                { id: 1.05, label: 'Rate 1.1' },
              ] as const
            ).map((x) => (
              <Pressable
                key={x.label}
                style={[styles.modeChip, Math.abs(voiceRate - x.id) < 0.001 && styles.modeChipActive]}
                onPress={() => setVoiceRate(x.id)}
              >
                <Text style={styles.modeChipText}>{x.label}</Text>
              </Pressable>
            ))}
            {(
              [
                { id: 0.9, label: 'Pitch 0.9' },
                { id: 1.0, label: 'Pitch 1.0' },
                { id: 1.1, label: 'Pitch 1.1' },
              ] as const
            ).map((x) => (
              <Pressable
                key={x.label}
                style={[styles.modeChip, Math.abs(voicePitch - x.id) < 0.001 && styles.modeChipActive]}
                onPress={() => setVoicePitch(x.id)}
              >
                <Text style={styles.modeChipText}>{x.label}</Text>
              </Pressable>
            ))}
          </View>
            </>
          ) : null}
          {topUiSection === 'analysis' && hintsEnabled && !advisorHintClosed ? (
            <View style={styles.hintCard}>
              <View style={styles.hintCardHead}>
                <Text style={styles.hintCardTitle}>Подсказка</Text>
                <Pressable
                  style={styles.hintCloseBtn}
                  onPress={() => setAdvisorHintClosed(true)}
                  accessibilityLabel="Закрыть подсказку"
                >
                  <Ionicons name="close" size={14} color={colors.muted} />
                </Pressable>
              </View>
              <Text style={styles.hintCardBody}>ИИ вызывается только по кнопке или отправке сообщения.</Text>
              {FEATURE_FLAGS.aiDryRunMode ? (
                <Text style={styles.hintCardBody}>Сейчас активен dry-run: внешние и ИИ-запросы отключены.</Text>
              ) : null}
            </View>
          ) : null}
          {FEATURE_FLAGS.externalDataLiveSignals ? (
            topUiSection === 'pulse' ? (
            <View style={styles.pulseCard}>
              <View style={styles.pulseHead}>
                <Text style={styles.pulseTitle}>Live market pulse</Text>
                <View
                  style={[
                    styles.pulseTag,
                    {
                      backgroundColor:
                        pulseTone === 'risk_on'
                          ? '#2e7d3222'
                          : pulseTone === 'risk_off'
                            ? '#c6282822'
                            : `${colors.blue}22`,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pulseTagText,
                      {
                        color:
                          pulseTone === 'risk_on'
                            ? '#2e7d32'
                            : pulseTone === 'risk_off'
                              ? '#c62828'
                              : colors.blue,
                      },
                    ]}
                  >
                    {pulseToneLabel}
                  </Text>
                </View>
              </View>
              {livePulse ? (
                <View style={styles.pulseRow}>
                  <View style={styles.pulseChip}>
                    <Text style={styles.pulseChipText}>F&G: {livePulse.fearGreed ?? 'н/д'}</Text>
                  </View>
                  <View style={styles.pulseChip}>
                    <Text style={styles.pulseChipText}>
                      BTC24h: {livePulse.btc24hPct != null ? `${livePulse.btc24hPct.toFixed(2)}%` : 'н/д'}
                    </Text>
                  </View>
                  <View style={styles.pulseChip}>
                    <Text style={styles.pulseChipText}>
                      ETH24h: {livePulse.eth24hPct != null ? `${livePulse.eth24hPct.toFixed(2)}%` : 'н/д'}
                    </Text>
                  </View>
                  <View style={styles.pulseChip}>
                    <Text style={styles.pulseChipText}>
                      CAP24h: {livePulse.marketCapChange24hPct != null ? `${livePulse.marketCapChange24hPct.toFixed(2)}%` : 'н/д'}
                    </Text>
                  </View>
                  <View style={styles.pulseChip}>
                    <Text style={styles.pulseChipText}>
                      VOL: {livePulse.marketVolumeUsdB != null ? `${livePulse.marketVolumeUsdB.toFixed(1)}B` : 'н/д'}
                    </Text>
                  </View>
                  <View style={styles.pulseChip}>
                    <Text style={styles.pulseChipText}>
                      Trend: {livePulse.trendingSymbols.length > 0 ? livePulse.trendingSymbols.join(', ') : 'н/д'}
                    </Text>
                  </View>
                </View>
              ) : (
                <Text style={styles.quickHint}>
                  {livePulseLoading ? 'Загрузка live-данных...' : 'Live-данные временно недоступны, используем fallback.'}
                </Text>
              )}
            </View>
            ) : null
          ) : null}
            </>
          ) : null}
        </View>
      )}
      {(isAdvisorApiConfigured() || FEATURE_FLAGS.aiDryRunMode) && !topCollapsed && topUiSection === 'analysis' ? (
        <View style={styles.quickChipsWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quickChipsScroll}>
            <View style={styles.quickChipsRow}>
              {ADVISOR_QUICK_PROMPTS.map((p) => (
                <Pressable
                  key={p.label}
                  style={({ pressed }) => [styles.quickChip, pressed && { opacity: 0.88 }]}
                  onPress={() => void runRound(p.text, { refreshQuotesFirst: p.refreshQuotesFirst === true })}
                  disabled={loading || !hydrated}
                  accessibilityLabel={p.label}
                >
                  <Text style={styles.quickChipText}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        </View>
      ) : null}
      {FEATURE_FLAGS.advancedAdvisorModes && !topCollapsed && topUiSection === 'analysis' ? (
        <View style={styles.modeRow}>
          {MODE_OPTIONS.map((m) => (
            <Pressable
              key={m.id}
              style={[styles.modeChip, mode === m.id && styles.modeChipActive]}
              onPress={() => setMode(m.id)}
              accessibilityLabel={`Режим ${m.label}`}
            >
              <Text style={styles.modeChipText}>{m.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {lastSummary && !topCollapsed && topUiSection === 'analysis' ? (
        <View style={styles.glanceStrip}>
          <Text style={styles.glanceStripTitle}>Сводка последнего разбора</Text>
          <View style={styles.glanceChips}>
            <Text style={styles.glanceChip}>Риск {lastSummary.riskScore}/100</Text>
            <Text style={styles.glanceChip}>
              База {lastSummary.baseScenarioPct >= 0 ? '+' : ''}
              {lastSummary.baseScenarioPct.toFixed(1)}%
            </Text>
            <Text style={styles.glanceChip}>Кэш {glanceCashPct.toFixed(0)}%</Text>
            <Text style={styles.glanceChip}>Лимиток {limitOrders.length}</Text>
          </View>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        {messages.map((m, i) => {
          const msgKey = m.createdAt ?? `legacy-${i}`;
          const briefOn = advisorBriefByKey[msgKey] === true;
          const canBrief =
            m.role === 'assistant' &&
            m.content.trim().length > 280 &&
            ((m.intelPayload?.sections?.length ?? 0) === 0 ||
              (m.intelSaveKind === 'product_pick' && m.content.trim().length > 0));
          const displayBody =
            m.role === 'assistant' && briefOn && canBrief ? extractAdvisorBriefLocal(m.content) : m.content;
          return (
          <View
            key={`msg-${i}`}
            style={[styles.bubbleRow, m.role === 'user' && styles.bubbleRowUser]}
          >
            {m.role === 'assistant' ? (
              <View style={styles.bubbleAvatar}>
                <Text style={styles.bubbleAvatarText}>AI</Text>
              </View>
            ) : null}
            <View
              style={[
                styles.bubble,
                m.role === 'user' ? styles.bubbleUser : styles.bubbleAssistant,
              ]}
            >
              {m.role === 'assistant' && (m.intelPayload?.sections?.length ?? 0) > 0 ? (
                <View style={styles.intelBlocksWrap}>
                  {m.intelPayload!.sections.map((s, idx) => (
                    <View key={`intel-sec-${i}-${idx}`} style={styles.intelSectionCard}>
                      <Text style={styles.intelSectionTitle}>{s.title}</Text>
                      <AdvisorRichMessageBody
                        text={s.body}
                        textStyle={styles.intelSectionBody}
                        accentColor={colors.blue}
                        chipBg={`${colors.blue}14`}
                        borderColor={`${colors.blue}55`}
                      />
                    </View>
                  ))}
                  {(m.intelPayload!.newsItems?.length ?? 0) > 0
                    ? m.intelPayload!.newsItems!.map((n, nidx) => (
                        <Pressable
                          key={`intel-news-${i}-${nidx}`}
                          style={styles.intelNewsCard}
                          onPress={() => void Linking.openURL(n.url)}
                          accessibilityRole="link"
                        >
                          <Text style={styles.intelNewsTitle}>{n.title}</Text>
                          <Text style={styles.intelNewsMeta}>{n.metaLine}</Text>
                          {n.preview ? <Text style={styles.intelNewsPreview}>{n.preview}</Text> : null}
                          <Text style={styles.intelNewsLink}>Открыть источник →</Text>
                        </Pressable>
                      ))
                    : null}
                  {(m.intelPayload!.followUpPrompts?.length ?? 0) > 0 ? (
                    <View style={styles.intelFollowUpBlock}>
                      <Text style={styles.intelFollowUpLabel}>Учебно: риски, сценарии, сравнения</Text>
                      <View style={styles.followUpRow}>
                        {m.intelPayload!.followUpPrompts!.map((q, qi) => (
                          <Pressable
                            key={`intel-fu-${i}-${qi}`}
                            style={styles.actionBtn}
                            onPress={() => void runRound(q)}
                            accessibilityLabel={q.length > 48 ? `${q.slice(0, 48)}…` : q}
                          >
                            <Ionicons name="school-outline" size={13} color={colors.text} />
                            <Text style={styles.actionBtnText}>{q.length > 52 ? `${q.slice(0, 52)}…` : q}</Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  ) : null}
                  {m.intelSaveKind === 'product_pick' && m.content.trim().length > 0 ? (
                    <View style={{ marginTop: 12 }}>
                      <Text style={styles.intelSectionTitle}>Разбор ИИ</Text>
                      <AdvisorRichMessageBody
                        text={displayBody}
                        textStyle={styles.bubbleText}
                        accentColor={colors.blue}
                        chipBg={`${colors.blue}14`}
                        borderColor={`${colors.blue}55`}
                      />
                    </View>
                  ) : null}
                </View>
              ) : (
                <AdvisorRichMessageBody
                  text={displayBody}
                  textStyle={styles.bubbleText}
                  accentColor={colors.blue}
                  chipBg={`${colors.blue}14`}
                  borderColor={`${colors.blue}55`}
                />
              )}
              {inlineChartEnabled &&
              m.role === 'assistant' &&
              m.companyIntelChart &&
              m.companyIntelChart.length >= 2 ? (
                <View style={styles.bubbleChartWrap}>
                  {(() => {
                    const ln = m.companyIntelChart!;
                    const peer = m.compareIntelPeerChart;
                    const dual =
                      peer && peer.closes.length >= 2
                        ? buildDualPercentChangePaths(ln, peer.closes, 220, 90)
                        : null;
                    if (dual && m.compareIntelMeta) {
                      const legA = m.compareIntelMeta.primaryLabel;
                      const legB = m.compareIntelMeta.peerLabel;
                      return (
                        <>
                          <Text style={styles.quickHint}>
                            Динамика на одной шкале (% от первой точки на отрезке, {dual.points} свечей)
                          </Text>
                          <Svg width={220} height={90}>
                            <Path d={dual.pathA} stroke="#2e7d32" strokeWidth={2} fill="none" />
                            <Path d={dual.pathB} stroke="#1565c0" strokeWidth={2} fill="none" />
                          </Svg>
                          <Text style={styles.quickHint}>
                            {legA}: {ln[0]!.toFixed(4)} → {ln[ln.length - 1]!.toFixed(4)} · {legB}:{' '}
                            {peer!.closes[0]!.toFixed(4)} → {peer!.closes[peer!.closes.length - 1]!.toFixed(4)}
                          </Text>
                          <Text style={[styles.quickHint, { fontSize: 11 }]}>
                            Шкала графика: от {dual.min.toFixed(2)}% до {dual.max.toFixed(2)}% (не цена)
                          </Text>
                        </>
                      );
                    }
                    const up = ln[ln.length - 1]! >= ln[0]!;
                    const col = up ? '#2e7d32' : '#c62828';
                    return (
                      <>
                        <Svg width={220} height={90}>
                          <Path d={buildLinePath(ln, 220, 90)} stroke={col} strokeWidth={2} fill="none" />
                        </Svg>
                        <Text style={styles.quickHint}>
                          График котировок: {ln[0]!.toFixed(4)} → {ln[ln.length - 1]!.toFixed(4)}
                        </Text>
                        {peer && peer.closes.length >= 2
                          ? (() => {
                              const ln2 = peer.closes;
                              const up2 = ln2[ln2.length - 1]! >= ln2[0]!;
                              const col2 = up2 ? '#1565c0' : '#ef6c00';
                              return (
                                <>
                                  <Text style={[styles.quickHint, { marginTop: 10 }]}>
                                    Второй тикер: {peer.label}
                                  </Text>
                                  <Svg width={220} height={90}>
                                    <Path d={buildLinePath(ln2, 220, 90)} stroke={col2} strokeWidth={2} fill="none" />
                                  </Svg>
                                  <Text style={styles.quickHint}>
                                    График: {ln2[0]!.toFixed(4)} → {ln2[ln2.length - 1]!.toFixed(4)}
                                  </Text>
                                </>
                              );
                            })()
                          : null}
                      </>
                    );
                  })()}
                </View>
              ) : null}
              {m.role === 'assistant' && m.intelSaveKind && m.content.trim().length > 0 ? (
                <Pressable
                  style={[styles.actionBtn, { alignSelf: 'flex-start', marginTop: 6 }]}
                  onPress={() => {
                    void (async () => {
                      try {
                        const title =
                          m.intelSaveKind === 'ticker_compare' && m.compareIntelMeta
                            ? `Сравнение ${m.compareIntelMeta.primaryLabel} / ${m.compareIntelMeta.peerLabel}`
                            : m.intelSaveKind === 'product_pick'
                              ? 'Подбор продуктов'
                              : 'Акция vs облигация';
                        await appendAdvisorTextNote(title, m.content);
                        Alert.alert('Журнал', 'Заметка добавлена в ежедневник.');
                      } catch (e) {
                        Alert.alert('Ошибка', e instanceof Error ? e.message : 'Не удалось сохранить');
                      }
                    })();
                  }}
                  accessibilityLabel="Сохранить ответ в журнал"
                >
                  <Ionicons name="journal-outline" size={14} color={colors.text} />
                  <Text style={styles.actionBtnText}>В журнал</Text>
                </Pressable>
              ) : null}
              {m.role === 'assistant' && canBrief ? (
                <Pressable
                  style={[styles.actionBtn, { alignSelf: 'flex-start', marginTop: 8 }]}
                  onPress={() =>
                    setAdvisorBriefByKey((prev) => ({ ...prev, [msgKey]: !prev[msgKey] }))
                  }
                  accessibilityRole="button"
                  accessibilityLabel={briefOn ? 'Показать полный ответ' : 'Краткое изложение ответа'}
                >
                  <Ionicons
                    name={briefOn ? 'expand-outline' : 'contract-outline'}
                    size={14}
                    color={colors.text}
                  />
                  <Text style={styles.actionBtnText}>{briefOn ? 'Полный текст' : 'Кратко'}</Text>
                </Pressable>
              ) : null}
              {m.role === 'assistant' && i > 0 && m.content.trim().length > 24 ? (
                <View style={styles.rateRow}>
                  <Pressable
                    onPress={() => {
                      if (m.advisorRating) return;
                      applyAdvisorMessageRating(i, 'up');
                    }}
                    disabled={!!m.advisorRating || loading}
                    accessibilityLabel="Ответ полезен"
                  >
                    <Ionicons
                      name="thumbs-up-outline"
                      size={16}
                      color={m.advisorRating === 'up' ? colors.blue : colors.muted}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      if (m.advisorRating) return;
                      Alert.alert('Что улучшить?', undefined, [
                        { text: 'Отмена', style: 'cancel' },
                        { text: 'Длинно', onPress: () => applyAdvisorMessageRating(i, 'down', 'too_long') },
                        { text: 'Мимо темы', onPress: () => applyAdvisorMessageRating(i, 'down', 'off_topic') },
                        { text: 'Другое', onPress: () => applyAdvisorMessageRating(i, 'down', 'other') },
                      ]);
                    }}
                    disabled={!!m.advisorRating || loading}
                    accessibilityLabel="Ответ не подошёл"
                  >
                    <Ionicons
                      name="thumbs-down-outline"
                      size={16}
                      color={m.advisorRating === 'down' ? colors.blue : colors.muted}
                    />
                  </Pressable>
                  {m.advisorRating ? (
                    <Text style={styles.rateHint}>{m.advisorRating === 'up' ? 'Спасибо' : 'Учтём'}</Text>
                  ) : null}
                </View>
              ) : null}
              {m.role === 'assistant' && (m.suggestedTasks?.length ?? 0) > 0 ? (
                <Text style={styles.bubbleTaskHint}>Учебных задач: {m.suggestedTasks?.length}. Можно добавить в журнал.</Text>
              ) : null}
              {m.role === 'assistant' && m.summary?.compareScorecard ? (
                <View style={styles.scoreCardWrap}>
                  <Text style={styles.scoreCardTitle}>A/B scorecard</Text>
                  <Text style={styles.scoreCardText}>
                    {m.summary.compareScorecard.left}: {m.summary.compareScorecard.leftScore}/100
                  </Text>
                  <Text style={styles.scoreCardText}>
                    {m.summary.compareScorecard.right}: {m.summary.compareScorecard.rightScore}/100
                  </Text>
                  <Text style={styles.scoreCardText}>Confidence: {m.summary.confidence}%</Text>
                </View>
              ) : null}
              {m.role === 'assistant' && (m.summary?.followUps?.length ?? 0) > 0 ? (
                <View style={styles.followUpRow}>
                  {m.summary!.followUps.slice(0, 3).map((q) => (
                    <Pressable key={q} style={styles.actionBtn} onPress={() => void runRound(q)}>
                      <Ionicons name="chatbubble-ellipses-outline" size={13} color={colors.text} />
                      <Text style={styles.actionBtnText}>{q.length > 40 ? `${q.slice(0, 40)}...` : q}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {m.role === 'assistant' && (m.quickReplies?.length ?? 0) > 0 ? (
                <View style={styles.followUpRow}>
                  {m.quickReplies!.slice(0, 3).map((q) => (
                    <Pressable key={`qr-${q}`} style={styles.actionBtn} onPress={() => void runRound(q)}>
                      <Ionicons name="flash-outline" size={13} color={colors.text} />
                      <Text style={styles.actionBtnText}>{q}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {m.role === 'assistant' && m.openComparePicker ? (
                <Pressable
                  style={[styles.actionBtn, { marginTop: 6, alignSelf: 'stretch' }]}
                  onPress={() => {
                    setCompareMode(true);
                    setCompareTargets([]);
                    setAnalyzePickerOpen(true);
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  }}
                >
                  <Ionicons name="git-compare-outline" size={15} color={colors.blue} />
                  <Text style={[styles.actionBtnText, { color: colors.blue, fontWeight: '800' }]}>
                    Выбрать тикеры для сравнения
                  </Text>
                </Pressable>
              ) : null}
              {inlineChartEnabled && m.role === 'assistant' && advisorSimulationHasInlineChart(m.simulation) ? (
                <View style={styles.bubbleChartWrap}>
                  {(() => {
                    const sim = m.simulation;
                    if (!sim) return null;
                    const ln = sim.base.line;
                    const up = ln[ln.length - 1]! >= ln[0]!;
                    const col = up ? '#2e7d32' : '#c62828';
                    return (
                      <>
                  <Svg width={220} height={90}>
                    <Path d={buildLinePath(sim.base.line, 220, 90)} stroke={col} strokeWidth={2} fill="none" />
                  </Svg>
                  <Text style={styles.quickHint}>
                    График 1 (base): {ln[0]!.toFixed(2)} {'->'} {ln[ln.length - 1]!.toFixed(2)}
                  </Text>
                  <Pressable
                    style={[styles.actionBtn, { marginTop: 6 }]}
                    onPress={() => {
                      setLastSimulation(sim);
                      setSimulationScenario('base');
                      setSimulationOpen(true);
                    }}
                  >
                    <Ionicons name="bar-chart-outline" size={14} color={colors.text} />
                    <Text style={styles.actionBtnText}>Открыть все графики</Text>
                  </Pressable>
                      </>
                    );
                  })()}
                </View>
              ) : null}
              <Text style={styles.bubbleMeta}>
                {m.role === 'user' ? 'Вы' : 'ИИ-тренер'} •{' '}
                {m.createdAt
                  ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
            {m.role === 'user' ? (
              <View style={[styles.bubbleAvatar, { backgroundColor: `${colors.blue}1f`, borderColor: `${colors.blue}55` }]}>
                {profile?.photoUri ? (
                  <Image source={{ uri: profile.photoUri }} style={styles.bubbleAvatarImage} />
                ) : (
                  <Text style={[styles.bubbleAvatarText, { color: colors.blue }]}>YOU</Text>
                )}
              </View>
            ) : null}
          </View>
          );
        })}
        {loading ? (
          <View style={[styles.bubbleRow, { paddingLeft: 4 }]}>
            <ActivityIndicator color={colors.blue} />
          </View>
        ) : null}
      </ScrollView>
      {fabOpen ? (
        <Pressable onPress={() => setFabOpen(false)} style={StyleSheet.absoluteFill} accessibilityLabel="Закрыть меню действий">
          <Animated.View style={[styles.fabBackdrop, { opacity: backdropOpacity }]} />
        </Pressable>
      ) : null}
      <View style={styles.fabWrap}>
        {fabOpen ? (
          <>
            <Animated.View style={{ opacity: fabItemOpacity, transform: [{ translateY: fabItemTranslate }] }}>
            <Pressable style={styles.fabItem} onPress={rerunWithFreshSnapshot} disabled={loading || !hydrated}>
              <Ionicons name="refresh-outline" size={14} color={colors.text} />
              <Text style={styles.fabItemText}>Повторить с новым снимком</Text>
            </Pressable>
            </Animated.View>
            <Animated.View style={{ opacity: fabItemOpacity, transform: [{ translateY: fabItemTranslate }] }}>
            <Pressable style={styles.fabItem} onPress={() => void saveLastReply()} disabled={loading || !hydrated}>
              <Ionicons name="document-text-outline" size={14} color={colors.text} />
              <Text style={styles.fabItemText}>Сохранить ответ</Text>
            </Pressable>
            </Animated.View>
            <Animated.View style={{ opacity: fabItemOpacity, transform: [{ translateY: fabItemTranslate }] }}>
            <Pressable style={styles.fabItem} onPress={() => void saveChatToJournal()} disabled={loading || !hydrated}>
              <Ionicons name="archive-outline" size={14} color={colors.text} />
              <Text style={styles.fabItemText}>Сохранить переписку</Text>
            </Pressable>
            </Animated.View>
            <Animated.View style={{ opacity: fabItemOpacity, transform: [{ translateY: fabItemTranslate }] }}>
            <Pressable style={styles.fabItem} onPress={() => void saveSuggestedTasks()} disabled={loading || !hydrated}>
              <Ionicons name="checkbox-outline" size={14} color={colors.text} />
              <Text style={styles.fabItemText}>Добавить задачи</Text>
            </Pressable>
            </Animated.View>
            <Animated.View style={{ opacity: fabItemOpacity, transform: [{ translateY: fabItemTranslate }] }}>
            <Pressable style={styles.fabItem} onPress={() => setVoiceEnabled((v) => !v)} disabled={loading || !hydrated}>
              <Ionicons name={voiceEnabled ? 'volume-high' : 'volume-mute'} size={14} color={colors.text} />
              <Text style={styles.fabItemText}>{voiceEnabled ? 'Голос: вкл' : 'Голос: выкл'}</Text>
            </Pressable>
            </Animated.View>
            <Animated.View style={{ opacity: fabItemOpacity, transform: [{ translateY: fabItemTranslate }] }}>
            <Pressable style={styles.fabItem} onPress={isSpeaking ? stopSpeaking : speakLastReply} disabled={loading || !hydrated}>
              <Ionicons name={isSpeaking ? 'stop-circle-outline' : 'play-circle-outline'} size={14} color={colors.text} />
              <Text style={styles.fabItemText}>{isSpeaking ? 'Остановить озвучку' : 'Озвучить ответ'}</Text>
            </Pressable>
            </Animated.View>
            <Animated.View style={{ opacity: fabItemOpacity, transform: [{ translateY: fabItemTranslate }] }}>
            <Pressable style={styles.fabItem} onPress={() => void exportAnalysisBundleToJournal()} disabled={loading || !hydrated}>
              <Ionicons name="download-outline" size={14} color={colors.text} />
              <Text style={styles.fabItemText}>Экспорт анализа</Text>
            </Pressable>
            </Animated.View>
            <Animated.View style={{ opacity: fabItemOpacity, transform: [{ translateY: fabItemTranslate }] }}>
            <Pressable style={styles.fabItem} onPress={() => setMemoryOpen(true)} disabled={loading || !hydrated}>
              <Ionicons name="library-outline" size={14} color={colors.text} />
              <Text style={styles.fabItemText}>Память ИИ</Text>
            </Pressable>
            </Animated.View>
            <Animated.View style={{ opacity: fabItemOpacity, transform: [{ translateY: fabItemTranslate }] }}>
            <Pressable
              style={styles.fabItem}
              onPress={() => {
                if (!lastSimulation) {
                  Alert.alert('Нет симуляции', 'Сначала выполните анализ, затем откройте симуляцию.');
                  return;
                }
                setSimulationOpen(true);
              }}
              disabled={loading || !hydrated}
            >
              <Ionicons name="bar-chart-outline" size={14} color={colors.text} />
              <Text style={styles.fabItemText}>Симуляция и графики</Text>
            </Pressable>
            </Animated.View>
          </>
        ) : null}
        <Pressable style={styles.fabMain} onPress={() => setFabOpen((v) => !v)} accessibilityLabel="Действия">
          <Ionicons name={fabOpen ? 'close' : 'add'} size={24} color="#fff" />
        </Pressable>
      </View>
      <Modal
        visible={analyzePickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAnalyzePickerOpen(false)}
      >
        <Pressable style={styles.pickerModalBackdrop} onPress={() => setAnalyzePickerOpen(false)}>
          <Pressable style={styles.pickerSheet} onPress={() => {}}>
            <Text style={styles.pickerTitle}>Что анализировать</Text>
            <TextInput
              style={styles.pickerInput}
              value={pickerQuery}
              onChangeText={setPickerQuery}
              placeholder="Поиск по тикеру или названию"
              placeholderTextColor={colors.muted}
            />
            <Pressable style={styles.actionBtn} onPress={() => setCompareMode((v) => !v)}>
              <Ionicons name={compareMode ? 'checkbox' : 'square-outline'} size={14} color={colors.text} />
              <Text style={styles.actionBtnText}>Сравнить 2 инструмента</Text>
            </Pressable>
            <Pressable
              style={styles.actionBtn}
              onPress={() => setSelectedTarget({ kind: 'portfolio_all' })}
              accessibilityLabel="Выбрать весь портфель"
              disabled={compareMode}
            >
              <Ionicons
                name={selectedTarget.kind === 'portfolio_all' ? 'radio-button-on' : 'radio-button-off'}
                size={14}
                color={colors.text}
              />
              <Text style={styles.actionBtnText}>Весь портфель</Text>
            </Pressable>
            <Text style={styles.pickerSectionTitle}>Из портфеля</Text>
            <FlatList<InstrumentAnalysisTarget>
              data={filteredPortfolioTargets.slice(0, 80)}
              keyExtractor={(item) => `${item.kind}:${item.market}:${item.symbol}`}
              style={{ maxHeight: 180 }}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.pickerItem}
                  onPress={() => (compareMode ? toggleCompareTarget(item) : setSelectedTarget(item))}
                >
                  <Text style={styles.pickerItemText}>{item.label}</Text>
                  <Text style={styles.pickerSub}>
                    {MARKET_TAB_LABEL[item.market]}
                    {compareMode && compareTargets.some((x) => targetKey(x) === targetKey(item)) ? ' • выбрано' : ''}
                  </Text>
                </Pressable>
              )}
            />
            <Text style={styles.pickerSectionTitle}>Из рынка</Text>
            <FlatList<InstrumentAnalysisTarget>
              data={filteredMarketTargets}
              keyExtractor={(item) => `${item.kind}:${item.market}:${item.symbol}`}
              style={{ maxHeight: 220 }}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.pickerItem}
                  onPress={() => (compareMode ? toggleCompareTarget(item) : setSelectedTarget(item))}
                >
                  <Text style={styles.pickerItemText}>{item.label}</Text>
                  <Text style={styles.pickerSub}>
                    {MARKET_TAB_LABEL[item.market]}
                    {compareMode && compareTargets.some((x) => targetKey(x) === targetKey(item)) ? ' • выбрано' : ''}
                  </Text>
                </Pressable>
              )}
            />
            {compareMode ? (
              <Text style={styles.pickerSub}>
                Для сравнения выбрано: {compareTargets.length}/2
              </Text>
            ) : null}
            <Pressable style={[styles.quickBtn, { marginTop: tokens.space.sm }]} onPress={runSelectedAnalysis}>
              <Ionicons name="sparkles" size={18} color="#fff" />
              <Text style={styles.quickBtnText}>Запустить анализ</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
      <Modal
        visible={simulationOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSimulationOpen(false)}
      >
        <Pressable style={styles.simModalBackdrop} onPress={() => setSimulationOpen(false)}>
          <Pressable style={styles.simSheet} onPress={() => {}}>
            <Text style={styles.simTitle}>Симуляция сценариев</Text>
            <View style={styles.simRow}>
              {(['bull', 'base', 'bear', 'sideways', 'volatile'] as const).map((x) => (
                <Pressable key={x} style={styles.actionBtn} onPress={() => setSimulationScenario(x)}>
                  <Text style={styles.actionBtnText}>{x}</Text>
                </Pressable>
              ))}
              <Pressable style={styles.actionBtn} onPress={() => setSimulationView((v) => (v === 'line' ? 'candles' : 'line'))}>
                <Text style={styles.actionBtnText}>{simulationView === 'line' ? 'Свечи' : 'Линия'}</Text>
              </Pressable>
              <Pressable style={styles.actionBtn} onPress={() => setInlineChartEnabled((v) => !v)}>
                <Ionicons name={inlineChartEnabled ? 'checkbox' : 'square-outline'} size={14} color={colors.text} />
                <Text style={styles.actionBtnText}>График в сообщениях</Text>
              </Pressable>
              <Pressable style={styles.actionBtn} onPress={() => void saveSimulationToJournal()}>
                <Ionicons name="image-outline" size={14} color={colors.text} />
                <Text style={styles.actionBtnText}>Сохранить в журнал</Text>
              </Pressable>
            </View>
            <ViewShot ref={simShotRef} options={{ format: 'png', quality: 0.95 }}>
            <View style={styles.simChartCard}>
              {simData ? (
                simulationView === 'line' ? (
                  <Svg width={320} height={170}>
                    <SvgLine x1={0} y1={169} x2={320} y2={169} stroke={colors.border} strokeWidth={1} />
                    <SvgLine x1={0} y1={1} x2={0} y2={170} stroke={colors.border} strokeWidth={1} />
                    <Path
                      d={linePath}
                      stroke={
                        simulationScenario === 'bull'
                          ? '#2e7d32'
                          : simulationScenario === 'bear'
                            ? '#c62828'
                            : colors.blue
                      }
                      strokeWidth={2}
                      fill="none"
                    />
                    <SvgText
                      x={4}
                      y={12}
                      fill={colors.muted}
                      fontSize={10}
                      fontWeight="700"
                    >
                      {simLineMinMax.max.toFixed(2)}
                    </SvgText>
                    <SvgText
                      x={4}
                      y={166}
                      fill={colors.muted}
                      fontSize={10}
                      fontWeight="700"
                    >
                      {simLineMinMax.min.toFixed(2)}
                    </SvgText>
                  </Svg>
                ) : (
                  <Svg width={320} height={170}>
                    {(() => {
                      const c = simData.candles;
                      const highs = c.map((x) => x.h);
                      const lows = c.map((x) => x.l);
                      const min = Math.min(...lows);
                      const max = Math.max(...highs);
                      const span = Math.max(0.0001, max - min);
                      return c.map((x, i) => {
                        const cx = 6 + i * (308 / Math.max(1, c.length - 1));
                        const yH = 160 - ((x.h - min) / span) * 150;
                        const yL = 160 - ((x.l - min) / span) * 150;
                        const yO = 160 - ((x.o - min) / span) * 150;
                        const yC = 160 - ((x.c - min) / span) * 150;
                        const top = Math.min(yO, yC);
                        const body = Math.max(1.5, Math.abs(yO - yC));
                        const col = x.c >= x.o ? '#2e7d32' : '#c62828';
                        return (
                          <React.Fragment key={`cndl-${i}`}>
                            <SvgLine x1={cx} y1={yH} x2={cx} y2={yL} stroke={col} strokeWidth={1} />
                            <Rect x={cx - 2.2} y={top} width={4.4} height={body} fill={col} />
                          </React.Fragment>
                        );
                      });
                    })()}
                  </Svg>
                )
              ) : (
                <Text style={styles.quickHint}>Нет данных симуляции.</Text>
              )}
            </View>
            </ViewShot>
            <View style={styles.simMetaRow}>
              <View style={styles.simMetaChip}>
                <Text style={styles.simMetaChipText}>bull: {scenarioPct.bull >= 0 ? '+' : ''}{scenarioPct.bull.toFixed(2)}%</Text>
              </View>
              <View style={styles.simMetaChip}>
                <Text style={styles.simMetaChipText}>base: {scenarioPct.base >= 0 ? '+' : ''}{scenarioPct.base.toFixed(2)}%</Text>
              </View>
              <View style={styles.simMetaChip}>
                <Text style={styles.simMetaChipText}>bear: {scenarioPct.bear >= 0 ? '+' : ''}{scenarioPct.bear.toFixed(2)}%</Text>
              </View>
              <View style={styles.simMetaChip}>
                <Text style={styles.simMetaChipText}>sideways: {scenarioPct.sideways >= 0 ? '+' : ''}{scenarioPct.sideways.toFixed(2)}%</Text>
              </View>
              <View style={styles.simMetaChip}>
                <Text style={styles.simMetaChipText}>volatile: {scenarioPct.volatile >= 0 ? '+' : ''}{scenarioPct.volatile.toFixed(2)}%</Text>
              </View>
            </View>
            <Text style={styles.quickHint}>График сценария рассчитывается локально (dry-run).</Text>
          </Pressable>
        </Pressable>
      </Modal>
      <Modal
        visible={memoryOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setMemoryOpen(false)}
      >
        <Pressable style={styles.memoryModalBackdrop} onPress={() => setMemoryOpen(false)}>
          <Pressable style={styles.memorySheet} onPress={() => {}}>
            <Text style={styles.memoryTitle}>Память ИИ</Text>
            <Text style={styles.memoryText}>Стиль: {advisorProfile.preferredDialogStyle}</Text>
            <Text style={styles.memoryText}>
              Топ интенты: {topIntents.length > 0 ? topIntents.map(([k, v]) => `${k}(${v})`).join(', ') : 'пока нет'}
            </Text>
            <Text style={styles.memoryText}>
              Последние паттерны: {advisorProfile.recentReplyHashes.length > 0 ? advisorProfile.recentReplyHashes.join(', ') : 'пока нет'}
            </Text>
            <Text style={styles.memoryText}>
              Оценки ответов: 👍 {(advisorProfile.advisorRatingUp ?? 0).toString()} · 👎 {(advisorProfile.advisorRatingDown ?? 0).toString()}
            </Text>
            <Pressable style={[styles.quickBtn, { marginTop: tokens.space.sm }]} onPress={resetAdvisorMemory}>
              <Ionicons name="trash-outline" size={18} color="#fff" />
              <Text style={styles.quickBtnText}>Сбросить память</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <View style={[styles.inputRow, { paddingBottom: Math.max(insets.bottom, tokens.space.sm) }]}>
        <TextInput
          style={styles.input}
          placeholder="Спросите тренера…"
          placeholderTextColor={colors.muted}
          value={input}
          onChangeText={setInput}
          multiline
          editable={!loading && hydrated}
          maxLength={4000}
        />
        <Pressable
          style={[styles.sendBtn, !canSend && styles.sendBtnDisabled]}
          onPress={onSend}
          disabled={!canSend}
          accessibilityLabel="Отправить"
        >
          <Ionicons name="send" size={20} color="#fff" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
