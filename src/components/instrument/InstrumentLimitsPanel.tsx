import React from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LimitOrder } from '../../types';

type Theme = {
  text: string;
  muted: string;
  border: string;
  card: string;
  green: string;
  red: string;
  blue: string;
};

type Props = {
  orders: LimitOrder[];
  priceDecimals: number;
  onCancel: (id: string) => void;
  colors: Theme;
};

export function InstrumentLimitsPanel({ orders, priceDecimals, onCancel, colors }: Props) {
  const styles = StyleSheet.create({
    empty: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    row: {
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: 8,
    },
    rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    side: { fontWeight: '900', fontSize: 15 },
    sideBuy: { color: colors.green },
    sideSell: { color: colors.red },
    meta: { color: colors.muted, fontSize: 12, fontWeight: '600' },
    price: { color: colors.text, fontSize: 16, fontWeight: '800' },
    btn: {
      alignSelf: 'flex-start',
      marginTop: 6,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    btnText: { color: colors.red, fontWeight: '800', fontSize: 13 },
  });

  if (orders.length === 0) {
    return <Text style={styles.empty}>Нет активных лимитных заявок по этому инструменту.</Text>;
  }

  return (
    <View>
      {orders.map((o) => {
        const ccy = o.settlement === 'RUB' ? '₽' : '$';
        const created = new Date(o.createdAt).toLocaleString('ru-RU', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
        return (
          <View key={o.id} style={styles.row}>
            <View style={styles.rowTop}>
              <Text style={[styles.side, o.side === 'buy' ? styles.sideBuy : styles.sideSell]}>
                {o.side === 'buy' ? 'Покупка' : 'Продажа'}
              </Text>
              <Text style={styles.meta}>{created}</Text>
            </View>
            <Text style={styles.meta}>
              {o.quantity} шт. · лимит {o.limitPrice.toFixed(priceDecimals)} {ccy}
            </Text>
            <Text style={styles.price}>
              {o.displaySymbol} · {o.name}
            </Text>
            <Pressable
              style={styles.btn}
              onPress={() => {
                Alert.alert(
                  'Снять заявку?',
                  `${o.side === 'buy' ? 'Покупка' : 'Продажа'} ${o.quantity} шт. по ${o.limitPrice.toFixed(priceDecimals)} ${ccy}`,
                  [
                    { text: 'Отмена', style: 'cancel' },
                    {
                      text: 'Снять',
                      style: 'destructive',
                      onPress: () => onCancel(o.id),
                    },
                  ]
                );
              }}
            >
              <Text style={styles.btnText}>Снять заявку</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}
