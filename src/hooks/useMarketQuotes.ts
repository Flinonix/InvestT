import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Market } from '../types';
import { usePrefs } from '../context/PrefsContext';
import { fetchQuote } from '../services/quotes';
import { buildQuoteTrendMap } from '../services/quoteTrendApi';
import { holdingKey, parseHoldingKey } from '../utils/portfolio';
import { pushQuoteHistory, removeQuoteHistoryKeys, type QuoteHistoryPoint } from '../utils/quoteTrend';

/**
 * Опрос котировок для списка инструментов (экран «Рынки»): ~1 мин + при фокусе.
 * ▲▼ по выбранному интервалу и истории опросов.
 *
 * @param heatmapKeySet — если задан (ключи пресетов тепловой карты), их котировки
 *   обновляются по мере прихода чанков; остальной список — одним снимком в конце.
 */
export function useMarketQuotes(
  targets: { market: Market; symbol: string }[],
  heatmapKeySet?: Set<string> | null
) {
  const { quoteChangeIntervalMinutes } = usePrefs();
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [quoteChangePct, setQuoteChangePct] = useState<Record<string, number>>({});
  const [quoteStale, setQuoteStale] = useState<Record<string, boolean>>({});
  const [quoteTrend, setQuoteTrend] = useState<Record<string, 'up' | 'down' | 'flat'>>({});
  const quoteHistoryRef = useRef<Record<string, QuoteHistoryPoint[]>>({});
  const targetsRef = useRef(targets);
  targetsRef.current = targets;
  /** Чтобы не дублировать refresh с useFocusEffect при первом монтировании. */
  const targetsKeySeenRef = useRef<string | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshAt, setLastRefreshAt] = useState<number | null>(null);

  const targetsKey = useMemo(
    () =>
      targets
        .map((t) => `${t.market}:${t.symbol.toUpperCase()}`)
        .sort()
        .join('|'),
    [targets]
  );

  useEffect(() => {
    quoteHistoryRef.current = {};
    setQuoteTrend({});
    setPrices({});
    setQuoteStale({});
  }, [targetsKey]);

  const refresh = useCallback(async () => {
    const list = targetsRef.current;
    if (list.length === 0) {
      setPrices({});
      setQuoteStale({});
      setQuoteChangePct({});
      quoteHistoryRef.current = {};
      return;
    }

    const targetKeys = new Set(list.map((t) => holdingKey(t.market, t.symbol)));
    setPrices((prev) => {
      const n = { ...prev };
      for (const k of Object.keys(n)) {
        if (!targetKeys.has(k)) delete n[k];
      }
      return n;
    });
    setQuoteChangePct((prev) => {
      const n = { ...prev };
      for (const k of Object.keys(n)) {
        if (!targetKeys.has(k)) delete n[k];
      }
      return n;
    });
    setQuoteStale((prev) => {
      const n = { ...prev };
      for (const k of Object.keys(n)) {
        if (!targetKeys.has(k)) delete n[k];
      }
      return n;
    });

    /** Порциями по сети, но один общий setState в конце — меньше ре-рендеров и джанка на слабых устройствах. */
    const CHUNK = 12;
    const runningPrices: Record<string, number> = {};
    const runningChange: Record<string, number> = {};
    const runningStale: Record<string, boolean> = {};
    const keep = new Set<string>();

    for (let start = 0; start < list.length; start += CHUNK) {
      const slice = list.slice(start, start + CHUNK);
      const results = await Promise.all(
        slice.map(async (t) => {
          const key = holdingKey(t.market, t.symbol);
          try {
            const q = await fetchQuote(t.market, t.symbol);
            return {
              key,
              price: q.price,
              stale: !!q.isStale,
              changePct: q.changePct,
            };
          } catch {
            return { key, price: NaN, stale: false, changePct: undefined as number | undefined };
          }
        })
      );

      const now = Date.now();
      for (const e of results) {
        if (!Number.isFinite(e.price)) continue;
        keep.add(e.key);
        runningPrices[e.key] = e.price;
        if (e.stale) runningStale[e.key] = true;
        pushQuoteHistory(quoteHistoryRef.current, e.key, e.price, now);
        const hist = quoteHistoryRef.current[e.key];
        const first = hist?.[0]?.price;
        if (e.changePct != null && Number.isFinite(e.changePct)) {
          runningChange[e.key] = e.changePct;
        } else if (first != null && Number.isFinite(first) && Math.abs(first) > 1e-9) {
          runningChange[e.key] = ((e.price - first) / first) * 100;
        }
      }

      /** Тепловая карта: подмешиваем готовые ключи из этого чанка без ожидания всего списка. */
      if (heatmapKeySet && heatmapKeySet.size > 0) {
        const ph: Record<string, number> = {};
        const pch: Record<string, number> = {};
        const pstl: Record<string, boolean> = {};
        for (const e of results) {
          if (!heatmapKeySet.has(e.key) || !Number.isFinite(e.price)) continue;
          ph[e.key] = runningPrices[e.key]!;
          pch[e.key] = runningChange[e.key]!;
          if (runningStale[e.key]) pstl[e.key] = true;
        }
        if (Object.keys(ph).length > 0) {
          setPrices((prev) => ({ ...prev, ...ph }));
          setQuoteChangePct((prev) => ({ ...prev, ...pch }));
          setQuoteStale((prev) => ({ ...prev, ...pstl }));
        }
      }
    }

    setPrices({ ...runningPrices });
    setQuoteChangePct({ ...runningChange });
    setQuoteStale({ ...runningStale });

    removeQuoteHistoryKeys(quoteHistoryRef.current, keep);
    setLastRefreshAt(Date.now());
  }, [targetsKey, heatmapKeySet]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  useEffect(() => {
    if (Object.keys(prices).length === 0) {
      setQuoteTrend({});
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      void (async () => {
        const merged = await buildQuoteTrendMap(
          prices,
          quoteHistoryRef.current,
          quoteChangeIntervalMinutes,
          (key) => parseHoldingKey(key) ?? undefined
        );
        if (!cancelled) setQuoteTrend(merged);
      })();
    }, 140);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [prices, quoteChangeIntervalMinutes]);

  /** Один источник первичной подгрузки при фокусе и при смене списка (refresh меняется с targetsKey). */
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  /** Смена продукта/списка на том же экране — useFocusEffect не всегда перезапускается при одном фокусе. */
  useEffect(() => {
    if (targetsKeySeenRef.current === null) {
      targetsKeySeenRef.current = targetsKey;
      return;
    }
    if (targetsKeySeenRef.current === targetsKey) return;
    targetsKeySeenRef.current = targetsKey;
    void refresh();
  }, [targetsKey, refresh]);

  useEffect(() => {
    if (targets.length === 0) return;
    const id = setInterval(() => void refresh(), 90_000);
    return () => clearInterval(id);
  }, [targets.length, refresh]);

  return { prices, quoteChangePct, quoteTrend, quoteStale, refresh, refreshing, onRefresh, lastRefreshAt };
}
