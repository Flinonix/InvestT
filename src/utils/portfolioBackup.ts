import AsyncStorage from '@react-native-async-storage/async-storage';

export const BACKUP_VERSION = 1 as const;

/** Совпадает с PortfolioContext STORAGE_KEY */
const PORTFOLIO_STATE_KEY = '@invest_sim_state_v1';
const PREFS_KEY = '@invest_sim_prefs_v1';
const QUOTE_CACHE_KEY = '@invest_sim_quotes_v1';
const PRICE_ALERTS_KEY = '@invest_sim_price_alerts_v1';
const SNAPSHOT_KEY = '@invest_sim_portfolio_snapshot_v1';

export type InvesttFullBackupV1 = {
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  portfolio: unknown;
  prefs: unknown;
  quoteCache: string | null;
  priceAlerts: string | null;
  snapshot: string | null;
};

export async function buildFullBackupJson(): Promise<string> {
  const [portfolio, prefs, quoteCache, priceAlerts, snapshot] = await Promise.all([
    AsyncStorage.getItem(PORTFOLIO_STATE_KEY),
    AsyncStorage.getItem(PREFS_KEY),
    AsyncStorage.getItem(QUOTE_CACHE_KEY),
    AsyncStorage.getItem(PRICE_ALERTS_KEY),
    AsyncStorage.getItem(SNAPSHOT_KEY),
  ]);

  const payload: InvesttFullBackupV1 = {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    portfolio: portfolio ? JSON.parse(portfolio) : null,
    prefs: prefs ? JSON.parse(prefs) : null,
    quoteCache,
    priceAlerts,
    snapshot,
  };
  return JSON.stringify(payload);
}

export function parseFullBackupJson(json: string): InvesttFullBackupV1 | { error: string } {
  try {
    const data = JSON.parse(json) as InvesttFullBackupV1;
    if (data.version !== 1) return { error: 'Неподдерживаемая версия бэкапа' };
    if (!data.portfolio && !data.prefs) return { error: 'Пустой бэкап' };
    return data;
  } catch {
    return { error: 'Некорректный JSON' };
  }
}

export async function writeBackupToStorage(data: InvesttFullBackupV1): Promise<void> {
  const ops: [string, string][] = [];
  if (data.portfolio != null) {
    ops.push([PORTFOLIO_STATE_KEY, JSON.stringify(data.portfolio)]);
  }
  if (data.prefs != null) {
    ops.push([PREFS_KEY, JSON.stringify(data.prefs)]);
  }
  if (data.quoteCache != null) {
    ops.push([QUOTE_CACHE_KEY, data.quoteCache]);
  }
  if (data.priceAlerts != null) {
    ops.push([PRICE_ALERTS_KEY, data.priceAlerts]);
  }
  if (data.snapshot != null) {
    ops.push([SNAPSHOT_KEY, data.snapshot]);
  }
  if (ops.length > 0) await AsyncStorage.multiSet(ops);
}

/** Доп. поля бэкапа (алерты, снимок, кэш котировок) без замены портфеля из React state. */
export async function applyAuxiliaryBackupFields(data: InvesttFullBackupV1): Promise<void> {
  const ops: [string, string][] = [];
  if (typeof data.priceAlerts === 'string') ops.push([PRICE_ALERTS_KEY, data.priceAlerts]);
  if (typeof data.snapshot === 'string') ops.push([SNAPSHOT_KEY, data.snapshot]);
  if (data.quoteCache != null) ops.push([QUOTE_CACHE_KEY, data.quoteCache]);
  if (ops.length > 0) await AsyncStorage.multiSet(ops);
}
