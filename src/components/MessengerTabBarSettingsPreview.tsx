import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { getSoftUiRenderConfig } from '../theme/softUi';
import {
  clampMessengerTabBarBgAlpha,
  clampMessengerTabBarRadius,
  clampMessengerTabBarShadow,
  messengerTabBarBackgroundColor,
  messengerTabBarBorderColor,
  normalizeMessengerTabBarStyle,
} from '../messenger/messengerTabBarConfig';

const LABELS = ['Чаты', 'Лента', 'Люди'] as const;
const ICONS: (keyof typeof Ionicons.glyphMap)[] = ['chatbubbles', 'albums', 'people'];

/**
 * Статичное превью нижнего таббара мессенджера в настройках (без навигации).
 */
export function MessengerTabBarSettingsPreview() {
  const {
    messengerTabBarStyle,
    messengerTabBarBgAlpha,
    messengerTabBarShadow,
    messengerTabBarRadius,
    reduceMotion,
  } = usePrefs();
  const { colors, softUi, isDark, tokens } = useTheme();
  const style = normalizeMessengerTabBarStyle(messengerTabBarStyle);
  const bgAlpha = clampMessengerTabBarBgAlpha(messengerTabBarBgAlpha);
  const shadowK = clampMessengerTabBarShadow(messengerTabBarShadow);
  const radius = clampMessengerTabBarRadius(messengerTabBarRadius);
  const softCfg = softUi ? getSoftUiRenderConfig(tokens) : null;
  const accent = softUi ? colors.blue : '#3390ec';
  const muted = softUi ? colors.muted : isDark ? '#8e8e93' : '#8e8e93';

  const barBg = messengerTabBarBackgroundColor(colors, softUi, isDark, bgAlpha);
  const borderCol = messengerTabBarBorderColor(colors, softUi, isDark);

  const baseShadowOpacity = softUi
    ? isDark
      ? softCfg!.lite
        ? 0.12
        : softCfg!.intensity === 'strong'
          ? 0.26
          : 0.18
      : softCfg!.lite
        ? 0.08
        : softCfg!.intensity === 'strong'
          ? 0.16
          : 0.11
    : isDark
      ? 0.22
      : 0.12;
  const shadowOpacity = baseShadowOpacity * shadowK * (reduceMotion ? 0.65 : 1);
  const shadowRadius =
    (softUi ? (softCfg!.lite ? 7 : softCfg!.intensity === 'strong' ? 14 : 10) : 10) * (0.65 + 0.35 * shadowK);
  const shadowOffsetY =
    (softUi ? (softCfg!.lite ? 2 : softCfg!.intensity === 'strong' ? 4 : 3) : 3) * (0.7 + 0.3 * shadowK);

  const classicShadow =
    softUi
      ? (isDark
          ? softCfg!.lite
            ? 0.08
            : softCfg!.intensity === 'strong'
              ? 0.18
              : 0.12
          : softCfg!.lite
            ? 0.06
            : softCfg!.intensity === 'strong'
              ? 0.14
              : 0.09) *
        shadowK *
        (reduceMotion ? 0.65 : 1)
      : 0;

  const preview =
    style === 'floating' ? (
      <View
        style={[
          S.capsule,
          {
            backgroundColor: barBg,
            borderColor: borderCol,
            borderRadius: radius,
            shadowOpacity,
            shadowRadius,
            shadowOffset: { width: 0, height: shadowOffsetY },
            shadowColor: '#000',
          },
        ]}
      >
        {LABELS.map((label, i) => {
          const active = i === 1;
          return (
            <View key={label} style={S.floatingTab}>
              <View style={[S.floatingPill, { opacity: active ? 1 : 0.55 }]}>
                <Ionicons name={ICONS[i]!} size={active ? 22 : 20} color={active ? accent : muted} />
                <Text
                  style={[
                    S.floatingLbl,
                    { color: active ? accent : muted, fontWeight: active ? '700' : '500' },
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    ) : (
      <View
        style={[
          S.classic,
          {
            backgroundColor: barBg,
            borderTopColor: borderCol,
            shadowOpacity: classicShadow,
            shadowRadius: softUi ? 6 * (0.6 + 0.4 * shadowK) : 0,
            shadowOffset: { width: 0, height: -2 },
            shadowColor: '#000',
          },
        ]}
      >
        {LABELS.map((label, i) => {
          const active = i === 1;
          return (
            <View key={label} style={S.classicTab}>
              <Ionicons name={ICONS[i]!} size={22} color={active ? accent : muted} />
              <Text style={[S.classicLbl, { color: active ? accent : muted }]} numberOfLines={1}>
                {label}
              </Text>
            </View>
          );
        })}
      </View>
    );

  return (
    <View style={S.wrap}>
      <Text style={[S.caption, { color: colors.muted }]}>Как будет выглядеть</Text>
      <View style={[S.phoneStrip, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
        {preview}
      </View>
    </View>
  );
}

const S = StyleSheet.create({
  wrap: { marginTop: 16, gap: 8 },
  caption: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  phoneStrip: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 14,
    overflow: 'hidden',
  },
  capsule: {
    flexDirection: 'row',
    paddingVertical: 4,
    paddingHorizontal: 2,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 0,
  },
  floatingTab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  floatingPill: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 20,
    gap: 2,
    width: '100%',
  },
  floatingLbl: { fontSize: 9, textAlign: 'center' },
  classic: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingBottom: 4,
  },
  classicTab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  classicLbl: { fontSize: 9, fontWeight: '600' },
});
