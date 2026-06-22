import type { CompositeNavigationProp } from '@react-navigation/native';
import { useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { useMilestoneCelebration } from '../context/MilestoneCelebrationContext';
import { usePortfolio } from '../context/PortfolioContext';
import { usePrefs } from '../context/PrefsContext';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import { cardElevation } from '../theme/elevation';
import { textInputBase } from '../theme/formControls';
import { MessengerTabBarSettingsPreview } from '../components/MessengerTabBarSettingsPreview';
import { SoftUiPreviewStrip } from '../components/SoftUiPreviewStrip';
import { SoftSurface } from '../components/ui/SoftSurface';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';
import { GlossarySheet } from '../components/GlossarySheet';
import { HintsSurfaceText } from '../components/HintsSurfaceText';
import { DEMO_START_RUB, DEMO_START_USD } from '../constants/demoPortfolio';
import { formatMoney, formatUsdt } from '../utils/format';
import { buildTransactionsCsv } from '../utils/exportTransactionsCsv';
import { buildFullBackupJson, parseFullBackupJson, applyAuxiliaryBackupFields } from '../utils/portfolioBackup';

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

const ADMIN_RANK_OPTIONS = [
  { label: 'E', score: 0 },
  { label: 'D', score: 180 },
  { label: 'C', score: 340 },
  { label: 'B', score: 520 },
  { label: 'A', score: 700 },
  { label: 'S', score: 900 },
  { label: 'S+', score: 930 },
  { label: 'S++', score: 1000 },
  { label: 'S+++', score: 1050 },
] as const;

const THEME_OPTIONS: { mode: ThemeMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { mode: 'light', label: 'Светлая', icon: 'sunny-outline' },
  { mode: 'dark', label: 'Тёмная', icon: 'moon-outline' },
  { mode: 'system', label: 'Как в системе', icon: 'phone-portrait-outline' },
];

export function SettingsScreen() {
  const nav = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const version = Constants.expoConfig?.version ?? '—';
  const {
    colors,
    mode,
    setMode,
    isDark,
    tokens,
    typography,
    softUi,
    setSoftUi,
    transparentDrawer,
    setTransparentDrawer,
    transparentModals,
    setTransparentModals,
    liquidGlass,
    setLiquidGlass,
    modalBackdrop,
    modalSurface,
  } = useTheme();
  const {
    setPin,
    clearPin,
    pinHash,
    savingsGoalRub,
    setSavingsGoalRub,
    dailyLimitRub,
    monthlyLimitRub,
    setDailyLimitRub,
    setMonthlyLimitRub,
    fontScale,
    setFontScale,
    addTemplate,
    portfolioDisplayCurrency,
    setPortfolioDisplayCurrency,
    ratingScoreOverride,
    setRatingScoreOverride,
    applyPrefsImport,
    hintsEnabled,
    setHintsEnabled,
    analyticsInitialPage,
    setAnalyticsInitialPage,
    reduceMotion,
    setReduceMotion,
    newsOnlyPortfolioWatchlist,
    setNewsOnlyPortfolioWatchlist,
    advisorAdviceOnly,
    setAdvisorAdviceOnly,
    advisorShowEducationalFooters,
    setAdvisorShowEducationalFooters,
    advisorAttachJournalCoach,
    setAdvisorAttachJournalCoach,
    softUiIntensity,
    setSoftUiIntensity,
    softUiLite,
    setSoftUiLite,
    messengerTabBarStyle,
    setMessengerTabBarStyle,
    messengerTabBarBgAlpha,
    setMessengerTabBarBgAlpha,
    messengerTabBarShadow,
    setMessengerTabBarShadow,
    messengerTabBarRadius,
    setMessengerTabBarRadius,
  } = usePrefs();
  const { celebrateRankFromAdminScore, resetAdminRatingTracking } = useMilestoneCelebration();
  const {
    rub,
    usd,
    usdtCrypto,
    deposit,
    depositUsdtCrypto,
    restoreBrokerStarterBalances,
    resetEntireDemoPortfolio,
    transactions,
    importPortfolioState,
  } = usePortfolio();

  const [goalStr, setGoalStr] = useState(savingsGoalRub != null ? String(savingsGoalRub) : '');
  const [dayLimitStr, setDayLimitStr] = useState(dailyLimitRub != null ? String(dailyLimitRub) : '');
  const [monthLimitStr, setMonthLimitStr] = useState(monthlyLimitRub != null ? String(monthlyLimitRub) : '');
  const [pinA, setPinA] = useState('');
  const [pinB, setPinB] = useState('');
  const [tplLabel, setTplLabel] = useState('');
  const [tplAmount, setTplAmount] = useState('');
  const [tplCardId, setTplCardId] = useState('');
  const [adminOpen, setAdminOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [adminRub, setAdminRub] = useState('');
  const [adminUsd, setAdminUsd] = useState('');
  const [adminUsdt, setAdminUsdt] = useState('');
  const versionTapRef = useRef({ n: 0, t: 0 });

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: {
          flex: 1,
          backgroundColor: colors.bg,
          paddingHorizontal: tokens.space.md,
          paddingTop: tokens.space.md,
        },
        title: {
          color: colors.text,
          fontSize: 26,
          fontWeight: '700',
          marginBottom: tokens.space.lg,
        },
        card: {
          padding: tokens.space.lg,
          marginBottom: tokens.space.md,
        },
        label: { color: colors.muted, fontSize: 13 },
        value: { color: colors.text, fontSize: 18, fontWeight: '600', marginTop: 4 },
        input: {
          ...textInputBase(colors, tokens, isDark, softUi),
          marginTop: tokens.space.sm,
        },
        link: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: tokens.space.lg,
          marginBottom: tokens.space.sm,
        },
        linkText: { color: colors.text, fontWeight: '600', fontSize: 16 },
        chevron: { color: colors.muted, fontSize: 22 },
        hint: { color: colors.muted, fontSize: 12, marginTop: tokens.space.lg },
        rowBtn: {
          marginTop: tokens.space.sm,
          minHeight: tokens.controls.minHeightButton,
          justifyContent: 'center',
          paddingVertical: tokens.space.md,
          borderRadius: tokens.radii.md,
          backgroundColor: colors.blue,
          alignItems: 'center',
        },
        rowBtnText: { color: '#fff', fontWeight: '800' },
        seg: { flexDirection: 'row', gap: tokens.space.sm, marginTop: tokens.space.sm, flexWrap: 'wrap' },
        segBtn: {
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.md,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        segOn: { borderColor: colors.blue, backgroundColor: colors.card },
        segText: { color: colors.muted, fontWeight: '700', fontSize: 13 },
        segTextOn: { color: colors.text },
        themePickRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.md,
          paddingVertical: tokens.space.md,
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.radii.md,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        },
        themePickRowOn: {
          borderColor: colors.blue,
          backgroundColor: colors.card,
        },
        themePickLabel: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '600' },
        themePickLabelOn: { color: colors.blue },
        adminBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          paddingHorizontal: tokens.space.lg,
          paddingTop: insets.top + tokens.space.sm,
          paddingBottom: insets.bottom + tokens.space.sm,
        },
        adminScroll: {
          flex: 1,
          width: '100%',
        },
        adminScrollContent: {
          flexGrow: 1,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
          paddingBottom: 4,
        },
        adminCard: {
          padding: tokens.space.lg,
          width: '100%',
          alignSelf: 'stretch',
          backgroundColor: modalSurface(colors.card),
          borderRadius: tokens.radii.xxl,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          overflow: 'hidden',
          ...cardElevation(isDark),
        },
        adminHeaderChip: {
          alignSelf: 'flex-start',
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 999,
          backgroundColor: `${colors.blue}22`,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: `${colors.blue}66`,
          marginBottom: 8,
        },
        adminHeaderChipText: { color: colors.blue, fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
        adminTitle: { color: colors.text, fontSize: 22, fontWeight: '900', marginBottom: 6 },
        adminSub: { color: colors.muted, fontSize: 12, marginBottom: 12, lineHeight: 18 },
        adminBalances: { color: colors.muted, fontSize: 13, marginBottom: 8, fontWeight: '600' },
        adminSection: {
          marginTop: 12,
          borderRadius: 12,
          backgroundColor: colors.surfaceMuted,
          padding: 12,
          overflow: 'hidden',
        },
        adminSectionFirst: { marginTop: 4 },
        adminSectionTitle: { color: colors.text, fontSize: 14, fontWeight: '900', marginBottom: 2 },
        adminSectionHint: { color: colors.muted, fontSize: 12, marginBottom: 8 },
        adminLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', marginTop: 8 },
        adminInput: {
          marginTop: 6,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: 10,
          padding: 12,
          color: colors.text,
          backgroundColor: colors.card,
          fontSize: 16,
        },
        adminBtn: {
          marginTop: 10,
          paddingVertical: 12,
          borderRadius: 10,
          backgroundColor: colors.blue,
          alignItems: 'center',
        },
        adminBtnText: { color: '#fff', fontWeight: '800' },
        adminClose: {
          marginTop: 16,
          paddingVertical: 12,
          borderRadius: 10,
          backgroundColor: colors.border,
          alignItems: 'center',
        },
        adminCloseText: { color: colors.text, fontWeight: '800' },
        adminRankRow: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          marginTop: 8,
          marginHorizontal: -4,
        },
        adminRankCell: {
          width: '33.333%',
          paddingHorizontal: 4,
          marginBottom: 8,
        },
        adminRankBtn: {
          width: '100%',
          minWidth: 0,
          paddingVertical: 10,
          paddingHorizontal: 4,
          borderRadius: 10,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.card,
          alignItems: 'center',
          justifyContent: 'center',
        },
        adminRankBtnOn: { borderColor: colors.blue, backgroundColor: `${colors.blue}1A` },
        adminRankBtnText: { color: colors.text, fontWeight: '800', fontSize: 12 },
      }),
    [colors, isDark, insets.top, insets.bottom, tokens, softUi, modalBackdrop, modalSurface]
  );

  const adminCardMinHeight = Math.max(420, windowHeight - insets.top - insets.bottom - 20);

  const onVersionTripleTap = () => {
    const now = Date.now();
    if (now - versionTapRef.current.t > 800) versionTapRef.current.n = 0;
    versionTapRef.current.t = now;
    versionTapRef.current.n += 1;
    if (versionTapRef.current.n >= 3) {
      versionTapRef.current.n = 0;
      setAdminOpen(true);
    }
  };

  const parseAmount = (s: string): number | null => {
    const n = parseFloat(s.replace(',', '.').trim());
    if (!Number.isFinite(n) || n <= 0) return null;
    return n;
  };

  const onExportCsv = async () => {
    try {
      const csv = buildTransactionsCsv(transactions);
      await Share.share({
        message: csv,
        title: 'investt-journal.csv',
      });
    } catch {
      Alert.alert('Экспорт', 'Не удалось открыть окно отправки.');
    }
  };

  const onExportFullBackup = async () => {
    try {
      const json = await buildFullBackupJson();
      await Share.share({ message: json, title: 'investt-backup.json' });
    } catch {
      Alert.alert('Бэкап', 'Не удалось подготовить или отправить файл.');
    }
  };

  const promptRestoreFromBackupText = (raw: string) => {
    const text = raw.trim();
    if (!text) {
      Alert.alert('Импорт', 'Нет данных для восстановления.');
      return;
    }
    const parsed = parseFullBackupJson(text);
    if ('error' in parsed) {
      Alert.alert('Импорт', parsed.error);
      return;
    }
    Alert.alert(
      'Восстановить из бэкапа?',
      'Текущие портфель, настройки и вспомогательные данные будут заменены.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Восстановить',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (parsed.portfolio != null) {
                const r = importPortfolioState(parsed.portfolio);
                if (!r.ok) {
                  Alert.alert('Ошибка', r.error);
                  return;
                }
              }
              if (parsed.prefs != null) applyPrefsImport(parsed.prefs);
              await applyAuxiliaryBackupFields(parsed);
              Alert.alert('Готово', 'Резервная копия применена.');
            })();
          },
        },
      ]
    );
  };

  const onImportFullBackup = () => {
    void (async () => {
      const text = (await Clipboard.getStringAsync()).trim();
      if (!text) {
        Alert.alert('Импорт', 'Скопируйте JSON резервной копии в буфер обмена.');
        return;
      }
      promptRestoreFromBackupText(text);
    })();
  };

  const onImportFullBackupFromFile = () => {
    void (async () => {
      try {
        const result = await DocumentPicker.getDocumentAsync({
          type: ['application/json', 'text/plain'],
          copyToCacheDirectory: true,
        });
        if (result.canceled) return;
        const uri = result.assets?.[0]?.uri;
        if (!uri) {
          Alert.alert('Импорт', 'Не удалось открыть файл.');
          return;
        }
        const text = await FileSystem.readAsStringAsync(uri);
        promptRestoreFromBackupText(text);
      } catch {
        Alert.alert('Импорт', 'Не удалось прочитать файл.');
      }
    })();
  };

  return (
    <>
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: 120 }}>
      <Text style={[typography.sectionOverline, { marginBottom: tokens.space.sm }]}>Интерфейс</Text>

      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.label}>Тема</Text>
        <Text style={[styles.hint, { marginTop: 4 }]}>
          Светлая и тёмная палитры; «как в системе» подстраивается под настройки телефона.
        </Text>
        {THEME_OPTIONS.map((opt, i) => (
          <Pressable
            key={opt.mode}
            style={[
              styles.themePickRow,
              mode === opt.mode && styles.themePickRowOn,
              { marginTop: i === 0 ? tokens.space.md : tokens.space.sm },
            ]}
            onPress={() => setMode(opt.mode)}
          >
            <Ionicons
              name={opt.icon}
              size={22}
              color={mode === opt.mode ? colors.blue : colors.muted}
            />
            <Text style={[styles.themePickLabel, mode === opt.mode && styles.themePickLabelOn]}>{opt.label}</Text>
            {mode === opt.mode ? (
              <Ionicons name="checkmark-circle" size={22} color={colors.blue} />
            ) : (
              <View style={{ width: 22 }} />
            )}
          </Pressable>
        ))}
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.label}>Soft UI</Text>
            <Text style={[styles.hint, { marginTop: 6 }]}>
              Мягкие тени и скругления, нежная палитра (неоморфные карточки и строки).
            </Text>
          </View>
          <Switch
            value={softUi}
            onValueChange={setSoftUi}
            trackColor={{ false: colors.border, true: isDark ? `${colors.blue}99` : `${colors.blue}cc` }}
            thumbColor={softUi ? colors.blue : colors.surfaceElevated}
            ios_backgroundColor={colors.border}
          />
        </View>
      </SoftSurface>

      {softUi ? (
        <SoftSurface variant="card" style={styles.card}>
          <Text style={styles.label}>Интенсивность теней</Text>
          <Text style={[styles.hint, { marginTop: 6 }]}>
            «Мягкий» — спокойный рельеф; «Контрастный» — глубже тени и заметная кайма.
          </Text>
          <View style={styles.seg}>
            <Pressable
              style={[styles.segBtn, softUiIntensity === 'soft' && styles.segOn]}
              onPress={() => setSoftUiIntensity('soft')}
            >
              <Text style={[styles.segText, softUiIntensity === 'soft' && styles.segTextOn]}>Мягкий</Text>
            </Pressable>
            <Pressable
              style={[styles.segBtn, softUiIntensity === 'strong' && styles.segOn]}
              onPress={() => setSoftUiIntensity('strong')}
            >
              <Text style={[styles.segText, softUiIntensity === 'strong' && styles.segTextOn]}>Контрастный</Text>
            </Pressable>
          </View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginTop: tokens.space.md,
            }}
          >
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={styles.label}>Лёгкие тени</Text>
              <Text style={[styles.hint, { marginTop: 6 }]}>
                Меньше размаха тени — быстрее отрисовка на слабых устройствах.
              </Text>
            </View>
            <Switch
              value={softUiLite}
              onValueChange={setSoftUiLite}
              trackColor={{ false: colors.border, true: isDark ? `${colors.blue}99` : `${colors.blue}cc` }}
              thumbColor={softUiLite ? colors.blue : colors.surfaceElevated}
              ios_backgroundColor={colors.border}
            />
          </View>
          <Text style={[styles.hint, { marginTop: 10 }]}>
            Опция «Уменьшить анимации» ниже на этом экране тоже облегчает тени Soft UI (как «Лёгкие тени»).
          </Text>
          <SoftUiPreviewStrip />
        </SoftSurface>
      ) : null}

      <SoftSurface variant="card" style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.label}>Прозрачное боковое меню</Text>
            <Text style={[styles.hint, { marginTop: 6 }]}>
              Включено — панель выезда слева с размытием фона; выключено — обычная непрозрачная подложка. Не мешает Soft UI.
            </Text>
          </View>
          <Switch
            value={transparentDrawer}
            onValueChange={setTransparentDrawer}
            trackColor={{ false: colors.border, true: isDark ? `${colors.blue}99` : `${colors.blue}cc` }}
            thumbColor={transparentDrawer ? colors.blue : colors.surfaceElevated}
            ios_backgroundColor={colors.border}
          />
        </View>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.label}>Прозрачные модальные окна</Text>
            <Text style={[styles.hint, { marginTop: 6 }]}>
              Включено — слабее затемнение фона за окном и слегка прозрачная подложка панелей (листы, карточки,
              диалоги). Действует на все модалки приложения.
            </Text>
          </View>
          <Switch
            value={transparentModals}
            onValueChange={setTransparentModals}
            trackColor={{ false: colors.border, true: isDark ? `${colors.blue}99` : `${colors.blue}cc` }}
            thumbColor={transparentModals ? colors.blue : colors.surfaceElevated}
            ios_backgroundColor={colors.border}
          />
        </View>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.label}>Таббар мессенджера</Text>
        <Text style={[styles.hint, { marginTop: 6 }]}>
          Плавающая капсула или классическая полоса. Прозрачность и тень — ползунками; превью внизу. Включите «Жидкое
          стекло» ниже, чтобы капсула размывала фон.
        </Text>
        <View style={styles.seg}>
          <Pressable
            style={[styles.segBtn, messengerTabBarStyle === 'floating' && styles.segOn]}
            onPress={() => setMessengerTabBarStyle('floating')}
          >
            <Text style={[styles.segText, messengerTabBarStyle === 'floating' && styles.segTextOn]}>Капсула</Text>
          </Pressable>
          <Pressable
            style={[styles.segBtn, messengerTabBarStyle === 'classic' && styles.segOn]}
            onPress={() => setMessengerTabBarStyle('classic')}
          >
            <Text style={[styles.segText, messengerTabBarStyle === 'classic' && styles.segTextOn]}>Полоса</Text>
          </Pressable>
        </View>

        <Text style={[styles.label, { marginTop: tokens.space.md }]}>Непрозрачность фона</Text>
        <Text style={[styles.hint, { marginTop: 4 }]}>
          {Math.round(messengerTabBarBgAlpha * 100)}% — меньше значение даёт более прозрачную подложку.
        </Text>
        <Slider
          style={{ width: '100%', height: 40, marginTop: 4 }}
          minimumValue={0.35}
          maximumValue={0.98}
          step={0.01}
          value={messengerTabBarBgAlpha}
          onValueChange={setMessengerTabBarBgAlpha}
          minimumTrackTintColor={colors.blue}
          maximumTrackTintColor={colors.border}
          thumbTintColor={colors.blue}
        />

        <Text style={[styles.label, { marginTop: tokens.space.sm }]}>Сила тени</Text>
        <Text style={[styles.hint, { marginTop: 4 }]}>{Math.round(messengerTabBarShadow * 100)}%</Text>
        <Slider
          style={{ width: '100%', height: 40, marginTop: 4 }}
          minimumValue={0}
          maximumValue={1}
          step={0.05}
          value={messengerTabBarShadow}
          onValueChange={setMessengerTabBarShadow}
          minimumTrackTintColor={colors.blue}
          maximumTrackTintColor={colors.border}
          thumbTintColor={colors.blue}
        />

        <Text
          style={[
            styles.label,
            { marginTop: tokens.space.sm, opacity: messengerTabBarStyle === 'floating' ? 1 : 0.45 },
          ]}
        >
          Скругление капсулы
        </Text>
        <Text
          style={[
            styles.hint,
            { marginTop: 4, opacity: messengerTabBarStyle === 'floating' ? 1 : 0.45 },
          ]}
        >
          Только для стиля «Капсула». Сейчас: {Math.round(messengerTabBarRadius)} px
        </Text>
        <Slider
          style={{
            width: '100%',
            height: 40,
            marginTop: 4,
            opacity: messengerTabBarStyle === 'floating' ? 1 : 0.4,
          }}
          minimumValue={22}
          maximumValue={40}
          step={1}
          value={messengerTabBarRadius}
          onValueChange={setMessengerTabBarRadius}
          disabled={messengerTabBarStyle !== 'floating'}
          minimumTrackTintColor={colors.blue}
          maximumTrackTintColor={colors.border}
          thumbTintColor={colors.blue}
        />

        <MessengerTabBarSettingsPreview />
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.label}>Жидкое стекло (iOS 26)</Text>
            <Text style={[styles.hint, { marginTop: 6 }]}>
              Размытие контента под нижней капсулой таббара на главной и в мессенджере — в духе Liquid Glass. На веб не
              применяется.
            </Text>
          </View>
          <Switch
            value={liquidGlass}
            onValueChange={setLiquidGlass}
            trackColor={{ false: colors.border, true: isDark ? `${colors.blue}99` : `${colors.blue}cc` }}
            thumbColor={liquidGlass ? colors.blue : colors.surfaceElevated}
            ios_backgroundColor={colors.border}
          />
        </View>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.label}>Подсказки</Text>
            <Text style={[styles.hint, { marginTop: 6 }]}>
              Показывать карточки с подсказками при заходе в разделы. После закрытия подсказка снова появится при следующем
              заходе на экран.
            </Text>
          </View>
          <Switch
            value={hintsEnabled}
            onValueChange={setHintsEnabled}
            trackColor={{ false: colors.border, true: isDark ? `${colors.blue}99` : `${colors.blue}cc` }}
            thumbColor={hintsEnabled ? colors.blue : colors.surfaceElevated}
            ios_backgroundColor={colors.border}
          />
        </View>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.label}>Экран «Аналитика»: вкладка по умолчанию</Text>
        <Text style={[styles.hint, { marginTop: 6 }]}>
          При открытии раздела сразу открывается выбранная вкладка (статистика, анализ или ИИ).
        </Text>
        <View style={styles.seg}>
          {(
            [
              { id: 0 as const, label: 'Статистика' },
              { id: 1 as const, label: 'Анализ' },
              { id: 2 as const, label: 'ИИ' },
            ] as const
          ).map((t) => (
            <Pressable
              key={t.id}
              style={[styles.segBtn, analyticsInitialPage === t.id && styles.segOn]}
              onPress={() => setAnalyticsInitialPage(t.id)}
            >
              <Text style={[styles.segText, analyticsInitialPage === t.id && styles.segTextOn]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.label}>Уменьшить анимации</Text>
            <Text style={[styles.hint, { marginTop: 6 }]}>
              Меньше пружин в нижней панели и плавности предпросмотра вкладок аналитики. При включённом Soft UI тени
              интерфейса становятся легче (как переключатель «Лёгкие тени»).
            </Text>
          </View>
          <Switch
            value={reduceMotion}
            onValueChange={setReduceMotion}
            trackColor={{ false: colors.border, true: isDark ? `${colors.blue}99` : `${colors.blue}cc` }}
            thumbColor={reduceMotion ? colors.blue : colors.surfaceElevated}
            ios_backgroundColor={colors.border}
          />
        </View>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.label}>Новости: только мои тикеры</Text>
            <Text style={[styles.hint, { marginTop: 6 }]}>
              В ленте оставлять статьи, где в тексте встречаются тикеры из портфеля и избранного (можно включить и в меню
              «+» на экране новостей).
            </Text>
          </View>
          <Switch
            value={newsOnlyPortfolioWatchlist}
            onValueChange={setNewsOnlyPortfolioWatchlist}
            trackColor={{ false: colors.border, true: isDark ? `${colors.blue}99` : `${colors.blue}cc` }}
            thumbColor={newsOnlyPortfolioWatchlist ? colors.blue : colors.surfaceElevated}
            ios_backgroundColor={colors.border}
          />
        </View>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.label}>ИИ: только советы</Text>
            <Text style={[styles.hint, { marginTop: 6 }]}>
              В чате ассистента не выполняются рыночные и лимитные сделки и ценовые уведомления из текста (заметки,
              экспорт и справки по-прежнему доступны).
            </Text>
          </View>
          <Switch
            value={advisorAdviceOnly}
            onValueChange={setAdvisorAdviceOnly}
            trackColor={{ false: colors.border, true: isDark ? `${colors.blue}99` : `${colors.blue}cc` }}
            thumbColor={advisorAdviceOnly ? colors.blue : colors.surfaceElevated}
            ios_backgroundColor={colors.border}
          />
        </View>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.label}>ИИ: подпись «симулятор»</Text>
            <Text style={[styles.hint, { marginTop: 6 }]}>
              В конце ответов dry-run и короткий дисклеймер у ответов через API: откуда данные и что это симулятор.
            </Text>
          </View>
          <Switch
            value={advisorShowEducationalFooters}
            onValueChange={setAdvisorShowEducationalFooters}
            trackColor={{ false: colors.border, true: isDark ? `${colors.blue}99` : `${colors.blue}cc` }}
            thumbColor={advisorShowEducationalFooters ? colors.blue : colors.surfaceElevated}
            ios_backgroundColor={colors.border}
          />
        </View>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.label}>ИИ-тренер: контекст из журнала</Text>
            <Text style={[styles.hint, { marginTop: 6 }]}>
              В запрос к модели подмешивается короткий фрагмент последней заметки ежедневника (только на устройстве), чтобы
              ответы лучше стыковались с вашими мыслями. Не заменяет снимок портфеля.
            </Text>
          </View>
          <Switch
            value={advisorAttachJournalCoach}
            onValueChange={setAdvisorAttachJournalCoach}
            trackColor={{ false: colors.border, true: isDark ? `${colors.blue}99` : `${colors.blue}cc` }}
            thumbColor={advisorAttachJournalCoach ? colors.blue : colors.surfaceElevated}
            ios_backgroundColor={colors.border}
          />
        </View>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.label}>Размер шрифта (весь интерфейс)</Text>
        <Text style={[styles.hint, { marginTop: 6 }]}>
          Влияет на подписи в нижней панели, заголовки экранов и основной текст в приложении.
        </Text>
        <View style={[styles.seg, { alignItems: 'center', justifyContent: 'space-between' }]}>
          <Pressable
            style={styles.segBtn}
            onPress={() => setFontScale(Math.round((fontScale - 0.05) * 100) / 100)}
            accessibilityLabel="Уменьшить размер шрифта"
          >
            <Text style={styles.segText}>A−</Text>
          </Pressable>
          <Text style={[styles.value, { marginTop: 0, fontSize: 20 }]}>{Math.round(fontScale * 100)}%</Text>
          <Pressable
            style={styles.segBtn}
            onPress={() => setFontScale(Math.round((fontScale + 0.05) * 100) / 100)}
            accessibilityLabel="Увеличить размер шрифта"
          >
            <Text style={styles.segText}>A+</Text>
          </Pressable>
        </View>
        <View style={styles.seg}>
          {([0.9, 1, 1.1, 1.2, 1.3, 1.4] as const).map((s) => (
            <Pressable key={s} style={[styles.segBtn, fontScale === s && styles.segOn]} onPress={() => setFontScale(s)}>
              <Text style={[styles.segText, fontScale === s && styles.segTextOn]}>{s === 1 ? '100%' : `${Math.round(s * 100)}%`}</Text>
            </Pressable>
          ))}
        </View>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.label}>Валюта сводки портфеля</Text>
        <Text style={styles.hint}>Итоги, кэш и позиции на главной в выбранной валюте; курс ЦБ для пересчёта.</Text>
        <View style={styles.seg}>
          {(['RUB', 'USD'] as const).map((c) => (
            <Pressable
              key={c}
              style={[styles.segBtn, portfolioDisplayCurrency === c && styles.segOn]}
              onPress={() => setPortfolioDisplayCurrency(c)}
            >
              <Text style={[styles.segText, portfolioDisplayCurrency === c && styles.segTextOn]}>
                {c === 'RUB' ? 'Рубли (₽)' : 'Доллары ($)'}
              </Text>
            </Pressable>
          ))}
        </View>
      </SoftSurface>

      <Text style={[typography.sectionOverline, { marginTop: tokens.space.md, marginBottom: tokens.space.sm }]}>
        Безопасность и данные
      </Text>

      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.label}>PIN для раздела «Кошелёк»</Text>
        <Text style={[styles.hint, { marginTop: 4 }]}>{pinHash ? 'PIN установлен' : 'Не задан'}</Text>
        <TextInput
          style={styles.input}
          placeholder="Новый PIN (мин. 4 цифры)"
          placeholderTextColor={colors.muted}
          secureTextEntry
          keyboardType="number-pad"
          value={pinA}
          onChangeText={setPinA}
        />
        <TextInput
          style={styles.input}
          placeholder="Повтор PIN"
          placeholderTextColor={colors.muted}
          secureTextEntry
          keyboardType="number-pad"
          value={pinB}
          onChangeText={setPinB}
        />
        <Pressable
          style={styles.rowBtn}
          onPress={() => {
            if (pinA.length < 4 || pinA !== pinB) {
              Alert.alert('PIN', 'Введите одинаковый PIN не короче 4 символов.');
              return;
            }
            setPin(pinA);
            setPinA('');
            setPinB('');
            Alert.alert('Готово', 'PIN сохранён');
          }}
        >
          <Text style={styles.rowBtnText}>Сохранить PIN</Text>
        </Pressable>
        {pinHash ? (
          <Pressable style={[styles.rowBtn, { marginTop: 8, backgroundColor: colors.border }]} onPress={() => clearPin()}>
            <Text style={[styles.rowBtnText, { color: colors.text }]}>Сбросить PIN</Text>
          </Pressable>
        ) : null}
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.label}>Цель накоплений (₽, отображается на главной)</Text>
        <TextInput
          style={styles.input}
          placeholder="Например 1000000"
          placeholderTextColor={colors.muted}
          keyboardType="decimal-pad"
          value={goalStr}
          onChangeText={setGoalStr}
          onBlur={() => {
            const n = parseFloat(goalStr.replace(',', '.'));
            if (!Number.isFinite(n) || n <= 0) setSavingsGoalRub(null);
            else setSavingsGoalRub(n);
          }}
        />
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.label}>Лимиты пополнений (₽, пусто = без лимита)</Text>
        <Text style={[styles.hint, { marginTop: 4 }]}>Учитываются только рублёвые пополнения по картам.</Text>
        <TextInput
          style={styles.input}
          placeholder="Суточный лимит"
          placeholderTextColor={colors.muted}
          keyboardType="decimal-pad"
          value={dayLimitStr}
          onChangeText={setDayLimitStr}
          onBlur={() => {
            const n = parseFloat(dayLimitStr.replace(',', '.'));
            setDailyLimitRub(Number.isFinite(n) && n > 0 ? n : null);
          }}
        />
        <TextInput
          style={styles.input}
          placeholder="Месячный лимит"
          placeholderTextColor={colors.muted}
          keyboardType="decimal-pad"
          value={monthLimitStr}
          onChangeText={setMonthLimitStr}
          onBlur={() => {
            const n = parseFloat(monthLimitStr.replace(',', '.'));
            setMonthlyLimitRub(Number.isFinite(n) && n > 0 ? n : null);
          }}
        />
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.label}>Восстановление демо-капитала</Text>
        <Text style={[styles.hint, { marginTop: 6 }]}>
          Данные портфеля хранятся только на устройстве. Если баланс обнулился из‑за сбоя, верните стартовые суммы на
          брокерских счетах. Восстановить прошлые бумаги без резервной копии нельзя.
        </Text>
        <Text style={[styles.value, { marginTop: 8 }]}>
          Сейчас: {formatMoney(rub, 'RUB')} · {formatMoney(usd, 'USD')} · USDT {formatUsdt(usdtCrypto)}
        </Text>
        <Pressable
          style={styles.rowBtn}
          onPress={() => {
            Alert.alert(
              'Вернуть деньги на счета',
              `Установить на брокерских счетах ${DEMO_START_RUB.toLocaleString('ru-RU')} ₽ и ${DEMO_START_USD.toLocaleString('en-US')} $ (как при первом запуске)? Позиции и накопления не изменятся.`,
              [
                { text: 'Отмена', style: 'cancel' },
                {
                  text: 'Восстановить',
                  onPress: () => {
                    restoreBrokerStarterBalances();
                    Alert.alert('Готово', 'Стартовые суммы зачислены на брокерские счета.');
                  },
                },
              ]
            );
          }}
        >
          <Text style={styles.rowBtnText}>
            Вернуть {DEMO_START_RUB.toLocaleString('ru-RU')} ₽ и {DEMO_START_USD.toLocaleString('en-US')} $
          </Text>
        </Pressable>
        <Pressable
          style={[styles.rowBtn, { marginTop: 8, backgroundColor: colors.border }]}
          onPress={() => {
            Alert.alert(
              'Полный сброс демо',
              'Сбросить портфель: стартовый кэш, удалить все позиции, сделки, накопления и лимитные заявки? Это действие нельзя отменить.',
              [
                { text: 'Отмена', style: 'cancel' },
                {
                  text: 'Сбросить всё',
                  style: 'destructive',
                  onPress: () => {
                    Alert.alert('Подтвердите', 'Точно удалить все данные демо-портфеля?', [
                      { text: 'Нет', style: 'cancel' },
                      {
                        text: 'Да, сбросить',
                        style: 'destructive',
                        onPress: () => {
                          resetEntireDemoPortfolio();
                          Alert.alert('Готово', 'Демо-портфель сброшен к стартовому состоянию.');
                        },
                      },
                    ]);
                  },
                },
              ]
            );
          }}
        >
          <Text style={[styles.rowBtnText, { color: colors.text }]}>Полный сброс демо-портфеля</Text>
        </Pressable>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.label}>Шаблон платежа (добавьте карту в «Кошелёк», затем укажите id карты)</Text>
        <TextInput
          style={styles.input}
          placeholder="Название"
          placeholderTextColor={colors.muted}
          value={tplLabel}
          onChangeText={setTplLabel}
        />
        <TextInput
          style={styles.input}
          placeholder="Сумма"
          placeholderTextColor={colors.muted}
          keyboardType="decimal-pad"
          value={tplAmount}
          onChangeText={setTplAmount}
        />
        <TextInput
          style={styles.input}
          placeholder="ID карты (из списка карт)"
          placeholderTextColor={colors.muted}
          value={tplCardId}
          onChangeText={setTplCardId}
        />
        <Pressable
          style={styles.rowBtn}
          onPress={() => {
            const n = parseFloat(tplAmount.replace(',', '.'));
            if (!tplLabel.trim() || !Number.isFinite(n) || n <= 0 || !tplCardId.trim()) {
              Alert.alert('Шаблон', 'Заполните название, сумму и id карты.');
              return;
            }
            addTemplate({ label: tplLabel.trim(), amount: n, currency: 'RUB', cardId: tplCardId.trim() });
            setTplLabel('');
            setTplAmount('');
            setTplCardId('');
            Alert.alert('Готово', 'Шаблон добавлен на экране «Кошелёк»');
          }}
        >
          <Text style={styles.rowBtnText}>Сохранить шаблон</Text>
        </Pressable>
      </SoftSurface>

      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.label}>Полная резервная копия</Text>
        <Text style={styles.hint}>
          JSON: портфель, настройки, кэш котировок, ценовые алерты, снимок «что если». Импорт — из файла или буфера
          обмена.
        </Text>
        <Pressable style={styles.rowBtn} onPress={() => void onExportFullBackup()}>
          <Text style={styles.rowBtnText}>Экспорт JSON</Text>
        </Pressable>
        <Pressable
          style={[styles.rowBtn, { marginTop: 8, backgroundColor: colors.border }]}
          onPress={onImportFullBackupFromFile}
        >
          <Text style={[styles.rowBtnText, { color: colors.text }]}>Импорт из файла</Text>
        </Pressable>
        <Pressable
          style={[styles.rowBtn, { marginTop: 8, backgroundColor: colors.border }]}
          onPress={onImportFullBackup}
        >
          <Text style={[styles.rowBtnText, { color: colors.text }]}>Импорт из буфера обмена</Text>
        </Pressable>
      </SoftSurface>

      <SoftSurface variant="card" as={Pressable} interactive style={styles.link} onPress={onExportCsv}>
        <Text style={styles.linkText}>Экспорт журнала (CSV)</Text>
        <Text style={styles.chevron}>›</Text>
      </SoftSurface>
      <SoftSurface variant="card" as={Pressable} interactive style={styles.link} onPress={() => setGlossaryOpen(true)}>
        <Text style={styles.linkText}>Глоссарий терминов</Text>
        <Text style={styles.chevron}>›</Text>
      </SoftSurface>

      <SoftSurface
        variant="card"
        as={Pressable}
        interactive
        style={styles.card}
        onPress={onVersionTripleTap}
        accessibilityHint="Тройное нажатие для служебного режима"
      >
        <Text style={styles.label}>Версия приложения</Text>
        <Text style={styles.value}>{version}</Text>
      </SoftSurface>
      <SoftSurface
        variant="card"
        as={Pressable}
        interactive
        style={styles.link}
        onPress={() => nav.navigate('MainTabs', { screen: 'Wallet', params: { screen: 'WalletSavings' } })}
      >
        <Text style={styles.linkText}>Накопительные счета</Text>
        <Text style={styles.chevron}>›</Text>
      </SoftSurface>
      <HintsSurfaceText style={styles.hint}>Основные разделы открываются через нижние вкладки.</HintsSurfaceText>
    </ScrollView>

    <GlossarySheet visible={glossaryOpen} onClose={() => setGlossaryOpen(false)} />

    <Modal
      visible={adminOpen}
      transparent
      animationType="fade"
      onRequestClose={() => setAdminOpen(false)}
    >
      <View style={styles.adminBackdrop}>
        <ScrollView
          style={styles.adminScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator
          contentContainerStyle={[
            styles.adminScrollContent,
            { minHeight: adminCardMinHeight },
          ]}
        >
          <View style={[styles.adminCard, { minHeight: adminCardMinHeight }]}>
            <View style={styles.adminHeaderChip}>
              <Text style={styles.adminHeaderChipText}>СЛУЖЕБНЫЙ РЕЖИМ</Text>
            </View>
            <Text style={styles.adminTitle}>Админ-панель</Text>
            <Text style={styles.adminSub}>
              Локальное зачисление на брокерские счета (отладка).
            </Text>
            <View style={[styles.adminSection, styles.adminSectionFirst]}>
              <Text style={styles.adminSectionTitle}>Форс рейтинга</Text>
              <Text style={styles.adminSectionHint}>Быстрый выбор ранга для теста интерфейса и наград.</Text>
              <Text style={[styles.adminBalances, { marginBottom: 0 }]}>
                Сейчас: {ratingScoreOverride == null ? 'авторасчёт' : `${ratingScoreOverride} очк.`}
              </Text>
              <View style={styles.adminRankRow}>
                {ADMIN_RANK_OPTIONS.map((opt) => {
                  const active = ratingScoreOverride === opt.score;
                  return (
                    <View key={opt.label} style={styles.adminRankCell}>
                      <Pressable
                        style={[styles.adminRankBtn, active && styles.adminRankBtnOn]}
                        onPress={() => {
                          setRatingScoreOverride(opt.score);
                          celebrateRankFromAdminScore(opt.score);
                          if (opt.score < 900) {
                            Alert.alert('Админ', `Принудительно установлен ранг ${opt.label} (${opt.score}+ очк.)`);
                          }
                        }}
                      >
                        <Text style={styles.adminRankBtnText}>{opt.label}</Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
              <Pressable
                style={[styles.adminBtn, { backgroundColor: colors.border }]}
                onPress={() => {
                  setRatingScoreOverride(null);
                  resetAdminRatingTracking();
                  Alert.alert('Админ', 'Рейтинг снова считается автоматически.');
                }}
              >
                <Text style={[styles.adminBtnText, { color: colors.text }]}>Сбросить форс рейтинга</Text>
              </Pressable>
            </View>

            <View style={styles.adminSection}>
              <Text style={styles.adminSectionTitle}>Пополнение счетов</Text>
              <Text style={styles.adminBalances}>
                Сейчас: {formatMoney(rub, 'RUB')} · {formatMoney(usd, 'USD')} · USDT {formatUsdt(usdtCrypto)}
              </Text>

              <Text style={styles.adminLabel}>Рублёвый счёт (₽)</Text>
              <TextInput
                style={styles.adminInput}
                placeholder="Сумма"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                value={adminRub}
                onChangeText={setAdminRub}
              />
              <Pressable
                style={styles.adminBtn}
                onPress={() => {
                  const n = parseAmount(adminRub);
                  if (n == null) {
                    Alert.alert('Админ', 'Введите положительное число');
                    return;
                  }
                  deposit('RUB', n);
                  setAdminRub('');
                  Alert.alert('Зачислено', `${formatMoney(n, 'RUB')} на рублёвый счёт`);
                }}
              >
                <Text style={styles.adminBtnText}>Зачислить ₽</Text>
              </Pressable>

              <Text style={styles.adminLabel}>Долларовый счёт ($)</Text>
              <TextInput
                style={styles.adminInput}
                placeholder="Сумма"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                value={adminUsd}
                onChangeText={setAdminUsd}
              />
              <Pressable
                style={styles.adminBtn}
                onPress={() => {
                  const n = parseAmount(adminUsd);
                  if (n == null) {
                    Alert.alert('Админ', 'Введите положительное число');
                    return;
                  }
                  deposit('USD', n);
                  setAdminUsd('');
                  Alert.alert('Зачислено', `${formatMoney(n, 'USD')} на долларовый счёт`);
                }}
              >
                <Text style={styles.adminBtnText}>Зачислить $</Text>
              </Pressable>

              <Text style={styles.adminLabel}>Счёт криптовалюты (USDT)</Text>
              <TextInput
                style={styles.adminInput}
                placeholder="Сумма USDT"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                value={adminUsdt}
                onChangeText={setAdminUsdt}
              />
              <Pressable
                style={styles.adminBtn}
                onPress={() => {
                  const n = parseAmount(adminUsdt);
                  if (n == null) {
                    Alert.alert('Админ', 'Введите положительное число');
                    return;
                  }
                  depositUsdtCrypto(n);
                  setAdminUsdt('');
                  Alert.alert('Зачислено', `${formatUsdt(n)} USDT на счёт криптовалюты`);
                }}
              >
                <Text style={styles.adminBtnText}>Зачислить USDT</Text>
              </Pressable>
            </View>

            <Pressable style={styles.adminClose} onPress={() => setAdminOpen(false)}>
              <Text style={styles.adminCloseText}>Закрыть</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
    </>
  );
}
