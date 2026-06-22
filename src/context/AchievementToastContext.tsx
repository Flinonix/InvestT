import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAppToastColumnHeight } from './AppToastContext';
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
import { useAuth } from './AuthContext';
import { usePortfolio } from './PortfolioContext';
import { usePrefs } from './PrefsContext';
import { useTheme } from './ThemeContext';
import { buildAchievements, type AchievementDef } from '../utils/profileAchievements';

const STORAGE_KEY = '@invest_sim_achievement_toast_seen_v1';

const AchievementToastCtx = createContext<unknown>(null);

/** Высота блока баннера достижений (с отступом сверху) — для сдвига вех ниже */
const AchievementBannerBlockHeightCtx = createContext(0);

export function useAchievementBannerBlockHeight(): number {
  return useContext(AchievementBannerBlockHeightCtx);
}

const HIDDEN_Y = -200;

export function AchievementToastProvider({ children }: { children: React.ReactNode }) {
  const { colors, tokens, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();
  const appToastColumnHeight = useAppToastColumnHeight();
  const [achievementBlockHeight, setAchievementBlockHeight] = useState(0);
  const { profile } = useAuth();
  const { ratingScoreOverride } = usePrefs();
  const {
    transactions,
    holdings,
    savings,
    portfolioInDisplay,
    usdRub,
  } = usePortfolio();

  const openSavingsCount = useMemo(() => savings.filter((s) => s.status === 'open').length, [savings]);
  const distinctMarketCount = useMemo(() => new Set(holdings.map((h) => h.market)).size, [holdings]);

  const baseUserScore = useMemo(() => {
    const equity = Math.max(0, portfolioInDisplay.totalEquity);
    const equityPoints = Math.min(500, Math.floor(equity / 10_000) * 15);
    const tradePoints = Math.min(220, transactions.length * 2);
    const diversificationPoints = Math.min(180, holdings.length * 18);
    const savingsPoints = Math.min(150, openSavingsCount * 30);
    return equityPoints + tradePoints + diversificationPoints + savingsPoints;
  }, [portfolioInDisplay.totalEquity, transactions.length, holdings.length, openSavingsCount]);
  const userScore = ratingScoreOverride ?? baseUserScore;

  const achievements = useMemo(
    () =>
      buildAchievements({
        transactions,
        holdingsCount: holdings.length,
        openSavingsCount,
        userScore,
        usdRub,
        hasProfilePhoto: !!profile?.photoUri,
        identityVerified: !!profile?.identityVerified,
        totalEquityRub: portfolioInDisplay.totalEquity,
        distinctMarketCount,
      }),
    [
      transactions,
      holdings.length,
      openSavingsCount,
      userScore,
      usdRub,
      profile?.photoUri,
      profile?.identityVerified,
      portfolioInDisplay.totalEquity,
      distinctMarketCount,
    ]
  );

  const [queue, setQueue] = useState<AchievementDef[]>([]);
  const [detail, setDetail] = useState<AchievementDef | null>(null);
  const translateY = useRef(new Animated.Value(HIDDEN_Y)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const startYRef = useRef(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
      if (finished) translateY.setValue(HIDDEN_Y);
      opacity.setValue(0);
      setQueue((q) => q.slice(1));
    });
  }, [clearHideTimer, opacity, translateY]);

  const showBannerFor = useCallback(() => {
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
    hideTimerRef.current = setTimeout(() => hideBanner(), 8000);
  }, [clearHideTimer, hideBanner, opacity, translateY]);

  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const earned = achievements.filter((a) => a.earned);
        if (raw === null) {
          await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(earned.map((a) => a.id)));
          return;
        }
        const seen = new Set(JSON.parse(raw) as string[]);
        const newOnes = earned.filter((a) => !seen.has(a.id));
        if (newOnes.length === 0) return;
        for (const a of newOnes) seen.add(a.id);
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([...seen]));
        setQueue((q) => [...q, ...newOnes]);
      } catch {
        /* ignore */
      }
    })();
  }, [achievements]);

  const lastShownIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!current) {
      lastShownIdRef.current = null;
      return;
    }
    if (lastShownIdRef.current === current.id) return;
    lastShownIdRef.current = current.id;
    showBannerFor();
  }, [current, showBannerFor]);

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
          if (Math.abs(g.dx) > tokens.space.xxxxxl + tokens.space.xxl) {
            hideBanner();
            return;
          }
          if (end < -tokens.space.xxxxxl || g.vy < -0.65) {
            hideBanner();
            return;
          }
          Animated.spring(translateY, {
            toValue: 0,
            friction: 7,
            tension: 80,
            useNativeDriver: true,
          }).start();
          hideTimerRef.current = setTimeout(() => hideBanner(), 6500);
        },
      }),
    [clearHideTimer, hideBanner, translateY, tokens]
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        overlay: {
          ...StyleSheet.absoluteFillObject,
          zIndex: 10000,
          pointerEvents: 'box-none',
        },
        banner: {
          borderRadius: tokens.radii.xxl,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.border,
          paddingVertical: tokens.space.md,
          paddingHorizontal: tokens.space.md,
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: tokens.space.sm,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: tokens.space.sm },
          shadowOpacity: 0.18,
          shadowRadius: tokens.space.sm + tokens.space.xs + tokens.space.xs,
          elevation: 10,
          borderLeftWidth: tokens.space.xs,
          borderLeftColor: colors.blue,
        },
        bannerSwipe: {
          flex: 1,
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: tokens.space.sm + tokens.space.xs,
        },
        iconWrap: {
          width: tokens.space.xxxxl,
          height: tokens.space.xxxxl,
          borderRadius: tokens.space.xxl,
          backgroundColor: `${colors.blue}22`,
          alignItems: 'center',
          justifyContent: 'center',
        },
        textCol: { flex: 1, gap: tokens.space.xs },
        title: { color: colors.text, fontSize: 15, fontWeight: '800' },
        subtitle: { color: colors.muted, fontSize: 12, fontWeight: '600', lineHeight: 16 },
        hint: { color: colors.muted, fontSize: 10, fontWeight: '600', marginTop: tokens.space.xs },
        closeBtn: {
          width: tokens.space.xxxl,
          height: tokens.space.xxxl,
          borderRadius: tokens.space.lg,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.border,
          marginTop: tokens.space.xs,
        },
        modalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'center',
          padding: tokens.space.xl,
        },
        modalCard: {
          borderRadius: tokens.radii.xxl,
          padding: tokens.space.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: modalSurface(colors.card),
          maxHeight: '88%',
        },
        modalTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
        modalBody: {
          color: colors.muted,
          fontSize: 14,
          lineHeight: 21,
          marginTop: tokens.space.sm + tokens.space.xs,
        },
        modalOk: {
          marginTop: tokens.space.lg,
          paddingVertical: tokens.space.md,
          borderRadius: tokens.radii.lg,
          backgroundColor: colors.blue,
          alignItems: 'center',
        },
        modalOkText: { color: '#fff', fontWeight: '800', fontSize: 15 },
      }),
    [colors, tokens, modalBackdrop, modalSurface]
  );

  const iconName = (current?.icon ?? 'trophy-outline') as React.ComponentProps<typeof Ionicons>['name'];

  const openDetailFromBanner = useCallback(() => {
    if (!current) return;
    clearHideTimer();
    setDetail(current);
    lastShownIdRef.current = null;
    translateY.setValue(HIDDEN_Y);
    opacity.setValue(0);
    setQueue((q) => q.slice(1));
  }, [clearHideTimer, current, opacity, translateY]);

  useEffect(() => {
    if (!current) setAchievementBlockHeight(0);
  }, [current]);

  const achievementTopPad =
    appToastColumnHeight > 0
      ? appToastColumnHeight + tokens.space.sm
      : Math.max(tokens.space.sm, insets.top + tokens.space.xs);

  return (
    <AchievementBannerBlockHeightCtx.Provider value={achievementBlockHeight}>
      <AchievementToastCtx.Provider value={null}>
        {children}
        {current && (
          <View style={styles.overlay} pointerEvents="box-none">
            <View
              onLayout={(e) => setAchievementBlockHeight(e.nativeEvent.layout.height)}
              style={{
                paddingTop: achievementTopPad,
                marginHorizontal: tokens.space.md + tokens.space.xs,
              }}
            >
              <Animated.View style={{ opacity, transform: [{ translateY }] }}>
                <View style={styles.banner}>
              <View style={styles.bannerSwipe} {...panResponder.panHandlers}>
                <Pressable
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    gap: tokens.space.sm + tokens.space.xs,
                  }}
                  onPress={openDetailFromBanner}
                  accessibilityRole="button"
                  accessibilityLabel="Подробнее о достижении"
                >
                  <View style={styles.iconWrap}>
                    <Ionicons name={iconName} size={24} color={colors.blue} />
                  </View>
                  <View style={styles.textCol}>
                    <Text style={styles.title}>Поздравляем! Получено достижение</Text>
                    <Text style={styles.subtitle} numberOfLines={2}>
                      {current.title}
                    </Text>
                    <Text style={styles.hint}>Смахните или нажмите для подробностей · ✕ закрыть</Text>
                  </View>
                </Pressable>
              </View>
              <Pressable
                style={styles.closeBtn}
                onPress={hideBanner}
                accessibilityRole="button"
                accessibilityLabel="Закрыть"
                hitSlop={tokens.space.sm}
              >
                <Ionicons name="close" size={18} color={colors.text} />
              </Pressable>
            </View>
              </Animated.View>
            </View>
          </View>
        )}

      <Modal visible={detail != null} transparent animationType="fade" onRequestClose={() => setDetail(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setDetail(null)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {detail ? (
              <>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: tokens.space.sm + tokens.space.xs,
                  }}
                >
                  <View style={styles.iconWrap}>
                    <Ionicons
                      name={(detail.icon as React.ComponentProps<typeof Ionicons>['name']) ?? 'trophy-outline'}
                      size={26}
                      color={colors.blue}
                    />
                  </View>
                  <Text style={[styles.modalTitle, { flex: 1 }]}>{detail.title}</Text>
                </View>
                <Text style={styles.modalBody}>{detail.description}</Text>
                <Pressable style={styles.modalOk} onPress={() => setDetail(null)}>
                  <Text style={styles.modalOkText}>Отлично</Text>
                </Pressable>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
      </AchievementToastCtx.Provider>
    </AchievementBannerBlockHeightCtx.Provider>
  );
}

export function useAchievementToastContext() {
  return useContext(AchievementToastCtx);
}
