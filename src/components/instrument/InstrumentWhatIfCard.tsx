import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { SoftSurface } from '../ui/SoftSurface';
import { isRubSettlementMarket } from '../../utils/marketSettlement';
import { formatMoney, roundMoney } from '../../utils/format';
import type { DisplayCurrency, Holding, Market } from '../../types';

type Props = {
  market: Market;
  price: number | null;
  priceDecimals: number;
  holding: Holding | null;
};

const STEPS = [-15, -10, -5, -2, 0, 2, 5, 10, 15, 20];

export function InstrumentWhatIfCard({ market, price, priceDecimals, holding }: Props) {
  const { colors, isDark, tokens, softUi } = useTheme();
  const [pct, setPct] = useState(0);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        card: {
          marginTop: 16,
          padding: 14,
          borderRadius: 14,
        },
        title: { color: colors.text, fontWeight: '800', fontSize: 15 },
        sub: { color: colors.muted, fontSize: 12, marginTop: 4, lineHeight: 17 },
        row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
        chip: {
          paddingVertical: 8,
          paddingHorizontal: 10,
          borderRadius: 10,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        chipOn: { borderColor: colors.blue, backgroundColor: colors.card },
        chipText: { color: colors.muted, fontWeight: '800', fontSize: 13 },
        chipTextOn: { color: colors.text },
        metrics: { marginTop: 14, gap: 8 },
        metricLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
        metricLbl: { color: colors.muted, fontSize: 13, flex: 1 },
        metricVal: { color: colors.text, fontWeight: '800', fontSize: 14 },
      }),
    [colors, isDark, tokens, softUi]
  );

  const calc = useMemo(() => {
    if (!holding || holding.quantity <= 0 || price == null || !Number.isFinite(price) || price <= 0) {
      return null;
    }
    const qty = holding.quantity;
    const newPrice = roundMoney(price * (1 + pct / 100), priceDecimals === 4 ? 6 : 4);
    const valueNow = qty * price;
    const valueAt = qty * newPrice;
    const deltaValue = valueAt - valueNow;
    const ccy: DisplayCurrency = holding.settlement;
    return { newPrice, deltaValue, ccy };
  }, [holding, price, pct, priceDecimals]);

  if (!holding || holding.quantity <= 0 || price == null) {
    return null;
  }

  const rub = isRubSettlementMarket(market);

  return (
    <SoftSurface variant="card" style={styles.card}>
      <Text style={styles.title}>Что если цена изменится?</Text>
      <Text style={styles.sub}>
        Оценка для вашей позиции ({holding.quantity.toLocaleString('ru-RU', { maximumFractionDigits: 6 })} шт., ср.{' '}
        {holding.avgCost.toFixed(priceDecimals)} {rub ? '₽' : '$'}).
      </Text>
      <View style={styles.row}>
        {STEPS.map((p) => {
          const on = pct === p;
          return (
            <Pressable
              key={p}
              style={[styles.chip, on && styles.chipOn]}
              onPress={() => setPct(p)}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>
                {p === 0 ? '0%' : `${p > 0 ? '+' : ''}${p}%`}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {calc ? (
        <View style={styles.metrics}>
          <View style={styles.metricLine}>
            <Text style={styles.metricLbl}>Цена после сценария</Text>
            <Text style={styles.metricVal}>
              {calc.newPrice.toFixed(priceDecimals)} {rub ? '₽' : '$'}
            </Text>
          </View>
          <View style={styles.metricLine}>
            <Text style={styles.metricLbl}>Δ оценки позиции</Text>
            <Text
              style={[
                styles.metricVal,
                { color: calc.deltaValue >= 0 ? colors.green : colors.red },
              ]}
            >
              {calc.deltaValue >= 0 ? '+' : ''}
              {formatMoney(calc.deltaValue, calc.ccy)}
            </Text>
          </View>
        </View>
      ) : null}
    </SoftSurface>
  );
}
