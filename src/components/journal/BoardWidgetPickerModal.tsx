import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  type ListRenderItem,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import type { BoardWidgetKind } from '../../journal/journalTypes';

export const BOARD_WIDGET_PICKER_OPTIONS: {
  kind: BoardWidgetKind;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint: string;
}[] = [
  {
    kind: 'portfolio_balance',
    icon: 'wallet-outline',
    label: 'Баланс портфеля',
    hint: 'Капитал, свободный кэш и нереализованный P/L',
  },
  {
    kind: 'calculator',
    icon: 'calculator-outline',
    label: 'Калькулятор',
    hint: 'Выражения и проценты прямо на доске',
  },
  {
    kind: 'quote_spark',
    icon: 'pulse-outline',
    label: 'Котировка',
    hint: 'Мини-график, свечи или стакан по выбранному тикеру',
  },
  {
    kind: 'news_headlines',
    icon: 'newspaper-outline',
    label: 'Новости',
    hint: 'Главные заголовки по инструменту',
  },
  {
    kind: 'weather',
    icon: 'partly-sunny-outline',
    label: 'Погода',
    hint: 'Текущая температура для города или геолокации',
  },
  {
    kind: 'watchlist',
    icon: 'list-outline',
    label: 'Список наблюдения',
    hint: 'Тикеры из вашего списка наблюдения с ценой и изменением за день',
  },
  {
    kind: 'clock',
    icon: 'time-outline',
    label: 'Часы',
    hint: 'Текущее время на доске; стиль можно сменить в меню виджета',
  },
  {
    kind: 'economic_calendar',
    icon: 'calendar-outline',
    label: 'Календарь',
    hint: 'События и напоминания на день',
  },
];

const CORNER_RX = 12;
const DEMO_SPARK = [42, 44, 43, 47, 46, 49, 48, 52, 51, 54];

type PreviewPalette = {
  text: string;
  muted: string;
  border: string;
  blue: string;
  green: string;
  red: string;
  card: string;
  surfaceMuted: string;
};

function widgetIcon(kind: BoardWidgetKind): keyof typeof Ionicons.glyphMap {
  const row = BOARD_WIDGET_PICKER_OPTIONS.find((o) => o.kind === kind);
  return row?.icon ?? 'apps-outline';
}

function widgetHeaderLabel(kind: BoardWidgetKind): string {
  const row = BOARD_WIDGET_PICKER_OPTIONS.find((o) => o.kind === kind);
  return row?.label ?? 'Виджет';
}

function MiniSparkPreview({ w, h, stroke }: { w: number; h: number; stroke: string }) {
  const values = DEMO_SPARK;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = 4;
  const innerW = Math.max(1, w - pad * 2);
  const innerH = Math.max(1, h - pad * 2);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => {
      const x = pad + (innerW * i) / (values.length - 1);
      const y = pad + innerH - (innerH * (v - min)) / span;
      return `${x},${y}`;
    })
    .join(' ');
  return (
    <Svg width={w} height={h}>
      <Polyline points={pts} fill="none" stroke={stroke} strokeWidth={2} />
    </Svg>
  );
}

function WidgetChrome({
  kind,
  colors,
  children,
  width,
}: {
  kind: BoardWidgetKind;
  colors: PreviewPalette;
  children: React.ReactNode;
  width: number;
}) {
  return (
    <View
      style={{
        width,
        backgroundColor: colors.card,
        borderRadius: CORNER_RX,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        padding: 10,
        shadowColor: '#000',
        shadowOpacity: 0.08,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
        elevation: 4,
      }}
    >
      {!(kind === 'economic_calendar') ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <Ionicons name={widgetIcon(kind)} size={18} color={colors.blue} />
          <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text, flex: 1 }} numberOfLines={1}>
            {widgetHeaderLabel(kind)}
          </Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

function WidgetPreviewBody({ kind, colors, width }: { kind: BoardWidgetKind; colors: PreviewPalette; width: number }) {
  const innerW = width - 20;
  switch (kind) {
    case 'portfolio_balance':
      return (
        <View style={{ marginTop: 4, gap: 6 }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] }}>
            {`1 248 350,42 ${'\u20BD'}`}
          </Text>
          <Text style={{ fontSize: 12, color: colors.muted, fontVariant: ['tabular-nums'] }}>
            {`Кэш 102 400,00 ${'\u20BD'} · P/L `}
            <Text style={{ color: colors.green }}>+12 840,10 (+1,04%)</Text>
          </Text>
        </View>
      );
    case 'calculator':
      return (
        <View style={{ marginTop: 4 }} pointerEvents="none">
          <View
            style={{
              borderRadius: 14,
              paddingVertical: 12,
              paddingHorizontal: 14,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              backgroundColor: colors.surfaceMuted,
            }}
          >
            <Text
              style={{
                fontSize: 18,
                fontWeight: '800',
                fontVariant: ['tabular-nums'],
                color: colors.text,
                textAlign: 'right',
              }}
              numberOfLines={1}
            >
              1 248,5
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
            {['C', '7', '8', '9'].map((k) => (
              <View
                key={k}
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  borderRadius: 8,
                  backgroundColor: colors.surfaceMuted,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.border,
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>{k}</Text>
              </View>
            ))}
          </View>
        </View>
      );
    case 'quote_spark':
      return (
        <View style={{ marginTop: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                SBER
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
                График · пример
              </Text>
            </View>
            <Ionicons name="expand-outline" size={22} color={colors.blue} />
          </View>
          <Text
            style={{
              marginTop: 4,
              fontSize: 17,
              fontWeight: '800',
              fontVariant: ['tabular-nums'],
              color: colors.text,
            }}
          >
            287,44{' '}
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.green }}>(+0,62%)</Text>
          </Text>
          <View style={{ marginTop: 6, alignItems: 'center' }}>
            <MiniSparkPreview w={Math.max(140, innerW - 8)} h={50} stroke={colors.blue} />
          </View>
        </View>
      );
    case 'news_headlines':
      return (
        <View style={{ marginTop: 4 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.muted }} numberOfLines={1}>
            GAZP · Газпром
          </Text>
          <Text style={{ marginTop: 8, fontSize: 14, fontWeight: '700', color: colors.text, lineHeight: 20 }} numberOfLines={3}>
            Дивиденды и отчётность: что смотреть инвестору на этой неделе
          </Text>
        </View>
      );
    case 'weather':
      return (
        <View style={{ marginTop: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }} numberOfLines={2}>
            Москва
          </Text>
          <Text style={{ marginTop: 8, fontSize: 22, fontWeight: '800', color: colors.blue }}>−3°C</Text>
          <Text style={{ marginTop: 6, fontSize: 11, color: colors.muted }}>Облачно · пример</Text>
        </View>
      );
    case 'watchlist':
      return (
        <View style={{ marginTop: 6, gap: 8 }}>
          {[
            { t: 'SBER', p: '287,44', ch: '+0,6%', up: true },
            { t: 'GAZP', p: '164,12', ch: '−0,3%', up: false },
            { t: 'LKOH', p: '6 542,0', ch: '+1,1%', up: true },
          ].map((row) => (
            <View
              key={row.t}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 6,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.border,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>{row.t}</Text>
              <Text style={{ fontSize: 13, fontVariant: ['tabular-nums'], color: colors.text }}>{row.p}</Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: row.up ? colors.green : colors.red }}>{row.ch}</Text>
            </View>
          ))}
        </View>
      );
    case 'clock': {
      const demo = new Date();
      const timeLine = new Intl.DateTimeFormat('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(demo);
      const dateLine = new Intl.DateTimeFormat('ru-RU', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(demo);
      return (
        <View style={{ marginTop: 8, alignItems: 'center' }}>
          <Text
            style={{
              fontSize: 28,
              fontWeight: '800',
              fontVariant: ['tabular-nums'],
              color: colors.text,
              letterSpacing: -0.5,
            }}
          >
            {timeLine}
          </Text>
          <Text style={{ fontSize: 12, fontWeight: '600', color: colors.muted, marginTop: 6, textAlign: 'center' }}>
            {dateLine}
          </Text>
        </View>
      );
    }
    case 'economic_calendar': {
      const today = new Date();
      const weekdayRaw = new Intl.DateTimeFormat('ru-RU', { weekday: 'long' }).format(today);
      const weekdayLine = weekdayRaw.replace(/^./, (c) => c.toUpperCase());
      const dateLine = new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(today);
      return (
        <View style={{ marginTop: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Ionicons name={widgetIcon(kind)} size={18} color={colors.blue} />
            <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text, flex: 1 }} numberOfLines={1}>
              {widgetHeaderLabel(kind)}
            </Text>
          </View>
          <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }} numberOfLines={1}>
            {weekdayLine}
          </Text>
          <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted, marginTop: 5 }} numberOfLines={2}>
            {dateLine}
          </Text>
          <Text style={{ fontSize: 14, fontWeight: '800', color: colors.green, marginTop: 8 }} numberOfLines={2}>
            2 события сегодня
          </Text>
        </View>
      );
    }
    default:
      return null;
  }
}

export function BoardWidgetPickerModal({
  visible,
  onClose,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (kind: BoardWidgetKind) => void;
}) {
  const { colors, modalBackdrop, modalSurface } = useTheme();
  const { width: winW } = useWindowDimensions();
  const listRef = useRef<FlatList<(typeof BOARD_WIDGET_PICKER_OPTIONS)[number]> | null>(null);
  const [page, setPage] = useState(0);

  const cardOuterW = Math.max(0, winW - 48);
  const innerW = Math.max(0, cardOuterW - 40);
  /** Ширина слайда: не шире внутренней области карточки; на широких экранах не больше привычного шага. */
  const pageW =
    innerW < 200
      ? Math.max(160, innerW)
      : Math.min(innerW, Math.max(260, winW - 88));

  const previewPalette = useMemo<PreviewPalette>(
    () => ({
      text: colors.text,
      muted: colors.muted,
      border: colors.border,
      blue: colors.blue,
      green: colors.green,
      red: colors.red,
      card: colors.card,
      surfaceMuted: colors.surfaceMuted,
    }),
    [colors]
  );

  useEffect(() => {
    if (!visible) return;
    setPage(0);
    requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    });
  }, [visible]);

  const onScrollEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const next = Math.round(x / pageW);
    setPage(Math.max(0, Math.min(next, BOARD_WIDGET_PICKER_OPTIONS.length - 1)));
  }, [pageW]);

  const renderItem: ListRenderItem<(typeof BOARD_WIDGET_PICKER_OPTIONS)[number]> = useCallback(
    ({ item }) => (
      <View style={{ width: pageW, paddingBottom: 4 }}>
        <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text, marginBottom: 4 }} numberOfLines={2}>
          {item.label}
        </Text>
        <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 14, lineHeight: 18 }}>{item.hint}</Text>
        <WidgetChrome kind={item.kind} colors={previewPalette} width={pageW}>
          <WidgetPreviewBody kind={item.kind} colors={previewPalette} width={pageW} />
        </WidgetChrome>
        <Pressable
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            onSelect(item.kind);
          }}
          style={{
            marginTop: 16,
            paddingVertical: 14,
            borderRadius: 12,
            backgroundColor: colors.blue,
            alignItems: 'center',
          }}
          accessibilityLabel={`Добавить виджет ${item.label}`}
        >
          <Text style={{ fontWeight: '800', fontSize: 16, color: '#fff' }}>Добавить на доску</Text>
        </Pressable>
      </View>
    ),
    [colors.blue, colors.muted, colors.text, onSelect, pageW, previewPalette]
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1 }}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: modalBackdrop }]}
          onPress={onClose}
          accessibilityLabel="Закрыть"
        />
        <View
          pointerEvents="box-none"
          style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
        >
          <View
            style={{
              marginHorizontal: 24,
              marginVertical: 24,
              padding: 20,
              borderRadius: 16,
              backgroundColor: modalSurface(colors.card),
              borderWidth: 1,
              borderColor: colors.border,
              maxHeight: '88%',
              width: cardOuterW > 0 ? cardOuterW : '100%',
              maxWidth: '100%',
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>Виджеты</Text>
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 12, lineHeight: 18 }}>
              Листайте влево и вправо, чтобы увидеть превью. Нажмите «Добавить на доску», чтобы поставить виджет на
              активную доску.
            </Text>
            <FlatList
              ref={listRef}
              data={BOARD_WIDGET_PICKER_OPTIONS}
              keyExtractor={(it) => it.kind}
              renderItem={renderItem}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              bounces={false}
              onMomentumScrollEnd={onScrollEnd}
              onScrollEndDrag={onScrollEnd}
              getItemLayout={(_, index) => ({ length: pageW, offset: pageW * index, index })}
              style={{ width: pageW, alignSelf: 'center' }}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 14 }}>
              {BOARD_WIDGET_PICKER_OPTIONS.map((_, i) => (
                <View
                  key={i}
                  style={{
                    width: i === page ? 18 : 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: i === page ? colors.blue : `${colors.muted}55`,
                  }}
                />
              ))}
            </View>
            <Pressable
              style={{
                marginTop: 16,
                paddingVertical: 14,
                borderRadius: 12,
                backgroundColor: colors.surfaceMuted,
                alignItems: 'center',
              }}
              onPress={onClose}
            >
              <Text style={{ fontWeight: '800', color: colors.text }}>Закрыть</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
