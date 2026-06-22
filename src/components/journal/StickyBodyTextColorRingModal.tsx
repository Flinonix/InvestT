import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { normalizeHexColorLoose } from '../../journal/hexColor';

/** Кольцо образцов цвета текста описания стикера (по кругу). */
export const STICKY_TEXT_COLOR_RING_SWATCHES = [
  '#1a1a1a',
  '#4e342e',
  '#bf360c',
  '#f57c00',
  '#f9a825',
  '#558b2f',
  '#00695c',
  '#0277bd',
  '#283593',
  '#4527a0',
  '#c2185b',
  '#333333',
  '#e0e0e0',
  '#ffffff',
] as const;

const BOX = 300;
const CX = BOX / 2;
const CY = BOX / 2;
const RING_R = 118;
const SWATCH = 34;
const CENTER_DISC = 108;

type ThemeColors = {
  blue: string;
  border: string;
  surfaceElevated: string;
};

type Props = {
  visible: boolean;
  initialHex: string;
  onClose: () => void;
  /** Сохранить выбранный цвет и закрыть. */
  onConfirm: (hex: string) => void;
  colors: ThemeColors;
};

export function StickyBodyTextColorRingModal({ visible, initialHex, onClose, onConfirm, colors }: Props) {
  const { modalBackdrop, modalSurface } = useTheme();
  const [snapshot, setSnapshot] = useState('');
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (!visible) return;
    const s = normalizeHexColorLoose(initialHex);
    setSnapshot(s);
    setDraft(s);
  }, [visible, initialHex]);

  const dirty = useMemo(() => normalizeHexColorLoose(draft) !== normalizeHexColorLoose(snapshot), [draft, snapshot]);

  const handleBackdrop = () => {
    onClose();
  };

  const handleConfirm = () => {
    onConfirm(normalizeHexColorLoose(draft));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleBackdrop}>
      <Pressable style={[styles.backdrop, { backgroundColor: modalBackdrop }]} onPress={handleBackdrop}>
        <Pressable
          style={[
            styles.card,
            {
              backgroundColor: modalSurface(colors.surfaceElevated),
              borderColor: colors.border,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={{ width: BOX, height: BOX, alignSelf: 'center' }}>
            {STICKY_TEXT_COLOR_RING_SWATCHES.map((hex, i) => {
              const n = STICKY_TEXT_COLOR_RING_SWATCHES.length;
              const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
              const left = CX + Math.cos(angle) * RING_R - SWATCH / 2;
              const top = CY + Math.sin(angle) * RING_R - SWATCH / 2;
              const active = normalizeHexColorLoose(draft) === normalizeHexColorLoose(hex);
              const isLight = hex.toLowerCase() === '#ffffff' || hex.toLowerCase() === '#e0e0e0';
              return (
                <Pressable
                  key={`${hex}-${i}`}
                  onPress={() => setDraft(hex)}
                  style={[
                    styles.swatch,
                    {
                      left,
                      top,
                      backgroundColor: hex,
                      borderWidth: isLight ? StyleSheet.hairlineWidth * 2 : 0,
                      borderColor: colors.border,
                    },
                    active && { borderWidth: 3, borderColor: colors.blue },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Цвет ${hex}`}
                />
              );
            })}

            <View
              pointerEvents="box-none"
              style={[styles.centerDisc, { width: CENTER_DISC, height: CENTER_DISC, borderRadius: CENTER_DISC / 2 }]}
            >
              <View style={styles.centerRow}>
                <Pressable
                  onPress={handleBackdrop}
                  style={[styles.centerBtn, { backgroundColor: 'rgba(0,0,0,0.5)' }]}
                  accessibilityRole="button"
                  accessibilityLabel="Закрыть без сохранения"
                >
                  <Ionicons name="close" size={28} color="#fff" />
                </Pressable>
                {dirty ? (
                  <Pressable
                    onPress={handleConfirm}
                    style={[styles.centerBtn, { backgroundColor: colors.blue }]}
                    accessibilityRole="button"
                    accessibilityLabel="Сохранить цвет"
                  >
                    <Ionicons name="checkmark" size={30} color="#fff" />
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    maxWidth: 360,
    borderRadius: 22,
    paddingVertical: 18,
    paddingHorizontal: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  swatch: {
    position: 'absolute',
    width: SWATCH,
    height: SWATCH,
    borderRadius: SWATCH / 2,
  },
  centerDisc: {
    position: 'absolute',
    left: CX - CENTER_DISC / 2,
    top: CY - CENTER_DISC / 2,
    backgroundColor: 'rgba(20,20,20,0.35)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  centerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  centerBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
