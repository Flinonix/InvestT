import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { cardBase } from '../../theme/viewStyles';
import { milestoneDateLabel, type ProfileMilestone } from '../../utils/profileMilestones';

type Props = {
  milestones: ProfileMilestone[];
};

export function ProfileMilestonesSection({ milestones }: Props) {
  const { colors, isDark, tokens, typography, softUi } = useTheme();

  const styles = React.useMemo(
    () =>
      StyleSheet.create({
        card: {
          ...cardBase(colors, isDark, tokens, softUi),
          marginTop: tokens.space.lg,
          padding: tokens.space.lg,
        },
        title: { ...typography.title, marginBottom: tokens.space.sm },
        note: { color: colors.muted, fontSize: 12, marginBottom: tokens.space.md, lineHeight: 18 },
        timeline: { gap: 0 },
        row: { flexDirection: 'row', gap: tokens.space.md },
        rail: { width: 22, alignItems: 'center' },
        dot: {
          width: 12,
          height: 12,
          borderRadius: 6,
          borderWidth: 2,
          marginTop: 4,
        },
        line: { flex: 1, width: 2, backgroundColor: colors.border, minHeight: 16 },
        body: { flex: 1, paddingBottom: tokens.space.lg },
        bodyLast: { paddingBottom: 0 },
        mtTitle: { color: colors.text, fontWeight: '800', fontSize: 15 },
        mtSub: { color: colors.muted, fontSize: 12, marginTop: 4, lineHeight: 17 },
        mtDate: { color: colors.muted, fontSize: 11, marginTop: 6, fontWeight: '600' },
      }),
    [colors, isDark, tokens, typography, softUi]
  );

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Вехи</Text>
      <Text style={styles.note}>Первые шаги и рубеж по капиталу — без лишней аналитики.</Text>
      <View style={styles.timeline}>
        {milestones.map((m, i) => {
          const last = i === milestones.length - 1;
          const dateStr = milestoneDateLabel(m);
          return (
            <View key={m.id} style={styles.row}>
              <View style={styles.rail}>
                <View
                  style={[
                    styles.dot,
                    {
                      borderColor: m.done ? colors.green : colors.border,
                      backgroundColor: m.done ? `${colors.green}33` : colors.card,
                    },
                  ]}
                />
                {!last ? <View style={styles.line} /> : null}
              </View>
              <View style={[styles.body, last && styles.bodyLast]}>
                <Text style={styles.mtTitle}>{m.title}</Text>
                <Text style={styles.mtSub}>{m.subtitle}</Text>
                {m.at ? (
                  <Text style={styles.mtDate}>{dateStr}</Text>
                ) : m.id === 'million' && m.done ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
                    <Ionicons name="checkmark-circle" size={16} color={colors.green} />
                    <Text style={[styles.mtDate, { marginTop: 0 }]}>Достигнуто</Text>
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
