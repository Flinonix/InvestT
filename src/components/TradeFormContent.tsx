import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAppToast } from '../context/AppToastContext';
import { usePortfolio } from '../context/PortfolioContext';
import { useTheme } from '../context/ThemeContext';
import { SoftSurface } from './ui/SoftSurface';
import { textInputBase } from '../theme/formControls';
import { hapticLight, hapticSuccess } from '../utils/haptics';
import { fetchQuote } from '../services/quotes';
import { commissionAmount } from '../utils/trading';
import { formatMoney, formatUsdt, roundMoney } from '../utils/format';
import { isRubSettlementMarket } from '../utils/marketSettlement';
import type { Market } from '../types';

export type OrderMode = 'market' | 'limit';

export type TradeFormContentProps = {
  side: 'buy' | 'sell';
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
  initialOrderMode?: OrderMode;
  /** Подставить лимитную цену (например из стакана). */
  initialLimitPrice?: number | null;
  onSuccess: () => void;
  /** После успешной рыночной сделки — перед общим onSuccess (например предложить заметку в ежедневнике). */
  onMarketFillSuccess?: (payload: {
    side: 'buy' | 'sell';
    market: Market;
    symbol: string;
    displaySymbol: string;
    name: string;
    quantity: number;
    executedPrice: number;
    settlement: 'RUB' | 'USD';
  }) => void;
};

export function TradeFormContent({
  side,
  market,
  symbol,
  displaySymbol,
  name,
  initialOrderMode = 'market',
  initialLimitPrice,
  onSuccess,
  onMarketFillSuccess,
}: TradeFormContentProps) {
  const { executeTrade, holdings, addLimitOrder, usdtCrypto, usd } = usePortfolio();
  const { colors, isDark, tokens, softUi } = useTheme();
  const { showTradeSuccess } = useAppToast();

  const styles = useMemo(
    () =>
      StyleSheet.create({
        title: { color: colors.text, fontSize: 22, fontWeight: '800' },
        sub: { color: colors.text, marginTop: tokens.space.sm },
        subMuted: { color: colors.muted, marginTop: tokens.space.xs, fontSize: 13 },
        staleNote: { color: colors.muted, marginTop: tokens.space.sm, fontSize: 12, lineHeight: 17 },
        modeRow: { flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.lg },
        modeBtn: {
          flex: 1,
          minHeight: tokens.controls.minHeightButton,
          paddingVertical: tokens.space.sm,
          justifyContent: 'center',
          borderRadius: tokens.radii.md,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          alignItems: 'center',
          backgroundColor: colors.surfaceMuted,
        },
        modeBtnOn: { borderColor: colors.blue, backgroundColor: colors.card },
        modeText: { color: colors.muted, fontWeight: '800' },
        modeTextOn: { color: colors.text },
        label: { color: colors.muted, marginTop: tokens.space.lg },
        price: { color: colors.text, fontSize: 20, fontWeight: '700', marginTop: tokens.space.xs },
        input: {
          ...textInputBase(colors, tokens, isDark, softUi),
          marginTop: tokens.space.sm,
          backgroundColor: colors.card,
          fontSize: 18,
          fontWeight: '600',
        },
        hint: { color: colors.muted, marginTop: tokens.space.sm, fontSize: 12 },
        card: {
          marginTop: tokens.space.xl,
          padding: tokens.space.lg,
          gap: tokens.space.sm,
        },
        row: { flexDirection: 'row', justifyContent: 'space-between' },
        rowLabel: { color: colors.muted },
        rowValue: { color: colors.text, fontWeight: '600', fontVariant: ['tabular-nums'] },
        rowValueBold: { fontWeight: '800' },
        submit: {
          marginTop: tokens.space.xxl,
          minHeight: tokens.controls.minHeightButton,
          justifyContent: 'center',
          paddingVertical: tokens.space.md,
          borderRadius: tokens.radii.lg,
          alignItems: 'center',
        },
        buy: { backgroundColor: colors.green },
        sell: { backgroundColor: colors.red },
        submitText: { color: '#fff', fontWeight: '800', fontSize: 16 },
      }),
    [colors, isDark, tokens, softUi]
  );

  const [mode, setMode] = useState<OrderMode>(initialOrderMode);
  const [qtyStr, setQtyStr] = useState('');
  const [limitPriceStr, setLimitPriceStr] = useState('');
  const [execPrice, setExecPrice] = useState<number | null>(null);
  const [quoteStale, setQuoteStale] = useState(false);
  const [loading, setLoading] = useState(true);

  const settlement: 'RUB' | 'USD' = isRubSettlementMarket(market) ? 'RUB' : 'USD';

  useEffect(() => {
    let c = false;
    (async () => {
      setLoading(true);
      try {
        const q = await fetchQuote(market, symbol);
        if (!c) {
          setExecPrice(q.price);
          setQuoteStale(!!q.isStale);
        }
      } catch {
        if (!c) {
          setExecPrice(null);
          setQuoteStale(false);
        }
      } finally {
        if (!c) setLoading(false);
      }
    })();
    return () => {
      c = true;
    };
  }, [market, symbol]);

  useEffect(() => {
    if (initialLimitPrice == null || !Number.isFinite(initialLimitPrice) || initialLimitPrice <= 0) return;
    const dec = settlement === 'RUB' ? 2 : 4;
    setMode(initialOrderMode ?? 'limit');
    setLimitPriceStr(initialLimitPrice.toFixed(dec));
  }, [initialLimitPrice, initialOrderMode, market, symbol, settlement]);

  const qty = parseFloat(qtyStr.replace(',', '.'));
  const limitPrice = parseFloat(limitPriceStr.replace(',', '.'));

  const gross = useMemo(() => {
    const px = mode === 'market' ? execPrice : limitPrice;
    if (!Number.isFinite(qty) || qty <= 0 || px == null || !Number.isFinite(px)) return 0;
    return roundMoney(qty * px, settlement === 'RUB' ? 2 : 6);
  }, [qty, execPrice, limitPrice, mode, settlement]);

  const comm = gross > 0 ? commissionAmount(gross, settlement) : 0;
  const totalBuy = gross > 0 ? roundMoney(gross + comm, settlement === 'RUB' ? 2 : 6) : 0;
  const totalSellCredit = gross > 0 ? roundMoney(gross - comm, settlement === 'RUB' ? 2 : 6) : 0;

  const onSubmitMarket = () => {
    if (execPrice == null) {
      Alert.alert('Нет цены', 'Не удалось получить котировку для исполнения.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      Alert.alert('Количество', 'Укажите количество лотов / монет.');
      return;
    }
    const res = executeTrade({
      side,
      market,
      symbol,
      displaySymbol,
      name,
      quantity: qty,
      executedPrice: execPrice,
      orderMode: 'market',
    });
    if (!res.ok) {
      Alert.alert('Отказ', res.error);
      return;
    }
    hapticSuccess();
    const px = res.executedPrice;
    const ccy = settlement === 'RUB' ? '₽' : '$';
    const priceStr = px.toFixed(settlement === 'RUB' ? 2 : 4);
    showTradeSuccess({
      title: 'Сделка исполнена',
      subtitle: `${side === 'buy' ? 'Покупка' : 'Продажа'} ${displaySymbol} · ${qty} шт. по ${priceStr} ${ccy}`,
    });
    if (onMarketFillSuccess) {
      onMarketFillSuccess({
        side,
        market,
        symbol,
        displaySymbol,
        name,
        quantity: qty,
        executedPrice: px,
        settlement,
      });
    } else {
      onSuccess();
    }
  };

  const onSubmitLimit = () => {
    if (execPrice == null) {
      Alert.alert('Нет цены', 'Нужна текущая котировка для проверки лимита.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      Alert.alert('Количество', 'Укажите количество.');
      return;
    }
    if (!Number.isFinite(limitPrice) || limitPrice <= 0) {
      Alert.alert('Лимитная цена', 'Укажите цену лимитной заявки.');
      return;
    }
    if (side === 'buy' && limitPrice < execPrice * 0.5) {
      Alert.alert('Проверка', 'Лимит сильно ниже рынка — заявка может не исполниться.');
    }
    const res = addLimitOrder({
      side,
      market,
      symbol,
      displaySymbol,
      name,
      quantity: qty,
      limitPrice,
      settlement,
    });
    if (!res.ok) {
      Alert.alert('Отказ', res.error);
      return;
    }
    hapticSuccess();
    Alert.alert('Заявка выставлена', 'Исполнение при достижении цены на рынке.');
    onSuccess();
  };

  const holding = holdings.find(
    (h) => h.market === market && h.symbol.toUpperCase() === symbol.toUpperCase()
  );

  return (
    <View>
      <Text style={styles.title}>{side === 'buy' ? 'Покупка' : 'Продажа'}</Text>
      <Text style={styles.sub}>
        {displaySymbol} · {name}
      </Text>
      <Text style={styles.subMuted}>
        Расчёт:{' '}
        {settlement === 'RUB'
          ? 'рублёвый счёт'
          : market === 'crypto'
            ? 'USDT-счёт для криптовалюты (при нехватке — долларовый счёт)'
            : 'долларовый счёт'}
      </Text>
      {settlement === 'USD' && market === 'crypto' && (
        <Text style={styles.subMuted}>
          Доступно: {formatUsdt(usdtCrypto)} · брокерский $: {formatMoney(usd, 'USD')}
        </Text>
      )}

      <View style={styles.modeRow}>
        <Pressable style={[styles.modeBtn, mode === 'market' && styles.modeBtnOn]} onPress={() => setMode('market')}>
          <Text style={[styles.modeText, mode === 'market' && styles.modeTextOn]}>Рыночная</Text>
        </Pressable>
        <Pressable style={[styles.modeBtn, mode === 'limit' && styles.modeBtnOn]} onPress={() => setMode('limit')}>
          <Text style={[styles.modeText, mode === 'limit' && styles.modeTextOn]}>Лимитная</Text>
        </Pressable>
      </View>

      <Text style={styles.label}>Текущая цена</Text>
      <Text style={[styles.price, { fontVariant: ['tabular-nums'] }]}>
        {loading ? '…' : execPrice != null ? execPrice.toFixed(settlement === 'RUB' ? 2 : 4) : '—'}{' '}
        {settlement === 'RUB' ? '₽' : '$'}
      </Text>
      {!loading && quoteStale && execPrice != null ? (
        <Text style={styles.staleNote}>Цена из кэша — при проблемах с сетью сверьте котировку на экране инструмента.</Text>
      ) : null}

      {mode === 'limit' && (
        <>
          <Text style={styles.label}>Лимитная цена исполнения</Text>
          <TextInput
            style={styles.input}
            placeholder={execPrice != null ? execPrice.toFixed(4) : '0'}
            placeholderTextColor={colors.muted}
            keyboardType="decimal-pad"
            value={limitPriceStr}
            onChangeText={setLimitPriceStr}
          />
        </>
      )}

      <Text style={styles.label}>Количество</Text>
      <TextInput
        style={styles.input}
        placeholder="0"
        placeholderTextColor={colors.muted}
        keyboardType="decimal-pad"
        value={qtyStr}
        onChangeText={setQtyStr}
      />
      {side === 'sell' && holding && <Text style={styles.hint}>В портфеле: {holding.quantity} шт.</Text>}

      {gross > 0 && (
        <SoftSurface variant="card" style={styles.card}>
          <Row
            styles={styles}
            label="Сумма (оценка)"
            value={`${gross.toFixed(settlement === 'RUB' ? 2 : 4)} ${settlement === 'RUB' ? '₽' : '$'}`}
          />
          <Row
            styles={styles}
            label="Комиссия (0.05%, мин.)"
            value={`${comm.toFixed(settlement === 'RUB' ? 2 : 4)} ${settlement === 'RUB' ? '₽' : '$'}`}
          />
          <Row
            styles={styles}
            label={side === 'buy' ? 'К списанию' : 'К зачислению'}
            value={`${(side === 'buy' ? totalBuy : totalSellCredit).toFixed(settlement === 'RUB' ? 2 : 4)} ${settlement === 'RUB' ? '₽' : '$'}`}
            bold
          />
        </SoftSurface>
      )}

      <Pressable
        style={[styles.submit, side === 'buy' ? styles.buy : styles.sell]}
        onPress={() => {
          hapticLight();
          if (mode === 'market') onSubmitMarket();
          else onSubmitLimit();
        }}
      >
        <Text style={styles.submitText}>{mode === 'market' ? 'Исполнить заявку' : 'Выставить лимит'}</Text>
      </Pressable>
    </View>
  );
}

function Row({
  label,
  value,
  bold,
  styles,
}: {
  label: string;
  value: string;
  bold?: boolean;
  styles: ReturnType<typeof StyleSheet.create>;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, bold && styles.rowValueBold]}>{value}</Text>
    </View>
  );
}
