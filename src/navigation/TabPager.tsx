import React, { useCallback, useEffect, useState } from 'react';
import { NativeSyntheticEvent, Platform, StyleSheet, View } from 'react-native';
import type { CompositeNavigationProp, RouteProp } from '@react-navigation/native';
import { useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp, DrawerScreenProps } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MAIN_TAB_PAGER_OFFSCREEN } from '../utils/androidPerf';
import PagerView from 'react-native-pager-view';
import { HomeScreen } from '../screens/HomeScreen';
import { MarketsScreen } from '../screens/MarketsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { WalletNavigator } from './WalletNavigator';
import { TabBarDirect } from './FloatingTabBarDirect';
import { TAB_NAMES, useTabPager, type TabName } from './TabPagerContext';
import type { MainDrawerParamList, RootStackParamList } from './RootNavigator';
import { TabBarQuickActionsFab } from '../components/TabBarQuickActionsFab';
import type { TabAnchorRect, TabQuickActionId } from './tabBarQuickActions';
import { hapticLight } from '../utils/haptics';

type Props = {
  route?: RouteProp<MainDrawerParamList, 'MainTabs'>;
  mainTabsNavigation: DrawerScreenProps<MainDrawerParamList, 'MainTabs'>['navigation'];
  initialPage: number;
};

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

const SCREENS: React.ComponentType[] = [HomeScreen, MarketsScreen, WalletNavigator, ProfileScreen];

export function TabPager({ route, mainTabsNavigation, initialPage }: Props) {
  const nav = useNavigation<Nav>();
  const [quickFab, setQuickFab] = useState<{
    open: boolean;
    tab: TabName | null;
    anchor: TabAnchorRect | null;
  }>({ open: false, tab: null, anchor: null });
  const {
    mainPagerRef,
    fractionalTabIndex,
    currentIndex,
    navigateTo,
    navigateToName,
    syncPageFromPager,
    reportMainPagerScroll,
  } = useTabPager();

  /**
   * Синхронизация только по `route.params.screen` (дровер, deep link).
   * Нельзя зависеть от `currentIndex`: при тапе по таббару сначала обновляется пейджер,
   * а params ещё старые — эффект с `currentIndex` откатывал вкладку назад (мигание «Портфель → Профиль»).
   */
  const routeScreen = (route?.params as { screen?: TabName } | undefined)?.screen;
  useEffect(() => {
    if (!routeScreen) return;
    const idx = TAB_NAMES.indexOf(routeScreen as TabName);
    if (idx === -1) return;
    navigateTo(idx);
  }, [routeScreen, navigateTo]);

  const onPageSelected = useCallback(
    (e: NativeSyntheticEvent<{ position: number }>) => {
      const pos = e.nativeEvent.position;
      syncPageFromPager(pos);
      const name = TAB_NAMES[pos];
      if (name) {
        mainTabsNavigation.setParams({ screen: name });
      }
    },
    [syncPageFromPager, mainTabsNavigation]
  );

  const onPageScroll = useCallback(
    (e: NativeSyntheticEvent<{ position: number; offset: number }>) => {
      const { position, offset } = e.nativeEvent;
      reportMainPagerScroll(position, offset);
    },
    [reportMainPagerScroll]
  );

  const onTabLongPress = useCallback((index: number, anchor: TabAnchorRect) => {
    hapticLight();
    setQuickFab({ open: true, tab: TAB_NAMES[index] ?? null, anchor });
  }, []);

  const closeQuickFab = useCallback(() => {
    setQuickFab({ open: false, tab: null, anchor: null });
  }, []);

  const onQuickAction = useCallback(
    (id: TabQuickActionId) => {
      switch (id) {
        case 'analytics':
          nav.navigate('Analytics');
          break;
        case 'portfolioHealth':
          nav.navigate('PortfolioHealth');
          break;
        case 'advisor':
          nav.navigate('Advisor');
          break;
        case 'news':
          nav.navigate('News');
          break;
        case 'strategy':
          nav.navigate('Strategy');
          break;
        case 'compareMoex':
          nav.navigate('CompareInstruments', { market: 'moex' });
          break;
        case 'journal':
          nav.navigate('Journal');
          break;
        case 'settings':
          nav.navigate('Settings');
          break;
        default:
          break;
      }
    },
    [nav]
  );

  return (
    <View style={styles.root}>
      <PagerView
        ref={mainPagerRef}
        style={styles.pager}
        initialPage={Math.max(0, Math.min(TAB_NAMES.length - 1, initialPage))}
        scrollEnabled
        overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
        offscreenPageLimit={MAIN_TAB_PAGER_OFFSCREEN}
        onPageSelected={onPageSelected}
        onPageScroll={onPageScroll}
      >
        {SCREENS.map((Screen, index) => (
          <View key={TAB_NAMES[index]} style={styles.page} collapsable={false}>
            <Screen />
          </View>
        ))}
      </PagerView>
      <TabBarDirect
        fractionalTabIndex={fractionalTabIndex}
        settledIndex={currentIndex}
        onTabPress={navigateTo}
        onTabLongPress={onTabLongPress}
      />
      <TabBarQuickActionsFab
        visible={quickFab.open}
        tabName={quickFab.tab}
        anchor={quickFab.anchor}
        onClose={closeQuickFab}
        onSelect={onQuickAction}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  pager: {
    flex: 1,
  },
  page: {
    flex: 1,
  },
});
