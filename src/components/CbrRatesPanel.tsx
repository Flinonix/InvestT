import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  LayoutAnimation,
  Modal,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { softElevation } from '../theme/elevation';
import type { FxDayChange } from '../context/PortfolioContext';
import { fetchCbrCurrencyHistory, fetchCbrDailyRatesMap, type CbrHistoryPoint } from '../services/cbr';
import { fetchGoogleNewsRss, formatNewsFetchError, type RssNewsItem } from '../services/newsRss';
import { priceDiffTrend } from '../utils/quoteTrend';

const COLLAPSED_KEY = '@invest_sim_fx_panel_collapsed_v1';
const PINNED_KEY = '@invest_sim_fx_pinned_v3';
const PRIMARY_KEY = '@invest_sim_fx_primary_v1';
const PRIMARY_HIDDEN_KEY = '@invest_sim_fx_primary_hidden_v1';
const FAVORITES_KEY = '@invest_sim_fx_favorites_v1';
const SNAPSHOT_KEY = '@invest_sim_fx_panel_snapshot_v1';
const HISTORY_KEY = '@invest_sim_fx_rate_history_v1';

const DEFAULT_PINNED = ['USD', 'EUR', 'CNY'];
const DEFAULT_PRIMARY = 'USD';

/** Популярные для быстрого выбора (пересекаются с тем, что есть в XML ЦБ). */
const POPULAR_PRESET = [
  'USD',
  'EUR',
  'CNY',
  'GBP',
  'JPY',
  'CHF',
  'TRY',
  'AED',
  'KZT',
  'BYN',
  'PLN',
  'HUF',
  'CZK',
  'SEK',
  'NOK',
  'DKK',
];

type Props = {
  usdRub: number | null;
  eurRub: number | null;
  cnyRub: number | null;
  cbrRateDate: string | null;
  fxDayChange: FxDayChange | null;
  compact?: boolean;
};

function rateDecimals(code: string, v: number): number {
  if (code === 'CNY') return 4;
  if (v > 0 && v < 15) return 4;
  return 2;
}

function DeltaText({
  delta,
  decimals,
  mutedColor,
  green,
  red,
}: {
  delta: number | null;
  decimals: number;
  mutedColor: string;
  green: string;
  red: string;
}) {
  if (delta === null || Math.abs(delta ?? 0) < 10 ** -decimals) {
    return (
      <Text style={{ color: mutedColor, fontSize: 12, fontWeight: '700' }}>—</Text>
    );
  }
  const up = delta > 0;
  return (
    <Text style={{ color: up ? green : red, fontSize: 12, fontWeight: '800' }}>
      {up ? '▲' : '▼'} {delta > 0 ? '+' : ''}
      {delta.toFixed(decimals)} ₽
    </Text>
  );
}

/** Не дублировать точку, если курс не изменился (меньше шума и лишних setState). */
function rateHistoryAppendEps(v: number): number {
  return Math.max(1e-9 * Math.abs(v), 0.005);
}

function buildSparkGeometry(
  values: number[],
  width: number,
  height: number
): { d: string; lastX: number; lastY: number } | null {
  const raw = values?.filter((x) => Number.isFinite(x)) ?? [];
  const series = raw.length === 0 ? [] : raw.length === 1 ? [raw[0], raw[0]] : raw;
  if (series.length < 2) return null;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min;
  const pts = series.map((v, i) => {
    const x = (i / (series.length - 1)) * width;
    const t = span === 0 ? 0.5 : (v - min) / span;
    const y = height - 4 - t * (height - 8);
    return { x, y };
  });
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${pts[i].x.toFixed(2)} ${pts[i].y.toFixed(2)}`;
  }
  const last = pts[pts.length - 1]!;
  return { d, lastX: last.x, lastY: last.y };
}

function TrendSparkline({
  values,
  accent,
  width,
  height,
}: {
  values: number[];
  accent: string;
  width: number;
  height: number;
}) {
  const geom = buildSparkGeometry(values, width, height);
  if (!geom) {
    return (
      <View
        style={{
          width,
          height,
          borderRadius: 8,
          backgroundColor: accent + '18',
          borderWidth: 1,
          borderColor: accent + '44',
        }}
      />
    );
  }
  return (
    <View style={{ borderRadius: 8, overflow: 'hidden', backgroundColor: accent + '12' }}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Path
          d={geom.d}
          fill="none"
          stroke={accent}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Circle cx={geom.lastX} cy={geom.lastY} r={2.8} fill={accent} />
      </Svg>
    </View>
  );
}

function currencyQueryLabel(code: string): string {
  const map: Record<string, string> = {
    USD: 'доллар',
    EUR: 'евро',
    CNY: 'юань',
    GBP: 'фунт',
    JPY: 'иена',
    CHF: 'франк',
  };
  return map[code] ?? code;
}

function forecastSummary(code: string, current: number | null, values: number[], dayDelta: number | null): string {
  if (current == null || !Number.isFinite(current)) return 'Недостаточно данных для прогноза.';
  const series = values.filter((v) => Number.isFinite(v));
  if (series.length < 4) {
    if (dayDelta == null) return `Краткосрочно: нейтрально. По ${code} пока мало точек истории.`;
    if (Math.abs(dayDelta) < 1e-8) return `Краткосрочно: нейтрально. Курс ${code} стабилен.`;
    return dayDelta > 0
      ? `Краткосрочно: умеренный рост ${code} к рублю.`
      : `Краткосрочно: умеренное снижение ${code} к рублю.`;
  }
  const first = series[0]!;
  const last = series[series.length - 1]!;
  const mid = series[Math.floor(series.length / 2)]!;
  const shortTrend = priceDiffTrend(last, mid);
  const sessionTrend = priceDiffTrend(last, first);
  const pct = ((last - first) / Math.max(Math.abs(first), 1e-9)) * 100;
  if (shortTrend === 'up' && sessionTrend !== 'down') {
    return `Краткосрочно: рост ${code} к рублю (сессия ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%).`;
  }
  if (shortTrend === 'down' && sessionTrend !== 'up') {
    return `Краткосрочно: снижение ${code} к рублю (сессия ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%).`;
  }
  return `Краткосрочно: боковой диапазон по ${code}, выраженного импульса нет.`;
}

/** Прореживание ряда для мини-графика, чтобы рендер был легким. */
function compactSeries(values: number[], maxPoints: number): number[] {
  if (values.length <= maxPoints) return values;
  const out: number[] = [];
  const lastIdx = values.length - 1;
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.round((i / (maxPoints - 1)) * lastIdx);
    out.push(values[idx]!);
  }
  return out;
}

type CandlePoint = { open: number; high: number; low: number; close: number };

function bucketSizeByPeriod(days: 30 | 90 | 180 | 365): number {
  if (days <= 30) return 1;
  if (days <= 90) return 3;
  if (days <= 180) return 5;
  return 7;
}

function buildCandles(values: number[], bucketSize: number): CandlePoint[] {
  if (values.length < 2) return [];
  const out: CandlePoint[] = [];
  for (let i = 0; i < values.length; i += bucketSize) {
    const chunk = values.slice(i, i + bucketSize);
    if (chunk.length === 0) continue;
    const open = chunk[0]!;
    const close = chunk[chunk.length - 1]!;
    const high = Math.max(...chunk);
    const low = Math.min(...chunk);
    out.push({ open, high, low, close });
  }
  return out;
}

type FxSnapshot = { date: string; rates: Record<string, number> };

export function CbrRatesPanel({
  usdRub,
  eurRub,
  cnyRub,
  cbrRateDate,
  fxDayChange,
  compact,
}: Props) {
  const { hintsEnabled } = usePrefs();
  const { colors, isDark, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();

  const [collapsed, setCollapsed] = useState(false);
  const [pinned, setPinned] = useState<string[]>(DEFAULT_PINNED);
  const [primaryCode, setPrimaryCode] = useState(DEFAULT_PRIMARY);
  const [primaryHidden, setPrimaryHidden] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [popularCollapsed, setPopularCollapsed] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailCode, setDetailCode] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'chart' | 'forecast' | 'news'>('chart');
  const [detailNewsLoading, setDetailNewsLoading] = useState(false);
  const [detailNewsErr, setDetailNewsErr] = useState<string | null>(null);
  const [detailNews, setDetailNews] = useState<RssNewsItem[]>([]);
  const [detailChartLoading, setDetailChartLoading] = useState(false);
  const [detailChartErr, setDetailChartErr] = useState<string | null>(null);
  const [detailChartPoints, setDetailChartPoints] = useState<CbrHistoryPoint[]>([]);
  const [detailPeriodDays, setDetailPeriodDays] = useState<30 | 90 | 180 | 365>(90);
  const [detailChartMode, setDetailChartMode] = useState<'line' | 'candle'>('line');
  const [miniHistoryByCode, setMiniHistoryByCode] = useState<Record<string, number[]>>({});

  const [mapLoading, setMapLoading] = useState(true);
  const [mapErr, setMapErr] = useState<string | null>(null);
  const [ratesMap, setRatesMap] = useState<Record<string, number>>({});
  const [mapDate, setMapDate] = useState<string | null>(null);
  const [localDeltas, setLocalDeltas] = useState<Record<string, number | null>>({});
  const [historyByCode, setHistoryByCode] = useState<Record<string, number[]>>({});

  const primaryCodeRef = useRef(primaryCode);
  const pinnedRef = useRef(pinned);
  const favoritesRef = useRef(favorites);
  const mergedRatesRef = useRef<Record<string, number>>({});
  const usdRubRef = useRef(usdRub);
  const eurRubRef = useRef(eurRub);
  const cnyRubRef = useRef(cnyRub);
  const loadRatesInFlightRef = useRef(false);

  const pushHistoryFromMerged = useCallback((m: Record<string, number>) => {
    if (Object.keys(m).length === 0) return;
    setHistoryByCode((prev) => {
      const next = { ...prev };
      const track = new Set<string>([
        primaryCodeRef.current.toUpperCase(),
        ...pinnedRef.current,
        ...favoritesRef.current,
      ]);
      let changed = false;
      for (const code of track) {
        const v = m[code];
        if (v == null) continue;
        const arr = next[code] ?? [];
        const last = arr.length ? arr[arr.length - 1] : undefined;
        if (last !== undefined && Math.abs(v - last) < rateHistoryAppendEps(v)) {
          continue;
        }
        next[code] = [...arr, v].slice(-48);
        changed = true;
      }
      return changed ? next : prev;
    });
  }, []);

  useEffect(() => {
    void AsyncStorage.getItem(COLLAPSED_KEY).then((v) => {
      if (v === '1') setCollapsed(true);
    });
    void (async () => {
      try {
        const [pRaw, primRaw, hidRaw, favRaw] = await Promise.all([
          AsyncStorage.getItem(PINNED_KEY),
          AsyncStorage.getItem(PRIMARY_KEY),
          AsyncStorage.getItem(PRIMARY_HIDDEN_KEY),
          AsyncStorage.getItem(FAVORITES_KEY),
        ]);
        if (pRaw) {
          const parsed = JSON.parse(pRaw) as unknown;
          if (Array.isArray(parsed)) {
            const next = parsed
              .map((x) => (typeof x === 'string' ? x.trim().toUpperCase() : ''))
              .filter(Boolean);
            if (next.length > 0) setPinned(next);
          }
        }
        if (typeof primRaw === 'string' && primRaw.trim().length > 0) {
          setPrimaryCode(primRaw.trim().toUpperCase());
        }
        if (hidRaw === '1') setPrimaryHidden(true);
        if (favRaw) {
          const parsed = JSON.parse(favRaw) as unknown;
          if (Array.isArray(parsed)) {
            setFavorites(
              parsed.map((x) => (typeof x === 'string' ? x.trim().toUpperCase() : '')).filter(Boolean)
            );
          }
        }
      } catch {
        /* ignore */
      } finally {
        setHydrated(true);
      }
    })();
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(HISTORY_KEY);
        if (!raw) return;
        const p = JSON.parse(raw) as Record<string, unknown>;
        if (!p || typeof p !== 'object') return;
        const loaded: Record<string, number[]> = {};
        for (const [k, v] of Object.entries(p)) {
          if (Array.isArray(v) && v.every((x) => typeof x === 'number')) loaded[k] = v;
        }
        if (Object.keys(loaded).length === 0) return;
        setHistoryByCode((prev) => {
          const merged: Record<string, number[]> = { ...prev };
          for (const [k, arr] of Object.entries(loaded)) {
            const cur = merged[k] ?? [];
            const combined = cur.length === 0 ? arr : [...arr, ...cur];
            merged[k] = combined.slice(-48);
          }
          return merged;
        });
      } catch {
        /* ignore */
      }
    })();
  }, []);

  const loadRates = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent === true;
    if (loadRatesInFlightRef.current) return;
    loadRatesInFlightRef.current = true;
    if (!silent) {
      setMapErr(null);
      setMapLoading(true);
    }
    try {
      let prevSnap: FxSnapshot | null = null;
      try {
        const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
        if (raw) {
          const p = JSON.parse(raw) as FxSnapshot;
          if (p && typeof p.date === 'string' && p.rates && typeof p.rates === 'object') {
            prevSnap = p;
          }
        }
      } catch {
        /* ignore */
      }

      const { date, rates } = await fetchCbrDailyRatesMap();
      setRatesMap(rates);
      setMapDate(date || null);

      const deltas: Record<string, number | null> = {};
      const codes = Object.keys(rates);
      for (const code of codes) {
        const cur = rates[code];
        if (prevSnap && prevSnap.date && prevSnap.date !== date) {
          const old = prevSnap.rates[code];
          if (old != null && Number.isFinite(old) && Number.isFinite(cur)) {
            const d = cur - old;
            deltas[code] = Math.abs(d) < 1e-12 ? 0 : d;
          } else {
            deltas[code] = null;
          }
        } else if (prevSnap && prevSnap.date === date) {
          const old = prevSnap.rates[code];
          if (old != null && Number.isFinite(old) && Number.isFinite(cur)) {
            const d = cur - old;
            deltas[code] = Math.abs(d) < 1e-12 ? 0 : d;
          } else {
            deltas[code] = 0;
          }
        } else {
          deltas[code] = null;
        }
      }
      setLocalDeltas(deltas);

      await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ date, rates } satisfies FxSnapshot));

      const mergedWithProps: Record<string, number> = { ...rates };
      pushHistoryFromMerged(mergedWithProps);
    } catch (e) {
      if (!silent) {
        setMapErr(e instanceof Error ? e.message : 'Ошибка загрузки курсов');
        setRatesMap({});
      }
    } finally {
      if (!silent) setMapLoading(false);
      loadRatesInFlightRef.current = false;
    }
  }, [pushHistoryFromMerged]);

  useEffect(() => {
    void loadRates();
    const id = setInterval(() => {
      void loadRates({ silent: true });
    }, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [loadRates]);

  const mergedRates = useMemo(() => ratesMap, [ratesMap]);

  primaryCodeRef.current = primaryCode;
  pinnedRef.current = pinned;
  favoritesRef.current = favorites;
  mergedRatesRef.current = mergedRates;
  usdRubRef.current = usdRub;
  eurRubRef.current = eurRub;
  cnyRubRef.current = cnyRub;

  /** Точки графика каждые 5 с по текущим курсам (без лишних HTTP). mergedRatesRef обновляется каждый рендер. */
  useEffect(() => {
    const id = setInterval(() => {
      pushHistoryFromMerged(mergedRatesRef.current);
    }, 5000);
    return () => clearInterval(id);
  }, [pushHistoryFromMerged]);

  const displayDate = mapDate ?? cbrRateDate;

  const deltaFor = useCallback(
    (code: string): number | null => {
      return localDeltas[code] ?? null;
    },
    [localDeltas]
  );

  useEffect(() => {
    if (!detailOpen || !detailCode || detailTab !== 'news') return;
    const ac = new AbortController();
    let cancelled = false;
    void (async () => {
      setDetailNewsLoading(true);
      setDetailNewsErr(null);
      try {
        const query = `${currencyQueryLabel(detailCode)} курс рубль`;
        const items = await fetchGoogleNewsRss(query, 8, { signal: ac.signal });
        if (!cancelled) setDetailNews(items);
      } catch (e) {
        if (cancelled) return;
        setDetailNews([]);
        setDetailNewsErr(formatNewsFetchError(e));
      } finally {
        if (!cancelled) setDetailNewsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [detailOpen, detailCode, detailTab]);

  useEffect(() => {
    if (!detailOpen || !detailCode) return;
    let cancelled = false;
    void (async () => {
      setDetailChartLoading(true);
      setDetailChartErr(null);
      try {
        const points = await fetchCbrCurrencyHistory(detailCode, detailPeriodDays);
        if (!cancelled) setDetailChartPoints(points);
      } catch (e) {
        if (cancelled) return;
        setDetailChartPoints([]);
        setDetailChartErr(e instanceof Error ? e.message : 'Ошибка загрузки графика');
      } finally {
        if (!cancelled) setDetailChartLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [detailOpen, detailCode, detailPeriodDays]);

  useEffect(() => {
    if (!hydrated) return;
    void AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(historyByCode)).catch(() => {});
  }, [historyByCode, hydrated]);

  const toggle = useCallback(() => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setCollapsed((c) => {
      const next = !c;
      void AsyncStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
      return next;
    });
  }, []);

  const persistPinned = useCallback((next: string[]) => {
    void AsyncStorage.setItem(PINNED_KEY, JSON.stringify(next));
  }, []);

  const persistPrimary = useCallback((code: string, hidden: boolean) => {
    void AsyncStorage.setItem(PRIMARY_KEY, code);
    void AsyncStorage.setItem(PRIMARY_HIDDEN_KEY, hidden ? '1' : '0');
  }, []);

  const persistFavorites = useCallback((next: string[]) => {
    void AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  }, []);

  const availableCodes = useMemo(() => Object.keys(mergedRates).sort((a, b) => a.localeCompare(b)), [mergedRates]);

  const safePinned = useMemo(
    () => pinned.filter((c) => mergedRates[c] != null),
    [pinned, mergedRates]
  );

  const primaryResolved = useMemo(() => {
    const p = primaryCode.toUpperCase();
    if (mergedRates[p] != null) return p;
    return safePinned[0] ?? availableCodes[0] ?? 'USD';
  }, [primaryCode, mergedRates, safePinned, availableCodes]);

  const listCodes = useMemo(() => {
    const prim = primaryResolved;
    if (primaryHidden) return safePinned;
    return safePinned.filter((c) => c !== prim);
  }, [safePinned, primaryResolved, primaryHidden]);

  const tableCodes = useMemo(() => {
    const s = new Set<string>(listCodes);
    if (!primaryHidden && mergedRates[primaryResolved] != null) s.add(primaryResolved);
    return s;
  }, [listCodes, primaryHidden, mergedRates, primaryResolved]);

  const openCurrencyDetail = useCallback(
    (code: string) => {
      const c = code.toUpperCase();
      if (!tableCodes.has(c)) {
        Alert.alert('Валюта не добавлена', 'Добавьте валюту в таблицу, чтобы открыть подробное окно.');
        return;
      }
      setDetailCode(c);
      setDetailTab('chart');
      setDetailChartMode('line');
      setDetailPeriodDays(90);
      setDetailOpen(true);
    },
    [tableCodes]
  );

  useEffect(() => {
    const codes = Array.from(tableCodes);
    if (codes.length === 0) return;
    const toLoad = codes.filter((c) => !miniHistoryByCode[c] || miniHistoryByCode[c]!.length < 2);
    if (toLoad.length === 0) return;
    let cancelled = false;
    void (async () => {
      const loadedEntries = await Promise.all(
        toLoad.map(async (code) => {
          try {
            const points = await fetchCbrCurrencyHistory(code, 120);
            const values = compactSeries(
              points.map((p) => p.value).filter((v) => Number.isFinite(v)),
              24
            );
            return [code, values] as const;
          } catch {
            return [code, [] as number[]] as const;
          }
        })
      );
      if (cancelled) return;
      setMiniHistoryByCode((prev) => {
        const next = { ...prev };
        for (const [code, values] of loadedEntries) {
          if (values.length > 1) next[code] = values;
        }
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [tableCodes, miniHistoryByCode]);

  const miniLine = useMemo(() => {
    const parts: string[] = [];
    if (!primaryHidden && mergedRates[primaryResolved] != null) {
      const v = mergedRates[primaryResolved]!;
      parts.push(`${primaryResolved} ${v.toFixed(rateDecimals(primaryResolved, v))}`);
    }
    for (const c of listCodes.slice(0, 4)) {
      const v = mergedRates[c];
      if (v == null) continue;
      parts.push(`${c} ${v.toFixed(rateDecimals(c, v))}`);
    }
    return parts.join('  ·  ');
  }, [primaryHidden, mergedRates, primaryResolved, listCodes]);

  const addToPinned = useCallback(
    (code: string) => {
      const c = code.toUpperCase();
      if (mergedRates[c] == null) return;
      setPinned((prev) => {
        if (prev.includes(c)) return prev;
        const next = [...prev, c];
        persistPinned(next);
        return next;
      });
    },
    [mergedRates, persistPinned]
  );

  const removeFromPinned = useCallback(
    (code: string) => {
      const c = code.toUpperCase();
      setPinned((prev) => {
        if (!prev.includes(c)) return prev;
        if (prev.length <= 1) {
          Alert.alert('Нужна хотя бы одна валюта в списке');
          return prev;
        }
        const next = prev.filter((x) => x !== c);
        persistPinned(next);
        return next;
      });
    },
    [persistPinned]
  );

  const toggleFavorite = useCallback(
    (code: string) => {
      const c = code.toUpperCase();
      setFavorites((prev) => {
        const next = prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c];
        persistFavorites(next);
        return next;
      });
    },
    [persistFavorites]
  );

  const setAsPrimary = useCallback(
    (code: string) => {
      const c = code.toUpperCase();
      if (mergedRates[c] == null) return;
      setPrimaryCode(c);
      setPrimaryHidden(false);
      persistPrimary(c, false);
      setPinned((prev) => {
        if (prev.includes(c)) return prev;
        const next = [...prev, c];
        persistPinned(next);
        return next;
      });
    },
    [mergedRates, persistPinned, persistPrimary]
  );

  const excludePrimary = useCallback(() => {
    setPrimaryHidden(true);
    persistPrimary(primaryResolved, true);
  }, [primaryResolved, persistPrimary]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          marginTop: compact ? 8 : 12,
          borderRadius: 16,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.card,
          overflow: 'hidden',
          ...softElevation(isDark),
        },
        head: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingVertical: compact ? 10 : 12,
          paddingHorizontal: 14,
          backgroundColor: colors.card,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        headLeft: { flex: 1, paddingRight: 8 },
        headTitle: { color: colors.text, fontSize: compact ? 14 : 15, fontWeight: '900' },
        headSub: { color: colors.muted, fontSize: 11, marginTop: 3, fontWeight: '600' },
        chevron: { color: colors.blue, fontSize: 18, fontWeight: '900', paddingLeft: 8 },
        headRight: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 8 },
        btnText: { color: colors.blue, fontWeight: '900', fontSize: 13 },
        hero: {
          marginHorizontal: 14,
          marginTop: 12,
          marginBottom: 4,
          padding: 14,
          borderRadius: 14,
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.border,
        },
        heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
        heroLabel: { color: colors.muted, fontSize: 11, fontWeight: '800' },
        heroCode: { color: colors.text, fontSize: 26, fontWeight: '900', marginTop: 4 },
        heroRate: { color: colors.text, fontSize: 22, fontWeight: '800', marginTop: 6 },
        heroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 12 },
        row: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingVertical: 10,
          paddingHorizontal: 14,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        rowLast: { borderBottomWidth: 0 },
        sym: { color: colors.muted, fontSize: 11, fontWeight: '800', width: 44 },
        rate: {
          color: colors.text,
          fontSize: compact ? 15 : 16,
          fontWeight: '800',
          flex: 1,
          textAlign: 'right',
          paddingRight: 8,
        },
        sparkMini: { width: 72, height: 28 },
        hint: { paddingHorizontal: 14, paddingBottom: 10, paddingTop: 2 },
        hintText: { color: colors.muted, fontSize: 10, fontWeight: '600', lineHeight: 14 },
        mini: { paddingHorizontal: 14, paddingBottom: 12, paddingTop: 0 },
        miniText: { color: colors.muted, fontSize: 11, fontWeight: '600' },
        addBtn: {
          marginHorizontal: 14,
          marginTop: 8,
          marginBottom: 12,
          paddingVertical: 12,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.blue,
          backgroundColor: colors.blue + '14',
          alignItems: 'center',
        },
        addBtnText: { color: colors.blue, fontWeight: '900', fontSize: 15 },
        modalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        modalCard: {
          borderTopLeftRadius: 18,
          borderTopRightRadius: 18,
          paddingHorizontal: 16,
          paddingTop: 12,
          maxHeight: '88%',
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: modalSurface(colors.card),
        },
        modalTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
        search: {
          marginTop: 10,
          marginBottom: 8,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
          color: colors.text,
          fontWeight: '600',
        },
        sectionTitle: {
          color: colors.muted,
          fontSize: 12,
          fontWeight: '900',
          marginTop: 12,
          marginBottom: 6,
          textTransform: 'uppercase',
        },
        modalRow: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 10,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
          gap: 8,
        },
      }),
    [colors, compact, isDark, modalBackdrop, modalSurface]
  );

  const popularAvailable = useMemo(
    () => POPULAR_PRESET.filter((c) => mergedRates[c] != null),
    [mergedRates]
  );

  const favoritesAvailable = useMemo(
    () => favorites.filter((c) => mergedRates[c] != null).sort((a, b) => a.localeCompare(b)),
    [favorites, mergedRates]
  );

  const filteredAll = useMemo(() => {
    const q = search.trim().toUpperCase();
    if (!q) return availableCodes;
    return availableCodes.filter((c) => c.includes(q));
  }, [availableCodes, search]);

  /** В «Все валюты» не дублируем блоки «Избранное» и «Популярные». */
  const allRestCodes = useMemo(() => {
    const pop = new Set(popularAvailable);
    const fav = new Set(favoritesAvailable);
    return filteredAll.filter((c) => !pop.has(c) && !fav.has(c));
  }, [filteredAll, popularAvailable, favoritesAvailable]);

  const modalAllList = useMemo(
    () => (search.trim() ? filteredAll : allRestCodes),
    [search, filteredAll, allRestCodes]
  );

  const sparkLineAccent = useCallback(
    (code: string) => {
      const d = deltaFor(code);
      if (d == null || Math.abs(d) < 1e-8) return colors.muted;
      return d >= 0 ? colors.green : colors.red;
    },
    [deltaFor, colors]
  );

  const detailRate = detailCode ? mergedRates[detailCode] ?? null : null;
  const detailHistory = detailCode ? historyByCode[detailCode] ?? [] : [];
  const detailDelta = detailCode ? deltaFor(detailCode) : null;
  const detailChartValues = useMemo(
    () => detailChartPoints.map((p) => p.value).filter((v) => Number.isFinite(v)),
    [detailChartPoints]
  );
  const detailCandles = useMemo(
    () => buildCandles(detailChartValues, bucketSizeByPeriod(detailPeriodDays)),
    [detailChartValues, detailPeriodDays]
  );
  const detailLineWidth = useMemo(
    () => Math.max(320, Math.max(2, detailChartValues.length) * 10),
    [detailChartValues.length]
  );
  const detailCandleWidth = useMemo(
    () => Math.max(320, Math.max(2, detailCandles.length) * 14),
    [detailCandles.length]
  );
  const detailForecast = detailCode
    ? forecastSummary(
        detailCode,
        detailRate,
        detailChartValues.length > 0 ? detailChartValues : detailHistory,
        detailDelta
      )
    : '—';

  if (!mapLoading && !mapErr && Object.keys(mergedRates).length === 0) {
    return null;
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Pressable style={styles.headLeft} onPress={toggle} accessibilityRole="button">
          <Text style={styles.headTitle}>Курсы ЦБ РФ</Text>
          <Text style={styles.headSub}>
            {displayDate ? `на ${displayDate}` : 'официальные курсы'}
            {' · '}
            обновление каждые 5 минут
          </Text>
        </Pressable>
        <Pressable onPress={toggle} hitSlop={8} accessibilityLabel="Свернуть/развернуть">
          <Text style={styles.chevron}>{collapsed ? '▸' : '▾'}</Text>
        </Pressable>
      </View>

      {mapLoading && !collapsed ? (
        <View style={{ padding: 16, alignItems: 'center' }}>
          <ActivityIndicator color={colors.blue} />
        </View>
      ) : null}

      {mapErr ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
          <Text style={{ color: colors.red, fontSize: 12, fontWeight: '600' }}>{mapErr}</Text>
          <Pressable onPress={() => void loadRates()} style={{ marginTop: 8, alignSelf: 'flex-start' }}>
            <Text style={styles.btnText}>Повторить</Text>
          </Pressable>
        </View>
      ) : null}

      {collapsed ? (
        <View style={styles.mini}>
          <Text style={styles.miniText} numberOfLines={3}>
            {miniLine || '—'}
          </Text>
        </View>
      ) : (
        <>
          {!primaryHidden && mergedRates[primaryResolved] != null ? (
            <View style={styles.hero}>
              <View style={styles.heroTop}>
                <Pressable style={{ flex: 1 }} onPress={() => openCurrencyDetail(primaryResolved)}>
                  <Text style={styles.heroLabel}>Основная валюта</Text>
                  <Text style={styles.heroCode}>{primaryResolved}</Text>
                  <Text style={styles.heroRate}>
                    {mergedRates[primaryResolved]!.toFixed(rateDecimals(primaryResolved, mergedRates[primaryResolved]!))} ₽
                  </Text>
                </Pressable>
                <Pressable
                  onPress={excludePrimary}
                  hitSlop={8}
                  accessibilityLabel="Скрыть блок основной валюты"
                >
                  <Text style={{ color: colors.muted, fontWeight: '800', fontSize: 12 }}>Скрыть</Text>
                </Pressable>
              </View>
              <View style={styles.heroRow}>
                <DeltaText
                  delta={deltaFor(primaryResolved)}
                  decimals={rateDecimals(primaryResolved, mergedRates[primaryResolved]!)}
                  mutedColor={colors.muted}
                  green={colors.green}
                  red={colors.red}
                />
                <TrendSparkline
                  values={miniHistoryByCode[primaryResolved] ?? historyByCode[primaryResolved] ?? []}
                  accent={sparkLineAccent(primaryResolved)}
                  width={140}
                  height={40}
                />
              </View>
              <Text style={{ color: colors.muted, fontSize: 10, fontWeight: '600', marginTop: 6 }}>
                Слева — к предыдущему дню ЦБ · справа — динамика за сессию (цвет по ▲▼)
              </Text>
            </View>
          ) : !primaryHidden ? null : (
            <View style={{ paddingHorizontal: 14, paddingTop: 8 }}>
              <Pressable
                onPress={() => {
                  setPrimaryHidden(false);
                  persistPrimary(primaryResolved, false);
                }}
              >
                <Text style={styles.btnText}>Показать блок основной валюты ({primaryResolved})</Text>
              </Pressable>
            </View>
          )}

          {listCodes.map((code, idx) => {
            const last = idx === listCodes.length - 1;
            const v = mergedRates[code]!;
            const delta = deltaFor(code);
            const dec = rateDecimals(code, v);
            const hist = miniHistoryByCode[code] ?? historyByCode[code] ?? [];
            return (
              <Pressable
                key={code}
                style={[styles.row, last && styles.rowLast]}
                onPress={() => openCurrencyDetail(code)}
              >
                <Text style={styles.sym} numberOfLines={1}>
                  {code}
                </Text>
                <Text style={styles.rate}>{v.toFixed(dec)} ₽</Text>
                <DeltaText delta={delta} decimals={dec} mutedColor={colors.muted} green={colors.green} red={colors.red} />
                <TrendSparkline values={hist} accent={sparkLineAccent(code)} width={72} height={28} />
              </Pressable>
            );
          })}

          <Pressable style={styles.addBtn} onPress={() => setModalOpen(true)} accessibilityRole="button">
            <Text style={styles.addBtnText}>+ Добавить валюту</Text>
          </Pressable>

          {hintsEnabled ? (
            <View style={styles.hint}>
              <Text style={styles.hintText}>
                «Скрыть» скрывает только крупный блок основной валюты. Повторяющийся курс подряд в график не добавляется.
              </Text>
            </View>
          ) : null}
        </>
      )}

      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setModalOpen(false)}>
          <Pressable style={[styles.modalCard, { paddingBottom: Math.max(16, insets.bottom + 12) }]} onPress={(e) => e.stopPropagation()}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.modalTitle}>Валюты ЦБ</Text>
              <Pressable onPress={() => setModalOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={26} color={colors.muted} />
              </Pressable>
            </View>
            <TextInput
              style={styles.search}
              placeholder="Поиск по коду (GBP, JPY…)"
              placeholderTextColor={colors.muted}
              value={search}
              onChangeText={setSearch}
              autoCapitalize="characters"
              autoCorrect={false}
            />

            <ScrollView
              style={{ maxHeight: 420 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {favoritesAvailable.length > 0 ? (
                <>
                  <Text style={styles.sectionTitle}>Избранное</Text>
                  {favoritesAvailable.map((code) => (
                    <CurrencyModalRow
                      key={`fav-${code}`}
                      code={code}
                      rate={mergedRates[code]!}
                      isPinned={safePinned.includes(code)}
                      isFavorite
                      colors={colors}
                      onToggleStar={() => toggleFavorite(code)}
                      onTogglePin={() => (safePinned.includes(code) ? removeFromPinned(code) : addToPinned(code))}
                      onSetPrimary={() => {
                        setAsPrimary(code);
                        setModalOpen(false);
                      }}
                    />
                  ))}
                </>
              ) : null}

              <Pressable
                onPress={() => setPopularCollapsed((v) => !v)}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                accessibilityRole="button"
                accessibilityLabel="Свернуть или развернуть популярные валюты"
              >
                <Text style={styles.sectionTitle}>Популярные</Text>
                <Text style={{ color: colors.muted, fontSize: 15, fontWeight: '900' }}>
                  {popularCollapsed ? '▸' : '▾'}
                </Text>
              </Pressable>
              {!popularCollapsed
                ? popularAvailable.map((code) => (
                    <CurrencyModalRow
                      key={`pop-${code}`}
                      code={code}
                      rate={mergedRates[code]!}
                      isPinned={safePinned.includes(code)}
                      isFavorite={favorites.includes(code)}
                      colors={colors}
                      onToggleStar={() => toggleFavorite(code)}
                      onTogglePin={() =>
                        safePinned.includes(code) ? removeFromPinned(code) : addToPinned(code)
                      }
                      onSetPrimary={() => {
                        setAsPrimary(code);
                        setModalOpen(false);
                      }}
                    />
                  ))
                : null}

              <Text style={styles.sectionTitle}>Все валюты</Text>
              {modalAllList.map((code) => (
                <CurrencyModalRow
                  key={`all-${code}`}
                  code={code}
                  rate={mergedRates[code]!}
                  isPinned={safePinned.includes(code)}
                  isFavorite={favorites.includes(code)}
                  colors={colors}
                  onToggleStar={() => toggleFavorite(code)}
                  onTogglePin={() => (safePinned.includes(code) ? removeFromPinned(code) : addToPinned(code))}
                  onSetPrimary={() => {
                    setAsPrimary(code);
                    setModalOpen(false);
                  }}
                />
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={detailOpen} transparent animationType="slide" onRequestClose={() => setDetailOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setDetailOpen(false)}>
          <Pressable
            style={[styles.modalCard, { paddingBottom: Math.max(16, insets.bottom + 12) }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.modalTitle}>Валюта {detailCode ?? ''}</Text>
              <Pressable onPress={() => setDetailOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={26} color={colors.muted} />
              </Pressable>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              {([
                ['chart', 'График'],
                ['forecast', 'Прогноз'],
                ['news', 'Новости'],
              ] as const).map(([id, label]) => (
                <Pressable
                  key={id}
                  onPress={() => setDetailTab(id)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: detailTab === id ? colors.blue : colors.border,
                    backgroundColor: detailTab === id ? colors.blue + '18' : colors.bg,
                  }}
                >
                  <Text style={{ color: detailTab === id ? colors.blue : colors.text, fontWeight: '800' }}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {detailTab === 'chart' ? (
              <View style={{ marginTop: 12 }}>
                <Text style={{ color: colors.text, fontSize: 22, fontWeight: '900' }}>
                  {detailRate != null && detailCode
                    ? `${detailRate.toFixed(rateDecimals(detailCode, detailRate))} ₽`
                    : '—'}
                </Text>
                <View style={{ marginTop: 8 }}>
                  <DeltaText
                    delta={detailDelta}
                    decimals={detailRate != null && detailCode ? rateDecimals(detailCode, detailRate) : 2}
                    mutedColor={colors.muted}
                    green={colors.green}
                    red={colors.red}
                  />
                </View>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  {([30, 90, 180, 365] as const).map((d) => (
                    <Pressable
                      key={d}
                      onPress={() => {
                        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                        setDetailPeriodDays(d);
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: detailPeriodDays === d ? colors.blue : colors.border,
                        backgroundColor: detailPeriodDays === d ? colors.blue + '16' : colors.bg,
                      }}
                    >
                      <Text style={{ color: detailPeriodDays === d ? colors.blue : colors.text, fontWeight: '800' }}>
                        {d === 365 ? '1г' : `${Math.round(d / 30)}м`}
                      </Text>
                    </Pressable>
                  ))}
                  <Pressable
                    onPress={() => {
                      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                      setDetailChartMode((m) => (m === 'line' ? 'candle' : 'line'));
                    }}
                    style={{
                      marginLeft: 4,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: colors.blue,
                      backgroundColor: colors.blue + '16',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Ionicons
                      name={detailChartMode === 'line' ? 'stats-chart-outline' : 'bar-chart-outline'}
                      size={16}
                      color={colors.blue}
                    />
                    <Text style={{ color: colors.blue, fontWeight: '900' }}>
                      {detailChartMode === 'line' ? 'Линия' : 'Свечи'}
                    </Text>
                  </Pressable>
                </View>
                <View style={{ marginTop: 12 }}>
                  {detailChartLoading ? (
                    <View style={{ paddingVertical: 12 }}>
                      <ActivityIndicator color={colors.blue} />
                    </View>
                  ) : null}
                  {detailChartErr ? (
                    <Text style={{ color: colors.red, fontSize: 12, fontWeight: '600', marginBottom: 8 }}>
                      {detailChartErr}
                    </Text>
                  ) : null}
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    decelerationRate="fast"
                    bounces
                    alwaysBounceHorizontal
                  >
                    {detailChartMode === 'line' ? (
                      <TrendSparkline
                        values={detailChartValues.length > 0 ? detailChartValues : detailHistory}
                        accent="#ef4444"
                        width={detailLineWidth}
                        height={120}
                      />
                    ) : (
                      <View
                        style={{
                          borderRadius: 8,
                          overflow: 'hidden',
                          backgroundColor: colors.card,
                          borderWidth: 1,
                          borderColor: colors.border,
                        }}
                      >
                        <Svg width={detailCandleWidth} height={120} viewBox={`0 0 ${detailCandleWidth} 120`}>
                          {(() => {
                            const candles = detailCandles;
                            if (candles.length === 0) return null;
                            const highs = candles.map((c) => c.high);
                            const lows = candles.map((c) => c.low);
                            const min = Math.min(...lows);
                            const max = Math.max(...highs);
                            const span = Math.max(max - min, 1e-9);
                            const w = 8;
                            const step = 14;
                            return candles.map((c, i) => {
                              const x = i * step + 7;
                              const yHigh = 112 - ((c.high - min) / span) * 104;
                              const yLow = 112 - ((c.low - min) / span) * 104;
                              const yOpen = 112 - ((c.open - min) / span) * 104;
                              const yClose = 112 - ((c.close - min) / span) * 104;
                              const top = Math.min(yOpen, yClose);
                              const h = Math.max(2, Math.abs(yClose - yOpen));
                              const color = c.close >= c.open ? '#10b981' : '#ef4444';
                              return (
                                <React.Fragment key={`cndl-${i}`}>
                                  <Line x1={x} y1={yHigh} x2={x} y2={yLow} stroke={color} strokeWidth={1.2} />
                                  <Rect x={x - w / 2} y={top} width={w} height={h} fill={color} />
                                </React.Fragment>
                              );
                            });
                          })()}
                        </Svg>
                      </View>
                    )}
                  </ScrollView>
                  {detailChartPoints.length > 1 ? (
                    <Text style={{ color: colors.muted, fontSize: 11, marginTop: 8 }}>
                      История ЦБ: {detailChartPoints[0]!.date} — {detailChartPoints[detailChartPoints.length - 1]!.date}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}

            {detailTab === 'forecast' ? (
              <View style={{ marginTop: 12, gap: 8 }}>
                <Text style={{ color: colors.text, fontSize: 15, fontWeight: '800' }}>Краткий прогноз</Text>
                <Text style={{ color: colors.text, fontSize: 14, lineHeight: 21 }}>{detailForecast}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  Прогноз ориентировочный: по последним точкам графика и дневной дельте; не является инвестрекомендацией.
                </Text>
              </View>
            ) : null}

            {detailTab === 'news' ? (
              <ScrollView style={{ marginTop: 12, maxHeight: 360 }} keyboardShouldPersistTaps="handled">
                {detailNewsLoading ? (
                  <View style={{ paddingVertical: 12 }}>
                    <ActivityIndicator color={colors.blue} />
                  </View>
                ) : null}
                {detailNewsErr ? (
                  <Text style={{ color: colors.red, fontSize: 12, fontWeight: '600' }}>{detailNewsErr}</Text>
                ) : null}
                {!detailNewsLoading && !detailNewsErr && detailNews.length === 0 ? (
                  <Text style={{ color: colors.muted, fontSize: 13 }}>Новости не найдены.</Text>
                ) : null}
                {detailNews.map((n) => (
                  <Pressable
                    key={`${n.link}-${n.pubDate ?? ''}`}
                    onPress={() => {
                      void Linking.openURL(n.link).catch(() => {});
                    }}
                    style={{
                      paddingVertical: 10,
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.border,
                    }}
                  >
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{n.title}</Text>
                    {n.pubDate ? (
                      <Text style={{ color: colors.muted, marginTop: 3, fontSize: 11 }}>{n.pubDate}</Text>
                    ) : null}
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function CurrencyModalRow({
  code,
  rate,
  isPinned,
  isFavorite,
  colors,
  onToggleStar,
  onTogglePin,
  onSetPrimary,
}: {
  code: string;
  rate: number;
  isPinned: boolean;
  isFavorite: boolean;
  colors: { text: string; muted: string; border: string; blue: string; bg: string; green: string; red: string };
  onToggleStar: () => void;
  onTogglePin: () => void;
  onSetPrimary: () => void;
}) {
  const dec = rateDecimals(code, rate);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, gap: 6 }}>
      <Pressable onPress={onToggleStar} hitSlop={8} accessibilityLabel={isFavorite ? 'Убрать из избранного' : 'В избранное'}>
        <Ionicons name={isFavorite ? 'star' : 'star-outline'} size={22} color={isFavorite ? '#f5a623' : colors.muted} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: colors.text, fontWeight: '900', fontSize: 16 }}>{code}</Text>
        <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '600' }}>{rate.toFixed(dec)} ₽</Text>
      </View>
      <Pressable onPress={onTogglePin} style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
        <Text style={{ color: isPinned ? colors.blue : colors.muted, fontWeight: '900' }}>{isPinned ? '✓' : '+'}</Text>
      </Pressable>
      <Pressable onPress={onSetPrimary} style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
        <Text style={{ color: colors.blue, fontWeight: '800', fontSize: 12 }}>★ основн.</Text>
      </Pressable>
    </View>
  );
}
