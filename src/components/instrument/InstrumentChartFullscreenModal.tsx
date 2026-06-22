import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { AssetIcon } from '../AssetIcon';
import {
  CANDLE_TIME_PRESETS,
  LINE_TIME_PRESETS,
  type CandleTimePreset,
  type LineTimePreset,
} from '../../constants/chartTimeMenu';
import type { Market } from '../../types';
import type { Candle } from '../../types';
import {
  PriceChart,
  type ChartDisplayMode,
  type ChartDrawingTool,
  type ChartUserDrawing,
  type PriceChartIndicatorsControl,
} from '../PriceChart';

const CHART_TYPE_ITEMS: { mode: ChartDisplayMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { mode: 'line', label: 'Линия', icon: 'analytics-outline' },
  { mode: 'candle', label: 'Свечи', icon: 'bar-chart-outline' },
  { mode: 'heikin', label: 'Heikin', icon: 'layers-outline' },
  { mode: 'bars', label: 'Бары', icon: 'reorder-four-outline' },
];

const INDICATOR_CARDS: {
  id: string;
  title: string;
  hint: string;
  kind: 'ma' | 'rsi' | 'vol' | 'soon';
}[] = [
  { id: 'ma', title: 'MA', hint: 'простая скользящая', kind: 'ma' },
  { id: 'ema', title: 'EMA', hint: 'экспоненциальная', kind: 'soon' },
  { id: 'rsi', title: 'RSI', hint: 'индекс относительной силы', kind: 'rsi' },
  { id: 'macd', title: 'MACD', hint: 'схождение / расхождение', kind: 'soon' },
  { id: 'stoch', title: 'Stochastic', hint: 'стохастический осциллятор', kind: 'soon' },
  { id: 'vol', title: 'Объём', hint: 'полоса объёма под графиком', kind: 'vol' },
];

const DRAWING_ITEMS: { id: string; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'ruler', label: 'Линейка', icon: 'resize-outline' },
  { id: 'trend', label: 'Линия тренда', icon: 'trending-up-outline' },
  { id: 'h', label: 'Горизонтальная', icon: 'remove-outline' },
  { id: 'ray', label: 'Луч', icon: 'arrow-forward-outline' },
  { id: 'fibo', label: 'Фибо', icon: 'git-branch-outline' },
  { id: 'channel', label: 'Канал', icon: 'albums-outline' },
];

type Sheet = null | 'interval' | 'indicators' | 'drawing' | 'chartType';

type Props = {
  visible: boolean;
  onClose: () => void;
  market: Market;
  symbol: string;
  displaySymbol: string;
  instrName: string;
  price: number | null;
  priceDec: number;
  isRub: boolean;
  changePct: number;
  candles: Candle[];
  chartMode: ChartDisplayMode;
  onChartModeChange: (m: ChartDisplayMode) => void;
  linePresetKey: string;
  candlePresetKey: string;
  onLinePresetKey: (k: string) => void;
  onCandlePresetKey: (k: string) => void;
  chartBusy: boolean;
  intervalTrend?: 'up' | 'down' | 'flat';
  intervalLabel?: string;
  /** Короткая подпись интервала на кнопке (Д / Н / М …). */
  intervalShortLabel: string;
  onLongPressJournal?: (pos: { absoluteX: number; absoluteY: number }) => void;
  onBuy: () => void;
  /** Продажа из позиции — не закрывает полноэкран (модалка сделки поверх). */
  canSell?: boolean;
  onSell?: () => void;
  onSearch: () => void;
  onOrders?: () => void;
  /** Снимок графика в дневник (кнопка «поделиться» в тулбаре). */
  onChartExportBoard?: () => void;
  onChartExportNote?: () => void;
};

export function InstrumentChartFullscreenModal({
  visible,
  onClose,
  market,
  symbol,
  displaySymbol,
  instrName,
  price,
  priceDec,
  isRub,
  changePct,
  candles,
  chartMode,
  onChartModeChange,
  linePresetKey,
  candlePresetKey,
  onLinePresetKey,
  onCandlePresetKey,
  chartBusy,
  intervalTrend,
  intervalLabel,
  intervalShortLabel,
  onLongPressJournal,
  onBuy,
  canSell = false,
  onSell,
  onSearch,
  onOrders,
  onChartExportBoard,
  onChartExportNote,
}: Props) {
  const insets = useSafeAreaInsets();
  const { colors, isDark, modalBackdrop, modalSurface } = useTheme();
  const { width: winW, height: winH } = useWindowDimensions();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [fsMa, setFsMa] = useState(false);
  const [fsRsi, setFsRsi] = useState(false);
  const [fsVol, setFsVol] = useState(true);
  const [chartDrawingTool, setChartDrawingTool] = useState<ChartDrawingTool>('none');
  const [userDrawings, setUserDrawings] = useState<ChartUserDrawing[]>([]);

  useEffect(() => {
    if (!visible) {
      setChartDrawingTool('none');
      setUserDrawings([]);
    }
  }, [visible]);

  const chartIndicators: PriceChartIndicatorsControl = useMemo(
    () => ({
      ma: fsMa,
      rsi: fsRsi,
      vol: fsVol,
      onMa: setFsMa,
      onRsi: setFsRsi,
      onVol: setFsVol,
    }),
    [fsMa, fsRsi, fsVol]
  );

  const closeSheet = useCallback(() => setSheet(null), []);

  const chColor = changePct >= 0 ? colors.green : colors.red;
  const accent = changePct >= 0 ? colors.green : colors.red;

  const chartH = useMemo(() => Math.max(220, Math.round(winH * 0.44)), [winH]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        gestureRoot: { flex: 1 },
        root: { flex: 1, backgroundColor: colors.bg },
        topBar: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 8,
          paddingVertical: 6,
        },
        iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
        iconBtnRing: {
          borderRadius: 12,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.blue,
          backgroundColor: colors.card,
        },
        pill: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 999,
          backgroundColor: colors.card,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          maxWidth: '46%',
        },
        pillTicker: { color: colors.text, fontWeight: '800', fontSize: 15, flexShrink: 1 },
        infoBlock: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
        assetName: { color: colors.text, fontSize: 20, fontWeight: '800' },
        priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 6, flexWrap: 'wrap' },
        priceMain: { color: colors.text, fontSize: 22, fontWeight: '700' },
        priceCh: { fontSize: 16, fontWeight: '700' },
        ordersChip: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          alignSelf: 'flex-start',
          marginTop: 10,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 999,
          backgroundColor: colors.surfaceMuted,
        },
        ordersChipText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
        chartWrap: { alignItems: 'center', marginTop: 4 },
        ohlcStrip: {
          color: colors.muted,
          fontSize: 12,
          fontWeight: '600',
          paddingHorizontal: 16,
          marginTop: 6,
          lineHeight: 16,
        },
        drawHint: {
          color: colors.blue,
          fontSize: 12,
          fontWeight: '700',
          paddingHorizontal: 16,
          marginTop: 4,
          lineHeight: 16,
        },
        sheetFooterBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          marginTop: 16,
          paddingVertical: 14,
          paddingHorizontal: 14,
          borderRadius: 12,
          backgroundColor: colors.surfaceMuted,
        },
        sheetFooterBtnText: { color: colors.text, fontWeight: '700', fontSize: 15 },
        toolbar: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 12,
          paddingTop: 10,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          backgroundColor: colors.bg,
        },
        toolBtn: {
          width: 48,
          height: 48,
          borderRadius: 14,
          backgroundColor: colors.card,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        toolIntervalText: { color: colors.text, fontWeight: '900', fontSize: 16 },
        fxF: { color: colors.text, fontSize: 17, fontWeight: '800', fontStyle: 'italic' },
        fxX: { color: colors.text, fontSize: 11, fontWeight: '800', marginBottom: 3, marginLeft: 1 },
        tradeBtnGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        sellBtn: {
          width: 48,
          height: 48,
          borderRadius: 14,
          backgroundColor: colors.red,
          alignItems: 'center',
          justifyContent: 'center',
        },
        sellBtnText: { color: '#fff', fontWeight: '900', fontSize: 18 },
        buyBtn: {
          width: 52,
          height: 52,
          borderRadius: 14,
          backgroundColor: colors.green,
          alignItems: 'center',
          justifyContent: 'center',
        },
        buyBtnText: { color: '#fff', fontWeight: '900', fontSize: 20 },
        sheetBackdrop: {
          ...StyleSheet.absoluteFillObject,
          backgroundColor: modalBackdrop,
        },
        sheet: {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          maxHeight: '72%',
          backgroundColor: modalSurface(colors.surfaceElevated),
          borderTopLeftRadius: 16,
          borderTopRightRadius: 16,
          paddingHorizontal: 16,
          paddingTop: 8,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        sheetHandle: {
          alignSelf: 'center',
          width: 40,
          height: 4,
          borderRadius: 2,
          backgroundColor: colors.border,
          marginBottom: 12,
        },
        sheetTitle: { color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: 14 },
        sheetSection: {
          color: colors.muted,
          fontSize: 12,
          fontWeight: '800',
          letterSpacing: 0.6,
          marginBottom: 10,
          marginTop: 4,
        },
        sheetScroll: { maxHeight: 420 },
        sheetGrid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
        sheetCard: {
          width: '47%',
          minHeight: 88,
          borderRadius: 14,
          backgroundColor: colors.surfaceMuted,
          padding: 14,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
        },
        sheetCardOn: { backgroundColor: colors.text },
        sheetCardTitle: { color: colors.text, fontWeight: '800', fontSize: 14, textAlign: 'center' },
        sheetCardTitleOn: { color: colors.bg },
        intervalRow: {
          paddingVertical: 14,
          paddingHorizontal: 14,
          borderRadius: 12,
          backgroundColor: colors.surfaceMuted,
          marginBottom: 8,
        },
        intervalRowOn: { backgroundColor: colors.text },
        intervalRowText: { color: colors.text, fontWeight: '700', fontSize: 15 },
        intervalRowTextOn: { color: colors.bg, fontWeight: '800' },
        indicatorCard: {
          width: '47%',
          minHeight: 100,
          borderRadius: 14,
          backgroundColor: colors.surfaceMuted,
          padding: 12,
          marginBottom: 10,
        },
        indicatorCardOn: { backgroundColor: colors.text },
        indicatorCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
        indicatorCardTitle: { color: colors.text, fontWeight: '900', fontSize: 18 },
        indicatorCardTitleOn: { color: colors.bg },
        indicatorHint: { color: colors.muted, fontSize: 11, marginTop: 8, lineHeight: 15 },
        indicatorHintOn: { color: colors.bg, opacity: 0.85 },
      }),
    [colors, modalBackdrop, modalSurface]
  );

  const ohlcStripText = useMemo(() => {
    if (candles.length < 1) return null;
    const last = candles[candles.length - 1]!;
    if (chartMode === 'line') {
      const lo = Math.min(...candles.map((c) => c.low));
      const hi = Math.max(...candles.map((c) => c.high));
      return `Min–max на графике: ${lo.toFixed(priceDec)} – ${hi.toFixed(priceDec)} ${isRub ? '₽' : '$'}`;
    }
    return `O ${last.open.toFixed(priceDec)} · H ${last.high.toFixed(priceDec)} · L ${last.low.toFixed(priceDec)} · C ${last.close.toFixed(priceDec)} ${isRub ? '₽' : '$'}`;
  }, [candles, chartMode, priceDec, isRub]);

  const openChartExportMenu = useCallback(() => {
    void Haptics.selectionAsync();
    if (candles.length < 2) {
      Alert.alert('График', 'Недостаточно точек для снимка.');
      return;
    }
    const opts: { text: string; style?: 'cancel'; onPress?: () => void }[] = [];
    if (onChartExportBoard) opts.push({ text: 'На доску', onPress: onChartExportBoard });
    if (onChartExportNote) opts.push({ text: 'В заметку', onPress: onChartExportNote });
    if (opts.length === 0) {
      Alert.alert('Дневник', 'Удерживайте график — меню переноса в дневник.');
      return;
    }
    opts.push({ text: 'Отмена', style: 'cancel' });
    Alert.alert('Снимок графика', 'Куда перенести?', opts);
  }, [candles.length, onChartExportBoard, onChartExportNote]);

  const applyLinePreset = useCallback(
    (p: LineTimePreset) => {
      onLinePresetKey(p.key);
      void Haptics.selectionAsync();
      closeSheet();
    },
    [onLinePresetKey, closeSheet]
  );

  const applyCandlePreset = useCallback(
    (p: CandleTimePreset) => {
      onCandlePresetKey(p.key);
      void Haptics.selectionAsync();
      closeSheet();
    },
    [onCandlePresetKey, closeSheet]
  );

  const onIndicatorCard = useCallback(
    (kind: 'ma' | 'rsi' | 'vol' | 'soon') => {
      void Haptics.selectionAsync();
      if (kind === 'soon') {
        Alert.alert('Скоро', 'Индикатор будет доступен в следующих версиях.');
        return;
      }
      if (kind === 'ma') setFsMa((v) => !v);
      if (kind === 'rsi') setFsRsi((v) => !v);
      if (kind === 'vol') setFsVol((v) => !v);
    },
    []
  );

  const pickDrawingTool = useCallback(
    (id: string) => {
      void Haptics.selectionAsync();
      const map: Record<string, ChartDrawingTool> = {
        ruler: 'ruler',
        trend: 'trend',
        h: 'h',
        ray: 'ray',
        fibo: 'fibo',
        channel: 'channel',
      };
      setChartDrawingTool(map[id] ?? 'none');
      closeSheet();
    },
    [closeSheet]
  );

  const drawingHint = useMemo(() => {
    if (chartDrawingTool === 'none') return null;
    if (chartDrawingTool === 'h') {
      return 'Коснитесь или ведите по области цены — уровень закрепится при отпускании.';
    }
    if (chartDrawingTool === 'channel') {
      return 'Два касания задают линию; третью точку ведите пальцем или коснитесь ещё раз.';
    }
    return 'Первое касание — начало; вторую точку ведите пальцем или коснитесь снова.';
  }, [chartDrawingTool]);

  const sheetTitle =
    sheet === 'interval'
      ? 'Интервал'
      : sheet === 'indicators'
        ? 'Индикаторы'
        : sheet === 'drawing'
          ? 'Графические элементы'
          : sheet === 'chartType'
            ? 'Тип графика'
            : '';

  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.gestureRoot}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onClose();
            }}
            style={styles.iconBtn}
            hitSlop={10}
            accessibilityLabel="Назад"
          >
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </Pressable>
          <View style={styles.pill}>
            <AssetIcon market={market} symbol={symbol} size={22} />
            <Text style={styles.pillTicker} numberOfLines={1}>
              {displaySymbol}
            </Text>
            <Pressable
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onClose();
              }}
              hitSlop={8}
              accessibilityLabel="Закрыть полноэкранный график"
            >
              <Ionicons name="close-circle" size={20} color={colors.muted} />
            </Pressable>
          </View>
          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onSearch();
            }}
            style={[styles.iconBtn, styles.iconBtnRing]}
            accessibilityLabel="Поиск и сравнение"
          >
            <Ionicons name="search-outline" size={22} color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.infoBlock}>
          <Text style={styles.assetName} numberOfLines={1}>
            {instrName || displaySymbol}
          </Text>
          <View style={styles.priceRow}>
            <Text style={styles.priceMain}>
              {price != null ? `${price.toFixed(priceDec)} ${isRub ? '₽' : '$'}` : '—'}
            </Text>
            {candles.length >= 2 ? (
              <Text style={[styles.priceCh, { color: chColor }]}>
                {changePct >= 0 ? '+' : ''}
                {changePct.toFixed(2)}%
              </Text>
            ) : null}
          </View>
          {onOrders ? (
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                onOrders();
              }}
              style={styles.ordersChip}
            >
              <Ionicons name="eye-outline" size={14} color={colors.muted} />
              <Text style={styles.ordersChipText}>Заявки</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.chartWrap}>
          <PriceChart
            candles={candles}
            mode={chartMode}
            accent={accent}
            upColor={colors.green}
            downColor={colors.red}
            gridColor={colors.border}
            mutedColor={colors.muted}
            intervalTrend={intervalTrend}
            intervalLabel={intervalLabel}
            tinvestVariant
            priceDecimals={priceDec}
            interactive
            enableHorizontalPan
            loading={chartBusy && candles.length === 0}
            refreshing={chartBusy && candles.length > 0}
            widthOverride={winW}
            height={chartH}
            onLongPressJournal={chartDrawingTool === 'none' ? onLongPressJournal : undefined}
            omitToolbar
            chartIndicators={chartIndicators}
            maxZoom={6}
            showZoomGestureHint
            crosshairFingerScrub
            crosshairGuideColor={colors.blue}
            crosshairTooltipColors={{ fill: colors.card, text: '#ffffff' }}
            chartDrawingTool={chartDrawingTool}
            userDrawings={userDrawings}
            onUserDrawingsChange={setUserDrawings}
            drawingColor={colors.blue}
          />
        </View>

        {ohlcStripText ? (
          <Text style={styles.ohlcStrip} numberOfLines={2}>
            {ohlcStripText}
          </Text>
        ) : null}
        {drawingHint ? (
          <Text style={styles.drawHint} numberOfLines={2}>
            {drawingHint}
          </Text>
        ) : null}

        <View style={{ flex: 1 }} />

        <View style={[styles.toolbar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Pressable
            style={styles.toolBtn}
            onPress={() => {
              void Haptics.selectionAsync();
              setSheet('chartType');
            }}
            accessibilityLabel="Тип графика"
          >
            <Ionicons
              name={chartMode === 'line' ? 'analytics-outline' : 'bar-chart-outline'}
              size={22}
              color={colors.text}
            />
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => {
              void Haptics.selectionAsync();
              setSheet('interval');
            }}
            accessibilityLabel="Интервал"
          >
            <Text style={styles.toolIntervalText}>{intervalShortLabel}</Text>
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => {
              void Haptics.selectionAsync();
              setSheet('indicators');
            }}
            accessibilityLabel="Индикаторы"
          >
            <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
              <Text style={styles.fxF}>f</Text>
              <Text style={styles.fxX}>x</Text>
            </View>
          </Pressable>
          <Pressable
            style={[
              styles.toolBtn,
              chartDrawingTool !== 'none' && { borderColor: colors.blue, borderWidth: 2 },
            ]}
            onPress={() => {
              void Haptics.selectionAsync();
              setSheet('drawing');
            }}
            accessibilityLabel="Графические элементы"
          >
            <Ionicons name="brush-outline" size={22} color={colors.text} />
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={openChartExportMenu}
            accessibilityLabel="Снимок в дневник"
          >
            <Ionicons name="share-outline" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.tradeBtnGroup}>
            {canSell && onSell ? (
              <Pressable
                style={styles.sellBtn}
                onPress={() => {
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                  onSell();
                }}
                accessibilityLabel="Продать"
              >
                <Text style={styles.sellBtnText}>П</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={styles.buyBtn}
              onPress={() => {
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                onBuy();
              }}
              accessibilityLabel="Купить"
            >
              <Text style={styles.buyBtnText}>К</Text>
            </Pressable>
          </View>
        </View>

        {sheet != null ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            <Pressable style={styles.sheetBackdrop} onPress={closeSheet} />
            <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
              <View style={styles.sheetHandle} />
              <Text style={styles.sheetTitle}>{sheetTitle}</Text>
              {sheet === 'chartType' ? (
                <View style={styles.sheetGrid2}>
                  {CHART_TYPE_ITEMS.map((it) => {
                    const on = chartMode === it.mode;
                    return (
                      <Pressable
                        key={it.mode}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          onChartModeChange(it.mode);
                          closeSheet();
                        }}
                        style={[styles.sheetCard, on && styles.sheetCardOn]}
                      >
                        <Ionicons name={it.icon} size={28} color={on ? colors.bg : colors.text} />
                        <Text style={[styles.sheetCardTitle, on && styles.sheetCardTitleOn]}>{it.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
              {sheet === 'interval' ? (
                <ScrollView style={styles.sheetScroll} keyboardShouldPersistTaps="handled">
                  {chartMode === 'line' ? (
                    <>
                      <Text style={styles.sheetSection}>Линия</Text>
                      {LINE_TIME_PRESETS.map((p) => (
                        <Pressable
                          key={p.key}
                          onPress={() => applyLinePreset(p)}
                          style={[
                            styles.intervalRow,
                            linePresetKey === p.key && styles.intervalRowOn,
                          ]}
                        >
                          <Text
                            style={[
                              styles.intervalRowText,
                              linePresetKey === p.key && styles.intervalRowTextOn,
                            ]}
                          >
                            {p.label}
                          </Text>
                        </Pressable>
                      ))}
                    </>
                  ) : (
                    <>
                      <Text style={styles.sheetSection}>Свечи и OHLC</Text>
                      {CANDLE_TIME_PRESETS.map((p) => (
                        <Pressable
                          key={p.key}
                          onPress={() => applyCandlePreset(p)}
                          style={[
                            styles.intervalRow,
                            candlePresetKey === p.key && styles.intervalRowOn,
                          ]}
                        >
                          <Text
                            style={[
                              styles.intervalRowText,
                              candlePresetKey === p.key && styles.intervalRowTextOn,
                            ]}
                          >
                            {p.label}
                          </Text>
                        </Pressable>
                      ))}
                    </>
                  )}
                </ScrollView>
              ) : null}
              {sheet === 'indicators' ? (
                <ScrollView style={styles.sheetScroll} keyboardShouldPersistTaps="handled">
                  <Text style={styles.sheetSection}>Скользящие и осцилляторы</Text>
                  <View style={styles.sheetGrid2}>
                    {INDICATOR_CARDS.map((c) => {
                      const active =
                        (c.kind === 'ma' && fsMa) ||
                        (c.kind === 'rsi' && fsRsi) ||
                        (c.kind === 'vol' && fsVol);
                      return (
                        <Pressable
                          key={c.id}
                          onPress={() => onIndicatorCard(c.kind)}
                          style={[styles.indicatorCard, active && styles.indicatorCardOn]}
                        >
                          <View style={styles.indicatorCardTop}>
                            <Text style={[styles.indicatorCardTitle, active && styles.indicatorCardTitleOn]}>
                              {c.title}
                            </Text>
                            {c.kind !== 'soon' ? (
                              <Ionicons
                                name="help-circle-outline"
                                size={18}
                                color={active ? colors.bg : colors.muted}
                              />
                            ) : null}
                          </View>
                          <Text style={[styles.indicatorHint, active && styles.indicatorHintOn]}>{c.hint}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
              ) : null}
              {sheet === 'drawing' ? (
                <>
                  <Text style={styles.sheetSection}>Линии</Text>
                  <View style={styles.sheetGrid2}>
                    {DRAWING_ITEMS.map((d) => (
                      <Pressable key={d.id} onPress={() => pickDrawingTool(d.id)} style={styles.sheetCard}>
                        <Ionicons name={d.icon} size={28} color={colors.text} />
                        <Text style={styles.sheetCardTitle}>{d.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {userDrawings.length > 0 ? (
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setUserDrawings([]);
                      }}
                      style={styles.sheetFooterBtn}
                    >
                      <Ionicons name="trash-outline" size={20} color={colors.red} />
                      <Text style={styles.sheetFooterBtnText}>Стереть все линии</Text>
                    </Pressable>
                  ) : null}
                  {chartDrawingTool !== 'none' ? (
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setChartDrawingTool('none');
                        closeSheet();
                      }}
                      style={styles.sheetFooterBtn}
                    >
                      <Ionicons name="hand-left-outline" size={20} color={colors.muted} />
                      <Text style={[styles.sheetFooterBtnText, { color: colors.muted }]}>Только просмотр</Text>
                    </Pressable>
                  ) : null}
                </>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
