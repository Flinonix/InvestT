import { Ionicons } from '@expo/vector-icons';
import type { MaterialTopTabBarProps } from '@react-navigation/material-top-tabs';
import React, { useMemo } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { getSoftUiRenderConfig } from '../theme/softUi';
import { TabBarLiquidGlassLayers } from '../theme/tabBarLiquidGlass';
import type { MessengerTabParamList } from './messengerNavigation';
import {
  clampMessengerTabBarBgAlpha,
  clampMessengerTabBarRadius,
  clampMessengerTabBarShadow,
  messengerTabBarBackgroundColor,
  messengerTabBarBorderColor,
} from './messengerTabBarConfig';

const TAB_ICONS: Record<keyof MessengerTabParamList, keyof typeof Ionicons.glyphMap> = {
  MessengerTabChats: 'chatbubbles',
  MessengerTabFeed: 'albums',
  MessengerTabPeople: 'people',
};

function FloatingTabItem({
  tabIndex,
  position,
  settledIndex,
  label,
  iconName,
  accentColor,
  fontSize,
  onPress,
}: {
  tabIndex: number;
  position: Animated.AnimatedInterpolation<number>;
  settledIndex: number;
  label: string;
  iconName: keyof typeof Ionicons.glyphMap;
  accentColor: string;
  fontSize: number;
  onPress: () => void;
}) {
  const pillOpacity = useMemo(
    () =>
      position.interpolate({
        inputRange: [tabIndex - 1, tabIndex, tabIndex + 1],
        outputRange: [0.52, 1, 0.52],
        extrapolate: 'clamp',
      }),
    [position, tabIndex]
  );

  const pillScale = useMemo(
    () =>
      position.interpolate({
        inputRange: [tabIndex - 1, tabIndex, tabIndex + 1],
        outputRange: [0.98, 1.06, 0.98],
        extrapolate: 'clamp',
      }),
    [position, tabIndex]
  );

  const sz = settledIndex === tabIndex ? 24 : 22;

  return (
    <View style={S.tab}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [S.tabInner, pressed && { opacity: 0.88 }]}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: settledIndex === tabIndex }}
      >
        <Animated.View style={[S.pill, { opacity: pillOpacity, transform: [{ scale: pillScale }] }]}>
          <Ionicons name={iconName} size={sz} color={accentColor} />
          <Text
            numberOfLines={1}
            style={[
              S.label,
              {
                color: accentColor,
                fontWeight: settledIndex === tabIndex ? '700' : '500',
                fontSize,
              },
            ]}
          >
            {label}
          </Text>
        </Animated.View>
      </Pressable>
    </View>
  );
}

/** Плавающая капсула таббара мессенджера; синхронизация с `position` из TabView. */
export function MessengerFloatingTabBar({ state, descriptors, navigation, position }: MaterialTopTabBarProps) {
  const insets = useSafeAreaInsets();
  const { isDark, softUi, colors, tokens, liquidGlass } = useTheme();
  const {
    messengerTabBarBgAlpha,
    messengerTabBarShadow,
    messengerTabBarRadius,
    reduceMotion,
  } = usePrefs();
  const useLiquid = liquidGlass && Platform.OS !== 'web';
  const softCfg = softUi ? getSoftUiRenderConfig(tokens) : null;

  const bgAlpha = clampMessengerTabBarBgAlpha(messengerTabBarBgAlpha);
  const shadowK = clampMessengerTabBarShadow(messengerTabBarShadow);
  const radius = clampMessengerTabBarRadius(messengerTabBarRadius);

  const capsuleBg = messengerTabBarBackgroundColor(colors, softUi, isDark, bgAlpha);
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

  const bottomPad = Math.max(insets.bottom, 8) + (Platform.OS === 'android' ? 6 : 10);
  const accentColor = softUi ? colors.blue : '#3390ec';
  const fontSize = tokens.typography.tab.fontSize;

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, S.wrap]}>
      <View style={[S.outer, { paddingBottom: bottomPad }]}>
        <View
          style={[
            S.capsule,
            {
              backgroundColor: useLiquid ? 'transparent' : capsuleBg,
              borderColor: borderCol,
              borderRadius: radius,
              overflow: useLiquid ? 'hidden' : 'visible',
              shadowOpacity,
              shadowRadius,
              shadowOffset: { width: 0, height: shadowOffsetY },
              ...(softUi && softCfg!.intensity === 'strong' && !softCfg!.lite
                ? {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.82)',
                  }
                : {}),
            },
          ]}
        >
          {useLiquid ? <TabBarLiquidGlassLayers isDark={isDark} reduceMotion={reduceMotion} /> : null}
          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            const label =
              options.title ??
              (route.name === 'MessengerTabChats'
                ? 'Чаты'
                : route.name === 'MessengerTabFeed'
                  ? 'Лента'
                  : 'Люди');
            const iconName = TAB_ICONS[route.name as keyof MessengerTabParamList];
            return (
              <FloatingTabItem
                key={route.key}
                tabIndex={index}
                position={position}
                settledIndex={state.index}
                label={label}
                iconName={iconName}
                accentColor={accentColor}
                fontSize={fontSize}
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
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

const S = StyleSheet.create({
  wrap: { justifyContent: 'flex-end' },
  outer: { paddingHorizontal: 14 },
  capsule: {
    flexDirection: 'row',
    paddingVertical: 4,
    paddingHorizontal: 2,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    elevation: 0,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabInner: { alignItems: 'center', justifyContent: 'center', width: '100%' },
  pill: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 22,
    gap: 2,
    width: '100%',
  },
  label: { textAlign: 'center', letterSpacing: 0.1 },
});
