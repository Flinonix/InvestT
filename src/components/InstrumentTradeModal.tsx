import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { cardBase } from '../theme/viewStyles';
import type { Market } from '../types';
import { TradeFormContent } from './TradeFormContent';

type Props = {
  visible: boolean;
  side: 'buy' | 'sell';
  onClose: () => void;
  market: Market;
  symbol: string;
  displaySymbol: string;
  name: string;
  initialLimitPrice?: number | null;
};

export function InstrumentTradeModal({
  visible,
  side,
  onClose,
  market,
  symbol,
  displaySymbol,
  name,
  initialLimitPrice,
}: Props) {
  const { colors, isDark, tokens, softUi, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();

  const styles = useMemo(
    () =>
      StyleSheet.create({
        overlay: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        sheet: {
          ...cardBase(colors, isDark, tokens, softUi),
          maxHeight: '92%',
          borderTopLeftRadius: 16,
          borderTopRightRadius: 16,
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: insets.bottom + 16,
          backgroundColor: modalSurface(colors.bg),
        },
        headerRow: {
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'flex-end',
          marginBottom: 4,
        },
        closeBtn: {
          padding: 8,
          marginTop: -4,
          marginRight: -8,
          borderRadius: 10,
        },
      }),
    [colors, isDark, insets.bottom, tokens, softUi, modalBackdrop, modalSurface]
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" />
        <View style={styles.sheet} pointerEvents="box-none">
          <View style={styles.headerRow}>
            <Pressable style={styles.closeBtn} onPress={onClose} accessibilityLabel="Закрыть">
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {visible ? (
              <TradeFormContent
                key={`${side}-${symbol}-${initialLimitPrice ?? 'm'}`}
                side={side}
                market={market}
                symbol={symbol}
                displaySymbol={displaySymbol}
                name={name}
                initialOrderMode={initialLimitPrice != null ? 'limit' : 'market'}
                initialLimitPrice={initialLimitPrice}
                onSuccess={onClose}
              />
            ) : null}
            <View style={{ height: 24 }} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
