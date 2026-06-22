import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FEATURE_FLAGS } from '../constants/featureFlags';
import { SoftSurface } from '../components/ui/SoftSurface';
import { usePrefs } from '../context/PrefsContext';
import { usePortfolio } from '../context/PortfolioContext';
import { useTheme } from '../context/ThemeContext';
import {
  addPriceAlert,
  loadPriceAlerts,
  removePriceAlert,
  setPriceAlertArmed,
  type PriceAlertRule,
} from '../services/priceAlertStorage';
import { cardElevation } from '../theme/elevation';
import { formatMoney } from '../utils/format';
import { summarizeFifoAndDividends } from '../utils/fifoRealizedPnl';
import {
  clearPortfolioSnapshot,
  loadPortfolioSnapshot,
  savePortfolioSnapshot,
} from '../utils/portfolioSnapshotStorage';
import { isDividendTransaction } from '../types';
import type { Market } from '../types';

const RISK_MARKETS: Market[] = ['moex', 'crypto', 'global', 'metals', 'futures', 'funds'];

function isRiskMarket(m: Market): boolean {
  return RISK_MARKETS.includes(m);
}

export function PortfolioHealthScreen() {
  const insets = useSafeAreaInsets();
  const { colors, isDark, tokens, modalBackdrop, modalSurface } = useTheme();
  const {
    portfolioDisplayCurrency,
    portfolioTargetEquityPct,
    portfolioTargetCashMinPct,
    setPortfolioTargetEquityPct,
    setPortfolioTargetCashMinPct,
  } = usePrefs();
  const {
    holdings,
    transactions,
    lastPrices,
    portfolioInDisplay,
    quoteRefreshMeta,
    refreshLastPrices,
    usdRub,
  } = usePortfolio();

  const [alerts, setAlerts] = useState<PriceAlertRule[]>([]);
  const [snap, setSnap] = useState<Awaited<ReturnType<typeof loadPortfolioSnapshot>>>(null);
  const [goalEqStr, setGoalEqStr] = useState(portfolioTargetEquityPct != null ? String(portfolioTargetEquityPct) : '');
  const [goalCashStr, setGoalCashStr] = useState(
    portfolioTargetCashMinPct != null ? String(portfolioTargetCashMinPct) : ''
  );
  const [alertOpen, setAlertOpen] = useState(false);
  const [alertHoldingIdx, setAlertHoldingIdx] = useState(0);
  const [alertKind, setAlertKind] = useState<'gte' | 'lte'>('gte');
  const [alertThresholdStr, setAlertThresholdStr] = useState('');

  const reloadAlerts = useCallback(() => {
    void loadPriceAlerts().then(setAlerts);
  }, []);

  React.useEffect(() => {
    reloadAlerts();
    void loadPortfolioSnapshot().then(setSnap);
  }, [reloadAlerts]);

  const fifo = useMemo(() => summarizeFifoAndDividends(transactions), [transactions]);

  const allocation = useMemo(() => {
    const rate = usdRub ?? 90;
    const useUsd = portfolioDisplayCurrency === 'USD';
    const map: Partial<Record<Market, number>> = {};
    let riskVal = 0;
    let posTotal = 0;
    for (const h of holdings) {
      const px = lastPrices[h.key] ?? h.avgCost;
      const valNative = h.quantity * px;
      const valDisplay = useUsd
        ? h.settlement === 'USD'
          ? valNative
          : valNative / rate
        : h.settlement === 'RUB'
          ? valNative
          : valNative * rate;
      posTotal += valDisplay;
      map[h.market] = (map[h.market] ?? 0) + valDisplay;
      if (isRiskMarket(h.market)) riskVal += valDisplay;
    }
    const te = portfolioInDisplay.totalEquity || 1;
    const cashPct = (portfolioInDisplay.cashFree / te) * 100;
    const riskOfEquity = (riskVal / te) * 100;
    const posPct = (portfolioInDisplay.positionsValue / te) * 100;
    return { map, cashPct, riskOfEquity, posPct, te };
  }, [holdings, lastPrices, portfolioDisplayCurrency, portfolioInDisplay, usdRub]);

  const dividendRows = useMemo(() => {
    const divs = transactions.filter(isDividendTransaction);
    const byMonth = new Map<string, typeof divs>();
    for (const d of divs) {
      const dt = new Date(d.at);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const arr = byMonth.get(key) ?? [];
      arr.push(d);
      byMonth.set(key, arr);
    }
    return [...byMonth.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [transactions]);

  const ccy = portfolioDisplayCurrency;

  const onShareAllocation = async () => {
    const lines: string[] = ['Диверсификация (портфель):'];
    lines.push(`Кэш: ${allocation.cashPct.toFixed(1)}%`);
    lines.push(`Позиции: ${allocation.posPct.toFixed(1)}%`);
    lines.push(`Рисковые сегменты (оценка): ${allocation.riskOfEquity.toFixed(1)}% капитала`);
    for (const [m, v] of Object.entries(allocation.map)) {
      if (!v) continue;
      const pctTe = (v / allocation.te) * 100;
      lines.push(`· ${m}: ${pctTe.toFixed(1)}%`);
    }
    try {
      await Share.share({ message: lines.join('\n'), title: 'Портфель' });
    } catch {
      /* ignore */
    }
  };

  const onSaveSnapshot = async () => {
    await savePortfolioSnapshot({
      savedAt: new Date().toISOString(),
      displayCurrency: portfolioDisplayCurrency,
      totalEquity: portfolioInDisplay.totalEquity,
      positionsValue: portfolioInDisplay.positionsValue,
      cashFree: portfolioInDisplay.cashFree,
      unrealizedPnl: portfolioInDisplay.unrealizedPnl,
      holdingKeys: holdings.map((h) => h.key),
    });
    void loadPortfolioSnapshot().then(setSnap);
    Alert.alert('Снимок', 'Сохранён для сравнения «что если».');
  };

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        scroll: { paddingHorizontal: tokens.space.md, paddingTop: tokens.space.md, paddingBottom: 120 },
        title: { color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: tokens.space.sm },
        card: { padding: tokens.space.lg, marginBottom: tokens.space.md, ...cardElevation(isDark) },
        label: { color: colors.muted, fontSize: 13, fontWeight: '600' },
        value: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: 4 },
        rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
        btn: {
          marginTop: tokens.space.sm,
          paddingVertical: tokens.space.md,
          borderRadius: tokens.radii.md,
          backgroundColor: colors.blue,
          alignItems: 'center',
        },
        btnText: { color: '#fff', fontWeight: '800' },
        btnGhost: { backgroundColor: colors.surfaceMuted, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
        btnGhostText: { color: colors.text, fontWeight: '800' },
        warn: {
          padding: tokens.space.md,
          borderRadius: tokens.radii.md,
          backgroundColor: 'rgba(180, 83, 9, 0.12)',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          marginBottom: tokens.space.md,
        },
        warnText: { color: colors.text, fontSize: 13, lineHeight: 18 },
        hint: { color: colors.muted, fontSize: 12, marginTop: 6, lineHeight: 17 },
        pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.surfaceMuted },
        modalBackdrop: { flex: 1, backgroundColor: modalBackdrop, justifyContent: 'flex-end' },
        modalCard: {
          backgroundColor: modalSurface(colors.card),
          padding: tokens.space.lg,
          borderTopLeftRadius: tokens.radii.xl,
          borderTopRightRadius: tokens.radii.xl,
        },
        input: {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          padding: 12,
          marginTop: 8,
          color: colors.text,
          backgroundColor: colors.bg,
          fontSize: 16,
        },
      }),
    [colors, isDark, tokens, modalBackdrop, modalSurface]
  );

  if (!FEATURE_FLAGS.portfolioHealth) {
    return (
      <View style={[styles.root, { padding: tokens.space.lg }]}>
        <Text style={styles.title}>Здоровье портфеля</Text>
        <Text style={styles.hint}>Экран отключён в constants/featureFlags.ts</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.scroll, { paddingTop: Math.max(insets.top, tokens.space.md) }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Здоровье портфеля</Text>

        {quoteRefreshMeta && quoteRefreshMeta.failures > 0 ? (
          <View style={styles.warn}>
            <Text style={styles.warnText}>
              Часть котировок подставлена из цены входа (сеть или лимиты API): {quoteRefreshMeta.failures} из{' '}
              {quoteRefreshMeta.total}. Потяните обновление на главной или здесь.
            </Text>
            <Pressable style={[styles.btn, { marginTop: 10 }]} onPress={() => void refreshLastPrices()}>
              <Text style={styles.btnText}>Обновить котировки</Text>
            </Pressable>
          </View>
        ) : null}

        <SoftSurface variant="card" style={styles.card}>
          <Text style={styles.label}>Цели распределения (настройки)</Text>
          <Text style={styles.hint}>Целевая доля рисковых активов и минимум кэша — подсказка, не совет.</Text>
          <Text style={[styles.label, { marginTop: 12 }]}>Цель: рисковые активы, % капитала</Text>
          <TextInput
            style={styles.input}
            placeholder="например 60"
            placeholderTextColor={colors.muted}
            keyboardType="decimal-pad"
            value={goalEqStr}
            onChangeText={setGoalEqStr}
            onBlur={() => {
              const n = parseFloat(goalEqStr.replace(',', '.'));
              setPortfolioTargetEquityPct(Number.isFinite(n) && n >= 0 && n <= 100 ? n : null);
            }}
          />
          <Text style={[styles.label, { marginTop: 12 }]}>Минимум кэша, %</Text>
          <TextInput
            style={styles.input}
            placeholder="например 10"
            placeholderTextColor={colors.muted}
            keyboardType="decimal-pad"
            value={goalCashStr}
            onChangeText={setGoalCashStr}
            onBlur={() => {
              const n = parseFloat(goalCashStr.replace(',', '.'));
              setPortfolioTargetCashMinPct(Number.isFinite(n) && n >= 0 && n <= 100 ? n : null);
            }}
          />
          <View style={styles.rowBetween}>
            <Text style={{ color: colors.muted, fontSize: 13 }}>Сейчас: кэш</Text>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{allocation.cashPct.toFixed(1)}%</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={{ color: colors.muted, fontSize: 13 }}>Сейчас: рисковые (оценка)</Text>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{allocation.riskOfEquity.toFixed(1)}%</Text>
          </View>
          {portfolioTargetCashMinPct != null && allocation.cashPct + 0.5 < portfolioTargetCashMinPct ? (
            <Text style={[styles.hint, { color: '#b45309' }]}>
              Кэш ниже заявленного минимума ({portfolioTargetCashMinPct}%).
            </Text>
          ) : null}
          {portfolioTargetEquityPct != null &&
          Math.abs(allocation.riskOfEquity - portfolioTargetEquityPct) > 8 ? (
            <Text style={[styles.hint, { color: colors.blue }]}>
              Доля рисковых заметно отличается от цели ({portfolioTargetEquityPct}%).
            </Text>
          ) : null}
        </SoftSurface>

        <SoftSurface variant="card" style={styles.card}>
          <Text style={styles.label}>Диверсификация по рынкам</Text>
          {Object.entries(allocation.map).map(([m, v]) => {
            const pct = ((v ?? 0) / allocation.te) * 100;
            return (
              <View key={m} style={styles.rowBetween}>
                <Text style={{ color: colors.text }}>{m}</Text>
                <Text style={{ fontWeight: '700', color: colors.text }}>{pct.toFixed(1)}%</Text>
              </View>
            );
          })}
          <Pressable style={[styles.btn, styles.btnGhost]} onPress={onShareAllocation}>
            <Text style={styles.btnGhostText}>Поделиться текстом (без персональных данных)</Text>
          </Pressable>
        </SoftSurface>

        <SoftSurface variant="card" style={styles.card}>
          <Text style={styles.label}>Снимок «что если»</Text>
          <Text style={styles.hint}>Сравнение с сохранённым состоянием капитала и состава.</Text>
          {snap ? (
            <View style={{ marginTop: 10 }}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                Снимок от {new Date(snap.savedAt).toLocaleString('ru-RU')}
              </Text>
              <Text style={{ color: colors.text, marginTop: 6 }}>
                Δ капитал: {formatMoney(portfolioInDisplay.totalEquity - snap.totalEquity, ccy)} · позиции:{' '}
                {formatMoney(portfolioInDisplay.positionsValue - snap.positionsValue, ccy)}
              </Text>
            </View>
          ) : (
            <Text style={styles.hint}>Снимка ещё нет.</Text>
          )}
          <Pressable style={styles.btn} onPress={() => void onSaveSnapshot()}>
            <Text style={styles.btnText}>Сохранить текущий снимок</Text>
          </Pressable>
          <Pressable
            style={[styles.btn, styles.btnGhost, { marginTop: 8 }]}
            onPress={() => {
              void clearPortfolioSnapshot().then(() => {
                setSnap(null);
                Alert.alert('Снимок', 'Удалён.');
              });
            }}
          >
            <Text style={styles.btnGhostText}>Сбросить снимок</Text>
          </Pressable>
        </SoftSurface>

        {FEATURE_FLAGS.taxFifoEstimate ? (
          <SoftSurface variant="card" style={styles.card}>
            <Text style={styles.label}>Налоги и дивиденды (справка, не НДФЛ-отчёт)</Text>
            <Text style={styles.hint}>
              Реализованный результат по FIFO по сделкам в журнале — упрощённая модель. Обратитесь к налоговому
              консультанту.
            </Text>
            <Text style={styles.value}>
              Реализовано ₽: {formatMoney(fifo.realizedPnl.RUB, 'RUB')} · $:{' '}
              {formatMoney(fifo.realizedPnl.USD, 'USD')}
            </Text>
            <Text style={[styles.value, { marginTop: 8 }]}>
              Дивиденды получено ₽: {formatMoney(fifo.dividends.RUB, 'RUB')} · $:{' '}
              {formatMoney(fifo.dividends.USD, 'USD')}
            </Text>
          </SoftSurface>
        ) : null}

        <SoftSurface variant="card" style={styles.card}>
          <Text style={styles.label}>Календарь выплат (факт из журнала)</Text>
          {dividendRows.length === 0 ? (
            <Text style={styles.hint}>Дивидендных записей пока нет.</Text>
          ) : (
            dividendRows.map(([month, rows]) => (
              <View key={month} style={{ marginTop: 12 }}>
                <Text style={{ color: colors.blue, fontWeight: '800', fontSize: 13 }}>{month}</Text>
                {rows.map((d) => (
                  <Text key={d.id} style={{ color: colors.text, marginTop: 4, fontSize: 13 }}>
                    {d.displaySymbol} · +{formatMoney(d.amount, d.settlement === 'RUB' ? 'RUB' : 'USD')}
                  </Text>
                ))}
              </View>
            ))
          )}
        </SoftSurface>

        <SoftSurface variant="card" style={styles.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.label}>Ценовые алерты</Text>
            <Pressable onPress={() => setAlertOpen(true)} accessibilityRole="button">
              <Ionicons name="add-circle-outline" size={26} color={colors.blue} />
            </Pressable>
          </View>
          <Text style={styles.hint}>Локальное уведомление при следующем успешном обновлении котировок.</Text>
          {alerts.length === 0 ? (
            <Text style={styles.hint}>Нет правил.</Text>
          ) : (
            alerts.map((a) => (
              <View key={a.id} style={[styles.rowBetween, { marginTop: 10 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>
                    {a.displaySymbol} {a.kind === 'gte' ? '≥' : '≤'} {a.threshold}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>{a.armed ? 'Активно' : 'Сработало'}</Text>
                </View>
                {!a.armed ? (
                  <Pressable onPress={() => void setPriceAlertArmed(a.id, true).then(reloadAlerts)}>
                    <Text style={{ color: colors.blue, fontWeight: '700' }}>Вкл.</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => void removePriceAlert(a.id).then(reloadAlerts)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={20} color={colors.red} />
                </Pressable>
              </View>
            ))
          )}
        </SoftSurface>
      </ScrollView>

      <Modal visible={alertOpen} transparent animationType="slide" onRequestClose={() => setAlertOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setAlertOpen(false)}>
          <Pressable style={[styles.modalCard, { paddingBottom: insets.bottom + 16 }]} onPress={(e) => e.stopPropagation()}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>Новый алерт</Text>
            {holdings.length === 0 ? (
              <Text style={styles.hint}>Добавьте позицию в портфель.</Text>
            ) : (
              <>
                <Text style={[styles.label, { marginTop: 12 }]}>Позиция</Text>
                <ScrollView horizontal style={{ marginTop: 8 }} showsHorizontalScrollIndicator={false}>
                  {holdings.map((h, i) => (
                    <Pressable
                      key={h.key}
                      onPress={() => setAlertHoldingIdx(i)}
                      style={[
                        styles.pill,
                        {
                          marginRight: 8,
                          borderWidth: alertHoldingIdx === i ? 2 : 0,
                          borderColor: colors.blue,
                        },
                      ]}
                    >
                      <Text style={{ color: colors.text, fontWeight: '600' }}>{h.displaySymbol}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <Text style={[styles.label, { marginTop: 12 }]}>Условие</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <Pressable
                    style={[styles.pill, alertKind === 'gte' && { borderColor: colors.blue, borderWidth: 2 }]}
                    onPress={() => setAlertKind('gte')}
                  >
                    <Text style={{ color: colors.text }}>Цена ≥</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.pill, alertKind === 'lte' && { borderColor: colors.blue, borderWidth: 2 }]}
                    onPress={() => setAlertKind('lte')}
                  >
                    <Text style={{ color: colors.text }}>Цена ≤</Text>
                  </Pressable>
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="Порог"
                  placeholderTextColor={colors.muted}
                  keyboardType="decimal-pad"
                  value={alertThresholdStr}
                  onChangeText={setAlertThresholdStr}
                />
                <Pressable
                  style={styles.btn}
                  onPress={() => {
                    const h = holdings[alertHoldingIdx];
                    const n = parseFloat(alertThresholdStr.replace(',', '.'));
                    if (!h || !Number.isFinite(n) || n <= 0) {
                      Alert.alert('Алерт', 'Выберите позицию и положительный порог.');
                      return;
                    }
                    void addPriceAlert({
                      market: h.market,
                      symbol: h.symbol,
                      displaySymbol: h.displaySymbol,
                      kind: alertKind,
                      threshold: n,
                    }).then(() => {
                      reloadAlerts();
                      setAlertOpen(false);
                      setAlertThresholdStr('');
                    });
                  }}
                >
                  <Text style={styles.btnText}>Добавить</Text>
                </Pressable>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
