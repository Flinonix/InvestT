import type { MaterialTopTabBarProps } from '@react-navigation/material-top-tabs';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SegmentedControl, type SegmentedItem } from '../components/ui/SegmentedControl';
import { useTheme } from '../context/ThemeContext';
import { getWalletChrome } from '../theme/walletChrome';
import type { WalletNavigatorParamList } from './WalletNavigator';

/**
 * Высота полосы под вырез: отступы + сегмент (без самого insets.top — он добавляется в `walletEmbeddedScrollPaddingTop`).
 */
export const WALLET_TAB_BAR_BODY = 60;

const ROUTE_ICONS: Record<keyof WalletNavigatorParamList, SegmentedItem['icon']> = {
  WalletFunds: 'wallet-outline',
  WalletSavings: 'trending-up-outline',
  WalletHistory: 'time-outline',
};

export function WalletTabBar({ state, descriptors, navigation }: MaterialTopTabBarProps) {
  const insets = useSafeAreaInsets();
  const { isDark, tokens } = useTheme();
  const chrome = useMemo(() => getWalletChrome(isDark), [isDark]);

  const items: SegmentedItem[] = useMemo(
    () =>
      state.routes.map((route) => {
        const options = descriptors[route.key]?.options;
        const label =
          options?.title ??
          (route.name === 'WalletHistory'
            ? 'История'
            : route.name === 'WalletFunds'
              ? 'Кошелёк'
              : 'Накопления');
        return {
          key: route.name,
          label,
          icon: ROUTE_ICONS[route.name as keyof WalletNavigatorParamList],
        };
      }),
    [descriptors, state.routes]
  );

  const value = state.routes[state.index]?.name ?? '';

  return (
    <View pointerEvents="box-none" style={styles.absoluteWrap}>
      <View
        style={[
          styles.strip,
          {
            paddingTop: Math.max(insets.top, tokens.space.sm) + 4,
            paddingBottom: 12,
          },
        ]}
      >
        <SegmentedControl
          items={items}
          value={value}
          accentColor={chrome.accent}
          filledAccent
          onChange={(key) => {
            const route = state.routes.find((r) => r.name === key);
            if (!route) return;
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (state.routes[state.index]?.name !== key && !event.defaultPrevented) {
              navigation.navigate(route.name as keyof WalletNavigatorParamList);
            }
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  absoluteWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
    elevation: 0,
  },
  strip: {
    backgroundColor: 'transparent',
    paddingHorizontal: 12,
  },
});
