import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { cardBase } from '../theme/viewStyles';
import type { Market, StockTransaction, Transaction } from '../types';
import { isCashTransaction, isDividendTransaction, isFxConversionTransaction } from '../types';

function marketLabelRu(m: Market): string {
  const map: Record<Market, string> = {
    moex: 'Акции РФ',
    crypto: 'Криптовалюта',
    global: 'Мир',
    bonds: 'Облигации',
    futures: 'Фьючерсы',
    funds: 'ETF / фонды',
    metals: 'Металлы',
  };
  return map[m] ?? m;
}

function cardBrandShort(brand: string): string {
  if (brand === 'visa') return 'VISA';
  if (brand === 'mastercard') return 'Mastercard';
  return 'МИР';
}

type Props = {
  visible: boolean;
  tx: Transaction | null;
  onClose: () => void;
};

export function TransactionDetailModal({ visible, tx, onClose }: Props) {
  const { colors, isDark, tokens, softUi, modalBackdrop, modalSurface } = useTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        backdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'center',
          padding: 16,
        },
        card: {
          ...cardBase(colors, isDark, tokens, softUi),
          padding: 16,
          borderRadius: 16,
          backgroundColor: modalSurface(colors.card),
        },
        headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
        title: { color: colors.text, fontSize: 18, fontWeight: '900' },
        closeBtn: {
          padding: 6,
          borderRadius: 10,
          backgroundColor: colors.surfaceMuted,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        closeBtnText: { color: colors.text, fontWeight: '900' },
        row: { marginTop: 10, gap: 4 },
        rowLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
        rowValue: { color: colors.text, fontSize: 15, fontWeight: '700' },
      }),
    [colors, isDark, tokens, softUi, modalBackdrop, modalSurface]
  );

  if (!tx) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Детали операции</Text>
            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeBtnText}>✕</Text>
            </Pressable>
          </View>

          {isFxConversionTransaction(tx) ? (
            <>
              <Row label="Тип" value={tx.direction === 'rub_to_usd' ? 'Обмен: рубли → доллары' : 'Обмен: доллары → рубли'} />
              <Row label="Курс ЦБ ₽/$" value={tx.rate.toFixed(2)} />
              {tx.direction === 'rub_to_usd' ? (
                <>
                  <Row label="Списано с рублёвого счёта" value={`${tx.rubLeg.toFixed(2)} ₽`} />
                  <Row label="Зачислено на долларовый счёт" value={`${tx.usdLeg.toFixed(4)} $`} />
                </>
              ) : (
                <>
                  <Row label="Списано с долларового счёта" value={`${tx.usdLeg.toFixed(4)} $`} />
                  <Row label="Зачислено на рублёвый счёт" value={`${tx.rubLeg.toFixed(2)} ₽`} />
                </>
              )}
              <Row label="Время" value={new Date(tx.at).toLocaleString('ru-RU')} />
            </>
          ) : isCashTransaction(tx) ? (
            <>
              <Row label="Тип" value={tx.op === 'deposit' ? 'Пополнение' : 'Вывод'} />
              <Row
                label="Статус"
                value={
                  tx.status === 'pending'
                    ? 'В процессе'
                    : tx.status === 'completed'
                      ? 'Успешно'
                      : tx.status === 'cancelled'
                        ? 'Отменено'
                        : tx.status === 'failed'
                          ? 'Отклонено'
                          : '—'
                }
              />
              <Row
                label={tx.cardId.startsWith('cw-') ? 'Кошелёк' : 'Карта'}
                value={
                  tx.cardId.startsWith('cw-')
                    ? `•••• ${tx.cardLast4}`
                    : `${cardBrandShort(tx.cardBrand)} · •••• ${tx.cardLast4}`
                }
              />
              {tx.cardId.startsWith('cw-') && tx.brokerLeg ? (
                <Row
                  label="Брокерский счёт"
                  value={
                    tx.brokerLeg === 'usdt_crypto'
                      ? tx.op === 'deposit'
                        ? 'Зачисление на USDT-счёт (торговля)'
                        : 'Списание с USDT-счёта'
                      : tx.op === 'deposit'
                        ? 'Зачисление на долларовый счёт'
                        : 'Списание с долларового счёта'
                  }
                />
              ) : null}
              <Row label="Валюта" value={tx.currency} />
              <Row label="Сумма" value={`${tx.amount.toFixed(tx.currency === 'RUB' ? 2 : 4)} ${tx.currency === 'RUB' ? '₽' : '$'}`} />
              <Row
                label="Комиссия"
                value={`${(tx.commission ?? 0).toFixed(tx.currency === 'RUB' ? 2 : 4)} ${tx.currency === 'RUB' ? '₽' : '$'}`}
              />
              {tx.op === 'deposit' && tx.status === 'completed' && (
                <Row
                  label="Зачислено на счёт"
                  value={`${(tx.amount - (tx.commission ?? 0)).toFixed(tx.currency === 'RUB' ? 2 : 4)} ${tx.currency === 'RUB' ? '₽' : '$'}`}
                />
              )}
              {tx.op === 'withdraw' && tx.status === 'completed' && (
                <Row
                  label="Списано со счёта"
                  value={`${(tx.amount + (tx.commission ?? 0)).toFixed(tx.currency === 'RUB' ? 2 : 4)} ${tx.currency === 'RUB' ? '₽' : '$'}`}
                />
              )}
              <Row label="Создано" value={new Date(tx.at).toLocaleString('ru-RU')} />
              {tx.processEndsAt && tx.status === 'pending' && (
                <Row label="Ожидаемое завершение" value={new Date(tx.processEndsAt).toLocaleString('ru-RU')} />
              )}
              {tx.completedAt && <Row label="Завершено" value={new Date(tx.completedAt).toLocaleString('ru-RU')} />}
            </>
          ) : isDividendTransaction(tx) ? (
            <>
              <Row label="Тип" value="Дивиденд / купон" />
              <Row label="Инструмент" value={tx.displaySymbol} />
              <Row label="Рынок" value={tx.market} />
              <Row
                label="Сумма"
                value={`${tx.amount.toFixed(tx.settlement === 'RUB' ? 2 : 4)} ${tx.settlement === 'RUB' ? '₽' : '$'}`}
              />
              <Row label="Время" value={new Date(tx.at).toLocaleString('ru-RU')} />
            </>
          ) : (
            (() => {
              const st = tx as StockTransaction;
              const ccy = st.settlement === 'RUB' ? '₽' : '$';
              return (
                <>
                  <Row label="Тип" value={st.side === 'buy' ? 'Покупка' : 'Продажа'} />
                  <Row label="Инструмент" value={st.displaySymbol} />
                  <Row label="Рынок" value={marketLabelRu(st.market)} />
                  <Row label="Кол-во" value={String(st.quantity)} />
                  <Row label="Цена" value={`${st.executedPrice.toFixed(4)} ${ccy}`} />
                  <Row label="Комиссия" value={`${st.commission.toFixed(2)} ${ccy}`} />
                  <Row label="Время" value={new Date(st.at).toLocaleString('ru-RU')} />
                  {st.counterpartyUserId ? (
                    <Row label="Контрагент" value={st.counterpartyUserId} />
                  ) : null}
                </>
              );
            })()
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        row: { marginTop: 10, gap: 4 },
        rowLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
        rowValue: { color: colors.text, fontSize: 15, fontWeight: '700' },
      }),
    [colors]
  );
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}
