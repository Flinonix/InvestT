import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ANALYTICS_AI_USER_PROMPT } from '../../constants/advisorPrompt';
import { FEATURE_FLAGS } from '../../constants/featureFlags';
import { usePrefs } from '../../context/PrefsContext';
import { usePortfolio } from '../../context/PortfolioContext';
import { useTheme } from '../../context/ThemeContext';
import { useWatchlist } from '../../context/WatchlistContext';
import {
  appendAdvisorTaskNote,
  appendAdvisorTextNote,
} from '../../journal/advisorJournalAppend';
import { runAdvancedAdvisorDry, type AdvancedAdvisorMode } from '../../services/advancedAdvisor';
import { fetchExternalLiveSignals } from '../../services/externalSignals';
import { isAdvisorApiConfigured, sendAdvisorReply, type AdvisorMessage } from '../../services/aiAdvisor';
import { AdvisorRichMessageBody } from '../advisor/AdvisorRichMessageBody';
import { cardBase } from '../../theme/viewStyles';
import { computeRatingLevel } from '../../utils/profileCosmetics';
import { computeDemoUserScore } from '../../utils/profileDemoScore';
import { parseAdvisorSuggestedTasks, type AdvisorSuggestedTask } from '../../utils/advisorResponseParser';
import {
  isCashTransaction,
  isDividendTransaction,
  isFxConversionTransaction,
  isStockTransaction,
  type Transaction,
} from '../../types';
import { classifyAdvisorChatIntent } from '../../utils/advisorChatIntent';
import { applyAdvisorSoftSafetyPostprocess } from '../../utils/advisorResponsePostprocess';
import { buildAdvisorSnapshot } from '../../utils/advisorSnapshot';

function formatTxLine(tx: Transaction): { kind: string; title: string; at: string } {
  const at = new Date(tx.at).toLocaleString('ru-RU');
  if (isStockTransaction(tx)) {
    return {
      kind: tx.side === 'buy' ? 'Сделка BUY' : 'Сделка SELL',
      title: `${tx.displaySymbol} • ${tx.quantity.toLocaleString('ru-RU', { maximumFractionDigits: 6 })}`,
      at,
    };
  }
  if (isCashTransaction(tx)) {
    return {
      kind: tx.op === 'deposit' ? 'Пополнение' : 'Вывод',
      title: `${tx.amount.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ${tx.currency}`,
      at,
    };
  }
  if (isDividendTransaction(tx)) {
    return {
      kind: 'Дивиденд/купон',
      title: `${tx.displaySymbol} • ${tx.amount.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ${tx.settlement}`,
      at,
    };
  }
  if (isFxConversionTransaction(tx)) {
    return {
      kind: 'Конвертация FX',
      title: tx.direction === 'rub_to_usd' ? `${tx.rubLeg.toFixed(2)} ₽ -> ${tx.usdLeg.toFixed(2)} $` : `${tx.usdLeg.toFixed(2)} $ -> ${tx.rubLeg.toFixed(2)} ₽`,
      at,
    };
  }
  return { kind: 'Операция', title: 'Действие в портфеле', at };
}

/**
 * ИИ-аналитика демо-портфеля (только по кнопке) для экрана «Аналитика».
 */
export function PortfolioAnalyticsAiPanel() {
  const { colors, isDark, tokens, softUi } = useTheme();
  const {
    portfolioDisplayCurrency,
    ratingScoreOverride,
    portfolioTargetEquityPct,
    portfolioTargetCashMinPct,
  } = usePrefs();
  const { items: watchlistItems } = useWatchlist();
  const {
    rub,
    usd,
    usdtCrypto,
    holdings,
    savings,
    transactions,
    portfolioInDisplay,
    lastPrices,
    quoteTrend,
    quoteChangePct,
    quoteStale,
    usdRub,
    cbrRateDate,
    limitOrders,
  } = usePortfolio();

  const baseUserScore = useMemo(
    () =>
      computeDemoUserScore({
        totalEquity: portfolioInDisplay.totalEquity,
        transactionCount: transactions.length,
        holdingsCount: holdings.length,
        openSavingsCount: savings.filter((x) => x.status === 'open').length,
      }),
    [portfolioInDisplay.totalEquity, transactions.length, holdings.length, savings]
  );
  const userScore = ratingScoreOverride ?? baseUserScore;
  const ratingLevel = useMemo(() => computeRatingLevel(userScore), [userScore]);

  const snapshot = useMemo(
    () =>
      buildAdvisorSnapshot({
        rub,
        usd,
        usdtCrypto,
        usdRub,
        cbrRateDate,
        holdings,
        lastPrices,
        quoteTrend,
        quoteChangePct,
        quoteStale,
        portfolioInDisplay,
        displayCurrency: portfolioDisplayCurrency,
        savings,
        limitOrders,
        watchlistItems: watchlistItems.map((w) => ({
          market: w.market,
          symbol: w.symbol,
          displaySymbol: w.displaySymbol,
          name: w.name,
        })),
        recentTransactions: transactions.slice(0, 12).map(formatTxLine),
        userScore,
        ratingLevel,
        targetEquityPct: portfolioTargetEquityPct,
        targetCashMinPct: portfolioTargetCashMinPct,
      }),
    [
      rub,
      usd,
      usdtCrypto,
      usdRub,
      cbrRateDate,
      holdings,
      lastPrices,
      quoteTrend,
      quoteChangePct,
      quoteStale,
      portfolioInDisplay,
      portfolioDisplayCurrency,
      savings,
      limitOrders,
      watchlistItems,
      transactions,
      userScore,
      ratingLevel,
      portfolioTargetEquityPct,
      portfolioTargetCashMinPct,
    ]
  );

  const [loading, setLoading] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [tasks, setTasks] = useState<AdvisorSuggestedTask[]>([]);
  const [mode, setMode] = useState<AdvancedAdvisorMode>('deep');

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: { flex: 1, gap: tokens.space.md, paddingHorizontal: tokens.space.lg },
        lead: {
          color: colors.muted,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: '600',
        },
        muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
        btn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: tokens.space.sm,
          paddingVertical: tokens.space.md,
          paddingHorizontal: tokens.space.lg,
          borderRadius: tokens.radii.lg,
          backgroundColor: colors.blue,
        },
        btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
        modeRow: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: tokens.space.sm,
        },
        actions: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: tokens.space.sm,
        },
        actionBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.radii.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.card,
        },
        actionBtnText: { color: colors.text, fontWeight: '700', fontSize: 12 },
        scroll: { flex: 1 },
        resultBox: {
          ...cardBase(colors, isDark, tokens, softUi),
          padding: tokens.space.md,
        },
        resultText: {
          color: colors.text,
          fontSize: 15,
          lineHeight: 22,
          fontWeight: '600',
        },
        taskHint: { marginTop: 10, color: colors.muted, fontSize: 12, fontWeight: '700' },
      }),
    [colors, isDark, tokens, softUi]
  );

  const runAnalysis = useCallback(async () => {
    if (!FEATURE_FLAGS.aiDryRunMode && !isAdvisorApiConfigured()) {
      Alert.alert(
        'API не настроен',
        'Создайте в корне проекта файл .env с EXPO_PUBLIC_ADVISOR_OPENAI_KEY или EXPO_PUBLIC_ADVISOR_PROXY_URL (см. .env.example) и перезапустите Expo.'
      );
      return;
    }
    setLoading(true);
    setText(null);
    setTasks([]);
    try {
      if (FEATURE_FLAGS.aiDryRunMode) {
        let externalLive: Awaited<ReturnType<typeof fetchExternalLiveSignals>> | null = null;
        if (FEATURE_FLAGS.externalDataLiveSignals) {
          try {
            externalLive = await fetchExternalLiveSignals();
          } catch {
            externalLive = null;
          }
        }
        const dry = runAdvancedAdvisorDry({
          userText: ANALYTICS_AI_USER_PROMPT,
          mode,
          snapshot,
          displayCurrency: portfolioDisplayCurrency,
          holdingsCount: holdings.length,
          limitOrdersCount: limitOrders.length,
          watchlistCount: watchlistItems.length,
          totalEquity: portfolioInDisplay.totalEquity,
          cashFree: portfolioInDisplay.cashFree,
          positionsValue: portfolioInDisplay.positionsValue,
          unrealizedPnlPercent: portfolioInDisplay.unrealizedPnlPercent,
          usdRub,
          userScore,
          ratingLevel,
          targetEquityPct: portfolioTargetEquityPct,
          targetCashMinPct: portfolioTargetCashMinPct,
          externalLive,
        });
        setText(applyAdvisorSoftSafetyPostprocess(dry.text));
        setTasks(dry.tasks.map((title) => ({ title })));
        return;
      }
      const history: AdvisorMessage[] = [{ role: 'user', content: ANALYTICS_AI_USER_PROMPT }];
      const reply = await sendAdvisorReply(history, snapshot, {
        dialogStyle: 'coach',
        intent: classifyAdvisorChatIntent(ANALYTICS_AI_USER_PROMPT),
      });
      const parsed = parseAdvisorSuggestedTasks(reply.trim());
      setText(applyAdvisorSoftSafetyPostprocess(parsed.displayText.trim()));
      setTasks(parsed.tasks);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Ошибка';
      Alert.alert('Не удалось получить анализ', msg);
    } finally {
      setLoading(false);
    }
  }, [
    mode,
    snapshot,
    portfolioDisplayCurrency,
    holdings.length,
    limitOrders.length,
    watchlistItems.length,
    portfolioInDisplay.totalEquity,
    portfolioInDisplay.cashFree,
    portfolioInDisplay.positionsValue,
    portfolioInDisplay.unrealizedPnlPercent,
    usdRub,
    userScore,
    ratingLevel,
    portfolioTargetEquityPct,
    portfolioTargetCashMinPct,
  ]);

  const saveText = useCallback(async () => {
    if (!text || text.trim().length === 0) {
      Alert.alert('Нет данных', 'Сначала выполните анализ.');
      return;
    }
    try {
      await appendAdvisorTextNote(`ИИ-анализ портфеля ${new Date().toLocaleString('ru-RU')}`, text);
      Alert.alert('Сохранено', 'Текст анализа добавлен в журнал.');
    } catch (e) {
      Alert.alert('Не удалось сохранить', e instanceof Error ? e.message : 'Ошибка');
    }
  }, [text]);

  const saveTasks = useCallback(async () => {
    if (tasks.length === 0) {
      Alert.alert('Задач нет', 'В этом ответе не было блока задач для импорта.');
      return;
    }
    try {
      await appendAdvisorTaskNote(`Задачи от ИИ ${new Date().toLocaleDateString('ru-RU')}`, tasks.map((t) => t.title));
      Alert.alert('Сохранено', `Добавлено задач: ${tasks.length}.`);
    } catch (e) {
      Alert.alert('Не удалось сохранить', e instanceof Error ? e.message : 'Ошибка');
    }
  }, [tasks]);

  if (!FEATURE_FLAGS.analyticsAiPanel) {
    return (
      <View style={styles.wrap}>
        <Text style={styles.muted}>
          ИИ-аналитика отключена (constants/featureFlags.ts). Остальные вкладки раздела доступны.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.lead}>
        Полный разбор портфеля по данным приложения — только после нажатия кнопки (снимок подставляется в момент запроса).
      </Text>

      {!isAdvisorApiConfigured() && !FEATURE_FLAGS.aiDryRunMode ? (
        <Text style={styles.muted}>
          Укажите ключ или URL прокси в .env и перезапустите приложение. После сборки native (expo run:android) при
          необходимости выполните prebuild снова, если переменные не подхватились.
        </Text>
      ) : null}
      {FEATURE_FLAGS.aiDryRunMode ? (
        <Text style={styles.muted}>Dry-run активен: анализ строится локально, без сетевых запросов.</Text>
      ) : null}
      {FEATURE_FLAGS.advancedAdvisorModes ? (
        <View style={styles.modeRow}>
          {(['quick', 'deep', 'stress', 'rebalance'] as const).map((m) => (
            <Pressable key={m} style={styles.actionBtn} onPress={() => setMode(m)}>
              <Text style={styles.actionBtnText}>{m}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Pressable
        style={({ pressed }) => [styles.btn, pressed && { opacity: 0.9 }]}
        onPress={() => void runAnalysis()}
        disabled={loading}
        accessibilityRole="button"
        accessibilityLabel="Запустить ИИ-аналитику портфеля"
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <>
            <Ionicons name="sparkles" size={22} color="#fff" />
            <Text style={styles.btnText}>Полный анализ портфеля (ИИ)</Text>
          </>
        )}
      </Pressable>

      <View style={styles.actions}>
        <Pressable style={styles.actionBtn} onPress={() => void saveText()} disabled={loading}>
          <Ionicons name="document-text-outline" size={14} color={colors.text} />
          <Text style={styles.actionBtnText}>Сохранить текст в журнал</Text>
        </Pressable>
        <Pressable style={styles.actionBtn} onPress={() => void saveTasks()} disabled={loading}>
          <Ionicons name="checkbox-outline" size={14} color={colors.text} />
          <Text style={styles.actionBtnText}>Добавить задачи</Text>
        </Pressable>
      </View>

      {text ? (
        <ScrollView style={styles.scroll} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          <View style={styles.resultBox}>
            <AdvisorRichMessageBody
              text={text}
              textStyle={styles.resultText}
              accentColor={colors.blue}
              chipBg={`${colors.blue}14`}
              borderColor={`${colors.blue}55`}
            />
            {tasks.length > 0 ? <Text style={styles.taskHint}>Учебных задач: {tasks.length}</Text> : null}
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}
