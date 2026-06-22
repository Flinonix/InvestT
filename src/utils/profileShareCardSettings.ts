import { RANK_SCORE_S } from './profileCosmetics';

/** Доступны всем */
export const PROFILE_SHARE_CARD_BASE_PRESETS = ['neon', 'aurora', 'minimal', 'medals', 'investor'] as const;
/** Только при ранге S и выше (очки ≥ RANK_SCORE_S) */
export const PROFILE_SHARE_CARD_ELITE_PRESETS = ['s_gilded', 's_pulsar', 's_paragon'] as const;

export const PROFILE_SHARE_CARD_PRESETS = [
  ...PROFILE_SHARE_CARD_BASE_PRESETS,
  ...PROFILE_SHARE_CARD_ELITE_PRESETS,
] as const;
export type ProfileShareCardPreset = (typeof PROFILE_SHARE_CARD_PRESETS)[number];

export type ProfileShareCardNameMode = 'hidden' | 'first' | 'full';

export type ProfileShareCardSettings = {
  preset: ProfileShareCardPreset;
  showPhoto: boolean;
  nameMode: ProfileShareCardNameMode;
  showCapital: boolean;
  showRank: boolean;
  showMedals: boolean;
  showStreak: boolean;
  showAchievement: boolean;
};

export const DEFAULT_PROFILE_SHARE_CARD_SETTINGS: ProfileShareCardSettings = {
  preset: 'neon',
  showPhoto: true,
  nameMode: 'first',
  showCapital: false,
  showRank: true,
  showMedals: true,
  showStreak: true,
  showAchievement: true,
};

export const PROFILE_SHARE_CARD_PRESET_LABELS: Record<ProfileShareCardPreset, string> = {
  neon: 'Неон',
  aurora: 'Аврора',
  minimal: 'Минимал',
  medals: 'Медали',
  investor: 'Инвестор',
  s_gilded: 'Золото S',
  s_pulsar: 'Пульсар',
  s_paragon: 'Парагон',
};

export function isEliteShareCardPreset(preset: ProfileShareCardPreset): boolean {
  return (PROFILE_SHARE_CARD_ELITE_PRESETS as readonly string[]).includes(preset);
}

/** Ранг S, S+, S++, S+++ — по порогу очков, как в профиле */
export function canUnlockEliteShareCardPresets(userScore: number): boolean {
  return userScore >= RANK_SCORE_S;
}

function isNameMode(x: unknown): x is ProfileShareCardNameMode {
  return x === 'hidden' || x === 'first' || x === 'full';
}

function isPreset(x: unknown): x is ProfileShareCardPreset {
  return (PROFILE_SHARE_CARD_PRESETS as readonly string[]).includes(x as string);
}

/** Частичные данные из хранилища → безопасный patch */
export function normalizeProfileShareCardPatch(raw: unknown): Partial<ProfileShareCardSettings> {
  if (!raw || typeof raw !== 'object') return {};
  const o = raw as Record<string, unknown>;
  const out: Partial<ProfileShareCardSettings> = {};
  if (isPreset(o.preset)) out.preset = o.preset;
  if (typeof o.showPhoto === 'boolean') out.showPhoto = o.showPhoto;
  if (isNameMode(o.nameMode)) out.nameMode = o.nameMode;
  if (typeof o.showCapital === 'boolean') out.showCapital = o.showCapital;
  if (typeof o.showRank === 'boolean') out.showRank = o.showRank;
  if (typeof o.showMedals === 'boolean') out.showMedals = o.showMedals;
  if (typeof o.showStreak === 'boolean') out.showStreak = o.showStreak;
  if (typeof o.showAchievement === 'boolean') out.showAchievement = o.showAchievement;
  return out;
}

export function mergeProfileShareCardSettings(
  base: ProfileShareCardSettings,
  patch: Partial<ProfileShareCardSettings>
): ProfileShareCardSettings {
  return { ...base, ...patch };
}
