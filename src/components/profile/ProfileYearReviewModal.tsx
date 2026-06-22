import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { cardBase } from '../../theme/viewStyles';
import type { YearReviewResult } from '../../utils/profileYearReview';

type Props = {
  visible: boolean;
  onClose: () => void;
  data: YearReviewResult;
};

export function ProfileYearReviewModal({ visible, onClose, data }: Props) {
  const { colors, isDark, tokens, typography, softUi, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();

  const styles = React.useMemo(
    () =>
      StyleSheet.create({
        root: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        dimTap: {
          ...StyleSheet.absoluteFillObject,
        },
        sheet: {
          ...cardBase(colors, isDark, tokens, softUi),
          width: '100%',
          maxHeight: '92%',
          borderTopLeftRadius: tokens.radii.xxl,
          borderTopRightRadius: tokens.radii.xxl,
          paddingBottom: insets.bottom + tokens.space.lg,
          paddingHorizontal: tokens.space.lg,
          paddingTop: tokens.space.md,
          backgroundColor: modalSurface(colors.bg),
          zIndex: 2,
          elevation: 12,
        },
        headerRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: tokens.space.sm,
        },
        title: { ...typography.title, flex: 1, color: colors.text },
        closeBtn: { padding: tokens.space.sm },
        hero: {
          ...cardBase(colors, isDark, tokens, softUi),
          padding: tokens.space.lg,
          borderRadius: tokens.radii.xl,
          backgroundColor: colors.surfaceMuted,
          marginBottom: tokens.space.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        heroEmoji: { fontSize: 40, marginBottom: tokens.space.sm },
        heroTitle: { color: colors.text, fontWeight: '900', fontSize: 22, marginBottom: 4 },
        heroSub: { color: colors.muted, fontSize: 14, lineHeight: 20 },
        row: {
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: tokens.space.md,
          paddingVertical: tokens.space.md,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
        rowLast: { borderBottomWidth: 0 },
        rowIcon: { marginTop: 2 },
        rowText: { flex: 1 },
        rowLabel: { color: colors.muted, fontSize: 13, fontWeight: '600' },
        rowValue: { color: colors.text, fontSize: 16, fontWeight: '800', marginTop: 4 },
        footnote: { color: colors.muted, fontSize: 11, marginTop: tokens.space.lg, lineHeight: 16 },
      }),
    [colors, isDark, insets.bottom, tokens, typography, softUi, modalBackdrop, modalSurface]
  );

  const flowNote =
    data.bestMonthFlowRub != null
      ? `${data.bestMonthFlowRub >= 0 ? '+' : ''}${Math.round(data.bestMonthFlowRub).toLocaleString('ru-RU')} ₽ (поток сделок)`
      : '—';

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.dimTap} onPress={onClose} accessibilityRole="button" accessibilityLabel="Закрыть" />
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Итоги {data.year}</Text>
            <Pressable style={styles.closeBtn} onPress={onClose} accessibilityLabel="Закрыть">
              <Ionicons name="close" size={28} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.hero}>
              <Text style={styles.heroEmoji}>📊</Text>
              <Text style={styles.heroTitle}>Ваш год в приложении</Text>
              <Text style={styles.heroSub}>
                Оценка «лучшего месяца» — по чистому денежному потоку сделок (продажи минус покупки) в ₽-экв.; это не
                гарантированная доходность.
              </Text>
            </View>

            {!data.hasData ? (
              <Text style={[styles.rowValue, { paddingVertical: tokens.space.lg }]}>
                За {data.year} пока нет сделок с бумагами — начните с рынка или портфеля.
              </Text>
            ) : (
              <>
                <View style={styles.row}>
                  <Ionicons name="trophy-outline" size={22} color={colors.blue} style={styles.rowIcon} />
                  <View style={styles.rowText}>
                    <Text style={styles.rowLabel}>Лучший месяц (по потоку сделок)</Text>
                    <Text style={styles.rowValue}>{data.bestMonthLabel ?? '—'}</Text>
                    <Text style={[styles.heroSub, { marginTop: 6 }]}>{flowNote}</Text>
                  </View>
                </View>
                <View style={styles.row}>
                  <Ionicons name="swap-horizontal-outline" size={22} color={colors.green} style={styles.rowIcon} />
                  <View style={styles.rowText}>
                    <Text style={styles.rowLabel}>Сделок с бумагами за год</Text>
                    <Text style={styles.rowValue}>{data.stockTradesCount.toLocaleString('ru-RU')}</Text>
                  </View>
                </View>
                <View style={styles.row}>
                  <Ionicons name="globe-outline" size={22} color={colors.blue} style={styles.rowIcon} />
                  <View style={styles.rowText}>
                    <Text style={styles.rowLabel}>Чаще всего торговали</Text>
                    <Text style={styles.rowValue}>{data.favoriteMarketLabel ?? '—'}</Text>
                  </View>
                </View>
                <View style={[styles.row, styles.rowLast]}>
                  <Ionicons name="happy-outline" size={22} color={colors.muted} style={styles.rowIcon} />
                  <View style={styles.rowText}>
                    <Text style={styles.rowLabel}>{data.funnyTitle}</Text>
                    <Text style={styles.rowValue}>{data.funnyValue}</Text>
                    {data.funnyTitle.includes('кофе') ? (
                      <Text style={[styles.heroSub, { marginTop: 6 }]}>
                        Комиссии за год ≈ {Math.round(data.totalCommissionRub).toLocaleString('ru-RU')} ₽
                      </Text>
                    ) : null}
                  </View>
                </View>
              </>
            )}
            <Text style={styles.footnote}>
              Данные только на этом устройстве. Один экран — один календарный год активности.
            </Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
