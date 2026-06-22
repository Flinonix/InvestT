import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import type { DisplayCurrency } from '../../types';

type Props = {
  income: number;
  expense: number;
  currency: DisplayCurrency;
  size?: number;
  strokeWidth?: number;
  incomeColor: string;
  expenseColor: string;
  trackColor: string;
  textColor: string;
  mutedColor: string;
  format: (n: number, ccy: DisplayCurrency) => string;
};

export function IncomeExpenseDonut({
  income,
  expense,
  currency,
  size = 110,
  strokeWidth = 12,
  incomeColor,
  expenseColor,
  trackColor,
  textColor,
  mutedColor,
  format,
}: Props) {
  const { r, c, incomeDash, expenseDash } = useMemo(() => {
    const r0 = (size - strokeWidth) / 2;
    const circ = 2 * Math.PI * r0;
    const total = Math.max(0, income) + Math.max(0, expense);
    if (total <= 0) return { r: r0, c: circ, incomeDash: 0, expenseDash: 0 };
    const incomeDash0 = (Math.max(0, income) / total) * circ;
    const expenseDash0 = (Math.max(0, expense) / total) * circ;
    return { r: r0, c: circ, incomeDash: incomeDash0, expenseDash: expenseDash0 };
  }, [income, expense, size, strokeWidth]);

  const net = income - expense;
  const netText = format(net, currency);

  // SVG circle starts at 3 o'clock. Rotate to start at 12 o'clock.
  const rotate = `rotate(-90 ${size / 2} ${size / 2})`;

  return (
    <View style={styles.wrap}>
      <Svg width={size} height={size}>
        <GTrack center={size / 2}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={trackColor}
            strokeWidth={strokeWidth}
            fill="none"
            opacity={0.7}
          />
        </GTrack>

        {expenseDash > 0 ? (
          <GTrack center={size / 2}>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={expenseColor}
              strokeWidth={strokeWidth}
              fill="none"
              strokeDasharray={`${expenseDash} ${c - expenseDash}`}
              strokeDashoffset={0}
              transform={rotate}
              strokeLinecap="round"
            />
          </GTrack>
        ) : null}

        {incomeDash > 0 ? (
          <GTrack center={size / 2}>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={incomeColor}
              strokeWidth={strokeWidth}
              fill="none"
              strokeDasharray={`${incomeDash} ${c - incomeDash}`}
              strokeDashoffset={-expenseDash}
              transform={rotate}
              strokeLinecap="round"
            />
          </GTrack>
        ) : null}
      </Svg>

      <View pointerEvents="none" style={[styles.centerText, { width: size }]}>
        <Text style={[styles.netText, { color: textColor }]} numberOfLines={1}>
          {netText}
        </Text>
        <Text style={[styles.subText, { color: mutedColor }]} numberOfLines={1}>
          чистыми
        </Text>
      </View>
    </View>
  );
}

function GTrack({ children }: { children: React.ReactNode; center: number }) {
  return <>{children}</>;
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  centerText: {
    position: 'absolute',
    top: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
  },
  netText: { fontWeight: '900', fontSize: 14, letterSpacing: 0.1 },
  subText: { fontWeight: '700', fontSize: 11, marginTop: 2 },
});

