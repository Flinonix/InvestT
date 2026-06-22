import type { Market } from '../types';

/** Виртуальная вкладка «весь продукт». */
export const CAT_ALL = 'all';

/** Порядок и подписи вкладок по продукту (рынку). */
const ORDER_AND_LABELS: Record<
  Market,
  { order: string[]; labels: Record<string, string> } | null
> = {
  moex: {
    order: [CAT_ALL, 'tech', 'finance', 'energy', 'health', 'industrial', 'other'],
    labels: {
      [CAT_ALL]: 'Все',
      tech: 'Технологии',
      finance: 'Финансы',
      energy: 'Энергетика',
      health: 'Здравоохранение',
      industrial: 'Промышленность',
      other: 'Прочее',
    },
  },
  global: {
    order: [CAT_ALL, 'tech', 'finance', 'energy', 'health', 'industrial', 'other'],
    labels: {
      [CAT_ALL]: 'Все',
      tech: 'Технологии',
      finance: 'Финансы',
      energy: 'Энергетика',
      health: 'Здравоохранение',
      industrial: 'Промышленность',
      other: 'Прочее',
    },
  },
  futures: {
    order: [CAT_ALL, 'commodity', 'indices', 'currency', 'agri', 'other'],
    labels: {
      [CAT_ALL]: 'Все',
      commodity: 'Сырьё',
      indices: 'Индексы',
      currency: 'Валюты',
      agri: 'Сельхоз',
      other: 'Прочие',
    },
  },
  bonds: {
    order: [CAT_ALL, 'ofz', 'corp'],
    labels: {
      [CAT_ALL]: 'Все',
      ofz: 'ОФЗ',
      corp: 'Корпоративные',
    },
  },
  funds: {
    order: [CAT_ALL, 'index', 'bonds', 'tech', 'commodity', 'cash', 'other'],
    labels: {
      [CAT_ALL]: 'Все',
      index: 'Индексы',
      bonds: 'Облигации',
      tech: 'Технологии',
      commodity: 'Золото / сырьё',
      cash: 'Ликвидность',
      other: 'Прочие',
    },
  },
  crypto: {
    order: [CAT_ALL, 'l1', 'defi', 'meme', 'other'],
    labels: {
      [CAT_ALL]: 'Все',
      l1: 'Layer‑1',
      defi: 'DeFi / L2',
      meme: 'Мемы и альты',
      other: 'Прочие',
    },
  },
  metals: {
    order: [CAT_ALL, 'gold', 'silver', 'pgm'],
    labels: {
      [CAT_ALL]: 'Все',
      gold: 'Золото',
      silver: 'Серебро',
      pgm: 'Платина / палладий',
    },
  },
};

/** Акции РФ — сектор по тикеру (TQBR-пресеты). */
const MOEX_CAT: Record<string, string> = {
  SBER: 'finance',
  SBERP: 'finance',
  TCSG: 'finance',
  VTBR: 'finance',
  MOEX: 'finance',
  SPBE: 'finance',
  CBOM: 'finance',
  BSPB: 'finance',
  AFKS: 'finance',
  DOMRF: 'finance',
  GAZP: 'energy',
  LKOH: 'energy',
  ROSN: 'energy',
  NVTK: 'energy',
  TATN: 'energy',
  TATNP: 'energy',
  SNGS: 'energy',
  SNGSP: 'energy',
  IRAO: 'energy',
  FEES: 'energy',
  HYDR: 'energy',
  HYDRP: 'energy',
  ENPG: 'energy',
  TRNFP: 'energy',
  BANE: 'energy',
  UPRO: 'energy',
  TGKA: 'energy',
  TGKB: 'energy',
  MSNG: 'energy',
  MRK: 'energy',
  RSTI: 'energy',
  YNDX: 'tech',
  OZON: 'tech',
  POSI: 'tech',
  VKCO: 'tech',
  ASTR: 'tech',
  MTSS: 'tech',
  RTKM: 'tech',
  RTKMP: 'tech',
  AQUA: 'health',
  GMKN: 'industrial',
  NLMK: 'industrial',
  CHMF: 'industrial',
  MAGN: 'industrial',
  RUAL: 'industrial',
  MTLR: 'industrial',
  PLZL: 'industrial',
  ALRS: 'industrial',
  KMAZ: 'industrial',
  UNAC: 'industrial',
  SGZH: 'industrial',
  RASP: 'industrial',
  PIKK: 'industrial',
  LSRG: 'industrial',
  SMLT: 'industrial',
  PRMD: 'industrial',
  SELG: 'industrial',
  PHOR: 'industrial',
  NMTP: 'industrial',
  FLOT: 'industrial',
  AFLT: 'industrial',
  MGNT: 'other',
  X5: 'other',
  LENT: 'other',
  MVID: 'other',
  DSKY: 'other',
};

/** Акции мира (Yahoo-пресеты). */
const GLOBAL_CAT: Record<string, string> = {
  AAPL: 'tech',
  MSFT: 'tech',
  NVDA: 'tech',
  AMZN: 'tech',
  AMD: 'tech',
  META: 'tech',
  NFLX: 'tech',
  GOOGL: 'tech',
  GOOG: 'tech',
  CSCO: 'tech',
  INTC: 'tech',
  ORCL: 'tech',
  ADBE: 'tech',
  CRM: 'tech',
  NOW: 'tech',
  SNOW: 'tech',
  SHOP: 'tech',
  PLTR: 'tech',
  SPOT: 'tech',
  UBER: 'tech',
  ABNB: 'tech',
  AVGO: 'tech',
  QCOM: 'tech',
  MU: 'tech',
  TSM: 'tech',
  TSLA: 'tech',
  'SAP.DE': 'tech',
  'ASML.AS': 'tech',
  '005930.KS': 'tech',
  '6758.T': 'tech',
  JPM: 'finance',
  V: 'finance',
  MA: 'finance',
  BAC: 'finance',
  'HSBA.L': 'finance',
  'BARC.L': 'finance',
  '9984.T': 'finance',
  XOM: 'energy',
  CVX: 'energy',
  'BP.L': 'energy',
  'SHEL.L': 'energy',
  JNJ: 'health',
  PFE: 'health',
  UNH: 'health',
  LLY: 'health',
  ABBV: 'health',
  NVO: 'health',
  'SAN.PA': 'health',
  'ROG.SW': 'health',
  'AIR.PA': 'industrial',
  '7203.T': 'industrial',
  WMT: 'industrial',
  HD: 'industrial',
  DIS: 'other',
  MCD: 'other',
  NKE: 'other',
  SBUX: 'other',
  KO: 'other',
  PEP: 'other',
  PG: 'other',
  'MC.PA': 'other',
  'NESN.SW': 'other',
};

/** Фьючерсы FORTS — по базовому активу (ключ = верхний регистр тикера). */
const FUTURES_CAT: Record<string, string> = {
  BR: 'commodity',
  GD: 'commodity',
  CL: 'commodity',
  SILV: 'commodity',
  MX: 'indices',
  RTS: 'indices',
  SP: 'indices',
  SI: 'currency',
  EU: 'currency',
  CNY: 'currency',
};

const FUNDS_CAT: Record<string, string> = {
  SBMX: 'index',
  TSPX: 'index',
  FXUS: 'index',
  AKSP: 'index',
  TMOS: 'index',
  SBCB: 'bonds',
  SBGB: 'bonds',
  FXIT: 'tech',
  TECH: 'tech',
  GOLD: 'commodity',
  FXGD: 'commodity',
  LQDT: 'cash',
};

const CRYPTO_CAT: Record<string, string> = {
  BTCUSDT: 'l1',
  ETHUSDT: 'l1',
  SOLUSDT: 'l1',
  BNBUSDT: 'l1',
  ADAUSDT: 'l1',
  DOTUSDT: 'l1',
  AVAXUSDT: 'l1',
  TONUSDT: 'l1',
  NEARUSDT: 'l1',
  APTUSDT: 'l1',
  SUIUSDT: 'l1',
  TRXUSDT: 'l1',
  LTCUSDT: 'l1',
  ATOMUSDT: 'defi',
  LINKUSDT: 'defi',
  UNIUSDT: 'defi',
  ARBUSDT: 'defi',
  OPUSDT: 'defi',
  POLUSDT: 'defi',
  XRPUSDT: 'meme',
  DOGEUSDT: 'meme',
  SHIBUSDT: 'meme',
  PEPEUSDT: 'meme',
};

const METALS_CAT: Record<string, string> = {
  GD: 'gold',
  SILV: 'silver',
  PLD: 'pgm',
  PLT: 'pgm',
};

const SYMBOL_TABLE: Partial<Record<Market, Record<string, string>>> = {
  moex: MOEX_CAT,
  global: GLOBAL_CAT,
  futures: FUTURES_CAT,
  funds: FUNDS_CAT,
  crypto: CRYPTO_CAT,
  metals: METALS_CAT,
};

export function marketHasCategoryTabs(m: Market): boolean {
  const cfg = ORDER_AND_LABELS[m];
  return cfg != null && cfg.order.length > 1;
}

export function marketCategoryTabs(m: Market): { id: string; label: string }[] {
  const cfg = ORDER_AND_LABELS[m];
  if (!cfg) return [{ id: CAT_ALL, label: 'Все' }];
  return cfg.order.map((id) => ({ id, label: cfg.labels[id] ?? id }));
}

export function presetCategoryFor(m: Market, symbol: string): string {
  const raw = symbol.trim();
  const u = raw.toUpperCase();
  if (m === 'bonds') {
    return u.startsWith('SU') ? 'ofz' : 'corp';
  }
  const table = SYMBOL_TABLE[m];
  if (!table) return CAT_ALL;
  if (m === 'futures') {
    const c = FUTURES_CAT[u] ?? FUTURES_CAT[raw];
    if (c) return c;
    return 'other';
  }
  const cat = table[raw] ?? table[u];
  if (cat) return cat;
  if (m === 'crypto' || m === 'funds') return 'other';
  return 'other';
}
