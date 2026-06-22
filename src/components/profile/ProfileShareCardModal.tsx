import { Ionicons } from '@expo/vector-icons';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import ViewShot from 'react-native-view-shot';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePrefs } from '../../context/PrefsContext';
import { useTheme } from '../../context/ThemeContext';
import { MedalVisual } from '../ProfileMedalVisual';
import { cardBase } from '../../theme/viewStyles';
import type { AchievementTier } from '../../utils/profileAchievements';
import {
  canUnlockEliteShareCardPresets,
  isEliteShareCardPreset,
  PROFILE_SHARE_CARD_BASE_PRESETS,
  PROFILE_SHARE_CARD_ELITE_PRESETS,
  PROFILE_SHARE_CARD_PRESET_LABELS,
  type ProfileShareCardNameMode,
  type ProfileShareCardPreset,
} from '../../utils/profileShareCardSettings';

const CARD_W = 320;
const CARD_H = 540;

export type ShareCardPinnedMedal = {
  id: string;
  tier: AchievementTier;
  icon: string;
  earned: boolean;
};

export type ProfileShareCardModalProps = {
  visible: boolean;
  onClose: () => void;
  rankLabel: string;
  streakDays: number;
  achievementLine: string | null;
  displayFirstName: string | null;
  displayFullName: string | null;
  photoUri?: string | null;
  /** Уже отформатированная строка капитала в валюте отображения */
  capitalLabel: string;
  pinnedMedals: ShareCardPinnedMedal[];
  /** Очки рейтинга (для доступа к пресетам S+) */
  userScore: number;
};

type CardPalette = {
  grad0: string;
  grad1: string;
  text: string;
  muted: string;
  accent: string;
  brand: string;
  footer: string;
  footerBorder: string;
  photoRing: string;
};

const PALETTES: Record<ProfileShareCardPreset, CardPalette> = {
  neon: {
    grad0: '#0b0f14',
    grad1: '#151c28',
    text: '#e8edf4',
    muted: '#8b95a3',
    accent: '#58a6ff',
    brand: '#8b95a3',
    footer: '#656d76',
    footerBorder: '#2d3640',
    photoRing: 'rgba(88,166,255,0.45)',
  },
  aurora: {
    grad0: '#12081f',
    grad1: '#0a2540',
    text: '#f4f0ff',
    muted: '#b8c5d9',
    accent: '#7dd3fc',
    brand: '#9ca3af',
    footer: '#94a3b8',
    footerBorder: 'rgba(125,211,252,0.28)',
    photoRing: 'rgba(125,211,252,0.55)',
  },
  minimal: {
    grad0: '#18181b',
    grad1: '#18181b',
    text: '#fafafa',
    muted: '#a1a1aa',
    accent: '#d4d4d8',
    brand: '#71717a',
    footer: '#71717a',
    footerBorder: '#3f3f46',
    photoRing: 'rgba(255,255,255,0.2)',
  },
  medals: {
    grad0: '#0a0908',
    grad1: '#1c1610',
    text: '#fff8f0',
    muted: '#d6bc8c',
    accent: '#fbbf24',
    brand: '#a78b5b',
    footer: '#9c8b76',
    footerBorder: 'rgba(251,191,36,0.35)',
    photoRing: 'rgba(251,191,36,0.5)',
  },
  investor: {
    grad0: '#0c1424',
    grad1: '#1a3a5c',
    text: '#f1f5f9',
    muted: '#94a3b8',
    accent: '#38bdf8',
    brand: '#64748b',
    footer: '#7c8aa0',
    footerBorder: 'rgba(56,189,248,0.35)',
    photoRing: 'rgba(56,189,248,0.5)',
  },
  s_gilded: {
    grad0: '#1a1208',
    grad1: '#3d2610',
    text: '#fff8ec',
    muted: '#d4a574',
    accent: '#f5d08a',
    brand: '#c9a066',
    footer: '#a08050',
    footerBorder: 'rgba(245,208,138,0.4)',
    photoRing: 'rgba(245,208,138,0.7)',
  },
  s_pulsar: {
    grad0: '#030711',
    grad1: '#0c1f33',
    text: '#e8f7ff',
    muted: '#7eb8d6',
    accent: '#5eead4',
    brand: '#60a5fa',
    footer: '#7dd3fc',
    footerBorder: 'rgba(94,234,212,0.45)',
    photoRing: 'rgba(96,165,250,0.6)',
  },
  s_paragon: {
    grad0: '#0f0a1a',
    grad1: '#2a1450',
    text: '#faf5ff',
    muted: '#c4b5fd',
    accent: '#e9d5ff',
    brand: '#a78bfa',
    footer: '#9ca3af',
    footerBorder: 'rgba(167,139,250,0.5)',
    photoRing: 'rgba(233,213,255,0.65)',
  },
};

function streakDaysLabel(n: number): string {
  const abs = Math.abs(Math.floor(n)) % 100;
  const d = abs % 10;
  if (abs >= 11 && abs <= 14) return `${n} дн.`;
  if (d === 1) return `${n} день`;
  if (d >= 2 && d <= 4) return `${n} дня`;
  return `${n} дн.`;
}

function layoutForPreset(preset: ProfileShareCardPreset): 'hero' | 'medals_top' | 'capital_top' | 'stack' {
  switch (preset) {
    case 'aurora':
    case 's_pulsar':
      return 'hero';
    case 'medals':
    case 's_gilded':
      return 'medals_top';
    case 'investor':
    case 's_paragon':
      return 'capital_top';
    default:
      return 'stack';
  }
}

function resolveName(
  mode: ProfileShareCardNameMode,
  first: string | null,
  full: string | null
): string | null {
  if (mode === 'hidden') return null;
  if (mode === 'full') {
    const t = full?.trim();
    return t && t.length > 0 ? t : first?.trim() ?? null;
  }
  const t = first?.trim();
  return t && t.length > 0 ? t : full?.trim() ?? null;
}

function CardGradientBg({ preset, palette }: { preset: ProfileShareCardPreset; palette: CardPalette }) {
  const gid = `share-grad-${preset}`;
  return (
    <Svg
      width={CARD_W}
      height={CARD_H}
      style={[StyleSheet.absoluteFillObject, { borderRadius: 20 }]}
      pointerEvents="none"
    >
      <Defs>
        <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={palette.grad0} />
          <Stop offset="1" stopColor={palette.grad1} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={CARD_W} height={CARD_H} rx="20" ry="20" fill={`url(#${gid})`} />
    </Svg>
  );
}

export function ProfileShareCardModal({
  visible,
  onClose,
  rankLabel,
  streakDays,
  achievementLine,
  displayFirstName,
  displayFullName,
  photoUri,
  capitalLabel,
  pinnedMedals,
  userScore,
}: ProfileShareCardModalProps) {
  const { colors, isDark, tokens, typography, softUi, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();
  const { profileShareCard, setProfileShareCard } = usePrefs();
  const shotRef = useRef<InstanceType<typeof ViewShot> | null>(null);
  const [busy, setBusy] = useState<'idle' | 'download' | 'share'>('idle');

  const eliteUnlocked = canUnlockEliteShareCardPresets(userScore);

  useEffect(() => {
    if (!visible) return;
    if (!eliteUnlocked && isEliteShareCardPreset(profileShareCard.preset)) {
      setProfileShareCard({ preset: 'neon' });
    }
  }, [visible, eliteUnlocked, profileShareCard.preset, setProfileShareCard]);

  const preset = profileShareCard.preset;
  const palette = PALETTES[preset];
  const layout = layoutForPreset(preset);
  const isMinimal = preset === 'minimal';
  const eliteCardFrame = eliteUnlocked && isEliteShareCardPreset(preset);

  const nameStr = useMemo(
    () => resolveName(profileShareCard.nameMode, displayFirstName, displayFullName),
    [profileShareCard.nameMode, displayFirstName, displayFullName]
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: {
          flex: 1,
          backgroundColor: modalBackdrop,
        },
        dimTap: {
          ...StyleSheet.absoluteFillObject,
        },
        centerWrap: {
          flex: 1,
          justifyContent: 'center',
          padding: tokens.space.md,
          zIndex: 2,
        },
        sheet: {
          ...cardBase(colors, isDark, tokens, softUi),
          borderRadius: tokens.radii.xxl,
          padding: tokens.space.lg,
          paddingTop: tokens.space.xl + 4,
          maxWidth: 440,
          width: '100%',
          alignSelf: 'center',
          backgroundColor: modalSurface(colors.bg),
          elevation: 14,
          maxHeight: '92%',
          position: 'relative',
        },
        sheetClose: {
          position: 'absolute',
          top: tokens.space.sm,
          right: tokens.space.sm,
          zIndex: 20,
          padding: 8,
        },
        sheetScroll: { maxHeight: '100%' },
        title: {
          ...typography.titleLarge,
          color: colors.text,
          marginBottom: tokens.space.sm,
          paddingRight: 44,
        },
        hint: { ...typography.bodyMuted, marginBottom: tokens.space.md },
        presetScroll: { marginBottom: tokens.space.md },
        presetChip: {
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderRadius: 12,
          borderWidth: 1,
          marginRight: 8,
          backgroundColor: colors.surfaceMuted,
          borderColor: colors.border,
        },
        presetChipOn: {
          backgroundColor: `${colors.blue}22`,
          borderColor: colors.blue,
        },
        presetChipText: { ...typography.bodySmall, fontWeight: '800', color: colors.text },
        presetChipTextOn: { color: colors.blue },
        toggleRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: tokens.space.sm,
          gap: tokens.space.md,
        },
        toggleLabel: { ...typography.bodySmall, flex: 1, color: colors.text },
        nameSeg: {
          flexDirection: 'row',
          borderRadius: 10,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: colors.border,
          marginBottom: tokens.space.md,
        },
        nameSegBtn: {
          flex: 1,
          paddingVertical: 8,
          alignItems: 'center',
          backgroundColor: colors.surfaceMuted,
        },
        nameSegBtnOn: { backgroundColor: `${colors.blue}28` },
        nameSegText: { fontSize: 12, fontWeight: '800', color: colors.muted },
        nameSegTextOn: { color: colors.blue },
        previewWrap: {
          alignItems: 'center',
          marginBottom: tokens.space.lg,
        },
        cardOuter: {
          width: CARD_W,
          height: CARD_H,
          borderRadius: 20,
          overflow: 'hidden',
        },
        cardInner: { flex: 1, width: CARD_W, height: CARD_H },
        cardPad: {
          flex: 1,
          padding: tokens.space.lg,
          justifyContent: 'space-between',
        },
        cardTopGrow: { flexGrow: 1 },
        photoRing: {
          borderWidth: 3,
          padding: 3,
          borderRadius: 999,
          marginBottom: 10,
        },
        photoImg: { width: 88, height: 88, borderRadius: 44 },
        photoPh: {
          width: 88,
          height: 88,
          borderRadius: 44,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(255,255,255,0.08)',
        },
        photoSmImg: { width: 56, height: 56, borderRadius: 28 },
        photoSmPh: {
          width: 56,
          height: 56,
          borderRadius: 28,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(255,255,255,0.1)',
        },
        rowNameCapital: {
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 8,
        },
        capitalHuge: { fontSize: 26, fontWeight: '900', marginTop: 4 },
        capitalNorm: { fontSize: 17, fontWeight: '800', marginTop: 6 },
        cardBrand: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
        cardName: { fontSize: 20, fontWeight: '800', marginTop: 10 },
        cardNameHero: { fontSize: 22, fontWeight: '900', marginTop: 6, textAlign: 'center' },
        cardRank: { fontSize: 56, fontWeight: '900', marginTop: isMinimal ? 8 : 10 },
        cardRankMin: { fontSize: 64, fontWeight: '900', marginTop: 6 },
        cardRankSub: { fontSize: 14, fontWeight: '700', marginTop: 4 },
        cardLine: { fontSize: 16, fontWeight: '700', marginTop: 8 },
        cardLineMuted: { fontSize: 13, marginTop: 10 },
        cardBottom: {
          paddingTop: tokens.space.md,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
        cardFooter: { fontSize: 11, textAlign: 'center' },
        actions: { flexDirection: 'row', gap: tokens.space.sm },
        btn: {
          flex: 1,
          paddingVertical: tokens.space.md,
          borderRadius: tokens.radii.lg,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          backgroundColor: colors.blue,
        },
        btnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
        btnGhost: {
          backgroundColor: colors.surfaceMuted,
          borderWidth: 1,
          borderColor: colors.border,
        },
        btnGhostText: { color: colors.text, fontWeight: '800', fontSize: 15 },
        medalsRow: {
          flexDirection: 'row',
          justifyContent: 'center',
          flexWrap: 'wrap',
          gap: 10,
          marginVertical: 8,
        },
      }),
    [colors, isDark, tokens, typography, softUi, isMinimal, modalBackdrop, modalSurface]
  );

  const capturePngUri = useCallback(async (): Promise<string | null> => {
    const uri = await shotRef.current?.capture?.();
    return uri ?? null;
  }, []);

  const downloadPng = useCallback(async () => {
    try {
      setBusy('download');
      const uri = await capturePngUri();
      if (!uri) {
        Alert.alert('Не удалось сохранить', 'Снимок карточки не создан. Попробуйте ещё раз.');
        return;
      }
      const perm = await MediaLibrary.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Нет доступа', 'Разрешите сохранение в галерею, чтобы записать PNG.');
        return;
      }
      await MediaLibrary.saveToLibraryAsync(uri);
      Alert.alert('Готово', 'Карточка сохранена в галерею в формате PNG.');
    } catch (e) {
      Alert.alert('Ошибка', e instanceof Error ? e.message : 'Не удалось сохранить файл');
    } finally {
      setBusy('idle');
    }
  }, [capturePngUri]);

  const share = useCallback(async () => {
    try {
      setBusy('share');
      const uri = await capturePngUri();
      if (!uri) {
        Alert.alert('Не удалось поделиться', 'Снимок карточки не создан. Попробуйте ещё раз.');
        return;
      }
      const can = await Sharing.isAvailableAsync();
      if (!can) {
        Alert.alert('Поделиться', 'На этом устройстве общий доступ к файлам недоступен.');
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: 'Поделиться карточкой (PNG)',
        UTI: 'public.png',
      });
    } catch (e) {
      Alert.alert('Ошибка', e instanceof Error ? e.message : 'Не удалось поделиться');
    } finally {
      setBusy('idle');
    }
  }, [capturePngUri]);

  const renderPhoto = (size: 'large' | 'small') => {
    if (!profileShareCard.showPhoto) return null;
    const ringStyle = [styles.photoRing, { borderColor: palette.photoRing }];
    const img =
      photoUri && photoUri.length > 0 ? (
        <Image
          source={{ uri: photoUri }}
          style={size === 'large' ? styles.photoImg : styles.photoSmImg}
          resizeMode="cover"
        />
      ) : (
        <View style={size === 'large' ? styles.photoPh : styles.photoSmPh}>
          <Ionicons name="person" size={size === 'large' ? 40 : 26} color={palette.muted} />
        </View>
      );
    if (size === 'large') {
      return (
        <View style={{ alignItems: 'center' }}>
          <View style={ringStyle}>{img}</View>
        </View>
      );
    }
    return <View style={ringStyle}>{img}</View>;
  };

  const rankFontStyle = isMinimal ? styles.cardRankMin : styles.cardRank;

  const rankBlock =
    profileShareCard.showRank && rankLabel ? (
      <View style={{ marginTop: layout === 'hero' ? 6 : 0 }}>
        <Text style={[rankFontStyle, { color: palette.text }]}>{rankLabel}</Text>
        <Text style={[styles.cardRankSub, { color: palette.accent }]}>ранг профиля</Text>
      </View>
    ) : null;

  const capitalBlock =
    profileShareCard.showCapital && capitalLabel ? (
      <View style={{ marginTop: layout === 'capital_top' ? 4 : 8 }}>
        <Text style={[styles.cardLineMuted, { color: palette.muted }]}>Капитал</Text>
        <Text
          style={[
            layout === 'capital_top' ? styles.capitalHuge : styles.capitalNorm,
            { color: palette.accent },
          ]}
          numberOfLines={2}
        >
          {capitalLabel}
        </Text>
      </View>
    ) : null;

  const medalsBlock =
    profileShareCard.showMedals && pinnedMedals.length > 0 ? (
      <View style={styles.medalsRow}>
        {pinnedMedals.slice(0, 4).map((m) => (
          <MedalVisual key={m.id} id={m.id} tier={m.tier} icon={m.icon} earned={m.earned} size={46} />
        ))}
      </View>
    ) : null;

  const streakBlock =
    profileShareCard.showStreak ? (
      <View style={{ marginTop: 6 }}>
        <Text style={[styles.cardLineMuted, { color: palette.muted }]}>Серия активности</Text>
        <Text style={[styles.cardLine, { color: palette.text }]}>{streakDaysLabel(streakDays)}</Text>
      </View>
    ) : null;

  const achievementBlock =
    profileShareCard.showAchievement && achievementLine ? (
      <View style={{ marginTop: 10 }}>
        <Text style={[styles.cardLineMuted, { color: palette.muted }]}>Достижение</Text>
        <Text style={[styles.cardLine, { color: palette.text }]} numberOfLines={2}>
          {achievementLine}
        </Text>
      </View>
    ) : null;

  const brandText = <Text style={[styles.cardBrand, { color: palette.brand }]}>INVESTT</Text>;

  const nameBlock =
    nameStr != null ? (
      layout === 'hero' ? (
        <Text style={[styles.cardNameHero, { color: palette.text }]} numberOfLines={2}>
          {nameStr}
        </Text>
      ) : (
        <Text style={[styles.cardName, { color: palette.text }]} numberOfLines={2}>
          {nameStr}
        </Text>
      )
    ) : null;

  const mainColumn = () => {
    switch (layout) {
      case 'hero':
        return (
          <View style={[styles.cardTopGrow, { alignItems: 'center' }]}>
            {brandText}
            {renderPhoto('large')}
            {nameBlock}
            {rankBlock}
            {capitalBlock}
            {medalsBlock}
            {streakBlock}
            {achievementBlock}
          </View>
        );
      case 'medals_top':
        return (
          <View style={styles.cardTopGrow}>
            {brandText}
            {medalsBlock}
            {nameBlock}
            {rankBlock}
            {capitalBlock}
            {streakBlock}
            {achievementBlock}
          </View>
        );
      case 'capital_top':
        return (
          <View style={styles.cardTopGrow}>
            {brandText}
            <View style={styles.rowNameCapital}>
              <View style={{ flex: 1, minWidth: 0 }}>{nameBlock}</View>
              {profileShareCard.showPhoto ? renderPhoto('small') : null}
            </View>
            {rankBlock}
            {capitalBlock}
            {medalsBlock}
            {streakBlock}
            {achievementBlock}
          </View>
        );
      default:
        return (
          <View style={styles.cardTopGrow}>
            {brandText}
            {nameBlock}
            {rankBlock}
            {capitalBlock}
            {medalsBlock}
            {streakBlock}
            {achievementBlock}
          </View>
        );
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.dimTap} onPress={onClose} accessibilityLabel="Закрыть" />
        <View style={[styles.centerWrap, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
          <View style={styles.sheet}>
            <Pressable
              style={styles.sheetClose}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Закрыть"
              hitSlop={12}
            >
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
            <ScrollView
              style={styles.sheetScroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.title}>Карточка для соцсетей</Text>
              <Text style={styles.hint}>
                Настройте вид: ранг, серия, достижения, капитал и ФИО — всё по желанию. Скачать или поделиться можно как
                PNG.
              </Text>

              <Text style={[typography.sectionOverline, { color: colors.muted, marginBottom: 8 }]}>Оформление</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.presetScroll}>
                {PROFILE_SHARE_CARD_BASE_PRESETS.map((id) => {
                  const on = profileShareCard.preset === id;
                  return (
                    <Pressable
                      key={id}
                      style={[styles.presetChip, on && styles.presetChipOn]}
                      onPress={() => setProfileShareCard({ preset: id })}
                    >
                      <Text style={[styles.presetChipText, on && styles.presetChipTextOn]}>
                        {PROFILE_SHARE_CARD_PRESET_LABELS[id]}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              {eliteUnlocked ? (
                <>
                  <Text
                    style={[
                      typography.sectionOverline,
                      { color: colors.muted, marginBottom: 8, marginTop: tokens.space.sm },
                    ]}
                  >
                    Эксклюзив ранга S
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.presetScroll}>
                    {PROFILE_SHARE_CARD_ELITE_PRESETS.map((id) => {
                      const on = profileShareCard.preset === id;
                      return (
                        <Pressable
                          key={id}
                          style={[
                            styles.presetChip,
                            on && styles.presetChipOn,
                            { borderColor: on ? '#c9a066' : colors.border },
                          ]}
                          onPress={() => setProfileShareCard({ preset: id })}
                        >
                          <Text style={[styles.presetChipText, on && styles.presetChipTextOn]}>
                            {PROFILE_SHARE_CARD_PRESET_LABELS[id]}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </>
              ) : (
                <Text
                  style={[
                    typography.bodySmall,
                    { color: colors.muted, marginTop: tokens.space.sm, marginBottom: tokens.space.md },
                  ]}
                >
                  На ранге S и выше (от 900 очков) открываются три особых оформления карточки.
                </Text>
              )}

              <View style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>Фото в кружке</Text>
                <Switch
                  value={profileShareCard.showPhoto}
                  onValueChange={(v) => setProfileShareCard({ showPhoto: v })}
                  trackColor={{ false: colors.border, true: `${colors.blue}88` }}
                  thumbColor={profileShareCard.showPhoto ? colors.blue : colors.muted}
                />
              </View>
              <Text style={[typography.bodySmall, { color: colors.muted, marginBottom: 6 }]}>Имя на карточке</Text>
              <View style={styles.nameSeg}>
                {(['hidden', 'first', 'full'] as const).map((mode) => {
                  const on = profileShareCard.nameMode === mode;
                  const label = mode === 'hidden' ? 'Скрыть' : mode === 'first' ? 'Имя' : 'ФИО';
                  return (
                    <Pressable
                      key={mode}
                      style={[styles.nameSegBtn, on && styles.nameSegBtnOn]}
                      onPress={() => setProfileShareCard({ nameMode: mode })}
                    >
                      <Text style={[styles.nameSegText, on && styles.nameSegTextOn]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>Показать капитал</Text>
                <Switch
                  value={profileShareCard.showCapital}
                  onValueChange={(v) => setProfileShareCard({ showCapital: v })}
                  trackColor={{ false: colors.border, true: `${colors.blue}88` }}
                  thumbColor={profileShareCard.showCapital ? colors.blue : colors.muted}
                />
              </View>
              <View style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>Ранг</Text>
                <Switch
                  value={profileShareCard.showRank}
                  onValueChange={(v) => setProfileShareCard({ showRank: v })}
                  trackColor={{ false: colors.border, true: `${colors.blue}88` }}
                  thumbColor={profileShareCard.showRank ? colors.blue : colors.muted}
                />
              </View>
              <View style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>Закреплённые медали</Text>
                <Switch
                  value={profileShareCard.showMedals}
                  onValueChange={(v) => setProfileShareCard({ showMedals: v })}
                  trackColor={{ false: colors.border, true: `${colors.blue}88` }}
                  thumbColor={profileShareCard.showMedals ? colors.blue : colors.muted}
                />
              </View>
              <View style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>Серия активности</Text>
                <Switch
                  value={profileShareCard.showStreak}
                  onValueChange={(v) => setProfileShareCard({ showStreak: v })}
                  trackColor={{ false: colors.border, true: `${colors.blue}88` }}
                  thumbColor={profileShareCard.showStreak ? colors.blue : colors.muted}
                />
              </View>
              <View style={[styles.toggleRow, { marginBottom: tokens.space.lg }]}>
                <Text style={styles.toggleLabel}>Строка достижения</Text>
                <Switch
                  value={profileShareCard.showAchievement}
                  onValueChange={(v) => setProfileShareCard({ showAchievement: v })}
                  trackColor={{ false: colors.border, true: `${colors.blue}88` }}
                  thumbColor={profileShareCard.showAchievement ? colors.blue : colors.muted}
                />
              </View>

              <View style={styles.previewWrap}>
                <ViewShot
                  ref={shotRef}
                  style={[
                    styles.cardOuter,
                    eliteCardFrame ? { borderWidth: 2, borderColor: `${palette.accent}aa` } : null,
                  ]}
                  options={{ format: 'png', quality: 0.95 }}
                >
                  <View style={styles.cardInner}>
                    <CardGradientBg preset={preset} palette={palette} />
                    <View style={styles.cardPad}>
                      {mainColumn()}
                      <View style={[styles.cardBottom, { borderTopColor: palette.footerBorder }]}>
                        <Text style={[styles.cardFooter, { color: palette.footer }]}>
                          {Platform.OS === 'ios' ? 'Сделано в приложении InvestТ' : 'InvestТ — портфель'}
                        </Text>
                      </View>
                    </View>
                  </View>
                </ViewShot>
              </View>

              <View style={styles.actions}>
                <Pressable
                  style={[styles.btn, styles.btnGhost]}
                  onPress={() => void downloadPng()}
                  disabled={busy !== 'idle'}
                  accessibilityRole="button"
                  accessibilityLabel="Скачать карточку в PNG"
                >
                  {busy === 'download' ? (
                    <ActivityIndicator color={colors.text} />
                  ) : (
                    <>
                      <Ionicons name="download-outline" size={18} color={colors.text} />
                      <Text style={[styles.btnGhostText, { marginLeft: 8 }]}>Скачать PNG</Text>
                    </>
                  )}
                </Pressable>
                <Pressable
                  style={styles.btn}
                  onPress={() => void share()}
                  disabled={busy !== 'idle'}
                  accessibilityRole="button"
                  accessibilityLabel="Поделиться карточкой в PNG"
                >
                  {busy === 'share' ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="share-outline" size={18} color="#fff" />
                      <Text style={[styles.btnText, { marginLeft: 8 }]}>Поделиться PNG</Text>
                    </>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </View>
    </Modal>
  );
}
