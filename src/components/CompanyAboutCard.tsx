import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const PREVIEW_CHARS = 220;

type ThemeColors = {
  card: string;
  text: string;
  muted: string;
  border: string;
  blue: string;
};

type Props = {
  aboutText: string;
  primaryMetrics: { label: string; value: string }[];
  allMetrics: { label: string; value: string }[];
  colors: ThemeColors;
};

export function CompanyAboutCard({ aboutText, primaryMetrics, allMetrics, colors }: Props) {
  const [textExpanded, setTextExpanded] = useState(false);
  const [showAllMetrics, setShowAllMetrics] = useState(false);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        card: {
          marginTop: 18,
          backgroundColor: colors.card,
          borderRadius: 16,
          padding: 16,
          borderWidth: 1,
          borderColor: colors.border,
        },
        title: { color: colors.text, fontWeight: '800', fontSize: 17, marginBottom: 10 },
        body: { color: colors.text, fontSize: 14, lineHeight: 21 },
        moreLink: { color: colors.blue, fontWeight: '700', fontSize: 14 },
        row: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 12,
          marginTop: 12,
          paddingTop: 12,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
        },
        rowFirst: {
          marginTop: 14,
          paddingTop: 14,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
        },
        label: { color: colors.muted, fontSize: 14, flex: 1 },
        value: { color: colors.text, fontSize: 14, fontWeight: '600', textAlign: 'right', maxWidth: '55%' },
        footerBtn: { marginTop: 14, alignItems: 'center', paddingVertical: 4 },
        footerText: { color: colors.blue, fontWeight: '700', fontSize: 15 },
        extraBlock: { marginTop: 8, gap: 10 },
        extraRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
        extraLabel: { color: colors.muted, fontSize: 13, flex: 1 },
        extraValue: { color: colors.text, fontSize: 13, flex: 1, textAlign: 'right' },
      }),
    [colors]
  );

  const truncated = aboutText.length > PREVIEW_CHARS && !textExpanded;
  const displayText = truncated ? `${aboutText.slice(0, PREVIEW_CHARS).trim()}…` : aboutText;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>О компании</Text>

      <Text style={styles.body}>
        {displayText}
        {truncated ? (
          <Text onPress={() => setTextExpanded(true)} style={styles.moreLink} accessibilityRole="button">
            {' '}
            ещё
          </Text>
        ) : null}
      </Text>

      {primaryMetrics.map((m, i) => (
        <View key={m.label} style={i === 0 ? styles.rowFirst : styles.row}>
          <Text style={styles.label}>{m.label}</Text>
          <Text style={styles.value}>{m.value}</Text>
        </View>
      ))}

      {allMetrics.length > 0 ? (
        <>
          {showAllMetrics ? (
            <View style={styles.extraBlock}>
              {allMetrics.map((m, idx) => (
                <View key={`${m.label}-${idx}`} style={styles.extraRow}>
                  <Text style={styles.extraLabel}>{m.label}</Text>
                  <Text style={styles.extraValue}>{m.value}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <Pressable
            style={styles.footerBtn}
            onPress={() => setShowAllMetrics((v) => !v)}
            accessibilityLabel={showAllMetrics ? 'Свернуть показатели' : 'Все показатели'}
          >
            <Text style={styles.footerText}>{showAllMetrics ? 'Свернуть' : 'Все показатели'}</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}
