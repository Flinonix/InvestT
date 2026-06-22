import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RANK_PROGRESSION_STEPS, RANK_SCORE_SOURCES } from '../constants/rankProgression';
import { useTheme } from '../context/ThemeContext';
import {
  computeRatingLevel,
  getRankVisual,
  RANK_SCORE_S,
  RANK_SCORE_S_PLUS,
  RANK_SCORE_S_PLUS2,
  RANK_SCORE_S_PLUS3,
} from '../utils/profileCosmetics';

type Props = {
  visible: boolean;
  onClose: () => void;
  userScore: number;
};

function statusLine(
  stepIndex: number,
  currentIdx: number,
  userScore: number,
  stepMin: number
): { text: string; tone: 'done' | 'here' | 'todo' | 'max' } {
  const last = RANK_PROGRESSION_STEPS.length - 1;
  if (
    stepIndex === last &&
    currentIdx === last &&
    userScore >= RANK_SCORE_S_PLUS3
  ) {
    return { text: 'Максимальный ранг в приложении', tone: 'max' };
  }
  if (stepIndex < currentIdx) {
    return { text: 'Ранг пройден', tone: 'done' };
  }
  if (stepIndex === currentIdx) {
    return { text: 'Ваш текущий ранг', tone: 'here' };
  }
  const need = Math.max(0, stepMin - userScore);
  return { text: `До этого ранга: ещё ${need.toLocaleString('ru-RU')} очков`, tone: 'todo' };
}

function useNextRankProgress(userScore: number) {
  return useMemo(() => {
    if (userScore >= RANK_SCORE_S_PLUS3) return { label: 'MAX' as const, target: RANK_SCORE_S_PLUS3, left: 0, progress: 1 };
    if (userScore >= RANK_SCORE_S_PLUS2)
      return {
        label: 'S+++' as const,
        target: RANK_SCORE_S_PLUS3,
        left: RANK_SCORE_S_PLUS3 - userScore,
        progress: (userScore - RANK_SCORE_S_PLUS2) / (RANK_SCORE_S_PLUS3 - RANK_SCORE_S_PLUS2),
      };
    if (userScore >= RANK_SCORE_S_PLUS)
      return {
        label: 'S++' as const,
        target: RANK_SCORE_S_PLUS2,
        left: RANK_SCORE_S_PLUS2 - userScore,
        progress: (userScore - RANK_SCORE_S_PLUS) / (RANK_SCORE_S_PLUS2 - RANK_SCORE_S_PLUS),
      };
    if (userScore >= RANK_SCORE_S)
      return {
        label: 'S+' as const,
        target: RANK_SCORE_S_PLUS,
        left: RANK_SCORE_S_PLUS - userScore,
        progress: (userScore - RANK_SCORE_S) / (RANK_SCORE_S_PLUS - RANK_SCORE_S),
      };
    if (userScore >= 700) return { label: 'S' as const, target: RANK_SCORE_S, left: RANK_SCORE_S - userScore, progress: (userScore - 700) / (RANK_SCORE_S - 700) };
    if (userScore >= 520) return { label: 'A' as const, target: 700, left: 700 - userScore, progress: (userScore - 520) / 180 };
    if (userScore >= 340) return { label: 'B' as const, target: 520, left: 520 - userScore, progress: (userScore - 340) / 180 };
    if (userScore >= 180) return { label: 'C' as const, target: 340, left: 340 - userScore, progress: (userScore - 180) / 160 };
    return { label: 'D' as const, target: 180, left: 180 - userScore, progress: userScore / 180 };
  }, [userScore]);
}

export function RankProgressionModal({ visible, onClose, userScore }: Props) {
  const { colors, isDark, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const listRef = useRef<FlatList<(typeof RANK_PROGRESSION_STEPS)[number]>>(null);

  const slideW = windowWidth;
  const listHeight = Math.min(360, Math.max(300, windowHeight * 0.38));
  const ratingLevel = useMemo(() => computeRatingLevel(userScore), [userScore]);
  const rankVisual = useMemo(() => getRankVisual(ratingLevel), [ratingLevel]);
  const nextRank = useNextRankProgress(userScore);

  const currentIdx = useMemo(() => {
    const i = RANK_PROGRESSION_STEPS.findIndex((s) => s.label === ratingLevel);
    return i >= 0 ? i : 0;
  }, [ratingLevel]);

  const [dotIndex, setDotIndex] = useState(currentIdx);
  const [carouselHintOpen, setCarouselHintOpen] = useState(false);

  useEffect(() => {
    if (visible) {
      setDotIndex(currentIdx);
      const t = requestAnimationFrame(() => {
        listRef.current?.scrollToIndex({ index: currentIdx, animated: false });
      });
      return () => cancelAnimationFrame(t);
    }
  }, [visible, currentIdx]);

  useEffect(() => {
    if (!visible) setCarouselHintOpen(false);
  }, [visible]);

  const onMomentumScrollEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const idx = Math.round(x / slideW);
    setDotIndex(Math.max(0, Math.min(RANK_PROGRESSION_STEPS.length - 1, idx)));
  }, [slideW]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        backdrop: {
          flex: 1,
        },
        dimTap: {
          ...StyleSheet.absoluteFillObject,
          backgroundColor: modalBackdrop,
        },
        sheetOuter: {
          ...StyleSheet.absoluteFillObject,
          justifyContent: 'flex-end',
          zIndex: 1,
        },
        sheet: {
          backgroundColor: modalSurface(colors.card),
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          paddingTop: 12,
          paddingBottom: 12 + insets.bottom,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          maxHeight: '88%',
        },
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 18,
          marginBottom: 4,
        },
        title: { color: colors.text, fontSize: 18, fontWeight: '900', flex: 1 },
        closeBtn: { padding: 8, marginRight: -4 },
        listWrap: { alignItems: 'center' },
        slide: {
          width: slideW,
          paddingHorizontal: 16,
          paddingVertical: 4,
        },
        card: {
          borderRadius: 18,
          padding: 18,
          borderWidth: 2,
          minHeight: 280,
        },
        rankHuge: { fontSize: 44, fontWeight: '900', letterSpacing: -1 },
        scoreRow: { marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
        scoreLabel: { fontSize: 13, fontWeight: '800' },
        flavor: { marginTop: 12, fontSize: 14, lineHeight: 21, fontWeight: '600' },
        statusPill: {
          marginTop: 14,
          alignSelf: 'flex-start',
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 12,
          borderWidth: 1,
        },
        statusText: { fontSize: 13, fontWeight: '800' },
        dotsRow: {
          flexDirection: 'row',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 6,
          marginTop: 10,
          marginBottom: 6,
        },
        dot: { width: 7, height: 7, borderRadius: 4 },
        dotOn: { width: 20, borderRadius: 8 },
        ratingScoreBlock: {
          paddingHorizontal: 20,
          marginTop: 4,
          marginBottom: 8,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
        },
        ratingScoreValue: { color: colors.text, fontSize: 17, fontWeight: '900' },
        ratingScoreLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', marginTop: 2 },
        helpIconBtn: { padding: 6, margin: -6 },
        progressSection: {
          paddingHorizontal: 18,
          marginBottom: 8,
        },
        progressMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
        progressLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', flex: 1 },
        progressValue: { color: colors.text, fontSize: 12, fontWeight: '800' },
        progressTrack: {
          height: 8,
          borderRadius: 999,
          backgroundColor: colors.border,
          overflow: 'hidden',
        },
        progressFill: { height: '100%', borderRadius: 999 },
        rewardsSection: {
          paddingHorizontal: 18,
          marginTop: 4,
          marginBottom: 4,
        },
        rewardsTitle: {
          color: colors.text,
          fontSize: 13,
          fontWeight: '900',
          marginBottom: 8,
        },
        rewardsScroll: { maxHeight: 140 },
        rewardLine: {
          color: colors.muted,
          fontSize: 13,
          lineHeight: 20,
          fontWeight: '600',
          marginBottom: 6,
        },
        hintModalRoot: {
          flex: 1,
        },
        hintDim: {
          ...StyleSheet.absoluteFillObject,
          backgroundColor: modalBackdrop,
        },
        hintCenter: {
          ...StyleSheet.absoluteFillObject,
          justifyContent: 'center',
          padding: 24,
          pointerEvents: 'box-none',
        },
        hintCard: {
          backgroundColor: modalSurface(colors.card),
          borderRadius: 16,
          padding: 18,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          zIndex: 1,
          maxHeight: '72%',
        },
        hintTitle: { color: colors.text, fontSize: 16, fontWeight: '900', marginBottom: 10 },
        hintScroll: { maxHeight: 320 },
        hintBullet: { color: colors.muted, fontSize: 14, lineHeight: 21, fontWeight: '600', marginTop: 8 },
        hintBtn: {
          marginTop: 16,
          alignSelf: 'stretch',
          paddingVertical: 12,
          borderRadius: 12,
          backgroundColor: colors.blue,
          alignItems: 'center',
        },
        hintBtnText: { color: '#fff', fontWeight: '900', fontSize: 15 },
      }),
    [colors, insets.bottom, slideW, modalBackdrop, modalSurface]
  );

  const renderItem = useCallback(
    ({ item, index }: { item: (typeof RANK_PROGRESSION_STEPS)[0]; index: number }) => {
      const rv = getRankVisual(item.label);
      const st = statusLine(index, currentIdx, userScore, item.minScore);
      const statusBg =
        st.tone === 'here'
          ? `${rv.progress}33`
          : st.tone === 'done'
            ? (isDark ? '#1a3d2e' : '#dcfce7')
            : st.tone === 'max'
              ? `${rv.progress}44`
              : (isDark ? colors.bg : '#fff5f5');
      const statusBorder =
        st.tone === 'here' ? rv.border : st.tone === 'done' ? '#22c55e' : st.tone === 'max' ? rv.border : colors.border;
      const statusColor =
        st.tone === 'here' ? rv.text : st.tone === 'done' ? '#16a34a' : st.tone === 'max' ? rv.text : colors.text;

      return (
        <View style={[styles.slide, { width: slideW }]}>
          <View style={[styles.card, { backgroundColor: rv.bg, borderColor: rv.border }]}>
            <Text style={[styles.rankHuge, { color: rv.text }]}>{item.label}</Text>
            <View style={styles.scoreRow}>
              <Ionicons name="trophy-outline" size={18} color={rv.icon} />
              <Text style={[styles.scoreLabel, { color: rv.text }]}>
                Порог:{' '}
                <Text style={{ fontWeight: '900' }}>
                  {item.minScore.toLocaleString('ru-RU')}+ очков рейтинга
                </Text>
              </Text>
            </View>
            <Text style={[styles.flavor, { color: rv.text, opacity: 0.92 }]}>{item.flavor}</Text>
            <View style={[styles.statusPill, { backgroundColor: statusBg, borderColor: statusBorder }]}>
              <Text style={[styles.statusText, { color: statusColor }]}>{st.text}</Text>
            </View>
          </View>
        </View>
      );
    },
    [currentIdx, isDark, colors.bg, colors.border, colors.text, slideW, styles, userScore]
  );

  const keyExtractor = useCallback((item: (typeof RANK_PROGRESSION_STEPS)[0]) => item.id, []);

  const onScrollToIndexFailed = useCallback(
    (info: { index: number; averageItemLength: number }) => {
      setTimeout(() => {
        listRef.current?.scrollToOffset({
          offset: info.averageItemLength * info.index,
          animated: false,
        });
      }, 100);
    },
    []
  );

  const progressPct = Math.max(6, Math.min(100, nextRank.progress * 100));

  const slideForRewards = RANK_PROGRESSION_STEPS[dotIndex] ?? RANK_PROGRESSION_STEPS[0];

  return (
    <>
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.backdrop}>
          <Pressable style={styles.dimTap} onPress={onClose} accessibilityLabel="Закрыть" accessibilityRole="button" />
          <View style={styles.sheetOuter} pointerEvents="box-none">
            <View style={styles.sheet}>
              <View style={styles.header}>
                <Text style={styles.title}>Прогрессия рангов</Text>
                <Pressable style={styles.closeBtn} onPress={onClose} accessibilityLabel="Закрыть">
                  <Ionicons name="close" size={28} color={colors.muted} />
                </Pressable>
              </View>

              <View style={styles.listWrap}>
                <FlatList
                  ref={listRef}
                  style={{ height: listHeight }}
                  data={RANK_PROGRESSION_STEPS}
                  horizontal
                  pagingEnabled
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                  showsHorizontalScrollIndicator={false}
                  keyExtractor={keyExtractor}
                  renderItem={renderItem}
                  getItemLayout={(_, index) => ({
                    length: slideW,
                    offset: slideW * index,
                    index,
                  })}
                  onMomentumScrollEnd={onMomentumScrollEnd}
                  onScrollToIndexFailed={onScrollToIndexFailed}
                  decelerationRate="fast"
                />
              </View>

              <View style={styles.dotsRow}>
                {RANK_PROGRESSION_STEPS.map((s, i) => (
                  <View
                    key={s.id}
                    style={[
                      styles.dot,
                      dotIndex === i && styles.dotOn,
                      {
                        backgroundColor: dotIndex === i ? colors.blue : colors.border,
                      },
                    ]}
                  />
                ))}
              </View>

              <View style={styles.ratingScoreBlock}>
                <View style={{ alignItems: 'center' }}>
                  <Text style={styles.ratingScoreValue}>
                    {userScore.toLocaleString('ru-RU')} очков рейтинга
                  </Text>
                  <Text style={styles.ratingScoreLabel}>текущий счёт</Text>
                </View>
                <Pressable
                  style={styles.helpIconBtn}
                  onPress={() => setCarouselHintOpen(true)}
                  accessibilityLabel="Как считаются очки рейтинга"
                  hitSlop={10}
                >
                  <Ionicons name="help-circle-outline" size={26} color={colors.blue} />
                </Pressable>
              </View>

              <View style={styles.progressSection}>
                <View style={styles.progressMeta}>
                  <Text style={styles.progressLabel} numberOfLines={1}>
                    {nextRank.label === 'MAX'
                      ? 'Максимальный ранг'
                      : `Прогресс до ранга ${nextRank.label}`}
                  </Text>
                  <Text style={styles.progressValue}>
                    {nextRank.label === 'MAX' ? '—' : `${nextRank.left.toLocaleString('ru-RU')} очк. до порога`}
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${progressPct}%`,
                        backgroundColor: rankVisual.progress,
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.rewardsSection}>
                <Text style={styles.rewardsTitle}>Награды ранга {slideForRewards.label}</Text>
                <ScrollView
                  style={styles.rewardsScroll}
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {slideForRewards.rewards.map((line, ri) => (
                    <Text key={`rw-${slideForRewards.id}-${ri}`} style={styles.rewardLine}>
                      • {line}
                    </Text>
                  ))}
                </ScrollView>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={carouselHintOpen} transparent animationType="fade" onRequestClose={() => setCarouselHintOpen(false)}>
        <View style={styles.hintModalRoot}>
          <Pressable style={styles.hintDim} onPress={() => setCarouselHintOpen(false)} accessibilityLabel="Закрыть подсказку" />
          <View style={styles.hintCenter}>
            <View style={styles.hintCard}>
              <Text style={styles.hintTitle}>Как считаются очки рейтинга</Text>
              <ScrollView style={styles.hintScroll} showsVerticalScrollIndicator keyboardShouldPersistTaps="handled">
                {RANK_SCORE_SOURCES.map((line, li) => (
                  <Text key={`hint-${li}`} style={[styles.hintBullet, li === 0 && { marginTop: 0 }]}>
                    • {line}
                  </Text>
                ))}
              </ScrollView>
              <Pressable style={styles.hintBtn} onPress={() => setCarouselHintOpen(false)}>
                <Text style={styles.hintBtnText}>Понятно</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}
