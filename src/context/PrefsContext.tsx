import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Dimensions, Platform } from 'react-native';
import type { DisplayCurrency } from '../types';
import type { SoftUiIntensity } from '../theme/tokens';
import type { MessengerTabBarStyle } from '../messenger/messengerTabBarConfig';
import {
  clampMessengerTabBarBgAlpha,
  clampMessengerTabBarRadius,
  clampMessengerTabBarShadow,
  MESSENGER_TAB_BAR_DEFAULTS,
} from '../messenger/messengerTabBarConfig';
import type { QuoteChangeIntervalMinutes } from '../utils/quoteTrend';
import { QUOTE_CHANGE_INTERVAL_OPTIONS } from '../utils/quoteTrend';
import {
  DEFAULT_PROFILE_SHARE_CARD_SETTINGS,
  mergeProfileShareCardSettings,
  normalizeProfileShareCardPatch,
  type ProfileShareCardSettings,
} from '../utils/profileShareCardSettings';

const KEY = '@invest_sim_prefs_v1';

const DEFAULT_QUOTE_INTERVAL: QuoteChangeIntervalMinutes = 1;

function parseQuoteInterval(raw: unknown): QuoteChangeIntervalMinutes {
  const n = typeof raw === 'number' ? raw : Number(raw);
  const ok = QUOTE_CHANGE_INTERVAL_OPTIONS.some((o) => o.value === n);
  return ok ? (n as QuoteChangeIntervalMinutes) : DEFAULT_QUOTE_INTERVAL;
}

export type PaymentTemplate = {
  id: string;
  label: string;
  amount: number;
  currency: 'RUB' | 'USD';
  cardId: string;
};

export type PrefsPersistedShape = {
  onboardingDone?: boolean;
  pinHash?: string | null;
  savingsGoalRub?: number | null;
  dailyLimitRub?: number | null;
  monthlyLimitRub?: number | null;
  templates?: PaymentTemplate[];
  fontScale?: number;
  quoteChangeIntervalMinutes?: QuoteChangeIntervalMinutes;
  /** Валюта отображения сводки портфеля на главной */
  portfolioDisplayCurrency?: DisplayCurrency;
  /** Отладка: принудительные очки рейтинга (null = авторасчёт) */
  ratingScoreOverride?: number | null;
  /** Целевая доля рисковых активов (акции, крипто, мир, металлы) в капитале, % */
  portfolioTargetEquityPct?: number | null;
  /** Минимальная доля кэша в капитале, % */
  portfolioTargetCashMinPct?: number | null;
  /** Показывать контекстные подсказки (при выключении — не показываются нигде) */
  hintsEnabled?: boolean;
  /** Стартовая вкладка экрана «Аналитика»: 0 — статистика, 1 — анализ, 2 — ИИ */
  analyticsInitialPage?: 0 | 1 | 2;
  /** Меньше анимаций (нижний таббар, пейджеры) */
  reduceMotion?: boolean;
  /** Анимация линий связей на доске ежедневника (движение штрихов от источника к цели) */
  boardLinkAnimationsEnabled?: boolean;
  /** Облегчённая доска: меньше теней/анимаций, ниже нагрузка на слабых устройствах */
  boardSimplifiedMode?: boolean;
  /** В новостях показывать только статьи с тикерами из портфеля и избранного */
  newsOnlyPortfolioWatchlist?: boolean;
  /** ИИ-ассистент: не выполнять сделки, лимитки и ценовые алерты из чата (только текст и советы) */
  advisorAdviceOnly?: boolean;
  /** ИИ-ассистент: блок «симулятор / откуда данные» в конце ответа dry-run и короткий дисклеймер у API */
  advisorShowEducationalFooters?: boolean;
  /** ИИ-тренер: подмешивать в запрос короткий фрагмент последней заметки ежедневника */
  advisorAttachJournalCoach?: boolean;
  /** Soft UI: мягкие или контрастные тени */
  softUiIntensity?: SoftUiIntensity;
  /** Soft UI: облегчённые тени (производительность) */
  softUiLite?: boolean;
  /** Карточка «Поделиться» в профиле: пресет и элементы */
  profileShareCard?: Partial<ProfileShareCardSettings>;
  /** Скрывать суммы на главной портфеля (капитал, позиции, кошельки) */
  portfolioBalanceHidden?: boolean;
  /** Стиль нижнего таббара мессенджера */
  messengerTabBarStyle?: MessengerTabBarStyle;
  /** Непрозрачность фона таббара мессенджера (альфа 0.35…0.98) */
  messengerTabBarBgAlpha?: number;
  /** Сила тени таббара мессенджера (0…1) */
  messengerTabBarShadow?: number;
  /** Скругление капсулы таббара мессенджера (стиль «Капсула») */
  messengerTabBarRadius?: number;
};

type Persisted = PrefsPersistedShape;

function simpleHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
  return `h${h >>> 0}`;
}

type Ctx = {
  onboardingDone: boolean;
  completeOnboarding: () => void;
  pinHash: string | null;
  setPin: (pin: string) => void;
  clearPin: () => void;
  verifyPin: (pin: string) => boolean;
  savingsGoalRub: number | null;
  setSavingsGoalRub: (n: number | null) => void;
  dailyLimitRub: number | null;
  monthlyLimitRub: number | null;
  setDailyLimitRub: (n: number | null) => void;
  setMonthlyLimitRub: (n: number | null) => void;
  templates: PaymentTemplate[];
  addTemplate: (t: Omit<PaymentTemplate, 'id'>) => void;
  removeTemplate: (id: string) => void;
  fontScale: number;
  setFontScale: (n: number) => void;
  /** Окно для ▲▼ котировок: 1 мин … 1 день */
  quoteChangeIntervalMinutes: QuoteChangeIntervalMinutes;
  setQuoteChangeIntervalMinutes: (m: QuoteChangeIntervalMinutes) => void;
  /** ₽ — всё в рублях по курсу ЦБ; $ — эквивалент в долларах */
  portfolioDisplayCurrency: DisplayCurrency;
  setPortfolioDisplayCurrency: (c: DisplayCurrency) => void;
  /** Отладка: принудительные очки рейтинга (null = авторасчёт) */
  ratingScoreOverride: number | null;
  setRatingScoreOverride: (n: number | null) => void;
  /** Целевая доля рисковых активов в капитале, % (null = не задано) */
  portfolioTargetEquityPct: number | null;
  setPortfolioTargetEquityPct: (n: number | null) => void;
  /** Мин. доля кэша в капитале, % */
  portfolioTargetCashMinPct: number | null;
  setPortfolioTargetCashMinPct: (n: number | null) => void;
  /** Восстановить настройки из объекта бэкапа (частично) */
  applyPrefsImport: (raw: unknown) => void;
  /** Глобально: показывать подсказки при работе с разделами (при каждом заходе, пока не закроете) */
  hintsEnabled: boolean;
  setHintsEnabled: (v: boolean) => void;
  analyticsInitialPage: 0 | 1 | 2;
  setAnalyticsInitialPage: (p: 0 | 1 | 2) => void;
  reduceMotion: boolean;
  setReduceMotion: (v: boolean) => void;
  /** Линии связей на доске: бегущие штрихи (можно выключить для экономии батареи) */
  boardLinkAnimationsEnabled: boolean;
  setBoardLinkAnimationsEnabled: (v: boolean) => void;
  /** Облегчённый режим доски ежедневника */
  boardSimplifiedMode: boolean;
  setBoardSimplifiedMode: (v: boolean) => void;
  newsOnlyPortfolioWatchlist: boolean;
  setNewsOnlyPortfolioWatchlist: (v: boolean) => void;
  advisorAdviceOnly: boolean;
  setAdvisorAdviceOnly: (v: boolean) => void;
  advisorShowEducationalFooters: boolean;
  setAdvisorShowEducationalFooters: (v: boolean) => void;
  advisorAttachJournalCoach: boolean;
  setAdvisorAttachJournalCoach: (v: boolean) => void;
  softUiIntensity: SoftUiIntensity;
  setSoftUiIntensity: (v: SoftUiIntensity) => void;
  softUiLite: boolean;
  setSoftUiLite: (v: boolean) => void;
  profileShareCard: ProfileShareCardSettings;
  setProfileShareCard: (patch: Partial<ProfileShareCardSettings>) => void;
  /** Скрытие сумм на экране портфеля (запоминается локально) */
  portfolioBalanceHidden: boolean;
  setPortfolioBalanceHidden: (v: boolean) => void;
  messengerTabBarStyle: MessengerTabBarStyle;
  setMessengerTabBarStyle: (v: MessengerTabBarStyle) => void;
  messengerTabBarBgAlpha: number;
  setMessengerTabBarBgAlpha: (v: number) => void;
  messengerTabBarShadow: number;
  setMessengerTabBarShadow: (v: number) => void;
  messengerTabBarRadius: number;
  setMessengerTabBarRadius: (v: number) => void;
};

const PrefsCtx = createContext<Ctx | null>(null);

export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [pinHash, setPinHashState] = useState<string | null>(null);
  const [savingsGoalRub, setSavingsGoalRubState] = useState<number | null>(null);
  const [dailyLimitRub, setDailyLimitRubState] = useState<number | null>(null);
  const [monthlyLimitRub, setMonthlyLimitRubState] = useState<number | null>(null);
  const [templates, setTemplates] = useState<PaymentTemplate[]>([]);
  const [fontScale, setFontScaleState] = useState(1);
  const [quoteChangeIntervalMinutes, setQuoteChangeIntervalMinutesState] =
    useState<QuoteChangeIntervalMinutes>(DEFAULT_QUOTE_INTERVAL);
  const [portfolioDisplayCurrency, setPortfolioDisplayCurrencyState] = useState<DisplayCurrency>('RUB');
  const [ratingScoreOverride, setRatingScoreOverrideState] = useState<number | null>(null);
  const [portfolioTargetEquityPct, setPortfolioTargetEquityPctState] = useState<number | null>(null);
  const [portfolioTargetCashMinPct, setPortfolioTargetCashMinPctState] = useState<number | null>(null);
  const [hintsEnabled, setHintsEnabledState] = useState(true);
  const [analyticsInitialPage, setAnalyticsInitialPageState] = useState<0 | 1 | 2>(0);
  const [reduceMotion, setReduceMotionState] = useState(false);
  const [boardLinkAnimationsEnabled, setBoardLinkAnimationsEnabledState] = useState(true);
  const [boardSimplifiedMode, setBoardSimplifiedModeState] = useState(false);
  const [newsOnlyPortfolioWatchlist, setNewsOnlyPortfolioWatchlistState] = useState(false);
  const [advisorAdviceOnly, setAdvisorAdviceOnlyState] = useState(false);
  const [advisorShowEducationalFooters, setAdvisorShowEducationalFootersState] = useState(true);
  const [advisorAttachJournalCoach, setAdvisorAttachJournalCoachState] = useState(false);
  const [softUiIntensity, setSoftUiIntensityState] = useState<SoftUiIntensity>('soft');
  const [softUiLite, setSoftUiLiteState] = useState(false);
  const [profileShareCard, setProfileShareCardState] = useState<ProfileShareCardSettings>(() => ({
    ...DEFAULT_PROFILE_SHARE_CARD_SETTINGS,
  }));
  const [portfolioBalanceHidden, setPortfolioBalanceHiddenState] = useState(false);
  const [messengerTabBarStyle, setMessengerTabBarStyleState] = useState<MessengerTabBarStyle>(
    MESSENGER_TAB_BAR_DEFAULTS.style
  );
  const [messengerTabBarBgAlpha, setMessengerTabBarBgAlphaState] = useState(
    MESSENGER_TAB_BAR_DEFAULTS.bgAlpha
  );
  const [messengerTabBarShadow, setMessengerTabBarShadowState] = useState(
    MESSENGER_TAB_BAR_DEFAULTS.shadow
  );
  const [messengerTabBarRadius, setMessengerTabBarRadiusState] = useState(
    MESSENGER_TAB_BAR_DEFAULTS.radius
  );

  const hydrate = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (!raw) return;
      const p = JSON.parse(raw) as Persisted;
      if (typeof p.onboardingDone === 'boolean') setOnboardingDone(p.onboardingDone);
      if (p.pinHash !== undefined) setPinHashState(p.pinHash);
      if (p.savingsGoalRub !== undefined) setSavingsGoalRubState(p.savingsGoalRub);
      if (p.dailyLimitRub !== undefined) setDailyLimitRubState(p.dailyLimitRub);
      if (p.monthlyLimitRub !== undefined) setMonthlyLimitRubState(p.monthlyLimitRub);
      if (Array.isArray(p.templates)) setTemplates(p.templates);
      if (typeof p.fontScale === 'number' && p.fontScale >= 0.9 && p.fontScale <= 1.4) setFontScaleState(p.fontScale);
      if (p.quoteChangeIntervalMinutes !== undefined) {
        setQuoteChangeIntervalMinutesState(parseQuoteInterval(p.quoteChangeIntervalMinutes));
      }
      if (p.portfolioDisplayCurrency === 'RUB' || p.portfolioDisplayCurrency === 'USD') {
        setPortfolioDisplayCurrencyState(p.portfolioDisplayCurrency);
      }
      if (p.ratingScoreOverride === null || typeof p.ratingScoreOverride === 'number') {
        setRatingScoreOverrideState(p.ratingScoreOverride);
      }
      if (p.portfolioTargetEquityPct === null || (typeof p.portfolioTargetEquityPct === 'number' && p.portfolioTargetEquityPct >= 0 && p.portfolioTargetEquityPct <= 100)) {
        setPortfolioTargetEquityPctState(p.portfolioTargetEquityPct ?? null);
      }
      if (p.portfolioTargetCashMinPct === null || (typeof p.portfolioTargetCashMinPct === 'number' && p.portfolioTargetCashMinPct >= 0 && p.portfolioTargetCashMinPct <= 100)) {
        setPortfolioTargetCashMinPctState(p.portfolioTargetCashMinPct ?? null);
      }
      if (typeof p.hintsEnabled === 'boolean') setHintsEnabledState(p.hintsEnabled);
      if (p.analyticsInitialPage === 0 || p.analyticsInitialPage === 1 || p.analyticsInitialPage === 2) {
        setAnalyticsInitialPageState(p.analyticsInitialPage);
      }
      if (typeof p.reduceMotion === 'boolean') setReduceMotionState(p.reduceMotion);
      if (typeof p.boardLinkAnimationsEnabled === 'boolean') {
        setBoardLinkAnimationsEnabledState(p.boardLinkAnimationsEnabled);
      }
      if (typeof p.boardSimplifiedMode === 'boolean') {
        setBoardSimplifiedModeState(p.boardSimplifiedMode);
      }
      if (typeof p.newsOnlyPortfolioWatchlist === 'boolean') {
        setNewsOnlyPortfolioWatchlistState(p.newsOnlyPortfolioWatchlist);
      }
      if (typeof p.advisorAdviceOnly === 'boolean') setAdvisorAdviceOnlyState(p.advisorAdviceOnly);
      if (typeof p.advisorShowEducationalFooters === 'boolean') {
        setAdvisorShowEducationalFootersState(p.advisorShowEducationalFooters);
      }
      if (typeof p.advisorAttachJournalCoach === 'boolean') {
        setAdvisorAttachJournalCoachState(p.advisorAttachJournalCoach);
      }
      if (p.softUiIntensity === 'soft' || p.softUiIntensity === 'strong') {
        setSoftUiIntensityState(p.softUiIntensity);
      }
      if (typeof p.softUiLite === 'boolean') {
        setSoftUiLiteState(p.softUiLite);
      } else {
        const { width } = Dimensions.get('window');
        if (Platform.OS === 'android' && width < 392) setSoftUiLiteState(true);
      }
      if (p.profileShareCard !== undefined && p.profileShareCard !== null) {
        setProfileShareCardState(
          mergeProfileShareCardSettings(
            DEFAULT_PROFILE_SHARE_CARD_SETTINGS,
            normalizeProfileShareCardPatch(p.profileShareCard)
          )
        );
      }
      if (typeof p.portfolioBalanceHidden === 'boolean') {
        setPortfolioBalanceHiddenState(p.portfolioBalanceHidden);
      }
      if (p.messengerTabBarStyle === 'floating' || p.messengerTabBarStyle === 'classic') {
        setMessengerTabBarStyleState(p.messengerTabBarStyle);
      }
      if (typeof p.messengerTabBarBgAlpha === 'number') {
        setMessengerTabBarBgAlphaState(clampMessengerTabBarBgAlpha(p.messengerTabBarBgAlpha));
      }
      if (typeof p.messengerTabBarShadow === 'number') {
        setMessengerTabBarShadowState(clampMessengerTabBarShadow(p.messengerTabBarShadow));
      }
      if (typeof p.messengerTabBarRadius === 'number') {
        setMessengerTabBarRadiusState(clampMessengerTabBarRadius(p.messengerTabBarRadius));
      }
    } catch {
      /* ignore */
    }
  }, []);

  /** Первый запуск без файла prefs: эвристика «лёгкие тени» на узких Android. */
  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (raw) return;
        const { width } = Dimensions.get('window');
        if (Platform.OS === 'android' && width < 392) setSoftUiLiteState(true);
      } catch {
        /* ignore */
      }
    })();
  }, []);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const persist = useCallback(async () => {
    const payload: Persisted = {
      onboardingDone,
      pinHash,
      savingsGoalRub,
      dailyLimitRub,
      monthlyLimitRub,
      templates,
      fontScale,
      quoteChangeIntervalMinutes,
      portfolioDisplayCurrency,
      ratingScoreOverride,
      portfolioTargetEquityPct,
      portfolioTargetCashMinPct,
      hintsEnabled,
      analyticsInitialPage,
      reduceMotion,
      boardLinkAnimationsEnabled,
      boardSimplifiedMode,
      newsOnlyPortfolioWatchlist,
      advisorAdviceOnly,
      advisorShowEducationalFooters,
      advisorAttachJournalCoach,
      softUiIntensity,
      softUiLite,
      profileShareCard,
      portfolioBalanceHidden,
      messengerTabBarStyle,
      messengerTabBarBgAlpha,
      messengerTabBarShadow,
      messengerTabBarRadius,
    };
    await AsyncStorage.setItem(KEY, JSON.stringify(payload));
  }, [
    onboardingDone,
    pinHash,
    savingsGoalRub,
    dailyLimitRub,
    monthlyLimitRub,
    templates,
    fontScale,
    quoteChangeIntervalMinutes,
    portfolioDisplayCurrency,
    ratingScoreOverride,
    portfolioTargetEquityPct,
    portfolioTargetCashMinPct,
    hintsEnabled,
    analyticsInitialPage,
    reduceMotion,
    boardLinkAnimationsEnabled,
    boardSimplifiedMode,
    newsOnlyPortfolioWatchlist,
      advisorAdviceOnly,
      advisorShowEducationalFooters,
      advisorAttachJournalCoach,
      softUiIntensity,
      softUiLite,
      profileShareCard,
      portfolioBalanceHidden,
      messengerTabBarStyle,
      messengerTabBarBgAlpha,
      messengerTabBarShadow,
      messengerTabBarRadius,
  ]);

  useEffect(() => {
    void persist();
  }, [persist]);

  const completeOnboarding = useCallback(() => setOnboardingDone(true), []);

  const setPin = useCallback((pin: string) => {
    if (pin.length < 4) return;
    setPinHashState(simpleHash(pin));
  }, []);

  const clearPin = useCallback(() => setPinHashState(null), []);

  const verifyPin = useCallback(
    (pin: string) => {
      if (!pinHash) return true;
      return simpleHash(pin) === pinHash;
    },
    [pinHash]
  );

  const setSavingsGoalRub = useCallback((n: number | null) => setSavingsGoalRubState(n), []);

  const setDailyLimitRub = useCallback((n: number | null) => setDailyLimitRubState(n), []);
  const setMonthlyLimitRub = useCallback((n: number | null) => setMonthlyLimitRubState(n), []);

  const addTemplate = useCallback((t: Omit<PaymentTemplate, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setTemplates((prev) => [...prev, { ...t, id }]);
  }, []);

  const removeTemplate = useCallback((id: string) => {
    setTemplates((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const setFontScale = useCallback((n: number) => {
    setFontScaleState(Math.min(1.4, Math.max(0.9, n)));
  }, []);

  const setQuoteChangeIntervalMinutes = useCallback((m: QuoteChangeIntervalMinutes) => {
    setQuoteChangeIntervalMinutesState(m);
  }, []);

  const setPortfolioDisplayCurrency = useCallback((c: DisplayCurrency) => {
    setPortfolioDisplayCurrencyState(c);
  }, []);
  const setRatingScoreOverride = useCallback((n: number | null) => {
    if (n == null) {
      setRatingScoreOverrideState(null);
      return;
    }
    if (!Number.isFinite(n)) return;
    setRatingScoreOverrideState(Math.max(0, Math.round(n)));
  }, []);

  const setPortfolioTargetEquityPct = useCallback((n: number | null) => {
    if (n == null) {
      setPortfolioTargetEquityPctState(null);
      return;
    }
    if (!Number.isFinite(n)) return;
    setPortfolioTargetEquityPctState(Math.min(100, Math.max(0, Math.round(n * 10) / 10)));
  }, []);

  const setPortfolioTargetCashMinPct = useCallback((n: number | null) => {
    if (n == null) {
      setPortfolioTargetCashMinPctState(null);
      return;
    }
    if (!Number.isFinite(n)) return;
    setPortfolioTargetCashMinPctState(Math.min(100, Math.max(0, Math.round(n * 10) / 10)));
  }, []);

  const applyPrefsImport = useCallback((raw: unknown) => {
    if (!raw || typeof raw !== 'object') return;
    const p = raw as Persisted;
    if (typeof p.onboardingDone === 'boolean') setOnboardingDone(p.onboardingDone);
    if (p.pinHash !== undefined) setPinHashState(p.pinHash);
    if (p.savingsGoalRub !== undefined) setSavingsGoalRubState(p.savingsGoalRub);
    if (p.dailyLimitRub !== undefined) setDailyLimitRubState(p.dailyLimitRub);
    if (p.monthlyLimitRub !== undefined) setMonthlyLimitRubState(p.monthlyLimitRub);
    if (Array.isArray(p.templates)) setTemplates(p.templates);
    if (typeof p.fontScale === 'number' && p.fontScale >= 0.9 && p.fontScale <= 1.4) setFontScaleState(p.fontScale);
    if (p.quoteChangeIntervalMinutes !== undefined) {
      setQuoteChangeIntervalMinutesState(parseQuoteInterval(p.quoteChangeIntervalMinutes));
    }
    if (p.portfolioDisplayCurrency === 'RUB' || p.portfolioDisplayCurrency === 'USD') {
      setPortfolioDisplayCurrencyState(p.portfolioDisplayCurrency);
    }
    if (p.ratingScoreOverride === null || typeof p.ratingScoreOverride === 'number') {
      setRatingScoreOverrideState(p.ratingScoreOverride);
    }
    if (p.portfolioTargetEquityPct === null || (typeof p.portfolioTargetEquityPct === 'number' && p.portfolioTargetEquityPct >= 0 && p.portfolioTargetEquityPct <= 100)) {
      setPortfolioTargetEquityPctState(p.portfolioTargetEquityPct ?? null);
    }
    if (p.portfolioTargetCashMinPct === null || (typeof p.portfolioTargetCashMinPct === 'number' && p.portfolioTargetCashMinPct >= 0 && p.portfolioTargetCashMinPct <= 100)) {
      setPortfolioTargetCashMinPctState(p.portfolioTargetCashMinPct ?? null);
    }
    if (typeof p.hintsEnabled === 'boolean') setHintsEnabledState(p.hintsEnabled);
    if (p.analyticsInitialPage === 0 || p.analyticsInitialPage === 1 || p.analyticsInitialPage === 2) {
      setAnalyticsInitialPageState(p.analyticsInitialPage);
    }
    if (typeof p.reduceMotion === 'boolean') setReduceMotionState(p.reduceMotion);
    if (typeof p.boardLinkAnimationsEnabled === 'boolean') {
      setBoardLinkAnimationsEnabledState(p.boardLinkAnimationsEnabled);
    }
    if (typeof p.boardSimplifiedMode === 'boolean') {
      setBoardSimplifiedModeState(p.boardSimplifiedMode);
    }
    if (typeof p.newsOnlyPortfolioWatchlist === 'boolean') {
      setNewsOnlyPortfolioWatchlistState(p.newsOnlyPortfolioWatchlist);
    }
    if (typeof p.advisorAdviceOnly === 'boolean') setAdvisorAdviceOnlyState(p.advisorAdviceOnly);
    if (typeof p.advisorShowEducationalFooters === 'boolean') {
      setAdvisorShowEducationalFootersState(p.advisorShowEducationalFooters);
    }
    if (typeof p.advisorAttachJournalCoach === 'boolean') {
      setAdvisorAttachJournalCoachState(p.advisorAttachJournalCoach);
    }
    if (p.softUiIntensity === 'soft' || p.softUiIntensity === 'strong') {
      setSoftUiIntensityState(p.softUiIntensity);
    }
    if (typeof p.softUiLite === 'boolean') {
      setSoftUiLiteState(p.softUiLite);
    } else {
      const { width } = Dimensions.get('window');
      if (Platform.OS === 'android' && width < 392) setSoftUiLiteState(true);
    }
    if (p.profileShareCard !== undefined && p.profileShareCard !== null) {
      setProfileShareCardState(
        mergeProfileShareCardSettings(
          DEFAULT_PROFILE_SHARE_CARD_SETTINGS,
          normalizeProfileShareCardPatch(p.profileShareCard)
        )
      );
    }
    if (typeof p.portfolioBalanceHidden === 'boolean') {
      setPortfolioBalanceHiddenState(p.portfolioBalanceHidden);
    }
    if (p.messengerTabBarStyle === 'floating' || p.messengerTabBarStyle === 'classic') {
      setMessengerTabBarStyleState(p.messengerTabBarStyle);
    }
    if (typeof p.messengerTabBarBgAlpha === 'number') {
      setMessengerTabBarBgAlphaState(clampMessengerTabBarBgAlpha(p.messengerTabBarBgAlpha));
    }
    if (typeof p.messengerTabBarShadow === 'number') {
      setMessengerTabBarShadowState(clampMessengerTabBarShadow(p.messengerTabBarShadow));
    }
    if (typeof p.messengerTabBarRadius === 'number') {
      setMessengerTabBarRadiusState(clampMessengerTabBarRadius(p.messengerTabBarRadius));
    }
  }, []);

  const setHintsEnabled = useCallback((v: boolean) => {
    setHintsEnabledState(v);
  }, []);

  const setAnalyticsInitialPage = useCallback((p: 0 | 1 | 2) => {
    setAnalyticsInitialPageState(p);
  }, []);

  const setReduceMotion = useCallback((v: boolean) => {
    setReduceMotionState(v);
  }, []);

  const setBoardLinkAnimationsEnabled = useCallback((v: boolean) => {
    setBoardLinkAnimationsEnabledState(v);
  }, []);

  const setBoardSimplifiedMode = useCallback((v: boolean) => {
    setBoardSimplifiedModeState(v);
  }, []);

  const setNewsOnlyPortfolioWatchlist = useCallback((v: boolean) => {
    setNewsOnlyPortfolioWatchlistState(v);
  }, []);

  const setAdvisorAdviceOnly = useCallback((v: boolean) => {
    setAdvisorAdviceOnlyState(v);
  }, []);

  const setAdvisorShowEducationalFooters = useCallback((v: boolean) => {
    setAdvisorShowEducationalFootersState(v);
  }, []);

  const setAdvisorAttachJournalCoach = useCallback((v: boolean) => {
    setAdvisorAttachJournalCoachState(v);
  }, []);

  const setSoftUiIntensity = useCallback((v: SoftUiIntensity) => {
    setSoftUiIntensityState(v);
  }, []);

  const setSoftUiLite = useCallback((v: boolean) => {
    setSoftUiLiteState(v);
  }, []);

  const setProfileShareCard = useCallback((patch: Partial<ProfileShareCardSettings>) => {
    setProfileShareCardState((prev) => ({ ...prev, ...patch }));
  }, []);

  const setPortfolioBalanceHidden = useCallback((v: boolean) => {
    setPortfolioBalanceHiddenState(v);
  }, []);

  const setMessengerTabBarStyle = useCallback((v: MessengerTabBarStyle) => {
    setMessengerTabBarStyleState(v === 'classic' ? 'classic' : 'floating');
  }, []);

  const setMessengerTabBarBgAlpha = useCallback((v: number) => {
    setMessengerTabBarBgAlphaState(clampMessengerTabBarBgAlpha(v));
  }, []);

  const setMessengerTabBarShadow = useCallback((v: number) => {
    setMessengerTabBarShadowState(clampMessengerTabBarShadow(v));
  }, []);

  const setMessengerTabBarRadius = useCallback((v: number) => {
    setMessengerTabBarRadiusState(clampMessengerTabBarRadius(v));
  }, []);

  const value = useMemo(
    () => ({
      onboardingDone,
      completeOnboarding,
      pinHash,
      setPin,
      clearPin,
      verifyPin,
      savingsGoalRub,
      setSavingsGoalRub,
      dailyLimitRub,
      monthlyLimitRub,
      setDailyLimitRub,
      setMonthlyLimitRub,
      templates,
      addTemplate,
      removeTemplate,
      fontScale,
      setFontScale,
      quoteChangeIntervalMinutes,
      setQuoteChangeIntervalMinutes,
      portfolioDisplayCurrency,
      setPortfolioDisplayCurrency,
      ratingScoreOverride,
      setRatingScoreOverride,
      portfolioTargetEquityPct,
      setPortfolioTargetEquityPct,
      portfolioTargetCashMinPct,
      setPortfolioTargetCashMinPct,
      applyPrefsImport,
      hintsEnabled,
      setHintsEnabled,
      analyticsInitialPage,
      setAnalyticsInitialPage,
      reduceMotion,
      setReduceMotion,
      boardLinkAnimationsEnabled,
      setBoardLinkAnimationsEnabled,
      boardSimplifiedMode,
      setBoardSimplifiedMode,
      newsOnlyPortfolioWatchlist,
      setNewsOnlyPortfolioWatchlist,
      advisorAdviceOnly,
      setAdvisorAdviceOnly,
      advisorShowEducationalFooters,
      setAdvisorShowEducationalFooters,
      advisorAttachJournalCoach,
      setAdvisorAttachJournalCoach,
      softUiIntensity,
      setSoftUiIntensity,
      softUiLite,
      setSoftUiLite,
      profileShareCard,
      setProfileShareCard,
      portfolioBalanceHidden,
      setPortfolioBalanceHidden,
      messengerTabBarStyle,
      setMessengerTabBarStyle,
      messengerTabBarBgAlpha,
      setMessengerTabBarBgAlpha,
      messengerTabBarShadow,
      setMessengerTabBarShadow,
      messengerTabBarRadius,
      setMessengerTabBarRadius,
    }),
    [
      onboardingDone,
      completeOnboarding,
      pinHash,
      setPin,
      clearPin,
      verifyPin,
      savingsGoalRub,
      setSavingsGoalRub,
      dailyLimitRub,
      monthlyLimitRub,
      setDailyLimitRub,
      setMonthlyLimitRub,
      templates,
      addTemplate,
      removeTemplate,
      fontScale,
      setFontScale,
      quoteChangeIntervalMinutes,
      setQuoteChangeIntervalMinutes,
      portfolioDisplayCurrency,
      setPortfolioDisplayCurrency,
      ratingScoreOverride,
      setRatingScoreOverride,
      portfolioTargetEquityPct,
      setPortfolioTargetEquityPct,
      portfolioTargetCashMinPct,
      setPortfolioTargetCashMinPct,
      applyPrefsImport,
      hintsEnabled,
      setHintsEnabled,
      analyticsInitialPage,
      setAnalyticsInitialPage,
      reduceMotion,
      setReduceMotion,
      boardLinkAnimationsEnabled,
      setBoardLinkAnimationsEnabled,
      boardSimplifiedMode,
      setBoardSimplifiedMode,
      newsOnlyPortfolioWatchlist,
      setNewsOnlyPortfolioWatchlist,
      advisorAdviceOnly,
      setAdvisorAdviceOnly,
      advisorShowEducationalFooters,
      setAdvisorShowEducationalFooters,
      advisorAttachJournalCoach,
      setAdvisorAttachJournalCoach,
      softUiIntensity,
      setSoftUiIntensity,
      softUiLite,
      setSoftUiLite,
      profileShareCard,
      setProfileShareCard,
      portfolioBalanceHidden,
      setPortfolioBalanceHidden,
      messengerTabBarStyle,
      setMessengerTabBarStyle,
      messengerTabBarBgAlpha,
      setMessengerTabBarBgAlpha,
      messengerTabBarShadow,
      setMessengerTabBarShadow,
      messengerTabBarRadius,
      setMessengerTabBarRadius,
    ]
  );

  return <PrefsCtx.Provider value={value}>{children}</PrefsCtx.Provider>;
}

export function usePrefs(): Ctx {
  const c = useContext(PrefsCtx);
  if (!c) throw new Error('usePrefs outside provider');
  return c;
}
