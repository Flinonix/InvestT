import type { DrawerScreenProps } from '@react-navigation/drawer';
import type { NavigatorScreenParams } from '@react-navigation/native';
import React, { useMemo } from 'react';
import type { MainDrawerParamList } from './RootNavigator';
import { TabPager } from './TabPager';
import { TabPagerProvider, TAB_NAMES, type TabName } from './TabPagerContext';
import type { WalletNavigatorParamList } from './WalletNavigator';

/** Экспортируем для совместимости с RootNavigator.tsx */
export type MainTabParamList = {
  Finances: undefined;
  Instruments: undefined;
  Wallet: NavigatorScreenParams<WalletNavigatorParamList> | undefined;
  Profile: undefined;
};

function initialTabIndexFromRoute(route: DrawerScreenProps<MainDrawerParamList, 'MainTabs'>['route']): number {
  const s = (route?.params as { screen?: TabName } | undefined)?.screen;
  if (!s) return 0;
  const i = TAB_NAMES.indexOf(s as TabName);
  return i >= 0 ? i : 0;
}

export function MainTabsNavigator({ route, navigation }: DrawerScreenProps<MainDrawerParamList, 'MainTabs'>) {
  const initialIdx = useMemo(() => initialTabIndexFromRoute(route), [route]);
  return (
    <TabPagerProvider initialIndex={initialIdx}>
      <TabPager route={route} mainTabsNavigation={navigation} initialPage={initialIdx} />
    </TabPagerProvider>
  );
}
