import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';
import { themeTokens } from '../theme/tokens';
import { layoutTreemap, type TreemapItemInput } from '../utils/treemapLayout';

export type HeatmapItem = TreemapItemInput;

type Rgb = { r: number; g: number; b: number };

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function lerpRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return { r: lerp(a.r, b.r, t), g: lerp(a.g, b.g, t), b: lerp(a.b, b.b, t) };
}

function rgbToCss(c: Rgb): string {
  return `rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})`;
}

function hexToRgb(hex: string): Rgb | null {
  const h = hex.trim().replace('#', '');
  if (h.length !== 6) return null;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  if ([r, g, b].some((x) => Number.isNaN(x))) return null;
  return { r, g, b };
}

function relativeLuminance(rgb: Rgb): number {
  const lin = [rgb.r, rgb.g, rgb.b].map((c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

function parseRgbCss(s: string): Rgb | null {
  const m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(s.trim());
  if (!m) return null;
  return { r: +m[1]!, g: +m[2]!, b: +m[3]! };
}

/**
 * Края градиента — `colors.red` / `colors.green` темы; у «нуля» — тёплый жёлтый для читаемости.
 * Нормализация изменения к ±cap%.
 */
function tileColorFromTheme(changePct: number, colors: ThemeColors): string {
  const cap = 5;
  const t = Math.max(-1, Math.min(1, changePct / cap));
  const neg = hexToRgb(colors.red) ?? { r: 185, g: 28, b: 28 };
  const pos = hexToRgb(colors.green) ?? { r: 22, g: 163, b: 74 };
  const mid: Rgb = { r: 234, g: 179, b: 8 };
  if (t <= 0) {
    const u = t + 1;
    return rgbToCss(lerpRgb(neg, mid, u));
  }
  return rgbToCss(lerpRgb(mid, pos, t));
}

/** Контраст подписи к фактической яркости фона плитки. */
function tileLabelColorsForBg(bgCss: string): { primary: string; secondary: string } {
  const rgb = parseRgbCss(bgCss);
  if (!rgb) {
    return { primary: '#0f172a', secondary: '#334155' };
  }
  if (relativeLuminance(rgb) > 0.55) {
    return { primary: '#0f172a', secondary: '#334155' };
  }
  return { primary: '#fafafa', secondary: '#f1f5f9' };
}

type TileTypography = {
  symSize: number;
  pctSize: number;
  pad: number;
  /** Одна строка «TICK +0.12%» — если плитка совсем маленькая */
  inline: boolean;
};

function typographyForTile(w: number, h: number): TileTypography {
  const m = Math.min(w, h);
  if (m < 30) {
    return { symSize: 8, pctSize: 7, pad: 2, inline: true };
  }
  if (m < 38) {
    return { symSize: 9, pctSize: 8, pad: 2, inline: true };
  }
  if (m < 48) {
    return { symSize: 10, pctSize: 9, pad: 3, inline: h < 34 };
  }
  if (m < 58) {
    return { symSize: 11, pctSize: 10, pad: 4, inline: false };
  }
  return { symSize: 12, pctSize: 11, pad: 4, inline: false };
}

function HeatmapTile({
  w,
  h,
  symbol,
  changePct,
  onPress,
  onLongPress,
  accessibilityLabel,
  colors,
}: {
  w: number;
  h: number;
  symbol: string;
  changePct: number;
  /** Короткий тап — сразу открыть инструмент */
  onPress: () => void;
  /** После удержания (анимация внутри) — меню ежедневника */
  onLongPress?: () => void;
  accessibilityLabel: string;
  colors: ThemeColors;
}) {
  const bg = tileColorFromTheme(changePct, colors);
  const { primary, secondary } = tileLabelColorsForBg(bg);
  const ty = typographyForTile(w, h);
  const pctStr = `${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%`;
  const scale = useRef(new Animated.Value(1)).current;
  const suppressTapRef = useRef(false);
  const bgRgb = parseRgbCss(bg);
  const ripple =
    bgRgb != null && relativeLuminance(bgRgb) > 0.55 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.22)';

  const runHoldAnimation = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Animated.timing(scale, {
      toValue: 1.058,
      duration: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished) return;
      if (onLongPress) onLongPress();
      Animated.spring(scale, { toValue: 1, friction: 8, tension: 420, useNativeDriver: true }).start();
    });
  };

  return (
    <Pressable
      onPressIn={() => {
        suppressTapRef.current = false;
      }}
      onPress={() => {
        if (suppressTapRef.current) {
          suppressTapRef.current = false;
          return;
        }
        onPress();
      }}
      onLongPress={
        onLongPress
          ? () => {
              suppressTapRef.current = true;
              runHoldAnimation();
            }
          : undefined
      }
      delayLongPress={400}
      {...(Platform.OS === 'android' ? { android_ripple: { color: ripple, foreground: true } } : {})}
      style={({ pressed }) => [
        {
          flex: 1,
          width: '100%',
          height: '100%',
        },
        Platform.OS === 'ios' && pressed ? { opacity: 0.92 } : null,
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View
        style={{
          flex: 1,
          width: '100%',
          height: '100%',
          transform: [{ scale }],
          borderRadius: themeTokens.radii.sm,
          overflow: 'hidden',
          backgroundColor: bg,
          padding: ty.pad,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
      {ty.inline ? (
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.45}
          style={{
            color: primary,
            fontWeight: '900',
            fontSize: ty.symSize,
            textAlign: 'center',
            width: '100%',
            lineHeight: ty.symSize + 2,
          }}
        >
          {`${symbol} ${pctStr}`}
        </Text>
      ) : (
        <View style={{ width: '100%', alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 0 }}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.5}
            style={{
              color: primary,
              fontWeight: '900',
              fontSize: ty.symSize,
              textAlign: 'center',
              width: '100%',
              lineHeight: ty.symSize + 1,
            }}
          >
            {symbol}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.5}
            style={{
              color: secondary,
              fontWeight: '800',
              fontSize: ty.pctSize,
              textAlign: 'center',
              width: '100%',
              marginTop: h >= 40 ? 2 : 0,
              lineHeight: ty.pctSize + 1,
            }}
          >
            {pctStr}
          </Text>
        </View>
      )}
      </Animated.View>
    </Pressable>
  );
}

function formatUpdated(ts: number | null): string | undefined {
  if (ts == null) return undefined;
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `Обновили сегодня в ${hh}:${mm}`;
}

export function MarketHeatmap({
  title,
  subtitle,
  items,
  loadingHint,
}: {
  title: string;
  subtitle?: string;
  items: HeatmapItem[];
  /** Пока нет ни одной котировки для карты */
  loadingHint?: string;
}) {
  const { colors } = useTheme();
  const [boxW, setBoxW] = useState(0);
  const boxH = 300;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          marginTop: themeTokens.space.md,
          borderRadius: themeTokens.radii.xxl,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          paddingHorizontal: themeTokens.space.md,
          paddingTop: themeTokens.space.md,
          paddingBottom: themeTokens.space.sm + themeTokens.space.xs,
          overflow: 'hidden',
        },
        headRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
        title: { color: colors.text, fontWeight: '800', fontSize: 17, flex: 1 },
        sub: { color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 4 },
        helpBtn: { padding: 4, marginTop: -2 },
        treemap: {
          marginTop: themeTokens.space.sm + themeTokens.space.xs,
          height: boxH,
          width: '100%',
          position: 'relative',
        },
        foot: {
          color: colors.muted,
          fontSize: 11,
          marginTop: themeTokens.space.sm + themeTokens.space.xs,
          lineHeight: 15,
        },
        loadingBox: {
          marginTop: themeTokens.space.sm + themeTokens.space.xs,
          height: boxH,
          borderRadius: themeTokens.radii.lg,
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
          padding: themeTokens.space.lg,
        },
        loadingText: { color: colors.muted, fontSize: 13, fontWeight: '600', textAlign: 'center' },
      }),
    [colors, boxH]
  );

  const top = useMemo(() => {
    const sorted = [...items].sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
    return sorted.slice(0, 36);
  }, [items]);

  const rects = useMemo(() => {
    if (boxW <= 0 || top.length === 0) return [];
    return layoutTreemap(top, boxW, boxH, 3);
  }, [top, boxW, boxH]);

  const showHelp = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    Alert.alert(
      'Тепловая карта',
      'Цвет — рост или падение к базе (предыдущее закрытие / 24ч). Размер плитки отражает относительный вес инструмента в нашем списке (не капитализацию биржи).'
    );
  };

  if (items.length === 0 && loadingHint) {
    return (
      <View style={styles.wrap}>
        <View style={styles.headRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
          </View>
          <Pressable style={styles.helpBtn} onPress={showHelp} accessibilityLabel="Подсказка по тепловой карте">
            <Ionicons name="help-circle-outline" size={22} color={colors.muted} />
          </Pressable>
        </View>
        <View style={styles.loadingBox}>
          <Text style={styles.loadingText}>{loadingHint}</Text>
        </View>
      </View>
    );
  }

  if (items.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.headRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
        </View>
        <Pressable style={styles.helpBtn} onPress={showHelp} accessibilityLabel="Подсказка по тепловой карте">
          <Ionicons name="help-circle-outline" size={22} color={colors.muted} />
        </Pressable>
      </View>

      <View
        style={styles.treemap}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - boxW) > 1) setBoxW(w);
        }}
      >
        {rects.map((r) => (
          <View
            key={r.item.key}
            style={{
              position: 'absolute',
              left: r.x,
              top: r.y,
              width: r.w,
              height: r.h,
            }}
          >
            <HeatmapTile
              w={r.w}
              h={r.h}
              symbol={r.item.symbol}
              changePct={r.item.changePct}
              onPress={r.item.onPress}
              onLongPress={r.item.onLongPress}
              accessibilityLabel={`${r.item.symbol}, ${r.item.changePct.toFixed(2)} процентов`}
              colors={colors}
            />
          </View>
        ))}
      </View>

      <Text style={styles.foot}>
        Размер — относительный вес в списке; цвет — от цвета падения темы через жёлтый «ноль» к цвету роста темы. Короткое
        нажатие — карточка; удерживайте — меню ежедневника.
      </Text>
    </View>
  );
}

export { formatUpdated };
