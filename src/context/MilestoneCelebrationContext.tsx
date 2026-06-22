import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConfettiOverlay } from '../components/ConfettiOverlay';
import { useAppToastColumnHeight } from './AppToastContext';
import { useAchievementBannerBlockHeight } from './AchievementToastContext';
import { usePortfolio } from './PortfolioContext';
import { usePrefs } from './PrefsContext';
import { useTheme } from './ThemeContext';
import {
  buildExtendedMetricGoals,
  buildProfileGoals,
  type ProfileGoal,
  type UserCustomGoal,
} from '../utils/profileInsights';
import { computeRatingLevel, getRankVisual } from '../utils/profileCosmetics';

const KEY_METRIC = '@invest_sim_milestone_metric_goal_ids_v1';
const KEY_SAV_ACC = '@invest_sim_milestone_savings_account_goal_ids_v1';
const KEY_PREF_SAV = '@invest_sim_milestone_pref_savings_v1';
const KEY_CUSTOM = '@invest_sim_milestone_custom_goal_ids_v1';
const KEY_RATING = '@invest_sim_milestone_last_rating_level_v1';
const PROFILE_CUSTOM_GOALS_KEY = '@profile_custom_goals_v1';

const RANK_ORDER = ['E', 'D', 'C', 'B', 'A', 'S', 'S+', 'S++', 'S+++'] as const;

function rankIndex(level: string): number {
  const i = RANK_ORDER.indexOf(level as (typeof RANK_ORDER)[number]);
  return i >= 0 ? i : 0;
}

/** Ранг S и выше — для модалки поздравления и эскалации конфетти */
function isHighRank(level: string): boolean {
  return rankIndex(level) >= rankIndex('S');
}

function rankCelebrationTier(rank: string): number {
  switch (rank) {
    case 'S':
      return 1;
    case 'S+':
      return 2;
    case 'S++':
      return 3;
    case 'S+++':
      return 4;
    default:
      return 1;
  }
}

function celebrationCopy(rank: string, score: number): { headline: string; body: string } {
  const s = score.toLocaleString('ru-RU');
  switch (rank) {
    case 'S':
      return {
        headline: 'Поздравляем!',
        body: `Ранг S — высокий уровень очков рейтинга (${s} очк.). Так держать!`,
      };
    case 'S+':
      return {
        headline: 'Невероятно!',
        body: `Ранг S+ — вы среди лучших (${s} очк.)!`,
      };
    case 'S++':
      return {
        headline: 'Абсолютный уровень!',
        body: `Ранг S++ — редкое достижение (${s} очк.). Это впечатляет!`,
      };
    case 'S+++':
      return {
        headline: 'Вне шкалы!',
        body: `Ранг S+++ — максимум рейтинга (${s} очк.). Легенда!`,
      };
    default:
      return {
        headline: 'Поздравляем!',
        body: `Новый ранг ${rank} (${s} очк.)!`,
      };
  }
}

type BannerPayload = {
  id: string;
  title: string;
  subtitle: string;
  body: string;
};

const HIDDEN_Y = -200;

export type MilestoneCelebrationApi = {
  /** Админ назначил очки: сразу модалка + конфетти для S и выше (каждый раз) */
  celebrateRankFromAdminScore: (score: number) => void;
  /** После сброса форса — синхронизировать сохранённый ранг с «живым» счётом */
  resetAdminRatingTracking: () => void;
};

const MilestoneCelebrationCtx = createContext<MilestoneCelebrationApi | null>(null);

export function useMilestoneCelebration(): MilestoneCelebrationApi {
  const v = useContext(MilestoneCelebrationCtx);
  if (!v) throw new Error('useMilestoneCelebration вне MilestoneCelebrationProvider');
  return v;
}

export function MilestoneCelebrationProvider({ children }: { children: React.ReactNode }) {
  const { colors, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();
  const appToastColumnHeight = useAppToastColumnHeight();
  const achievementBlockHeight = useAchievementBannerBlockHeight();
  const { savingsGoalRub, ratingScoreOverride } = usePrefs();
  const { transactions, holdings, savings, portfolioInDisplay, usdRub } = usePortfolio();

  const openSavingsCount = useMemo(() => savings.filter((s) => s.status === 'open').length, [savings]);

  const baseUserScore = useMemo(() => {
    const equity = Math.max(0, portfolioInDisplay.totalEquity);
    const equityPoints = Math.min(500, Math.floor(equity / 10_000) * 15);
    const tradePoints = Math.min(220, transactions.length * 2);
    const diversificationPoints = Math.min(180, holdings.length * 18);
    const savingsPoints = Math.min(150, openSavingsCount * 30);
    return equityPoints + tradePoints + diversificationPoints + savingsPoints;
  }, [portfolioInDisplay.totalEquity, transactions.length, holdings.length, openSavingsCount]);
  const userScore = ratingScoreOverride ?? baseUserScore;

  const ratingLevel = useMemo(() => computeRatingLevel(userScore), [userScore]);

  const metricGoals: ProfileGoal[] = useMemo(() => {
    const base = buildProfileGoals({
      totalEquityRub: portfolioInDisplay.totalEquity,
      transactions,
      userScore,
      usdRub,
    });
    const ext = buildExtendedMetricGoals({
      transactions,
      holdingsCount: holdings.length,
      openSavingsCount,
      userScore,
      totalEquityRub: portfolioInDisplay.totalEquity,
      usdRub,
    });
    return [...base, ...ext];
  }, [
    portfolioInDisplay.totalEquity,
    transactions,
    userScore,
    usdRub,
    holdings.length,
    openSavingsCount,
  ]);

  const sumSavingsRub = useMemo(() => {
    let rub = 0;
    for (const s of savings) {
      if (s.status !== 'open') continue;
      if (s.currency === 'RUB') rub += s.principal;
      else rub += s.principal * (usdRub && usdRub > 0 ? usdRub : 90);
    }
    return rub;
  }, [savings, usdRub]);

  const [queue, setQueue] = useState<BannerPayload[]>([]);
  const [detail, setDetail] = useState<BannerPayload | null>(null);
  const [sRankModal, setSRankModal] = useState(false);
  const [confetti, setConfetti] = useState(false);
  /** Сбрасывает ConfettiOverlay при повторном выборе того же ранга в админке */
  const [confettiKey, setConfettiKey] = useState(0);
  /** Ранг, для которого открыта модалка (S … S+++) */
  const [celebrationRank, setCelebrationRank] = useState<string | null>(null);
  /** Очки для текста при выборе в админке (до следующего рендера prefs) */
  const [scoreAtCelebration, setScoreAtCelebration] = useState<number | null>(null);

  const translateY = useRef(new Animated.Value(HIDDEN_Y)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const startYRef = useRef(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastShownBannerId = useRef<string | null>(null);

  const current = queue[0];

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const hideBanner = useCallback(() => {
    clearHideTimer();
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: HIDDEN_Y,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        translateY.setValue(HIDDEN_Y);
        opacity.setValue(0);
        setQueue((q) => q.slice(1));
      }
    });
  }, [clearHideTimer, opacity, translateY]);

  const showBannerAnim = useCallback(() => {
    clearHideTimer();
    translateY.setValue(HIDDEN_Y);
    opacity.setValue(0);
    requestAnimationFrame(() => {
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          friction: 8,
          tension: 65,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    });
    hideTimerRef.current = setTimeout(() => hideBanner(), 9000);
  }, [clearHideTimer, hideBanner, opacity, translateY]);

  useEffect(() => {
    if (!current) {
      lastShownBannerId.current = null;
      return;
    }
    if (lastShownBannerId.current === current.id) return;
    lastShownBannerId.current = current.id;
    showBannerAnim();
  }, [current, showBannerAnim]);

  const openDetailFromBanner = useCallback(() => {
    if (!current) return;
    clearHideTimer();
    setDetail(current);
    lastShownBannerId.current = null;
    translateY.setValue(HIDDEN_Y);
    opacity.setValue(0);
    setQueue((q) => q.slice(1));
  }, [clearHideTimer, current, opacity, translateY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 || Math.abs(g.dx) > 6,
        onPanResponderGrant: () => {
          clearHideTimer();
          translateY.stopAnimation((v) => {
            startYRef.current = v;
          });
        },
        onPanResponderMove: (_, g) => {
          const next = Math.min(40, startYRef.current + g.dy);
          translateY.setValue(next);
        },
        onPanResponderRelease: (_, g) => {
          const end = startYRef.current + g.dy;
          if (Math.abs(g.dx) > 72) {
            hideBanner();
            return;
          }
          if (end < -48 || g.vy < -0.65) {
            hideBanner();
            return;
          }
          Animated.spring(translateY, {
            toValue: 0,
            friction: 7,
            tension: 80,
            useNativeDriver: true,
          }).start();
          hideTimerRef.current = setTimeout(() => hideBanner(), 7000);
        },
      }),
    [clearHideTimer, hideBanner, translateY]
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [rawMetric, rawAcc, rawPref, rawCustomSeen, rawRating, rawCustomGoals] = await Promise.all([
          AsyncStorage.getItem(KEY_METRIC),
          AsyncStorage.getItem(KEY_SAV_ACC),
          AsyncStorage.getItem(KEY_PREF_SAV),
          AsyncStorage.getItem(KEY_CUSTOM),
          AsyncStorage.getItem(KEY_RATING),
          AsyncStorage.getItem(PROFILE_CUSTOM_GOALS_KEY),
        ]);
        if (cancelled) return;

        let customGoals: UserCustomGoal[] = [];
        if (rawCustomGoals) {
          try {
            const parsed = JSON.parse(rawCustomGoals) as unknown;
            if (Array.isArray(parsed)) {
              customGoals = parsed.filter(
                (x): x is UserCustomGoal =>
                  typeof x === 'object' &&
                  x != null &&
                  typeof (x as UserCustomGoal).id === 'string' &&
                  (x as UserCustomGoal).id.startsWith('custom_')
              );
            }
          } catch {
            /* ignore */
          }
        }

        const nextQueue: BannerPayload[] = [];

        if (rawMetric === null) {
          const seed = metricGoals.filter((g) => g.current >= g.target).map((g) => g.id);
          await AsyncStorage.setItem(KEY_METRIC, JSON.stringify(seed));
        } else {
          const seenMetric = new Set<string>(JSON.parse(rawMetric) as string[]);
          for (const g of metricGoals) {
            if (g.current < g.target) continue;
            if (seenMetric.has(g.id)) continue;
            seenMetric.add(g.id);
            nextQueue.push({
              id: `g:${g.id}`,
              title: 'Цель выполнена',
              subtitle: g.title,
              body: g.hint,
            });
          }
          await AsyncStorage.setItem(KEY_METRIC, JSON.stringify([...seenMetric]));
        }

        if (rawCustomSeen === null) {
          const seed = customGoals.filter((c) => c.current >= c.target).map((c) => c.id);
          await AsyncStorage.setItem(KEY_CUSTOM, JSON.stringify(seed));
        } else {
          const seenCustom = new Set<string>(JSON.parse(rawCustomSeen) as string[]);
          for (const c of customGoals) {
            if (c.current < c.target) continue;
            if (seenCustom.has(c.id)) continue;
            seenCustom.add(c.id);
            nextQueue.push({
              id: `g:${c.id}`,
              title: 'Цель выполнена',
              subtitle: c.title,
              body: c.detail.trim() || 'Своя цель из профиля',
            });
          }
          await AsyncStorage.setItem(KEY_CUSTOM, JSON.stringify([...seenCustom]));
        }

        if (rawAcc === null) {
          const seed = savings
            .filter(
              (s) =>
                s.status === 'open' &&
                s.goalTarget != null &&
                s.goalTarget > 0 &&
                s.principal >= s.goalTarget
            )
            .map((s) => s.id);
          await AsyncStorage.setItem(KEY_SAV_ACC, JSON.stringify(seed));
        } else {
          const seenAcc = new Set<string>(JSON.parse(rawAcc) as string[]);
          for (const acc of savings) {
            if (acc.status !== 'open') continue;
            if (acc.goalTarget == null || acc.goalTarget <= 0) continue;
            if (acc.principal < acc.goalTarget) continue;
            if (seenAcc.has(acc.id)) continue;
            seenAcc.add(acc.id);
            nextQueue.push({
              id: `g:${acc.id}`,
              title: 'Цель накопления достигнута',
              subtitle: acc.title || 'Счёт',
              body: `Накоплено не меньше цели: ${acc.goalTarget.toLocaleString('ru-RU')} ${
                acc.currency === 'RUB' ? '₽' : '$'
              }`,
            });
          }
          await AsyncStorage.setItem(KEY_SAV_ACC, JSON.stringify([...seenAcc]));
        }

        if (rawPref === null) {
          const ok =
            savingsGoalRub != null &&
            savingsGoalRub > 0 &&
            sumSavingsRub >= savingsGoalRub;
          await AsyncStorage.setItem(KEY_PREF_SAV, ok ? '1' : '0');
        } else if (rawPref !== '1' && savingsGoalRub != null && savingsGoalRub > 0 && sumSavingsRub >= savingsGoalRub) {
          nextQueue.push({
            id: 'g:pref_savings_total',
            title: 'Цель по накоплениям выполнена',
            subtitle: `Сумма на открытых счетах ≥ ${savingsGoalRub.toLocaleString('ru-RU')} ₽`,
            body: 'Порог задан в настройках.',
          });
          await AsyncStorage.setItem(KEY_PREF_SAV, '1');
        }

        let showHighRankModal = false;
        let newCelebrationRank: string | null = null;

        if (rawRating === null) {
          await AsyncStorage.setItem(KEY_RATING, ratingLevel);
        } else if (rawRating !== ratingLevel && rankIndex(ratingLevel) > rankIndex(rawRating)) {
          await AsyncStorage.setItem(KEY_RATING, ratingLevel);
          if (isHighRank(ratingLevel)) {
            showHighRankModal = true;
            newCelebrationRank = ratingLevel;
          } else {
            nextQueue.push({
              id: `r:${ratingLevel}`,
              title: 'Новый рейтинг',
              subtitle: ratingLevel,
              body: `Очки: ${userScore.toLocaleString('ru-RU')}. Было: ${rawRating} → стало: ${ratingLevel}.`,
            });
          }
        }

        if (cancelled) return;

        if (nextQueue.length) {
          setQueue((q) => {
            const existing = new Set(q.map((x) => x.id));
            const add = nextQueue.filter((x) => !existing.has(x.id));
            return add.length ? [...q, ...add] : q;
          });
        }
        if (showHighRankModal && newCelebrationRank) {
          setScoreAtCelebration(null);
          setCelebrationRank(newCelebrationRank);
          setConfettiKey((k) => k + 1);
          setSRankModal(true);
          setConfetti(true);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    metricGoals,
    savings,
    savingsGoalRub,
    sumSavingsRub,
    ratingLevel,
    userScore,
    transactions,
    holdings,
    portfolioInDisplay.totalEquity,
    usdRub,
    openSavingsCount,
  ]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        overlay: {
          ...StyleSheet.absoluteFillObject,
          zIndex: 10001,
          pointerEvents: 'box-none',
        },
        banner: {
          marginHorizontal: 14,
          borderRadius: 16,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.border,
          paddingVertical: 12,
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 8,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.18,
          shadowRadius: 14,
          elevation: 10,
          borderLeftWidth: 4,
          borderLeftColor: colors.green,
        },
        bannerSwipe: {
          flex: 1,
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 10,
        },
        iconWrap: {
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: `${colors.green}22`,
          alignItems: 'center',
          justifyContent: 'center',
        },
        textCol: { flex: 1, gap: 4 },
        title: { color: colors.text, fontSize: 15, fontWeight: '800' },
        subtitle: { color: colors.muted, fontSize: 12, fontWeight: '600', lineHeight: 16 },
        hint: { color: colors.muted, fontSize: 10, fontWeight: '600', marginTop: 2 },
        closeBtn: {
          width: 30,
          height: 30,
          borderRadius: 15,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.border,
          marginTop: 2,
        },
        modalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'center',
          padding: 20,
        },
        sCard: {
          borderRadius: 20,
          padding: 22,
          borderWidth: StyleSheet.hairlineWidth,
          overflow: 'hidden',
        },
        sTitle: { fontSize: 22, fontWeight: '900', textAlign: 'center' },
        sSub: { fontSize: 15, lineHeight: 22, marginTop: 12, textAlign: 'center', fontWeight: '600' },
        sBtn: {
          marginTop: 20,
          paddingVertical: 14,
          borderRadius: 14,
          alignItems: 'center',
        },
        sBtnText: { color: '#fff', fontWeight: '900', fontSize: 16 },
        detailModalCard: {
          borderRadius: 16,
          padding: 18,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: modalSurface(colors.card),
          maxHeight: '88%',
        },
        detailTitle: { color: colors.text, fontSize: 17, fontWeight: '900' },
        detailBody: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 10 },
        detailOk: {
          marginTop: 16,
          paddingVertical: 12,
          borderRadius: 12,
          backgroundColor: colors.blue,
          alignItems: 'center',
        },
        detailOkText: { color: '#fff', fontWeight: '800', fontSize: 15 },
      }),
    [colors, modalBackdrop, modalSurface]
  );

  const milestoneBannerTop = useMemo(() => {
    if (achievementBlockHeight > 0) return achievementBlockHeight + 8;
    if (appToastColumnHeight > 0) return appToastColumnHeight + 8;
    return Math.max(8, insets.top + 4);
  }, [achievementBlockHeight, appToastColumnHeight, insets.top]);

  const closeSModal = useCallback(() => {
    setSRankModal(false);
    setConfetti(false);
    setCelebrationRank(null);
    setScoreAtCelebration(null);
  }, []);

  const celebrateRankFromAdminScore = useCallback((score: number) => {
    const n = Math.max(0, Math.round(score));
    const level = computeRatingLevel(n);
    void AsyncStorage.setItem(KEY_RATING, level);
    if (!isHighRank(level)) {
      setSRankModal(false);
      setConfetti(false);
      setCelebrationRank(null);
      setScoreAtCelebration(null);
      return;
    }
    setScoreAtCelebration(n);
    setConfettiKey((k) => k + 1);
    setCelebrationRank(level);
    setSRankModal(true);
    setConfetti(true);
  }, []);

  const resetAdminRatingTracking = useCallback(() => {
    const level = computeRatingLevel(baseUserScore);
    void AsyncStorage.setItem(KEY_RATING, level);
  }, [baseUserScore]);

  const milestoneApi = useMemo<MilestoneCelebrationApi>(
    () => ({
      celebrateRankFromAdminScore,
      resetAdminRatingTracking,
    }),
    [celebrateRankFromAdminScore, resetAdminRatingTracking]
  );

  const modalRankVisual = useMemo(
    () => getRankVisual(celebrationRank ?? ratingLevel),
    [celebrationRank, ratingLevel]
  );
  const celebrationText = useMemo(() => {
    const rank = celebrationRank ?? 'S';
    const s = scoreAtCelebration ?? userScore;
    return celebrationCopy(rank, s);
  }, [celebrationRank, scoreAtCelebration, userScore]);
  const confettiTier = celebrationRank ? rankCelebrationTier(celebrationRank) : 1;

  return (
    <MilestoneCelebrationCtx.Provider value={milestoneApi}>
      {children}
      {current && (
        <View style={styles.overlay} pointerEvents="box-none">
          <Animated.View style={{ opacity, transform: [{ translateY }] }}>
            <View style={[styles.banner, { marginTop: milestoneBannerTop }]}>
              <View style={styles.bannerSwipe} {...panResponder.panHandlers}>
                <Pressable
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}
                  onPress={openDetailFromBanner}
                  accessibilityRole="button"
                >
                  <View style={styles.iconWrap}>
                    <Ionicons
                      name={current.id.startsWith('r:') ? 'trophy-outline' : 'flag-outline'}
                      size={24}
                      color={colors.green}
                    />
                  </View>
                  <View style={styles.textCol}>
                    <Text style={styles.title}>{current.title}</Text>
                    <Text style={styles.subtitle} numberOfLines={3}>
                      {current.subtitle}
                    </Text>
                    <Text style={styles.hint}>Смахните или нажмите для подробностей</Text>
                  </View>
                </Pressable>
              </View>
              <Pressable style={styles.closeBtn} onPress={hideBanner} accessibilityLabel="Закрыть">
                <Ionicons name="close" size={18} color={colors.text} />
              </Pressable>
            </View>
          </Animated.View>
        </View>
      )}

      <Modal visible={detail != null} transparent animationType="fade" onRequestClose={() => setDetail(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setDetail(null)}>
          <Pressable style={styles.detailModalCard} onPress={(e) => e.stopPropagation()}>
            {detail ? (
              <>
                <Text style={styles.detailTitle}>{detail.title}</Text>
                <Text style={[styles.detailTitle, { fontSize: 16, marginTop: 6 }]}>{detail.subtitle}</Text>
                <Text style={styles.detailBody}>{detail.body}</Text>
                <Pressable style={styles.detailOk} onPress={() => setDetail(null)}>
                  <Text style={styles.detailOkText}>Понятно</Text>
                </Pressable>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={sRankModal} transparent animationType="none" onRequestClose={closeSModal}>
        <View style={[styles.modalBackdrop, { justifyContent: 'center' }]}>
          <ConfettiOverlay key={confettiKey} active={confetti} tier={confettiTier} />
          <Pressable style={StyleSheet.absoluteFillObject} onPress={closeSModal} />
          <View style={{ padding: 20, width: '100%', maxWidth: 420, alignSelf: 'center' }} pointerEvents="box-none">
            <View style={[styles.sCard, { backgroundColor: modalRankVisual.bg, borderColor: modalRankVisual.border }]}>
              <Text style={[styles.sTitle, { color: modalRankVisual.text }]}>{celebrationText.headline}</Text>
              <Text style={[styles.sSub, { color: modalRankVisual.text }]}>{celebrationText.body}</Text>
              <Pressable
                style={[styles.sBtn, { backgroundColor: modalRankVisual.icon }]}
                onPress={closeSModal}
                accessibilityRole="button"
              >
                <Text style={styles.sBtnText}>Спасибо!</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </MilestoneCelebrationCtx.Provider>
  );
}
