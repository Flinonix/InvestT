import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { SoftSurface } from '../components/ui/SoftSurface';
import { cardBase } from '../theme/viewStyles';
import { MessengerChatsScreen } from './MessengerChatsScreen';
import { MessengerFeedScreen } from './MessengerFeedScreen';
import { MessengerPeopleScreen } from './MessengerPeopleScreen';
import type { MessengerTabParamList } from './messengerNavigation';
import { messengerPalette } from './messengerPalette';
import { MessengerTabBarHost } from './MessengerTabBarHost';

const Tab = createMaterialTopTabNavigator<MessengerTabParamList>();

export function MessengerTabNavigator() {
  const insets = useSafeAreaInsets();
  const { isDark, softUi, colors, tokens } = useTheme();
  const pal = useMemo(() => messengerPalette(isDark), [isDark]);
  const cardStyle = useMemo(() => cardBase(colors, isDark, tokens, softUi), [colors, isDark, tokens, softUi]);

  const sceneBg = softUi ? colors.bg : pal.listBg;
  const heroText = softUi ? colors.text : pal.title;
  const heroHint = softUi ? colors.muted : pal.subtitle;

  return (
    <View style={[styles.shell, { backgroundColor: sceneBg }]}>
      <View
        style={[
          styles.heroPad,
          { paddingTop: Math.max(insets.top, 8), paddingHorizontal: tokens.space.md },
        ]}
      >
        <SoftSurface variant="card" style={[styles.heroCard, cardStyle]}>
          <Text style={[styles.heroTitle, { color: heroText }]}>Мессенджер</Text>
          <Text style={[styles.heroHint, { color: heroHint }]}>
            Свайп влево-вправо между разделами. Вид таббара и «Жидкое стекло» — в «Настройки».
          </Text>
        </SoftSurface>
      </View>
      <View style={styles.tabsFlex}>
        <Tab.Navigator
          tabBarPosition="bottom"
          tabBar={(props) => <MessengerTabBarHost {...props} />}
          screenOptions={{
            swipeEnabled: true,
            animationEnabled: true,
            sceneStyle: { backgroundColor: sceneBg },
          }}
        >
          <Tab.Screen name="MessengerTabChats" component={MessengerChatsScreen} options={{ title: 'Чаты' }} />
          <Tab.Screen name="MessengerTabFeed" component={MessengerFeedScreen} options={{ title: 'Лента' }} />
          <Tab.Screen name="MessengerTabPeople" component={MessengerPeopleScreen} options={{ title: 'Люди' }} />
        </Tab.Navigator>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1 },
  tabsFlex: { flex: 1, minHeight: 0 },
  heroPad: { paddingBottom: 10 },
  heroCard: { paddingVertical: 14, paddingHorizontal: 16 },
  heroTitle: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  heroHint: { fontSize: 13, marginTop: 6, lineHeight: 18 },
});