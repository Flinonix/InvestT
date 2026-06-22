import type { Market } from '../types';

/** Порядок сегментов на экране анализа */
export const ANALYSIS_MARKETS: Market[] = ['moex', 'bonds', 'futures', 'funds', 'crypto', 'global', 'metals'];

export type TargetPresetId = 'balanced' | 'conservative' | 'growth' | 'custom';

export type TargetWeights = Record<Market, number>;

export const BALANCED_PRESET: TargetWeights = {
  moex: 35,
  bonds: 15,
  futures: 5,
  funds: 10,
  crypto: 15,
  global: 15,
  metals: 5,
};

export const CONSERVATIVE_PRESET: TargetWeights = {
  moex: 25,
  bonds: 35,
  futures: 0,
  funds: 15,
  crypto: 5,
  global: 15,
  metals: 5,
};

export const GROWTH_PRESET: TargetWeights = {
  moex: 40,
  bonds: 5,
  futures: 10,
  funds: 10,
  crypto: 20,
  global: 10,
  metals: 5,
};

export function presetWeights(id: Exclude<TargetPresetId, 'custom'>): TargetWeights {
  switch (id) {
    case 'balanced':
      return { ...BALANCED_PRESET };
    case 'conservative':
      return { ...CONSERVATIVE_PRESET };
    case 'growth':
      return { ...GROWTH_PRESET };
  }
}

/** Приводит неотрицательные веса к сумме 100 %. */
export function normalizeWeights(w: Partial<TargetWeights>): TargetWeights {
  const base: TargetWeights = {
    moex: 0,
    bonds: 0,
    futures: 0,
    funds: 0,
    crypto: 0,
    global: 0,
    metals: 0,
  };
  for (const m of ANALYSIS_MARKETS) {
    const v = w[m];
    base[m] = typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
  }
  const sum = ANALYSIS_MARKETS.reduce((s, m) => s + base[m], 0);
  if (sum <= 0) return { ...BALANCED_PRESET };
  const out = { ...base };
  for (const m of ANALYSIS_MARKETS) {
    out[m] = (base[m] / sum) * 100;
  }
  return out;
}

export function getTargetWeights(preset: TargetPresetId, custom: TargetWeights): TargetWeights {
  if (preset === 'custom') return normalizeWeights(custom);
  return presetWeights(preset);
}

export const ANALYSIS_TARGETS_STORAGE_KEY = '@invest_analysis_targets_v1';

export type PersistedAnalysisTargets = {
  preset: TargetPresetId;
  custom: TargetWeights;
};
