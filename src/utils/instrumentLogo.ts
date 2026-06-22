import type { Market } from '../types';

/** CoinCap: /assets/icons/256/{id}.png */
const COINCAP_ICON: Partial<Record<string, string>> = {
  BTC: 'btc',
  ETH: 'eth',
  BNB: 'bnb',
  SOL: 'sol',
  XRP: 'xrp',
  ADA: 'ada',
  DOGE: 'doge',
  DOT: 'dot',
  TON: 'ton',
  LINK: 'link',
  AVAX: 'avax',
  MATIC: 'matic',
  LTC: 'ltc',
  TRX: 'trx',
  SHIB: 'shiba-inu',
  UNI: 'uniswap',
  ATOM: 'cosmos',
  ETC: 'ethereum-classic',
  NEAR: 'near',
  APT: 'aptos',
  ARB: 'arbitrum',
  OP: 'optimism',
  POL: 'polygon',
};

/**
 * Slug для TradingView CDN (без .svg). Часть тикеров ≠ slug файла.
 * Для многих бумаг РФ slug ≠ нижний регистр тикера — задаём явно.
 */
const TRADINGVIEW_SLUG: Partial<Record<string, string>> = {
  // US / EU (частые)
  AAPL: 'apple',
  MSFT: 'microsoft',
  TSLA: 'tesla',
  NVDA: 'nvidia',
  AMZN: 'amazon',
  GOOGL: 'alphabet',
  GOOG: 'alphabet',
  META: 'meta-platforms',
  NFLX: 'netflix',
  AMD: 'advanced-micro-devices',
  JPM: 'jpmorgan-chase',
  V: 'visa',
  JNJ: 'johnson-and-johnson',
  WMT: 'walmart',
  PG: 'procter-and-gamble',
  MA: 'mastercard',
  UNH: 'unitedhealth-group',
  HD: 'home-depot',
  DIS: 'disney',
  KO: 'coca-cola',
  PEP: 'pepsico',
  XOM: 'exxon-mobil',
  CVX: 'chevron',
  BAC: 'bank-of-america',
  CSCO: 'cisco',
  INTC: 'intel',
  PFE: 'pfizer',
  SAP: 'sap',
  ASML: 'asml-holding',
  SHEL: 'shell',
  /** Toyota на Stooq / TSE */
  '7203': 'toyota',
  // MOEX TQBR — slug на TradingView
  SBER: 'sberbank',
  SBERP: 'sberbank-pref',
  GAZP: 'gazprom',
  LKOH: 'lukoil',
  ROSN: 'rosneft',
  NVTK: 'novatek',
  TATN: 'tatneft',
  TATNP: 'tatneft-pref',
  CHMF: 'severstal',
  GMKN: 'nornickel',
  NLMK: 'nlmk',
  MAGN: 'mmk',
  AFKS: 'afk-sistema',
  TCSG: 'tcs-group-holding',
  VTBR: 'vtb',
  MGNT: 'magnit',
  SNGS: 'surgutneftegas',
  SNGSP: 'surgutneftegas-pref',
  YNDX: 'yandex',
  YDEX: 'yandex',
  MOEX: 'moscow-exchange',
  PLZL: 'polyus',
  PIKK: 'pik',
  MTSS: 'mts',
  RTKM: 'rostelecom',
  FEES: 'fsk-ees',
  HYDR: 'rus-hydro',
  IRAO: 'inter-rao',
  PHOR: 'phosagro',
  ALRS: 'alrosa',
  AFLT: 'aeroflot',
  FLOT: 'sovcomflot',
  CBOM: 'credit-bank-of-moscow',
  BSPB: 'bank-spb',
  X5: 'x5-retail-group',
  OZON: 'ozon-holdings-plc',
  POSI: 'positive-technologies',
  RSTI: 'rosseti',
  ENPG: 'en-group',
  NMTP: 'nmpt',
  RUAL: 'rusal',
  MTLR: 'mechel',
  DSKY: 'detsky-mir',
  LENT: 'lenta',
  MVID: 'm-video',
  DOMRF: 'dom-rf',
  SELG: 'seligdar',
  TRNFP: 'transneft-pref',
  RTKMP: 'rostelecom-pref',
  BANE: 'bashneft',
  // ETF / БПИФ (MOEX TQTF)
  SBMX: 'sbmx',
  FXIT: 'fxit',
  TSPX: 'tspx',
  SBCB: 'sbcb',
  AKSP: 'aksp',
  LQDT: 'lqdt',
  TMOS: 'tmos',
  TECH: 'tech',
  GOLD: 'gold',
  SBGB: 'sbgb',
  FXGD: 'fxgd',
  FXUS: 'fxus',
  // US / EU доп.
  TSM: 'taiwan-semiconductor',
  NVO: 'novo-nordisk',
  VKCO: 'mail-ru-group',
  SPBE: 'spb-exchange',
  SGZH: 'segezha-group',
  KMAZ: 'kamaz',
  ASTR: 'astra',
  LSRG: 'lsr-group',
  RASP: 'raspadskaya',
  UNAC: 'united-aircraft',
  SMLT: 'samolet',
  AQUA: 'russian-aquaculture',
  PRMD: 'primorsk-shipping',
  MRK: 'mrk-group',
  MSNG: 'mosenergo',
  TGKA: 'tgc-1',
  TGKB: 'tgc-2',
  UPRO: 'unipro',
  HYDRP: 'rus-hydro-pref',
  ORCL: 'oracle',
  ADBE: 'adobe',
  CRM: 'salesforce',
  MCD: 'mcdonalds',
  NKE: 'nike',
  SBUX: 'starbucks',
  LLY: 'eli-lilly',
  ABBV: 'abbvie',
  AVGO: 'broadcom-inc',
  QCOM: 'qualcomm',
  MU: 'micron-technology',
  NOW: 'servicenow',
  UBER: 'uber',
  SHOP: 'shopify',
  PLTR: 'palantir',
  ABNB: 'airbnb',
  SPOT: 'spotify',
  SNOW: 'snowflake',
};

/** Дополнительные slug для перебора, если основной не скачался */
const EXTRA_SLUGS: Partial<Record<string, string[]>> = {
  SBER: ['sberbank-pref'],
  VTBR: ['vtb-bank'],
  MOEX: ['moscow-exchange--russia'],
  X5: ['x5-retail-group--russia'],
  OZON: ['ozon'],
  PIKK: ['pik-group'],
  MTSS: ['mobile-telesystems'],
  RTKM: ['rostelecom--russia'],
  FXIT: ['finex-it-global', 'fxit'],
  FXUS: ['finex-us-equity', 'fxus'],
  SBMX: ['sbmx--russia'],
};

function stripCryptoPair(sym: string): string {
  return sym.replace(/USDT$|USDC$|BUSD$/i, '').replace(/USD$/i, '').toUpperCase();
}

function baseTicker(s: string): string {
  const u = s.toUpperCase().trim();
  return u.includes('.') ? u.split('.')[0]! : u;
}

/** Один URL (crypto PNG). */
export function getInstrumentLogoUri(market: Market, symbol: string): string {
  const list = getInstrumentLogoCandidates(market, symbol);
  return list[0] ?? '';
}

function tv(slug: string): string {
  return `https://s3-symbol-logo.tradingview.com/${slug}.svg`;
}

function tvPng(slug: string): string {
  return `https://s3-symbol-logo.tradingview.com/${slug}.png`;
}

/** spothq cryptocurrency-icons (PNG) */
function cryptoSpotPng(symbolLower: string): string {
  return `https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/128/color/${symbolLower}.png`;
}

/**
 * Несколько URL: сначала «правильный» slug, затем fallback по нижнему тикеру и алиасы.
 */
export function getInstrumentLogoCandidates(market: Market, symbol: string): string[] {
  const s = symbol.toUpperCase().trim();

  if (market === 'crypto') {
    const base = stripCryptoPair(s);
    const id = COINCAP_ICON[base] ?? base.toLowerCase();
    const low = base.toLowerCase();
    const out: string[] = [];
    const push = (u: string) => {
      if (!out.includes(u)) out.push(u);
    };
    push(`https://assets.coincap.io/assets/icons/256/${id}.png`);
    push(cryptoSpotPng(low));
    if (id !== low) push(`https://assets.coincap.io/assets/icons/256/${low}.png`);
    return out;
  }

  const base = baseTicker(s);
  const slug =
    TRADINGVIEW_SLUG[s] ?? TRADINGVIEW_SLUG[base] ?? base.toLowerCase();

  const out: string[] = [];
  const push = (u: string) => {
    if (!out.includes(u)) out.push(u);
  };

  push(tv(slug));
  push(tvPng(slug));
  const lower = base.toLowerCase();
  if (slug !== lower) {
    push(tv(lower));
    push(tvPng(lower));
  }

  const extras = EXTRA_SLUGS[base] ?? [];
  for (const e of extras) {
    push(tv(e));
    push(tvPng(e));
  }

  return out;
}
