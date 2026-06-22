import * as Haptics from 'expo-haptics';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import type { Market } from '../../types';
import type { OrderBookDepth, OrderBookSnapshot } from '../../services/instrumentOrderBook';
import { OrderBookDepthChart } from './OrderBookDepthChart';

type Theme = {
  text: string;
  muted: string;
  border: string;
  green: string;
  red: string;
  card: string;
  blue: string;
};

type Props = {
  market: Market;
  snapshot: OrderBookSnapshot | null;
  loading: boolean;
  error: string | null;
  priceDecimals: number;
  colors: Theme;
  /** Уровней в данных (переключатель глубины). */
  depth: OrderBookDepth;
  onDepthChange?: (d: OrderBookDepth) => void;
  /** Время успешной загрузки (ms). */
  updatedAt: number | null;
  /** Тап по уровню: покупка по bid, продажа по ask — открыть лимит с ценой. */
  onLevelPress?: (side: 'bid' | 'ask', price: number) => void;
  /** Цены открытых лимитных заявок (подсветка строк). */
  limitPrices?: number[];
  /** Долгое удержание области стакана — меню переноса в дневник (как у графика). */
  onLongPressJournal?: (pos: { absoluteX: number; absoluteY: number }) => void;
};

function fmtPrice(p: number, dec: number): string {
  if (!Number.isFinite(p)) return '—';
  return p.toFixed(dec);
}

function fmtQty(q: number): string {
  if (!Number.isFinite(q)) return '—';
  if (q >= 1e6) return `${(q / 1e6).toFixed(2)}M`;
  if (q >= 1e3) return `${(q / 1e3).toFixed(2)}K`;
  return q < 1 ? q.toFixed(4) : q.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

function priceNearLevel(a: number, b: number, decimals: number): boolean {
  const eps = 10 ** (-decimals) * 0.51;
  return Math.abs(a - b) <= eps;
}

const DEPTH_OPTIONS: OrderBookDepth[] = [5, 10, 20, 50, 100];

export function OrderBookPanel({
  market,
  snapshot,
  loading,
  error,
  priceDecimals,
  colors,
  depth,
  onDepthChange,
  updatedAt,
  onLevelPress,
  limitPrices = [],
  onLongPressJournal,
}: Props) {
  const { bidRows, askRows, maxBid, maxAsk, cumBids, cumAsks, spread, mid, spreadPct } = useMemo(() => {
    if (!snapshot) {
      return {
        bidRows: [] as { price: number; qty: number }[],
        askRows: [] as { price: number; qty: number }[],
        maxBid: 1,
        maxAsk: 1,
        cumBids: [] as number[],
        cumAsks: [] as number[],
        spread: null as number | null,
        mid: null as number | null,
        spreadPct: null as number | null,
      };
    }
    const bidRows = [...snapshot.bids].sort((a, b) => b.price - a.price);
    const askRows = [...snapshot.asks].sort((a, b) => a.price - b.price);
    const maxBid = Math.max(...bidRows.map((x) => x.qty), 1);
    const maxAsk = Math.max(...askRows.map((x) => x.qty), 1);
    let cb = 0;
    const cumBids = bidRows.map((r) => {
      cb += r.qty;
      return cb;
    });
    let ca = 0;
    const cumAsks = askRows.map((r) => {
      ca += r.qty;
      return ca;
    });
    const bestBid = bidRows[0]?.price;
    const bestAsk = askRows[0]?.price;
    let spread: number | null = null;
    let mid: number | null = null;
    let spreadPct: number | null = null;
    if (
      bestBid != null &&
      bestAsk != null &&
      Number.isFinite(bestBid) &&
      Number.isFinite(bestAsk) &&
      bestAsk >= bestBid
    ) {
      spread = bestAsk - bestBid;
      mid = (bestBid + bestAsk) / 2;
      spreadPct = mid > 0 ? (spread / mid) * 100 : null;
    }
    return { bidRows, askRows, maxBid, maxAsk, cumBids, cumAsks, spread, mid, spreadPct };
  }, [snapshot]);

  const rows = Math.max(bidRows.length, askRows.length, 0);

  const updatedLabel = useMemo(() => {
    if (updatedAt == null) return null;
    return new Date(updatedAt).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }, [updatedAt]);

  const bookJournalGesture = useMemo(() => {
    if (!onLongPressJournal) return null;
    const js = onLongPressJournal;
    const haptic = () => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    };
    return Gesture.LongPress()
      .minDuration(520)
      .maxDistance(36)
      .onStart((e) => {
        'worklet';
        runOnJS(haptic)();
        runOnJS(js)({ absoluteX: e.absoluteX, absoluteY: e.absoluteY });
      });
  }, [onLongPressJournal]);

  if (market === 'global') {
    return (
      <View style={styles.center}>
        <Text style={[styles.globalTitle, { color: colors.text }]}>Стакан недоступен</Text>
        <Text style={[styles.globalBody, { color: colors.muted }]}>
          Для инструментов «Мир» котировки приходят из внешних источников (Yahoo / Stooq). Поток заявок биржи (L2) в приложении
          не подключается — используйте экран инструмента на площадке листинга для глубины рынка.
        </Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <Text style={{ color: colors.muted }}>Загрузка стакана…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={{ color: colors.muted }}>{error}</Text>
      </View>
    );
  }

  if (!snapshot) {
    return (
      <View style={styles.center}>
        <Text style={{ color: colors.muted }}>Стакан для этого инструмента недоступен.</Text>
      </View>
    );
  }

  const hasLimits = limitPrices.length > 0;

  const bookMain = (
    <>
      {spread != null && mid != null ? (
        <View style={[styles.spreadCard, { borderColor: colors.border, backgroundColor: colors.card }]}>
          <View style={styles.spreadCol}>
            <Text style={[styles.spreadLbl, { color: colors.muted }]}>Лучший bid</Text>
            <Text style={[styles.spreadVal, { color: colors.green }]}>{fmtPrice(bidRows[0]!.price, priceDecimals)}</Text>
          </View>
          <View style={styles.spreadMid}>
            <Text style={[styles.spreadLbl, { color: colors.muted }]}>Спред</Text>
            <Text style={[styles.spreadValSm, { color: colors.text }]}>
              {fmtPrice(spread, priceDecimals)}
              {spreadPct != null ? ` (${spreadPct.toFixed(3)}%)` : ''}
            </Text>
            <Text style={[styles.midHint, { color: colors.muted }]}>mid {fmtPrice(mid, priceDecimals)}</Text>
          </View>
          <View style={styles.spreadCol}>
            <Text style={[styles.spreadLbl, { color: colors.muted }]}>Лучший ask</Text>
            <Text style={[styles.spreadVal, { color: colors.red }]}>{fmtPrice(askRows[0]!.price, priceDecimals)}</Text>
          </View>
        </View>
      ) : null}

      {snapshot.note ? <Text style={[styles.note, { color: colors.muted }]}>{snapshot.note}</Text> : null}

      <View style={[styles.chartCard, { borderColor: colors.border, backgroundColor: colors.card }]}>
        <OrderBookDepthChart
          bids={snapshot.bids}
          asks={snapshot.asks}
          bidColor={colors.green}
          askColor={colors.red}
          gridColor={colors.border}
        />
      </View>

      <View style={styles.ladderHead}>
        <Text style={[styles.headCell, { color: colors.muted, flex: 1.1 }]}>ПОКУПКА</Text>
        <Text style={[styles.headCell, { color: colors.muted, flex: 1.1, textAlign: 'right' }]}>ПРОДАЖА</Text>
      </View>

      <View style={styles.subHeadRow}>
        <View style={[styles.half, styles.subLeft]}>
          <Text style={[styles.subHead, { color: colors.muted }]}>Цена</Text>
          <Text style={[styles.subHead, { color: colors.muted }]}>Лоты</Text>
          <Text style={[styles.subHead, { color: colors.muted }]}>Σ</Text>
        </View>
        <View style={[styles.half, styles.subRight]}>
          <Text style={[styles.subHead, { color: colors.muted }]}>Σ</Text>
          <Text style={[styles.subHead, { color: colors.muted }]}>Лоты</Text>
          <Text style={[styles.subHead, { color: colors.muted }]}>Цена</Text>
        </View>
      </View>

      {Array.from({ length: rows }).map((_, i) => {
        const b = bidRows[i];
        const a = askRows[i];
        const bidPct = b ? (b.qty / maxBid) * 100 : 0;
        const askPct = a ? (a.qty / maxAsk) * 100 : 0;
        const bidLimit = b && hasLimits && limitPrices.some((p) => priceNearLevel(p, b.price, priceDecimals));
        const askLimit = a && hasLimits && limitPrices.some((p) => priceNearLevel(p, a.price, priceDecimals));

        return (
          <View
            key={`r-${i}`}
            style={[
              styles.row,
              { borderBottomColor: colors.border },
              (bidLimit || askLimit) && { backgroundColor: `${colors.blue}0c` },
            ]}
          >
            <View style={styles.half}>
              {b ? (
                <Pressable
                  style={styles.bidPress}
                  onPress={() => onLevelPress?.('bid', b.price)}
                  disabled={!onLevelPress}
                  accessibilityLabel={`Покупка по ${fmtPrice(b.price, priceDecimals)}`}
                >
                  <View style={styles.triRow}>
                    <Text style={[styles.triPrice, { color: colors.text }]}>{fmtPrice(b.price, priceDecimals)}</Text>
                    <View style={styles.volWrap}>
                      <View style={[styles.barBid, { width: `${bidPct}%`, backgroundColor: `${colors.green}38` }]} />
                      <Text style={[styles.vol, { color: colors.green }]}>{fmtQty(b.qty)}</Text>
                    </View>
                    <Text style={[styles.cum, { color: colors.muted }]}>{fmtQty(cumBids[i] ?? 0)}</Text>
                  </View>
                  {bidLimit ? (
                    <Text style={[styles.limitTag, { color: colors.blue }]}>ваша заявка</Text>
                  ) : null}
                </Pressable>
              ) : (
                <View style={styles.triRow} />
              )}
            </View>
            <View style={styles.half}>
              {a ? (
                <Pressable
                  style={styles.askPress}
                  onPress={() => onLevelPress?.('ask', a.price)}
                  disabled={!onLevelPress}
                  accessibilityLabel={`Продажа по ${fmtPrice(a.price, priceDecimals)}`}
                >
                  <View style={styles.triRow}>
                    <Text style={[styles.cum, { color: colors.muted }]}>{fmtQty(cumAsks[i] ?? 0)}</Text>
                    <View style={[styles.volWrap, { alignItems: 'flex-start' }]}>
                      <View style={[styles.barAsk, { width: `${askPct}%`, backgroundColor: `${colors.red}38` }]} />
                      <Text style={[styles.vol, { color: colors.red, alignSelf: 'flex-end' }]}>{fmtQty(a.qty)}</Text>
                    </View>
                    <Text style={[styles.triPrice, { color: colors.text, textAlign: 'right' }]}>
                      {fmtPrice(a.price, priceDecimals)}
                    </Text>
                  </View>
                  {askLimit ? (
                    <Text style={[styles.limitTag, { color: colors.blue, textAlign: 'right' }]}>ваша заявка</Text>
                  ) : null}
                </Pressable>
              ) : (
                <View style={styles.triRow} />
              )}
            </View>
          </View>
        );
      })}

      {onLevelPress || onLongPressJournal ? (
        <Text style={[styles.hint, { color: colors.muted }]}>
          {onLevelPress
            ? 'Нажмите на цену слева — заявка на покупку по этой цене, справа — на продажу (лимит подставится).'
            : ''}
          {onLevelPress && onLongPressJournal ? '\n' : ''}
          {onLongPressJournal ? 'Удерживайте область стакана — снимок в дневник (как у графика).' : ''}
        </Text>
      ) : null}
    </>
  );

  return (
    <View>
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: colors.text }]}>Стакан</Text>
        {updatedLabel ? (
          <Text style={[styles.meta, { color: colors.muted }]}>Обновлено {updatedLabel}</Text>
        ) : null}
      </View>

      {onDepthChange ? (
        <View style={styles.depthRow}>
          {DEPTH_OPTIONS.map((d) => {
            const on = depth === d;
            return (
              <Pressable
                key={d}
                onPress={() => onDepthChange(d)}
                style={[
                  styles.depthChip,
                  { borderColor: colors.border, backgroundColor: colors.card },
                  on && { borderColor: colors.blue, backgroundColor: `${colors.blue}14` },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Глубина ${d} уровней`}
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.depthChipText, { color: on ? colors.blue : colors.muted }]}>{d}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {bookJournalGesture ? (
        <GestureDetector gesture={bookJournalGesture}>
          <View>{bookMain}</View>
        </GestureDetector>
      ) : (
        bookMain
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: 24, alignItems: 'center', paddingHorizontal: 4 },
  globalTitle: { fontSize: 17, fontWeight: '800', marginBottom: 10, textAlign: 'center' },
  globalBody: { fontSize: 13, lineHeight: 19, textAlign: 'center', fontWeight: '500' },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  title: { fontSize: 17, fontWeight: '800' },
  meta: { fontSize: 11, fontWeight: '600' },
  depthRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  depthChip: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  depthChipText: { fontSize: 12, fontWeight: '800' },
  spreadCard: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    marginBottom: 10,
    alignItems: 'center',
  },
  spreadCol: { flex: 1, alignItems: 'center' },
  spreadMid: { flex: 1.2, alignItems: 'center', paddingHorizontal: 4 },
  spreadLbl: { fontSize: 10, fontWeight: '700', marginBottom: 4 },
  spreadVal: { fontSize: 15, fontWeight: '900' },
  spreadValSm: { fontSize: 13, fontWeight: '800' },
  midHint: { fontSize: 10, marginTop: 4, fontWeight: '600' },
  note: { fontSize: 11, lineHeight: 16, marginBottom: 10, fontWeight: '500' },
  chartCard: {
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 12,
  },
  ladderHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
    paddingHorizontal: 2,
  },
  headCell: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  subHeadRow: { flexDirection: 'row', marginBottom: 4, paddingHorizontal: 2 },
  subLeft: { flexDirection: 'row', gap: 4, flex: 1.1, paddingRight: 4 },
  subRight: { flexDirection: 'row', gap: 4, flex: 1.1, justifyContent: 'flex-end', paddingLeft: 4 },
  subHead: { fontSize: 9, fontWeight: '700', flex: 1, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 4,
    minHeight: 32,
  },
  half: { flex: 1.1 },
  bidPress: { width: '100%' },
  askPress: { width: '100%' },
  triRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 28,
  },
  triPrice: { fontSize: 13, fontWeight: '800', width: 56, flexShrink: 0 },
  cum: { fontSize: 11, fontWeight: '600', width: 44, textAlign: 'center' },
  volWrap: {
    flex: 1,
    position: 'relative',
    justifyContent: 'center',
    minHeight: 22,
    overflow: 'hidden',
    borderRadius: 4,
  },
  barBid: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 4,
  },
  barAsk: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: 4,
  },
  vol: { fontSize: 12, fontWeight: '700', paddingHorizontal: 2, zIndex: 1 },
  limitTag: { fontSize: 9, fontWeight: '800', marginTop: 2 },
  hint: { fontSize: 11, lineHeight: 16, marginTop: 12, fontWeight: '500' },
});
