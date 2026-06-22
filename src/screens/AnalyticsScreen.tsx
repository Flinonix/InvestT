import React, { useCallback, useRef, useState } from 'react';
import { NativeSyntheticEvent, Platform, Pressable, StyleSheet, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PortfolioAnalyticsAiPanel } from '../components/analytics/PortfolioAnalyticsAiPanel';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { useFundsStyles } from './fundsStyles';
import { AnalysisScreen } from './AnalysisScreen';
import { StatisticsScreen } from './StatisticsScreen';

const PAGE_COUNT = 3;

/**
 * Единый экран «Аналитика»: свайп между статистикой, анализом и ИИ; табы синхронны с пейджером.
 */
export function AnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const { colors, tokens } = useTheme();
  const { analyticsInitialPage, reduceMotion } = usePrefs();
  const initialPage = Math.max(0, Math.min(PAGE_COUNT - 1, analyticsInitialPage));
  const styles = useFundsStyles();
  const pagerRef = useRef<PagerView | null>(null);
  const indexRef = useRef(initialPage);
  const [visualIndex, setVisualIndex] = useState(initialPage);

  const onPageSelected = useCallback((e: NativeSyntheticEvent<{ position: number }>) => {
    const p = Math.max(0, Math.min(PAGE_COUNT - 1, e.nativeEvent.position));
    indexRef.current = p;
    setVisualIndex(p);
  }, []);

  const onPageScroll = useCallback((e: NativeSyntheticEvent<{ position: number; offset: number }>) => {
    const { position, offset } = e.nativeEvent;
    const v = Math.min(PAGE_COUNT - 1, Math.max(0, Math.round(position + offset)));
    setVisualIndex((prev) => (prev !== v ? v : prev));
  }, []);

  const goToPage = useCallback((index: number) => {
    const clamped = Math.max(0, Math.min(PAGE_COUNT - 1, index));
    if (indexRef.current === clamped) return;
    indexRef.current = clamped;
    setVisualIndex(clamped);
    pagerRef.current?.setPage(clamped);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View
        style={{
          paddingTop: Math.max(tokens.space.md, insets.top) + tokens.space.xs,
          paddingHorizontal: tokens.space.lg,
          paddingBottom: tokens.space.sm,
        }}
      >
        <View style={styles.fundsModeRow}>
          <View style={styles.fundsModeWrap} accessibilityRole="tablist">
            <Pressable
              style={[styles.fundsModeBtn, visualIndex === 0 && styles.fundsModeBtnOn]}
              onPress={() => goToPage(0)}
              accessibilityRole="tab"
              accessibilityState={{ selected: visualIndex === 0 }}
              accessibilityLabel="Статистика"
            >
              <Ionicons
                name="bar-chart-outline"
                size={22}
                color={visualIndex === 0 ? colors.text : colors.muted}
              />
            </Pressable>
            <Pressable
              style={[styles.fundsModeBtn, visualIndex === 1 && styles.fundsModeBtnOn]}
              onPress={() => goToPage(1)}
              accessibilityRole="tab"
              accessibilityState={{ selected: visualIndex === 1 }}
              accessibilityLabel="Анализ портфеля"
            >
              <Ionicons
                name="analytics-outline"
                size={22}
                color={visualIndex === 1 ? colors.text : colors.muted}
              />
            </Pressable>
            <Pressable
              style={[styles.fundsModeBtn, visualIndex === 2 && styles.fundsModeBtnOn]}
              onPress={() => goToPage(2)}
              accessibilityRole="tab"
              accessibilityState={{ selected: visualIndex === 2 }}
              accessibilityLabel="ИИ-аналитика"
            >
              <Ionicons name="sparkles" size={22} color={visualIndex === 2 ? colors.text : colors.muted} />
            </Pressable>
          </View>
        </View>
      </View>
      <PagerView
        ref={pagerRef}
        style={stylesPager.pager}
        initialPage={initialPage}
        scrollEnabled
        overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
        offscreenPageLimit={2}
        onPageSelected={onPageSelected}
        onPageScroll={reduceMotion ? undefined : onPageScroll}
      >
        <View key="statistics" style={stylesPager.page} collapsable={false}>
          <StatisticsScreen embedded />
        </View>
        <View key="analysis" style={stylesPager.page} collapsable={false}>
          <AnalysisScreen embedded />
        </View>
        <View key="ai" style={stylesPager.page} collapsable={false}>
          <PortfolioAnalyticsAiPanel />
        </View>
      </PagerView>
    </View>
  );
}

const stylesPager = StyleSheet.create({
  pager: { flex: 1 },
  page: { flex: 1 },
});
