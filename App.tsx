import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/context/AuthContext';
import { CardsProvider } from './src/context/CardsContext';
import { PrefsProvider } from './src/context/PrefsContext';
import { PortfolioProvider } from './src/context/PortfolioContext';
import { AchievementToastProvider } from './src/context/AchievementToastContext';
import { MilestoneCelebrationProvider } from './src/context/MilestoneCelebrationContext';
import { AppToastProvider } from './src/context/AppToastContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { WatchlistProvider } from './src/context/WatchlistContext';
import { RootNavigator } from './src/navigation/RootNavigator';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function ThemedStatusBar() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} animated={false} />;
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PrefsProvider>
          <ThemeProvider>
            <AppToastProvider>
              <AuthProvider>
                <CardsProvider>
                  <PortfolioProvider>
                    <AchievementToastProvider>
                      <MilestoneCelebrationProvider>
                        <WatchlistProvider>
                          <RootNavigator />
                          <ThemedStatusBar />
                        </WatchlistProvider>
                      </MilestoneCelebrationProvider>
                    </AchievementToastProvider>
                  </PortfolioProvider>
                </CardsProvider>
              </AuthProvider>
            </AppToastProvider>
          </ThemeProvider>
        </PrefsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
