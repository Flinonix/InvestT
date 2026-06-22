import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import type { AchievementDef } from '../utils/profileAchievements';
import { MedalVisual } from './ProfileMedalVisual';

const EARNED_AT_KEY = '@profile_achievement_earned_at_v1';

type Props = {
  achievement: AchievementDef | null;
  onClose: () => void;
  pinnedAchievementIds?: string[];
  onTogglePinAchievement?: (id: string) => void;
  maxPinned?: number;
};

export function AchievementDetailModal({
  achievement,
  onClose,
  pinnedAchievementIds = [],
  onTogglePinAchievement,
  maxPinned = 4,
}: Props) {
  const { colors, modalBackdrop, modalSurface } = useTheme();
  const [earnedAt, setEarnedAt] = useState<number | null>(null);

  useEffect(() => {
    if (!achievement?.id) {
      setEarnedAt(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(EARNED_AT_KEY);
        if (cancelled || !raw) {
          if (!cancelled) setEarnedAt(null);
          return;
        }
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && achievement.id in (parsed as object)) {
          const v = (parsed as Record<string, unknown>)[achievement.id];
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
            if (!cancelled) setEarnedAt(v);
            return;
          }
        }
        if (!cancelled) setEarnedAt(null);
      } catch {
        if (!cancelled) setEarnedAt(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [achievement?.id]);

  const earnedAtText = useMemo(() => {
    if (!earnedAt) return '—';
    return new Date(earnedAt).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [earnedAt]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        modalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'center',
          padding: 18,
        },
        modalCard: {
          backgroundColor: modalSurface(colors.card),
          borderRadius: 14,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 14,
        },
        modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
        modalTitle: { color: colors.text, fontSize: 17, fontWeight: '900', flex: 1, paddingRight: 12 },
        modalRow: { marginTop: 10 },
        modalLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
        modalValue: { color: colors.text, fontSize: 14, marginTop: 4, lineHeight: 20 },
        modalCloseBtn: {
          marginTop: 14,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: modalSurface(colors.bg),
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: 11,
        },
        modalCloseText: { color: colors.text, fontSize: 14, fontWeight: '800' },
      }),
    [colors, modalBackdrop, modalSurface]
  );

  const visible = achievement != null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        <View style={styles.modalCard} onStartShouldSetResponder={() => true}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>{achievement?.title ?? ''}</Text>
            <Pressable onPress={onClose} accessibilityLabel="Закрыть">
              <Ionicons name="close" size={24} color={colors.muted} />
            </Pressable>
          </View>
          <View style={{ alignItems: 'center' }}>
            {achievement ? (
              <MedalVisual id={achievement.id} tier={achievement.tier} icon={achievement.icon} earned={achievement.earned} size={90} />
            ) : null}
          </View>
          <View style={styles.modalRow}>
            <Text style={styles.modalLabel}>Условия получения</Text>
            <Text style={styles.modalValue}>{achievement?.description ?? '—'}</Text>
          </View>
          <View style={styles.modalRow}>
            <Text style={styles.modalLabel}>Статус</Text>
            <Text style={[styles.modalValue, achievement?.earned ? { color: colors.green } : null]}>
              {achievement?.earned ? 'Получена' : `Не получена (${achievement?.progressHint ?? '—'})`}
            </Text>
          </View>
          <View style={styles.modalRow}>
            <Text style={styles.modalLabel}>Когда получена</Text>
            <Text style={styles.modalValue}>{achievement?.earned ? earnedAtText : 'Еще не получена'}</Text>
          </View>
          {achievement?.earned && onTogglePinAchievement ? (
            <Pressable
              style={[
                styles.modalCloseBtn,
                {
                  marginBottom: 10,
                  backgroundColor: pinnedAchievementIds.includes(achievement.id) ? colors.blue : colors.bg,
                  borderColor: pinnedAchievementIds.includes(achievement.id) ? colors.blue : colors.border,
                },
              ]}
              onPress={() => {
                if (!achievement) return;
                onTogglePinAchievement(achievement.id);
              }}
            >
              <Text
                style={[
                  styles.modalCloseText,
                  pinnedAchievementIds.includes(achievement.id) ? { color: '#fff' } : null,
                ]}
              >
                {pinnedAchievementIds.includes(achievement.id)
                  ? 'Убрать с профиля'
                  : pinnedAchievementIds.length >= maxPinned
                    ? `На профиле уже ${maxPinned} медали`
                    : 'Закрепить на профиле'}
              </Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.modalCloseBtn} onPress={onClose}>
            <Text style={styles.modalCloseText}>Закрыть</Text>
          </Pressable>
        </View>
      </Pressable>
    </Modal>
  );
}
