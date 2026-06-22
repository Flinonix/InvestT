import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { PriceChart, type ChartDisplayMode } from '../PriceChart';
import type { JournalTableSnapshot, StickyEmbedPayload } from '../../journal/journalTypes';
import type { Candle } from '../../types';
import {
  computeProbabilityResult,
  defaultProbabilitySnapshot,
  getProbabilityPreset,
  PROBABILITY_PRESETS,
  previewLineForProbability,
} from '../../utils/probabilityBoardFormulas';
import { useBoardItemHintsVisible } from '../../context/BoardItemHintsContext';
import { DismissibleEmbedHint } from './DismissibleEmbedHint';
import { SpreadsheetTableView } from './SpreadsheetTableView';

type EmbedColors = {
  text: string;
  muted: string;
  border: string;
  blue: string;
  green: string;
  red: string;
};

function EmbedBellOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, zIndex: 6, padding: 2 }}>
      <Ionicons name="notifications" size={16} color="#1565c0" />
    </View>
  );
}

export function JournalStickyEmbed({
  embed,
  width,
  expanded,
  colors,
  editable = false,
  onTableHeaderChange,
  onTableCellChange,
  /** Одним вызовом заменить таблицу (заполнить вниз/вправо без рассинхрона). */
  onTableReplace,
  /** Лимит строк/столбцов (заметка 6, доска 32, …). */
  tableMaxDim,
  onProbabilityPresetChange,
  onProbabilityFieldChange,
  onImagePress,
  showReminderBell = false,
  /** Ячейки с `=` считаются как в Excel (отображение результата, строка 1 — заголовки). */
  tableFormulaMode = false,
  /**
   * Блок «Формула/таблица на доске» показывает свою подсказку снаружи — скрыть дубли «по стикеру» внутри вложения.
   */
  suppressStickyGestureHints = false,
}: {
  embed: StickyEmbedPayload;
  width: number;
  expanded: boolean;
  colors: EmbedColors;
  /** Редактирование заголовков и ячеек таблицы (заметка / модалка стикера / доска). */
  editable?: boolean;
  onTableHeaderChange?: (colIndex: number, text: string) => void;
  onTableCellChange?: (rowIndex: number, colIndex: number, text: string) => void;
  onTableReplace?: (table: JournalTableSnapshot) => void;
  tableMaxDim?: number;
  /** Калькулятор теории вероятностей (доска / модалка заметки). */
  onProbabilityPresetChange?: (presetId: string) => void;
  onProbabilityFieldChange?: (key: string, value: string) => void;
  /** Развёрнутый стикер с фото — тап по снимку для полноэкранного просмотра. */
  onImagePress?: (uri: string) => void;
  /** На этом вложении есть напоминание — колокольчик в углу. */
  showReminderBell?: boolean;
  tableFormulaMode?: boolean;
  suppressStickyGestureHints?: boolean;
}) {
  const boardHints = useBoardItemHintsVisible();
  const chartH = expanded ? 268 : 92;
  const tableMaxH = expanded ? 320 : 96;
  const bookMaxH = expanded ? 300 : 88;
  const photoH = expanded ? 280 : 112;
  const probListMaxH = expanded ? 220 : 0;
  const probFieldsMaxH = expanded ? 260 : 72;

  const chartCandles = useMemo((): Candle[] => {
    if (embed.kind !== 'chart' || !embed.chart) return [];
    return embed.chart.candles as Candle[];
  }, [embed]);

  const [tableEditKey, setTableEditKey] = useState<string | null>(null);

  if (embed.kind === 'chart' && embed.chart && chartCandles.length >= 2) {
    const candles = chartCandles;
    const mode = embed.chart.mode as ChartDisplayMode;
    const first = candles[0]?.close;
    const last = candles[candles.length - 1]?.close;
    const accent =
      first != null && last != null && Number.isFinite(first) && Number.isFinite(last) && last >= first
        ? colors.green
        : colors.red;
    return (
      <View style={{ marginTop: 6, width: '100%', position: 'relative' }}>
        <EmbedBellOverlay visible={showReminderBell} />
        <Text style={{ fontSize: 10, fontWeight: '700', color: colors.muted }} numberOfLines={1}>
          {embed.chart.rangeLabel} · снимок
        </Text>
        <PriceChart
          candles={candles}
          mode={mode}
          accent={accent}
          upColor={colors.green}
          downColor={colors.red}
          gridColor={colors.border}
          mutedColor={colors.muted}
          height={chartH}
          widthOverride={width}
          interactive={false}
          enableHorizontalPan={expanded}
          tinvestVariant={false}
          priceDecimals={2}
        />
        <DismissibleEmbedHint
          hintId="embed_gesture_chart"
          visible={boardHints && !expanded && !suppressStickyGestureHints}
          text="Двойной тап по стикеру — развернуть"
          colors={colors}
          marginTop={4}
        />
      </View>
    );
  }

  if (embed.kind === 'orderbook' && embed.orderBook) {
    const snap = embed.orderBook;
    const bids = [...snap.bids].sort((a, b) => b.price - a.price).slice(0, expanded ? 12 : 5);
    const asks = [...snap.asks].sort((a, b) => a.price - b.price).slice(0, expanded ? 12 : 5);
    const dec = 2;
    return (
      <View style={{ marginTop: 6, position: 'relative' }}>
        <EmbedBellOverlay visible={showReminderBell} />
        <Text style={{ fontSize: 10, fontWeight: '700', color: colors.muted }} numberOfLines={1}>
          Стакан · снимок ({snap.source === 'binance' ? 'Binance' : 'MOEX'})
        </Text>
        <ScrollView style={{ maxHeight: bookMaxH, marginTop: 4 }} nestedScrollEnabled>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.obHdr, { color: colors.muted }]}>Покупка</Text>
              {bids.map((r, i) => (
                <View key={`b-${i}`} style={styles.obRow}>
                  <Text style={[styles.obPx, { color: colors.green }]}>{r.price.toFixed(dec)}</Text>
                  <Text style={[styles.obQty, { color: colors.text }]}>{fmtQty(r.qty)}</Text>
                </View>
              ))}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.obHdr, { color: colors.muted }]}>Продажа</Text>
              {asks.map((r, i) => (
                <View key={`a-${i}`} style={styles.obRow}>
                  <Text style={[styles.obPx, { color: colors.red }]}>{r.price.toFixed(dec)}</Text>
                  <Text style={[styles.obQty, { color: colors.text }]}>{fmtQty(r.qty)}</Text>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
        <DismissibleEmbedHint
          hintId="embed_gesture_orderbook"
          visible={boardHints && !expanded && !suppressStickyGestureHints}
          text="Двойной тап по стикеру — развернуть"
          colors={colors}
          marginTop={4}
        />
      </View>
    );
  }

  if (embed.kind === 'image' && embed.image?.uri) {
    const uri = embed.image.uri;
    const imgEl = (
      <Image
        source={{ uri }}
        style={{
          width,
          height: photoH,
          borderRadius: 8,
          marginTop: 4,
          backgroundColor: `${colors.border}44`,
        }}
        contentFit="contain"
      />
    );
    return (
      <View style={{ marginTop: 6, width: '100%', position: 'relative' }}>
        <EmbedBellOverlay visible={showReminderBell} />
        <Text style={{ fontSize: 10, fontWeight: '700', color: colors.muted }} numberOfLines={1}>
          Фото
        </Text>
        {expanded && onImagePress ? (
          <Pressable
            onPress={() => onImagePress(uri)}
            accessibilityRole="button"
            accessibilityLabel="Открыть фото"
          >
            {imgEl}
          </Pressable>
        ) : (
          imgEl
        )}
        <DismissibleEmbedHint
          hintId="embed_gesture_image"
          visible={boardHints && !expanded && !suppressStickyGestureHints}
          text="Двойной тап по стикеру — развернуть"
          colors={colors}
        />
        {expanded && onImagePress ? (
          <DismissibleEmbedHint
            hintId="embed_gesture_image_open"
            visible={boardHints}
            text="Нажмите на фото, чтобы открыть"
            colors={colors}
            marginTop={6}
          />
        ) : null}
      </View>
    );
  }

  if (embed.kind === 'probability') {
    const snap = embed.probability ?? defaultProbabilitySnapshot();
    const preset = getProbabilityPreset(snap.presetId) ?? PROBABILITY_PRESETS[0]!;
    const mergedFields: Record<string, string> = { ...preset.defaultFields, ...snap.fields };
    const result = computeProbabilityResult(snap.presetId, mergedFields);
    const preview = previewLineForProbability({ presetId: snap.presetId, fields: mergedFields });

    return (
      <View style={{ marginTop: 6, width: '100%', position: 'relative' }}>
        <EmbedBellOverlay visible={showReminderBell} />
        <Text style={{ fontSize: 10, fontWeight: '700', color: colors.muted }} numberOfLines={1}>
          Вероятности · {preset.title}
        </Text>
        {!expanded ? (
          <>
            <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text, marginTop: 4 }} numberOfLines={2}>
              {preview}
            </Text>
            {suppressStickyGestureHints ? (
              boardHints ? (
                <Text style={{ fontSize: 10, color: colors.muted, marginTop: 4 }} numberOfLines={3}>
                  {preset.shortHelp}
                </Text>
              ) : null
            ) : (
              <DismissibleEmbedHint
                hintId="embed_gesture_probability_collapsed"
                visible={boardHints && !expanded}
                text={`${preset.shortHelp}. Двойной тап — развернуть и сменить функцию.`}
                colors={colors}
              />
            )}
          </>
        ) : (
          <ScrollView style={{ maxHeight: probFieldsMaxH + probListMaxH + 120 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {boardHints ? (
              <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8, lineHeight: 17 }}>
                Выберите задачу в списке, введите числа. Дробь можно писать через запятую (0,25). Результат обновляется при вводе.
              </Text>
            ) : null}
            <ScrollView
              style={{ maxHeight: probListMaxH, marginTop: 10 }}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
            >
              {PROBABILITY_PRESETS.map((p) => {
                const active = p.id === preset.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => editable && onProbabilityPresetChange?.(p.id)}
                    disabled={!editable || !onProbabilityPresetChange}
                    style={{
                      paddingVertical: 8,
                      paddingHorizontal: 10,
                      marginBottom: 6,
                      borderRadius: 8,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: active ? colors.blue : colors.border,
                      backgroundColor: active ? `${colors.blue}14` : 'transparent',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>{p.title}</Text>
                    {boardHints ? (
                      <Text style={{ fontSize: 10, color: colors.muted, marginTop: 2 }}>{p.shortHelp}</Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
            {boardHints ? (
              <Text style={{ fontSize: 11, color: colors.muted, marginTop: 6, fontStyle: 'italic' }}>
                {preset.formulaLine}
              </Text>
            ) : null}
            {preset.fields.map((f) => (
              <View key={f.key} style={{ marginTop: 10 }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text, marginBottom: 4 }}>{f.label}</Text>
                {editable && onProbabilityFieldChange ? (
                  <TextInput
                    value={mergedFields[f.key] ?? ''}
                    onChangeText={(t) => onProbabilityFieldChange(f.key, t)}
                    style={[
                      styles.probInput,
                      { color: colors.text, borderColor: colors.border, backgroundColor: `${colors.border}12` },
                    ]}
                    placeholder={f.placeholder ?? '—'}
                    placeholderTextColor={colors.muted}
                    keyboardType="decimal-pad"
                  />
                ) : (
                  <Text style={{ fontSize: 13, color: colors.text, fontVariant: ['tabular-nums'] }}>
                    {mergedFields[f.key] ?? '—'}
                  </Text>
                )}
              </View>
            ))}
            <View
              style={{
                marginTop: 14,
                padding: 12,
                borderRadius: 10,
                backgroundColor: `${colors.green}12`,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '800', color: colors.muted }}>Результат</Text>
              {result.ok ? (
                <>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginTop: 4, fontVariant: ['tabular-nums'] }}>
                    {result.main}
                  </Text>
                  {result.detail ? (
                    <Text style={{ fontSize: 11, color: colors.muted, marginTop: 4 }}>{result.detail}</Text>
                  ) : null}
                </>
              ) : (
                <Text style={{ fontSize: 13, color: colors.red, marginTop: 4 }}>{result.error}</Text>
              )}
            </View>
          </ScrollView>
        )}
      </View>
    );
  }

  if (embed.kind === 'table' && embed.table) {
    const tableSnap = embed.table;
    const { headers, rows } = tableSnap;
    const colCount = Math.max(headers.length, ...rows.map((r) => r.length), 1);
    const padHeaders =
      headers.length >= colCount
        ? headers
        : [...headers, ...Array.from({ length: colCount - headers.length }, (_, i) => `Col ${headers.length + i + 1}`)];

    return (
      <View style={{ marginTop: 6, position: 'relative' }}>
        <EmbedBellOverlay visible={showReminderBell} />
        <SpreadsheetTableView
          tableSnap={tableSnap}
          padHeaders={padHeaders}
          colCount={colCount}
          rows={rows}
          maxTableHeight={tableMaxH}
          colors={colors}
          expanded={expanded}
          editable={!!editable}
          tableFormulaMode={tableFormulaMode}
          tableEditKey={tableEditKey}
          setTableEditKey={setTableEditKey}
          onTableHeaderChange={onTableHeaderChange}
          onTableCellChange={onTableCellChange}
          onTableReplace={onTableReplace}
          maxTableDim={tableMaxDim ?? 32}
        />
        {tableFormulaMode && expanded && editable ? (
          <DismissibleEmbedHint
            hintId="embed_gesture_table_formula"
            visible={boardHints && tableFormulaMode && expanded && editable}
            text="Формулы: $A$1, =VLOOKUP(…), диапазон, копировать, заполнить вниз/вправо. Строка 1 — заголовки (A1, B1…)."
            colors={colors}
            marginTop={6}
          />
        ) : null}
        <DismissibleEmbedHint
          hintId="embed_gesture_table"
          visible={boardHints && !expanded && !suppressStickyGestureHints}
          text="Двойной тап по стикеру — развернуть"
          colors={colors}
        />
      </View>
    );
  }

  return null;
}

function fmtQty(q: number): string {
  if (!Number.isFinite(q)) return '—';
  if (q >= 1e6) return `${(q / 1e6).toFixed(2)}M`;
  if (q >= 1e3) return `${(q / 1e3).toFixed(2)}K`;
  return q < 1 ? q.toFixed(4) : q.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

const styles = StyleSheet.create({
  obHdr: { fontSize: 10, fontWeight: '800', marginBottom: 4 },
  obRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6, marginBottom: 2 },
  obPx: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  obQty: { fontSize: 10, fontVariant: ['tabular-nums'] },
  probInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
});
