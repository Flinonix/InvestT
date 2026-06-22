import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CommonActions,
  getFocusedRouteNameFromRoute,
  NavigationContainer,
  DarkTheme,
  DefaultTheme,
  type NavigatorScreenParams,
} from '@react-navigation/native';
import {
  DrawerContentScrollView,
  DrawerItem,
  type DrawerContentComponentProps,
  createDrawerNavigator,
  useDrawerStatus,
} from '@react-navigation/drawer';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  InteractionManager,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { TouchableOpacity } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DrawerIconAdvisor,
  DrawerIconAnalytics,
  DrawerIconNews,
  DrawerIconPortfolio,
  DrawerIconSettings,
  DrawerIconStrategy,
} from '../components/NavIcons';
import { ProfileHeroBackgroundLayer } from '../components/ProfileHeroBackgroundLayer';
import { useAuth } from '../context/AuthContext';
import { usePortfolio } from '../context/PortfolioContext';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import type { Market, TradeSide } from '../types';
import type { JournalStickyDocumentFormat } from '../journal/journalTypes';
import { AdvisorScreen } from '../screens/AdvisorScreen';
import { AnalyticsScreen } from '../screens/AnalyticsScreen';
import { AuthScreen } from '../screens/AuthScreen';
import { CompareInstrumentsScreen } from '../screens/CompareInstrumentsScreen';
import { InstrumentScreen } from '../screens/InstrumentScreen';
import { NewsScreen } from '../screens/NewsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { PortfolioHealthScreen } from '../screens/PortfolioHealthScreen';
import { JournalScreen } from '../screens/JournalScreen';
import { StickyDocumentViewerScreen } from '../screens/StickyDocumentViewerScreen';
import { WordDocumentEditorScreen } from '../screens/WordDocumentEditorScreen';
import { PhotoEditorScreen } from '../screens/PhotoEditorScreen';
import { PhotoGalleryScreen } from '../screens/PhotoGalleryScreen';
import { StrategyScreen } from '../screens/StrategyScreen';
import { TradeScreen } from '../screens/TradeScreen';
import { MessengerNavigator } from '../messenger/MessengerNavigator';
import type { MessengerStackParamList } from '../messenger/messengerNavigation';
import { MainTabsNavigator, type MainTabParamList } from './MainTabsNavigator';
import { buildAchievements } from '../utils/profileAchievements';
import {
  computeRatingLevel,
  getRankVisual,
  resolveEffectiveFrame,
  resolveEffectiveHeroBackground,
  resolveTitleDisplay,
} from '../utils/profileCosmetics';
import { subscribeProfileAppearanceChange } from '../utils/profileAppearanceSync';
import {
  drawerBlurAndroidProps,
  drawerBlurIntensity,
  drawerMaterialTint,
  drawerTintOverlay,
} from '../theme/drawerPanelBlur';

const PROFILE_TITLE_ID_KEY = '@profile_title_id_v1';
const PROFILE_FRAME_ID_KEY = '@profile_frame_id_v1';
const PROFILE_HERO_BG_ID_KEY = '@profile_hero_bg_id_v1';

export type MainDrawerParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  Strategy: undefined;
  Advisor: undefined;
  Analytics: undefined;
  PortfolioHealth: undefined;
  Journal: undefined;
  News: { focusInstrumentQuery?: string; focusInstrumentLabel?: string } | undefined;
  Messenger: NavigatorScreenParams<MessengerStackParamList> | undefined;
  Settings: undefined;
};

export type RootStackParamList = {
  Main: NavigatorScreenParams<MainDrawerParamList> | undefined;
  Auth: undefined;
  Instrument: {
    market: Market;
    symbol: string;
    displaySymbol?: string;
    description?: string;
    /** Открыть полноэкранный график сразу после перехода (например, с доски). */
    openChartFullscreen?: boolean;
  };
  Trade: {
    market: Market;
    symbol: string;
    displaySymbol: string;
    name: string;
    side: TradeSide;
    orderMode?: 'market' | 'limit';
  };
  CompareInstruments: { market: Market };
  StickyDocumentViewer: { uri: string; fileName: string; format: JournalStickyDocumentFormat };
  WordDocumentEditor: { uri: string; fileName: string };
  PhotoEditor: { imageUri: string };
  PhotoGallery: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Drawer = createDrawerNavigator<MainDrawerParamList>();

/** Заголовок шапки Drawer для нижних вкладок. */
const MAIN_TAB_HEADER_TITLE: Record<keyof MainTabParamList, string> = {
  Finances: 'Портфель',
  Instruments: 'Рынок',
  Wallet: 'Финансы',
  Profile: 'Профиль',
};

function mainTabsDrawerTitle(route: Parameters<typeof getFocusedRouteNameFromRoute>[0]): string {
  const focused = getFocusedRouteNameFromRoute(route);
  if (focused != null && focused in MAIN_TAB_HEADER_TITLE) {
    return MAIN_TAB_HEADER_TITLE[focused as keyof MainTabParamList];
  }
  return MAIN_TAB_HEADER_TITLE.Finances;
}

function AppDrawer() {
  const { colors, tokens, transparentDrawer, isDark } = useTheme();
  const drawerActiveBg = transparentDrawer
    ? isDark
      ? 'rgba(255,255,255,0.08)'
      : 'rgba(0,0,0,0.06)'
    : colors.surfaceElevated;

  return (
    <Drawer.Navigator
      initialRouteName="MainTabs"
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={{
        headerShown: true,
        swipeEnabled: true,
        headerTransparent: false,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.headerSurface },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700', fontSize: 17 },
        sceneStyle: { backgroundColor: colors.bg },
        drawerStyle: {
          backgroundColor: transparentDrawer ? 'transparent' : colors.headerSurface,
          width: 280,
          maxWidth: '92%',
          borderTopRightRadius: 0,
          borderBottomRightRadius: 0,
        },
        drawerContentStyle: { flex: 1, backgroundColor: transparentDrawer ? 'transparent' : colors.headerSurface },
        overlayColor: 'rgba(0, 0, 0, 0.52)',
        drawerActiveTintColor: colors.blue,
        drawerInactiveTintColor: colors.muted,
        drawerActiveBackgroundColor: drawerActiveBg,
        drawerItemStyle: {
          borderRadius: tokens.radii.lg,
          marginHorizontal: tokens.space.md,
          marginVertical: tokens.space.xs,
          minHeight: 48,
          paddingLeft: tokens.space.sm,
        },
        drawerLabelStyle: {
          fontSize: tokens.typography.subtitle.fontSize,
          fontWeight: '600',
          marginLeft: 0,
        },
      }}
    >
      <Drawer.Screen
        name="MainTabs"
        component={MainTabsNavigator}
        options={({ route }) => ({ title: mainTabsDrawerTitle(route) })}
      />
      <Drawer.Screen name="Strategy" component={StrategyScreen} options={{ title: 'Стратегия' }} />
      <Drawer.Screen name="Advisor" component={AdvisorScreen} options={{ title: 'ИИ-тренер' }} />
      <Drawer.Screen name="Analytics" component={AnalyticsScreen} options={{ title: 'Аналитика' }} />
      <Drawer.Screen
        name="PortfolioHealth"
        component={PortfolioHealthScreen}
        options={{ title: 'Здоровье портфеля', drawerLabel: 'Здоровье портфеля' }}
      />
      <Drawer.Screen name="Journal" component={JournalScreen} options={{ title: 'Ежедневник' }} />
      <Drawer.Screen name="News" component={NewsScreen} options={{ title: 'Новости' }} />
      <Drawer.Screen
        name="Messenger"
        component={MessengerNavigator}
        options={{ title: 'Мессенджер', headerShown: false }}
      />
      <Drawer.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: 'Настройки', drawerLabel: 'Настройки' }}
      />
    </Drawer.Navigator>
  );
}

function CustomDrawerContent(props: DrawerContentComponentProps) {
  const { profile } = useAuth();
  const { ratingScoreOverride } = usePrefs();
  const { holdings, savings, transactions, portfolioInDisplay, usdRub } = usePortfolio();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors, mode, setMode, isDark, tokens, transparentDrawer } = useTheme();
  /** Подсветка кнопки день/ночь: явный режим или системный с учётом текущего разрешения */
  const lightThemeActive = mode === 'light' || (mode === 'system' && !isDark);
  const darkThemeActive = mode === 'dark' || (mode === 'system' && isDark);
  const ratingScale = useRef(new Animated.Value(0.96)).current;
  const titlePulse = useRef(new Animated.Value(1)).current;
  const [profileTitleId, setProfileTitleId] = useState('none');
  const [profileFrameId, setProfileFrameId] = useState('default');
  const [profileHeroBgId, setProfileHeroBgId] = useState('h_default');
  const [drawerHeroLayout, setDrawerHeroLayout] = useState<{ width: number; height: number } | null>(null);
  const drawerStatus = useDrawerStatus();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        profileHeader: {
          paddingHorizontal: tokens.space.lg,
          paddingTop: 0,
          paddingBottom: tokens.space.lg,
          backgroundColor: colors.headerSurface,
          overflow: 'hidden',
          position: 'relative',
        },
        avatar: {
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: colors.blue,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 0,
        },
        avatarWrap: {
          position: 'relative',
          alignSelf: 'flex-start',
        },
        ratingPill: {
          position: 'absolute',
          right: -10,
          bottom: -6,
          minWidth: 96,
          height: 26,
          borderRadius: 999,
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          backgroundColor: '#E5B84A',
          borderWidth: 1,
          borderColor: '#C9971E',
          shadowColor: '#A06B00',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.35,
          shadowRadius: 4,
          elevation: 4,
        },
        ratingText: { color: '#3F2A00', fontSize: 12, fontWeight: '800' },
        avatarText: { color: '#fff', fontWeight: '800', fontSize: 22 },
        avatarImage: { width: '100%', height: '100%' },
        nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'nowrap' },
        name: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '700' },
        email: { color: colors.muted, marginTop: 4 },
        dayNightRow: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
        dayNightBtn: {
          width: 44,
          height: 36,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.surfaceMuted,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        dayNightBtnOn: {
          borderColor: colors.blue,
          backgroundColor: colors.surfaceElevated,
        },
        divider: {
          height: StyleSheet.hairlineWidth,
          backgroundColor: colors.divider,
          marginVertical: tokens.space.sm,
          marginHorizontal: tokens.space.md,
        },
        drawerFooterSpacer: { flexGrow: 1, minHeight: tokens.space.lg },
      }),
    [colors, tokens]
  );

  const initials = profile?.fullName
    ? profile.fullName
        .split(' ')
        .map((x) => x[0])
        .filter(Boolean)
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : '';

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(ratingScale, {
          toValue: 1,
          duration: 280,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(ratingScale, {
          toValue: 1.03,
          duration: 1300,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(ratingScale, {
          toValue: 1,
          duration: 1300,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [ratingScale]);

  const baseUserScore = useMemo(() => {
    const equity = Math.max(0, portfolioInDisplay.totalEquity);
    const equityPoints = Math.min(500, Math.floor(equity / 10_000) * 15);
    const tradePoints = Math.min(220, transactions.length * 2);
    const diversificationPoints = Math.min(180, holdings.length * 18);
    const savingsPoints = Math.min(150, savings.filter((x) => x.status === 'open').length * 30);
    return equityPoints + tradePoints + diversificationPoints + savingsPoints;
  }, [portfolioInDisplay.totalEquity, transactions.length, holdings.length, savings]);
  const userScore = ratingScoreOverride ?? baseUserScore;

  const openSavingsCount = useMemo(() => savings.filter((x) => x.status === 'open').length, [savings]);

  const distinctMarketCount = useMemo(() => new Set(holdings.map((h) => h.market)).size, [holdings]);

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
  const effectiveHeroBg = useMemo(
    () => resolveEffectiveHeroBackground(profileHeroBgId, userScore, earnedAchievementIds),
    [profileHeroBgId, userScore, earnedAchievementIds]
  );
  const drawerAvatarBgSize = useMemo(() => 64 + effectiveFrame.padding * 2, [effectiveFrame.padding]);

  const ratingLevel = useMemo(() => computeRatingLevel(userScore), [userScore]);
  const rankVisual = useMemo(() => getRankVisual(ratingLevel), [ratingLevel]);
  const ratingText = `${ratingLevel} • ${userScore.toLocaleString('ru-RU')}`;
  const hasGoldName = userScore >= 700;
  const useDarkDrawerFg = effectiveHeroBg.id !== 'h_default' && effectiveHeroBg.heroTone === 'dark';
  const drawerFg = useDarkDrawerFg
    ? { primary: '#FFFFFF', muted: 'rgba(255,255,255,0.82)' }
    : { primary: colors.text, muted: colors.muted };

  const loadProfileAppearanceFromStorage = useCallback(async () => {
    try {
      const [rawTitle, rawFrame, rawHeroBg] = await Promise.all([
        AsyncStorage.getItem(PROFILE_TITLE_ID_KEY),
        AsyncStorage.getItem(PROFILE_FRAME_ID_KEY),
        AsyncStorage.getItem(PROFILE_HERO_BG_ID_KEY),
      ]);
      if (rawTitle === 'none' || rawTitle === null) setProfileTitleId('none');
      else if (typeof rawTitle === 'string' && rawTitle) setProfileTitleId(rawTitle);
      if (typeof rawFrame === 'string' && rawFrame) setProfileFrameId(rawFrame);
      if (typeof rawHeroBg === 'string' && rawHeroBg) setProfileHeroBgId(rawHeroBg);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadProfileAppearanceFromStorage();
  }, [loadProfileAppearanceFromStorage]);

  useEffect(() => {
    return subscribeProfileAppearanceChange(() => {
      void loadProfileAppearanceFromStorage();
    });
  }, [loadProfileAppearanceFromStorage]);

  useEffect(() => {
    if (drawerStatus === 'open') void loadProfileAppearanceFromStorage();
  }, [drawerStatus, loadProfileAppearanceFromStorage]);

  useEffect(() => {
    if (!titleDisplay.useGoldPulse) {
      titlePulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(titlePulse, {
          toValue: 1.04,
          duration: 1300,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(titlePulse, {
          toValue: 1,
          duration: 1300,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [titleDisplay.useGoldPulse, titlePulse]);

  const goToProfile = useCallback(() => {
    props.navigation.dispatch(
      CommonActions.navigate({
        name: 'MainTabs',
        params: { screen: 'Profile' as const },
        merge: true,
      })
    );
    InteractionManager.runAfterInteractions(() => {
      props.navigation.closeDrawer();
    });
  }, [props.navigation]);

  return (
    <View style={{ flex: 1, backgroundColor: transparentDrawer ? 'transparent' : colors.headerSurface }}>
      {transparentDrawer ? (
        <>
          <BlurView
            {...drawerBlurAndroidProps()}
            intensity={drawerBlurIntensity()}
            tint={drawerMaterialTint(isDark)}
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: drawerTintOverlay(isDark) }]}
          />
        </>
      ) : null}
      <DrawerContentScrollView
        {...props}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        bounces
        alwaysBounceVertical
        overScrollMode="always"
        {...(Platform.OS === 'ios' ? { decelerationRate: 'normal' as const } : {})}
        style={{ flex: 1, backgroundColor: transparentDrawer ? 'transparent' : colors.headerSurface }}
        contentContainerStyle={{
          paddingTop: 0,
          paddingBottom: Math.max(12, insets.bottom + 8),
          paddingStart: 0,
          paddingEnd: 0,
          flexGrow: 1,
          minHeight: windowHeight,
        }}
      >
      <TouchableOpacity
        activeOpacity={0.92}
        style={[
          styles.profileHeader,
          { paddingTop: insets.top + 14 },
          transparentDrawer ? { backgroundColor: 'transparent' } : null,
        ]}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          setDrawerHeroLayout({ width, height });
        }}
        onPress={goToProfile}
        accessibilityRole="button"
        accessibilityLabel="Перейти в профиль"
      >
        {drawerHeroLayout && effectiveHeroBg.id !== 'h_default' ? (
          <ProfileHeroBackgroundLayer width={drawerHeroLayout.width} height={drawerHeroLayout.height} def={effectiveHeroBg} />
        ) : null}
        <View style={styles.avatarWrap}>
          <View
            style={{
              marginBottom: 10,
              alignSelf: 'flex-start',
              padding: effectiveFrame.padding,
              borderRadius: effectiveFrame.borderRadius,
              borderWidth: effectiveFrame.borderWidth,
              borderColor: effectiveFrame.borderColor,
              overflow: 'hidden',
              position: 'relative',
            }}
          >
            {effectiveHeroBg.id !== 'h_default' ? (
              <View style={{ position: 'absolute', top: 0, left: 0, width: drawerAvatarBgSize, height: drawerAvatarBgSize }}>
                <ProfileHeroBackgroundLayer
                  width={drawerAvatarBgSize}
                  height={drawerAvatarBgSize}
                  def={effectiveHeroBg}
                />
              </View>
            ) : null}
            <View style={styles.avatar}>
              {profile?.photoUri ? (
                <Image source={{ uri: profile.photoUri }} style={styles.avatarImage} resizeMode="cover" />
              ) : initials ? (
                <Text style={styles.avatarText}>{initials}</Text>
              ) : (
                <Ionicons name="person-outline" size={32} color="#fff" />
              )}
            </View>
          </View>
          <Animated.View
            style={[
              styles.ratingPill,
              {
                backgroundColor: rankVisual.bg,
                borderColor: rankVisual.border,
                shadowColor: rankVisual.border,
              },
              { transform: [{ scale: ratingScale }] },
            ]}
          >
            <Ionicons name="star" size={12} color={rankVisual.icon} />
            <Text style={[styles.ratingText, { color: rankVisual.text }]}>{ratingText}</Text>
          </Animated.View>
        </View>
        {titleDisplay.label !== 'не выбран' ? (
          <View style={{ marginBottom: 8 }}>
            {titleDisplay.useGoldPulse ? (
              <Animated.Text
                style={{
                  fontSize: 13,
                  fontWeight: '800',
                  color: '#E7BE4E',
                  textShadowColor: rankVisual.glow,
                  textShadowOffset: { width: 0, height: 0 },
                  textShadowRadius: 10,
                  transform: [{ scale: titlePulse }],
                }}
              >
                {titleDisplay.locked ? `${titleDisplay.label} (закрыт)` : titleDisplay.label}
              </Animated.Text>
            ) : (
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '700',
                  color: drawerFg.primary,
                }}
              >
                {titleDisplay.locked ? `${titleDisplay.label} (закрыт)` : titleDisplay.label}
              </Text>
            )}
          </View>
        ) : null}
        <View style={styles.nameRow}>
          <Text
            style={[
              styles.name,
              !hasGoldName && { color: drawerFg.primary },
              hasGoldName && {
                color: '#E7BE4E',
                textShadowColor: '#F7E08C',
                textShadowOffset: { width: 0, height: 0 },
                textShadowRadius: 6,
              },
            ]}
            numberOfLines={2}
          >
            {profile?.fullName || 'Пользователь'}
          </Text>
          {profile?.identityVerified ? (
            <Ionicons name="checkmark-circle" size={22} color="#1a7f37" accessibilityLabel="Профиль верифицирован" />
          ) : (
            <Ionicons name="close-circle" size={22} color="#c62828" accessibilityLabel="Профиль не верифицирован" />
          )}
        </View>
        <Text style={[styles.email, { color: drawerFg.muted }]}>{profile?.email || '-'}</Text>
      </TouchableOpacity>

      <View
        style={{
          paddingHorizontal: tokens.space.lg,
          paddingBottom: tokens.space.lg,
          backgroundColor: transparentDrawer ? 'transparent' : colors.headerSurface,
        }}
        accessibilityRole="toolbar"
        accessibilityLabel="Тема: день или ночь"
      >
        <View style={styles.dayNightRow}>
          <Pressable
            style={[styles.dayNightBtn, lightThemeActive && styles.dayNightBtnOn]}
            onPress={() => setMode('light')}
            accessibilityRole="button"
            accessibilityLabel="Светлая тема"
            accessibilityState={{ selected: lightThemeActive }}
          >
            <Ionicons
              name="sunny"
              size={18}
              color={lightThemeActive ? '#E8A317' : drawerFg.muted}
            />
          </Pressable>
          <Pressable
            style={[styles.dayNightBtn, darkThemeActive && styles.dayNightBtnOn]}
            onPress={() => setMode('dark')}
            accessibilityRole="button"
            accessibilityLabel="Тёмная тема"
            accessibilityState={{ selected: darkThemeActive }}
          >
            <Ionicons
              name="moon"
              size={17}
              color={darkThemeActive ? '#9BB0FF' : drawerFg.muted}
            />
          </Pressable>
        </View>
      </View>

      <View style={styles.divider} />

      <DrawerItem
        label="Главная"
        icon={({ size, color }) => <DrawerIconPortfolio color={color} size={size ?? 22} />}
        onPress={() => props.navigation.navigate('MainTabs', { screen: 'Finances' })}
      />
      <DrawerItem
        label="Стратегия"
        icon={({ size, color }) => <DrawerIconStrategy color={color} size={size ?? 22} />}
        onPress={() => props.navigation.navigate('Strategy')}
      />
      <DrawerItem
        label="ИИ-тренер"
        icon={({ size, color }) => <DrawerIconAdvisor color={color} size={size ?? 22} />}
        onPress={() => props.navigation.navigate('Advisor')}
      />
      <DrawerItem
        label="Аналитика"
        icon={({ size, color }) => <DrawerIconAnalytics color={color} size={size ?? 22} />}
        onPress={() => props.navigation.navigate('Analytics')}
      />
      <DrawerItem
        label="Здоровье портфеля"
        icon={({ size, color }) => <Ionicons name="pulse-outline" size={size ?? 22} color={color} />}
        onPress={() => props.navigation.navigate('PortfolioHealth')}
      />
      <DrawerItem
        label="Ежедневник"
        icon={({ size, color }) => <Ionicons name="journal-outline" size={size ?? 22} color={color} />}
        onPress={() => props.navigation.navigate('Journal')}
      />
      <DrawerItem
        label="Мессенджер"
        icon={({ size, color }) => <Ionicons name="chatbubbles-outline" size={size ?? 22} color={color} />}
        onPress={() => props.navigation.navigate('Messenger')}
      />
      <DrawerItem
        label="Новости"
        icon={({ size, color }) => <DrawerIconNews color={color} size={size ?? 22} />}
        onPress={() => props.navigation.navigate('News')}
      />

      <View style={styles.drawerFooterSpacer} />

      <DrawerItem
        label="Настройки"
        icon={({ size, color }) => <DrawerIconSettings color={color} size={size ?? 22} />}
        onPress={() => props.navigation.navigate('Settings')}
      />
      </DrawerContentScrollView>
    </View>
  );
}

function OnboardingGate({ children }: { children: React.ReactNode }) {
  const { onboardingDone, completeOnboarding } = usePrefs();
  const { colors, modalBackdrop, modalSurface } = useTheme();

  return (
    <>
      {children}
      <Modal visible={!onboardingDone} transparent animationType="fade">
        <View style={[onboardingStyles.backdrop, { backgroundColor: modalBackdrop }]}>
          <View style={[onboardingStyles.card, { backgroundColor: modalSurface(colors.card), borderColor: colors.border }]}>
            <Text style={[onboardingStyles.title, { color: colors.text }]}>Добро пожаловать</Text>
            <Text style={[onboardingStyles.body, { color: colors.muted }]}>
              Котировки и новости подгружаются из внешних источников. Ознакомьтесь с разделами «Портфель», «Финансы» и
              «Рынок».
            </Text>
            <Pressable
              style={[onboardingStyles.btn, { backgroundColor: colors.blue }]}
              onPress={completeOnboarding}
            >
              <Text style={onboardingStyles.btnText}>Понятно</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const onboardingStyles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 24 },
  card: { borderRadius: 16, padding: 20, borderWidth: 1 },
  title: { fontSize: 22, fontWeight: '800', marginBottom: 12 },
  body: { fontSize: 15, lineHeight: 22, marginBottom: 18 },
  btn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});

export function RootNavigator() {
  const { loading, isAuthenticated } = useAuth();
  const { colors, isDark } = useTheme();
  const navTheme = useMemo(
    () => ({
      ...(isDark ? DarkTheme : DefaultTheme),
      colors: {
        ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
        primary: colors.blue,
        background: colors.bg,
        card: colors.card,
        text: colors.text,
        border: colors.border,
      },
    }),
    [colors, isDark]
  );

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.blue} />
      </View>
    );
  }

  return (
    <OnboardingGate>
      <NavigationContainer theme={navTheme}>
        <Stack.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: colors.headerSurface },
            headerTintColor: colors.text,
            headerTitleStyle: { fontWeight: '700', fontSize: 17 },
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          {!isAuthenticated ? (
            <Stack.Screen name="Auth" component={AuthScreen} options={{ headerShown: false }} />
          ) : (
            <>
              <Stack.Screen name="Main" component={AppDrawer} options={{ headerShown: false }} />
              <Stack.Screen name="Instrument" component={InstrumentScreen} options={{ title: 'Инструмент' }} />
              <Stack.Screen name="Trade" component={TradeScreen} options={{ title: 'Заявка' }} />
              <Stack.Screen
                name="CompareInstruments"
                component={CompareInstrumentsScreen}
                options={{ title: 'Сравнение тикеров' }}
              />
              <Stack.Screen
                name="StickyDocumentViewer"
                component={StickyDocumentViewerScreen}
                options={{ title: 'Документ', headerShown: false }}
              />
              <Stack.Screen
                name="WordDocumentEditor"
                component={WordDocumentEditorScreen}
                options={{ title: 'Word', headerShown: false }}
              />
              <Stack.Screen
                name="PhotoEditor"
                component={PhotoEditorScreen}
                options={{ title: 'Редактор фото', headerShown: false }}
              />
              <Stack.Screen name="PhotoGallery" component={PhotoGalleryScreen} options={{ title: 'Мои работы' }} />
            </>
          )}
        </Stack.Navigator>
      </NavigationContainer>
    </OnboardingGate>
  );
}
