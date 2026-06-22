import { Ionicons } from '@expo/vector-icons';
import type { MaterialTopTabBarProps } from '@react-navigation/material-top-tabs';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { getSoftUiRenderConfig } from '../theme/softUi';
import type { MessengerTabParamList } from './messengerNavigation';
import { messengerPalette } from './messengerPalette';
import {
  clampMessengerTabBarBgAlpha,
  clampMessengerTabBarShadow,
  messengerTabBarBackgroundColor,
  messengerTabBarBorderColor,
} from './messengerTabBarConfig';

const TAB_ICONS: Record<keyof MessengerTabParamList, keyof typeof Ionicons.glyphMap> = {
  MessengerTabChats: 'chatbubbles',
  MessengerTabFeed: 'albums',
  MessengerTabPeople: 'people',
};

/** Классическая нижняя полоса (как раньше в мессенджере), с учётом Soft UI и прозрачности из настроек. */
export function MessengerBottomTabBar({ state, descriptors, navigation }: MaterialTopTabBarProps) {
  const insets = useSafeAreaInsets();
  const { isDark, softUi, colors, tokens } = useTheme();
  const { messengerTabBarBgAlpha, messengerTabBarShadow, reduceMotion } = usePrefs();
  const pal = useMemo(() => messengerPalette(isDark), [isDark]);
  const softCfg = softUi ? getSoftUiRenderConfig(tokens) : null;

  const bgAlpha = clampMessengerTabBarBgAlpha(messengerTabBarBgAlpha);
  const shadowK = clampMessengerTabBarShadow(messengerTabBarShadow);

  const barBg = softUi
    ? messengerTabBarBackgroundColor(colors, true, isDark, bgAlpha)
    : messengerTabBarBackgroundColor(colors, false, isDark, bgAlpha);
  const topBorder = softUi ? messengerTabBarBorderColor(colors, true, isDark) : pal.rowSeparator;

  const accent = softUi ? colors.blue : pal.accent;
  const muted = softUi ? colors.muted : pal.subtitle;

  const elevation = softUi ? Math.round(4 * shadowK * (reduceMotion ? 0.6 : 1)) : 0;
  const shadowOpacity = softUi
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

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: barBg,
          borderTopColor: topBorder,
          paddingBottom: Math.max(insets.bottom, 6),
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity,
          shadowRadius: softUi ? 6 * (0.6 + 0.4 * shadowK) : 0,
          elevation,
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const { options } = descriptors[route.key];
        const label =
          options.title ??
          (route.name === 'MessengerTabChats'
            ? 'Чаты'
            : route.name === 'MessengerTabFeed'
              ? 'Лента'
              : 'Люди');
        const color = focused ? accent : muted;
        const iconName = TAB_ICONS[route.name as keyof MessengerTabParamList];

        return (
          <Pressable
            key={route.key}
            accessibilityRole="button"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            style={({ pressed }) => [styles.tab, pressed && softUi && { opacity: 0.88 }]}
            onPress={() => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (state.index !== index && !event.defaultPrevented) {
                navigation.navigate(route.name);
              }
            }}
          >
            <Ionicons name={iconName} size={24} color={color} style={{ marginBottom: 2 }} />
            <Text style={[styles.label, { color }]} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  label: { fontSize: 11, fontWeight: '600' },
});
