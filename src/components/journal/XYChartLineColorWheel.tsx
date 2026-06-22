import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, PanResponder, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

export function normalizeHexColor(input: string): string {
  const t = input.trim();
  if (!t) return '#1976d2';
  let h = t.startsWith('#') ? t.slice(1) : t;
  if (h.length === 3) {
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-f]{6}$/i.test(h)) return '#1976d2';
  return `#${h.toLowerCase()}`;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp01(s);
  const vv = clamp01(v);
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hh < 60) {
    rp = c;
    gp = x;
  } else if (hh < 120) {
    rp = x;
    gp = c;
  } else if (hh < 180) {
    gp = c;
    bp = x;
  } else if (hh < 240) {
    gp = x;
    bp = c;
  } else if (hh < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }
  return [Math.round((rp + m) * 255), Math.round((gp + m) * 255), Math.round((bp + m) * 255)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => n.toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const n = normalizeHexColor(hex);
  const body = n.slice(1);
  return {
    r: parseInt(body.slice(0, 2), 16),
    g: parseInt(body.slice(2, 4), 16),
    b: parseInt(body.slice(4, 6), 16),
  };
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  const s = max < 1e-6 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

function hsvToHex(h: number, s: number, v: number): string {
  const [r, g, b] = hsvToRgb(h, s, v);
  return rgbToHex(r, g, b);
}

function parseHsv(hex: string): { h: number; s: number; v: number } {
  const rgb = hexToRgb(hex);
  if (!rgb) return { h: 210, s: 0.72, v: 0.82 };
  return rgbToHsv(rgb.r, rgb.g, rgb.b);
}

const SEGMENTS = 48;
const BOX = 200;
const R = 96;
const THUMB = 18;

type Props = {
  value: string;
  onChange: (hex: string) => void;
  borderColor: string;
  selectionRingColor: string;
  labelColor: string;
  mutedColor: string;
};

export function XYChartLineColorWheel({
  value,
  onChange,
  borderColor,
  selectionRingColor,
  labelColor,
  mutedColor,
}: Props) {
  const uid = useId().replace(/:/g, '');
  const cx = BOX / 2;
  const cy = BOX / 2;

  const [hsv, setHsv] = useState(() => parseHsv(normalizeHexColor(value)));
  const hsvRef = useRef(hsv);
  hsvRef.current = hsv;
  const lastHexRef = useRef(normalizeHexColor(value));

  useEffect(() => {
    const nh = normalizeHexColor(value);
    if (nh === lastHexRef.current) return;
    lastHexRef.current = nh;
    setHsv(parseHsv(nh));
  }, [value]);

  const emit = useCallback(
    (next: { h: number; s: number; v: number }) => {
      const hx = hsvToHex(next.h, next.s, next.v);
      lastHexRef.current = hx;
      setHsv(next);
      onChange(hx);
    },
    [onChange]
  );

  const pickFromLocal = useCallback(
    (lx: number, ly: number) => {
      const dx = lx - cx;
      const dy = ly - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const s = clamp01(dist / R);
      const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const h = (angleDeg + 90 + 360) % 360;
      emit({ h, s, v: hsvRef.current.v });
    },
    [cx, cy, emit]
  );

  const wheelPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          pickFromLocal(e.nativeEvent.locationX, e.nativeEvent.locationY);
        },
        onPanResponderMove: (e) => {
          pickFromLocal(e.nativeEvent.locationX, e.nativeEvent.locationY);
        },
      }),
    [pickFromLocal]
  );

  const sliderW = useRef(220);
  const setVFromX = useCallback(
    (locationX: number) => {
      const nv = clamp01(locationX / sliderW.current);
      emit({ ...hsvRef.current, v: nv });
    },
    [emit]
  );

  const sliderPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          setVFromX(e.nativeEvent.locationX);
        },
        onPanResponderMove: (e) => {
          setVFromX(e.nativeEvent.locationX);
        },
      }),
    [setVFromX]
  );

  const onSliderLayout = useCallback((e: LayoutChangeEvent) => {
    sliderW.current = Math.max(1, e.nativeEvent.layout.width);
  }, []);

  const { h, s, v } = hsv;
  const theta = ((h - 90) * Math.PI) / 180;
  const tr = s * R;
  const thumbX = cx + tr * Math.cos(theta);
  const thumbY = cy + tr * Math.sin(theta);

  const [pr, pg, pb] = hsvToRgb(h, s, 1);
  const pureHex = rgbToHex(pr, pg, pb);
  const gradSlider = `vslide${uid}`;

  return (
    <View style={{ marginBottom: 8 }}>
      <View style={{ width: BOX, height: BOX, alignSelf: 'center' }}>
        <Svg width={BOX} height={BOX}>
          <Defs>
            {Array.from({ length: SEGMENTS }, (_, i) => {
              const hue = ((i + 0.5) / SEGMENTS) * 360;
              const [er, eg, eb] = hsvToRgb(hue, 1, 1);
              const edge = rgbToHex(er, eg, eb);
              const gid = `wg${uid}_${i}`;
              return (
                <RadialGradient
                  key={gid}
                  id={gid}
                  cx={cx}
                  cy={cy}
                  r={R}
                  fx={cx}
                  fy={cy}
                  gradientUnits="userSpaceOnUse"
                >
                  <Stop offset="0" stopColor="#ffffff" stopOpacity={1} />
                  <Stop offset="1" stopColor={edge} stopOpacity={1} />
                </RadialGradient>
              );
            })}
          </Defs>
          {Array.from({ length: SEGMENTS }, (_, i) => {
            const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / SEGMENTS;
            const a1 = -Math.PI / 2 + ((i + 1) * 2 * Math.PI) / SEGMENTS;
            const x0 = cx + R * Math.cos(a0);
            const y0 = cy + R * Math.sin(a0);
            const x1 = cx + R * Math.cos(a1);
            const y1 = cy + R * Math.sin(a1);
            const large = 0;
            const sweep = 1;
            const d = `M ${cx} ${cy} L ${x0} ${y0} A ${R} ${R} 0 ${large} ${sweep} ${x1} ${y1} Z`;
            const gid = `wg${uid}_${i}`;
            return <Path key={gid} d={d} fill={`url(#${gid})`} />;
          })}
        </Svg>
        <View style={StyleSheet.absoluteFill} {...wheelPan.panHandlers} />
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: thumbX - THUMB / 2,
            top: thumbY - THUMB / 2,
            width: THUMB,
            height: THUMB,
            borderRadius: THUMB / 2,
            borderWidth: 2,
            borderColor: '#fff',
            backgroundColor: hsvToHex(h, s, v),
            shadowColor: '#000',
            shadowOpacity: 0.35,
            shadowRadius: 3,
            shadowOffset: { width: 0, height: 1 },
            elevation: 3,
          }}
        />
      </View>

      <Text style={{ fontSize: 13, fontWeight: '600', color: mutedColor, marginTop: 12, marginBottom: 8 }}>
        Яркость
      </Text>
      <View style={{ position: 'relative', paddingHorizontal: 2 }} onLayout={onSliderLayout}>
        <View
          {...sliderPan.panHandlers}
          style={{
            borderRadius: 11,
            overflow: 'hidden',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor,
          }}
        >
          <Svg width="100%" height={22} viewBox="0 0 300 22" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={gradSlider} x1="0" y1="0" x2="300" y2="0" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#000000" stopOpacity={1} />
                <Stop offset="1" stopColor={pureHex} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="300" height="22" rx="11" fill={`url(#${gradSlider})`} />
          </Svg>
        </View>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: -3,
            left: `${v * 100}%`,
            marginLeft: -10,
            width: 20,
            height: 28,
            borderRadius: 10,
            borderWidth: 2,
            borderColor: selectionRingColor,
            backgroundColor: 'transparent',
          }}
        />
      </View>

      <Text
        style={{
          fontSize: 12,
          color: labelColor,
          marginTop: 10,
          textAlign: 'center',
        }}
      >
        {normalizeHexColor(hsvToHex(h, s, v)).toUpperCase()}
      </Text>
    </View>
  );
}
