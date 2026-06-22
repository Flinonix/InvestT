import type { CompositeNavigationProp } from '@react-navigation/native';
import { useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HintsSurfaceText } from '../components/HintsSurfaceText';
import { InstrumentTapSurface } from '../components/InstrumentTapSurface';
import { FilterChip } from '../components/FilterChip';
import { usePortfolio } from '../context/PortfolioContext';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { useInstrumentActionSheet } from '../hooks/useInstrumentActionSheet';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';
import { cardBase } from '../theme/viewStyles';
import type { Holding, Market, Transaction } from '../types';
import {
  isCashTransaction,
  isDividendTransaction,
  isFxConversionTransaction,
} from '../types';
import { formatMoney, formatPercent, roundMoney } from '../utils/format';
import {
  MARKET_COLOR,
  MARKET_LABEL_RU,
  type ActivityPeriod,
  countActivityForPeriod,
  holdingMtmParts,
  holdingPnlParts,
  mtmToDisplay,
  sumCashCommissionsDisplay,
  sumDividendsDisplay,
  sumStockCommissionsDisplay,
  tradingTurnoverDisplay,
  txInActivityPeriod,
} from '../utils/statisticsMetrics';

function isStockTx(t: Transaction): boolean {
  if (isCashTransaction(t) || isFxConversionTransaction(t) || isDividendTransaction(t)) return false;
  return 'executedPrice' in t;
}

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

const PERIOD_LABEL: Record<ActivityPeriod, string> = {
  all: 'Всё время',
  '30d': '30 дн.',
  '90d': '90 дн.',
  '365d': 'Год',
};

type StatisticsScreenProps = { embedded?: boolean };

export function StatisticsScreen({ embedded = false }: StatisticsScreenProps) {
  const nav = useNavigation<Nav>();
  const { open: openInstrumentMenu, sheet: instrumentSheet } = useInstrumentActionSheet();
  const { portfolioInDisplay, transactions, savings, savingsLedger, holdings, lastPrices, usdRub } = usePortfolio();
  const { portfolioDisplayCurrency } = usePrefs();
  const { colors, isDark, tokens, softUi } = useTheme();
  const rowRipple = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.07)';
  const displayCcy: 'RUB' | 'USD' = portfolioDisplayCurrency === 'USD' ? 'USD' : 'RUB';
  const rate = usdRub ?? 90;

  const [activityPeriod, setActivityPeriod] = useState<ActivityPeriod>('all');

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: tokens.space.md, paddingTop: tokens.space.md },
        embeddedRoot: { paddingTop: 0 },
        subtitle: {
          color: colors.muted,
          fontSize: 14,
          marginTop: 2,
          marginBottom: tokens.space.lg,
          lineHeight: 20,
        },
        grid: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
        card: {
          ...cardBase(colors, isDark, tokens, softUi),
          width: '48%',
          padding: tokens.space.lg,
          gap: tokens.space.sm,
        },
        cardWide: {
          ...cardBase(colors, isDark, tokens, softUi),
          width: '100%',
          padding: tokens.space.lg,
          gap: tokens.space.sm,
        },
        cardIcon: {
          width: 40,
          height: 40,
          borderRadius: tokens.radii.lg,
          backgroundColor: `${colors.blue}22`,
          alignItems: 'center',
          justifyContent: 'center',
        },
        cardLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
        cardValue: { color: colors.text, fontSize: 20, fontWeight: '800' },
        cardValueSm: { color: colors.text, fontSize: 17, fontWeight: '800' },
        sectionTitle: {
          color: colors.text,
          fontSize: 17,
          fontWeight: '800',
          marginTop: tokens.space.xxl,
          marginBottom: tokens.space.sm,
          letterSpacing: -0.2,
        },
        sectionHint: { color: colors.muted, fontSize: 12, marginBottom: tokens.space.sm, lineHeight: 17 },
        periodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm, marginBottom: tokens.space.md },
        row: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          minHeight: 56,
          paddingVertical: tokens.space.md,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        rowLast: { borderBottomWidth: 0 },
        rowLabel: { color: colors.muted, fontSize: 14, flex: 1, paddingRight: tokens.space.sm },
        rowValue: { color: colors.text, fontWeight: '700', fontSize: 14 },
        listCard: {
          ...cardBase(colors, isDark, tokens, softUi),
          borderRadius: tokens.radii.xxl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.card,
        },
        marketRow: {
          minHeight: 56,
          paddingHorizontal: tokens.space.lg,
          paddingVertical: tokens.space.md,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        marketRowLast: { borderBottomWidth: 0 },
        marketRowTop: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: tokens.space.sm,
        },
        marketName: { color: colors.text, fontWeight: '700', fontSize: 14, flex: 1 },
        marketPct: { color: colors.muted, fontWeight: '800', fontSize: 13 },
        barBg: {
          height: tokens.space.sm,
          borderRadius: tokens.space.xs,
          backgroundColor: colors.surfaceMuted,
          overflow: 'hidden',
        },
        barFill: { height: '100%', borderRadius: tokens.space.xs },
        insightPill: {
          alignSelf: 'flex-start',
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.radii.lg,
          backgroundColor: `${colors.blue}18`,
          marginBottom: tokens.space.sm,
        },
        insightPillText: { color: colors.blue, fontWeight: '800', fontSize: 13 },
        positionRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          minHeight: 56,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.xs,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        positionRowLast: { borderBottomWidth: 0 },
        positionSym: { color: colors.text, fontWeight: '800', fontSize: 14, flex: 1 },
        positionSub: { color: colors.muted, fontSize: 11, marginTop: 2 },
        miniCol: { flex: 1, minWidth: 0 },
        twoCol: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
        halfCard: { flex: 1, minWidth: 148 },
      }),
    [colors, isDark, tokens, softUi]
  );

  const counts = useMemo(
    () => countActivityForPeriod(transactions, activityPeriod),
    [transactions, activityPeriod]
  );

  const savingsOpen = useMemo(() => savings.filter((s) => s.status === 'open'), [savings]);
  const savingsTotal = useMemo(() => {
    let rub = 0;
    let usd = 0;
    for (const s of savingsOpen) {
      if (s.currency === 'RUB') rub += s.principal;
      else usd += s.principal;
    }
    if (portfolioDisplayCurrency === 'USD') {
      return roundMoney(usd + rub / rate, 2);
    }
    return roundMoney(rub + usd * rate, 2);
  }, [savingsOpen, rate, portfolioDisplayCurrency]);

  const pnlColor = portfolioInDisplay.unrealizedPnl >= 0 ? colors.green : colors.red;

  const marketAllocation = useMemo(() => {
    const byMarket: Partial<Record<Market, number>> = {};
    let total = 0;
    for (const h of holdings) {
      const px = lastPrices[h.key] ?? h.avgCost;
      const { rub, usd } = holdingMtmParts(h, px);
      const v = mtmToDisplay(rub, usd, displayCcy, rate);
      byMarket[h.market] = (byMarket[h.market] ?? 0) + v;
      total += v;
    }
    const rows: { market: Market; value: number; pct: number }[] = [];
    for (const m of Object.keys(byMarket) as Market[]) {
      const value = byMarket[m] ?? 0;
      if (value <= 0) continue;
      rows.push({
        market: m,
        value,
        pct: total > 0 ? roundMoney((value / total) * 100, 1) : 0,
      });
    }
    rows.sort((a, b) => b.value - a.value);
    return { rows, total };
  }, [holdings, lastPrices, displayCcy, rate]);

  const concentrationTop3 = useMemo(() => {
    const posVal = portfolioInDisplay.positionsValue;
    if (posVal <= 0 || holdings.length === 0) return { pct: 0 as number, top3: [] as { h: Holding; mtm: number }[] };
    const scored = holdings.map((h) => {
      const px = lastPrices[h.key] ?? h.avgCost;
      const { rub, usd } = holdingMtmParts(h, px);
      const mtm = mtmToDisplay(rub, usd, displayCcy, rate);
      return { h, mtm };
    });
    scored.sort((a, b) => b.mtm - a.mtm);
    const top3 = scored.slice(0, 3);
    const sumTop = top3.reduce((s, x) => s + x.mtm, 0);
    return {
      pct: roundMoney((sumTop / posVal) * 100, 1),
      top3,
    };
  }, [holdings, lastPrices, portfolioInDisplay.positionsValue, displayCcy, rate]);

  const positionLeaders = useMemo(() => {
    const items = holdings.map((h) => {
      const px = lastPrices[h.key] ?? h.avgCost;
      const { rub, usd } = holdingPnlParts(h, px);
      const pnl = mtmToDisplay(rub, usd, displayCcy, rate);
      return { h, pnl };
    });
    const sorted = [...items].sort((a, b) => b.pnl - a.pnl);
    const winners = sorted.filter((x) => x.pnl > 0).slice(0, 3);
    const losers = sorted.filter((x) => x.pnl < 0).sort((a, b) => a.pnl - b.pnl).slice(0, 3);
    return { winners, losers };
  }, [holdings, lastPrices, displayCcy, rate]);

  const commissionsDisplay = useMemo(() => {
    const stock = sumStockCommissionsDisplay(transactions, activityPeriod, displayCcy, rate);
    const cash = sumCashCommissionsDisplay(transactions, activityPeriod, displayCcy, rate);
    return roundMoney(stock + cash, portfolioDisplayCurrency === 'USD' ? 4 : 2);
  }, [transactions, activityPeriod, displayCcy, rate, portfolioDisplayCurrency]);

  const dividendsTotal = useMemo(
    () => sumDividendsDisplay(transactions, activityPeriod, displayCcy, rate),
    [transactions, activityPeriod, displayCcy, rate]
  );

  const interestTotal = useMemo(() => {
    let rub = 0;
    let usd = 0;
    for (const e of savingsLedger) {
      if (e.kind !== 'interest') continue;
      if (!txInActivityPeriod(e.at, activityPeriod)) continue;
      if (e.currency === 'RUB') rub += e.amount;
      else usd += e.amount;
    }
    return mtmToDisplay(rub, usd, displayCcy, rate);
  }, [savingsLedger, activityPeriod, displayCcy, rate]);

  const turnover = useMemo(
    () => tradingTurnoverDisplay(transactions, activityPeriod, displayCcy, rate),
    [transactions, activityPeriod, displayCcy, rate]
  );

  const goHoldingInstrument = useCallback(
    (h: Holding) => {
      nav.navigate('Instrument', {
        market: h.market,
        symbol: h.symbol,
        displaySymbol: h.displaySymbol,
        description: `Позиция в портфеле: ${h.name}`,
      });
    },
    [nav]
  );

  const openHoldingMenu = useCallback(
    (h: Holding) => {
      openInstrumentMenu({
        market: h.market,
        symbol: h.symbol,
        displaySymbol: h.displaySymbol,
        name: h.name,
        description: `Позиция в портфеле: ${h.name}`,
        sourceLabel: 'Статистика портфеля',
        price: lastPrices[h.key],
      });
    },
    [lastPrices, openInstrumentMenu]
  );

  const legacyCounts = useMemo(() => {
    let trades = 0;
    let moneyOps = 0;
    let divs = 0;
    let fx = 0;
    for (const t of transactions) {
      if (isFxConversionTransaction(t)) {
        fx++;
        moneyOps++;
      } else if (isCashTransaction(t)) {
        moneyOps++;
      } else if (isDividendTransaction(t)) {
        divs++;
      } else if (isStockTx(t)) {
        trades++;
      }
    }
    return { trades, moneyOps, divs, fx };
  }, [transactions]);

  return (
    <View style={{ flex: 1 }}>
    <ScrollView
      style={[styles.root, embedded && styles.embeddedRoot]}
      contentContainerStyle={{ paddingBottom: 120 }}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.subtitle}>
        Сводка в {portfolioDisplayCurrency === 'USD' ? 'долларах ($)' : 'рублях (₽)'} · курсы ЦБ для пересчёта
      </Text>

      <View style={styles.grid}>
        <View style={styles.card}>
          <View style={styles.cardIcon}>
            <Ionicons name="wallet-outline" size={22} color={colors.blue} />
          </View>
          <Text style={styles.cardLabel}>Капитал</Text>
          <Text style={styles.cardValue}>
            {formatMoney(portfolioInDisplay.totalEquity, portfolioDisplayCurrency)}
          </Text>
        </View>
        <View style={styles.card}>
          <View style={styles.cardIcon}>
            <Ionicons name="cash-outline" size={22} color={colors.green} />
          </View>
          <Text style={styles.cardLabel}>Свободные средства</Text>
          <Text style={styles.cardValue}>
            {formatMoney(portfolioInDisplay.cashFree, portfolioDisplayCurrency)}
          </Text>
        </View>
        <View style={styles.card}>
          <View style={styles.cardIcon}>
            <Ionicons name="pie-chart-outline" size={22} color="#a855f7" />
          </View>
          <Text style={styles.cardLabel}>Позиции</Text>
          <Text style={styles.cardValue}>
            {formatMoney(portfolioInDisplay.positionsValue, portfolioDisplayCurrency)}
          </Text>
        </View>
        <View style={styles.card}>
          <View style={styles.cardIcon}>
            <Ionicons name="trending-up-outline" size={22} color={pnlColor} />
          </View>
          <Text style={styles.cardLabel}>Нереализ. P&amp;L</Text>
          <Text style={[styles.cardValue, { color: pnlColor }]}>
            {portfolioInDisplay.unrealizedPnl >= 0 ? '+' : ''}
            {formatMoney(portfolioInDisplay.unrealizedPnl, portfolioDisplayCurrency)}
          </Text>
          <Text style={[styles.cardLabel, { marginTop: 2 }]}>
            {formatPercent(portfolioInDisplay.unrealizedPnlPercent)} к себестоимости
          </Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Период для активности и сумм</Text>
      <HintsSurfaceText style={styles.sectionHint}>
        Фильтр влияет на блоки «Активность», «Доходы и комиссии», «Оборот сделок».
      </HintsSurfaceText>
      <View style={styles.periodRow}>
        {(Object.keys(PERIOD_LABEL) as ActivityPeriod[]).map((p) => (
          <FilterChip
            key={p}
            variant="segment"
            label={PERIOD_LABEL[p]}
            selected={activityPeriod === p}
            onPress={() => setActivityPeriod(p)}
          />
        ))}
      </View>

      <Text style={styles.sectionTitle}>Распределение по рынкам</Text>
      <HintsSurfaceText style={styles.sectionHint}>Доля стоимости открытых позиций по сегментам.</HintsSurfaceText>
      {marketAllocation.total <= 0 ? (
        <View style={styles.cardWide}>
          <Text style={{ color: colors.muted, fontWeight: '600' }}>Нет открытых позиций</Text>
        </View>
      ) : (
        <View style={styles.listCard}>
          {marketAllocation.rows.map((row, i) => (
            <View
              key={row.market}
              style={[styles.marketRow, i === marketAllocation.rows.length - 1 && styles.marketRowLast]}
            >
              <View style={styles.marketRowTop}>
                <Text style={styles.marketName}>{MARKET_LABEL_RU[row.market]}</Text>
                <Text style={styles.marketPct}>
                  {row.pct}% · {formatMoney(row.value, portfolioDisplayCurrency)}
                </Text>
              </View>
              <View style={styles.barBg}>
                <View
                  style={[
                    styles.barFill,
                    {
                      width: `${Math.min(100, row.pct)}%`,
                      backgroundColor: MARKET_COLOR[row.market],
                    },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      )}

      <Text style={styles.sectionTitle}>Концентрация</Text>
      <View style={styles.cardWide}>
        <View style={styles.insightPill}>
          <Text style={styles.insightPillText}>
            Топ‑3 позиции ≈ {concentrationTop3.pct}% от стоимости позиций
          </Text>
        </View>
        <Text style={[styles.cardLabel, { marginBottom: 6 }]}>Крупнейшие по стоимости</Text>
        {concentrationTop3.top3.length === 0 ? (
          <Text style={{ color: colors.muted }}>—</Text>
        ) : (
          concentrationTop3.top3.map(({ h, mtm }, idx) => (
            <InstrumentTapSurface
              key={h.key}
              style={[styles.positionRow, idx === concentrationTop3.top3.length - 1 && styles.positionRowLast]}
              rippleColor={rowRipple}
              onShortPress={() => goHoldingInstrument(h)}
              onHoldMenu={() => openHoldingMenu(h)}
            >
              <View style={styles.miniCol}>
                <Text style={styles.positionSym}>
                  {idx + 1}. {h.displaySymbol}
                </Text>
                <Text style={styles.positionSub} numberOfLines={1}>
                  {MARKET_LABEL_RU[h.market]}
                </Text>
              </View>
              <Text style={[styles.rowValue, { flex: 0 }]}>
                {formatMoney(mtm, portfolioDisplayCurrency)}
              </Text>
            </InstrumentTapSurface>
          ))
        )}
      </View>

      <Text style={styles.sectionTitle}>Лидеры и отстающие</Text>
      <HintsSurfaceText style={styles.sectionHint}>Нереализованный результат по позициям (текущие цены).</HintsSurfaceText>
      <View style={styles.twoCol}>
        <View style={[styles.cardWide, styles.halfCard]}>
          <Text style={[styles.cardLabel, { marginBottom: 8 }]}>Лучшие</Text>
          {positionLeaders.winners.length === 0 ? (
            <Text style={{ color: colors.muted, fontSize: 13 }}>Нет прибыли</Text>
          ) : (
            positionLeaders.winners.map(({ h, pnl }) => (
              <InstrumentTapSurface
                key={h.key}
                style={{ marginBottom: 8 }}
                rippleColor={rowRipple}
                onShortPress={() => goHoldingInstrument(h)}
                onHoldMenu={() => openHoldingMenu(h)}
              >
                <Text style={[styles.positionSym, { color: colors.green }]}>{h.displaySymbol}</Text>
                <Text style={{ color: colors.green, fontWeight: '800', fontSize: 13 }}>
                  +{formatMoney(pnl, portfolioDisplayCurrency)}
                </Text>
              </InstrumentTapSurface>
            ))
          )}
        </View>
        <View style={[styles.cardWide, styles.halfCard]}>
          <Text style={[styles.cardLabel, { marginBottom: 8 }]}>Худшие</Text>
          {positionLeaders.losers.length === 0 ? (
            <Text style={{ color: colors.muted, fontSize: 13 }}>Нет убытка</Text>
          ) : (
            positionLeaders.losers.map(({ h, pnl }) => (
              <InstrumentTapSurface
                key={h.key}
                style={{ marginBottom: 8 }}
                rippleColor={rowRipple}
                onShortPress={() => goHoldingInstrument(h)}
                onHoldMenu={() => openHoldingMenu(h)}
              >
                <Text style={[styles.positionSym, { color: colors.red }]}>{h.displaySymbol}</Text>
                <Text style={{ color: colors.red, fontWeight: '800', fontSize: 13 }}>
                  {formatMoney(pnl, portfolioDisplayCurrency)}
                </Text>
              </InstrumentTapSurface>
            ))
          )}
        </View>
      </View>

      <Text style={styles.sectionTitle}>Доходы и комиссии</Text>
      <View style={styles.listCard}>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Дивиденды и купоны (сумма)</Text>
          <Text style={[styles.rowValue, { color: colors.green }]}>
            +{formatMoney(dividendsTotal, portfolioDisplayCurrency)}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Начисленные % по накоплениям</Text>
          <Text style={[styles.rowValue, { color: colors.green }]}>
            +{formatMoney(interestTotal, portfolioDisplayCurrency)}
          </Text>
        </View>
        <View style={[styles.row, styles.rowLast]}>
          <Text style={styles.rowLabel}>Комиссии (сделки + карта)</Text>
          <Text style={[styles.rowValue, { color: colors.muted }]}>
            −{formatMoney(commissionsDisplay, portfolioDisplayCurrency)}
          </Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Оборот сделок</Text>
      <HintsSurfaceText style={styles.sectionHint}>Сумма исполненных сделок в выбранном периоде.</HintsSurfaceText>
      <View style={styles.cardWide}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
          <View>
            <Text style={styles.cardLabel}>Покупки</Text>
            <Text style={styles.cardValueSm}>
              {formatMoney(turnover.buy, portfolioDisplayCurrency)}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.cardLabel}>Продажи</Text>
            <Text style={styles.cardValueSm}>
              {formatMoney(turnover.sell, portfolioDisplayCurrency)}
            </Text>
          </View>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Активность</Text>
      <View style={[styles.cardWide, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
        <View style={styles.cardIcon}>
          <Ionicons name="pulse-outline" size={22} color={colors.blue} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardLabel}>Открытых позиций</Text>
          <Text style={styles.cardValueSm}>{holdings.length}</Text>
        </View>
      </View>

      <View style={{ marginTop: 10 }}>
        <View style={styles.listCard}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Сделок (акции / крипта / мир)</Text>
            <Text style={styles.rowValue}>{counts.trades}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Операций с деньгами</Text>
            <Text style={styles.rowValue}>{counts.moneyOps}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Обменов ₽ ↔ $</Text>
            <Text style={styles.rowValue}>{counts.fx}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Дивиденды / купоны (события)</Text>
            <Text style={styles.rowValue}>{counts.divs}</Text>
          </View>
          <View style={[styles.row, styles.rowLast]}>
            <Text style={styles.rowLabel}>Накопления (открытые счета)</Text>
            <Text style={styles.rowValue}>
              {formatMoney(savingsTotal, portfolioDisplayCurrency)} · {savingsOpen.length} сч.
            </Text>
          </View>
        </View>
      </View>

      {activityPeriod !== 'all' ? (
        <HintsSurfaceText style={[styles.sectionHint, { marginTop: 10 }]}>
          За всё время: сделок {legacyCounts.trades}, операций с деньгами {legacyCounts.moneyOps}.
        </HintsSurfaceText>
      ) : null}
    </ScrollView>
    {instrumentSheet}
    </View>
  );
}
