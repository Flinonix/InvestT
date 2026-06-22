import React, { useMemo, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabIconMarket, TabIconPortfolio, TabIconProfile, TabIconWallet } from '../components/NavIcons';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { getSoftUiRenderConfig } from '../theme/softUi';
import { TabBarLiquidGlassLayers } from '../theme/tabBarLiquidGlass';
import { getWalletChrome } from '../theme/walletChrome';
import { TAB_LABELS, TAB_NAMES } from './TabPagerContext';
import type { TabAnchorRect } from './tabBarQuickActions';

const ACTIVE_BLUE = '#3390ec';
const PILL_RADIUS = 32;

/** Нижняя капсула: подсветка через интерполяцию по дробному индексу PagerView — без React setState на каждом кадре. */
function TabItem({
  tabName,
  tabIndex,
  fractionalTabIndex,
  settledIndex,
  onPress,
  onLongPressAnchor,
}: {
  tabName: (typeof TAB_NAMES)[number];
  tabIndex: number;
  fractionalTabIndex: Animated.Value;
  settledIndex: number;
  onPress: () => void;
  onLongPressAnchor?: (layout: TabAnchorRect) => void;
}) {
  const tabWrapRef = useRef<View>(null);
  const { isDark, tokens, softUi, colors } = useTheme();
  const walletChrome = React.useMemo(() => getWalletChrome(isDark), [isDark]);

  const accentColor = tabName === 'Wallet' ? walletChrome.accent : softUi ? colors.blue : ACTIVE_BLUE;

  const pillOpacity = useMemo(
    () =>
      fractionalTabIndex.interpolate({
        inputRange: [tabIndex - 1, tabIndex, tabIndex + 1],
        outputRange: [0.52, 1, 0.52],
        extrapolate: 'clamp',
      }),
    [fractionalTabIndex, tabIndex]
  );

  const pillScale = useMemo(
    () =>
      fractionalTabIndex.interpolate({
        inputRange: [tabIndex - 1, tabIndex, tabIndex + 1],
        outputRange: [0.98, 1.06, 0.98],
        extrapolate: 'clamp',
      }),
    [fractionalTabIndex, tabIndex]
  );

  const sz = settledIndex === tabIndex ? 24 : 22;
  const icon =
    tabName === 'Profile' ? (
      <TabIconProfile color={accentColor} size={sz} />
    ) : tabName === 'Finances' ? (
      <TabIconPortfolio color={accentColor} size={sz} />
    ) : tabName === 'Instruments' ? (
      <TabIconMarket color={accentColor} size={sz} />
    ) : tabName === 'Wallet' ? (
      <TabIconWallet color={accentColor} size={sz} />
    ) : null;

  const handleLongPress = () => {
    if (!onLongPressAnchor) return;
    tabWrapRef.current?.measureInWindow((x, y, w, h) => {
      onLongPressAnchor({ pageX: x, pageY: y, width: w, height: h });
    });
  };

  return (
    <View ref={tabWrapRef} collapsable={false} style={S.tab}>
      <Pressable
        onPress={onPress}
        onLongPress={handleLongPress}
        delayLongPress={420}
        style={({ pressed }) => [S.tabInner, pressed && { opacity: 0.88 }]}
        accessibilityRole="tab"
        accessibilityLabel={TAB_LABELS[tabName]}
        accessibilityHint={onLongPressAnchor ? 'Долгое нажатие — быстрые переходы' : undefined}
        accessibilityState={{ selected: settledIndex === tabIndex }}
      >
        <Animated.View style={[S.pill, { opacity: pillOpacity, transform: [{ scale: pillScale }] }]}>
          {icon}
          <Text
            numberOfLines={1}
            style={[
              S.label,
              {
                color: accentColor,
                fontWeight: settledIndex === tabIndex ? '700' : '500',
                fontSize: tokens.typography.tab.fontSize,
              },
            ]}
          >
            {TAB_LABELS[tabName]}
          </Text>
        </Animated.View>
      </Pressable>
    </View>
  );
}

/** Нижняя капсула-таббар с прямыми props (без React Navigation BottomTabBarProps). */
export function TabBarDirect({
  fractionalTabIndex,
  settledIndex,
  onTabPress,
  onTabLongPress,
}: {
  /** Дробный индекс вкладки (position + offset) — обновляется из нативного PagerView без лишних ре-рендеров. */
  fractionalTabIndex: Animated.Value;
  /** Индекс после завершения жеста (onPageSelected) — для a11y и жирности подписи. */
  settledIndex: number;
  onTabPress: (index: number) => void;
  onTabLongPress?: (index: number, anchor: TabAnchorRect) => void;
}) {
  const insets = useSafeAreaInsets();
  const { isDark, softUi, colors, tokens, liquidGlass } = useTheme();
  const { reduceMotion } = usePrefs();
  const softCfg = softUi ? getSoftUiRenderConfig(tokens) : null;
  const useLiquid = liquidGlass && Platform.OS !== 'web';

  const capsuleBg = softUi ? colors.tabBar : isDark ? 'rgba(30, 44, 61, 0.92)' : 'rgba(235, 238, 243, 0.93)';
  const borderCol = softUi ? colors.tabBarBorder : isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.12)';
  const shadowOpacity = softUi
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
  const shadowRadius = softUi
    ? softCfg!.lite
      ? 7
      : softCfg!.intensity === 'strong'
        ? 14
        : 10
    : 10;
  const shadowOffsetY = softUi
    ? softCfg!.lite
      ? 2
      : softCfg!.intensity === 'strong'
        ? 4
        : 3
    : 3;
  const bottomPad = Math.max(insets.bottom, 8) + (Platform.OS === 'android' ? 6 : 10);

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, S.wrap]}>
      <View style={[S.outer, { paddingBottom: bottomPad }]}>
        <View
          style={[
            S.capsule,
            {
              backgroundColor: useLiquid ? 'transparent' : capsuleBg,
              borderColor: borderCol,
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
          {TAB_NAMES.map((name, index) => (
            <TabItem
              key={name}
              tabName={name}
              tabIndex={index}
              fractionalTabIndex={fractionalTabIndex}
              settledIndex={settledIndex}
              onPress={() => onTabPress(index)}
              onLongPressAnchor={
                onTabLongPress ? (layout) => onTabLongPress(index, layout) : undefined
              }
            />
          ))}
        </View>
      </View>
    </View>
  );
}

/** Экспортируем ключевые константы для совместимости с остальным кодом. */
export const FLOATING_TAB_BAR_EXTRA_PAD = 86;
export const FAB_GAP_ABOVE_TAB_BAR = 10;

const S = StyleSheet.create({
  wrap: { justifyContent: 'flex-end' },
  outer: { paddingHorizontal: 14 },
  capsule: {
    flexDirection: 'row',
    borderRadius: PILL_RADIUS,
    paddingVertical: 4,
    paddingHorizontal: 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.12)',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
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
