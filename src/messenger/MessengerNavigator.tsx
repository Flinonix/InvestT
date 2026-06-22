import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useMemo } from 'react';
import { useTheme } from '../context/ThemeContext';
import { MessengerProvider } from './MessengerContext';
import { MessengerChatScreen } from './MessengerChatScreen';
import { MessengerTabNavigator } from './MessengerTabNavigator';
import type { MessengerStackParamList } from './messengerNavigation';
import { messengerPalette } from './messengerPalette';

const Stack = createNativeStackNavigator<MessengerStackParamList>();

function MessengerStackInner() {
  const { isDark } = useTheme();
  const pal = useMemo(() => messengerPalette(isDark), [isDark]);

  return (
    <Stack.Navigator
      initialRouteName="MessengerMain"
      screenOptions={{
        headerStyle: { backgroundColor: pal.listHeaderBg },
        headerTintColor: pal.accent,
        headerTitleStyle: { color: pal.title, fontWeight: '700', fontSize: 17 },
        contentStyle: { backgroundColor: pal.listBg },
      }}
    >
      <Stack.Screen
        name="MessengerMain"
        component={MessengerTabNavigator}
        options={{ headerShown: false }}
      />
      <Stack.Screen name="MessengerChat" component={MessengerChatScreen} />
    </Stack.Navigator>
  );
}

/** Стек: главный экран с табами и свайпами → переписка. */
export function MessengerNavigator() {
  return (
    <MessengerProvider>
      <MessengerStackInner />
    </MessengerProvider>
  );
}
