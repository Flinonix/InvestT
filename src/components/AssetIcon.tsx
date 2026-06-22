import { Image } from 'expo-image';
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import type { Market } from '../types';
import { getInstrumentLogoCandidates } from '../utils/instrumentLogo';

type Props = {
  market: Market;
  symbol: string;
  size?: number;
};

function hashToHue(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) h = (h * 31 + input.charCodeAt(i)) >>> 0;
  return h % 360;
}

export function AssetIcon({ market, symbol, size = 34 }: Props) {
  const { colors } = useTheme();
  const s = symbol.toUpperCase();
  const candidates = useMemo(() => getInstrumentLogoCandidates(market, symbol), [market, symbol]);
  const [idx, setIdx] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setIdx(0);
    setFailed(false);
  }, [candidates]);

  const uri = candidates[idx] ?? candidates[0];

  const { bg, fg, fallbackLabel } = useMemo(() => {
    const hue = hashToHue(`${market}:${s}`);
    const bgCol = `hsla(${hue}, 70%, 45%, 0.22)`;
    const fgCol = `hsla(${hue}, 80%, 65%, 0.95)`;
    return {
      bg: bgCol,
      fg: fgCol,
      fallbackLabel: s.length > 0 ? s.replace(/\..*$/, '').slice(0, 2) : '?',
    };
  }, [market, s]);

  const onImageError = () => {
    if (idx + 1 < candidates.length) {
      setIdx((i) => i + 1);
    } else {
      setFailed(true);
    }
  };

  if (failed || !uri) {
    return (
      <View
        style={[
          styles.fallback,
          { width: size, height: size, backgroundColor: bg, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.fallbackText, { color: fg, fontSize: size <= 28 ? 11 : 12 }]}>{fallbackLabel}</Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.wrap,
        { width: size, height: size, borderColor: colors.border, backgroundColor: colors.card },
      ]}
    >
      <Image
        key={uri}
        source={{ uri }}
        style={{ width: size, height: size }}
        contentFit="contain"
        transition={Platform.OS === 'android' ? 0 : 120}
        cachePolicy="memory-disk"
        onError={onImageError}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallback: {
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackText: { fontWeight: '900' },
});
