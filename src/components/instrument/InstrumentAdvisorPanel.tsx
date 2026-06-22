import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { AdvisorRichMessageBody } from '../advisor/AdvisorRichMessageBody';
import { cardBase } from '../../theme/viewStyles';
import type { InstrumentAdvisorContextInput } from '../../utils/instrumentAdvisorContext';
import { isRubSettlementMarket } from '../../utils/marketSettlement';

type Props = InstrumentAdvisorContextInput;
type BotMessage = { id: string; text: string; tone: 'neutral' | 'good' | 'warn' };
type QuickTopic = 'general' | 'risk' | 'entry' | 'position' | 'week';
type DetailMode = 'short' | 'detailed';

function metricTone(v: number | null | undefined): 'neutral' | 'good' | 'warn' {
  if (v == null || !Number.isFinite(v)) return 'neutral';
  if (v > 0) return 'good';
  if (v < 0) return 'warn';
  return 'neutral';
}

function clampPct(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

function formatSigned(v: number, digits = 2): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`;
}

export function InstrumentAdvisorPanel(props: Props) {
  const { colors, isDark, tokens, softUi } = useTheme();
  const [regenTick, setRegenTick] = useState(0);
  const [quickTopic, setQuickTopic] = useState<QuickTopic>('general');
  const [hasAnalysis, setHasAnalysis] = useState(false);
  const [detailMode, setDetailMode] = useState<DetailMode>('detailed');

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          gap: tokens.space.md,
        },
        btn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: tokens.space.sm,
          alignSelf: 'flex-start',
          paddingVertical: tokens.space.sm + 2,
          paddingHorizontal: tokens.space.lg,
          borderRadius: tokens.radii.lg,
          backgroundColor: colors.surfaceMuted,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        btnText: { color: colors.text, fontWeight: '800', fontSize: 14 },
        quickRow: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
        },
        quickChip: {
          paddingVertical: 8,
          paddingHorizontal: 10,
          borderRadius: 999,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        quickChipActive: {
          borderColor: colors.blue,
          backgroundColor: `${colors.blue}1C`,
        },
        quickChipText: {
          color: colors.text,
          fontSize: 12,
          fontWeight: '700',
        },
        quickChipTextActive: {
          color: colors.blue,
        },
        modeRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        },
        chatScroll: { maxHeight: 460 },
        chatWrap: { gap: 8 },
        rowOut: { alignItems: 'flex-end' },
        bubble: {
          maxWidth: '92%',
          borderRadius: 18,
          paddingVertical: 11,
          paddingHorizontal: 13,
          borderWidth: StyleSheet.hairlineWidth,
          ...cardBase(colors, isDark, tokens, softUi),
          shadowColor: '#000',
          shadowOpacity: isDark ? 0.2 : 0.12,
          shadowOffset: { width: 0, height: 4 },
          shadowRadius: 10,
          elevation: 5,
        },
        bubbleNeutral: { borderColor: '#d9dee6', backgroundColor: '#ffffff' },
        bubbleGood: { borderColor: '#d9dee6', backgroundColor: '#ffffff' },
        bubbleWarn: { borderColor: '#d9dee6', backgroundColor: '#ffffff' },
        bubbleText: {
          color: '#1f2937',
          fontSize: 14,
          lineHeight: 20,
          fontWeight: '700',
        },
        bubbleMeta: { color: '#6b7280', fontSize: 11, marginTop: 4 },
        bubbleTail: {
          position: 'absolute',
          right: -4,
          bottom: 8,
          width: 11,
          height: 11,
          backgroundColor: '#ffffff',
          borderRightWidth: StyleSheet.hairlineWidth,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderColor: '#d9dee6',
          transform: [{ rotate: '45deg' }],
          borderBottomRightRadius: 3,
        },
      }),
    [colors, isDark, tokens, softUi]
  );

  const messages = useMemo<BotMessage[]>(() => {
    const ccy = isRubSettlementMarket(props.market) ? '₽' : '$';
    const p = props.price;
    const change = props.chartChangePercent;
    const trend = props.intervalTrend;
    const forecast = props.forecast;
    const hasHolding = props.holding != null && props.holding.quantity > 0;
    const hasLimits = props.limitOrders.length > 0;
    const stale = props.quoteStale;
    const inWatch = props.inWatchlist;
    const rangeWidthPct =
      forecast && forecast.min > 0 ? ((forecast.max - forecast.min) / forecast.min) * 100 : null;
    const momentumScoreRaw =
      (change ?? 0) * 2 +
      (trend === 'up' ? 14 : trend === 'down' ? -14 : 0) +
      (forecast ? (forecast.dir === 'вверх' ? 16 : forecast.dir === 'вниз' ? -16 : 0) : 0) +
      (stale ? -8 : 0);
    const momentumScore = clampPct(50 + momentumScoreRaw);
    const riskScoreRaw =
      (rangeWidthPct ?? 18) * 1.2 +
      (stale ? 16 : 0) +
      (props.moexActivity ? (props.moexActivity.depthLots < 5000 ? 12 : 0) : 6);
    const riskScore = clampPct(riskScoreRaw);
    const confidenceScore = clampPct(100 - Math.round(riskScore * 0.55) + (stale ? -8 : 4));
    const scenarioDeltaPct =
      forecast && p != null && p > 0
        ? ((forecast.predictedNext - p) / p) * 100
        : change != null
          ? change * 0.45
          : 0;
    const explainFactors: string[] = [];
    if (change != null && Number.isFinite(change)) {
      explainFactors.push(
        `Изменение цены за период ${formatSigned(change)}% ${change >= 0 ? '(поддержка импульса)' : '(давление на импульс)'}.`
      );
    } else {
      explainFactors.push('Изменение цены за период недоступно, импульс рассчитан с пониженной уверенностью.');
    }
    if (trend) {
      explainFactors.push(
        `Интервальный тренд: ${trend === 'up' ? 'вверх' : trend === 'down' ? 'вниз' : 'боковик'} (${trend === 'up' ? '+импульс' : trend === 'down' ? '-импульс' : 'нейтрально'}).`
      );
    } else {
      explainFactors.push('Интервальный тренд не определен, вклад в оценку нейтральный.');
    }
    if (forecast) {
      explainFactors.push(
        `Прогноз по свечам: ${forecast.dir}, цель ${forecast.predictedNext.toFixed(props.priceDecimals)} ${ccy} (влияет на сценарии).`
      );
    } else {
      explainFactors.push('Прогноз по свечам не рассчитан (недостаточно данных), сценарии менее точные.');
    }
    if (rangeWidthPct != null) {
      explainFactors.push(
        `Ширина диапазона ${rangeWidthPct.toFixed(2)}% ${rangeWidthPct > 20 ? '(повышает риск)' : '(риск умеренный)'}.`
      );
    }
    explainFactors.push(
      stale
        ? 'Котировка из кэша: надежность сигнала снижена.'
        : 'Котировка из сети: надежность сигнала повышена.'
    );
    if (props.moexActivity) {
      explainFactors.push(
        `Ликвидность MOEX: ${props.moexActivity.depthLots.toLocaleString('ru-RU')} лотов в стакане.`
      );
    }

    const out: BotMessage[] = [];
    out.push({
      id: 'intro',
      tone: 'neutral',
      text: `Я локальный ассистент по ${props.displaySymbol}. Делаю шаблонный разбор по живым данным инструмента без ИИ.`,
    });

    out.push({
      id: 'price',
      tone: stale ? 'warn' : 'neutral',
      text:
        p != null
          ? `Текущая цена: ${p.toFixed(props.priceDecimals)} ${ccy}${stale ? ' (из кэша)' : ''}. Источник: ${props.source}.`
          : 'Цена сейчас недоступна - жду следующего обновления потока.',
    });
    out.push({
      id: 'score-summary',
      tone: momentumScore >= 60 ? 'good' : momentumScore <= 40 ? 'warn' : 'neutral',
      text:
        `Сводка скоринга: импульс ${momentumScore}/100, риск ${riskScore}/100, ` +
        `надежность сигнала ${confidenceScore}/100.`,
    });

    if (change != null && Number.isFinite(change)) {
      out.push({
        id: 'change',
        tone: metricTone(change),
        text: `Изменение за видимый период графика: ${change >= 0 ? '+' : ''}${change.toFixed(2)}%.`,
      });
    }
    if (trend) {
      out.push({
        id: 'trend',
        tone: trend === 'up' ? 'good' : trend === 'down' ? 'warn' : 'neutral',
        text:
          trend === 'up'
            ? 'Краткосрочный интервал показывает восходящее движение.'
            : trend === 'down'
              ? 'Краткосрочный интервал показывает нисходящее движение.'
              : 'Краткосрочный интервал пока без выраженного направления.',
      });
    }

    if (forecast) {
      const tone = forecast.dir === 'вверх' ? 'good' : forecast.dir === 'вниз' ? 'warn' : 'neutral';
      out.push({
        id: 'forecast',
        tone,
        text:
          `Шаблонный прогноз: вероятное движение ${forecast.dir}. ` +
          `Оценка ближайшей цены: ${forecast.predictedNext.toFixed(props.priceDecimals)} ${ccy}. ` +
          `Диапазон: ${forecast.min.toFixed(props.priceDecimals)}-${forecast.max.toFixed(props.priceDecimals)}.`,
      });
      out.push({
        id: 'forecast-range',
        tone: rangeWidthPct != null && rangeWidthPct > 20 ? 'warn' : 'neutral',
        text:
          `Размах текущего диапазона: ${rangeWidthPct != null ? `${rangeWidthPct.toFixed(2)}%` : 'н/д'}. ` +
          `${rangeWidthPct != null && rangeWidthPct > 20 ? 'Высокая волатильность: лучше работать меньшим объемом.' : 'Диапазон контролируемый: можно планировать ступенчатые действия.'}`,
      });
    } else {
      out.push({
        id: 'forecast-empty',
        tone: 'neutral',
        text: 'Для прогноза пока мало свечей, поэтому даю только наблюдение по текущей цене и тренду.',
      });
    }

    if (hasHolding && props.holding) {
      const estPnlPct =
        p != null && props.holding.avgCost > 0 ? ((p - props.holding.avgCost) / props.holding.avgCost) * 100 : null;
      out.push({
        id: 'holding',
        tone: 'neutral',
        text:
          `Позиция в портфеле: ${props.holding.quantity} шт., средняя ${props.holding.avgCost.toFixed(props.priceDecimals)} ${ccy}.` +
          `${estPnlPct != null ? ` Текущий результат: ${formatSigned(estPnlPct)}%.` : ''}`,
      });
      if (props.dividendsReceivedRub > 0) {
        out.push({
          id: 'divs',
          tone: 'good',
          text: `Полученные дивиденды по инструменту: ${props.dividendsReceivedRub.toFixed(2)} ₽.`,
        });
      }
    } else {
      out.push({
        id: 'no-holding',
        tone: 'neutral',
        text: 'Позиции по инструменту пока нет. Можно наблюдать и добавлять в избранное/лимитки.',
      });
    }

    if (hasLimits) {
      const buy = props.limitOrders.filter((o) => o.side === 'buy').length;
      const sell = props.limitOrders.filter((o) => o.side === 'sell').length;
      const nearestLimit =
        p == null
          ? null
          : props.limitOrders
              .map((o) => ({ ...o, dist: Math.abs(((o.limitPrice - p) / p) * 100) }))
              .sort((a, b) => a.dist - b.dist)[0] ?? null;
      out.push({
        id: 'limits',
        tone: 'neutral',
        text:
          `Лимитные заявки: ${props.limitOrders.length} шт. (покупка: ${buy}, продажа: ${sell}).` +
          `${nearestLimit ? ` Ближайшая заявка: ${nearestLimit.side === 'buy' ? 'buy' : 'sell'} ${nearestLimit.limitPrice.toFixed(props.priceDecimals)} (${nearestLimit.dist.toFixed(2)}% от цены).` : ''}`,
      });
    }

    if (props.moexActivity) {
      out.push({
        id: 'activity',
        tone: 'neutral',
        text:
          `Активность биржи (MOEX): ${props.moexActivity.numTrades.toLocaleString('ru-RU')} сделок, ` +
          `${props.moexActivity.depthLots.toLocaleString('ru-RU')} лотов в стакане, ` +
          `${props.moexActivity.volumeLotsToday.toLocaleString('ru-RU')} лотов за день.`,
      });
    }

    const hashBase = `${props.market}:${props.symbol}:${regenTick}`;
    let hash = 0;
    for (let i = 0; i < hashBase.length; i++) hash = (hash * 31 + hashBase.charCodeAt(i)) | 0;
    const variant = Math.abs(hash) % 3;
    const finalByVariant = [
      inWatch
        ? 'Инструмент уже в избранном - можно отслеживать реакцию цены на новости и обновить решение позже.'
        : 'Инструмент не в избранном - можно добавить, чтобы быстрее мониторить изменения.',
      'Это не инвест-рекомендация: шаблон показывает только техническую картину по текущим данным.',
      'Для консервативного сценария дождитесь подтверждения тренда на следующем интервале.',
    ];
    out.push({ id: 'final', tone: 'neutral', text: finalByVariant[variant] ?? finalByVariant[0]! });
    if (detailMode === 'detailed') {
      out.push({
        id: 'smart-plan',
        tone: confidenceScore >= 65 ? 'good' : 'neutral',
        text:
          `Умный план действий (шаблон): ` +
          `1) определить риск на сделку 0.5-1.5%, ` +
          `2) входить частями (2-3 шага), ` +
          `3) пересматривать сценарий при отклонении > ${Math.max(2.5, (rangeWidthPct ?? 8) * 0.35).toFixed(1)}%.`,
      });
      out.push({
        id: 'why-summary',
        tone: 'neutral',
        text:
          `Почему такой вывод: главные факторы - импульс ${momentumScore}/100, риск ${riskScore}/100, надежность ${confidenceScore}/100. ` +
          `Ниже показываю детальную расшифровку влияющих параметров.`,
      });
      out.push({
        id: 'why-details',
        tone: 'neutral',
        text: explainFactors.map((f, i) => `${i + 1}) ${f}`).join(' '),
      });
      out.push({
        id: 'scenario',
        tone: scenarioDeltaPct > 0 ? 'good' : scenarioDeltaPct < 0 ? 'warn' : 'neutral',
        text:
          `Сценарии: ` +
          `бычий ${formatSigned(scenarioDeltaPct + Math.max(1.2, (rangeWidthPct ?? 6) * 0.2))}%, ` +
          `базовый ${formatSigned(scenarioDeltaPct)}%, ` +
          `медвежий ${formatSigned(scenarioDeltaPct - Math.max(1.2, (rangeWidthPct ?? 6) * 0.2))}% ` +
          `на ближайший торговый цикл.`,
      });
    } else {
      out.push({
        id: 'short-wrap',
        tone: confidenceScore >= 60 ? 'good' : 'neutral',
        text:
          `Коротко: импульс ${momentumScore}/100, риск ${riskScore}/100, надежность ${confidenceScore}/100. ` +
          `Базовый сценарий: ${formatSigned(scenarioDeltaPct)}% на ближайший цикл.`,
      });
    }

    if (quickTopic === 'risk') {
      out.push({
        id: 'topic-risk',
        tone: stale ? 'warn' : 'neutral',
        text:
          `Фокус: риск. ` +
          `${stale ? 'Сейчас котировка из кэша, риск ошибки оценки выше. ' : ''}` +
          `${change != null ? `Текущая амплитуда за период: ${Math.abs(change).toFixed(2)}%. ` : ''}` +
          `${props.moexActivity ? `Ликвидность по MOEX: ${props.moexActivity.depthLots.toLocaleString('ru-RU')} лотов в стакане.` : 'Ликвидность оценивай по стакану и спреду перед сделкой.'}`,
      });
      out.push({
        id: 'topic-risk-extra',
        tone: riskScore > 65 ? 'warn' : 'neutral',
        text:
          `Риск-профиль инструмента: ${riskScore}/100. ` +
          `${riskScore > 65 ? 'Рекомендуется уменьшить размер позиции и ставить более короткий контрольный уровень.' : 'Риск умеренный, можно работать по стандартному риск-менеджменту.'}`,
      });
    } else if (quickTopic === 'entry') {
      const nearLow = forecast && p != null ? p <= forecast.min + (forecast.max - forecast.min) * 0.25 : false;
      const nearHigh = forecast && p != null ? p >= forecast.min + (forecast.max - forecast.min) * 0.75 : false;
      out.push({
        id: 'topic-entry',
        tone: nearLow ? 'good' : nearHigh ? 'warn' : 'neutral',
        text:
          `Фокус: точка входа. ` +
          (forecast && p != null
            ? nearLow
              ? 'Цена ближе к нижней части диапазона, можно рассматривать аккуратный вход частями.'
              : nearHigh
                ? 'Цена ближе к верхней части диапазона, безопаснее ждать отката или подтверждения импульса.'
                : 'Цена в середине диапазона, можно дробить вход на несколько шагов.'
            : 'Пока недостаточно данных диапазона, лучше входить только небольшим объёмом и по плану риска.'),
      });
      out.push({
        id: 'topic-entry-extra',
        tone: 'neutral',
        text:
          `Тактика входа: 40% объема на первичный сигнал, 30% на подтверждение, 30% по факту удержания сценария. ` +
          `Если цена уходит против плана > ${Math.max(1.5, (rangeWidthPct ?? 6) * 0.22).toFixed(1)}%, пересобери вход.`,
      });
    } else if (quickTopic === 'position') {
      out.push({
        id: 'topic-position',
        tone: hasHolding ? 'neutral' : 'warn',
        text: hasHolding
          ? `Фокус: позиция. У тебя уже есть ${props.holding!.quantity} шт.; следи за средней ценой ${props.holding!.avgCost.toFixed(props.priceDecimals)} ${ccy} и не увеличивай риск без лимита.`
          : 'Фокус: позиция. Открытой позиции нет; начинай с малого размера и добавляйся только при подтверждении сценария.',
      });
      out.push({
        id: 'topic-position-extra',
        tone: hasHolding ? 'good' : 'neutral',
        text: hasHolding
          ? `Контроль позиции: обновляй план после каждой новой лимитки/новости и фиксируй частями при ускорении движения.`
          : `Перед открытием позиции проверь ликвидность, новостной фон и допустимую просадку в портфеле.`,
      });
    } else if (quickTopic === 'week') {
      const weekTone: 'neutral' | 'good' | 'warn' = trend === 'up' ? 'good' : trend === 'down' ? 'warn' : 'neutral';
      out.push({
        id: 'topic-week',
        tone: weekTone,
        text:
          `Фокус: сценарий на неделю. ` +
          `${trend === 'up' ? 'Базовый сценарий: продолжение роста с откатами.' : trend === 'down' ? 'Базовый сценарий: давление продавцов сохраняется.' : 'Базовый сценарий: боковая динамика.'} ` +
          `План: проверить направление на следующем обновлении и работать только по подтвержденному движению.`,
      });
      out.push({
        id: 'topic-week-extra',
        tone: 'neutral',
        text:
          `Контрольные точки недели: 1) реакция цены на новости, 2) изменение импульса, 3) состояние лимиток/ликвидности. ` +
          `Если 2 из 3 пунктов ухудшились - сценарий пересматривается.`,
      });
    }

    return out;
  }, [detailMode, props, quickTopic, regenTick]);

  const quickTopics = useMemo(
    () =>
      [
        { id: 'general' as const, label: 'Общий' },
        { id: 'risk' as const, label: 'Риск' },
        { id: 'entry' as const, label: 'Точка входа' },
        { id: 'position' as const, label: 'Позиция' },
        { id: 'week' as const, label: 'Сценарий 7д' },
      ] satisfies { id: QuickTopic; label: string }[],
    []
  );

  return (
    <View style={styles.wrap}>
      <Pressable
        style={({ pressed }) => [styles.btn, pressed && { opacity: 0.9 }]}
        onPress={() => {
          setHasAnalysis(true);
          setRegenTick((v) => v + 1);
        }}
        accessibilityRole="button"
        accessibilityLabel="Сгенерировать шаблонный анализ"
      >
        <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.blue} />
        <Text style={styles.btnText}>{hasAnalysis ? 'Обновить ответ ассистента' : 'Запустить анализ'}</Text>
      </Pressable>
      {hasAnalysis ? (
        <>
          <View style={styles.quickRow}>
            {quickTopics.map((q) => {
              const active = quickTopic === q.id;
              return (
                <Pressable
                  key={q.id}
                  onPress={() => setQuickTopic(q.id)}
                  style={[styles.quickChip, active ? styles.quickChipActive : null]}
                  accessibilityRole="button"
                  accessibilityLabel={`Выбрать тему: ${q.label}`}
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.quickChipText, active ? styles.quickChipTextActive : null]}>{q.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.modeRow}>
            {(
              [
                { id: 'short' as const, label: 'Коротко' },
                { id: 'detailed' as const, label: 'Подробно' },
              ] satisfies { id: DetailMode; label: string }[]
            ).map((m) => {
              const active = detailMode === m.id;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => setDetailMode(m.id)}
                  style={[styles.quickChip, active ? styles.quickChipActive : null]}
                  accessibilityRole="button"
                  accessibilityLabel={`Режим анализа: ${m.label}`}
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.quickChipText, active ? styles.quickChipTextActive : null]}>{m.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView style={styles.chatScroll} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            <View style={styles.chatWrap}>
              {messages.map((m, idx) => (
                <View key={m.id} style={styles.rowOut}>
                  <View
                    style={[
                      styles.bubble,
                      m.tone === 'good' ? styles.bubbleGood : m.tone === 'warn' ? styles.bubbleWarn : styles.bubbleNeutral,
                    ]}
                  >
                    <View style={styles.bubbleTail} />
                    <AdvisorRichMessageBody
                      text={m.text}
                      textStyle={styles.bubbleText}
                      accentColor={colors.blue}
                      chipBg={`${colors.blue}14`}
                      borderColor={`${colors.blue}55`}
                    />
                    <Text style={styles.bubbleMeta}>Ассистент - сообщение {idx + 1}</Text>
                  </View>
                </View>
              ))}
            </View>
          </ScrollView>
        </>
      ) : null}
    </View>
  );
}
