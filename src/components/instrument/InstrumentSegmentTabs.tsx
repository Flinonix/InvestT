import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

export type SegmentTab = { id: string; label: string };

type Props = {
  tabs: SegmentTab[];
  activeId: string;
  onChange: (id: string) => void;
  colors: { text: string; muted: string; border: string; blue: string };
};

export function InstrumentSegmentTabs({ tabs, activeId, onChange, colors }: Props) {
  return (
    <View style={[styles.wrap, { borderBottomColor: colors.border }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {tabs.map((t) => {
          const active = t.id === activeId;
          return (
            <Pressable
              key={t.id}
              onPress={() => onChange(t.id)}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.tabText, { color: active ? colors.text : colors.muted }, active && styles.tabTextActive]}>
                {t.label}
              </Text>
              {active ? <View style={[styles.underline, { backgroundColor: colors.blue }]} /> : <View style={styles.underlinePlaceholder} />}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
    marginHorizontal: -4,
  },
  scroll: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 4,
    gap: 4,
  },
  tab: {
    paddingHorizontal: 12,
    paddingBottom: 8,
    minWidth: 72,
    alignItems: 'center',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
  },
  tabTextActive: {
    fontWeight: '800',
  },
  underline: {
    position: 'absolute',
    bottom: 0,
    left: 8,
    right: 8,
    height: 3,
    borderRadius: 2,
  },
  underlinePlaceholder: {
    height: 3,
  },
});
