import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { getWalletChrome } from '../theme/walletChrome';
import { FundsScreen } from '../screens/FundsScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { SavingsScreen } from '../screens/SavingsScreen';
import { WalletTabBar } from './WalletTabBar';

export type WalletNavigatorParamList = {
  WalletFunds: undefined;
  WalletSavings: undefined;
  WalletHistory: undefined;
};

const Tab = createMaterialTopTabNavigator<WalletNavigatorParamList>();

function HistoryWalletTab() {
  return <HistoryScreen walletEmbedded />;
}

function FundsWalletTab() {
  return <FundsScreen walletEmbedded />;
}

function SavingsWalletTab() {
  return <SavingsScreen walletEmbedded />;
}

export function WalletNavigator() {
  const { isDark } = useTheme();
  const chrome = useMemo(() => getWalletChrome(isDark), [isDark]);

  return (
    <View style={[styles.shell, { backgroundColor: chrome.bg }]}>
      <Tab.Navigator
        tabBar={(props) => <WalletTabBar {...props} />}
        screenOptions={{
          lazy: true,
          swipeEnabled: true,
          animationEnabled: true,
          sceneStyle: {
            backgroundColor: 'transparent',
          },
          tabBarStyle: {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            backgroundColor: 'transparent',
            elevation: 0,
            shadowOpacity: 0,
            borderBottomWidth: 0,
            zIndex: 30,
          },
        }}
      >
        <Tab.Screen name="WalletFunds" component={FundsWalletTab} options={{ title: 'Кошелёк' }} />
        <Tab.Screen name="WalletSavings" component={SavingsWalletTab} options={{ title: 'Накопления' }} />
        <Tab.Screen name="WalletHistory" component={HistoryWalletTab} options={{ title: 'История' }} />
      </Tab.Navigator>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1 },
});
