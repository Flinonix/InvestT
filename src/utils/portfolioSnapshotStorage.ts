import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DisplayCurrency } from '../types';

const KEY = '@invest_sim_portfolio_snapshot_v1';

export type PortfolioSnapshotV1 = {
  version: 1;
  savedAt: string;
  displayCurrency: DisplayCurrency;
  /** Капитал в валюте отображения */
  totalEquity: number;
  positionsValue: number;
  cashFree: number;
  unrealizedPnl: number;
  holdingKeys: string[];
};

export async function savePortfolioSnapshot(data: Omit<PortfolioSnapshotV1, 'version'>): Promise<void> {
  const payload: PortfolioSnapshotV1 = { version: 1, ...data };
  await AsyncStorage.setItem(KEY, JSON.stringify(payload));
}

export async function loadPortfolioSnapshot(): Promise<PortfolioSnapshotV1 | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PortfolioSnapshotV1;
    if (p.version !== 1 || typeof p.totalEquity !== 'number') return null;
    return p;
  } catch {
    return null;
  }
}

export async function clearPortfolioSnapshot(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
