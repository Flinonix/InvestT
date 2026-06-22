import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { primaryButtonBase, primaryButtonText } from '../theme/formControls';
import { SoftSurface } from './ui/SoftSurface';

/**
 * Мини-превью неоморфных поверхностей в настройках Soft UI.
 */
export function SoftUiPreviewStrip() {
  const { colors, tokens, softUi } = useTheme();
  if (!softUi) return null;

  return (
    <View style={styles.wrap}>
      <Text style={[styles.caption, { color: colors.muted }]}>Как это выглядит</Text>
      <View style={styles.row}>
        <SoftSurface variant="row" flat style={[styles.demoRaised, { flex: 1 }]}>
          <Text style={[styles.demoLbl, { color: colors.text }]} numberOfLines={1}>
            Карточка
          </Text>
        </SoftSurface>
        <SoftSurface variant="row" flat appearance="inset" style={[styles.demoInset, { flex: 1 }]}>
          <Text style={[styles.demoLbl, { color: colors.muted }]} numberOfLines={1}>
            Вдавлено
          </Text>
        </SoftSurface>
      </View>
      <View style={[styles.btn, primaryButtonBase(colors, tokens, softUi)]}>
        <Text style={primaryButtonText}>Кнопка</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 14, gap: 10 },
  caption: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  demoRaised: {
    paddingVertical: 12,
    paddingHorizontal: 10,
    justifyContent: 'center',
    minHeight: 48,
  },
  demoInset: {
    paddingVertical: 12,
    paddingHorizontal: 10,
    justifyContent: 'center',
    minHeight: 48,
  },
  demoLbl: { fontSize: 12, fontWeight: '800', textAlign: 'center' },
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
});
