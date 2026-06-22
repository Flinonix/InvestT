import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { MoexDividendRow } from '../../services/moex';

type Theme = {
  text: string;
  muted: string;
  border: string;
  card: string;
};

type Props = {
  rows: MoexDividendRow[];
  loading: boolean;
  currentPrice: number | null;
  currencySuffix: string;
  colors: Theme;
};

export function InstrumentDividendsPanel({ rows, loading, currentPrice, currencySuffix, colors }: Props) {
  if (loading) {
    return (
      <View style={styles.center}>
        <Text style={{ color: colors.muted }}>Загрузка…</Text>
      </View>
    );
  }

  return (
    <View>
      <Text style={[styles.intro, { color: colors.muted }]}>
        Указаны рекомендованные или утверждённые дивиденды по данным MOEX. Дата — закрытие реестра (ориентир для
        получения выплаты). Доходность — оценка относительно текущей цены в приложении.
      </Text>
      <View style={[styles.tableHead, { borderBottomColor: colors.border }]}>
        <Text style={[styles.th, { color: colors.muted, flex: 1.1 }]}>ДАТА</Text>
        <Text style={[styles.th, { color: colors.muted, flex: 1 }]}>СУММА</Text>
        <Text style={[styles.th, { color: colors.muted, flex: 0.85, textAlign: 'right' }]}>ДОХОД</Text>
      </View>
      {rows.length === 0 ? (
        <Text style={[styles.empty, { color: colors.muted }]}>Нет данных о дивидендах</Text>
      ) : (
        rows.map((r, idx) => {
          const d = new Date(r.registryDateMs);
          const dateStr = Number.isNaN(d.getTime())
            ? '—'
            : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
          const yieldPct =
            currentPrice != null && currentPrice > 0 ? (r.amountRub / currentPrice) * 100 : null;
          return (
            <View
              key={`${r.registryDateMs}-${idx}`}
              style={[styles.tr, { borderBottomColor: colors.border }]}
            >
              <Text style={[styles.td, { color: colors.text, flex: 1.1 }]}>{dateStr}</Text>
              <Text style={[styles.td, { color: colors.text, flex: 1 }]}>
                {r.amountRub.toFixed(4).replace(/\.?0+$/, '')} {currencySuffix}
              </Text>
              <Text style={[styles.td, { color: colors.text, flex: 0.85, textAlign: 'right' }]}>
                {yieldPct != null ? `${yieldPct.toFixed(2)} %` : '—'}
              </Text>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: 24, alignItems: 'center' },
  intro: { fontSize: 12, lineHeight: 17, marginBottom: 14, fontWeight: '500' },
  tableHead: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingBottom: 8,
    marginBottom: 4,
  },
  th: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  tr: {
    flexDirection: 'row',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-start',
  },
  td: { fontSize: 14, fontWeight: '600' },
  empty: { paddingVertical: 16, fontSize: 14 },
});
