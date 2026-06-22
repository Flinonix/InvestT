import type { AchievementDef } from './profileAchievements';
import { isTitleUnlocked, PROFILE_TITLE_OPTIONS, titleOptionById, type ProfileTitleOption } from './profileProfileExtras';

export type RankVisual = {
  bg: string;
  border: string;
  text: string;
  icon: string;
  progress: string;
  glow: string;
};

/**
 * Пороги ранга по сумме baseUserScore (капитал + сделки + диверсификация + накопления, макс. 1050).
 * S+ раньше был 950, но при одном открытом счёте накоплений потолок 500+220+180+30 = 930 — выше S не подняться.
 */
export const RANK_SCORE_S = 900;
export const RANK_SCORE_S_PLUS = 930;
export const RANK_SCORE_S_PLUS2 = 1000;
export const RANK_SCORE_S_PLUS3 = 1050;

/** Сколько медалей можно закрепить в профиле (0 до ранга C). На S+++ — 4 слота. */
export function getMaxPinnedMedalsForUserScore(userScore: number): number {
  if (userScore < 340) return 0;
  if (userScore < 700) return 1;
  if (userScore < RANK_SCORE_S) return 2;
  if (userScore < RANK_SCORE_S_PLUS3) return 3;
  return 4;
}

export function computeRatingLevel(userScore: number): string {
  if (userScore >= RANK_SCORE_S_PLUS3) return 'S+++';
  if (userScore >= RANK_SCORE_S_PLUS2) return 'S++';
  if (userScore >= RANK_SCORE_S_PLUS) return 'S+';
  if (userScore >= RANK_SCORE_S) return 'S';
  if (userScore >= 700) return 'A';
  if (userScore >= 520) return 'B';
  if (userScore >= 340) return 'C';
  if (userScore >= 180) return 'D';
  return 'E';
}

export function getRankVisual(ratingLevel: string): RankVisual {
  switch (ratingLevel) {
    case 'S+++':
      return { bg: '#FFF2B0', border: '#F5C451', text: '#5A3A00', icon: '#A15A00', progress: '#F5C451', glow: '#FFE58F' };
    case 'S++':
      return { bg: '#C6F6FF', border: '#44C2E2', text: '#0B3550', icon: '#0D4C7A', progress: '#44C2E2', glow: '#9FEAFF' };
    case 'S+':
      return { bg: '#FFD7FB', border: '#E77BE2', text: '#4C0B4A', icon: '#73106F', progress: '#E77BE2', glow: '#FFB8F8' };
    case 'S':
      return { bg: '#FFDFA8', border: '#E3A13C', text: '#4A2C00', icon: '#7A4B00', progress: '#E3A13C', glow: '#FFD08A' };
    case 'A':
      return { bg: '#F7E08C', border: '#D2A72C', text: '#3F2A00', icon: '#7A4B00', progress: '#D2A72C', glow: '#F7E08C' };
    case 'B':
      return { bg: '#DCD2FF', border: '#9B87F5', text: '#2B1E62', icon: '#4C379A', progress: '#9B87F5', glow: '#DCD2FF' };
    case 'C':
      return { bg: '#CCE7FF', border: '#68A8E8', text: '#163B66', icon: '#2B5E91', progress: '#68A8E8', glow: '#CCE7FF' };
    case 'D':
      return { bg: '#D6F8E2', border: '#5DBB7A', text: '#15472B', icon: '#1E6A3C', progress: '#5DBB7A', glow: '#D6F8E2' };
    default:
      return { bg: '#E8E8E8', border: '#B2B2B2', text: '#373737', icon: '#505050', progress: '#909090', glow: '#E8E8E8' };
  }
}

/** Титулы за достижения (дополнительно к очковым). */
export const ACHIEVEMENT_TITLE_OPTIONS: { id: string; label: string; achievementId: string }[] = [
  { id: 'ach_first_buy', label: 'Дебют', achievementId: 'first_buy' },
  { id: 'ach_first_dep', label: 'Зачёт', achievementId: 'first_deposit' },
  { id: 'ach_invest_100k', label: 'Сотник', achievementId: 'invest_100k' },
  { id: 'ach_topup', label: 'Поток', achievementId: 'topup_100k' },
  { id: 'ach_trades50', label: 'Спринтер', achievementId: 'trades_50' },
  { id: 'ach_trades100', label: 'Стометровка', achievementId: 'trades_100' },
  { id: 'ach_rating_b', label: 'В ритме', achievementId: 'rating_b' },
  { id: 'ach_rating_a', label: 'Мастер', achievementId: 'rating_a' },
  { id: 'ach_rating_s', label: 'S-класс', achievementId: 'rating_s' },
  { id: 'ach_rating_s_plus', label: 'СверхS', achievementId: 'rating_s_plus' },
  { id: 'ach_rating_s_plus2', label: 'Абсолют', achievementId: 'rating_s_plus2' },
  { id: 'ach_rating_s_plus3', label: 'Вне шкалы', achievementId: 'rating_s_plus3' },
  { id: 'ach_div', label: 'Диверс', achievementId: 'diversified' },
  { id: 'ach_3mkt', label: 'Триада', achievementId: 'three_markets' },
  { id: 'ach_4mkt', label: 'Кругосвет', achievementId: 'four_markets' },
  { id: 'ach_hold10', label: 'Портфельщик', achievementId: 'holdings_10' },
  { id: 'ach_e500k', label: 'Полмиллионник', achievementId: 'equity_500k' },
  { id: 'ach_e5m', label: 'Пятёрка', achievementId: 'equity_5m' },
  { id: 'ach_moex10', label: 'Зал MOEX', achievementId: 'moex_regular' },
  { id: 'ach_bonds', label: 'Облигационер', achievementId: 'bonds_first' },
  { id: 'ach_fut', label: 'Фьючерсист', achievementId: 'futures_first' },
  { id: 'ach_funds', label: 'Фондовик', achievementId: 'funds_first' },
  { id: 'ach_glob', label: 'Глобал', achievementId: 'global_first' },
  { id: 'ach_metals', label: 'Металл', achievementId: 'metals_first' },
  { id: 'ach_dividend', label: 'Дивиденд', achievementId: 'dividend_flow' },
  { id: 'ach_fx', label: 'Конвертер', achievementId: 'fx_converter' },
  { id: 'ach_withdraw', label: 'Вывод', achievementId: 'withdraw_done' },
  { id: 'ach_comm', label: 'Комиссионер', achievementId: 'commission_club' },
  { id: 'ach_saver', label: 'Копитель', achievementId: 'saver' },
  { id: 'ach_verified', label: 'Проверен', achievementId: 'identity_verified' },
  { id: 'ach_photo', label: 'В кадре', achievementId: 'profile_photo' },
  { id: 'ach_wb', label: 'Магнат', achievementId: 'warren_buffett_50m' },
];

export function achievementTitleById(id: string) {
  return ACHIEVEMENT_TITLE_OPTIONS.find((x) => x.id === id);
}

/** Русские названия достижений для подсказок к рамкам */
const ACHIEVEMENT_TITLE_RU: Record<string, string> = {
  first_buy: 'Первый шаг',
  first_deposit: 'Первое пополнение',
  first_sell: 'Фиксация',
  invest_100k: 'Сотня на бирже',
  topup_100k: 'Поток капитала',
  trades_20: 'Марафон сделок',
  trades_50: 'Полсотни сделок',
  trades_100: 'Сотня на счёте',
  rating_c: 'Уверенный старт',
  rating_b: 'В ритме рынка',
  rating_a: 'Мастер портфеля',
  rating_s: 'Легенда рейтинга',
  rating_s_plus: 'Высший пилотаж',
  rating_s_plus2: 'Абсолют',
  rating_s_plus3: 'Вне шкалы',
  diversified: 'Диверсифант',
  two_markets: 'Два рынка',
  three_markets: 'Три фронта',
  four_markets: 'Мировой портфель',
  holdings_10: 'Широкая линия',
  saver: 'Накопитель',
  savings_duo: 'Двойной запас',
  identity_verified: 'Проверенный инвестор',
  profile_photo: 'Лицо профиля',
  equity_500k: 'Полмиллиона',
  equity_1m: 'Миллион на счету',
  equity_5m: 'Пятёрка миллионов',
  night_owl: 'Ночная сессия',
  moex_regular: 'Зал MOEX',
  bonds_first: 'Доход облигаций',
  futures_first: 'Плечо и риск',
  funds_first: 'В фонды',
  global_first: 'За океаном',
  metals_first: 'Металл в портфеле',
  dividend_flow: 'Денежный поток',
  fx_converter: 'Конвертер',
  withdraw_done: 'Вывод средств',
  commission_club: 'Клуб комиссий',
  warren_buffett_50m: 'Новый Уоррен Баффет',
};

export type ProfileFrameUnlock =
  | { kind: 'always' }
  | { kind: 'score'; minScore: number }
  | { kind: 'achievement'; achievementId: string };

export type CosmeticUnlockable = {
  id: string;
  label: string;
  unlock: ProfileFrameUnlock;
};

export type ProfileFrameDef = CosmeticUnlockable & {
  /** Обводка кольца аватара */
  borderColor: string;
  borderWidth: number;
  padding: number;
  borderRadius: number;
};

/** Рамка карточки профиля (герой-блок): обводка и тень */
export type ProfileCardFrameDef = CosmeticUnlockable & {
  /** null — в экране подставляется цвет темы */
  borderColor: string | null;
  borderWidth: number;
  borderRadius: number;
  shadowColor: string | null;
  shadowOpacity: number;
  shadowRadius: number;
  elevation: number;
};

/** Фон верхней части карточки профиля (градиент + опционально сетка символов) */
export type ProfileHeroBackgroundDef = CosmeticUnlockable & {
  /** Минимум 2 цвета сверху вниз. Пустой массив = только фон темы (слой не рисуем). */
  gradient: string[];
  /** Сетка полупрозрачных иконок */
  pattern?: {
    icon: string;
    iconColor: string;
    opacity: number;
    step: number;
    size: number;
  };
  /** «Плавающие» акценты (иконки Ionicons) */
  accents?: Array<{
    icon: string;
    topPct: number;
    leftPct: number;
    size: number;
    color: string;
    glow?: string;
  }>;
  /** Тёмный градиент — в экране включается светлая типографика в шапке */
  heroTone?: 'light' | 'dark';
};

export const PROFILE_HERO_BACKGROUNDS: ProfileHeroBackgroundDef[] = [
  {
    id: 'h_default',
    label: 'Без фона',
    unlock: { kind: 'always' },
    gradient: [],
    heroTone: 'light',
  },
  {
    id: 'h_dawn',
    label: 'Рассвет',
    unlock: { kind: 'score', minScore: 340 },
    gradient: ['#E0F2FE', '#FCE7F3', '#FFFBEB'],
    heroTone: 'light',
  },
  {
    id: 'h_lagoon',
    label: 'Лагуна',
    unlock: { kind: 'score', minScore: 520 },
    gradient: ['#0E7490', '#22D3EE', '#A5F3FC'],
    heroTone: 'dark',
  },
  {
    id: 'h_ember',
    label: 'Закат',
    unlock: { kind: 'score', minScore: 700 },
    gradient: ['#7C2D12', '#EA580C', '#FDE68A'],
    heroTone: 'dark',
  },
  {
    id: 'h_gift',
    label: 'Подарок',
    unlock: { kind: 'achievement', achievementId: 'first_buy' },
    gradient: ['#4C1D95', '#7C3AED', '#C4B5FD'],
    pattern: { icon: 'gift-outline', iconColor: '#FFFFFF', opacity: 0.1, step: 26, size: 14 },
    accents: [
      { icon: 'ribbon-outline', topPct: 8, leftPct: 78, size: 28, color: '#FDE68A', glow: 'rgba(253,230,138,0.5)' },
      { icon: 'star-outline', topPct: 62, leftPct: 6, size: 24, color: '#E9D5FF', glow: 'rgba(233,213,255,0.45)' },
    ],
    heroTone: 'dark',
  },
  {
    id: 'h_seal',
    label: 'Печать доверия',
    unlock: { kind: 'achievement', achievementId: 'identity_verified' },
    gradient: ['#0C4A6E', '#0284C7', '#7DD3FC'],
    pattern: { icon: 'shield-checkmark-outline', iconColor: '#FFFFFF', opacity: 0.09, step: 28, size: 15 },
    accents: [
      { icon: 'checkmark-circle', topPct: 10, leftPct: 8, size: 26, color: '#BBF7D0', glow: 'rgba(187,247,208,0.4)' },
    ],
    heroTone: 'dark',
  },
  {
    id: 'h_constellation',
    label: 'Созвездие',
    unlock: { kind: 'score', minScore: 900 },
    gradient: ['#1E1B4B', '#4338CA', '#818CF8'],
    pattern: { icon: 'star-outline', iconColor: '#E0E7FF', opacity: 0.12, step: 24, size: 13 },
    accents: [
      { icon: 'sparkles-outline', topPct: 12, leftPct: 82, size: 30, color: '#FDE047', glow: 'rgba(253,224,71,0.45)' },
      { icon: 'planet-outline', topPct: 70, leftPct: 4, size: 26, color: '#C4B5FD', glow: 'rgba(196,181,253,0.35)' },
    ],
    heroTone: 'dark',
  },
  {
    id: 'h_meadow',
    label: 'Луг',
    unlock: { kind: 'score', minScore: 450 },
    gradient: ['#ECFCCB', '#86EFAC', '#15803D'],
    heroTone: 'light',
  },
  {
    id: 'h_obsidian',
    label: 'Обсидиан',
    unlock: { kind: 'score', minScore: 620 },
    gradient: ['#0F172A', '#334155', '#64748B'],
    pattern: { icon: 'grid-outline', iconColor: '#94A3B8', opacity: 0.08, step: 22, size: 12 },
    heroTone: 'dark',
  },
  {
    id: 'h_aurora',
    label: 'Аврора',
    unlock: { kind: 'score', minScore: 930 },
    gradient: ['#0C4A6E', '#5B21B6', '#C4B5FD', '#FDE68A'],
    pattern: { icon: 'color-filter-outline', iconColor: '#FFFFFF', opacity: 0.1, step: 26, size: 14 },
    accents: [
      { icon: 'sparkles-outline', topPct: 12, leftPct: 82, size: 28, color: '#FDE68A', glow: 'rgba(253,230,138,0.5)' },
    ],
    heroTone: 'dark',
  },
  {
    id: 'h_glacier',
    label: 'Ледник',
    unlock: { kind: 'score', minScore: 1000 },
    gradient: ['#E0F2FE', '#F0F9FF', '#BAE6FD'],
    pattern: { icon: 'snow-outline', iconColor: '#0EA5E9', opacity: 0.1, step: 26, size: 14 },
    heroTone: 'light',
  },
  {
    id: 'h_apex',
    label: 'Апекс',
    unlock: { kind: 'score', minScore: 1050 },
    gradient: ['#1C1917', '#B45309', '#FBBF24', '#FEF3C7'],
    accents: [
      { icon: 'trophy-outline', topPct: 10, leftPct: 8, size: 32, color: '#FBBF24', glow: 'rgba(251,191,36,0.55)' },
      { icon: 'ribbon-outline', topPct: 72, leftPct: 78, size: 26, color: '#FDE68A', glow: 'rgba(253,230,138,0.4)' },
    ],
    heroTone: 'dark',
  },
  {
    id: 'h_neon_grid',
    label: 'Неон',
    unlock: { kind: 'score', minScore: 780 },
    gradient: ['#111827', '#1D4ED8', '#06B6D4'],
    pattern: { icon: 'grid-outline', iconColor: '#A5F3FC', opacity: 0.12, step: 24, size: 12 },
    accents: [
      { icon: 'flash-outline', topPct: 12, leftPct: 80, size: 24, color: '#67E8F9', glow: 'rgba(103,232,249,0.45)' },
      { icon: 'radio-outline', topPct: 70, leftPct: 8, size: 22, color: '#93C5FD', glow: 'rgba(147,197,253,0.35)' },
    ],
    heroTone: 'dark',
  },
  {
    id: 'h_sakura',
    label: 'Сакура',
    unlock: { kind: 'score', minScore: 640 },
    gradient: ['#FFF1F2', '#FBCFE8', '#E9D5FF'],
    pattern: { icon: 'flower-outline', iconColor: '#DB2777', opacity: 0.08, step: 28, size: 13 },
    heroTone: 'light',
  },
  {
    id: 'h_midnight_city',
    label: 'Ночной город',
    unlock: { kind: 'achievement', achievementId: 'night_owl' },
    gradient: ['#020617', '#1E293B', '#334155'],
    pattern: { icon: 'business-outline', iconColor: '#94A3B8', opacity: 0.1, step: 24, size: 13 },
    accents: [
      { icon: 'moon-outline', topPct: 10, leftPct: 10, size: 24, color: '#BFDBFE', glow: 'rgba(191,219,254,0.35)' },
    ],
    heroTone: 'dark',
  },
  {
    id: 'h_tropic',
    label: 'Тропики',
    unlock: { kind: 'score', minScore: 560 },
    gradient: ['#064E3B', '#10B981', '#FDE68A'],
    pattern: { icon: 'leaf-outline', iconColor: '#D1FAE5', opacity: 0.1, step: 26, size: 13 },
    heroTone: 'dark',
  },
];

export const PROFILE_FRAMES: ProfileFrameDef[] = [
  {
    id: 'default',
    label: 'Классика',
    unlock: { kind: 'always' },
    borderColor: 'rgba(128,128,128,0.35)',
    borderWidth: 1,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'frost',
    label: 'Иней',
    unlock: { kind: 'score', minScore: 180 },
    borderColor: '#93C5FD',
    borderWidth: 2,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'sage',
    label: 'Шалфей',
    unlock: { kind: 'score', minScore: 340 },
    borderColor: '#5DBB7A',
    borderWidth: 2,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'ember',
    label: 'Уголь',
    unlock: { kind: 'score', minScore: 450 },
    borderColor: '#78716C',
    borderWidth: 2,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'indigo',
    label: 'Индиго',
    unlock: { kind: 'score', minScore: 520 },
    borderColor: '#6366F1',
    borderWidth: 2,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'amber',
    label: 'Янтарь',
    unlock: { kind: 'score', minScore: 700 },
    borderColor: '#F59E0B',
    borderWidth: 2,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'solar',
    label: 'Солнечная',
    unlock: { kind: 'score', minScore: 900 },
    borderColor: '#E3A13C',
    borderWidth: 3,
    padding: 4,
    borderRadius: 44,
  },
  {
    id: 'plasma',
    label: 'Плазма',
    unlock: { kind: 'score', minScore: RANK_SCORE_S_PLUS },
    borderColor: '#E879F9',
    borderWidth: 3,
    padding: 4,
    borderRadius: 44,
  },
  {
    id: 'nova',
    label: 'Нова',
    unlock: { kind: 'score', minScore: 1000 },
    borderColor: '#22D3EE',
    borderWidth: 3,
    padding: 4,
    borderRadius: 44,
  },
  {
    id: 'omega',
    label: 'Омега',
    unlock: { kind: 'score', minScore: 1050 },
    borderColor: '#FBBF24',
    borderWidth: 3,
    padding: 4,
    borderRadius: 44,
  },
  {
    id: 'debut',
    label: 'Дебют',
    unlock: { kind: 'achievement', achievementId: 'first_buy' },
    borderColor: '#A78BFA',
    borderWidth: 2,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'ton',
    label: 'Сотня',
    unlock: { kind: 'achievement', achievementId: 'invest_100k' },
    borderColor: '#C4B5FD',
    borderWidth: 2,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'stream',
    label: 'Поток',
    unlock: { kind: 'achievement', achievementId: 'topup_100k' },
    borderColor: '#67E8F9',
    borderWidth: 2,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'river',
    label: 'Речная',
    unlock: { kind: 'achievement', achievementId: 'diversified' },
    borderColor: '#34D399',
    borderWidth: 2,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'piggy',
    label: 'Копилка',
    unlock: { kind: 'achievement', achievementId: 'saver' },
    borderColor: '#F472B6',
    borderWidth: 2,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'seal',
    label: 'Печать',
    unlock: { kind: 'achievement', achievementId: 'identity_verified' },
    borderColor: '#0EA5E9',
    borderWidth: 3,
    padding: 4,
    borderRadius: 44,
  },
  {
    id: 'snapshot',
    label: 'Кадр',
    unlock: { kind: 'achievement', achievementId: 'profile_photo' },
    borderColor: '#F97316',
    borderWidth: 2,
    padding: 3,
    borderRadius: 42,
  },
  {
    id: 'nebula',
    label: 'Туманность',
    unlock: { kind: 'achievement', achievementId: 'rating_s_plus' },
    borderColor: '#E77BE2',
    borderWidth: 3,
    padding: 4,
    borderRadius: 44,
  },
  {
    id: 'aurora',
    label: 'Аврора',
    unlock: { kind: 'achievement', achievementId: 'rating_s_plus2' },
    borderColor: '#44C2E2',
    borderWidth: 3,
    padding: 4,
    borderRadius: 44,
  },
  {
    id: 'infinity',
    label: 'Бесконечность',
    unlock: { kind: 'achievement', achievementId: 'rating_s_plus3' },
    borderColor: '#F5C451',
    borderWidth: 3,
    padding: 4,
    borderRadius: 44,
  },
  {
    id: 'crown',
    label: 'Корона',
    unlock: { kind: 'achievement', achievementId: 'warren_buffett_50m' },
    borderColor: '#38BDF8',
    borderWidth: 3,
    padding: 4,
    borderRadius: 44,
  },
];

/** Рамки карточки профиля — id с префиксом c_ */
export const PROFILE_CARD_FRAMES: ProfileCardFrameDef[] = [
  {
    id: 'c_default',
    label: 'Бумага',
    unlock: { kind: 'always' },
    borderColor: null,
    borderWidth: 1,
    borderRadius: 14,
    shadowColor: null,
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  {
    id: 'c_mist',
    label: 'Туман',
    unlock: { kind: 'score', minScore: 180 },
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 16,
    shadowColor: '#93C5FD',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 3,
  },
  {
    id: 'c_moss',
    label: 'Мох',
    unlock: { kind: 'score', minScore: 340 },
    borderColor: '#86EFAC',
    borderWidth: 2,
    borderRadius: 16,
    shadowColor: '#22C55E',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  {
    id: 'c_steel',
    label: 'Сталь',
    unlock: { kind: 'score', minScore: 520 },
    borderColor: '#818CF8',
    borderWidth: 2,
    borderRadius: 16,
    shadowColor: '#6366F1',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 5,
  },
  {
    id: 'c_gold',
    label: 'Золото',
    unlock: { kind: 'score', minScore: 700 },
    borderColor: '#F59E0B',
    borderWidth: 2,
    borderRadius: 18,
    shadowColor: '#FBBF24',
    shadowOpacity: 0.4,
    shadowRadius: 14,
    elevation: 6,
  },
  {
    id: 'c_sun',
    label: 'Закат',
    unlock: { kind: 'score', minScore: 900 },
    borderColor: '#E3A13C',
    borderWidth: 2,
    borderRadius: 18,
    shadowColor: '#F59E0B',
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 8,
  },
  {
    id: 'c_aurora',
    label: 'Сияние',
    unlock: { kind: 'score', minScore: 1000 },
    borderColor: '#22D3EE',
    borderWidth: 2,
    borderRadius: 20,
    shadowColor: '#67E8F9',
    shadowOpacity: 0.5,
    shadowRadius: 18,
    elevation: 10,
  },
  {
    id: 'c_peak',
    label: 'Вершина',
    unlock: { kind: 'score', minScore: 1050 },
    borderColor: '#FBBF24',
    borderWidth: 3,
    borderRadius: 20,
    shadowColor: '#F59E0B',
    shadowOpacity: 0.55,
    shadowRadius: 20,
    elevation: 12,
  },
  {
    id: 'c_verified',
    label: 'Досье',
    unlock: { kind: 'achievement', achievementId: 'identity_verified' },
    borderColor: '#0EA5E9',
    borderWidth: 2,
    borderRadius: 16,
    shadowColor: '#38BDF8',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 6,
  },
  {
    id: 'c_portrait',
    label: 'Портрет',
    unlock: { kind: 'achievement', achievementId: 'profile_photo' },
    borderColor: '#FB923C',
    borderWidth: 2,
    borderRadius: 16,
    shadowColor: '#F97316',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 5,
  },
  {
    id: 'c_debut',
    label: 'Премьера',
    unlock: { kind: 'achievement', achievementId: 'first_buy' },
    borderColor: '#C4B5FD',
    borderWidth: 2,
    borderRadius: 16,
    shadowColor: '#A78BFA',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4,
  },
  {
    id: 'c_rainbow',
    label: 'Спектр',
    unlock: { kind: 'achievement', achievementId: 'diversified' },
    borderColor: '#34D399',
    borderWidth: 2,
    borderRadius: 16,
    shadowColor: '#10B981',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 5,
  },
  {
    id: 'c_vault',
    label: 'Сейф',
    unlock: { kind: 'achievement', achievementId: 'saver' },
    borderColor: '#F472B6',
    borderWidth: 2,
    borderRadius: 16,
    shadowColor: '#EC4899',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 5,
  },
  {
    id: 'c_nebula',
    label: 'Туманность+',
    unlock: { kind: 'achievement', achievementId: 'rating_s_plus' },
    borderColor: '#E879F9',
    borderWidth: 2,
    borderRadius: 18,
    shadowColor: '#D946EF',
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 8,
  },
  {
    id: 'c_infinity',
    label: 'Бесконечность+',
    unlock: { kind: 'achievement', achievementId: 'rating_s_plus3' },
    borderColor: '#FBBF24',
    borderWidth: 3,
    borderRadius: 20,
    shadowColor: '#F59E0B',
    shadowOpacity: 0.5,
    shadowRadius: 18,
    elevation: 10,
  },
  {
    id: 'c_whale',
    label: 'Кит',
    unlock: { kind: 'achievement', achievementId: 'warren_buffett_50m' },
    borderColor: '#38BDF8',
    borderWidth: 3,
    borderRadius: 20,
    shadowColor: '#0EA5E9',
    shadowOpacity: 0.5,
    shadowRadius: 18,
    elevation: 10,
  },
];

export function getFrameById(id: string | null | undefined): ProfileFrameDef | undefined {
  return PROFILE_FRAMES.find((f) => f.id === id);
}

export function getCardFrameById(id: string | null | undefined): ProfileCardFrameDef | undefined {
  return PROFILE_CARD_FRAMES.find((f) => f.id === id);
}

export function isCosmeticUnlocked(
  item: CosmeticUnlockable,
  userScore: number,
  earnedAchievementIds: Set<string>
): boolean {
  const u = item.unlock;
  if (u.kind === 'always') return true;
  if (u.kind === 'score') return userScore >= u.minScore;
  return earnedAchievementIds.has(u.achievementId);
}

/** @deprecated используйте isCosmeticUnlocked */
export function isFrameUnlocked(
  frame: ProfileFrameDef,
  userScore: number,
  earnedAchievementIds: Set<string>
): boolean {
  return isCosmeticUnlocked(frame, userScore, earnedAchievementIds);
}

export function isCardFrameUnlocked(
  frame: ProfileCardFrameDef,
  userScore: number,
  earnedAchievementIds: Set<string>
): boolean {
  return isCosmeticUnlocked(frame, userScore, earnedAchievementIds);
}

export function resolveEffectiveFrame(
  frameId: string | null | undefined,
  userScore: number,
  earnedAchievementIds: Set<string>
): ProfileFrameDef {
  const f = getFrameById(frameId) ?? PROFILE_FRAMES[0];
  if (isCosmeticUnlocked(f, userScore, earnedAchievementIds)) return f;
  return PROFILE_FRAMES[0];
}

export function resolveEffectiveCardFrame(
  frameId: string | null | undefined,
  userScore: number,
  earnedAchievementIds: Set<string>
): ProfileCardFrameDef {
  const f = getCardFrameById(frameId) ?? PROFILE_CARD_FRAMES[0];
  if (isCosmeticUnlocked(f, userScore, earnedAchievementIds)) return f;
  return PROFILE_CARD_FRAMES[0];
}

export function getHeroBackgroundById(id: string | null | undefined): ProfileHeroBackgroundDef | undefined {
  return PROFILE_HERO_BACKGROUNDS.find((b) => b.id === id);
}

export function resolveEffectiveHeroBackground(
  bgId: string | null | undefined,
  userScore: number,
  earnedAchievementIds: Set<string>
): ProfileHeroBackgroundDef {
  const b = getHeroBackgroundById(bgId) ?? PROFILE_HERO_BACKGROUNDS[0];
  if (isCosmeticUnlocked(b, userScore, earnedAchievementIds)) return b;
  return PROFILE_HERO_BACKGROUNDS[0];
}

export function describeCosmeticUnlock(item: CosmeticUnlockable): string {
  const u = item.unlock;
  if (u.kind === 'always') return 'Доступно с самого начала.';
  if (u.kind === 'score') {
    return `Наберите не менее ${u.minScore.toLocaleString('ru-RU')} очков рейтинга.`;
  }
  const title = ACHIEVEMENT_TITLE_RU[u.achievementId] ?? u.achievementId;
  return `Получите достижение «${title}».`;
}

export function formatUnlockDate(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleString('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export type ResolvedTitleDisplay = {
  label: string;
  locked: boolean;
  /** Пульсация как у золотого имени (высокий ранг или «золотой» титул) */
  useGoldPulse: boolean;
};

export function resolveTitleDisplay(
  titleId: string,
  userScore: number,
  achievements: AchievementDef[]
): ResolvedTitleDisplay {
  const earned = new Set(achievements.filter((a) => a.earned).map((a) => a.id));

  const ach = achievementTitleById(titleId);
  if (ach) {
    const ok = earned.has(ach.achievementId);
    return {
      label: ach.label,
      locked: !ok,
      useGoldPulse: ok,
    };
  }

  const opt: ProfileTitleOption | undefined = titleOptionById(titleId);
  if (opt) {
    if (opt.id === 'none') {
      return { label: 'не выбран', locked: false, useGoldPulse: false };
    }
    const unlocked = isTitleUnlocked(opt, userScore);
    return {
      label: opt.label,
      locked: !unlocked,
      useGoldPulse: unlocked && userScore >= 700,
    };
  }

  return { label: 'не выбран', locked: false, useGoldPulse: false };
}
