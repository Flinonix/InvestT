import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DraggableFlatList, {
  type RenderItemParams,
  ScaleDecorator,
  ShadowDecorator,
} from 'react-native-draggable-flatlist';
import { useAuth } from '../context/AuthContext';
import { ProfileHeroBackgroundLayer } from '../components/ProfileHeroBackgroundLayer';
import { AchievementDetailModal } from '../components/AchievementDetailModal';
import { ProfileAchievementsSection } from '../components/ProfileAchievementsSection';
import { MedalVisual } from '../components/ProfileMedalVisual';
import { ProfileMilestonesSection } from '../components/profile/ProfileMilestonesSection';
import { ProfileShareCardModal } from '../components/profile/ProfileShareCardModal';
import { ProfileYearReviewModal } from '../components/profile/ProfileYearReviewModal';
import { RankProgressionModal } from '../components/RankProgressionModal';
import { usePortfolio } from '../context/PortfolioContext';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { cardBase } from '../theme/viewStyles';
import { buildAchievements, type AchievementDef } from '../utils/profileAchievements';
import {
  buildExtendedMetricGoals,
  buildGoalSortOrder,
  buildProfileActivities,
  buildProfileGoals,
  DEFAULT_GOAL_TARGETS,
  getGoalPreviewAnalogForCustom,
  getGoalPreviewParameterRows,
  goalTemplateById,
  mapCustomGoalToProfile,
  METRIC_GOAL_IDS,
  newCustomGoalId,
  PROFILE_GOAL_IDS,
  PROFILE_GOAL_TEMPLATE_LIST,
  sortProfileGoalsForDisplay,
  type GoalTargets,
  type UserCustomGoal,
} from '../utils/profileInsights';
import {
  buildProfileExportSummary,
  calendarMonthKey,
  computeActivityStreak,
  computeMonthlyChallengeProgress,
  countStockTradesThisMonth,
  isTitleUnlocked,
  MONTHLY_TRADE_CHALLENGE_TARGET,
  type MonthBaselinePayload,
  PROFILE_TITLE_OPTIONS,
  RANK_ORDER,
  titleOptionById,
} from '../utils/profileProfileExtras';
import { isStockTransaction } from '../types';
import {
  ACHIEVEMENT_TITLE_OPTIONS,
  computeRatingLevel,
  describeCosmeticUnlock,
  formatUnlockDate,
  getMaxPinnedMedalsForUserScore,
  getRankVisual,
  isCosmeticUnlocked,
  PROFILE_CARD_FRAMES,
  PROFILE_FRAMES,
  PROFILE_HERO_BACKGROUNDS,
  RANK_SCORE_S,
  RANK_SCORE_S_PLUS,
  RANK_SCORE_S_PLUS2,
  RANK_SCORE_S_PLUS3,
  resolveEffectiveCardFrame,
  resolveEffectiveFrame,
  resolveEffectiveHeroBackground,
  resolveTitleDisplay,
  type ProfileCardFrameDef,
  type ProfileFrameDef,
  type ProfileHeroBackgroundDef,
} from '../utils/profileCosmetics';
import {
  loadCosmeticUnlockMap,
  mergeNewUnlockDates,
  saveCosmeticUnlockMap,
  type CosmeticUnlockMap,
} from '../utils/cosmeticUnlockStore';
import { notifyProfileAppearanceChanged } from '../utils/profileAppearanceSync';
import { FLOATING_TAB_BAR_EXTRA_PAD } from '../navigation/FloatingMainTabBar';
import { buildProfileMilestones } from '../utils/profileMilestones';
import { buildYearReview } from '../utils/profileYearReview';
import { computeDemoUserScore } from '../utils/profileDemoScore';
import { formatMoney } from '../utils/format';

const PROFILE_GOALS_KEY = '@profile_goals_v1';
const PROFILE_GOALS_UI_KEY = '@profile_goals_ui_v1';
const PROFILE_CUSTOM_GOALS_KEY = '@profile_custom_goals_v1';
const PROFILE_TITLE_ID_KEY = '@profile_title_id_v1';
const PROFILE_PINNED_ACHIEVEMENTS_KEY = '@profile_pinned_achievements_v1';
const PROFILE_SEEN_RANKS_KEY = '@profile_seen_ranks_v1';
const PROFILE_MONTH_BASELINE_KEY = '@profile_month_baseline_v2';
const PROFILE_FRAME_ID_KEY = '@profile_frame_id_v1';
const PROFILE_CARD_FRAME_ID_KEY = '@profile_card_frame_id_v1';
const PROFILE_HERO_BG_ID_KEY = '@profile_hero_bg_id_v1';
const PROFILE_LAYOUT_ORDER_KEY = '@profile_layout_order_v1';
const PROFILE_HINT_AVATAR_FRAME_HIDDEN_KEY = '@profile_hint_avatar_frame_hidden_v1';
const PROFILE_HINT_CARD_FRAME_HIDDEN_KEY = '@profile_hint_card_frame_hidden_v1';
const PROFILE_HINT_HERO_BG_HIDDEN_KEY = '@profile_hint_hero_bg_hidden_v1';

type ProfileLayoutBlockId =
  | 'quick_links'
  | 'profile_pulse'
  | 'milestones'
  | 'year_review'
  | 'achievements'
  | 'goals'
  | 'activity';

const PROFILE_LAYOUT_DEFAULT_ORDER: ProfileLayoutBlockId[] = [
  'quick_links',
  'profile_pulse',
  'milestones',
  'year_review',
  'achievements',
  'goals',
  'activity',
];

const CUSTOM_GOAL_UNITS = ['₽', 'очк.', 'шт.', 'сд.', '%'] as const;

function isProfileGoalId(id: string): id is (typeof PROFILE_GOAL_IDS)[number] {
  return (PROFILE_GOAL_IDS as readonly string[]).includes(id);
}

export function ProfileScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors, isDark, tokens, softUi, modalBackdrop, modalSurface } = useTheme();
  const { holdings, savings, transactions, portfolioInDisplay, usdRub } = usePortfolio();
  const { profile, logout, deleteProfile, setProfilePhoto, updateProfile, verifyIdentity } = useAuth();
  const { ratingScoreOverride, savingsGoalRub, dailyLimitRub, portfolioDisplayCurrency } = usePrefs();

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
  const maxPinnedMedals = useMemo(() => getMaxPinnedMedalsForUserScore(userScore), [userScore]);

  const nextRank = useMemo(() => {
    if (userScore >= RANK_SCORE_S_PLUS3) return { label: 'MAX', target: RANK_SCORE_S_PLUS3, left: 0, progress: 1 };
    if (userScore >= RANK_SCORE_S_PLUS2)
      return {
        label: 'S+++',
        target: RANK_SCORE_S_PLUS3,
        left: RANK_SCORE_S_PLUS3 - userScore,
        progress: (userScore - RANK_SCORE_S_PLUS2) / (RANK_SCORE_S_PLUS3 - RANK_SCORE_S_PLUS2),
      };
    if (userScore >= RANK_SCORE_S_PLUS)
      return {
        label: 'S++',
        target: RANK_SCORE_S_PLUS2,
        left: RANK_SCORE_S_PLUS2 - userScore,
        progress: (userScore - RANK_SCORE_S_PLUS) / (RANK_SCORE_S_PLUS2 - RANK_SCORE_S_PLUS),
      };
    if (userScore >= RANK_SCORE_S)
      return {
        label: 'S+',
        target: RANK_SCORE_S_PLUS,
        left: RANK_SCORE_S_PLUS - userScore,
        progress: (userScore - RANK_SCORE_S) / (RANK_SCORE_S_PLUS - RANK_SCORE_S),
      };
    if (userScore >= 700) return { label: 'S', target: RANK_SCORE_S, left: RANK_SCORE_S - userScore, progress: (userScore - 700) / (RANK_SCORE_S - 700) };
    if (userScore >= 520) return { label: 'A', target: 700, left: 700 - userScore, progress: (userScore - 520) / 180 };
    if (userScore >= 340) return { label: 'B', target: 520, left: 520 - userScore, progress: (userScore - 340) / 180 };
    if (userScore >= 180) return { label: 'C', target: 340, left: 340 - userScore, progress: (userScore - 180) / 160 };
    return { label: 'D', target: 180, left: 180 - userScore, progress: userScore / 180 };
  }, [userScore]);

  const ratingText = `${ratingLevel} • ${userScore.toLocaleString('ru-RU')}`;

  const rankVisual = useMemo(() => getRankVisual(ratingLevel), [ratingLevel]);

  const pulse = useRef(new Animated.Value(1)).current;
  const hasGoldName = userScore >= 700;
  const hasHighGlow = userScore >= RANK_SCORE_S_PLUS;

  useEffect(() => {
    if (!hasGoldName) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: hasHighGlow ? 1.05 : 1.02, duration: 1300, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 1300, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [hasGoldName, hasHighGlow, pulse]);

  const openSavingsCount = useMemo(() => savings.filter((x) => x.status === 'open').length, [savings]);

  const distinctMarketCount = useMemo(() => new Set(holdings.map((h) => h.market)).size, [holdings]);

  const achievements = useMemo(
    () =>
      buildAchievements({
        transactions,
        holdingsCount: holdings.length,
        openSavingsCount: openSavingsCount,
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

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        content: {
          paddingHorizontal: tokens.space.md,
          paddingTop: tokens.space.md,
        },
        topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
        topActions: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
        topIconBtn: {
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
        },
        quickProfileScroll: { flexDirection: 'row', gap: tokens.space.sm, paddingRight: tokens.space.md },
        quickProfileChip: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderRadius: tokens.radii.xl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        quickProfileChipText: { color: colors.text, fontWeight: '800', fontSize: 12 },
        prefsHintLine: { color: colors.muted, fontSize: 11, marginTop: tokens.space.sm, lineHeight: 15 },
        title: { color: colors.text, fontSize: 26, fontWeight: '700' },
        heroCard: {
          marginTop: tokens.space.lg,
          padding: tokens.space.lg,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        heroTop: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.md },
        card: {
          marginTop: tokens.space.lg,
          padding: tokens.space.lg,
          gap: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          ...cardBase(colors, isDark, tokens, softUi),
        },
        avatarLarge: {
          width: 72,
          height: 72,
          borderRadius: 36,
          backgroundColor: colors.blue,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        avatarLargeImage: { width: '100%', height: '100%' },
        avatarLargeText: { color: '#fff', fontWeight: '900', fontSize: 22 },
        avatarPress: { position: 'relative' },
        avatarFabPill: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingVertical: 11,
          paddingHorizontal: 16,
          borderRadius: 999,
          backgroundColor: modalSurface(colors.card),
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          marginBottom: 10,
          minWidth: 168,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: isDark ? 0.35 : 0.18,
          shadowRadius: 8,
          elevation: 5,
        },
        avatarFabPillDanger: {
          borderColor: 'rgba(198,40,40,0.4)',
          backgroundColor: isDark ? 'rgba(44,26,26,0.95)' : '#fff5f5',
        },
        avatarFabPillLabel: { color: colors.text, fontSize: 14, fontWeight: '800' },
        avatarFabPillLabelDanger: { color: '#ef5350' },
        heroIdentity: { flex: 1, gap: 2 },
        heroNameRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
        heroName: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '800' },
        heroEmail: { color: colors.muted, fontSize: 13 },
        ratingPill: {
          marginTop: tokens.space.sm,
          alignSelf: 'flex-start',
          minWidth: 96,
          height: 26,
          borderRadius: 999,
          paddingHorizontal: tokens.space.md,
          backgroundColor: '#E5B84A',
          borderWidth: 1,
          borderColor: '#C9971E',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
        },
        ratingText: { color: '#3F2A00', fontWeight: '800', fontSize: 12 },
        progressWrap: { marginTop: tokens.space.md, gap: tokens.space.sm },
        progressMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
        progressLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
        progressValue: { color: colors.text, fontSize: 12, fontWeight: '700' },
        progressTrack: {
          height: tokens.space.sm,
          borderRadius: 999,
          backgroundColor: colors.border,
          overflow: 'hidden',
        },
        progressFill: { height: '100%', borderRadius: 999, backgroundColor: colors.blue },
        statsGrid: { marginTop: tokens.space.md, flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
        statCard: {
          width: '48%',
          backgroundColor: colors.surfaceMuted,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          padding: tokens.space.sm,
          gap: 2,
        },
        statLabel: { color: colors.muted, fontSize: 12 },
        statValue: { color: colors.text, fontSize: 16, fontWeight: '800' },
        sectionTitle: {
          color: colors.text,
          fontSize: 15,
          fontWeight: '800',
          marginTop: tokens.space.lg,
          marginBottom: tokens.space.xs,
        },
        sectionHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
        tinyBtn: {
          paddingHorizontal: tokens.space.sm,
          paddingVertical: tokens.space.sm,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        tinyBtnText: { color: colors.text, fontSize: 11, fontWeight: '700' },
        goalMonthCard: {
          marginTop: tokens.space.sm,
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          padding: tokens.space.sm,
        },
        goalMonthTitle: { color: colors.text, fontSize: 13, fontWeight: '800' },
        goalMonthHint: { color: colors.muted, fontSize: 11, marginTop: 3 },
        goalsGrid: { marginTop: tokens.space.sm, flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
        goalTitle: { color: colors.text, fontSize: 12, fontWeight: '700' },
        goalHint: { color: colors.muted, fontSize: 10, marginTop: tokens.space.xs },
        goalProgressTrack: {
          marginTop: tokens.space.sm,
          height: tokens.space.sm,
          borderRadius: 999,
          backgroundColor: colors.border,
          overflow: 'hidden',
        },
        goalProgressFill: { height: '100%', borderRadius: 999, backgroundColor: colors.green },
        goalMeta: { marginTop: tokens.space.sm, color: colors.muted, fontSize: 11, fontWeight: '700' },
        goalsSectionActions: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
        goalIconBtn: {
          width: 34,
          height: 34,
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
        },
        goalCard: {
          width: '48%',
          position: 'relative',
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          padding: tokens.space.sm,
        },
        goalCardMain: { borderColor: colors.green, borderWidth: 1.5 },
        goalStarCorner: { position: 'absolute', top: 6, right: 6, zIndex: 3, padding: 4 },
        goalBlockTabs: {
          flexDirection: 'row',
          gap: tokens.space.sm,
          marginTop: tokens.space.sm,
          marginBottom: tokens.space.md,
        },
        goalBlockTab: {
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        goalBlockTabOn: { backgroundColor: colors.blue, borderColor: colors.blue },
        goalBlockTabText: { color: colors.text, fontSize: 12, fontWeight: '700' },
        goalBlockTabTextOn: { color: '#fff' },
        goalMenuBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
          padding: tokens.space.md,
        },
        goalMenuSheet: {
          backgroundColor: modalSurface(colors.card),
          borderRadius: tokens.radii.xl,
          borderWidth: 1,
          borderColor: colors.border,
          padding: tokens.space.sm,
        },
        goalMenuItem: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
          paddingVertical: tokens.space.md,
          paddingHorizontal: tokens.space.sm,
          borderRadius: tokens.radii.md,
        },
        goalMenuItemDanger: { backgroundColor: colors.bg },
        goalMenuItemText: { color: colors.text, fontSize: 15, fontWeight: '700', flex: 1 },
        goalMenuItemTextDanger: { color: colors.red },
        goalPickerRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.xs,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        goalPickerLast: { borderBottomWidth: 0 },
        goalPickerTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
        goalPickerSub: { color: colors.muted, fontSize: 11, marginTop: 2, maxWidth: '78%' },
        goalPickerSwitch: {
          width: 46,
          height: 28,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.border,
          justifyContent: 'center',
          padding: 2,
        },
        goalPickerKnob: {
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: '#fff',
        },
        activityCard: {
          marginTop: tokens.space.lg,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.lg,
          padding: tokens.space.lg,
        },
        activityRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
          paddingVertical: tokens.space.sm,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.divider,
        },
        activityFirst: { borderTopWidth: 0 },
        activityIcon: {
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.border,
        },
        activityText: { flex: 1, minWidth: 0 },
        activityTitle: { color: colors.text, fontSize: 13, fontWeight: '700' },
        activitySub: { color: colors.muted, fontSize: 11, marginTop: 2 },
        activityAt: { color: colors.muted, fontSize: 10, marginLeft: 6 },
        filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm, marginBottom: tokens.space.sm },
        filterChip: {
          paddingHorizontal: tokens.space.sm,
          paddingVertical: tokens.space.sm,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        filterChipOn: { backgroundColor: colors.blue, borderColor: colors.blue },
        filterChipText: { color: colors.text, fontSize: 11, fontWeight: '700' },
        filterChipTextOn: { color: '#fff' },
        profileInsightRow: {
          flexDirection: 'row',
          gap: tokens.space.sm,
          marginTop: tokens.space.sm,
        },
        profileInsightBtn: {
          flex: 1,
          paddingVertical: tokens.space.md,
          borderRadius: tokens.radii.md,
          backgroundColor: colors.surfaceMuted,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
        },
        profileInsightBtnText: { color: colors.text, fontWeight: '800', fontSize: 14 },
        photoModalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        photoModalCard: {
          backgroundColor: modalSurface(colors.card),
          borderTopLeftRadius: tokens.radii.xxl,
          borderTopRightRadius: tokens.radii.xxl,
          padding: tokens.space.lg,
          borderWidth: 1,
          borderColor: colors.border,
        },
        photoPreviewHeader: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: tokens.space.sm,
        },
        photoModalTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
        photoPreviewCloseBtn: {
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        photoPreviewCloseBtnText: { color: colors.text, fontSize: 16, fontWeight: '700' },
        photoModalHint: {
          color: colors.muted,
          fontSize: 12,
          marginTop: tokens.space.xs,
          marginBottom: tokens.space.md,
        },
        photoActionRow: { flexDirection: 'row', gap: tokens.space.sm },
        photoActionBtn: {
          flex: 1,
          borderRadius: tokens.radii.lg,
          paddingVertical: tokens.space.md,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        photoActionBtnDanger: {
          borderColor: colors.red,
          backgroundColor: '#5a1f1f',
        },
        photoActionLabel: { marginTop: tokens.space.sm, color: colors.text, fontSize: 12, fontWeight: '700' },
        photoActionLabelDanger: { color: '#ffb4b4' },
        photoCloseBtn: {
          marginTop: tokens.space.md,
          alignItems: 'center',
          paddingVertical: tokens.space.sm,
        },
        photoCloseText: { color: colors.blue, fontWeight: '700' },
        row: { gap: 3 },
        label: { color: colors.muted, fontSize: 12 },
        value: { color: colors.text, fontSize: 16, fontWeight: '600' },
        input: {
          marginTop: 2,
          color: colors.text,
          fontSize: 16,
          fontWeight: '600',
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          paddingHorizontal: tokens.space.sm,
          paddingVertical: tokens.space.sm,
          backgroundColor: colors.bg,
        },
        editActionsRow: { marginTop: tokens.space.sm, flexDirection: 'row', gap: tokens.space.sm },
        saveBtn: {
          flex: 1,
          borderRadius: tokens.radii.md,
          backgroundColor: colors.blue,
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: tokens.space.md,
        },
        saveText: { color: '#fff', fontWeight: '800' },
        cancelBtn: {
          flex: 1,
          borderRadius: tokens.radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: tokens.space.md,
          backgroundColor: colors.card,
        },
        cancelText: { color: colors.text, fontWeight: '700' },
        logoutBtn: {
          marginTop: tokens.space.lg,
          backgroundColor: colors.red,
          borderRadius: tokens.radii.md,
          paddingVertical: tokens.space.md,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: tokens.space.sm,
        },
        logoutText: { color: '#fff', fontWeight: '800' },
        deleteBtn: {
          marginTop: tokens.space.sm,
          backgroundColor: '#5a1f1f',
          borderWidth: 1,
          borderColor: colors.red,
          borderRadius: tokens.radii.md,
          paddingVertical: tokens.space.md,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: tokens.space.sm,
        },
        deleteText: { color: '#ffb4b4', fontWeight: '700' },
        verifyBtn: {
          marginTop: tokens.space.lg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: tokens.space.sm,
          backgroundColor: '#14532d',
          borderRadius: tokens.radii.lg,
          paddingVertical: tokens.space.lg,
          borderWidth: 1,
          borderColor: '#166534',
        },
        verifyBtnText: { color: '#dcfce7', fontWeight: '800', fontSize: 15 },
        verifyModalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'center',
          padding: tokens.space.xl,
        },
        verifyModalCard: {
          backgroundColor: modalSurface(colors.card),
          borderRadius: tokens.radii.xxl,
          padding: tokens.space.lg,
          borderWidth: 1,
          borderColor: colors.border,
        },
        verifyModalTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
        verifyModalHint: { color: colors.muted, fontSize: 13, marginTop: tokens.space.sm, lineHeight: 18 },
        verifyModalLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', marginTop: tokens.space.lg },
        verifyModalInput: {
          marginTop: tokens.space.sm,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          padding: tokens.space.md,
          color: colors.text,
          backgroundColor: colors.bg,
          fontSize: 16,
        },
        verifyModalActions: { flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.xl },
        verifyModalCancel: {
          flex: 1,
          borderRadius: tokens.radii.lg,
          paddingVertical: 13,
          alignItems: 'center',
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        verifyModalCancelText: { color: colors.text, fontWeight: '800' },
        verifyModalSubmit: {
          flex: 1,
          borderRadius: tokens.radii.lg,
          paddingVertical: 13,
          alignItems: 'center',
          backgroundColor: colors.green,
        },
        verifyModalSubmitText: { color: '#fff', fontWeight: '900' },
        goalsModalActions: { flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.lg },
        verifiedBadge: {
          marginTop: tokens.space.sm,
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
          alignSelf: 'flex-start',
        },
        verifiedBadgeText: { color: '#166534', fontSize: 12, fontWeight: '700' },
        note: { color: colors.muted, marginTop: tokens.space.sm, fontSize: 12, lineHeight: 18 },
        heroCardAccent: { borderWidth: 2 },
        avatarRing: { padding: 3, borderRadius: 42, alignSelf: 'flex-start' },
        titleLine: {
          flexDirection: 'row',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: tokens.space.sm,
          marginTop: tokens.space.sm,
        },
        titleChip: {
          alignSelf: 'flex-start',
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bg,
        },
        titleChipText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
        titleChipTextOn: { color: colors.text },
        pulseCard: {
          marginTop: tokens.space.lg,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.lg,
          padding: tokens.space.lg,
          gap: tokens.space.sm,
        },
        pulseRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: tokens.space.sm,
        },
        pulseLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', flex: 1 },
        pulseValue: { color: colors.text, fontSize: 13, fontWeight: '800', textAlign: 'right', flex: 1 },
        pinnedShowcase: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: tokens.space.sm,
          marginTop: tokens.space.sm,
          alignItems: 'center',
        },
        pinnedMedalBtn: {
          padding: 3,
          borderRadius: 999,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
      }),
    [colors, isDark, tokens, softUi, modalBackdrop, modalSurface]
  );

  const [isEditMode, setIsEditMode] = useState(false);
  const [profileLayoutOrder, setProfileLayoutOrder] = useState<ProfileLayoutBlockId[]>([
    ...PROFILE_LAYOUT_DEFAULT_ORDER,
  ]);
  const [draftFullName, setDraftFullName] = useState('');
  const [draftBirthDate, setDraftBirthDate] = useState('');
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [photoPreviewOpen, setPhotoPreviewOpen] = useState(false);
  const [profileAvatarFabOpen, setProfileAvatarFabOpen] = useState(false);
  const [avatarFabAnchor, setAvatarFabAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const avatarFabMeasureRef = useRef<View>(null);
  const avatarLongPressHandledRef = useRef(false);
  const avatarFabScale = useRef(new Animated.Value(1)).current;
  const avatarFabBackdropOpac = useRef(new Animated.Value(0)).current;
  const avatarFabItemAnims = useRef([0, 1, 2, 3].map(() => new Animated.Value(0))).current;
  const [activityFilter, setActivityFilter] = useState<'all' | 'cash' | 'trade' | 'fx' | 'dividend'>('all');
  const [goalTargets, setGoalTargets] = useState<GoalTargets>(DEFAULT_GOAL_TARGETS);
  const [editGoalsOpen, setEditGoalsOpen] = useState(false);
  const [goalCapitalInput, setGoalCapitalInput] = useState(String(DEFAULT_GOAL_TARGETS.capitalRub));
  const [goalTopupInput, setGoalTopupInput] = useState(String(DEFAULT_GOAL_TARGETS.topupRub));
  const [goalRatingInput, setGoalRatingInput] = useState(String(DEFAULT_GOAL_TARGETS.ratingScore));
  const [goalTradesInput, setGoalTradesInput] = useState(String(DEFAULT_GOAL_TARGETS.tradesCount));
  const [passportSeries, setPassportSeries] = useState('');
  const [passportNumber, setPassportNumber] = useState('');
  const [visibleGoalIds, setVisibleGoalIds] = useState<string[]>(() => [...PROFILE_GOAL_IDS]);
  const [mainGoalId, setMainGoalId] = useState<string | null>(null);
  const [favoriteGoalIds, setFavoriteGoalIds] = useState<string[]>([]);
  const [archivedGoalIds, setArchivedGoalIds] = useState<string[]>([]);
  const [goalsTab, setGoalsTab] = useState<'all' | 'archive'>('all');
  const [goalsUiLoaded, setGoalsUiLoaded] = useState(false);
  const [goalsPickerOpen, setGoalsPickerOpen] = useState(false);
  const [goalActionMenuId, setGoalActionMenuId] = useState<string | null>(null);
  const [goalPreviewId, setGoalPreviewId] = useState<string | null>(null);
  const [createGoalOpen, setCreateGoalOpen] = useState(false);
  const [editingCustomGoalId, setEditingCustomGoalId] = useState<string | null>(null);
  /** Редактирование одной расчётной цели (параметры этой цели). */
  const [editMetricGoalId, setEditMetricGoalId] = useState<string | null>(null);
  const [draftSingleMetric, setDraftSingleMetric] = useState('');
  const [customGoals, setCustomGoals] = useState<UserCustomGoal[]>([]);
  const [draftGoalTitle, setDraftGoalTitle] = useState('');
  const [draftGoalDetail, setDraftGoalDetail] = useState('');
  const [draftGoalTarget, setDraftGoalTarget] = useState('100');
  const [draftGoalCurrent, setDraftGoalCurrent] = useState('0');
  const [draftGoalUnitIdx, setDraftGoalUnitIdx] = useState(0);

  const [profileTitleId, setProfileTitleId] = useState<string>('none');
  const [profileFrameId, setProfileFrameId] = useState<string>('default');
  const [profileCardFrameId, setProfileCardFrameId] = useState<string>('c_default');
  const [profileHeroBgId, setProfileHeroBgId] = useState<string>('h_default');
  const [heroTopLayout, setHeroTopLayout] = useState<{ width: number; height: number } | null>(null);
  const [cosmeticUnlockMap, setCosmeticUnlockMap] = useState<CosmeticUnlockMap>({});
  const [cosmeticPreview, setCosmeticPreview] = useState<
    | { kind: 'avatar'; frame: ProfileFrameDef }
    | { kind: 'card'; frame: ProfileCardFrameDef }
    | { kind: 'hero'; bg: ProfileHeroBackgroundDef }
    | null
  >(null);
  const [showAvatarFrameHint, setShowAvatarFrameHint] = useState(true);
  const [showCardFrameHint, setShowCardFrameHint] = useState(true);
  const [showHeroBgHint, setShowHeroBgHint] = useState(true);
  const { width: windowWidth } = useWindowDimensions();
  const [pinnedAchievementIds, setPinnedAchievementIds] = useState<string[]>([]);
  const [seenRanks, setSeenRanks] = useState<string[]>([]);
  const [seenRanksLoaded, setSeenRanksLoaded] = useState(false);
  const [rankCelebrationOpen, setRankCelebrationOpen] = useState(false);
  const [rankProgressionOpen, setRankProgressionOpen] = useState(false);
  const [yearReviewOpen, setYearReviewOpen] = useState(false);
  const [shareCardOpen, setShareCardOpen] = useState(false);
  const [pinnedAchievementDetail, setPinnedAchievementDetail] = useState<AchievementDef | null>(null);
  const [titlePickerOpen, setTitlePickerOpen] = useState(false);
  const [monthBaseline, setMonthBaseline] = useState<MonthBaselinePayload | null>(null);

  const stockTradesTotal = useMemo(() => transactions.filter((t) => isStockTransaction(t)).length, [transactions]);

  const activityStreakDays = useMemo(() => computeActivityStreak(transactions), [transactions]);

  const monthlyChallenge = useMemo(() => computeMonthlyChallengeProgress(transactions), [transactions]);

  const monthDelta = useMemo(() => {
    if (!monthBaseline) return null;
    if (monthBaseline.monthKey !== calendarMonthKey()) return null;
    const tradesInMonth = countStockTradesThisMonth(transactions);
    return {
      equity: portfolioInDisplay.totalEquity - monthBaseline.equity,
      score: userScore - monthBaseline.score,
      trades: tradesInMonth - monthBaseline.tradesInMonth,
    };
  }, [monthBaseline, portfolioInDisplay.totalEquity, userScore, transactions]);

  const earnedAchievementIds = useMemo(
    () => new Set(achievements.filter((a) => a.earned).map((a) => a.id)),
    [achievements]
  );

  const titleDisplay = useMemo(
    () => resolveTitleDisplay(profileTitleId, userScore, achievements),
    [profileTitleId, userScore, achievements]
  );

  const effectiveFrame = useMemo(
    () => resolveEffectiveFrame(profileFrameId, userScore, earnedAchievementIds),
    [profileFrameId, userScore, earnedAchievementIds]
  );

  const effectiveCardFrame = useMemo(
    () => resolveEffectiveCardFrame(profileCardFrameId, userScore, earnedAchievementIds),
    [profileCardFrameId, userScore, earnedAchievementIds]
  );

  const effectiveHeroBg = useMemo(
    () => resolveEffectiveHeroBackground(profileHeroBgId, userScore, earnedAchievementIds),
    [profileHeroBgId, userScore, earnedAchievementIds]
  );

  const avatarRingBgSize = useMemo(() => 72 + effectiveFrame.padding * 2, [effectiveFrame.padding]);

  const heroFg = useMemo(() => {
    if (effectiveHeroBg.heroTone === 'dark') {
      return {
        primary: '#FFFFFF',
        muted: 'rgba(255,255,255,0.78)',
        chipBorder: 'rgba(255,255,255,0.38)',
        titleMuted: 'rgba(255,255,255,0.9)',
        pinnedIcon: '#E0E7FF',
        pinnedText: 'rgba(255,255,255,0.92)',
        progressLabel: 'rgba(255,255,255,0.88)',
        progressValue: '#FFFFFF',
        verifyOk: '#86EFAC',
        verifyNo: '#FCA5A5',
      };
    }
    return {
      primary: colors.text,
      muted: colors.muted,
      chipBorder: colors.border,
      titleMuted: colors.text,
      pinnedIcon: colors.blue,
      pinnedText: colors.text,
      progressLabel: colors.muted,
      progressValue: colors.text,
      verifyOk: '#1a7f37',
      verifyNo: '#c62828',
    };
  }, [effectiveHeroBg.heroTone, colors.text, colors.muted, colors.border, colors.blue]);

  const pinnedAchievementItems = useMemo(() => {
    const map = new Map(achievements.map((a) => [a.id, a]));
    return pinnedAchievementIds
      .map((id) => map.get(id))
      .filter((x): x is (typeof achievements)[number] => x != null);
  }, [achievements, pinnedAchievementIds]);

  const yearReviewYear = new Date().getFullYear();
  const yearReviewData = useMemo(
    () => buildYearReview(transactions, yearReviewYear, usdRub ?? 90),
    [transactions, yearReviewYear, usdRub]
  );
  const profileMilestones = useMemo(
    () => buildProfileMilestones(transactions, portfolioInDisplay.totalEquity),
    [transactions, portfolioInDisplay.totalEquity]
  );
  const shareAchievementLine = useMemo(() => {
    if (pinnedAchievementItems.length > 0) return pinnedAchievementItems[0].title;
    const e = achievements.find((a) => a.earned);
    return e?.title ?? null;
  }, [pinnedAchievementItems, achievements]);

  const shareCardCapitalLabel = useMemo(
    () => formatMoney(portfolioInDisplay.totalEquity, portfolioDisplayCurrency),
    [portfolioDisplayCurrency, portfolioInDisplay.totalEquity]
  );

  const shareCardPinnedMedals = useMemo(
    () =>
      pinnedAchievementItems.map((a) => ({
        id: a.id,
        tier: a.tier,
        icon: a.icon,
        earned: a.earned,
      })),
    [pinnedAchievementItems]
  );

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const rawTitle = await AsyncStorage.getItem(PROFILE_TITLE_ID_KEY);
        const rawFrame = await AsyncStorage.getItem(PROFILE_FRAME_ID_KEY);
        const rawCardFrame = await AsyncStorage.getItem(PROFILE_CARD_FRAME_ID_KEY);
        const rawHeroBg = await AsyncStorage.getItem(PROFILE_HERO_BG_ID_KEY);
        const rawPins = await AsyncStorage.getItem(PROFILE_PINNED_ACHIEVEMENTS_KEY);
        const rawAvatarHintHidden = await AsyncStorage.getItem(PROFILE_HINT_AVATAR_FRAME_HIDDEN_KEY);
        const rawCardHintHidden = await AsyncStorage.getItem(PROFILE_HINT_CARD_FRAME_HIDDEN_KEY);
        const rawHeroHintHidden = await AsyncStorage.getItem(PROFILE_HINT_HERO_BG_HIDDEN_KEY);
        if (!mounted) return;
        if (rawTitle === 'none' || rawTitle === null) setProfileTitleId('none');
        else if (typeof rawTitle === 'string' && rawTitle) setProfileTitleId(rawTitle);
        if (typeof rawFrame === 'string' && rawFrame) setProfileFrameId(rawFrame);
        if (typeof rawCardFrame === 'string' && rawCardFrame) setProfileCardFrameId(rawCardFrame);
        if (typeof rawHeroBg === 'string' && rawHeroBg) setProfileHeroBgId(rawHeroBg);
        if (rawPins) {
          const parsed = JSON.parse(rawPins) as unknown;
          if (Array.isArray(parsed)) {
            setPinnedAchievementIds(
              parsed.filter((x): x is string => typeof x === 'string').slice(0, 4)
            );
          }
        }
        if (rawAvatarHintHidden === '1') setShowAvatarFrameHint(false);
        if (rawCardHintHidden === '1') setShowCardFrameHint(false);
        if (rawHeroHintHidden === '1') setShowHeroBgHint(false);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(PROFILE_SEEN_RANKS_KEY);
        if (!mounted) return;
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            setSeenRanks(parsed.filter((x): x is string => typeof x === 'string'));
          }
        } else {
          const idx = RANK_ORDER.indexOf(ratingLevel as (typeof RANK_ORDER)[number]);
          const initial =
            idx >= 0 ? RANK_ORDER.slice(0, idx + 1).map((x) => x) : ['E'];
          setSeenRanks(initial);
          await AsyncStorage.setItem(PROFILE_SEEN_RANKS_KEY, JSON.stringify(initial));
        }
      } catch {
        if (mounted) {
          const idx = RANK_ORDER.indexOf(ratingLevel as (typeof RANK_ORDER)[number]);
          const initial = idx >= 0 ? RANK_ORDER.slice(0, idx + 1).map((x) => x) : ['E'];
          setSeenRanks(initial);
        }
      } finally {
        if (mounted) setSeenRanksLoaded(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!seenRanksLoaded) return;
    if (seenRanks.includes(ratingLevel)) return;
    setRankCelebrationOpen(true);
  }, [ratingLevel, seenRanks, seenRanksLoaded]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const key = calendarMonthKey();
        const equity = portfolioInDisplay.totalEquity;
        const tradesInMonth = countStockTradesThisMonth(transactions);
        const raw = await AsyncStorage.getItem(PROFILE_MONTH_BASELINE_KEY);
        if (cancelled) return;
        if (!raw) {
          const payload: MonthBaselinePayload = {
            monthKey: key,
            equity,
            score: userScore,
            tradesInMonth,
          };
          await AsyncStorage.setItem(PROFILE_MONTH_BASELINE_KEY, JSON.stringify(payload));
          setMonthBaseline(payload);
          return;
        }
        const parsed = JSON.parse(raw) as MonthBaselinePayload;
        if (
          typeof parsed.monthKey !== 'string' ||
          typeof parsed.equity !== 'number' ||
          typeof parsed.score !== 'number' ||
          typeof parsed.tradesInMonth !== 'number'
        ) {
          const payload: MonthBaselinePayload = {
            monthKey: key,
            equity,
            score: userScore,
            tradesInMonth,
          };
          await AsyncStorage.setItem(PROFILE_MONTH_BASELINE_KEY, JSON.stringify(payload));
          setMonthBaseline(payload);
          return;
        }
        if (parsed.monthKey !== key) {
          const payload: MonthBaselinePayload = {
            monthKey: key,
            equity,
            score: userScore,
            tradesInMonth,
          };
          await AsyncStorage.setItem(PROFILE_MONTH_BASELINE_KEY, JSON.stringify(payload));
          setMonthBaseline(payload);
          return;
        }
        setMonthBaseline(parsed);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [portfolioInDisplay.totalEquity, userScore, transactions]);

  const dismissRankCelebration = () => {
    setRankCelebrationOpen(false);
    setSeenRanks((prev) => {
      const next = prev.includes(ratingLevel) ? prev : [...prev, ratingLevel];
      void AsyncStorage.setItem(PROFILE_SEEN_RANKS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const persistTitleId = (id: string) => {
    setProfileTitleId(id);
    void AsyncStorage.setItem(PROFILE_TITLE_ID_KEY, id).then(() => notifyProfileAppearanceChanged());
  };

  const persistFrameId = (id: string) => {
    setProfileFrameId(id);
    void AsyncStorage.setItem(PROFILE_FRAME_ID_KEY, id).then(() => notifyProfileAppearanceChanged());
  };

  const persistCardFrameId = (id: string) => {
    setProfileCardFrameId(id);
    void AsyncStorage.setItem(PROFILE_CARD_FRAME_ID_KEY, id).then(() => notifyProfileAppearanceChanged());
  };

  const persistHeroBackgroundId = (id: string) => {
    setProfileHeroBgId(id);
    void AsyncStorage.setItem(PROFILE_HERO_BG_ID_KEY, id).then(() => notifyProfileAppearanceChanged());
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const prev = await loadCosmeticUnlockMap();
      if (cancelled) return;
      const keys: string[] = [];
      for (const f of PROFILE_FRAMES) {
        if (isCosmeticUnlocked(f, userScore, earnedAchievementIds)) keys.push(`a:${f.id}`);
      }
      for (const f of PROFILE_CARD_FRAMES) {
        if (isCosmeticUnlocked(f, userScore, earnedAchievementIds)) keys.push(`c:${f.id}`);
      }
      for (const b of PROFILE_HERO_BACKGROUNDS) {
        if (isCosmeticUnlocked(b, userScore, earnedAchievementIds)) keys.push(`b:${b.id}`);
      }
      const { next, changed } = mergeNewUnlockDates(prev, keys);
      if (changed) await saveCosmeticUnlockMap(next);
      if (!cancelled) setCosmeticUnlockMap(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [userScore, earnedAchievementIds]);

  const togglePinAchievement = (id: string) => {
    const cap = getMaxPinnedMedalsForUserScore(userScore);
    setPinnedAchievementIds((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((x) => x !== id);
        void AsyncStorage.setItem(PROFILE_PINNED_ACHIEVEMENTS_KEY, JSON.stringify(next));
        return next;
      }
      if (cap <= 0) {
        Alert.alert(
          'Ранг C',
          'Закрепление медалей открывается с ранга C — наберите не менее 340 очков рейтинга.'
        );
        return prev;
      }
      if (prev.length >= cap) {
        Alert.alert(
          'Лимит',
          cap >= 4
            ? 'На профиле можно закрепить не более 4 медалей (максимум на ранге S+++).'
            : `На профиле можно закрепить не более ${cap} медалей при вашем ранге.`
        );
        return prev;
      }
      const next = [...prev, id];
      void AsyncStorage.setItem(PROFILE_PINNED_ACHIEVEMENTS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const copyProfileSummary = async () => {
    const titleLabel =
      profileTitleId !== 'none' && !titleDisplay.locked && titleDisplay.label !== 'не выбран'
        ? titleDisplay.label
        : '';
    const text = buildProfileExportSummary({
      fullName: profile?.fullName ?? '',
      email: profile?.email ?? '',
      ratingLevel,
      userScore,
      equity: portfolioInDisplay.totalEquity,
      tradesTotal: stockTradesTotal,
      verified: !!profile?.identityVerified,
      titleLabel,
      streak: activityStreakDays,
    });
    try {
      await Clipboard.setStringAsync(text);
      Alert.alert('Готово', 'Сводка профиля скопирована в буфер обмена.');
    } catch {
      Alert.alert('Ошибка', 'Не удалось скопировать текст.');
    }
  };

  const goalsAll = useMemo(() => {
    const base = buildProfileGoals({
      totalEquityRub: portfolioInDisplay.totalEquity,
      transactions,
      userScore,
      usdRub,
      targets: goalTargets,
    });
    const ext = buildExtendedMetricGoals({
      transactions,
      holdingsCount: holdings.length,
      openSavingsCount,
      userScore,
      totalEquityRub: portfolioInDisplay.totalEquity,
      usdRub,
    });
    const custom = customGoals.map(mapCustomGoalToProfile);
    return [...base, ...ext, ...custom];
  }, [
    portfolioInDisplay.totalEquity,
    transactions,
    userScore,
    usdRub,
    goalTargets,
    holdings.length,
    openSavingsCount,
    customGoals,
  ]);

  const goalById = useMemo(() => new Map(goalsAll.map((g) => [g.id, g])), [goalsAll]);

  const goalSortOrder = useMemo(() => buildGoalSortOrder(customGoals.map((c) => c.id)), [customGoals]);

  const goalsDisplayed = useMemo(() => {
    const visible = goalsAll.filter((g) => visibleGoalIds.includes(g.id) && !archivedGoalIds.includes(g.id));
    return sortProfileGoalsForDisplay(visible, mainGoalId, favoriteGoalIds, goalSortOrder);
  }, [goalsAll, visibleGoalIds, archivedGoalIds, mainGoalId, favoriteGoalIds, goalSortOrder]);

  const archivedGoals = useMemo(() => {
    const list = goalsAll.filter((g) => archivedGoalIds.includes(g.id) && visibleGoalIds.includes(g.id));
    return sortProfileGoalsForDisplay(list, null, [], goalSortOrder);
  }, [goalsAll, archivedGoalIds, visibleGoalIds, goalSortOrder]);

  const activities = useMemo(
    () => buildProfileActivities(transactions, 8, activityFilter),
    [transactions, activityFilter]
  );

  const goalOfMonth = useMemo(() => {
    if (mainGoalId) {
      const main = goalsDisplayed.find((x) => x.id === mainGoalId);
      if (main) return main;
    }
    const pending = goalsDisplayed
      .map((g) => ({ ...g, progress: Math.max(0, Math.min(1, g.current / Math.max(1, g.target))) }))
      .filter((g) => g.progress < 1)
      .sort((a, b) => b.progress - a.progress);
    return pending[0] ?? null;
  }, [goalsDisplayed, mainGoalId]);

  function Row({ label, value }: { label: string; value: string }) {
    return (
      <View style={styles.row}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{value}</Text>
      </View>
    );
  }

  const initials = profile?.fullName
    ? profile.fullName
        .split(' ')
        .map((x) => x[0])
        .filter(Boolean)
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : '👤';

  useEffect(() => {
    if (!profile) return;
    setDraftFullName(profile.fullName);
    setDraftBirthDate(profile.birthDate);
  }, [profile]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(PROFILE_GOALS_KEY);
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw) as Partial<GoalTargets>;
        const next: GoalTargets = {
          capitalRub:
            typeof parsed.capitalRub === 'number' && parsed.capitalRub > 0
              ? parsed.capitalRub
              : DEFAULT_GOAL_TARGETS.capitalRub,
          topupRub:
            typeof parsed.topupRub === 'number' && parsed.topupRub > 0
              ? parsed.topupRub
              : DEFAULT_GOAL_TARGETS.topupRub,
          ratingScore:
            typeof parsed.ratingScore === 'number' && parsed.ratingScore > 0
              ? parsed.ratingScore
              : DEFAULT_GOAL_TARGETS.ratingScore,
          tradesCount:
            typeof parsed.tradesCount === 'number' && parsed.tradesCount > 0
              ? parsed.tradesCount
              : DEFAULT_GOAL_TARGETS.tradesCount,
        };
        setGoalTargets(next);
      } catch {
        // ignore parse issues
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    setGoalCapitalInput(String(Math.round(goalTargets.capitalRub)));
    setGoalTopupInput(String(Math.round(goalTargets.topupRub)));
    setGoalRatingInput(String(Math.round(goalTargets.ratingScore)));
    setGoalTradesInput(String(Math.round(goalTargets.tradesCount)));
  }, [goalTargets]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      let loadedCustom: UserCustomGoal[] = [];
      try {
        const rawC = await AsyncStorage.getItem(PROFILE_CUSTOM_GOALS_KEY);
        if (rawC) {
          const parsed = JSON.parse(rawC) as unknown;
          if (Array.isArray(parsed)) {
            loadedCustom = parsed.filter(
              (x): x is UserCustomGoal =>
                !!x &&
                typeof x === 'object' &&
                typeof (x as UserCustomGoal).id === 'string' &&
                (x as UserCustomGoal).id.startsWith('custom_') &&
                typeof (x as UserCustomGoal).title === 'string'
            );
          }
        }
      } catch {
        // ignore
      }
      if (!mounted) return;
      setCustomGoals(loadedCustom);
      const validCustom = new Set(loadedCustom.map((c) => c.id));
      const validMetric = new Set<string>(METRIC_GOAL_IDS);

      try {
        const raw = await AsyncStorage.getItem(PROFILE_GOALS_UI_KEY);
        if (raw) {
          const p = JSON.parse(raw) as {
            visibleIds?: unknown;
            mainGoalId?: unknown;
            favoriteIds?: unknown;
            archivedIds?: unknown;
          };
          const okId = (id: string) => validMetric.has(id) || validCustom.has(id);
          let vis = Array.isArray(p.visibleIds)
            ? p.visibleIds.filter((x): x is string => typeof x === 'string' && okId(x))
            : [];
          if (vis.length === 0) vis = [...PROFILE_GOAL_IDS];
          setVisibleGoalIds(vis);
          setMainGoalId(typeof p.mainGoalId === 'string' && okId(p.mainGoalId) ? p.mainGoalId : null);
          setFavoriteGoalIds(
            Array.isArray(p.favoriteIds)
              ? p.favoriteIds.filter((x): x is string => typeof x === 'string' && okId(x))
              : []
          );
          setArchivedGoalIds(
            Array.isArray(p.archivedIds)
              ? p.archivedIds.filter((x): x is string => typeof x === 'string' && okId(x))
              : []
          );
        }
      } catch {
        // ignore
      } finally {
        if (mounted) setGoalsUiLoaded(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!goalsUiLoaded) return;
    void AsyncStorage.setItem(
      PROFILE_GOALS_UI_KEY,
      JSON.stringify({
        visibleIds: visibleGoalIds,
        mainGoalId,
        favoriteIds: favoriteGoalIds,
        archivedIds: archivedGoalIds,
      })
    );
  }, [visibleGoalIds, mainGoalId, favoriteGoalIds, archivedGoalIds, goalsUiLoaded]);

  useEffect(() => {
    if (!goalsUiLoaded) return;
    void AsyncStorage.setItem(PROFILE_CUSTOM_GOALS_KEY, JSON.stringify(customGoals));
  }, [customGoals, goalsUiLoaded]);

  useEffect(() => {
    if (!goalsUiLoaded) return;
    setFavoriteGoalIds((f) => {
      const next = f.filter((id) => visibleGoalIds.includes(id) && !archivedGoalIds.includes(id));
      return next.length === f.length ? f : next;
    });
    setMainGoalId((m) => (m && (!visibleGoalIds.includes(m) || archivedGoalIds.includes(m)) ? null : m));
  }, [visibleGoalIds, archivedGoalIds, goalsUiLoaded]);

  const dismissAvatarFabImmediate = useCallback(() => {
    avatarFabScale.setValue(1);
    avatarFabBackdropOpac.setValue(0);
    avatarFabItemAnims.forEach((a) => a.setValue(0));
    setProfileAvatarFabOpen(false);
    setAvatarFabAnchor(null);
  }, [avatarFabScale, avatarFabBackdropOpac, avatarFabItemAnims]);

  const closeProfileAvatarFab = useCallback(() => {
    Animated.parallel([
      Animated.timing(avatarFabBackdropOpac, { toValue: 0, duration: 180, useNativeDriver: true }),
      Animated.spring(avatarFabScale, { toValue: 1, friction: 6, useNativeDriver: true }),
      ...avatarFabItemAnims.map((a) => Animated.timing(a, { toValue: 0, duration: 140, useNativeDriver: true })),
    ]).start(({ finished }) => {
      if (finished) {
        setProfileAvatarFabOpen(false);
        setAvatarFabAnchor(null);
      }
    });
  }, [avatarFabBackdropOpac, avatarFabScale, avatarFabItemAnims]);

  const pickPhoto = async (opts?: { crop?: boolean }) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Нужны права', 'Разреши доступ к фото в настройках телефона.');
      return;
    }

    const crop = opts?.crop ?? false;
    dismissAvatarFabImmediate();

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: crop,
      ...(crop ? { aspect: [1, 1] as [number, number] } : {}),
      quality: 0.85,
    });

    if (result.canceled) return;

    const uri = result.assets?.[0]?.uri;
    if (!uri) return;

    const ext = uri.split('.').pop()?.split('?')[0] || 'jpg';
    const fsAny = FileSystem as any;
    const dir: string | undefined =
      fsAny.documentDirectory ||
      fsAny.cacheDirectory ||
      fsAny.default?.documentDirectory ||
      fsAny.default?.cacheDirectory;

    // Fallback: если нет доступного "корня" файловой системы, хотя бы сохраним выбранный uri.
    // Это не всегда переживает перезапуск, но позволит пользователю загрузить фото и продолжить работу.
    if (!dir) {
      await setProfilePhoto(uri);
      return;
    }

    const dest = `${dir}profile-photo.${ext}`;

    // На всякий случай очищаем целевой файл, чтобы copyAsync не упал
    try {
      await FileSystem.deleteAsync(dest, { idempotent: true });
    } catch {
      // ignore
    }

    await FileSystem.copyAsync({ from: uri, to: dest });
    await setProfilePhoto(dest);
  };

  const removePhoto = async () => {
    if (!profile?.photoUri) return;
    dismissAvatarFabImmediate();
    Alert.alert('Удалить фото', 'Фото профиля будет удалено.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () => void setProfilePhoto(undefined),
      },
    ]);
  };

  useEffect(() => {
    if (!profileAvatarFabOpen || !avatarFabAnchor) return;
    avatarFabBackdropOpac.setValue(0);
    avatarFabItemAnims.forEach((a) => a.setValue(0));
    avatarFabScale.setValue(1);
    Animated.parallel([
      Animated.timing(avatarFabBackdropOpac, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.spring(avatarFabScale, { toValue: 0.88, friction: 7, tension: 140, useNativeDriver: true }),
      Animated.stagger(
        52,
        avatarFabItemAnims.map((a) =>
          Animated.spring(a, { toValue: 1, friction: 8, tension: 120, useNativeDriver: true })
        )
      ),
    ]).start();
  }, [profileAvatarFabOpen, avatarFabAnchor, avatarFabBackdropOpac, avatarFabItemAnims, avatarFabScale]);

  const persistGoalTargets = async (next: GoalTargets) => {
    setGoalTargets(next);
    try {
      await AsyncStorage.setItem(PROFILE_GOALS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const saveGoalTargets = async () => {
    const cap = Number(goalCapitalInput.replace(/\s/g, '').replace(',', '.'));
    const top = Number(goalTopupInput.replace(/\s/g, '').replace(',', '.'));
    const rat = Number(goalRatingInput.replace(/\s/g, '').replace(',', '.'));
    const trd = Number(goalTradesInput.replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(cap) || cap <= 0) {
      Alert.alert('Цели', 'Цель по капиталу должна быть больше 0');
      return;
    }
    if (!Number.isFinite(top) || top <= 0) {
      Alert.alert('Цели', 'Цель по пополнениям должна быть больше 0');
      return;
    }
    if (!Number.isFinite(rat) || rat <= 0) {
      Alert.alert('Цели', 'Цель по рейтингу должна быть больше 0');
      return;
    }
    if (!Number.isFinite(trd) || trd <= 0) {
      Alert.alert('Цели', 'Цель по сделкам должна быть больше 0');
      return;
    }
    const next: GoalTargets = {
      capitalRub: Math.round(cap),
      topupRub: Math.round(top),
      ratingScore: Math.round(rat),
      tradesCount: Math.round(trd),
    };
    await persistGoalTargets(next);
    setEditGoalsOpen(false);
  };

  const saveSingleMetricGoalEdit = async () => {
    if (!editMetricGoalId || !isProfileGoalId(editMetricGoalId)) return;
    const raw = Number(draftSingleMetric.replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(raw) || raw <= 0) {
      Alert.alert('Цели', 'Укажите значение больше 0.');
      return;
    }
    const v = Math.round(raw);
    const next: GoalTargets = { ...goalTargets };
    if (editMetricGoalId === 'goal_capital') next.capitalRub = v;
    else if (editMetricGoalId === 'goal_topup') next.topupRub = v;
    else if (editMetricGoalId === 'goal_rating') next.ratingScore = v;
    else if (editMetricGoalId === 'goal_trades') next.tradesCount = v;
    await persistGoalTargets(next);
    setEditMetricGoalId(null);
  };

  const toggleGoalVisibleInPicker = (id: string) => {
    setVisibleGoalIds((prev) => {
      const on = prev.includes(id);
      if (on && prev.length <= 1) {
        Alert.alert('Цели', 'В блоке должна остаться хотя бы одна цель.');
        return prev;
      }
      if (on) return prev.filter((x) => x !== id);
      return [...prev, id];
    });
  };

  const toggleMainGoalQuick = (id: string) => {
    setMainGoalId((m) => (m === id ? null : id));
  };

  const toggleFavoriteFromMenu = (id: string) => {
    setFavoriteGoalIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setGoalActionMenuId(null);
  };

  const setMainFromMenu = (id: string) => {
    setMainGoalId((m) => (m === id ? null : id));
    setGoalActionMenuId(null);
  };

  const archiveGoalFromMenu = (id: string) => {
    const goal = goalById.get(id);
    if (!goal) return;
    const progress = Math.max(0, Math.min(1, goal.current / Math.max(1, goal.target)));
    if (progress < 1) {
      Alert.alert('Архив', 'В архив можно отправить только выполненную цель.');
      return;
    }
    setArchivedGoalIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setFavoriteGoalIds((prev) => prev.filter((x) => x !== id));
    setMainGoalId((m) => (m === id ? null : m));
    setGoalActionMenuId(null);
    setGoalsTab('archive');
  };

  const restoreGoalFromArchive = (id: string) => {
    setArchivedGoalIds((prev) => prev.filter((x) => x !== id));
    setGoalActionMenuId(null);
  };

  const removeGoalFromBlock = (id: string) => {
    if (id.startsWith('custom_')) {
      setCustomGoals((prev) => prev.filter((c) => c.id !== id));
    }
    setArchivedGoalIds((prev) => prev.filter((x) => x !== id));
    setVisibleGoalIds((prev) => {
      if (prev.length <= 1) {
        Alert.alert('Цели', 'Нельзя убрать все цели — оставьте хотя бы одну.');
        return prev;
      }
      return prev.filter((x) => x !== id);
    });
    setGoalActionMenuId(null);
  };

  const openCreateGoalModal = () => {
    setEditingCustomGoalId(null);
    setDraftGoalTitle('');
    setDraftGoalDetail('');
    setDraftGoalTarget('100');
    setDraftGoalCurrent('0');
    setDraftGoalUnitIdx(0);
    setCreateGoalOpen(true);
  };

  const openGoalPreview = (id: string) => {
    setGoalPreviewId(id);
  };

  const openEditFromMenu = (id: string) => {
    setGoalActionMenuId(null);
    if (id.startsWith('custom_')) {
      const c = customGoals.find((x) => x.id === id);
      if (c) {
        setEditingCustomGoalId(id);
        setDraftGoalTitle(c.title);
        setDraftGoalDetail(c.detail);
        setDraftGoalTarget(String(c.target));
        setDraftGoalCurrent(String(c.current));
        const ui = CUSTOM_GOAL_UNITS.indexOf(c.unit as (typeof CUSTOM_GOAL_UNITS)[number]);
        setDraftGoalUnitIdx(ui >= 0 ? ui : 0);
        setCreateGoalOpen(true);
      }
      return;
    }
    if (isProfileGoalId(id)) {
      if (id === 'goal_capital') setDraftSingleMetric(String(Math.round(goalTargets.capitalRub)));
      else if (id === 'goal_topup') setDraftSingleMetric(String(Math.round(goalTargets.topupRub)));
      else if (id === 'goal_rating') setDraftSingleMetric(String(Math.round(goalTargets.ratingScore)));
      else setDraftSingleMetric(String(Math.round(goalTargets.tradesCount)));
      setEditMetricGoalId(id);
      return;
    }
    setDraftSingleMetric('');
    setEditMetricGoalId(id);
  };

  const saveNewCustomGoal = () => {
    const title = draftGoalTitle.trim();
    if (!title) {
      Alert.alert('Цель', 'Введите название.');
      return;
    }
    const target = Number(draftGoalTarget.replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(target) || target <= 0) {
      Alert.alert('Цель', 'Укажите целевое значение больше 0.');
      return;
    }
    const curRaw = Number(draftGoalCurrent.replace(/\s/g, '').replace(',', '.'));
    const current = Number.isFinite(curRaw) && curRaw >= 0 ? curRaw : 0;
    const unit = CUSTOM_GOAL_UNITS[draftGoalUnitIdx] ?? '₽';

    if (editingCustomGoalId) {
      setCustomGoals((prev) =>
        prev.map((c) =>
          c.id === editingCustomGoalId
            ? { ...c, title, detail: draftGoalDetail.trim(), target, current, unit }
            : c
        )
      );
      setEditingCustomGoalId(null);
      setCreateGoalOpen(false);
      return;
    }

    const id = newCustomGoalId();
    const next: UserCustomGoal = {
      id,
      title,
      detail: draftGoalDetail.trim(),
      target,
      current,
      unit,
      createdAt: Date.now(),
    };
    setCustomGoals((prev) => [...prev, next]);
    setVisibleGoalIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setCreateGoalOpen(false);
  };

  const askLogout = () => {
    Alert.alert('Выйти из профиля', 'Сессия завершится, но локальные данные профиля останутся на устройстве.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Выйти', style: 'destructive', onPress: () => void logout() },
    ]);
  };

  const askDelete = () => {
    Alert.alert(
      'Удалить профиль и данные',
      'Будут удалены профиль, сессия и все локальные данные портфеля на этом устройстве. Действие необратимо.',
      [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Удалить', style: 'destructive', onPress: () => void deleteProfile() },
      ]
    );
  };

  const saveProfile = async () => {
    const res = await updateProfile({ fullName: draftFullName, birthDate: draftBirthDate });
    if (!res.ok) {
      Alert.alert('Не удалось сохранить', res.error);
      return;
    }
    setIsEditMode(false);
  };

  if (!profile) {
    return (
      <View style={styles.root}>
        <View style={styles.content}>
          <Text style={styles.title}>Профиль не найден</Text>
        </View>
      </View>
    );
  }

  const liveMetricEditGoal = editMetricGoalId ? goalsAll.find((g) => g.id === editMetricGoalId) : undefined;
  const hiddenProfileLayoutBlocks = PROFILE_LAYOUT_DEFAULT_ORDER.filter((id) => !profileLayoutOrder.includes(id));

  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(PROFILE_LAYOUT_ORDER_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as string[];
        if (!Array.isArray(parsed)) return;
        const filtered = parsed.filter((id): id is ProfileLayoutBlockId =>
          (PROFILE_LAYOUT_DEFAULT_ORDER as string[]).includes(id)
        );
        const normalized = [
          ...filtered,
          ...PROFILE_LAYOUT_DEFAULT_ORDER.filter((id) => !filtered.includes(id)),
        ];
        setProfileLayoutOrder(normalized);
      } catch {
        // ignore invalid saved layout
      }
    })();
  }, []);

  useEffect(() => {
    void AsyncStorage.setItem(PROFILE_LAYOUT_ORDER_KEY, JSON.stringify(profileLayoutOrder));
  }, [profileLayoutOrder]);

  useEffect(() => {
    void AsyncStorage.setItem(PROFILE_HINT_AVATAR_FRAME_HIDDEN_KEY, showAvatarFrameHint ? '0' : '1');
  }, [showAvatarFrameHint]);

  useEffect(() => {
    void AsyncStorage.setItem(PROFILE_HINT_CARD_FRAME_HIDDEN_KEY, showCardFrameHint ? '0' : '1');
  }, [showCardFrameHint]);

  useEffect(() => {
    void AsyncStorage.setItem(PROFILE_HINT_HERO_BG_HIDDEN_KEY, showHeroBgHint ? '0' : '1');
  }, [showHeroBgHint]);

  const hideProfileLayoutBlock = (id: ProfileLayoutBlockId) => {
    setProfileLayoutOrder((prev) => prev.filter((x) => x !== id));
  };
  const showProfileLayoutBlock = (id: ProfileLayoutBlockId) => {
    setProfileLayoutOrder((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const scrollBottomPad = insets.bottom + FLOATING_TAB_BAR_EXTRA_PAD + tokens.space.lg;

  const renderProfileLayoutBlock = (blockId: ProfileLayoutBlockId): React.ReactNode => {
    if (blockId === 'quick_links') {
      return (
        <View style={styles.pulseCard}>
          <Text style={[styles.sectionTitle, { marginTop: 0 }]}>Быстрые ссылки</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickProfileScroll}>
            <Pressable style={styles.quickProfileChip} onPress={() => navigation.navigate('PortfolioHealth')} accessibilityRole="button">
              <Ionicons name="heart-outline" size={16} color={colors.blue} />
              <Text style={styles.quickProfileChipText}>Здоровье портфеля</Text>
            </Pressable>
            <Pressable style={styles.quickProfileChip} onPress={() => navigation.navigate('Analytics')} accessibilityRole="button">
              <Ionicons name="bar-chart-outline" size={16} color={colors.blue} />
              <Text style={styles.quickProfileChipText}>Аналитика</Text>
            </Pressable>
            <Pressable style={styles.quickProfileChip} onPress={() => navigation.navigate('Journal')} accessibilityRole="button">
              <Ionicons name="book-outline" size={16} color={colors.blue} />
              <Text style={styles.quickProfileChipText}>Ежедневник</Text>
            </Pressable>
            <Pressable style={styles.quickProfileChip} onPress={() => navigation.navigate('Settings')} accessibilityRole="button">
              <Ionicons name="options-outline" size={16} color={colors.blue} />
              <Text style={styles.quickProfileChipText}>Цели и лимиты</Text>
            </Pressable>
          </ScrollView>
          {savingsGoalRub != null || dailyLimitRub != null ? (
            <Text style={[styles.prefsHintLine, { marginTop: tokens.space.sm }]}>
              {savingsGoalRub != null ? `Цель накоплений: ${savingsGoalRub.toLocaleString('ru-RU')} ₽` : ''}
              {savingsGoalRub != null && dailyLimitRub != null ? ' · ' : ''}
              {dailyLimitRub != null ? `Лимит трат в день: ${dailyLimitRub.toLocaleString('ru-RU')} ₽` : ''}
            </Text>
          ) : null}
        </View>
      );
    }
    if (blockId === 'profile_pulse') {
      return (
        <View style={styles.pulseCard}>
          <Text style={[styles.sectionTitle, { marginTop: 0 }]}>Пульс профиля</Text>
          <View style={styles.pulseRow}>
            <Text style={styles.pulseLabel}>Серия активности</Text>
            <Text style={styles.pulseValue}>{activityStreakDays} дн.</Text>
          </View>
          <View style={styles.pulseRow}>
            <Text style={styles.pulseLabel}>Челлендж месяца (сделки)</Text>
            <Text style={styles.pulseValue}>
              {monthlyChallenge.trades} / {MONTHLY_TRADE_CHALLENGE_TARGET}
            </Text>
          </View>
          <View style={[styles.goalProgressTrack, { marginTop: 4 }]}>
            <View
              style={[
                styles.goalProgressFill,
                { width: `${Math.round(monthlyChallenge.tradeProgress * 100)}%`, backgroundColor: colors.blue },
              ]}
            />
          </View>
          {monthDelta ? (
            <>
              <Text style={[styles.note, { marginTop: 6 }]}>С начала месяца (от первого открытия профиля в этом месяце)</Text>
              <View style={styles.pulseRow}>
                <Text style={styles.pulseLabel}>Капитал</Text>
                <Text style={[styles.pulseValue, monthDelta.equity >= 0 ? { color: colors.green } : { color: colors.red }]}>
                  {monthDelta.equity >= 0 ? '+' : ''}
                  {Math.round(monthDelta.equity).toLocaleString('ru-RU')} ₽
                </Text>
              </View>
              <View style={styles.pulseRow}>
                <Text style={styles.pulseLabel}>Очки рейтинга</Text>
                <Text style={[styles.pulseValue, monthDelta.score >= 0 ? { color: colors.green } : { color: colors.red }]}>
                  {monthDelta.score >= 0 ? '+' : ''}
                  {monthDelta.score.toLocaleString('ru-RU')}
                </Text>
              </View>
              <View style={styles.pulseRow}>
                <Text style={styles.pulseLabel}>Сделки в месяце</Text>
                <Text style={[styles.pulseValue, monthDelta.trades >= 0 ? { color: colors.green } : { color: colors.red }]}>
                  {monthDelta.trades >= 0 ? '+' : ''}
                  {monthDelta.trades}
                </Text>
              </View>
            </>
          ) : null}
        </View>
      );
    }
    if (blockId === 'milestones') return <ProfileMilestonesSection milestones={profileMilestones} />;
    if (blockId === 'year_review') {
      return (
        <View style={styles.card}>
          <Text style={[styles.sectionTitle, { marginTop: 0 }]}>Обзор года и карточка</Text>
          <Text style={styles.note}>
            Итоги {yearReviewYear} по сделкам на этом устройстве и карточка для соцсетей: несколько стилей оформления, фото,
            ФИО, медали, ранг и по желанию капитал.
          </Text>
          <View style={styles.profileInsightRow}>
            <TouchableOpacity style={styles.profileInsightBtn} activeOpacity={0.75} onPress={() => setYearReviewOpen(true)}>
              <Text style={styles.profileInsightBtnText}>Итоги {yearReviewYear}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.profileInsightBtn} activeOpacity={0.75} onPress={() => setShareCardOpen(true)}>
              <Text style={styles.profileInsightBtnText}>Карточка</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    if (blockId === 'achievements') {
      return (
        <ProfileAchievementsSection
          items={achievements}
          pinnedAchievementIds={pinnedAchievementIds}
          onTogglePinAchievement={togglePinAchievement}
          maxPinned={maxPinnedMedals}
        />
      );
    }
    if (blockId === 'goals') {
      return (
        <>
          <View style={styles.sectionHeadRow}>
            <Text style={styles.sectionTitle}>Цели</Text>
            <View style={styles.goalsSectionActions}>
              <Pressable style={styles.goalIconBtn} onPress={() => setGoalsPickerOpen(true)} accessibilityLabel="Каталог целей">
                <Ionicons name="search-outline" size={19} color={colors.text} />
              </Pressable>
              <Pressable style={styles.goalIconBtn} onPress={openCreateGoalModal} accessibilityLabel="Создать цель">
                <Ionicons name="add" size={22} color={colors.text} />
              </Pressable>
            </View>
          </View>
          <View style={styles.card}>
            <Text style={styles.note}>Личные ориентиры для роста портфеля и дисциплины.</Text>
            <View style={styles.goalBlockTabs}>
              <Pressable style={[styles.goalBlockTab, goalsTab === 'all' && styles.goalBlockTabOn]} onPress={() => setGoalsTab('all')}>
                <Text style={[styles.goalBlockTabText, goalsTab === 'all' && styles.goalBlockTabTextOn]}>Все</Text>
              </Pressable>
              <Pressable style={[styles.goalBlockTab, goalsTab === 'archive' && styles.goalBlockTabOn]} onPress={() => setGoalsTab('archive')}>
                <Text style={[styles.goalBlockTabText, goalsTab === 'archive' && styles.goalBlockTabTextOn]}>Архив</Text>
              </Pressable>
            </View>
            {goalsTab === 'all' ? (
              goalsDisplayed.length === 0 ? (
                <Text style={styles.note}>Нет целей в блоке — нажмите иконку лупы и отметьте, что показывать.</Text>
              ) : (
                <View style={styles.goalsGrid}>
                  {goalsDisplayed.map((g) => {
                    const p = Math.max(0, Math.min(1, g.current / Math.max(1, g.target)));
                    const valCurrent = Math.round(Math.min(g.current, g.target));
                    const isMain = mainGoalId === g.id;
                    return (
                      <Pressable key={g.id} style={[styles.goalCard, isMain && styles.goalCardMain]} onPress={() => openGoalPreview(g.id)} onLongPress={() => setGoalActionMenuId(g.id)} delayLongPress={420}>
                        <Pressable style={styles.goalStarCorner} onPress={() => toggleMainGoalQuick(g.id)} hitSlop={10}>
                          <Ionicons name={isMain ? 'star' : 'star-outline'} size={20} color={isMain ? colors.green : colors.muted} />
                        </Pressable>
                        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 4, paddingRight: 28 }}>
                          {favoriteGoalIds.includes(g.id) ? <Ionicons name="heart" size={14} color={colors.red} style={{ marginTop: 2 }} /> : null}
                          <Text style={[styles.goalTitle, { flex: 1 }]} numberOfLines={3}>{g.title}</Text>
                        </View>
                        <View style={styles.goalProgressTrack}><View style={[styles.goalProgressFill, { width: `${Math.max(6, Math.round(p * 100))}%` }]} /></View>
                        <Text style={styles.goalMeta}>{valCurrent.toLocaleString('ru-RU')} / {Math.round(g.target).toLocaleString('ru-RU')} {g.unit}</Text>
                        <Text style={styles.goalHint}>{g.hint}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )
            ) : archivedGoals.length === 0 ? (
              <Text style={styles.note}>В архиве пока пусто. Удерживайте выполненную цель во вкладке «Все» и выберите «В архив».</Text>
            ) : (
              <View style={styles.goalsGrid}>
                {archivedGoals.map((g) => {
                  const p = Math.max(0, Math.min(1, g.current / Math.max(1, g.target)));
                  const valCurrent = Math.round(Math.min(g.current, g.target));
                  return (
                    <Pressable key={g.id} style={[styles.goalCard, { opacity: 0.95 }]} onPress={() => openGoalPreview(g.id)} onLongPress={() => setGoalActionMenuId(g.id)} delayLongPress={420}>
                      <Text style={[styles.goalTitle, { flex: 1 }]} numberOfLines={3}>{g.title}</Text>
                      <View style={styles.goalProgressTrack}><View style={[styles.goalProgressFill, { width: `${Math.max(6, Math.round(p * 100))}%` }]} /></View>
                      <Text style={styles.goalMeta}>{valCurrent.toLocaleString('ru-RU')} / {Math.round(g.target).toLocaleString('ru-RU')} {g.unit} · Выполнена</Text>
                      <Text style={[styles.goalHint, { color: colors.muted }]}>В архиве · удерживайте для меню</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        </>
      );
    }
    return (
      <View style={styles.activityCard}>
        <Text style={styles.sectionTitle}>Последняя активность</Text>
        <View style={styles.filterRow}>
          {(
            [
              ['all', 'Все'],
              ['trade', 'Сделки'],
              ['cash', 'Деньги'],
              ['fx', 'FX'],
              ['dividend', 'Дивиденды'],
            ] as const
          ).map(([k, label]) => {
            const on = activityFilter === k;
            return (
              <Pressable key={k} style={[styles.filterChip, on && styles.filterChipOn]} onPress={() => setActivityFilter(k)}>
                <Text style={[styles.filterChipText, on && styles.filterChipTextOn]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        {activities.length === 0 ? (
          <Text style={styles.note}>Пока нет событий. Сделайте первую операцию, и здесь появится история.</Text>
        ) : (
          activities.map((a, idx) => (
            <View key={a.id} style={[styles.activityRow, idx === 0 && styles.activityFirst]}>
              <View style={styles.activityIcon}>
                <Ionicons name={a.icon as never} size={16} color={colors.blue} />
              </View>
              <View style={styles.activityText}>
                <Text style={styles.activityTitle} numberOfLines={1}>{a.title}</Text>
                <Text style={styles.activitySub} numberOfLines={1}>{a.subtitle}</Text>
              </View>
              <Text style={styles.activityAt}>{a.at}</Text>
            </View>
          ))
        )}
      </View>
    );
  };

  const profileLayoutBlockLabel = (id: ProfileLayoutBlockId): string =>
    id === 'quick_links'
      ? 'Быстрые ссылки'
      : id === 'profile_pulse'
        ? 'Пульс профиля'
        : id === 'milestones'
          ? 'Этапы'
          : id === 'year_review'
            ? 'Обзор года и карточка'
            : id === 'achievements'
              ? 'Достижения'
              : id === 'goals'
                ? 'Цели'
                : 'Последняя активность';

  const renderProfileLayoutEditItem = ({
    item,
    drag,
    isActive,
  }: RenderItemParams<ProfileLayoutBlockId>) => (
    <ScaleDecorator activeScale={1.02}>
      <ShadowDecorator>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: 10,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: isActive ? colors.blue : colors.border,
            backgroundColor: colors.surfaceMuted,
            marginBottom: 8,
          }}
        >
          <Pressable onLongPress={drag} delayLongPress={320} hitSlop={8} style={{ padding: 4 }}>
            <Ionicons name="reorder-three-outline" size={20} color={isActive ? colors.blue : colors.muted} />
          </Pressable>
          <Text style={{ flex: 1, color: colors.text, fontWeight: '700', fontSize: 14 }}>
            {profileLayoutBlockLabel(item)}
          </Text>
          <Pressable onPress={() => hideProfileLayoutBlock(item)} hitSlop={8} style={{ padding: 4 }}>
            <Ionicons name="eye-off-outline" size={18} color={colors.muted} />
          </Pressable>
        </View>
      </ShadowDecorator>
    </ScaleDecorator>
  );

  return (
    <View style={styles.root}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingBottom: scrollBottomPad }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
      >
        <View style={[styles.topRow, { justifyContent: 'flex-end' }]}>
          <View style={styles.topActions}>
            <Pressable style={styles.topIconBtn} onPress={() => void copyProfileSummary()} accessibilityLabel="Скопировать сводку">
              <Ionicons name="copy-outline" size={19} color={colors.text} />
            </Pressable>
            <Pressable style={styles.topIconBtn} onPress={() => setIsEditMode((v) => !v)}>
              <Ionicons name={isEditMode ? 'checkmark-outline' : 'pencil-outline'} size={19} color={colors.text} />
            </Pressable>
            <Pressable style={styles.topIconBtn} onPress={() => navigation.navigate('Settings')}>
              <Ionicons name="settings-outline" size={19} color={colors.text} />
            </Pressable>
          </View>
        </View>

        <View
          style={[
            styles.heroCard,
            {
              borderColor: effectiveCardFrame.borderColor ?? colors.border,
              borderWidth: effectiveCardFrame.borderWidth,
              borderRadius: effectiveCardFrame.borderRadius,
              padding: 0,
              overflow: 'hidden',
              backgroundColor: colors.card,
            },
            effectiveCardFrame.shadowColor != null && {
              shadowColor: effectiveCardFrame.shadowColor,
              shadowOpacity: effectiveCardFrame.shadowOpacity,
              shadowRadius: effectiveCardFrame.shadowRadius,
              shadowOffset: { width: 0, height: 0 },
              elevation: effectiveCardFrame.elevation,
            },
            userScore >= 520 &&
              effectiveCardFrame.id === 'c_default' && [
                styles.heroCardAccent,
                {
                  borderColor: rankVisual.border,
                  shadowColor: rankVisual.glow,
                  shadowOpacity: 0.25,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 0 },
                  elevation: 4,
                },
              ],
          ]}
        >
          <View
            style={{ position: 'relative', overflow: 'hidden' }}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              setHeroTopLayout({ width, height });
            }}
          >
            {heroTopLayout && effectiveHeroBg.id !== 'h_default' ? (
              <ProfileHeroBackgroundLayer width={heroTopLayout.width} height={heroTopLayout.height} def={effectiveHeroBg} />
            ) : null}
            <View style={{ padding: 14, paddingBottom: 10, zIndex: 1, position: 'relative' }}>
          <View style={styles.heroTop}>
            <View
              ref={avatarFabMeasureRef}
              collapsable={false}
              style={[
                styles.avatarRing,
                {
                  overflow: 'hidden',
                  position: 'relative',
                  borderColor: effectiveFrame.borderColor,
                  borderWidth: effectiveFrame.borderWidth,
                  padding: effectiveFrame.padding,
                  borderRadius: effectiveFrame.borderRadius,
                },
              ]}
            >
              {effectiveHeroBg.id !== 'h_default' ? (
                <View style={{ position: 'absolute', top: 0, left: 0, width: avatarRingBgSize, height: avatarRingBgSize }}>
                  <ProfileHeroBackgroundLayer
                    width={avatarRingBgSize}
                    height={avatarRingBgSize}
                    def={effectiveHeroBg}
                  />
                </View>
              ) : null}
              <Animated.View style={{ transform: [{ scale: avatarFabScale }] }}>
                <Pressable
                  style={styles.avatarPress}
                  onPress={() => {
                    if (avatarLongPressHandledRef.current) {
                      avatarLongPressHandledRef.current = false;
                      return;
                    }
                    if (profile.photoUri) setPhotoPreviewOpen(true);
                    else void pickPhoto({ crop: false });
                  }}
                  onLongPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    avatarLongPressHandledRef.current = true;
                    avatarFabMeasureRef.current?.measureInWindow((x, y, width, height) => {
                      setAvatarFabAnchor({ x, y, w: width, h: height });
                      setProfileAvatarFabOpen(true);
                    });
                  }}
                  delayLongPress={380}
                  accessibilityRole="button"
                  accessibilityLabel="Фото профиля"
                  accessibilityHint="Долгое нажатие — действия с фотографией"
                >
                  <View style={styles.avatarLarge}>
                    {profile.photoUri ? (
                      <Image source={{ uri: profile.photoUri }} style={styles.avatarLargeImage} resizeMode="cover" />
                    ) : initials ? (
                      <Text style={styles.avatarLargeText}>{initials}</Text>
                    ) : (
                      <Ionicons name="person-outline" size={34} color="#fff" />
                    )}
                  </View>
                </Pressable>
              </Animated.View>
            </View>
            <View style={styles.heroIdentity}>
              <View style={styles.heroNameRow}>
                <Animated.Text
                  style={[
                    styles.heroName,
                    !hasGoldName && { color: heroFg.primary },
                    hasGoldName && {
                      color: '#E7BE4E',
                      textShadowColor: hasHighGlow ? rankVisual.glow : '#F7E08C',
                      textShadowOffset: { width: 0, height: 0 },
                      textShadowRadius: hasHighGlow ? 12 : 6,
                    },
                    hasGoldName && { transform: [{ scale: pulse }] },
                  ]}
                >
                  {profile.fullName}
                </Animated.Text>
                {profile.identityVerified ? (
                  <Ionicons name="checkmark-circle" size={22} color={heroFg.verifyOk} />
                ) : (
                  <Ionicons name="close-circle" size={22} color={heroFg.verifyNo} />
                )}
              </View>
              <Text style={[styles.heroEmail, { color: heroFg.muted }]}>{profile.email}</Text>
              <View style={styles.titleLine}>
                <Pressable
                  style={[
                    styles.titleChip,
                    effectiveHeroBg.heroTone === 'dark' && {
                      borderColor: heroFg.chipBorder,
                      backgroundColor: 'rgba(255,255,255,0.1)',
                    },
                  ]}
                  onPress={() => setTitlePickerOpen(true)}
                >
                  <Text style={[styles.titleChipText, { color: heroFg.primary }]}>
                    Титул:{' '}
                    {titleDisplay.useGoldPulse ? (
                      <Animated.Text
                        style={[
                          styles.titleChipTextOn,
                          {
                            color: '#E7BE4E',
                            textShadowColor: rankVisual.glow,
                            textShadowOffset: { width: 0, height: 0 },
                            textShadowRadius: 10,
                            transform: [{ scale: pulse }],
                          },
                        ]}
                      >
                        {titleDisplay.label === 'не выбран'
                          ? 'не выбран'
                          : titleDisplay.locked
                            ? `${titleDisplay.label} (закрыт)`
                            : titleDisplay.label}
                      </Animated.Text>
                    ) : (
                      <Text style={[styles.titleChipTextOn, { color: heroFg.titleMuted }]}>
                        {titleDisplay.label === 'не выбран'
                          ? 'не выбран'
                          : titleDisplay.locked
                            ? `${titleDisplay.label} (закрыт)`
                            : titleDisplay.label}
                      </Text>
                    )}
                  </Text>
                </Pressable>
              </View>
              <Pressable
                onPress={() => setRankProgressionOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Прогрессия рангов, подробнее"
              >
                <Animated.View
                  style={[
                    styles.ratingPill,
                    {
                      backgroundColor: rankVisual.bg,
                      borderColor: rankVisual.border,
                      shadowColor: hasHighGlow ? rankVisual.glow : rankVisual.border,
                      shadowOpacity: hasHighGlow ? 0.45 : 0.2,
                      shadowRadius: hasHighGlow ? 10 : 4,
                      shadowOffset: { width: 0, height: 0 },
                      elevation: hasHighGlow ? 10 : 3,
                    },
                    hasGoldName && { transform: [{ scale: pulse }] },
                  ]}
                >
                  <Ionicons name="star" size={12} color={rankVisual.icon} />
                  <Text style={[styles.ratingText, { color: rankVisual.text }]}>{ratingText}</Text>
                </Animated.View>
              </Pressable>
            </View>
          </View>

          {pinnedAchievementItems.length > 0 ? (
            <View style={styles.pinnedShowcase}>
              {pinnedAchievementItems.map((a) => (
                <Pressable
                  key={a.id}
                  style={styles.pinnedMedalBtn}
                  onPress={() => setPinnedAchievementDetail(a)}
                  accessibilityRole="button"
                  accessibilityLabel={a.title}
                >
                  <MedalVisual id={a.id} tier={a.tier} icon={a.icon} earned={a.earned} size={40} />
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.progressWrap}>
            <View style={styles.progressMeta}>
              <Text style={[styles.progressLabel, { color: heroFg.progressLabel }]}>
                {nextRank.label === 'MAX' ? 'Максимальный ранг достигнут' : `До ранга ${nextRank.label}`}
              </Text>
              <Text style={[styles.progressValue, { color: heroFg.progressValue }]}>
                {nextRank.label === 'MAX' ? 'Готово' : `${nextRank.left.toLocaleString('ru-RU')} очков`}
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.max(6, Math.min(100, nextRank.progress * 100))}%`, backgroundColor: rankVisual.progress },
                ]}
              />
            </View>
          </View>

            </View>
          </View>
          <View style={{ paddingHorizontal: 14, paddingBottom: 14, paddingTop: 4, backgroundColor: colors.card }}>
          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Капитал</Text>
              <Text style={styles.statValue}>{portfolioInDisplay.totalEquity.toLocaleString('ru-RU')}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Сделок</Text>
              <Text style={styles.statValue}>{transactions.length}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Позиции</Text>
              <Text style={styles.statValue}>{holdings.length}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Накопления</Text>
              <Text style={styles.statValue}>{openSavingsCount}</Text>
            </View>
          </View>

          {goalOfMonth ? (
            <View style={styles.goalMonthCard}>
              <Text style={styles.goalMonthTitle}>
                {mainGoalId === goalOfMonth.id ? 'Главная цель' : 'Цель месяца'}: {goalOfMonth.title}
              </Text>
              <Text style={styles.goalMonthHint}>
                Прогресс {Math.round((goalOfMonth.current / Math.max(1, goalOfMonth.target)) * 100)}% •{' '}
                {Math.round(Math.min(goalOfMonth.current, goalOfMonth.target)).toLocaleString('ru-RU')} /{' '}
                {Math.round(goalOfMonth.target).toLocaleString('ru-RU')} {goalOfMonth.unit}
              </Text>
            </View>
          ) : null}

          {isEditMode ? (
            <View style={{ marginTop: 12 }}>
              <Text style={[styles.sectionTitle, { marginTop: 0 }]}>Рамка аватара</Text>
              {showAvatarFrameHint ? (
                <View
                  style={{
                    marginBottom: 8,
                    borderRadius: 10,
                    padding: 10,
                    backgroundColor: colors.surfaceMuted,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                  }}
                >
                  <Pressable style={{ position: 'absolute', right: 6, top: 6, padding: 4 }} onPress={() => setShowAvatarFrameHint(false)}>
                    <Ionicons name="close" size={16} color={colors.muted} />
                  </Pressable>
                  <Text style={[styles.note, { paddingRight: 20 }]}>
                    Подсказка: короткое нажатие применяет оформление, удержание открывает превью с условиями.
                  </Text>
                </View>
              ) : null}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                decelerationRate="fast"
                snapToInterval={Math.min(windowWidth - 48, 200)}
                snapToAlignment="center"
                contentContainerStyle={{ paddingVertical: 8, paddingHorizontal: 4, gap: 12 }}
              >
                {PROFILE_FRAMES.map((frame) => {
                  const unlocked = isCosmeticUnlocked(frame, userScore, earnedAchievementIds);
                  const selected = profileFrameId === frame.id;
                  const unlockAt = cosmeticUnlockMap[`a:${frame.id}`];
                  return (
                    <Pressable
                      key={frame.id}
                      delayLongPress={380}
                      onLongPress={() => setCosmeticPreview({ kind: 'avatar', frame })}
                      onPress={() => {
                        if (!unlocked) {
                          Alert.alert(
                            frame.label,
                            'Выполните условие: разблокируйте достижение или наберите достаточно очков рейтинга.'
                          );
                          return;
                        }
                        persistFrameId(frame.id);
                      }}
                      style={{ alignItems: 'center', width: Math.min(windowWidth - 48, 200) }}
                    >
                      <View style={{ position: 'relative' }}>
                        <View
                          style={{
                            padding: frame.padding,
                            borderRadius: frame.borderRadius,
                            borderWidth: frame.borderWidth,
                            borderColor: frame.borderColor,
                            backgroundColor: colors.bg,
                          }}
                        >
                          <View
                            style={{
                              width: 56,
                              height: 56,
                              borderRadius: 28,
                              backgroundColor: colors.blue,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Ionicons name="person" size={28} color="#fff" />
                          </View>
                        </View>
                        {!unlocked ? (
                          <View
                            style={{
                              position: 'absolute',
                              top: -4,
                              right: -4,
                              width: 22,
                              height: 22,
                              borderRadius: 11,
                              backgroundColor: colors.card,
                              borderWidth: 1,
                              borderColor: colors.border,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Ionicons name="lock-closed" size={12} color={colors.muted} />
                          </View>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.titleChipText,
                          { marginTop: 6, textAlign: 'center', fontWeight: '800' },
                          selected && { color: colors.green },
                        ]}
                        numberOfLines={2}
                      >
                        {frame.label}
                      </Text>
                      {unlocked && selected ? (
                        <Ionicons name="checkmark-circle" size={16} color={colors.green} style={{ marginTop: 4 }} />
                      ) : unlocked && unlockAt ? (
                        <Text style={[styles.note, { marginTop: 4, fontSize: 10 }]} numberOfLines={1}>
                          {formatUnlockDate(unlockAt)}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={[styles.sectionTitle, { marginTop: 18 }]}>Рамка карточки профиля</Text>
              {showCardFrameHint ? (
                <View
                  style={{
                    marginBottom: 8,
                    borderRadius: 10,
                    padding: 10,
                    backgroundColor: colors.surfaceMuted,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                  }}
                >
                  <Pressable style={{ position: 'absolute', right: 6, top: 6, padding: 4 }} onPress={() => setShowCardFrameHint(false)}>
                    <Ionicons name="close" size={16} color={colors.muted} />
                  </Pressable>
                  <Text style={[styles.note, { paddingRight: 20 }]}>
                    Подсказка: эта рамка меняет внешний вид карточки профиля; удержание откроет подробное превью.
                  </Text>
                </View>
              ) : null}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                decelerationRate="fast"
                snapToInterval={Math.min(windowWidth - 48, 200)}
                snapToAlignment="center"
                contentContainerStyle={{ paddingVertical: 8, paddingHorizontal: 4, gap: 12 }}
              >
                {PROFILE_CARD_FRAMES.map((frame) => {
                  const unlocked = isCosmeticUnlocked(frame, userScore, earnedAchievementIds);
                  const selected = profileCardFrameId === frame.id;
                  const unlockAt = cosmeticUnlockMap[`c:${frame.id}`];
                  return (
                    <Pressable
                      key={frame.id}
                      delayLongPress={380}
                      onLongPress={() => setCosmeticPreview({ kind: 'card', frame })}
                      onPress={() => {
                        if (!unlocked) {
                          Alert.alert(
                            frame.label,
                            'Выполните условие: разблокируйте достижение или наберите достаточно очков рейтинга.'
                          );
                          return;
                        }
                        persistCardFrameId(frame.id);
                      }}
                      style={{ alignItems: 'center', width: Math.min(windowWidth - 48, 200) }}
                    >
                      <View style={{ position: 'relative' }}>
                        <View
                          style={{
                            width: 112,
                            height: 72,
                            borderRadius: frame.borderRadius,
                            borderWidth: frame.borderWidth,
                            borderColor: frame.borderColor ?? colors.border,
                            backgroundColor: colors.blue,
                            opacity: 0.9,
                            ...(frame.shadowColor != null
                              ? {
                                  shadowColor: frame.shadowColor,
                                  shadowOpacity: frame.shadowOpacity * 0.8,
                                  shadowRadius: frame.shadowRadius * 0.6,
                                  shadowOffset: { width: 0, height: 0 },
                                  elevation: Math.min(frame.elevation, 6),
                                }
                              : {}),
                          }}
                        />
                        {!unlocked ? (
                          <View
                            style={{
                              position: 'absolute',
                              top: -4,
                              right: -4,
                              width: 22,
                              height: 22,
                              borderRadius: 11,
                              backgroundColor: colors.card,
                              borderWidth: 1,
                              borderColor: colors.border,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Ionicons name="lock-closed" size={12} color={colors.muted} />
                          </View>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.titleChipText,
                          { marginTop: 6, textAlign: 'center', fontWeight: '800' },
                          selected && { color: colors.green },
                        ]}
                        numberOfLines={2}
                      >
                        {frame.label}
                      </Text>
                      {unlocked && selected ? (
                        <Ionicons name="checkmark-circle" size={16} color={colors.green} style={{ marginTop: 4 }} />
                      ) : unlocked && unlockAt ? (
                        <Text style={[styles.note, { marginTop: 4, fontSize: 10 }]} numberOfLines={1}>
                          {formatUnlockDate(unlockAt)}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={[styles.sectionTitle, { marginTop: 18 }]}>Фон шапки профиля</Text>
              {showHeroBgHint ? (
                <View
                  style={{
                    marginBottom: 8,
                    borderRadius: 10,
                    padding: 10,
                    backgroundColor: colors.surfaceMuted,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                  }}
                >
                  <Pressable style={{ position: 'absolute', right: 6, top: 6, padding: 4 }} onPress={() => setShowHeroBgHint(false)}>
                    <Ionicons name="close" size={16} color={colors.muted} />
                  </Pressable>
                  <Text style={[styles.note, { paddingRight: 20 }]}>
                    Подсказка: фон применяется только к шапке с аватаром; удержание показывает превью и статус разблокировки.
                  </Text>
                </View>
              ) : null}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                decelerationRate="fast"
                snapToInterval={Math.min(windowWidth - 48, 200)}
                snapToAlignment="center"
                contentContainerStyle={{ paddingVertical: 8, paddingHorizontal: 4, gap: 12 }}
              >
                {PROFILE_HERO_BACKGROUNDS.map((bg) => {
                  const unlocked = isCosmeticUnlocked(bg, userScore, earnedAchievementIds);
                  const selected = profileHeroBgId === bg.id;
                  const unlockAt = cosmeticUnlockMap[`b:${bg.id}`];
                  return (
                    <Pressable
                      key={bg.id}
                      delayLongPress={380}
                      onLongPress={() => setCosmeticPreview({ kind: 'hero', bg })}
                      onPress={() => {
                        if (!unlocked) {
                          Alert.alert(
                            bg.label,
                            'Выполните условие: разблокируйте достижение или наберите достаточно очков рейтинга.'
                          );
                          return;
                        }
                        persistHeroBackgroundId(bg.id);
                      }}
                      style={{ alignItems: 'center', width: Math.min(windowWidth - 48, 200) }}
                    >
                      <View style={{ position: 'relative', zIndex: 0 }}>
                        <View
                          style={{
                            width: 112,
                            height: 72,
                            borderRadius: 12,
                            overflow: 'hidden',
                            borderWidth: 1,
                            borderColor: colors.border,
                          }}
                        >
                          {bg.gradient.length ? (
                            <ProfileHeroBackgroundLayer width={112} height={72} def={bg} />
                          ) : (
                            <View style={{ width: 112, height: 72, backgroundColor: colors.bg }} />
                          )}
                        </View>
                        {!unlocked ? (
                          <View
                            style={{
                              position: 'absolute',
                              top: -4,
                              right: -4,
                              width: 22,
                              height: 22,
                              borderRadius: 11,
                              backgroundColor: colors.card,
                              borderWidth: 1,
                              borderColor: colors.border,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Ionicons name="lock-closed" size={12} color={colors.muted} />
                          </View>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.titleChipText,
                          { marginTop: 6, textAlign: 'center', fontWeight: '800' },
                          selected && { color: colors.green },
                        ]}
                        numberOfLines={2}
                      >
                        {bg.label}
                      </Text>
                      {unlocked && selected ? (
                        <Ionicons name="checkmark-circle" size={16} color={colors.green} style={{ marginTop: 4 }} />
                      ) : unlocked && unlockAt ? (
                        <Text style={[styles.note, { marginTop: 4, fontSize: 10 }]} numberOfLines={1}>
                          {formatUnlockDate(unlockAt)}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}
          </View>
        </View>

        {isEditMode ? (
          <View style={styles.card}>
            <Text style={[styles.sectionTitle, { marginTop: 0 }]}>Редактирование блоков профиля</Text>
            <Text style={styles.note}>
              Удерживайте кнопку с линиями, чтобы перетащить блок. «Глаз» — скрыть. Блоки «Профиль» и «Аккаунт» всегда закреплены.
            </Text>
            <View style={{ marginTop: 10 }}>
              <DraggableFlatList
                data={profileLayoutOrder}
                keyExtractor={(id) => id}
                onDragEnd={({ data }) => setProfileLayoutOrder(data)}
                renderItem={renderProfileLayoutEditItem}
                scrollEnabled={false}
              />
            </View>
            {hiddenProfileLayoutBlocks.length > 0 ? (
              <View style={{ marginTop: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {hiddenProfileLayoutBlocks.map((id) => (
                  <Pressable
                    key={`hidden-${id}`}
                    onPress={() => showProfileLayoutBlock(id)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 999,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.border,
                      backgroundColor: colors.card,
                    }}
                  >
                    <Ionicons name="add-circle-outline" size={14} color={colors.blue} />
                    <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
                      {profileLayoutBlockLabel(id)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {profileLayoutOrder.map((id) => (
          <React.Fragment key={`profile-block-${id}`}>{renderProfileLayoutBlock(id)}</React.Fragment>
        ))}

        <Text style={styles.sectionTitle}>Аккаунт</Text>
        <View style={styles.card}>
          <Row label="Логин" value={profile.login} />
          <Row label="Email" value={profile.email} />
          <View style={styles.row}>
            <Text style={styles.label}>ФИО</Text>
            {isEditMode ? (
              <TextInput
                style={styles.input}
                value={draftFullName}
                onChangeText={setDraftFullName}
                placeholder="Введите ФИО"
                placeholderTextColor={colors.muted}
              />
            ) : (
              <Text style={styles.value}>{profile.fullName}</Text>
            )}
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Дата рождения</Text>
            {isEditMode ? (
              <TextInput
                style={styles.input}
                value={draftBirthDate}
                onChangeText={setDraftBirthDate}
                placeholder="ДД.ММ.ГГГГ"
                placeholderTextColor={colors.muted}
              />
            ) : (
              <Text style={styles.value}>{profile.birthDate}</Text>
            )}
          </View>
          {isEditMode && (
            <View style={styles.editActionsRow}>
              <Pressable style={styles.saveBtn} onPress={() => void saveProfile()}>
                <Text style={styles.saveText}>Сохранить</Text>
              </Pressable>
              <Pressable
                style={styles.cancelBtn}
                onPress={() => {
                  setDraftFullName(profile.fullName);
                  setDraftBirthDate(profile.birthDate);
                  setIsEditMode(false);
                }}
              >
                <Text style={styles.cancelText}>Отмена</Text>
              </Pressable>
            </View>
          )}
        </View>

        {profile.identityVerified ? (
          <View style={styles.verifiedBadge}>
            <Ionicons name="shield-checkmark" size={16} color="#166534" />
            <Text style={styles.verifiedBadgeText}>Профиль верифицирован</Text>
          </View>
        ) : (
          <Pressable style={styles.verifyBtn} onPress={() => setVerifyOpen(true)}>
            <Ionicons name="id-card-outline" size={20} color="#dcfce7" />
            <Text style={styles.verifyBtnText}>Верифицировать профиль</Text>
          </Pressable>
        )}

        <Pressable style={styles.logoutBtn} onPress={askLogout}>
          <Ionicons name="log-out-outline" size={18} color="#fff" />
          <Text style={styles.logoutText}>Выйти из профиля</Text>
        </Pressable>
        <Pressable style={styles.deleteBtn} onPress={askDelete}>
          <Ionicons name="trash-outline" size={18} color="#ffb4b4" />
          <Text style={styles.deleteText}>Сбросить/удалить профиль</Text>
        </Pressable>
        <Text style={styles.note}>
          Данные профиля хранятся локально на этом устройстве и удаляются только при удалении приложения.
        </Text>
      </ScrollView>

      {profileAvatarFabOpen && avatarFabAnchor
        ? (() => {
            const colW = 188;
            let left = avatarFabAnchor.x + avatarFabAnchor.w + 12;
            if (left + colW > windowWidth - 12) {
              left = avatarFabAnchor.x - colW - 12;
            }
            left = Math.max(12, Math.min(left, windowWidth - colW - 12));
            const top = Math.max(insets.top + 8, avatarFabAnchor.y);
            const fabRows: {
              key: string;
              label: string;
              icon: keyof typeof Ionicons.glyphMap;
              danger?: boolean;
              onPress: () => void;
            }[] = [
              {
                key: 'view',
                label: 'Посмотреть',
                icon: 'eye-outline',
                onPress: () => {
                  if (!profile.photoUri) {
                    Alert.alert('Нет фото', 'Сначала загрузите изображение.');
                    return;
                  }
                  dismissAvatarFabImmediate();
                  setPhotoPreviewOpen(true);
                },
              },
              {
                key: 'upload',
                label: 'Загрузить',
                icon: 'cloud-upload-outline',
                onPress: () => void pickPhoto({ crop: false }),
              },
              {
                key: 'edit',
                label: 'Редактировать',
                icon: 'crop-outline',
                onPress: () => {
                  if (!profile.photoUri) {
                    Alert.alert('Нет фото', 'Сначала загрузите изображение.');
                    return;
                  }
                  dismissAvatarFabImmediate();
                  navigation.navigate('PhotoEditor', { imageUri: profile.photoUri });
                },
              },
              {
                key: 'delete',
                label: 'Удалить',
                icon: 'trash-outline',
                danger: true,
                onPress: () => {
                  if (!profile.photoUri) {
                    Alert.alert('Нет фото', 'Удалять нечего.');
                    return;
                  }
                  void removePhoto();
                },
              },
            ];
            return (
              <>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFillObject,
                    { zIndex: 100, opacity: avatarFabBackdropOpac, backgroundColor: 'rgba(0,0,0,0.44)' },
                  ]}
                />
                <Pressable style={[StyleSheet.absoluteFillObject, { zIndex: 101 }]} onPress={closeProfileAvatarFab} />
                <View pointerEvents="box-none" style={[StyleSheet.absoluteFillObject, { zIndex: 102 }]}>
                  <View style={{ position: 'absolute', left, top }}>
                    {fabRows.map((row, i) => (
                      <Animated.View
                        key={row.key}
                        style={{
                          opacity: avatarFabItemAnims[i],
                          transform: [
                            {
                              translateX: avatarFabItemAnims[i].interpolate({
                                inputRange: [0, 1],
                                outputRange: [22, 0],
                              }),
                            },
                            {
                              scale: avatarFabItemAnims[i].interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.88, 1],
                              }),
                            },
                          ],
                        }}
                      >
                        <Pressable
                          style={[styles.avatarFabPill, row.danger ? styles.avatarFabPillDanger : null]}
                          onPress={row.onPress}
                          accessibilityRole="button"
                          accessibilityLabel={row.label}
                        >
                          <Ionicons
                            name={row.icon}
                            size={22}
                            color={row.danger ? '#ef5350' : colors.blue}
                          />
                          <Text
                            style={[
                              styles.avatarFabPillLabel,
                              row.danger ? styles.avatarFabPillLabelDanger : null,
                            ]}
                          >
                            {row.label}
                          </Text>
                        </Pressable>
                      </Animated.View>
                    ))}
                  </View>
                </View>
              </>
            );
          })()
        : null}

      <Modal visible={photoPreviewOpen} transparent animationType="fade" onRequestClose={() => setPhotoPreviewOpen(false)}>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <Pressable
            onPress={() => setPhotoPreviewOpen(false)}
            style={{
              position: 'absolute',
              top: insets.top + 10,
              right: 14,
              zIndex: 10,
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(0,0,0,0.45)',
            }}
            accessibilityRole="button"
            accessibilityLabel="Закрыть просмотр"
          >
            <Ionicons name="close" size={30} color="#fff" />
          </Pressable>
          {profile.photoUri ? (
            <Image source={{ uri: profile.photoUri }} style={{ flex: 1, width: '100%' }} resizeMode="contain" />
          ) : null}
        </View>
      </Modal>

      <Modal visible={editGoalsOpen} transparent animationType="fade" onRequestClose={() => setEditGoalsOpen(false)}>
        <View style={styles.verifyModalBackdrop}>
          <View style={styles.verifyModalCard}>
            <Text style={styles.verifyModalTitle}>Редактировать цели</Text>
            <Text style={styles.verifyModalHint}>Укажите целевые значения под ваш план.</Text>

            <Text style={styles.verifyModalLabel}>Капитал (₽)</Text>
            <TextInput
              style={styles.verifyModalInput}
              value={goalCapitalInput}
              onChangeText={setGoalCapitalInput}
              keyboardType="number-pad"
              placeholder="500000"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.verifyModalLabel}>Пополнения (₽)</Text>
            <TextInput
              style={styles.verifyModalInput}
              value={goalTopupInput}
              onChangeText={setGoalTopupInput}
              keyboardType="number-pad"
              placeholder="100000"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.verifyModalLabel}>Рейтинг (очки)</Text>
            <TextInput
              style={styles.verifyModalInput}
              value={goalRatingInput}
              onChangeText={setGoalRatingInput}
              keyboardType="number-pad"
              placeholder="700"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.verifyModalLabel}>Сделки (шт.)</Text>
            <TextInput
              style={styles.verifyModalInput}
              value={goalTradesInput}
              onChangeText={setGoalTradesInput}
              keyboardType="number-pad"
              placeholder="20"
              placeholderTextColor={colors.muted}
            />

            <View style={styles.goalsModalActions}>
              <Pressable style={styles.verifyModalCancel} onPress={() => setEditGoalsOpen(false)}>
                <Text style={styles.verifyModalCancelText}>Отмена</Text>
              </Pressable>
              <Pressable style={styles.verifyModalSubmit} onPress={() => void saveGoalTargets()}>
                <Text style={styles.verifyModalSubmitText}>Сохранить</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={editMetricGoalId != null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditMetricGoalId(null)}
      >
        <View style={styles.verifyModalBackdrop}>
          <View style={[styles.verifyModalCard, { maxHeight: '92%' }]}>
            {editMetricGoalId && isProfileGoalId(editMetricGoalId) ? (
              <>
                <Text style={styles.verifyModalTitle}>{goalTemplateById(editMetricGoalId)?.title ?? 'Цель'}</Text>
                <Text style={styles.verifyModalHint}>{goalTemplateById(editMetricGoalId)?.subtitle ?? ''}</Text>
                <Text style={[styles.verifyModalLabel, { marginTop: 10 }]}>Сейчас по данным</Text>
                <Text style={[styles.note, { color: colors.text, marginBottom: 8 }]}>
                  {liveMetricEditGoal
                    ? `${Math.round(liveMetricEditGoal.current).toLocaleString('ru-RU')} ${liveMetricEditGoal.unit}`
                    : '—'}
                </Text>
                <Text style={styles.verifyModalLabel}>
                  {editMetricGoalId === 'goal_capital'
                    ? 'Целевой капитал (₽)'
                    : editMetricGoalId === 'goal_topup'
                      ? 'Целевая сумма пополнений (₽)'
                      : editMetricGoalId === 'goal_rating'
                        ? 'Целевые очки рейтинга'
                        : 'Целевое число сделок'}
                </Text>
                <TextInput
                  style={styles.verifyModalInput}
                  value={draftSingleMetric}
                  onChangeText={setDraftSingleMetric}
                  keyboardType="number-pad"
                  placeholderTextColor={colors.muted}
                />
                <View style={styles.goalsModalActions}>
                  <Pressable style={styles.verifyModalCancel} onPress={() => setEditMetricGoalId(null)}>
                    <Text style={styles.verifyModalCancelText}>Отмена</Text>
                  </Pressable>
                  <Pressable style={styles.verifyModalSubmit} onPress={() => void saveSingleMetricGoalEdit()}>
                    <Text style={styles.verifyModalSubmitText}>Сохранить</Text>
                  </Pressable>
                </View>
              </>
            ) : editMetricGoalId ? (
              <>
                <Text style={styles.verifyModalTitle}>
                  {goalTemplateById(editMetricGoalId)?.title ??
                    liveMetricEditGoal?.title ??
                    'Цель'}
                </Text>
                <Text style={styles.verifyModalHint}>
                  {goalTemplateById(editMetricGoalId)?.subtitle ?? liveMetricEditGoal?.hint ?? ''}
                </Text>
                <Text style={[styles.verifyModalLabel, { marginTop: 12 }]}>Параметры</Text>
                <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator>
                  {getGoalPreviewParameterRows(editMetricGoalId, goalTargets, liveMetricEditGoal).map((row, idx) => (
                    <View
                      key={`${row.label}-${idx}`}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        gap: 12,
                        paddingVertical: 6,
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: colors.border,
                      }}
                    >
                      <Text style={[styles.note, { flex: 1, color: colors.muted }]}>{row.label}</Text>
                      <Text style={[styles.note, { flex: 1, color: colors.text, textAlign: 'right', fontWeight: '600' }]}>
                        {row.value}
                      </Text>
                    </View>
                  ))}
                  {goalTemplateById(editMetricGoalId)?.preview ? (
                    <Text style={[styles.note, { color: colors.text, marginTop: 12, lineHeight: 20 }]}>
                      {goalTemplateById(editMetricGoalId)?.preview}
                    </Text>
                  ) : null}
                  {getGoalPreviewAnalogForCustom(editMetricGoalId) ? (
                    <Text style={[styles.note, { color: colors.blue, marginTop: 12, lineHeight: 20 }]}>
                      {getGoalPreviewAnalogForCustom(editMetricGoalId)}
                    </Text>
                  ) : null}
                  <Text style={[styles.note, { marginTop: 12, color: colors.muted, lineHeight: 18 }]}>
                    Порог этой цели задан в приложении. Числа капитала, пополнений, рейтинга и сделок настраиваются в
                    базовых целях — кнопка ниже.
                  </Text>
                </ScrollView>
                <Pressable
                  style={[styles.verifyModalSubmit, { marginTop: 14 }]}
                  onPress={() => {
                    setEditMetricGoalId(null);
                    setEditGoalsOpen(true);
                  }}
                >
                  <Text style={styles.verifyModalSubmitText}>Параметры базовых целей</Text>
                </Pressable>
                <Pressable style={[styles.verifyModalCancel, { marginTop: 10, alignItems: 'center' }]} onPress={() => setEditMetricGoalId(null)}>
                  <Text style={styles.verifyModalCancelText}>Закрыть</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal visible={goalsPickerOpen} transparent animationType="slide" onRequestClose={() => setGoalsPickerOpen(false)}>
        <Pressable style={styles.goalMenuBackdrop} onPress={() => setGoalsPickerOpen(false)}>
          <Pressable style={[styles.goalMenuSheet, { padding: 14, marginBottom: 8, maxHeight: '88%' }]} onPress={(e) => e.stopPropagation()}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={styles.verifyModalTitle}>Каталог целей</Text>
              <Pressable onPress={() => setGoalsPickerOpen(false)} accessibilityLabel="Закрыть">
                <Ionicons name="close" size={24} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={[styles.note, { marginBottom: 10 }]}>
              Нажмите на цель — откроется превью с параметрами. В блоке цель можно включить переключателем. Хотя бы одна
              цель должна оставаться активной. Числовые пороги базовых целей — зажмите цель в блоке → Редактировать.
            </Text>
            <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator keyboardShouldPersistTaps="handled">
              {PROFILE_GOAL_TEMPLATE_LIST.map((row, idx) => {
                const on = visibleGoalIds.includes(row.id);
                return (
                  <Pressable
                    key={row.id}
                    style={[styles.goalPickerRow, idx === PROFILE_GOAL_TEMPLATE_LIST.length - 1 && styles.goalPickerLast]}
                    onPress={() => openGoalPreview(row.id)}
                  >
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.goalPickerTitle}>{row.title}</Text>
                      <Text style={styles.goalPickerSub}>{row.subtitle}</Text>
                    </View>
                    {on ? (
                      <Ionicons name="checkmark-circle" size={22} color={colors.green} style={{ marginRight: 4 }} />
                    ) : (
                      <Ionicons name="ellipse-outline" size={22} color={colors.muted} style={{ marginRight: 4 }} />
                    )}
                    <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={goalPreviewId != null}
        transparent
        animationType="fade"
        onRequestClose={() => setGoalPreviewId(null)}
      >
        <Pressable style={styles.verifyModalBackdrop} onPress={() => setGoalPreviewId(null)}>
          {/* View, не Pressable — иначе жесты скролла перехватываются и пролистывание ломается */}
          <View style={[styles.verifyModalCard, { maxHeight: '88%', width: '100%' }]}>
            {goalPreviewId ? (
              (() => {
                const gid = goalPreviewId;
                const tpl = goalTemplateById(gid);
                const live = goalsAll.find((g) => g.id === gid);
                const custom = customGoals.find((c) => c.id === gid);
                const paramRows =
                  custom != null
                    ? [
                        { label: 'Название', value: custom.title },
                        { label: 'Описание', value: custom.detail.trim() ? custom.detail : '—' },
                        {
                          label: 'Целевое значение',
                          value: `${Math.round(custom.target).toLocaleString('ru-RU')} ${custom.unit}`,
                        },
                        {
                          label: 'Текущее значение',
                          value: `${Math.round(custom.current).toLocaleString('ru-RU')} ${custom.unit}`,
                        },
                        { label: 'Единица', value: custom.unit },
                        {
                          label: 'Редактирование',
                          value: 'Зажмите карточку цели → Редактировать',
                        },
                      ]
                    : getGoalPreviewParameterRows(gid, goalTargets, live);
                const narrative =
                  tpl?.preview ??
                  (custom?.detail.trim()
                    ? custom.detail
                    : live?.hint ?? 'Нет дополнительного описания.');
                const analog = !custom ? getGoalPreviewAnalogForCustom(gid) : null;
                const previewTitle =
                  tpl?.title ?? custom?.title ?? live?.title ?? 'Цель';
                const previewSub =
                  tpl?.subtitle ?? (custom ? 'Своя цель' : live?.hint ?? '');

                return (
                  <>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <Text style={styles.verifyModalTitle}>{previewTitle}</Text>
                      <Pressable onPress={() => setGoalPreviewId(null)} accessibilityLabel="Закрыть">
                        <Ionicons name="close" size={24} color={colors.muted} />
                      </Pressable>
                    </View>
                    <Text style={[styles.verifyModalHint, { marginTop: 6 }]}>{previewSub}</Text>
                    <Text style={[styles.verifyModalLabel, { marginTop: 12, marginBottom: 4 }]}>Параметры</Text>
                    <ScrollView
                      style={{ maxHeight: 340, minHeight: 120 }}
                      contentContainerStyle={{ paddingBottom: 12, flexGrow: 1 }}
                      nestedScrollEnabled
                      keyboardShouldPersistTaps="handled"
                      showsVerticalScrollIndicator
                      scrollEventThrottle={16}
                      bounces
                    >
                      {paramRows.map((row) => (
                        <View
                          key={row.label}
                          style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            gap: 12,
                            paddingVertical: 6,
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: colors.border,
                          }}
                        >
                          <Text style={[styles.note, { flex: 1, color: colors.muted }]}>{row.label}</Text>
                          <Text style={[styles.note, { flex: 1, color: colors.text, textAlign: 'right', fontWeight: '600' }]}>
                            {row.value}
                          </Text>
                        </View>
                      ))}
                      <Text style={[styles.note, { color: colors.text, marginTop: 14, lineHeight: 20 }]}>
                        {narrative}
                      </Text>
                      {analog ? (
                        <Text style={[styles.note, { color: colors.blue, marginTop: 12, lineHeight: 20 }]}>
                          {analog}
                        </Text>
                      ) : null}
                    </ScrollView>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
                      <Text style={[styles.verifyModalLabel, { marginTop: 0 }]}>Показать в блоке</Text>
                      <Pressable
                        onPress={() => toggleGoalVisibleInPicker(gid)}
                        style={[
                          styles.goalPickerSwitch,
                          {
                            width: 52,
                            backgroundColor: visibleGoalIds.includes(gid) ? colors.green : colors.border,
                            alignItems: visibleGoalIds.includes(gid) ? 'flex-end' : 'flex-start',
                          },
                        ]}
                      >
                        <View style={styles.goalPickerKnob} />
                      </Pressable>
                    </View>
                  </>
                );
              })()
            ) : null}
          </View>
        </Pressable>
      </Modal>

      <Modal
        visible={createGoalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setCreateGoalOpen(false);
          setEditingCustomGoalId(null);
        }}
      >
        <View style={styles.verifyModalBackdrop}>
          <View style={[styles.verifyModalCard, { maxHeight: '90%' }]}>
            <Text style={styles.verifyModalTitle}>{editingCustomGoalId ? 'Редактировать цель' : 'Новая цель'}</Text>
            <Text style={styles.verifyModalHint}>Своя цель: название, опционально описание, целевое и текущее значение.</Text>
            <Text style={styles.verifyModalLabel}>Название</Text>
            <TextInput
              style={styles.verifyModalInput}
              value={draftGoalTitle}
              onChangeText={setDraftGoalTitle}
              placeholder="Например: Накопить на отпуск"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.verifyModalLabel}>Описание (необязательно)</Text>
            <TextInput
              style={[styles.verifyModalInput, { minHeight: 72, textAlignVertical: 'top' }]}
              value={draftGoalDetail}
              onChangeText={setDraftGoalDetail}
              placeholder="Кратко, зачем эта цель"
              placeholderTextColor={colors.muted}
              multiline
            />
            <Text style={styles.verifyModalLabel}>Цель (число)</Text>
            <TextInput
              style={styles.verifyModalInput}
              value={draftGoalTarget}
              onChangeText={setDraftGoalTarget}
              keyboardType="decimal-pad"
              placeholder="100000"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.verifyModalLabel}>Текущее значение</Text>
            <TextInput
              style={styles.verifyModalInput}
              value={draftGoalCurrent}
              onChangeText={setDraftGoalCurrent}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.verifyModalLabel}>Единица</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
              {CUSTOM_GOAL_UNITS.map((u, i) => (
                <Pressable
                  key={u}
                  style={[
                    styles.filterChip,
                    draftGoalUnitIdx === i && styles.filterChipOn,
                  ]}
                  onPress={() => setDraftGoalUnitIdx(i)}
                >
                  <Text style={[styles.filterChipText, draftGoalUnitIdx === i && styles.filterChipTextOn]}>{u}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.goalsModalActions}>
              <Pressable
                style={styles.verifyModalCancel}
                onPress={() => {
                  setCreateGoalOpen(false);
                  setEditingCustomGoalId(null);
                }}
              >
                <Text style={styles.verifyModalCancelText}>Отмена</Text>
              </Pressable>
              <Pressable style={styles.verifyModalSubmit} onPress={saveNewCustomGoal}>
                <Text style={styles.verifyModalSubmitText}>{editingCustomGoalId ? 'Сохранить' : 'Создать'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={goalActionMenuId != null}
        transparent
        animationType="fade"
        onRequestClose={() => setGoalActionMenuId(null)}
      >
        <Pressable style={styles.goalMenuBackdrop} onPress={() => setGoalActionMenuId(null)}>
          <Pressable style={[styles.goalMenuSheet, { paddingVertical: 6 }]} onPress={(e) => e.stopPropagation()}>
            {goalActionMenuId ? (
              archivedGoalIds.includes(goalActionMenuId) ? (
                <>
                  <Text style={[styles.goalPickerTitle, { marginBottom: 6, paddingHorizontal: 10, paddingTop: 4 }]}>
                    {goalTemplateById(goalActionMenuId)?.title ??
                      customGoals.find((c) => c.id === goalActionMenuId)?.title ??
                      goalsAll.find((g) => g.id === goalActionMenuId)?.title ??
                      'Цель'}
                  </Text>
                  <Text style={[styles.note, { paddingHorizontal: 10, marginBottom: 6 }]}>Цель в архиве</Text>
                  <Pressable
                    style={styles.goalMenuItem}
                    onPress={() => goalActionMenuId && restoreGoalFromArchive(goalActionMenuId)}
                  >
                    <Ionicons name="arrow-undo-outline" size={22} color={colors.blue} />
                    <Text style={styles.goalMenuItemText}>Вернуть из архива</Text>
                  </Pressable>
                  <Pressable style={[styles.goalMenuItem, { justifyContent: 'center' }]} onPress={() => setGoalActionMenuId(null)}>
                    <Text style={[styles.goalMenuItemText, { textAlign: 'center' }]}>Отмена</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Text style={[styles.goalPickerTitle, { marginBottom: 6, paddingHorizontal: 10, paddingTop: 4 }]}>
                    {goalTemplateById(goalActionMenuId)?.title ??
                      customGoals.find((c) => c.id === goalActionMenuId)?.title ??
                      goalsAll.find((g) => g.id === goalActionMenuId)?.title ??
                      'Цель'}
                  </Text>
                  <Pressable
                    style={styles.goalMenuItem}
                    onPress={() => goalActionMenuId && toggleFavoriteFromMenu(goalActionMenuId)}
                  >
                    <Ionicons
                      name={favoriteGoalIds.includes(goalActionMenuId) ? 'heart' : 'heart-outline'}
                      size={22}
                      color={colors.red}
                    />
                    <Text style={styles.goalMenuItemText}>
                      {favoriteGoalIds.includes(goalActionMenuId) ? 'Убрать из избранного' : 'В избранное'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.goalMenuItem}
                    onPress={() => goalActionMenuId && setMainFromMenu(goalActionMenuId)}
                  >
                    <Ionicons name="ribbon-outline" size={22} color={colors.green} />
                    <Text style={styles.goalMenuItemText}>
                      {mainGoalId === goalActionMenuId ? 'Снять как главную' : 'Сделать главной'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.goalMenuItem}
                    onPress={() => goalActionMenuId && openEditFromMenu(goalActionMenuId)}
                  >
                    <Ionicons name="create-outline" size={22} color={colors.blue} />
                    <Text style={styles.goalMenuItemText}>Редактировать</Text>
                  </Pressable>
                  {goalActionMenuId &&
                  (() => {
                    const g = goalById.get(goalActionMenuId);
                    if (!g) return false;
                    const progress = Math.max(0, Math.min(1, g.current / Math.max(1, g.target)));
                    return progress >= 1;
                  })() ? (
                    <Pressable
                      style={styles.goalMenuItem}
                      onPress={() => goalActionMenuId && archiveGoalFromMenu(goalActionMenuId)}
                    >
                      <Ionicons name="archive-outline" size={22} color={colors.muted} />
                      <Text style={styles.goalMenuItemText}>В архив</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    style={[styles.goalMenuItem, styles.goalMenuItemDanger]}
                    onPress={() => goalActionMenuId && removeGoalFromBlock(goalActionMenuId)}
                  >
                    <Ionicons name="trash-outline" size={22} color={colors.red} />
                    <Text style={[styles.goalMenuItemText, styles.goalMenuItemTextDanger]}>Удалить из блока</Text>
                  </Pressable>
                  <Pressable style={[styles.goalMenuItem, { justifyContent: 'center' }]} onPress={() => setGoalActionMenuId(null)}>
                    <Text style={[styles.goalMenuItemText, { textAlign: 'center' }]}>Отмена</Text>
                  </Pressable>
                </>
              )
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={rankCelebrationOpen} transparent animationType="fade" onRequestClose={dismissRankCelebration}>
        <Pressable style={styles.verifyModalBackdrop} onPress={dismissRankCelebration}>
          <Pressable style={styles.verifyModalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.verifyModalTitle}>Новый ранг!</Text>
            <Text style={styles.verifyModalHint}>
              Поздравляем: вы достигли ранга {ratingLevel}. Продолжайте развивать портфель и активность.
            </Text>
            <Pressable style={styles.verifyModalSubmit} onPress={dismissRankCelebration}>
              <Text style={styles.verifyModalSubmitText}>Отлично</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <RankProgressionModal
        visible={rankProgressionOpen}
        onClose={() => setRankProgressionOpen(false)}
        userScore={userScore}
      />

      <ProfileYearReviewModal
        visible={yearReviewOpen}
        onClose={() => setYearReviewOpen(false)}
        data={yearReviewData}
      />
      <ProfileShareCardModal
        visible={shareCardOpen}
        onClose={() => setShareCardOpen(false)}
        rankLabel={ratingLevel}
        streakDays={activityStreakDays}
        achievementLine={shareAchievementLine}
        displayFirstName={profile.fullName.trim().split(/\s+/)[0] ?? null}
        displayFullName={profile.fullName.trim().length > 0 ? profile.fullName.trim() : null}
        photoUri={profile.photoUri}
        capitalLabel={shareCardCapitalLabel}
        pinnedMedals={shareCardPinnedMedals}
        userScore={userScore}
      />

      <AchievementDetailModal
        achievement={pinnedAchievementDetail}
        onClose={() => setPinnedAchievementDetail(null)}
        pinnedAchievementIds={pinnedAchievementIds}
        onTogglePinAchievement={togglePinAchievement}
        maxPinned={maxPinnedMedals}
      />

      <Modal visible={titlePickerOpen} transparent animationType="fade" onRequestClose={() => setTitlePickerOpen(false)}>
        <View style={styles.verifyModalBackdrop}>
          <View style={styles.verifyModalCard}>
            <View style={styles.photoPreviewHeader}>
              <Text style={[styles.verifyModalTitle, { flex: 1, marginBottom: 0 }]}>Титул в профиле</Text>
              <Pressable
                style={styles.photoPreviewCloseBtn}
                onPress={() => setTitlePickerOpen(false)}
                accessibilityLabel="Закрыть"
                hitSlop={8}
              >
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            </View>
            <Text style={styles.verifyModalHint}>
              Под email и в меню. Очковые титулы — с ростом рейтинга; отдельные — за достижения.
            </Text>
            <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
              <Text style={[styles.verifyModalHint, { marginBottom: 6, fontWeight: '800' }]}>По очкам рейтинга</Text>
              {PROFILE_TITLE_OPTIONS.map((opt) => {
                const unlocked = isTitleUnlocked(opt, userScore);
                const on = profileTitleId === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    style={[
                      styles.goalMenuItem,
                      { opacity: unlocked ? 1 : 0.45 },
                      on && { backgroundColor: colors.bg, borderRadius: 10 },
                    ]}
                    onPress={() => {
                      if (!unlocked) {
                        Alert.alert('Титул', `Доступен с ${opt.minScore.toLocaleString('ru-RU')} очков рейтинга.`);
                        return;
                      }
                      persistTitleId(opt.id);
                      setTitlePickerOpen(false);
                    }}
                  >
                    <Ionicons name="ribbon-outline" size={20} color={unlocked ? colors.blue : colors.muted} />
                    <Text style={styles.goalMenuItemText}>
                      {opt.label}
                      {!unlocked ? ` — с ${opt.minScore} очк.` : ''}
                    </Text>
                    {on ? <Ionicons name="checkmark-circle" size={20} color={colors.green} /> : null}
                  </Pressable>
                );
              })}
              <Text style={[styles.verifyModalHint, { marginTop: 14, marginBottom: 6, fontWeight: '800' }]}>
                За достижения
              </Text>
              {ACHIEVEMENT_TITLE_OPTIONS.map((ach) => {
                const earned = achievements.some((a) => a.id === ach.achievementId && a.earned);
                const on = profileTitleId === ach.id;
                return (
                  <Pressable
                    key={ach.id}
                    style={[
                      styles.goalMenuItem,
                      { opacity: earned ? 1 : 0.45 },
                      on && { backgroundColor: colors.bg, borderRadius: 10 },
                    ]}
                    onPress={() => {
                      if (!earned) {
                        Alert.alert('Титул', 'Сначала получите это достижение в разделе достижений профиля.');
                        return;
                      }
                      persistTitleId(ach.id);
                      setTitlePickerOpen(false);
                    }}
                  >
                    <Ionicons name="trophy-outline" size={20} color={earned ? colors.blue : colors.muted} />
                    <Text style={styles.goalMenuItemText}>{ach.label}</Text>
                    {on ? <Ionicons name="checkmark-circle" size={20} color={colors.green} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={cosmeticPreview != null}
        transparent
        animationType="fade"
        onRequestClose={() => setCosmeticPreview(null)}
      >
        <Pressable style={styles.verifyModalBackdrop} onPress={() => setCosmeticPreview(null)}>
          <Pressable style={styles.verifyModalCard} onPress={(e) => e.stopPropagation()}>
            {cosmeticPreview ? (
              <>
                <View style={styles.photoPreviewHeader}>
                  <Text style={[styles.verifyModalTitle, { flex: 1, marginBottom: 0 }]}>Превью оформления</Text>
                  <Pressable
                    style={styles.photoPreviewCloseBtn}
                    onPress={() => setCosmeticPreview(null)}
                    accessibilityLabel="Закрыть"
                    hitSlop={8}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </Pressable>
                </View>
                {cosmeticPreview.kind === 'hero' ? (
                  <>
                    <Text style={styles.verifyModalTitle}>Фон шапки: {cosmeticPreview.bg.label}</Text>
                    <View
                      style={{
                        height: 140,
                        marginVertical: 12,
                        borderRadius: 12,
                        overflow: 'hidden',
                        borderWidth: 1,
                        borderColor: colors.border,
                      }}
                    >
                      {cosmeticPreview.bg.gradient.length ? (
                        <ProfileHeroBackgroundLayer width={280} height={140} def={cosmeticPreview.bg} />
                      ) : (
                        <View style={{ flex: 1, backgroundColor: colors.bg }} />
                      )}
                    </View>
                    <Text style={styles.verifyModalHint}>{describeCosmeticUnlock(cosmeticPreview.bg)}</Text>
                    {(() => {
                      const unlocked = isCosmeticUnlocked(
                        cosmeticPreview.bg,
                        userScore,
                        earnedAchievementIds
                      );
                      const at = cosmeticUnlockMap[`b:${cosmeticPreview.bg.id}`];
                      return (
                        <Text style={[styles.verifyModalHint, { marginTop: 10 }]}>
                          {unlocked
                            ? at
                              ? `В приложении отмечено как разблокированный: ${formatUnlockDate(at)}.`
                              : 'Разблокирован. Дата будет сохранена при следующей синхронизации.'
                            : 'Пока не получен — условие не выполнено.'}
                        </Text>
                      );
                    })()}
                  </>
                ) : (
                  <>
                    <Text style={styles.verifyModalTitle}>
                      {cosmeticPreview.kind === 'avatar' ? 'Рамка аватара' : 'Рамка карточки'}:{' '}
                      {cosmeticPreview.frame.label}
                    </Text>
                    {cosmeticPreview.kind === 'avatar' ? (
                      <View style={{ alignItems: 'center', marginVertical: 12 }}>
                        <View
                          style={{
                            padding: cosmeticPreview.frame.padding,
                            borderRadius: cosmeticPreview.frame.borderRadius,
                            borderWidth: cosmeticPreview.frame.borderWidth,
                            borderColor: cosmeticPreview.frame.borderColor,
                          }}
                        >
                          <View
                            style={{
                              width: 72,
                              height: 72,
                              borderRadius: 36,
                              backgroundColor: colors.blue,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Ionicons name="person" size={36} color="#fff" />
                          </View>
                        </View>
                      </View>
                    ) : (
                      <View style={{ alignItems: 'center', marginVertical: 12 }}>
                        <View
                          style={{
                            width: 160,
                            height: 96,
                            borderRadius: cosmeticPreview.frame.borderRadius,
                            borderWidth: cosmeticPreview.frame.borderWidth,
                            borderColor: cosmeticPreview.frame.borderColor ?? colors.border,
                            backgroundColor: colors.blue,
                            opacity: 0.95,
                            ...(cosmeticPreview.frame.shadowColor != null
                              ? {
                                  shadowColor: cosmeticPreview.frame.shadowColor,
                                  shadowOpacity: cosmeticPreview.frame.shadowOpacity,
                                  shadowRadius: cosmeticPreview.frame.shadowRadius,
                                  shadowOffset: { width: 0, height: 0 },
                                  elevation: cosmeticPreview.frame.elevation,
                                }
                              : {}),
                          }}
                        />
                      </View>
                    )}
                    <Text style={styles.verifyModalHint}>{describeCosmeticUnlock(cosmeticPreview.frame)}</Text>
                    {(() => {
                      const unlocked = isCosmeticUnlocked(
                        cosmeticPreview.frame,
                        userScore,
                        earnedAchievementIds
                      );
                      const key =
                        cosmeticPreview.kind === 'avatar'
                          ? `a:${cosmeticPreview.frame.id}`
                          : `c:${cosmeticPreview.frame.id}`;
                      const at = cosmeticUnlockMap[key];
                      return (
                        <Text style={[styles.verifyModalHint, { marginTop: 10 }]}>
                          {unlocked
                            ? at
                              ? `В приложении отмечено как разблокированная: ${formatUnlockDate(at)}.`
                              : 'Разблокирована. Дата будет сохранена при следующей синхронизации.'
                            : 'Пока не получена — условие не выполнено.'}
                        </Text>
                      );
                    })()}
                  </>
                )}
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={verifyOpen} transparent animationType="fade" onRequestClose={() => setVerifyOpen(false)}>
        <View style={styles.verifyModalBackdrop}>
          <View style={styles.verifyModalCard}>
            <Text style={styles.verifyModalTitle}>Верификация профиля</Text>
            <Text style={styles.verifyModalHint}>
              Укажите серию и номер паспорта РФ. Данные хранятся только на устройстве.
            </Text>
            <Text style={styles.verifyModalLabel}>Серия (4 цифры)</Text>
            <TextInput
              style={styles.verifyModalInput}
              value={passportSeries}
              onChangeText={setPassportSeries}
              keyboardType="number-pad"
              maxLength={4}
              placeholder="1234"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.verifyModalLabel}>Номер (6 цифр)</Text>
            <TextInput
              style={styles.verifyModalInput}
              value={passportNumber}
              onChangeText={setPassportNumber}
              keyboardType="number-pad"
              maxLength={6}
              placeholder="123456"
              placeholderTextColor={colors.muted}
            />
            <View style={styles.verifyModalActions}>
              <Pressable
                style={styles.verifyModalCancel}
                onPress={() => {
                  setVerifyOpen(false);
                  setPassportSeries('');
                  setPassportNumber('');
                }}
              >
                <Text style={styles.verifyModalCancelText}>Отмена</Text>
              </Pressable>
              <Pressable
                style={styles.verifyModalSubmit}
                onPress={() => {
                  void (async () => {
                    const res = await verifyIdentity({ passportSeries, passportNumber });
                    if (!res.ok) {
                      Alert.alert('Верификация', res.error);
                      return;
                    }
                    setVerifyOpen(false);
                    setPassportSeries('');
                    setPassportNumber('');
                  })();
                }}
              >
                <Text style={styles.verifyModalSubmitText}>Верифицировать</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
