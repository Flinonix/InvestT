import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Market } from '../types';

export const WATCHLIST_STORAGE_KEY = '@invest_sim_watchlist_v1';

export type WatchlistItem = {
  market: Market;
  symbol: string;
  displaySymbol: string;
  name?: string;
};

type Ctx = {
  items: WatchlistItem[];
  add: (item: WatchlistItem) => void;
  remove: (market: Market, symbol: string) => void;
  has: (market: Market, symbol: string) => boolean;
  toggle: (item: WatchlistItem) => void;
};

const WatchlistCtx = createContext<Ctx | null>(null);

function keyOf(market: Market, symbol: string) {
  return `${market}:${symbol.toUpperCase()}`;
}

export function WatchlistProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<WatchlistItem[]>([]);

  const hydrate = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(WATCHLIST_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as WatchlistItem[];
      if (Array.isArray(parsed)) setItems(parsed);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    void AsyncStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(items));
  }, [items]);

  const add = useCallback((item: WatchlistItem) => {
    const k = keyOf(item.market, item.symbol);
    setItems((prev) => {
      if (prev.some((x) => keyOf(x.market, x.symbol) === k)) return prev;
      return [...prev, { ...item, displaySymbol: item.displaySymbol.toUpperCase(), symbol: item.symbol }];
    });
  }, []);

  const remove = useCallback((market: Market, symbol: string) => {
    const k = keyOf(market, symbol);
    setItems((prev) => prev.filter((x) => keyOf(x.market, x.symbol) !== k));
  }, []);

  const has = useCallback(
    (market: Market, symbol: string) => items.some((x) => keyOf(x.market, x.symbol) === keyOf(market, symbol)),
    [items]
  );

  const toggle = useCallback(
    (item: WatchlistItem) => {
      if (has(item.market, item.symbol)) remove(item.market, item.symbol);
      else add(item);
    },
    [add, has, remove]
  );

  const value = useMemo(() => ({ items, add, remove, has, toggle }), [items, add, remove, has, toggle]);

  return <WatchlistCtx.Provider value={value}>{children}</WatchlistCtx.Provider>;
}

export function useWatchlist(): Ctx {
  const c = useContext(WatchlistCtx);
  if (!c) throw new Error('useWatchlist outside provider');
  return c;
}

/** Для портфеля: подтянуть избранное без React-контекста (тот же формат, что в провайдере). */
export async function loadWatchlistFromStorage(): Promise<WatchlistItem[]> {
  try {
    const raw = await AsyncStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WatchlistItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
