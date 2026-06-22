import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';

/** Булавка и/или колокольчик (напоминание) в правом верхнем углу стикера или графика на доске. */
export function BoardPinAndBellCorner({
  showPin,
  showBell,
}: {
  showPin: boolean;
  showBell: boolean;
}) {
  if (!showPin && !showBell) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 6,
        right: 8,
        zIndex: 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
      }}
    >
      {showBell ? <Ionicons name="notifications" size={18} color="#1565c0" /> : null}
      {showPin ? (
        <View style={{ transform: [{ rotate: '-32deg' }] }}>
          <Ionicons name="pin" size={20} color="#5d4037" />
        </View>
      ) : null}
    </View>
  );
}
