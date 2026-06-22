import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { SoftSurface } from '../ui/SoftSurface';
import { formatMoney, formatPercent } from '../../utils/format';
import { isRubSettlementMarket } from '../../utils/marketSettlement';
import type { DisplayCurrency, Holding, Market } from '../../types';

type Props = {
  market: Market;
  holding: Holding;
  price: number | null;
  priceDecimals: number;
  /** Сумма полученных дивидендов по этому инструменту (в валюте инструмента). */
  dividendsReceived?: number;
};

export function InstrumentPositionSummaryCard({
  market,
  holding,
  price,
  priceDecimals,
  dividendsReceived = 0,
}: Props) {
  const { colors, isDark, tokens, softUi } = useTheme();
  const qty = holding.quantity;
  const avg = holding.avgCost;
  const ccy: DisplayCurrency = holding.settlement;
  const rub = isRubSettlementMarket(market);
  const ccySym = rub ? '₽' : '$';

  const styles = useMemo(
    () =>
      StyleSheet.create({
        card: {
          marginTop: 18,
          padding: 14,
        },
        title: { color: colors.text, fontWeight: '800', fontSize: 16, marginBottom: 10 },
        row: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 12,
          marginBottom: 10,
        },
        lbl: { color: colors.muted, fontSize: 13, fontWeight: '600', flex: 1 },
        val: { color: colors.text, fontSize: 14, fontWeight: '800', textAlign: 'right', maxWidth: '58%' },
        hint: { color: colors.muted, fontSize: 11, marginTop: 10, lineHeight: 15 },
        divider: {
          height: StyleSheet.hairlineWidth,
          backgroundColor: colors.border,
          marginVertical: 6,
        },
      }),
    [colors, isDark, tokens, softUi]
  );

  const metrics = useMemo(() => {
    const costBasis = qty * avg;
    const hasPrice = price != null && Number.isFinite(price) && price > 0;
    const mtm = hasPrice ? qty * price : null;
    const pnl = mtm != null ? mtm - costBasis : null;
    const pnlPct = hasPrice && avg > 0 ? ((price! - avg) / avg) * 100 : null;
    return { costBasis, mtm, pnl, pnlPct, hasPrice };
  }, [qty, avg, price]);

  const { costBasis, mtm, pnl, pnlPct, hasPrice } = metrics;

  const combinedReturn =
    hasPrice && pnl != null ? pnl + dividendsReceived : null;
  const showCombined =
    combinedReturn != null && (pnl !== 0 || dividendsReceived > 0);

  const qtyFmt = qty.toLocaleString('ru-RU', {
    maximumFractionDigits: 8,
    minimumFractionDigits: 0,
  });

  return (
    <SoftSurface variant="card" style={styles.card}>
      <Text style={styles.title}>Ваша позиция</Text>

      <View style={styles.row}>
        <Text style={styles.lbl}>Количество</Text>
        <Text style={styles.val}>{qtyFmt} шт.</Text>
      </View>

      <View style={styles.row}>
        <Text style={styles.lbl}>Средняя цена входа</Text>
        <Text style={styles.val}>
          {avg.toFixed(priceDecimals)} {ccySym}
        </Text>
      </View>

      <View style={styles.row}>
        <Text style={styles.lbl}>Себестоимость</Text>
        <Text style={styles.val}>{formatMoney(costBasis, ccy)}</Text>
      </View>

      {hasPrice && mtm != null ? (
        <>
          <View style={styles.row}>
            <Text style={styles.lbl}>Текущая оценка</Text>
            <Text style={styles.val}>{formatMoney(mtm, ccy)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.lbl}>Нереализованный результат</Text>
            <Text
              style={[
                styles.val,
                { color: (pnl ?? 0) >= 0 ? colors.green : colors.red },
              ]}
            >
              {pnl != null
                ? `${pnl > 0 ? '+' : ''}${formatMoney(pnl, ccy)}${pnlPct != null ? ` (${formatPercent(pnlPct)})` : ''}`
                : '—'}
            </Text>
          </View>
        </>
      ) : (
        <Text style={styles.hint}>Текущая котировка недоступна — оценку и P&amp;L покажем после загрузки цены.</Text>
      )}

      {dividendsReceived > 0 ? (
        <View style={styles.row}>
          <Text style={styles.lbl}>Дивиденды (получено)</Text>
          <Text style={[styles.val, { color: colors.green }]}>
            +{formatMoney(dividendsReceived, ccy)}
          </Text>
        </View>
      ) : null}

      {showCombined ? (
        <View style={styles.row}>
          <Text style={styles.lbl}>Итого по позиции (оценка + дивиденды)</Text>
          <Text
            style={[
              styles.val,
              { color: (combinedReturn ?? 0) >= 0 ? colors.green : colors.red },
            ]}
          >
            {combinedReturn != null && combinedReturn > 0 ? '+' : ''}
            {formatMoney(combinedReturn, ccy)}
          </Text>
        </View>
      ) : null}

      <Text style={styles.hint}>
        Данные из портфеля. Нереализованный результат — по цене на экране и средней цене входа.
      </Text>
    </SoftSurface>
  );
}
