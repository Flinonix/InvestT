import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import * as FileSystem from 'expo-file-system';
import { manipulateAsync, SaveFormat, FlipType } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Clipboard from 'expo-clipboard';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Keyboard,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ImageStyle,
  type ViewStyle,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  NativeViewGestureHandler,
  ScrollView as GHScrollView,
} from 'react-native-gesture-handler';
import Reanimated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import QRCode from 'react-native-qrcode-svg';
import Svg, {
  Circle,
  Defs,
  FeColorMatrix,
  Filter,
  Image as SvgImage,
  Polyline,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import ViewShot, { captureRef } from 'react-native-view-shot';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { RootStackParamList } from '../navigation/RootNavigator';
import { copyUriIntoPhotoWorks } from '../photoWorks/photoWorksStorage';
import { cardBase, raisedRow } from '../theme/viewStyles';

type Props = NativeStackScreenProps<RootStackParamList, 'PhotoEditor'>;

type FilterId =
  | 'none'
  | 'bw'
  | 'bwSilver'
  | 'bwHard'
  | 'vintage'
  | 'warm'
  | 'cool'
  | 'soft'
  | 'vivid'
  | 'sepia'
  | 'sunset'
  | 'mint'
  | 'rose'
  | 'noir'
  | 'polaroid'
  | 'cyber'
  | 'golden'
  | 'mist'
  | 'lavender'
  | 'peach'
  | 'chrome'
  | 'fade'
  | 'midnight'
  | 'coral'
  | 'emerald'
  | 'powder'
  | 'ink'
  | 'rust'
  | 'frost'
  | 'drama'
  | 'ocean';

type FrameId = 'none' | 'polaroid' | 'postcard' | 'rounded' | 'tape' | 'filmstrip';

type MetaStickerVariant = 'time' | 'geo' | 'weather' | 'link' | 'music';

type DrawStroke = { id: string; color: string; width: number; points: { x: number; y: number }[] };

type OverlayItem =
  | { id: string; kind: 'text'; text: string; x: number; y: number; color: string; fontSize: number }
  | { id: string; kind: 'emoji'; emoji: string; x: number; y: number; size: number }
  | { id: string; kind: 'imageSticker'; uri: string; x: number; y: number; w: number; h: number }
  | {
      id: string;
      kind: 'metaSticker';
      variant: MetaStickerVariant;
      line1: string;
      line2: string;
      x: number;
      y: number;
      w: number;
      h: number;
      /** Полный URL для QR (только variant link). */
      href?: string;
    };

/** Полный визуальный пресет: эффекты, коррекция, рамка (без стикеров и кисти). */
type EditorLookPreset = {
  id: string;
  name: string;
  filterId: FilterId;
  filterIntensities: Record<FilterId, number>;
  filterTuneLift: Record<FilterId, number>;
  filterTuneWarmth: Record<FilterId, number>;
  filterTuneDepth: Record<FilterId, number>;
  frameId: FrameId;
  toneBrightness: number;
  toneContrast: number;
  toneSaturation: number;
  toneGrain: number;
  toneVignette: number;
  toneWarmth: number;
  toneFade: number;
  toneTint: number;
  toneShadows: number;
  toneHighlights: number;
};

type EditorSnapshot = {
  workingUri: string;
  filterId: FilterId;
  filterIntensities: Record<FilterId, number>;
  /** Свет: −1 затемнить слой, +1 осветлить. */
  filterTuneLift: Record<FilterId, number>;
  /** Тон поверх эффекта: теплее / холоднее. */
  filterTuneWarmth: Record<FilterId, number>;
  /** «Глубина» — множитель к интенсивности цветового оверлея. */
  filterTuneDepth: Record<FilterId, number>;
  frameId: FrameId;
  toneBrightness: number;
  toneContrast: number;
  toneSaturation: number;
  toneGrain: number;
  toneVignette: number;
  toneWarmth: number;
  /** Матовость / «туман» поверх кадра. */
  toneFade: number;
  /** Оттенок: в плюс зелёный, в минус пурпурный. */
  toneTint: number;
  /** Усиление теней (глобальное затемнение). */
  toneShadows: number;
  /** Смягчение пересветов (лёгкая вуаль). */
  toneHighlights: number;
  drawStrokes: DrawStroke[];
  overlays: OverlayItem[];
};

type PanelKind = null | 'effects' | 'stickers' | 'text' | 'tones' | 'frames' | 'meta' | 'format';

type ExportFormatId = '1:1' | '4:5' | '9:16' | '16:9' | '4:3' | '3:4';

type ToneRowKey =
  | 'brightness'
  | 'contrast'
  | 'saturation'
  | 'warmth'
  | 'grain'
  | 'vignette'
  | 'fade'
  | 'tint'
  | 'shadows'
  | 'highlights';

const TONE_CONTROLS: readonly {
  key: ToneRowKey;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  min: number;
  max: number;
}[] = [
  { key: 'brightness', label: 'Яркость', icon: 'sunny-outline', min: -1, max: 1 },
  { key: 'contrast', label: 'Контраст', icon: 'contrast-outline', min: 0.25, max: 1.95 },
  { key: 'saturation', label: 'Насыщенность', icon: 'water-outline', min: 0, max: 1 },
  { key: 'warmth', label: 'Температура', icon: 'thermometer-outline', min: -1, max: 1 },
  { key: 'grain', label: 'Зерно', icon: 'aperture-outline', min: 0, max: 1 },
  { key: 'vignette', label: 'Виньетка', icon: 'ellipse-outline', min: 0, max: 1 },
  { key: 'fade', label: 'Матовость', icon: 'cloud-outline', min: 0, max: 1 },
  { key: 'tint', label: 'Оттенок', icon: 'color-filter-outline', min: -1, max: 1 },
  { key: 'shadows', label: 'Тени', icon: 'moon-outline', min: 0, max: 1 },
  { key: 'highlights', label: 'Света', icon: 'flash-outline', min: 0, max: 1 },
] as const;

const EXPORT_FORMATS: { id: ExportFormatId; label: string; sub: string; w: number; h: number }[] = [
  { id: '1:1', label: '1:1', sub: 'Instagram пост', w: 1, h: 1 },
  { id: '4:5', label: '4:5', sub: 'Лента Instagram', w: 4, h: 5 },
  { id: '9:16', label: '9:16', sub: 'Stories, TikTok, Reels', w: 9, h: 16 },
  { id: '16:9', label: '16:9', sub: 'YouTube, обложка', w: 16, h: 9 },
  { id: '4:3', label: '4:3', sub: 'Классика', w: 4, h: 3 },
  { id: '3:4', label: '3:4', sub: 'Портрет', w: 3, h: 4 },
];

const EXPORT_LONG_EDGE = 1920;
const PHOTO_EDITOR_DRAFT_KEY = 'photoEditor.draft.v2';

type FilterDef = {
  label: string;
  overlay: { backgroundColor: string } | null;
  /** Имитация обесцвечивания (0–1), как «Насыщенность» в коррекции, но сильнее. */
  desaturate?: number;
};

const FILTERS: Record<FilterId, FilterDef> = {
  none: { label: 'Оригинал', overlay: null },
  bw: { label: 'Ч/Б', overlay: null, desaturate: 0.94 },
  bwSilver: {
    label: 'Серебро',
    overlay: { backgroundColor: 'rgba(175,188,205,0.2)' },
    desaturate: 0.88,
  },
  bwHard: {
    label: 'Ч/Б драма',
    overlay: { backgroundColor: 'rgba(0,0,0,0.22)' },
    desaturate: 0.92,
  },
  vintage: {
    label: 'Старина',
    overlay: { backgroundColor: 'rgba(125,88,52,0.36)' },
    desaturate: 0.42,
  },
  warm: { label: 'Тёплый', overlay: { backgroundColor: 'rgba(255,190,120,0.24)' } },
  cool: { label: 'Холодный', overlay: { backgroundColor: 'rgba(100,160,255,0.2)' } },
  soft: { label: 'Мягкий', overlay: { backgroundColor: 'rgba(255,255,255,0.14)' } },
  vivid: { label: 'Контраст', overlay: { backgroundColor: 'rgba(0,0,0,0.22)' } },
  sepia: { label: 'Сепия', overlay: { backgroundColor: 'rgba(112,66,20,0.28)' } },
  sunset: { label: 'Закат', overlay: { backgroundColor: 'rgba(255,120,80,0.22)' } },
  mint: { label: 'Мята', overlay: { backgroundColor: 'rgba(80,200,160,0.18)' } },
  rose: { label: 'Роза', overlay: { backgroundColor: 'rgba(255,140,180,0.2)' } },
  noir: { label: 'Нуар', overlay: { backgroundColor: 'rgba(0,0,0,0.45)' } },
  polaroid: { label: 'Полароид', overlay: { backgroundColor: 'rgba(255,248,220,0.18)' } },
  cyber: { label: 'Неон', overlay: { backgroundColor: 'rgba(180,80,255,0.15)' } },
  golden: { label: 'Золото', overlay: { backgroundColor: 'rgba(255,200,80,0.2)' } },
  mist: { label: 'Туман', overlay: { backgroundColor: 'rgba(200,210,230,0.25)' } },
  lavender: { label: 'Лаванда', overlay: { backgroundColor: 'rgba(180,160,220,0.22)' } },
  peach: { label: 'Персик', overlay: { backgroundColor: 'rgba(255,200,170,0.22)' } },
  chrome: { label: 'Хром', overlay: { backgroundColor: 'rgba(160,175,195,0.26)' } },
  fade: { label: 'Выцветание', overlay: { backgroundColor: 'rgba(245,240,230,0.2)' } },
  midnight: { label: 'Полночь', overlay: { backgroundColor: 'rgba(25,40,90,0.38)' } },
  coral: { label: 'Коралл', overlay: { backgroundColor: 'rgba(255,130,120,0.2)' } },
  emerald: { label: 'Изумруд', overlay: { backgroundColor: 'rgba(40,140,100,0.22)' } },
  powder: { label: 'Пудра', overlay: { backgroundColor: 'rgba(255,220,235,0.18)' } },
  ink: { label: 'Тушь', overlay: { backgroundColor: 'rgba(30,45,70,0.34)' } },
  rust: { label: 'Ржавчина', overlay: { backgroundColor: 'rgba(160,90,50,0.24)' } },
  frost: { label: 'Иней', overlay: { backgroundColor: 'rgba(200,230,255,0.22)' } },
  drama: { label: 'Драма', overlay: { backgroundColor: 'rgba(40,20,60,0.32)' } },
  ocean: { label: 'Океан', overlay: { backgroundColor: 'rgba(40,130,160,0.24)' } },
};

const FILTER_ORDER: FilterId[] = [
  'none',
  'bw',
  'bwSilver',
  'bwHard',
  'vintage',
  'warm',
  'cool',
  'soft',
  'vivid',
  'sepia',
  'sunset',
  'mint',
  'rose',
  'noir',
  'polaroid',
  'cyber',
  'golden',
  'mist',
  'lavender',
  'peach',
  'chrome',
  'fade',
  'midnight',
  'coral',
  'emerald',
  'powder',
  'ink',
  'rust',
  'frost',
  'drama',
  'ocean',
];

/** Насыщенность для feColorMatrix: 1 — как есть, 0 — настоящее ч/б. */
function filterPhotoSaturate(filterKey: FilterId, intensityProduct: number): number {
  const d = FILTERS[filterKey].desaturate ?? 0;
  if (d <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - Math.min(1, d * intensityProduct)));
}

const EFFECT_THUMB_BOX = 72;

function EditorPhotoLayer({
  uri,
  width,
  height,
  style,
  saturate,
}: {
  uri: string;
  width: number;
  height: number;
  style?: ViewStyle;
  saturate: number;
}) {
  const filterInstId = useId().replace(/[^a-zA-Z0-9_]/g, '_');
  const s = Math.max(0, Math.min(1, saturate));
  if (s >= 0.998) {
    const flat = StyleSheet.flatten([{ width, height }, style]) as ImageStyle;
    return <Image source={{ uri }} style={flat} resizeMode="cover" />;
  }
  return (
    <Svg width={width} height={height} style={style}>
      <Defs>
        <Filter id={filterInstId} x="-10%" y="-10%" width="120%" height="120%">
          <FeColorMatrix type="saturate" values={s} />
        </Filter>
      </Defs>
      <SvgImage
        href={uri}
        width={width}
        height={height}
        preserveAspectRatio="xMidYMid slice"
        filter={`url(#${filterInstId})`}
      />
    </Svg>
  );
}

/** Умножает альфу в rgba(...) на коэффициент интенсивности (0.15–1.2). */
function scaleRgbaAlpha(rgba: string, intensity: number): string {
  const m = rgba.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!m) return rgba;
  const [, rs, gs, bs, aStr] = m;
  const baseA = aStr !== undefined ? parseFloat(aStr) : 1;
  const a = Math.min(0.95, Math.max(0.06, baseA * intensity));
  return `rgba(${rs},${gs},${bs},${a})`;
}

function defaultFilterIntensities(): Record<FilterId, number> {
  const o = {} as Record<FilterId, number>;
  for (const id of FILTER_ORDER) {
    o[id] = 1;
  }
  return o;
}

function defaultFilterTuneZ(): Record<FilterId, number> {
  const o = {} as Record<FilterId, number>;
  for (const id of FILTER_ORDER) {
    o[id] = 0;
  }
  return o;
}

function defaultFilterTuneDepth(): Record<FilterId, number> {
  const o = {} as Record<FilterId, number>;
  for (const id of FILTER_ORDER) {
    o[id] = 1;
  }
  return o;
}

const STICKER_EMOJI = ['\u2B50', '\u2764\uFE0F', '\u2728', '\uD83D\uDD25', '\uD83D\uDE03', '\uD83D\uDC4D', '\uD83C\uDF89', '\uD83D\uDC8E'];

const TEXT_COLORS = ['#ffffff', '#000000', '#ffeb3b', '#ff5252', '#448aff', '#69f0ae', '#e040fb'];
const DRAW_COLORS = ['#000000', '#ffffff', '#ff5252', '#448aff', '#69f0ae', '#ffeb3b', '#e040fb', '#795548'];

const EFFECTS_SHEET_H = 400;
const BOTTOM_TOOLS_H = 76;
/** Место под панель «Коррекция» (чипы + один ползунок). */
const TONES_PANEL_OVERLAY_RESERVE = 248;
/** Узкая полоска одного ползунка во время перетаскивания — больше места под превью. */
const TONES_PANEL_FOCUS_RESERVE = 118;
/** Панель «тонкая настройка эффекта» — превью сжимается, как в коррекции. */
const EFFECTS_TUNE_OVERLAY_RESERVE = 318;
const EFFECTS_TUNE_FOCUS_RESERVE = 148;
const TONE_FOCUS_CLEAR_MS = 4500;
const EFFECTS_SHEET_DISMISS_Y = EFFECTS_SHEET_H + 80;
const EDITOR_LOOK_PRESETS_KEY = 'photoEditor.editorLookPresets.v1';
const LEGACY_EFFECT_PRESETS_KEY = 'photoEditor.userEffectPresets.v1';
const INLINE_SHEET_DISMISS_Y = 420;
const CROP_HINT_STORAGE_KEY = 'photoEditor.cropHintDismissed';
const IMAGE_STICKER_DEFAULT = 72;

function dragBoundsForOverlay(item: OverlayItem, canvasSize: number) {
  if (item.kind === 'imageSticker' || item.kind === 'metaSticker') {
    return { maxX: Math.max(0, canvasSize - item.w), maxY: Math.max(0, canvasSize - item.h) };
  }
  return { maxX: canvasSize - 8, maxY: canvasSize - 8 };
}

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatToneRowValue(key: ToneRowKey, v: number): string {
  switch (key) {
    case 'brightness':
    case 'warmth':
      return (v >= 0 ? '+' : '') + v.toFixed(2);
    case 'contrast':
      return `${v.toFixed(2)}×`;
    case 'saturation':
      return `${Math.round(v * 100)}%`;
    case 'grain':
    case 'vignette':
    case 'fade':
      return `${Math.round(v * 100)}%`;
    case 'tint':
      return (v >= 0 ? '+' : '') + v.toFixed(2);
    case 'shadows':
    case 'highlights':
      return `${Math.round(v * 100)}%`;
    default:
      return String(v);
  }
}

function getImageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
  });
}

/** Центральный кроп исходника под соотношение rw:rh. */
function centerCropRect(sw: number, sh: number, rw: number, rh: number) {
  const targetAr = rw / rh;
  const srcAr = sw / sh;
  let cw: number;
  let ch: number;
  if (srcAr > targetAr) {
    ch = sh;
    cw = Math.round(sh * targetAr);
  } else {
    cw = sw;
    ch = Math.round(sw / targetAr);
  }
  const originX = Math.max(0, Math.round((sw - cw) / 2));
  const originY = Math.max(0, Math.round((sh - ch) / 2));
  const width = Math.max(1, Math.min(cw, sw - originX));
  const height = Math.max(1, Math.min(ch, sh - originY));
  return { originX, originY, width, height };
}

function exportTargetPixelSize(preset: { w: number; h: number }, longEdge: number) {
  if (preset.h >= preset.w) {
    const height = longEdge;
    const width = Math.max(1, Math.round((longEdge * preset.w) / preset.h));
    return { width, height };
  }
  const width = longEdge;
  const height = Math.max(1, Math.round((longEdge * preset.h) / preset.w));
  return { width, height };
}

async function finalizeExportImage(
  uri: string,
  preset: { w: number; h: number },
  opts: { longEdge: number; compress?: number }
): Promise<string> {
  const { width: sw, height: sh } = await getImageSize(uri);
  const crop = centerCropRect(sw, sh, preset.w, preset.h);
  const { width: tw, height: th } = exportTargetPixelSize(preset, opts.longEdge);
  const result = await manipulateAsync(
    uri,
    [
      {
        crop: {
          originX: crop.originX,
          originY: crop.originY,
          width: crop.width,
          height: crop.height,
        },
      },
      { resize: { width: tw, height: th } },
    ],
    { compress: opts.compress ?? 0.9, format: SaveFormat.JPEG }
  );
  return result.uri;
}

function ExportCropGuide({ box, rw, rh, color }: { box: number; rw: number; rh: number; color: string }) {
  const ar = rw / rh;
  let frameW: number;
  let frameH: number;
  let left: number;
  let top: number;
  if (ar < 1) {
    frameH = box;
    frameW = box * ar;
    left = (box - frameW) / 2;
    top = 0;
  } else {
    frameW = box;
    frameH = box / ar;
    left = 0;
    top = (box - frameH) / 2;
  }
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 14 }]}>
      <View
        style={{
          position: 'absolute',
          left,
          top,
          width: frameW,
          height: frameH,
          borderWidth: 2,
          borderColor: color,
        }}
      />
    </View>
  );
}

function clampPan2d(panX: number, panY: number, C: number, dispW: number, dispH: number) {
  const minPanX = Math.min((C - dispW) / 2, (dispW - C) / 2);
  const maxPanX = Math.max((C - dispW) / 2, (dispW - C) / 2);
  const minPanY = Math.min((C - dispH) / 2, (dispH - C) / 2);
  const maxPanY = Math.max((C - dispH) / 2, (dispH - C) / 2);
  return {
    x: Math.max(minPanX, Math.min(maxPanX, panX)),
    y: Math.max(minPanY, Math.min(maxPanY, panY)),
  };
}

const TAP_MOVE_PX = 12;

function DraggableLayer({
  item,
  onPositionChange,
  onDragEnd,
  onTap,
  wrapStyle,
  canvasSize,
  children,
}: {
  item: OverlayItem;
  onPositionChange: (id: string, x: number, y: number) => void;
  onDragEnd?: () => void;
  /** Тап без сдвига — выбор слоя. */
  onTap?: (id: string) => void;
  wrapStyle?: ViewStyle;
  canvasSize: number;
  children: React.ReactNode;
}) {
  const itemRef = useRef(item);
  itemRef.current = item;
  const origin = useRef({ x: item.x, y: item.y });
  const moved = useRef(false);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          const it = itemRef.current;
          origin.current = { x: it.x, y: it.y };
          moved.current = false;
        },
        onPanResponderMove: (_, g) => {
          if (Math.abs(g.dx) > TAP_MOVE_PX || Math.abs(g.dy) > TAP_MOVE_PX) moved.current = true;
          const it = itemRef.current;
          const { maxX, maxY } = dragBoundsForOverlay(it, canvasSize);
          const nx = Math.max(0, Math.min(maxX, origin.current.x + g.dx));
          const ny = Math.max(0, Math.min(maxY, origin.current.y + g.dy));
          onPositionChange(it.id, nx, ny);
        },
        onPanResponderRelease: () => {
          const it = itemRef.current;
          if (moved.current) onDragEnd?.();
          else onTap?.(it.id);
        },
        onPanResponderTerminate: () => {
          if (moved.current) onDragEnd?.();
        },
      }),
    [onPositionChange, onDragEnd, onTap, canvasSize]
  );

  return (
    <View
      {...pan.panHandlers}
      style={[styles.layerWrap, { left: item.x, top: item.y }, wrapStyle]}
    >
      {children}
    </View>
  );
}

function DraggableEmojiLayer({
  item,
  selected,
  accentColor,
  onSelect,
  onPositionChange,
  onDragEnd,
  onDelete,
  canvasSize,
}: {
  item: Extract<OverlayItem, { kind: 'emoji' }>;
  selected: boolean;
  accentColor: string;
  onSelect: (id: string) => void;
  onPositionChange: (id: string, x: number, y: number) => void;
  onDragEnd?: () => void;
  onDelete: (id: string) => void;
  canvasSize: number;
}) {
  return (
    <DraggableLayer
      item={item}
      onPositionChange={onPositionChange}
      onDragEnd={onDragEnd}
      onTap={onSelect}
      wrapStyle={{ zIndex: selected ? 22 : 12 }}
      canvasSize={canvasSize}
    >
      <>
        <View
          style={
            selected
              ? {
                  paddingHorizontal: 4,
                  paddingVertical: 2,
                  borderRadius: 12,
                  borderWidth: 2,
                  borderColor: accentColor,
                }
              : undefined
          }
        >
          <Text style={{ fontSize: item.size }} selectable={false} pointerEvents="none">
            {item.emoji}
          </Text>
        </View>
        {selected ? (
          <Pressable
            accessibilityLabel="Удалить эмодзи"
            hitSlop={12}
            onPress={() => onDelete(item.id)}
            style={[styles.textDeleteHit, { backgroundColor: accentColor, shadowColor: '#000' }]}
          >
            <Ionicons name="close" size={16} color="#fff" />
          </Pressable>
        ) : null}
      </>
    </DraggableLayer>
  );
}

function DraggableImageStickerLayer({
  item,
  selected,
  accentColor,
  onSelect,
  onPositionChange,
  onDragEnd,
  onDelete,
  canvasSize,
}: {
  item: Extract<OverlayItem, { kind: 'imageSticker' }>;
  selected: boolean;
  accentColor: string;
  onSelect: (id: string) => void;
  onPositionChange: (id: string, x: number, y: number) => void;
  onDragEnd?: () => void;
  onDelete: (id: string) => void;
  canvasSize: number;
}) {
  return (
    <DraggableLayer
      item={item}
      onPositionChange={onPositionChange}
      onDragEnd={onDragEnd}
      onTap={onSelect}
      wrapStyle={{ zIndex: selected ? 22 : 12 }}
      canvasSize={canvasSize}
    >
      <>
        <View
          style={
            selected
              ? {
                  borderRadius: 14,
                  borderWidth: 2,
                  borderColor: accentColor,
                }
              : undefined
          }
        >
          <Image
            source={{ uri: item.uri }}
            style={{ width: item.w, height: item.h, borderRadius: 12 }}
            resizeMode="cover"
          />
        </View>
        {selected ? (
          <Pressable
            accessibilityLabel="Удалить стикер"
            hitSlop={12}
            onPress={() => onDelete(item.id)}
            style={[styles.textDeleteHit, { backgroundColor: accentColor, shadowColor: '#000' }]}
          >
            <Ionicons name="close" size={16} color="#fff" />
          </Pressable>
        ) : null}
      </>
    </DraggableLayer>
  );
}

function DraggableTextLayer({
  item,
  selected,
  isEditing,
  accentColor,
  onSelect,
  onPositionChange,
  onDragEnd,
  onDelete,
  onTextChange,
  onFinishEdit,
  canvasSize,
}: {
  item: Extract<OverlayItem, { kind: 'text' }>;
  selected: boolean;
  isEditing: boolean;
  accentColor: string;
  onSelect: (id: string) => void;
  onPositionChange: (id: string, x: number, y: number) => void;
  onDragEnd?: () => void;
  onDelete: (id: string) => void;
  onTextChange: (id: string, text: string) => void;
  onFinishEdit: (id: string) => void;
  canvasSize: number;
}) {
  const itemRef = useRef(item);
  itemRef.current = item;
  const origin = useRef({ x: item.x, y: item.y });
  const moved = useRef(false);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !isEditing,
        onMoveShouldSetPanResponder: () => !isEditing,
        onPanResponderGrant: () => {
          const it = itemRef.current;
          origin.current = { x: it.x, y: it.y };
          moved.current = false;
        },
        onPanResponderMove: (_, g) => {
          if (isEditing) return;
          if (Math.abs(g.dx) > TAP_MOVE_PX || Math.abs(g.dy) > TAP_MOVE_PX) moved.current = true;
          const it = itemRef.current;
          const { maxX, maxY } = dragBoundsForOverlay(it, canvasSize);
          const nx = Math.max(0, Math.min(maxX, origin.current.x + g.dx));
          const ny = Math.max(0, Math.min(maxY, origin.current.y + g.dy));
          onPositionChange(it.id, nx, ny);
        },
        onPanResponderRelease: () => {
          if (isEditing) return;
          const it = itemRef.current;
          if (moved.current) onDragEnd?.();
          else onSelect(it.id);
        },
        onPanResponderTerminate: () => {
          if (!isEditing && moved.current) onDragEnd?.();
        },
      }),
    [isEditing, onPositionChange, onSelect, onDragEnd, canvasSize]
  );

  const textStyle = {
    color: item.color,
    fontSize: item.fontSize,
    fontWeight: '900' as const,
    textShadowColor: 'rgba(0,0,0,0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  };

  return (
    <View
      {...pan.panHandlers}
      style={[styles.layerWrap, { left: item.x, top: item.y, zIndex: selected ? 22 : 12 }]}
    >
      <View
        style={
          selected
            ? {
                paddingHorizontal: 6,
                paddingVertical: 4,
                borderRadius: 10,
                borderWidth: 2,
                borderColor: accentColor,
              }
            : undefined
        }
      >
        {isEditing ? (
          <TextInput
            value={item.text}
            onChangeText={(t) => onTextChange(item.id, t)}
            onBlur={() => onFinishEdit(item.id)}
            multiline
            autoFocus
            underlineColorAndroid="transparent"
            selectionColor={accentColor}
            style={[textStyle, styles.inlineTextEdit]}
          />
        ) : (
          <Text style={textStyle} selectable={false} pointerEvents="none">
            {item.text}
          </Text>
        )}
      </View>
      {selected ? (
        <Pressable
          accessibilityLabel="Удалить текст"
          hitSlop={12}
          onPress={() => onDelete(item.id)}
          style={[
            styles.textDeleteHit,
            { backgroundColor: accentColor, shadowColor: '#000' },
          ]}
        >
          <Ionicons name="close" size={16} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

function DraggableMetaLayer({
  item,
  selected,
  showDelete,
  accentColor,
  isDark,
  onSelect,
  onPositionChange,
  onDragEnd,
  onDelete,
  canvasSize,
}: {
  item: Extract<OverlayItem, { kind: 'metaSticker' }>;
  selected: boolean;
  /** Показывать крестик удаления (включается для всех меток, если выбрана любая метка). */
  showDelete: boolean;
  accentColor: string;
  isDark: boolean;
  onSelect: (id: string) => void;
  onPositionChange: (id: string, x: number, y: number) => void;
  onDragEnd?: () => void;
  onDelete: (id: string) => void;
  canvasSize: number;
}) {
  const itemRef = useRef(item);
  itemRef.current = item;
  const origin = useRef({ x: item.x, y: item.y });
  const moved = useRef(false);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          const it = itemRef.current;
          origin.current = { x: it.x, y: it.y };
          moved.current = false;
        },
        onPanResponderMove: (_, g) => {
          if (Math.abs(g.dx) > TAP_MOVE_PX || Math.abs(g.dy) > TAP_MOVE_PX) moved.current = true;
          const it = itemRef.current;
          const { maxX, maxY } = dragBoundsForOverlay(it, canvasSize);
          const nx = Math.max(0, Math.min(maxX, origin.current.x + g.dx));
          const ny = Math.max(0, Math.min(maxY, origin.current.y + g.dy));
          onPositionChange(it.id, nx, ny);
        },
        onPanResponderRelease: () => {
          const it = itemRef.current;
          if (moved.current) onDragEnd?.();
          else onSelect(it.id);
        },
        onPanResponderTerminate: () => {
          if (moved.current) onDragEnd?.();
        },
      }),
    [onPositionChange, onSelect, onDragEnd, canvasSize]
  );

  const chipBg = isDark ? 'rgba(28,32,44,0.88)' : 'rgba(255,255,255,0.92)';

  return (
    <View
      {...pan.panHandlers}
      style={[styles.layerWrap, { left: item.x, top: item.y, zIndex: selected ? 21 : 11 }]}
    >
      <View
        style={[
          styles.metaStickerCard,
          {
            width: item.w,
            minHeight: item.h,
            backgroundColor: chipBg,
            borderColor: selected ? accentColor : isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)',
            borderWidth: selected ? 2 : 1,
          },
        ]}
      >
        <View style={styles.metaStickerRow}>
          <Ionicons name={metaVariantIcon(item.variant)} size={16} color={accentColor} />
          <Text style={[styles.metaStickerLine1, { color: isDark ? '#f0f4fc' : '#1a1f2e' }]} numberOfLines={2}>
            {item.line1}
          </Text>
        </View>
        {item.line2 ? (
          <Text style={[styles.metaStickerLine2, { color: isDark ? '#9aa3b5' : '#4a5160' }]} numberOfLines={2}>
            {item.line2}
          </Text>
        ) : null}
        {item.variant === 'link' && item.href ? (
          <View style={styles.metaQrWrap}>
            <QRCode value={item.href} size={56} color="#111" backgroundColor="#fff" />
          </View>
        ) : null}
      </View>
      {showDelete ? (
        <Pressable
          accessibilityLabel="Удалить метку"
          hitSlop={12}
          onPress={() => onDelete(item.id)}
          style={[styles.textDeleteHit, { backgroundColor: accentColor, shadowColor: '#000' }]}
        >
          <Ionicons name="close" size={16} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

function CropRuleOfThirdsGrid({ lineColor }: { lineColor: string }) {
  const line = { backgroundColor: lineColor };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.gridLineV, { left: '33.33%' }, line]} />
      <View style={[styles.gridLineV, { left: '66.66%' }, line]} />
      <View style={[styles.gridLineH, { top: '33.33%' }, line]} />
      <View style={[styles.gridLineH, { top: '66.66%' }, line]} />
    </View>
  );
}

function cloneEditorSnapshot(s: EditorSnapshot): EditorSnapshot {
  return {
    ...s,
    overlays: s.overlays.map((o) => ({ ...o })),
    filterIntensities: { ...s.filterIntensities },
    filterTuneLift: { ...s.filterTuneLift },
    filterTuneWarmth: { ...s.filterTuneWarmth },
    filterTuneDepth: { ...s.filterTuneDepth },
    drawStrokes: s.drawStrokes.map((st) => ({
      ...st,
      points: st.points.map((p) => ({ ...p })),
    })),
  };
}

const FRAME_OPTIONS: { id: FrameId; label: string }[] = [
  { id: 'none', label: 'Без рамки' },
  { id: 'polaroid', label: 'Полароид' },
  { id: 'postcard', label: 'Открытка' },
  { id: 'rounded', label: 'Скругление' },
  { id: 'tape', label: 'Скотч' },
  { id: 'filmstrip', label: 'Плёнка' },
];

function getFrameLayout(frameId: FrameId, inner: number) {
  switch (frameId) {
    case 'polaroid':
      return {
        outerW: inner + 36,
        outerH: inner + 36 + 56,
        padL: 18,
        padR: 18,
        padT: 18,
        padB: 18 + 56,
        bg: '#f2f0eb',
        borderW: 0,
        borderC: 'transparent',
        outerRadius: 4,
        innerRadius: 0,
      };
    case 'postcard':
      return {
        outerW: inner + 24,
        outerH: inner + 24,
        padL: 12,
        padR: 12,
        padT: 12,
        padB: 12,
        bg: '#faf8f5',
        borderW: 2,
        borderC: '#d4cfc4',
        outerRadius: 8,
        innerRadius: 4,
      };
    case 'rounded':
      return {
        outerW: inner,
        outerH: inner,
        padL: 0,
        padR: 0,
        padT: 0,
        padB: 0,
        bg: 'transparent',
        borderW: 0,
        borderC: 'transparent',
        outerRadius: 20,
        innerRadius: 20,
      };
    case 'tape':
      return {
        outerW: inner + 32,
        outerH: inner + 36,
        padL: 16,
        padR: 16,
        padT: 22,
        padB: 14,
        bg: '#ebe6dc',
        borderW: 0,
        borderC: 'transparent',
        outerRadius: 6,
        innerRadius: 4,
      };
    case 'filmstrip':
      return {
        outerW: inner + 28,
        outerH: inner + 24,
        padL: 14,
        padR: 14,
        padT: 10,
        padB: 14,
        bg: '#121212',
        borderW: 0,
        borderC: 'transparent',
        outerRadius: 2,
        innerRadius: 0,
      };
    default:
      return {
        outerW: inner,
        outerH: inner,
        padL: 0,
        padR: 0,
        padT: 0,
        padB: 0,
        bg: 'transparent',
        borderW: 0,
        borderC: 'transparent',
        outerRadius: 12,
        innerRadius: 12,
      };
  }
}

function GrainOverlay({ opacity, size }: { opacity: number; size: number }) {
  const dots = useMemo(() => {
    const arr: { cx: number; cy: number; r: number; o: number }[] = [];
    let seed = 90210;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 80; i++) {
      arr.push({
        cx: rnd() * size,
        cy: rnd() * size,
        r: 0.4 + rnd() * 0.9,
        o: 0.12 + rnd() * 0.45,
      });
    }
    return arr;
  }, [size]);
  if (opacity <= 0.01) return null;
  return (
    <Svg
      width={size}
      height={size}
      style={[StyleSheet.absoluteFillObject, { opacity }]}
      pointerEvents="none"
    >
      {dots.map((d, i) => (
        <Circle key={i} cx={d.cx} cy={d.cy} r={d.r} fill="#ffffff" opacity={d.o} />
      ))}
    </Svg>
  );
}

function VignetteOverlay({ strength, size }: { strength: number; size: number }) {
  if (strength <= 0.01) return null;
  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFillObject} pointerEvents="none">
      <Defs>
        <RadialGradient id="photoEdVignette" cx="50%" cy="50%" rx="70%" ry="70%">
          <Stop offset="0%" stopColor="#000000" stopOpacity="0" />
          <Stop offset="100%" stopColor="#000000" stopOpacity={strength} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={size} height={size} fill="url(#photoEdVignette)" />
    </Svg>
  );
}

function metaVariantIcon(variant: MetaStickerVariant): keyof typeof Ionicons.glyphMap {
  switch (variant) {
    case 'time':
      return 'time-outline';
    case 'geo':
      return 'location-outline';
    case 'weather':
      return 'partly-sunny-outline';
    case 'link':
      return 'link-outline';
    case 'music':
      return 'musical-notes-outline';
    default:
      return 'pricetag-outline';
  }
}

async function fetchWeatherShort(lat: number, lng: number): Promise<string> {
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true`;
    const r = await fetch(u);
    const j = (await r.json()) as { current_weather?: { temperature?: number } };
    const t = j?.current_weather?.temperature;
    if (t == null) return 'Погода';
    return `${Math.round(t)}°C`;
  } catch {
    return 'Погода';
  }
}

function FramePreviewThumb({
  uri,
  frameKey,
  label,
  selected,
  onSelect,
  colors,
}: {
  uri: string;
  frameKey: FrameId;
  label: string;
  selected: boolean;
  onSelect: () => void;
  colors: { border: string; blue: string; muted: string };
}) {
  const thumbBox = 72;
  const innerBase = 46;
  const L0 = getFrameLayout(frameKey, innerBase);
  const fit = Math.min((thumbBox - 4) / L0.outerW, (thumbBox - 4) / L0.outerH);
  const outerW = L0.outerW * fit;
  const outerH = L0.outerH * fit;
  const photo = innerBase * fit;
  const padL = L0.padL * fit;
  const padR = L0.padR * fit;
  const padT = L0.padT * fit;
  const padB = L0.padB * fit;
  return (
    <Pressable onPress={onSelect} style={styles.thumbPress}>
      <View
        style={[
          styles.thumbFrame,
          {
            width: thumbBox,
            height: thumbBox,
            justifyContent: 'center',
            alignItems: 'center',
            borderColor: selected ? colors.blue : colors.border,
            borderWidth: selected ? 3 : StyleSheet.hairlineWidth,
          },
        ]}
      >
        <View
          style={{
            width: outerW,
            height: outerH,
            borderRadius: L0.outerRadius * fit,
            overflow: 'hidden',
            backgroundColor: L0.bg,
            borderWidth: L0.borderW * fit,
            borderColor: L0.borderC,
            paddingLeft: padL,
            paddingRight: padR,
            paddingTop: padT,
            paddingBottom: padB,
          }}
        >
          <Image
            source={{ uri }}
            style={{ width: photo, height: photo, borderRadius: L0.innerRadius * fit }}
            resizeMode="cover"
          />
        </View>
      </View>
      <Text style={[styles.thumbLabel, { color: colors.muted }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function EditorLookPresetThumb({
  uri,
  preset,
  colors,
  onApply,
  onDeleteRequest,
}: {
  uri: string;
  preset: EditorLookPreset;
  colors: { border: string; blue: string; text: string; muted: string };
  onApply: () => void;
  onDeleteRequest: () => void;
}) {
  const base = FILTERS[preset.filterId].overlay;
  const inten = preset.filterIntensities[preset.filterId] ?? 1;
  const depth = preset.filterTuneDepth[preset.filterId] ?? 1;
  const ov = base
    ? { ...base, backgroundColor: scaleRgbaAlpha(base.backgroundColor, inten * depth) }
    : null;
  const k = inten * depth;
  const sat = filterPhotoSaturate(preset.filterId, k);
  const [thumbSz, setThumbSz] = useState({ w: 108, h: 108 });
  return (
    <Pressable
      onPress={onApply}
      onLongPress={onDeleteRequest}
      delayLongPress={420}
      style={styles.lookPresetCard}
    >
      <View
        style={[styles.lookPresetThumbFrame, { borderColor: colors.border }]}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 0 && height > 0) {
            setThumbSz((prev) => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
          }
        }}
      >
        <EditorPhotoLayer
          uri={uri}
          width={thumbSz.w}
          height={thumbSz.h}
          saturate={sat}
          style={StyleSheet.absoluteFillObject}
        />
        {ov ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, ov]} /> : null}
      </View>
      <Text style={[styles.lookPresetCardLabel, { color: colors.text }]} numberOfLines={2}>
        {preset.name}
      </Text>
    </Pressable>
  );
}

function FilterPreviewThumb({
  uri,
  filterKey,
  selected,
  intensity,
  onSelect,
  onLongPress,
  colors,
}: {
  uri: string;
  filterKey: FilterId;
  selected: boolean;
  intensity: number;
  onSelect: () => void;
  onLongPress?: () => void;
  colors: { border: string; blue: string; surfaceMuted: string; text: string; muted: string };
}) {
  const base = FILTERS[filterKey].overlay;
  const ov = base
    ? { ...base, backgroundColor: scaleRgbaAlpha(base.backgroundColor, intensity) }
    : null;
  const sat = filterPhotoSaturate(filterKey, intensity);
  return (
    <Pressable
      onPress={onSelect}
      onLongPress={onLongPress}
      delayLongPress={400}
      style={styles.thumbPress}
    >
      <View
        style={[
          styles.thumbFrame,
          {
            borderColor: selected ? colors.blue : colors.border,
            borderWidth: selected ? 3 : StyleSheet.hairlineWidth,
          },
        ]}
      >
        <EditorPhotoLayer
          uri={uri}
          width={EFFECT_THUMB_BOX}
          height={EFFECT_THUMB_BOX}
          saturate={sat}
          style={styles.thumbImg}
        />
        {ov ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, ov]} /> : null}
      </View>
      <Text style={[styles.thumbLabel, { color: colors.muted }]} numberOfLines={1}>
        {FILTERS[filterKey].label}
      </Text>
    </Pressable>
  );
}

export function PhotoEditorScreen({ navigation, route }: Props) {
  const { imageUri: initialUri } = route.params;
  const { colors, softUi, tokens, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const { setProfilePhoto } = useAuth();

  const cardStyle = useMemo(() => cardBase(colors, isDark, tokens, softUi), [colors, isDark, tokens, softUi]);
  const rowStyle = useMemo(() => raisedRow(colors, isDark, tokens, softUi), [colors, isDark, tokens, softUi]);

  const [panel, setPanel] = useState<PanelKind>(null);
  const sheetAnim = useRef(new Animated.Value(EFFECTS_SHEET_DISMISS_Y)).current;
  const inlineSheetY = useRef(new Animated.Value(0)).current;
  const effectsSheetDragStart = useRef(0);
  const inlineSheetDragStart = useRef(0);

  const [workingUri, setWorkingUri] = useState(initialUri);
  const [imageBusy, setImageBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingToGallery, setSavingToGallery] = useState(false);
  const [filterId, setFilterId] = useState<FilterId>('none');
  const [filterIntensities, setFilterIntensities] = useState<Record<FilterId, number>>(defaultFilterIntensities);
  const [filterTuneLift, setFilterTuneLift] = useState<Record<FilterId, number>>(defaultFilterTuneZ);
  const [filterTuneWarmth, setFilterTuneWarmth] = useState<Record<FilterId, number>>(defaultFilterTuneZ);
  const [filterTuneDepth, setFilterTuneDepth] = useState<Record<FilterId, number>>(defaultFilterTuneDepth);
  const [effectTuneFilterId, setEffectTuneFilterId] = useState<FilterId | null>(null);
  const [effectTuneDragFocus, setEffectTuneDragFocus] = useState(false);
  const [editorLookPresets, setEditorLookPresets] = useState<EditorLookPreset[]>([]);
  const [lookPresetsModalVisible, setLookPresetsModalVisible] = useState(false);
  const [saveLookModalVisible, setSaveLookModalVisible] = useState(false);
  const [saveLookNameDraft, setSaveLookNameDraft] = useState('');
  const [overlays, setOverlays] = useState<OverlayItem[]>([]);
  const [textDraft, setTextDraft] = useState('');
  const [textColor, setTextColor] = useState(TEXT_COLORS[0]!);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [peekOriginal, setPeekOriginal] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [cropHintDismissed, setCropHintDismissed] = useState(false);
  const [historyTick, setHistoryTick] = useState(0);
  const bgTapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toneFocusClearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const effectTuneFocusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Коррекция: яркость −1…1, контраст 0.25…1.95, насыщенность 0…1, зерно/виньетка/температура. */
  const [frameId, setFrameId] = useState<FrameId>('none');
  const [toneBrightness, setToneBrightness] = useState(0);
  const [toneContrast, setToneContrast] = useState(1);
  const [toneSaturation, setToneSaturation] = useState(1);
  const [toneGrain, setToneGrain] = useState(0);
  const [toneVignette, setToneVignette] = useState(0);
  const [toneWarmth, setToneWarmth] = useState(0);
  const [toneFade, setToneFade] = useState(0);
  const [toneTint, setToneTint] = useState(0);
  const [toneShadows, setToneShadows] = useState(0);
  const [toneHighlights, setToneHighlights] = useState(0);
  const [tonePickerKey, setTonePickerKey] = useState<ToneRowKey>('brightness');
  /** Во время движения ползунка — только он и превью; остальное схлопывается. */
  const [toneDragFocusKey, setToneDragFocusKey] = useState<ToneRowKey | null>(null);
  const [drawStrokes, setDrawStrokes] = useState<DrawStroke[]>([]);
  const [drawMode, setDrawMode] = useState(false);
  const [drawColor, setDrawColor] = useState('#000000');
  const [drawWidth, setDrawWidth] = useState(4);
  const [liveStroke, setLiveStroke] = useState<DrawStroke | null>(null);
  const [metaDraftLink, setMetaDraftLink] = useState('');
  const [metaDraftMusic, setMetaDraftMusic] = useState('');
  const [metaBusy, setMetaBusy] = useState(false);
  const [exportFormatId, setExportFormatId] = useState<ExportFormatId>('1:1');
  const [stripMetadataOnExport, setStripMetadataOnExport] = useState(true);
  const [shareBusy, setShareBusy] = useState(false);
  const [copyBusy, setCopyBusy] = useState(false);
  const [draftSaveEnabled, setDraftSaveEnabled] = useState(false);
  const [editorHubFabOpen, setEditorHubFabOpen] = useState(false);
  const drawColorRef = useRef(drawColor);
  const drawWidthRef = useRef(drawWidth);
  drawColorRef.current = drawColor;
  drawWidthRef.current = drawWidth;
  const activeDrawStrokeRef = useRef<{ id: string; points: { x: number; y: number }[] } | null>(null);

  const [cropMode, setCropMode] = useState(false);
  const [imgNatural, setImgNatural] = useState<{ w: number; h: number } | null>(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropPan, setCropPan] = useState({ x: 0, y: 0 });
  const cropPanRef = useRef(cropPan);
  cropPanRef.current = cropPan;
  const cropZoomRef = useRef(cropZoom);
  cropZoomRef.current = cropZoom;
  const cropPanStart = useRef({ x: 0, y: 0 });
  const pinchBaseZoom = useRef(1);
  const cropViewRef = useRef<View>(null);

  const editorStateRef = useRef({
    workingUri: initialUri,
    filterId: 'none' as FilterId,
    filterIntensities: defaultFilterIntensities(),
    filterTuneLift: defaultFilterTuneZ(),
    filterTuneWarmth: defaultFilterTuneZ(),
    filterTuneDepth: defaultFilterTuneDepth(),
    frameId: 'none' as FrameId,
    toneBrightness: 0,
    toneContrast: 1,
    toneSaturation: 1,
    toneGrain: 0,
    toneVignette: 0,
    toneWarmth: 0,
    toneFade: 0,
    toneTint: 0,
    toneShadows: 0,
    toneHighlights: 0,
    drawStrokes: [] as DrawStroke[],
    overlays: [] as OverlayItem[],
  });
  editorStateRef.current = {
    workingUri,
    filterId,
    filterIntensities,
    filterTuneLift,
    filterTuneWarmth,
    filterTuneDepth,
    frameId,
    toneBrightness,
    toneContrast,
    toneSaturation,
    toneGrain,
    toneVignette,
    toneWarmth,
    toneFade,
    toneTint,
    toneShadows,
    toneHighlights,
    drawStrokes,
    overlays,
  };

  const historyRef = useRef<EditorSnapshot[]>([]);
  const historyIndexRef = useRef(0);

  const shotRef = useRef<InstanceType<typeof ViewShot> | null>(null);

  const clearToneDragFocus = useCallback(() => {
    if (toneFocusClearTimer.current) {
      clearTimeout(toneFocusClearTimer.current);
      toneFocusClearTimer.current = null;
    }
    setToneDragFocusKey(null);
  }, []);

  const pushHistory = useCallback((override?: Partial<EditorSnapshot>) => {
    const b = editorStateRef.current;
    const snap = cloneEditorSnapshot({
      workingUri: override?.workingUri ?? b.workingUri,
      filterId: override?.filterId ?? b.filterId,
      filterIntensities: override?.filterIntensities
        ? { ...b.filterIntensities, ...override.filterIntensities }
        : { ...b.filterIntensities },
      filterTuneLift: override?.filterTuneLift
        ? { ...b.filterTuneLift, ...override.filterTuneLift }
        : { ...b.filterTuneLift },
      filterTuneWarmth: override?.filterTuneWarmth
        ? { ...b.filterTuneWarmth, ...override.filterTuneWarmth }
        : { ...b.filterTuneWarmth },
      filterTuneDepth: override?.filterTuneDepth
        ? { ...b.filterTuneDepth, ...override.filterTuneDepth }
        : { ...b.filterTuneDepth },
      frameId: override?.frameId ?? b.frameId,
      toneBrightness: override?.toneBrightness ?? b.toneBrightness,
      toneContrast: override?.toneContrast ?? b.toneContrast,
      toneSaturation: override?.toneSaturation ?? b.toneSaturation,
      toneGrain: override?.toneGrain ?? b.toneGrain,
      toneVignette: override?.toneVignette ?? b.toneVignette,
      toneWarmth: override?.toneWarmth ?? b.toneWarmth,
      toneFade: override?.toneFade ?? b.toneFade,
      toneTint: override?.toneTint ?? b.toneTint,
      toneShadows: override?.toneShadows ?? b.toneShadows,
      toneHighlights: override?.toneHighlights ?? b.toneHighlights,
      drawStrokes: (override?.drawStrokes ?? b.drawStrokes).map((st) => ({
        ...st,
        points: st.points.map((p) => ({ ...p })),
      })),
      overlays: (override?.overlays ?? b.overlays).map((o) => ({ ...o })),
    });
    const h = historyRef.current;
    const i = historyIndexRef.current;
    historyRef.current = [...h.slice(0, i + 1), snap];
    historyIndexRef.current = historyRef.current.length - 1;
    setHistoryTick((t) => t + 1);
  }, []);

  const resetToneCorrection = useCallback(() => {
    clearToneDragFocus();
    setToneBrightness(0);
    setToneContrast(1);
    setToneSaturation(1);
    setToneWarmth(0);
    setToneGrain(0);
    setToneVignette(0);
    setToneFade(0);
    setToneTint(0);
    setToneShadows(0);
    setToneHighlights(0);
    pushHistory({
      toneBrightness: 0,
      toneContrast: 1,
      toneSaturation: 1,
      toneWarmth: 0,
      toneGrain: 0,
      toneVignette: 0,
      toneFade: 0,
      toneTint: 0,
      toneShadows: 0,
      toneHighlights: 0,
    });
  }, [pushHistory, clearToneDragFocus]);

  const tonePanelSlider = useMemo(() => {
    const row = TONE_CONTROLS.find((t) => t.key === tonePickerKey) ?? TONE_CONTROLS[0]!;
    const k = row.key;
    let value: number;
    switch (k) {
      case 'brightness':
        value = toneBrightness;
        break;
      case 'contrast':
        value = toneContrast;
        break;
      case 'saturation':
        value = toneSaturation;
        break;
      case 'warmth':
        value = toneWarmth;
        break;
      case 'grain':
        value = toneGrain;
        break;
      case 'vignette':
        value = toneVignette;
        break;
      case 'fade':
        value = toneFade;
        break;
      case 'tint':
        value = toneTint;
        break;
      case 'shadows':
        value = toneShadows;
        break;
      case 'highlights':
        value = toneHighlights;
        break;
      default:
        value = 0;
    }
    const onValueChange = (v: number) => {
      switch (k) {
        case 'brightness':
          setToneBrightness(v);
          break;
        case 'contrast':
          setToneContrast(v);
          break;
        case 'saturation':
          setToneSaturation(v);
          break;
        case 'warmth':
          setToneWarmth(v);
          break;
        case 'grain':
          setToneGrain(v);
          break;
        case 'vignette':
          setToneVignette(v);
          break;
        case 'fade':
          setToneFade(v);
          break;
        case 'tint':
          setToneTint(v);
          break;
        case 'shadows':
          setToneShadows(v);
          break;
        case 'highlights':
          setToneHighlights(v);
          break;
        default:
          break;
      }
    };
    const onSlidingStart = () => {
      setToneDragFocusKey(k);
      if (toneFocusClearTimer.current) {
        clearTimeout(toneFocusClearTimer.current);
      }
      toneFocusClearTimer.current = setTimeout(() => {
        toneFocusClearTimer.current = null;
        setToneDragFocusKey(null);
      }, TONE_FOCUS_CLEAR_MS);
    };
    const onSlidingComplete = (v: number) => {
      if (toneFocusClearTimer.current) {
        clearTimeout(toneFocusClearTimer.current);
        toneFocusClearTimer.current = null;
      }
      setToneDragFocusKey(null);
      switch (k) {
        case 'brightness':
          pushHistory({ toneBrightness: v });
          break;
        case 'contrast':
          pushHistory({ toneContrast: v });
          break;
        case 'saturation':
          pushHistory({ toneSaturation: v });
          break;
        case 'warmth':
          pushHistory({ toneWarmth: v });
          break;
        case 'grain':
          pushHistory({ toneGrain: v });
          break;
        case 'vignette':
          pushHistory({ toneVignette: v });
          break;
        case 'fade':
          pushHistory({ toneFade: v });
          break;
        case 'tint':
          pushHistory({ toneTint: v });
          break;
        case 'shadows':
          pushHistory({ toneShadows: v });
          break;
        case 'highlights':
          pushHistory({ toneHighlights: v });
          break;
        default:
          break;
      }
    };
    return { row, value, onValueChange, onSlidingStart, onSlidingComplete };
  }, [
    tonePickerKey,
    toneBrightness,
    toneContrast,
    toneSaturation,
    toneWarmth,
    toneGrain,
    toneVignette,
    toneFade,
    toneTint,
    toneShadows,
    toneHighlights,
    pushHistory,
  ]);

  const applySnapshot = useCallback((s: EditorSnapshot) => {
    setWorkingUri(s.workingUri);
    setFilterId(s.filterId);
    setFilterIntensities(
      s.filterIntensities ? { ...defaultFilterIntensities(), ...s.filterIntensities } : defaultFilterIntensities()
    );
    setFilterTuneLift({ ...defaultFilterTuneZ(), ...(s.filterTuneLift ?? {}) });
    setFilterTuneWarmth({ ...defaultFilterTuneZ(), ...(s.filterTuneWarmth ?? {}) });
    setFilterTuneDepth({ ...defaultFilterTuneDepth(), ...(s.filterTuneDepth ?? {}) });
    setFrameId(s.frameId ?? 'none');
    setToneBrightness(s.toneBrightness);
    setToneContrast(s.toneContrast);
    setToneSaturation(s.toneSaturation);
    setToneGrain(s.toneGrain ?? 0);
    setToneVignette(s.toneVignette ?? 0);
    setToneWarmth(s.toneWarmth ?? 0);
    setToneFade(s.toneFade ?? 0);
    setToneTint(s.toneTint ?? 0);
    setToneShadows(s.toneShadows ?? 0);
    setToneHighlights(s.toneHighlights ?? 0);
    setDrawStrokes(
      (s.drawStrokes ?? []).map((st) => ({
        ...st,
        points: st.points.map((p) => ({ ...p })),
      }))
    );
    setOverlays(s.overlays.map((o) => ({ ...o })));
    activeDrawStrokeRef.current = null;
    setLiveStroke(null);
  }, []);

  const undo = useCallback(() => {
    const i = historyIndexRef.current;
    if (i <= 0) return;
    historyIndexRef.current = i - 1;
    applySnapshot(historyRef.current[i - 1]!);
    setSelectedOverlayId(null);
    setEditingTextId(null);
    setHistoryTick((t) => t + 1);
  }, [applySnapshot]);

  const redo = useCallback(() => {
    const i = historyIndexRef.current;
    const h = historyRef.current;
    if (i >= h.length - 1) return;
    historyIndexRef.current = i + 1;
    applySnapshot(h[i + 1]!);
    setSelectedOverlayId(null);
    setEditingTextId(null);
    setHistoryTick((t) => t + 1);
  }, [applySnapshot]);

  useEffect(() => {
    const initial: EditorSnapshot = {
      workingUri: initialUri,
      filterId: 'none',
      filterIntensities: defaultFilterIntensities(),
      filterTuneLift: defaultFilterTuneZ(),
      filterTuneWarmth: defaultFilterTuneZ(),
      filterTuneDepth: defaultFilterTuneDepth(),
      frameId: 'none',
      toneBrightness: 0,
      toneContrast: 1,
      toneSaturation: 1,
      toneGrain: 0,
      toneVignette: 0,
      toneWarmth: 0,
      toneFade: 0,
      toneTint: 0,
      toneShadows: 0,
      toneHighlights: 0,
      drawStrokes: [],
      overlays: [],
    };
    historyRef.current = [cloneEditorSnapshot(initial)];
    historyIndexRef.current = 0;
    setHistoryTick((t) => t + 1);
  }, [initialUri]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const v = await AsyncStorage.getItem(CROP_HINT_STORAGE_KEY);
        if (!cancelled) setCropHintDismissed(v === '1');
      } catch {
        if (!cancelled) setCropHintDismissed(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () => () => {
      if (bgTapTimer.current) clearTimeout(bgTapTimer.current);
    },
    []
  );

  useEffect(() => {
    if (panel) setDrawMode(false);
  }, [panel]);

  useEffect(() => {
    const t = setTimeout(() => setDraftSaveEnabled(true), 2600);
    return () => clearTimeout(t);
  }, []);

  const draftRestoreOfferedRef = useRef(false);
  useEffect(() => {
    if (draftRestoreOfferedRef.current) return;
    draftRestoreOfferedRef.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(PHOTO_EDITOR_DRAFT_KEY);
        if (!raw || cancelled) return;
        const d = JSON.parse(raw) as {
          v?: number;
          initialUri?: string;
          workingUri?: string;
          filterId?: FilterId;
          filterIntensities?: Record<FilterId, number>;
          filterTuneLift?: Record<FilterId, number>;
          filterTuneWarmth?: Record<FilterId, number>;
          filterTuneDepth?: Record<FilterId, number>;
          frameId?: FrameId;
          toneBrightness?: number;
          toneContrast?: number;
          toneSaturation?: number;
          toneGrain?: number;
          toneVignette?: number;
          toneWarmth?: number;
          toneFade?: number;
          toneTint?: number;
          toneShadows?: number;
          toneHighlights?: number;
          drawStrokes?: DrawStroke[];
          overlays?: OverlayItem[];
          exportFormatId?: ExportFormatId;
          stripMetadataOnExport?: boolean;
        };
        if (d.v !== 1 || d.initialUri !== initialUri || !d.workingUri) return;
        Alert.alert('Черновик', 'Восстановить несохранённые правки?', [
          {
            text: 'Нет',
            style: 'cancel',
            onPress: () => void AsyncStorage.removeItem(PHOTO_EDITOR_DRAFT_KEY),
          },
          {
            text: 'Да',
            onPress: () => {
              setWorkingUri(d.workingUri!);
              setFilterId(d.filterId ?? 'none');
              setFilterIntensities({ ...defaultFilterIntensities(), ...d.filterIntensities });
              setFilterTuneLift({ ...defaultFilterTuneZ(), ...d.filterTuneLift });
              setFilterTuneWarmth({ ...defaultFilterTuneZ(), ...d.filterTuneWarmth });
              setFilterTuneDepth({ ...defaultFilterTuneDepth(), ...d.filterTuneDepth });
              setFrameId(d.frameId ?? 'none');
              setToneBrightness(d.toneBrightness ?? 0);
              setToneContrast(d.toneContrast ?? 1);
              setToneSaturation(d.toneSaturation ?? 1);
              setToneGrain(d.toneGrain ?? 0);
              setToneVignette(d.toneVignette ?? 0);
              setToneWarmth(d.toneWarmth ?? 0);
              setToneFade(d.toneFade ?? 0);
              setToneTint(d.toneTint ?? 0);
              setToneShadows(d.toneShadows ?? 0);
              setToneHighlights(d.toneHighlights ?? 0);
              setDrawStrokes(
                (d.drawStrokes ?? []).map((st) => ({
                  ...st,
                  points: st.points.map((p) => ({ ...p })),
                }))
              );
              setOverlays((d.overlays ?? []).map((o) => ({ ...o })));
              setExportFormatId(d.exportFormatId ?? '1:1');
              setStripMetadataOnExport(d.stripMetadataOnExport ?? true);
              const snap = cloneEditorSnapshot({
                workingUri: d.workingUri!,
                filterId: d.filterId ?? 'none',
                filterIntensities: { ...defaultFilterIntensities(), ...d.filterIntensities },
                filterTuneLift: { ...defaultFilterTuneZ(), ...d.filterTuneLift },
                filterTuneWarmth: { ...defaultFilterTuneZ(), ...d.filterTuneWarmth },
                filterTuneDepth: { ...defaultFilterTuneDepth(), ...d.filterTuneDepth },
                frameId: d.frameId ?? 'none',
                toneBrightness: d.toneBrightness ?? 0,
                toneContrast: d.toneContrast ?? 1,
                toneSaturation: d.toneSaturation ?? 1,
                toneGrain: d.toneGrain ?? 0,
                toneVignette: d.toneVignette ?? 0,
                toneWarmth: d.toneWarmth ?? 0,
                toneFade: d.toneFade ?? 0,
                toneTint: d.toneTint ?? 0,
                toneShadows: d.toneShadows ?? 0,
                toneHighlights: d.toneHighlights ?? 0,
                drawStrokes: d.drawStrokes ?? [],
                overlays: d.overlays ?? [],
              });
              historyRef.current = [snap];
              historyIndexRef.current = 0;
              setHistoryTick((t) => t + 1);
              void AsyncStorage.removeItem(PHOTO_EDITOR_DRAFT_KEY);
            },
          },
        ]);
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialUri]);

  useEffect(() => {
    if (!draftSaveEnabled) return;
    const t = setTimeout(() => {
      const b = editorStateRef.current;
      void AsyncStorage.setItem(
        PHOTO_EDITOR_DRAFT_KEY,
        JSON.stringify({
          v: 1,
          initialUri,
          savedAt: Date.now(),
          workingUri: b.workingUri,
          filterId: b.filterId,
          filterIntensities: b.filterIntensities,
          filterTuneLift: b.filterTuneLift,
          filterTuneWarmth: b.filterTuneWarmth,
          filterTuneDepth: b.filterTuneDepth,
          frameId: b.frameId,
          toneBrightness: b.toneBrightness,
          toneContrast: b.toneContrast,
          toneSaturation: b.toneSaturation,
          toneGrain: b.toneGrain,
          toneVignette: b.toneVignette,
          toneWarmth: b.toneWarmth,
          toneFade: b.toneFade,
          toneTint: b.toneTint,
          toneShadows: b.toneShadows,
          toneHighlights: b.toneHighlights,
          drawStrokes: b.drawStrokes,
          overlays: b.overlays,
          exportFormatId,
          stripMetadataOnExport,
        })
      );
    }, 1400);
    return () => clearTimeout(t);
  }, [
    draftSaveEnabled,
    initialUri,
    exportFormatId,
    stripMetadataOnExport,
    workingUri,
    filterId,
    frameId,
    toneBrightness,
    toneContrast,
    toneSaturation,
    toneGrain,
    toneVignette,
    toneWarmth,
    toneFade,
    toneTint,
    toneShadows,
    toneHighlights,
    drawStrokes,
    overlays,
    filterIntensities,
    filterTuneLift,
    filterTuneWarmth,
    filterTuneDepth,
    historyTick,
  ]);

  const dismissCropHint = useCallback(() => {
    setCropHintDismissed(true);
    void AsyncStorage.setItem(CROP_HINT_STORAGE_KEY, '1');
  }, []);

  const handleCanvasBgPress = useCallback(() => {
    if (bgTapTimer.current) {
      clearTimeout(bgTapTimer.current);
      bgTapTimer.current = null;
      setEditingTextId(null);
      setCompareMode((v) => !v);
      setPeekOriginal(false);
      return;
    }
    bgTapTimer.current = setTimeout(() => {
      bgTapTimer.current = null;
      setSelectedOverlayId(null);
      setEditingTextId(null);
    }, 290);
  }, []);

  const drawBarH = drawMode ? 50 : 0;

  const toolStackH = BOTTOM_TOOLS_H + drawBarH + insets.bottom;

  const bottomChrome =
    toolStackH +
    12 +
    (panel === 'tones'
      ? toneDragFocusKey
        ? TONES_PANEL_FOCUS_RESERVE
        : TONES_PANEL_OVERLAY_RESERVE
      : panel === 'effects' && effectTuneFilterId && effectTuneFilterId !== 'none'
        ? effectTuneDragFocus
          ? EFFECTS_TUNE_FOCUS_RESERVE
          : EFFECTS_TUNE_OVERLAY_RESERVE
        : 0);

  const canvasSize = useMemo(() => {
    const top = insets.top + 56;
    const availH = winH - top - bottomChrome - 2;
    return Math.max(200, Math.min(winW - 16, availH, winW - 16));
  }, [winW, winH, insets.top, bottomChrome]);

  const canvasSizeSV = useSharedValue(canvasSize);
  useEffect(() => {
    canvasSizeSV.value = canvasSize;
  }, [canvasSize, canvasSizeSV]);

  useEffect(() => {
    if (panel !== 'tones') clearToneDragFocus();
  }, [panel, clearToneDragFocus]);

  useEffect(() => {
    return () => {
      if (toneFocusClearTimer.current) {
        clearTimeout(toneFocusClearTimer.current);
        toneFocusClearTimer.current = null;
      }
    };
  }, []);

  const editZoomSV = useSharedValue(1);
  const editPanX = useSharedValue(0);
  const editPanY = useSharedValue(0);
  const editPinchBase = useSharedValue(1);
  const editPanStartX = useSharedValue(0);
  const editPanStartY = useSharedValue(0);

  useEffect(() => {
    if (cropMode || compareMode) {
      editZoomSV.value = 1;
      editPanX.value = 0;
      editPanY.value = 0;
    }
  }, [cropMode, compareMode, editZoomSV, editPanX, editPanY]);

  const zoomAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: editPanX.value },
      { translateY: editPanY.value },
      { scale: editZoomSV.value },
    ],
  }));

  const editZoomGesture = useMemo(() => {
    const clampPan = (z: number, px: number, py: number, C: number) => {
      'worklet';
      if (z <= 1.01) return { x: 0, y: 0 };
      const lim = (C * (z - 1)) / 2;
      return {
        x: Math.min(lim, Math.max(-lim, px)),
        y: Math.min(lim, Math.max(-lim, py)),
      };
    };

    /** Нижние панели со скроллом/слайдерами: жесты холста отключены (см. также снятие GestureDetector с холста). */
    const zoomGesturesEnabled =
      panel !== 'tones' &&
      panel !== 'effects' &&
      panel !== 'frames' &&
      panel !== 'format' &&
      panel !== 'stickers';

    const pinch = Gesture.Pinch()
      .enabled(zoomGesturesEnabled)
      .onBegin(() => {
        editPinchBase.value = editZoomSV.value;
      })
      .onUpdate((e) => {
        const nz = Math.min(4, Math.max(1, editPinchBase.value * e.scale));
        editZoomSV.value = nz;
        const c = clampPan(nz, editPanX.value, editPanY.value, canvasSizeSV.value);
        editPanX.value = c.x;
        editPanY.value = c.y;
      })
      .onEnd(() => {
        if (editZoomSV.value < 1.02) {
          editZoomSV.value = withSpring(1);
          editPanX.value = withSpring(0);
          editPanY.value = withSpring(0);
        }
      });

    const pan = Gesture.Pan()
      .enabled(zoomGesturesEnabled)
      .onBegin(() => {
        editPanStartX.value = editPanX.value;
        editPanStartY.value = editPanY.value;
      })
      .onUpdate((e) => {
        if (editZoomSV.value <= 1.02) return;
        const nx = editPanStartX.value + e.translationX;
        const ny = editPanStartY.value + e.translationY;
        const c = clampPan(editZoomSV.value, nx, ny, canvasSizeSV.value);
        editPanX.value = c.x;
        editPanY.value = c.y;
      });

    const dbl = Gesture.Tap()
      .enabled(zoomGesturesEnabled)
      .numberOfTaps(2)
      .onEnd(() => {
        editZoomSV.value = withSpring(1);
        editPanX.value = withSpring(0);
        editPanY.value = withSpring(0);
      });

    return Gesture.Simultaneous(Gesture.Simultaneous(pinch, pan), dbl);
  }, [canvasSizeSV, editZoomSV, editPanX, editPanY, editPinchBase, editPanStartX, editPanStartY, panel]);

  const finishCloseEffects = useCallback(() => {
    if (effectTuneFocusTimer.current) {
      clearTimeout(effectTuneFocusTimer.current);
      effectTuneFocusTimer.current = null;
    }
    setEffectTuneDragFocus(false);
    setPanel(null);
    setEffectTuneFilterId(null);
  }, []);

  const endEffectTuneSliderInteraction = useCallback(() => {
    if (effectTuneFocusTimer.current) {
      clearTimeout(effectTuneFocusTimer.current);
      effectTuneFocusTimer.current = null;
    }
    setEffectTuneDragFocus(false);
  }, []);

  const startEffectTuneSliderFocus = useCallback(() => {
    setEffectTuneDragFocus(true);
    if (effectTuneFocusTimer.current) {
      clearTimeout(effectTuneFocusTimer.current);
    }
    effectTuneFocusTimer.current = setTimeout(() => {
      effectTuneFocusTimer.current = null;
      setEffectTuneDragFocus(false);
    }, TONE_FOCUS_CLEAR_MS);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const rawNew = await AsyncStorage.getItem(EDITOR_LOOK_PRESETS_KEY);
        if (rawNew && !cancelled) {
          const arr = JSON.parse(rawNew) as EditorLookPreset[];
          if (Array.isArray(arr)) {
            setEditorLookPresets(arr);
            return;
          }
        }
        const rawOld = await AsyncStorage.getItem(LEGACY_EFFECT_PRESETS_KEY);
        if (!rawOld || cancelled) return;
        const oldArr = JSON.parse(rawOld) as {
          id: string;
          name: string;
          filterId: FilterId;
          intensity: number;
          depth?: number;
          lift: number;
          warmth: number;
        }[];
        if (!Array.isArray(oldArr)) return;
        const z = defaultFilterTuneZ();
        const d = defaultFilterTuneDepth();
        const migrated: EditorLookPreset[] = oldArr.map((op) => ({
          id: op.id,
          name: op.name,
          filterId: op.filterId,
          filterIntensities: { ...defaultFilterIntensities(), [op.filterId]: op.intensity },
          filterTuneLift: { ...z, [op.filterId]: op.lift },
          filterTuneWarmth: { ...z, [op.filterId]: op.warmth },
          filterTuneDepth: { ...d, [op.filterId]: typeof op.depth === 'number' ? op.depth : 1 },
          frameId: 'none',
          toneBrightness: 0,
          toneContrast: 1,
          toneSaturation: 1,
          toneGrain: 0,
          toneVignette: 0,
          toneWarmth: 0,
          toneFade: 0,
          toneTint: 0,
          toneShadows: 0,
          toneHighlights: 0,
        }));
        setEditorLookPresets(migrated);
        await AsyncStorage.setItem(EDITOR_LOOK_PRESETS_KEY, JSON.stringify(migrated));
        await AsyncStorage.removeItem(LEGACY_EFFECT_PRESETS_KEY);
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!effectTuneFilterId) {
      endEffectTuneSliderInteraction();
    }
  }, [effectTuneFilterId, endEffectTuneSliderInteraction]);

  useEffect(
    () => () => {
      if (effectTuneFocusTimer.current) {
        clearTimeout(effectTuneFocusTimer.current);
        effectTuneFocusTimer.current = null;
      }
    },
    []
  );

  const effectsGrabPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          panel === 'effects' && Math.abs(g.dy) > Math.abs(g.dx) + 2 && Math.abs(g.dy) > 6,
        onPanResponderGrant: () => {
          effectsSheetDragStart.current =
            (sheetAnim as unknown as { _value?: number })._value ??
            (sheetAnim as unknown as { __getValue?: () => number }).__getValue?.() ??
            0;
        },
        onPanResponderMove: (_, g) => {
          const y = Math.max(0, effectsSheetDragStart.current + g.dy);
          sheetAnim.setValue(y);
        },
        onPanResponderRelease: (_, g) => {
          const y = effectsSheetDragStart.current + g.dy;
          const hide = y > EFFECTS_SHEET_H * 0.3 || g.vy > 0.85;
          if (hide) {
            Animated.timing(sheetAnim, {
              toValue: EFFECTS_SHEET_DISMISS_Y,
              duration: 220,
              useNativeDriver: true,
            }).start(() => {
              sheetAnim.setValue(EFFECTS_SHEET_DISMISS_Y);
              finishCloseEffects();
            });
          } else {
            Animated.spring(sheetAnim, { toValue: 0, friction: 8, tension: 64, useNativeDriver: true }).start();
          }
        },
      }),
    [panel, sheetAnim, finishCloseEffects]
  );

  const inlineGrabPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          (panel === 'tones' ||
            panel === 'stickers' ||
            panel === 'text' ||
            panel === 'frames' ||
            panel === 'meta' ||
            panel === 'format') &&
          Math.abs(g.dy) > Math.abs(g.dx) + 2 &&
          Math.abs(g.dy) > 6,
        onPanResponderGrant: () => {
          inlineSheetDragStart.current = (inlineSheetY as unknown as { _value?: number })._value ?? 0;
        },
        onPanResponderMove: (_, g) => {
          const y = Math.max(0, inlineSheetDragStart.current + g.dy);
          inlineSheetY.setValue(y);
        },
        onPanResponderRelease: (_, g) => {
          const y = inlineSheetDragStart.current + g.dy;
          const hide = y > 100 || g.vy > 0.9;
          if (hide) {
            Animated.timing(inlineSheetY, {
              toValue: INLINE_SHEET_DISMISS_Y,
              duration: 220,
              useNativeDriver: true,
            }).start(() => {
              inlineSheetY.setValue(0);
              setPanel(null);
            });
          } else {
            Animated.spring(inlineSheetY, { toValue: 0, friction: 8, tension: 64, useNativeDriver: true }).start();
          }
        },
      }),
    [panel, inlineSheetY]
  );

  useEffect(() => {
    if (panel === 'effects') {
      Animated.spring(sheetAnim, {
        toValue: 0,
        friction: 9,
        tension: 65,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(sheetAnim, {
        toValue: EFFECTS_SHEET_DISMISS_Y,
        duration: 220,
        useNativeDriver: true,
      }).start();
    }
  }, [panel, sheetAnim]);

  useEffect(() => {
    if (!panel || panel === 'effects') {
      inlineSheetY.setValue(0);
      return;
    }
    inlineSheetY.setValue(0);
  }, [panel, inlineSheetY]);

  useEffect(() => {
    if (!cropMode) return;
    Image.getSize(
      workingUri,
      (w, h) => {
        setImgNatural({ w, h });
        setCropZoom(1);
        setCropPan({ x: 0, y: 0 });
      },
      () => Alert.alert('Ошибка', 'Не удалось прочитать изображение.')
    );
  }, [cropMode, workingUri]);

  const coverScale = useMemo(() => {
    if (!imgNatural || canvasSize <= 0) return 1;
    return Math.max(canvasSize / imgNatural.w, canvasSize / imgNatural.h);
  }, [imgNatural, canvasSize]);

  const dispW = imgNatural ? imgNatural.w * coverScale * cropZoom : canvasSize;
  const dispH = imgNatural ? imgNatural.h * coverScale * cropZoom : canvasSize;

  useEffect(() => {
    if (!cropMode || !imgNatural) return;
    setCropPan((p) => clampPan2d(p.x, p.y, canvasSize, dispW, dispH));
  }, [cropMode, imgNatural, canvasSize, dispW, dispH]);

  const onCropPinchBegin = useCallback(() => {
    pinchBaseZoom.current = cropZoomRef.current;
  }, []);

  const onCropPinchUpdate = useCallback(
    (scale: number) => {
      if (!imgNatural) return;
      const nz = Math.min(3, Math.max(1, pinchBaseZoom.current * scale));
      cropZoomRef.current = nz;
      setCropZoom(nz);
      setCropPan((p) => {
        const nw = imgNatural.w * coverScale * nz;
        const nh = imgNatural.h * coverScale * nz;
        return clampPan2d(p.x, p.y, canvasSize, nw, nh);
      });
    },
    [imgNatural, coverScale, canvasSize]
  );

  const onCropPanGestureBegin = useCallback(() => {
    cropPanStart.current = { ...cropPanRef.current };
  }, []);

  const onCropPanGestureUpdate = useCallback(
    (translationX: number, translationY: number) => {
      if (!imgNatural) return;
      const z = cropZoomRef.current;
      const nx = cropPanStart.current.x + translationX;
      const ny = cropPanStart.current.y + translationY;
      const nw = imgNatural.w * coverScale * z;
      const nh = imgNatural.h * coverScale * z;
      setCropPan(clampPan2d(nx, ny, canvasSize, nw, nh));
    },
    [imgNatural, coverScale, canvasSize]
  );

  const cropPinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .enabled(!!cropMode && !!imgNatural)
        .onBegin(() => {
          runOnJS(onCropPinchBegin)();
        })
        .onUpdate((e) => {
          runOnJS(onCropPinchUpdate)(e.scale);
        }),
    [cropMode, imgNatural, onCropPinchBegin, onCropPinchUpdate]
  );

  const cropFreePanGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!!cropMode && !!imgNatural)
        .onBegin(() => {
          runOnJS(onCropPanGestureBegin)();
        })
        .onUpdate((e) => {
          runOnJS(onCropPanGestureUpdate)(e.translationX, e.translationY);
        }),
    [cropMode, imgNatural, onCropPanGestureBegin, onCropPanGestureUpdate]
  );

  const cropComposeGesture = useMemo(
    () => Gesture.Simultaneous(cropPinchGesture, cropFreePanGesture),
    [cropPinchGesture, cropFreePanGesture]
  );

  const runManipulate = useCallback(
    async (actions: Parameters<typeof manipulateAsync>[1]) => {
      setImageBusy(true);
      try {
        const result = await manipulateAsync(workingUri, actions, {
          compress: 0.9,
          format: SaveFormat.JPEG,
        });
        setWorkingUri(result.uri);
        pushHistory({ workingUri: result.uri });
      } catch {
        Alert.alert('Ошибка', 'Не удалось обработать изображение.');
      } finally {
        setImageBusy(false);
      }
    },
    [workingUri, pushHistory]
  );

  const rotate = useCallback((deg: number) => void runManipulate([{ rotate: deg }]), [runManipulate]);
  const flipH = useCallback(() => void runManipulate([{ flip: FlipType.Horizontal }]), [runManipulate]);

  const applyCropFromViewport = useCallback(async () => {
    if (!cropViewRef.current) return;
    setImageBusy(true);
    try {
      const uri = await captureRef(cropViewRef, { format: 'jpg', quality: 0.93, result: 'tmpfile' });
      setWorkingUri(uri);
      pushHistory({ workingUri: uri });
      setCropMode(false);
      setImgNatural(null);
    } catch {
      Alert.alert('Ошибка', 'Не удалось применить обрезку.');
    } finally {
      setImageBusy(false);
    }
  }, [pushHistory]);

  const schedulePushHistory = useCallback(() => {
    setTimeout(() => pushHistory(), 0);
  }, [pushHistory]);

  const moveOverlay = useCallback((id: string, x: number, y: number) => {
    setOverlays((prev) => prev.map((o) => (o.id === id ? { ...o, x, y } : o)));
  }, []);

  const removeOverlay = useCallback(
    (id: string) => {
      setOverlays((prev) => prev.filter((o) => o.id !== id));
      setSelectedOverlayId((s) => (s === id ? null : s));
      setEditingTextId((e) => (e === id ? null : e));
      setTimeout(() => pushHistory(), 0);
    },
    [pushHistory]
  );

  const onTextOverlayTap = useCallback((id: string) => {
    setSelectedOverlayId(id);
    setEditingTextId(id);
  }, []);

  const onStickerOverlayTap = useCallback((id: string) => {
    setSelectedOverlayId(id);
    setEditingTextId(null);
  }, []);

  const setOverlayTextFontSize = useCallback((id: string, fontSize: number) => {
    setOverlays((prev) =>
      prev.map((o) => (o.id === id && o.kind === 'text' ? { ...o, fontSize } : o))
    );
  }, []);

  const setOverlayEmojiSize = useCallback((id: string, size: number) => {
    setOverlays((prev) =>
      prev.map((o) => (o.id === id && o.kind === 'emoji' ? { ...o, size } : o))
    );
  }, []);

  const setOverlayImageStickerMaxSide = useCallback((id: string, maxSide: number) => {
    setOverlays((prev) =>
      prev.map((o) => {
        if (o.id !== id || o.kind !== 'imageSticker') return o;
        const ar = o.w / o.h;
        if (!Number.isFinite(ar) || ar <= 0) {
          const s = Math.max(16, Math.round(maxSide));
          return { ...o, w: s, h: s };
        }
        if (ar >= 1) {
          const nw = Math.max(16, Math.round(maxSide));
          const nh = Math.max(16, Math.round(maxSide / ar));
          return { ...o, w: nw, h: nh };
        }
        const nh = Math.max(16, Math.round(maxSide));
        const nw = Math.max(16, Math.round(maxSide * ar));
        return { ...o, w: nw, h: nh };
      })
    );
  }, []);

  const updateOverlayText = useCallback((id: string, text: string) => {
    setOverlays((prev) => prev.map((o) => (o.id === id && o.kind === 'text' ? { ...o, text } : o)));
  }, []);

  const finishTextEditing = useCallback(
    (id: string) => {
      setEditingTextId((cur) => (cur === id ? null : cur));
      setOverlays((prev) => {
        const o = prev.find((x): x is Extract<OverlayItem, { kind: 'text' }> => x.id === id && x.kind === 'text');
        if (!o) return prev;
        const t = o.text.trim();
        if (!t) {
          const next = prev.filter((x) => x.id !== id);
          setSelectedOverlayId((s) => (s === id ? null : s));
          setTimeout(() => pushHistory(), 0);
          return next;
        }
        if (t === o.text) return prev;
        const next = prev.map((x) => (x.id === id && x.kind === 'text' ? { ...x, text: t } : x));
        setTimeout(() => pushHistory(), 0);
        return next;
      });
    },
    [pushHistory]
  );

  const addText = useCallback(() => {
    const t = textDraft.trim();
    if (!t) return;
    const id = newId();
    setOverlays((prev) => [
      ...prev,
      {
        id,
        kind: 'text' as const,
        text: t,
        x: Math.max(8, canvasSize / 2 - 40),
        y: canvasSize / 2 - 12,
        color: textColor,
        fontSize: 22,
      },
    ]);
    setTextDraft('');
    setPanel(null);
    setSelectedOverlayId(id);
    setEditingTextId(id);
    setTimeout(() => pushHistory(), 0);
  }, [textDraft, textColor, canvasSize, pushHistory]);

  const addEmoji = useCallback(
    (emoji: string) => {
      setOverlays((prev) => [
        ...prev,
        {
          id: newId(),
          kind: 'emoji' as const,
          emoji,
          x: Math.max(8, canvasSize / 2 - 18 + (prev.length % 3) * 12),
          y: canvasSize / 2 - 18 + (prev.length % 2) * 8,
          size: 36,
        },
      ]);
      setPanel(null);
      setTimeout(() => pushHistory(), 0);
    },
    [canvasSize, pushHistory]
  );

  const pickImageStickerFromGallery = useCallback(async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Нужен доступ', 'Разрешите доступ к галерее в настройках.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: false,
      quality: 0.88,
    });
    if (result.canceled) return;
    const uri = result.assets?.[0]?.uri;
    if (!uri) return;
    const side = IMAGE_STICKER_DEFAULT;
    setOverlays((prev) => [
      ...prev,
      {
        id: newId(),
        kind: 'imageSticker' as const,
        uri,
        x: Math.max(0, canvasSize / 2 - side / 2),
        y: Math.max(0, canvasSize / 2 - side / 2),
        w: side,
        h: side,
      },
    ]);
    setPanel(null);
    setTimeout(() => pushHistory(), 0);
  }, [canvasSize, pushHistory]);

  const openNewPhotoForEdit = useCallback(async () => {
    if (cropMode) {
      Alert.alert('Обрезка', 'Сначала выйдите из режима обрезки.');
      return;
    }
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Нужен доступ', 'Разрешите доступ к фото.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.9,
      });
      if (result.canceled) return;
      const uri = result.assets?.[0]?.uri;
      if (!uri) return;
      setImageBusy(true);
      try {
        const item = await copyUriIntoPhotoWorks(uri);
        navigation.replace('PhotoEditor', { imageUri: item.uri });
      } finally {
        setImageBusy(false);
      }
    } catch {
      setImageBusy(false);
      Alert.alert('Ошибка', 'Не удалось загрузить фото.');
    }
  }, [cropMode, navigation]);

  const captureEditedImageUri = useCallback(async (): Promise<string | null> => {
    Keyboard.dismiss();
    await new Promise((r) => setTimeout(r, 100));
    if (compareMode) {
      setCompareMode(false);
      await new Promise((r) => setTimeout(r, 90));
    }
    return (await shotRef.current?.capture?.()) ?? null;
  }, [compareMode]);

  const processCapturedForExport = useCallback(
    async (capturedUri: string): Promise<string> => {
      const preset = EXPORT_FORMATS.find((p) => p.id === exportFormatId);
      if (!preset) return capturedUri;
      try {
        return await finalizeExportImage(capturedUri, preset, {
          longEdge: EXPORT_LONG_EDGE,
          compress: stripMetadataOnExport ? 0.88 : 0.97,
        });
      } catch {
        return capturedUri;
      }
    },
    [exportFormatId, stripMetadataOnExport]
  );

  const prepareExportOutput = useCallback(async (): Promise<string | null> => {
    const cap = await captureEditedImageUri();
    if (!cap) return null;
    return processCapturedForExport(cap);
  }, [captureEditedImageUri, processCapturedForExport]);

  const saveToGallery = useCallback(async () => {
    if (cropMode) return;
    setSavingToGallery(true);
    try {
      const outUri = await prepareExportOutput();
      if (!outUri) {
        Alert.alert('Ошибка', 'Не удалось снять снимок с редактора.');
        return;
      }
      const perm = await MediaLibrary.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Галерея', 'Разрешите доступ для сохранения фото.');
        return;
      }
      await MediaLibrary.saveToLibraryAsync(outUri);
      Alert.alert('Сохранено', 'Фото добавлено в галерею.');
    } catch {
      Alert.alert('Ошибка', 'Не удалось сохранить фото в галерею.');
    } finally {
      setSavingToGallery(false);
    }
  }, [cropMode, prepareExportOutput]);

  const shareExport = useCallback(async () => {
    if (cropMode) return;
    setShareBusy(true);
    try {
      const uri = await prepareExportOutput();
      if (!uri) {
        Alert.alert('Ошибка', 'Не удалось подготовить фото.');
        return;
      }
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Обмен', 'Отправка с устройства недоступна.');
        return;
      }
      await Sharing.shareAsync(uri, { mimeType: 'image/jpeg', dialogTitle: 'Поделиться фото' });
    } catch {
      Alert.alert('Ошибка', 'Не удалось открыть меню «Поделиться».');
    } finally {
      setShareBusy(false);
    }
  }, [cropMode, prepareExportOutput]);

  const copyExportToClipboard = useCallback(async () => {
    if (cropMode) return;
    setCopyBusy(true);
    try {
      const uri = await prepareExportOutput();
      if (!uri) {
        Alert.alert('Ошибка', 'Не удалось подготовить фото.');
        return;
      }
      await Clipboard.setImageAsync(uri);
      Alert.alert('Готово', 'Изображение скопировано в буфер обмена.');
    } catch {
      Alert.alert('Ошибка', 'Копирование изображения недоступно.');
    } finally {
      setCopyBusy(false);
    }
  }, [cropMode, prepareExportOutput]);

  const persistToProfile = useCallback(async () => {
    setSaving(true);
    try {
      const tmp = await prepareExportOutput();
      if (!tmp) {
        Alert.alert('Ошибка', 'Не удалось сохранить результат.');
        return;
      }
      const fsAny = FileSystem as unknown as { documentDirectory?: string; cacheDirectory?: string };
      const dir = fsAny.documentDirectory || fsAny.cacheDirectory;
      if (!dir) {
        await setProfilePhoto(tmp);
        navigation.goBack();
        return;
      }
      const dest = `${dir}profile-photo.jpg`;
      try {
        await FileSystem.deleteAsync(dest, { idempotent: true });
      } catch {
        // ignore
      }
      await FileSystem.copyAsync({ from: tmp, to: dest });
      await setProfilePhoto(dest);
      navigation.goBack();
    } catch {
      Alert.alert('Ошибка', 'Не удалось записать фото профиля.');
    } finally {
      setSaving(false);
    }
  }, [prepareExportOutput, navigation, setProfilePhoto]);

  const filterOverlayResolved = useMemo(() => {
    const base = FILTERS[filterId].overlay;
    if (!base) return null;
    const inten = filterIntensities[filterId] ?? 1;
    const depth = filterTuneDepth[filterId] ?? 1;
    const k = inten * depth;
    return { ...base, backgroundColor: scaleRgbaAlpha(base.backgroundColor, k) };
  }, [filterId, filterIntensities, filterTuneDepth]);

  const editorPhotoSaturate = useMemo(() => {
    const k = (filterIntensities[filterId] ?? 1) * (filterTuneDepth[filterId] ?? 1);
    return filterPhotoSaturate(filterId, k);
  }, [filterId, filterIntensities, filterTuneDepth]);

  const filterFineTuneLayers = useMemo(() => {
    if (filterId === 'none') return null;
    const lift = filterTuneLift[filterId] ?? 0;
    const warmth = filterTuneWarmth[filterId] ?? 0;
    const nodes: React.ReactElement[] = [];
    if (lift !== 0) {
      nodes.push(
        <View
          key="flt-lift"
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: lift > 0 ? '#ffffff' : '#000000',
              opacity: Math.min(0.42, Math.abs(lift) * 0.34),
            },
          ]}
        />
      );
    }
    if (warmth > 0) {
      nodes.push(
        <View
          key="flt-warm"
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: 'rgba(255,150,90,1)', opacity: Math.min(0.26, warmth * 0.2) },
          ]}
        />
      );
    } else if (warmth < 0) {
      nodes.push(
        <View
          key="flt-cool"
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: 'rgba(70,130,255,1)',
              opacity: Math.min(0.24, Math.abs(warmth) * 0.18),
            },
          ]}
        />
      );
    }
    return nodes.length ? <>{nodes}</> : null;
  }, [filterId, filterTuneLift, filterTuneWarmth]);

  const frameLayout = useMemo(() => getFrameLayout(frameId, canvasSize), [frameId, canvasSize]);

  const exportPresetDims = useMemo(
    () => EXPORT_FORMATS.find((p) => p.id === exportFormatId) ?? EXPORT_FORMATS[0]!,
    [exportFormatId]
  );

  const extendedToneLayers = useMemo(
    () => (
      <>
        {toneBrightness !== 0 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: toneBrightness > 0 ? '#ffffff' : '#000000',
                opacity: Math.min(0.48, Math.abs(toneBrightness) * 0.44),
              },
            ]}
          />
        ) : null}
        {toneContrast < 1 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: '#000000', opacity: (1 - toneContrast) * 0.42 },
            ]}
          />
        ) : null}
        {toneContrast > 1 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: '#ffffff',
                opacity: Math.min(0.36, (toneContrast - 1) * 0.42),
              },
            ]}
          />
        ) : null}
        {toneSaturation < 1 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: '#808080', opacity: (1 - toneSaturation) * 0.4 },
            ]}
          />
        ) : null}
        {toneWarmth > 0 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: 'rgba(255,150,90)', opacity: toneWarmth * 0.24 },
            ]}
          />
        ) : null}
        {toneWarmth < 0 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: 'rgba(70,130,255)', opacity: Math.abs(toneWarmth) * 0.2 },
            ]}
          />
        ) : null}
        <GrainOverlay opacity={toneGrain} size={canvasSize} />
        <VignetteOverlay strength={toneVignette * 0.92} size={canvasSize} />
        {toneFade > 0 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: 'rgba(255,255,255,1)', opacity: Math.min(0.5, toneFade * 0.44) },
            ]}
          />
        ) : null}
        {toneTint > 0 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: 'rgba(55,200,130,1)', opacity: Math.min(0.32, toneTint * 0.26) },
            ]}
          />
        ) : null}
        {toneTint < 0 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: 'rgba(220,90,200,1)', opacity: Math.min(0.28, Math.abs(toneTint) * 0.22) },
            ]}
          />
        ) : null}
        {toneShadows > 0 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: '#000000', opacity: Math.min(0.48, toneShadows * 0.42) },
            ]}
          />
        ) : null}
        {toneHighlights > 0 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: '#ffffff', opacity: Math.min(0.38, toneHighlights * 0.32) },
            ]}
          />
        ) : null}
      </>
    ),
    [
      canvasSize,
      toneBrightness,
      toneContrast,
      toneSaturation,
      toneGrain,
      toneVignette,
      toneWarmth,
      toneFade,
      toneTint,
      toneShadows,
      toneHighlights,
    ]
  );

  const drawPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => drawMode,
        onMoveShouldSetPanResponder: () => drawMode,
        onPanResponderGrant: (e) => {
          const id = newId();
          const x = e.nativeEvent.locationX;
          const y = e.nativeEvent.locationY;
          activeDrawStrokeRef.current = { id, points: [{ x, y }] };
          setLiveStroke({
            id,
            color: drawColorRef.current,
            width: drawWidthRef.current,
            points: [{ x, y }],
          });
        },
        onPanResponderMove: (e) => {
          const cur = activeDrawStrokeRef.current;
          if (!cur) return;
          const x = e.nativeEvent.locationX;
          const y = e.nativeEvent.locationY;
          cur.points.push({ x, y });
          setLiveStroke({
            id: cur.id,
            color: drawColorRef.current,
            width: drawWidthRef.current,
            points: [...cur.points],
          });
        },
        onPanResponderRelease: () => {
          const cur = activeDrawStrokeRef.current;
          activeDrawStrokeRef.current = null;
          setLiveStroke(null);
          if (cur && cur.points.length >= 1) {
            setDrawStrokes((prev) => [
              ...prev,
              {
                id: cur.id,
                color: drawColorRef.current,
                width: drawWidthRef.current,
                points: cur.points,
              },
            ]);
            setTimeout(() => pushHistory(), 0);
          }
        },
        onPanResponderTerminate: () => {
          activeDrawStrokeRef.current = null;
          setLiveStroke(null);
        },
      }),
    [drawMode, pushHistory]
  );

  const onMetaStickerTap = useCallback((id: string) => {
    setSelectedOverlayId(id);
    setEditingTextId(null);
  }, []);

  const addMetaSticker = useCallback(
    (
      variant: MetaStickerVariant,
      line1: string,
      line2: string,
      extra?: { href?: string; w?: number; h?: number }
    ) => {
      const w = extra?.w ?? 172;
      const h = extra?.h ?? 56;
      setOverlays((prev) => [
        ...prev,
        {
          id: newId(),
          kind: 'metaSticker' as const,
          variant,
          line1,
          line2,
          x: Math.max(6, canvasSize / 2 - w / 2),
          y: Math.max(6, canvasSize / 2 - h / 2),
          w,
          h,
          ...(variant === 'link' && extra?.href ? { href: extra.href } : {}),
        },
      ]);
      setPanel(null);
      setTimeout(() => pushHistory(), 0);
    },
    [canvasSize, pushHistory]
  );

  const addTimeMeta = useCallback(() => {
    const line = new Date().toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
    addMetaSticker('time', 'Время', line);
  }, [addMetaSticker]);

  const addGeoMeta = useCallback(async () => {
    setMetaBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Геолокация', 'Разрешите доступ к геолокации в настройках.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      const { latitude, longitude } = pos.coords;
      let line2 = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
      try {
        const geo = await Location.reverseGeocodeAsync({ latitude, longitude });
        const a = geo[0];
        if (a) {
          const parts = [a.city || a.district, a.region, a.country].filter(Boolean);
          if (parts.length) line2 = parts.slice(0, 2).join(', ');
        }
      } catch {
        // keep coords
      }
      addMetaSticker('geo', 'Место', line2);
    } catch {
      Alert.alert('Ошибка', 'Не удалось получить координаты.');
    } finally {
      setMetaBusy(false);
    }
  }, [addMetaSticker]);

  const addWeatherMeta = useCallback(async () => {
    setMetaBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Погода', 'Нужна геолокация для прогноза.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      const w = await fetchWeatherShort(pos.coords.latitude, pos.coords.longitude);
      addMetaSticker('weather', 'Погода', w);
    } catch {
      Alert.alert('Ошибка', 'Не удалось загрузить погоду.');
    } finally {
      setMetaBusy(false);
    }
  }, [addMetaSticker]);

  const addLinkMeta = useCallback(() => {
    let u = metaDraftLink.trim();
    if (!u) {
      Alert.alert('Ссылка', 'Введите URL.');
      return;
    }
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    const short = u.length > 42 ? `${u.slice(0, 40)}…` : u;
    addMetaSticker('link', 'Ссылка', short, { href: u, h: 132 });
    setMetaDraftLink('');
  }, [metaDraftLink, addMetaSticker]);

  const addMusicMeta = useCallback(() => {
    const t = metaDraftMusic.trim();
    if (!t) {
      Alert.alert('Музыка', 'Введите название или строку «Исполнитель — трек».');
      return;
    }
    addMetaSticker('music', 'Музыка', t);
    setMetaDraftMusic('');
  }, [metaDraftMusic, addMetaSticker]);

  const drawingSvg = useMemo(() => {
    const all = liveStroke ? [...drawStrokes, liveStroke] : drawStrokes;
    return (
      <Svg width={canvasSize} height={canvasSize} style={StyleSheet.absoluteFillObject}>
        {all.map((s) => (
          <Polyline
            key={s.id}
            points={s.points.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke={s.color}
            strokeWidth={s.width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </Svg>
    );
  }, [canvasSize, drawStrokes, liveStroke]);

  const showMetaDeleteAll = useMemo(
    () =>
      selectedOverlayId != null &&
      overlays.some((o) => o.id === selectedOverlayId && o.kind === 'metaSticker'),
    [selectedOverlayId, overlays]
  );

  const clearDrawing = useCallback(() => {
    const hadWork = drawStrokes.length > 0 || liveStroke != null;
    if (!hadWork) return;
    activeDrawStrokeRef.current = null;
    setLiveStroke(null);
    setDrawStrokes([]);
    setTimeout(() => pushHistory({ drawStrokes: [] }), 0);
  }, [drawStrokes.length, liveStroke, pushHistory]);

  const draggableOverlayElements = useMemo(
    () =>
      overlays.map((o) => {
        if (o.kind === 'text') {
          return (
            <DraggableTextLayer
              key={o.id}
              item={o}
              selected={selectedOverlayId === o.id}
              isEditing={editingTextId === o.id}
              accentColor={colors.blue}
              onSelect={onTextOverlayTap}
              onPositionChange={moveOverlay}
              onDragEnd={schedulePushHistory}
              onDelete={removeOverlay}
              onTextChange={updateOverlayText}
              onFinishEdit={finishTextEditing}
              canvasSize={canvasSize}
            />
          );
        }
        if (o.kind === 'imageSticker') {
          return (
            <DraggableImageStickerLayer
              key={o.id}
              item={o}
              selected={selectedOverlayId === o.id}
              accentColor={colors.blue}
              onSelect={onStickerOverlayTap}
              onPositionChange={moveOverlay}
              onDragEnd={schedulePushHistory}
              onDelete={removeOverlay}
              canvasSize={canvasSize}
            />
          );
        }
        if (o.kind === 'metaSticker') {
          return (
            <DraggableMetaLayer
              key={o.id}
              item={o}
              selected={selectedOverlayId === o.id}
              showDelete={showMetaDeleteAll}
              accentColor={colors.blue}
              isDark={isDark}
              onSelect={onMetaStickerTap}
              onPositionChange={moveOverlay}
              onDragEnd={schedulePushHistory}
              onDelete={removeOverlay}
              canvasSize={canvasSize}
            />
          );
        }
        return (
          <DraggableEmojiLayer
            key={o.id}
            item={o}
            selected={selectedOverlayId === o.id}
            accentColor={colors.blue}
            onSelect={onStickerOverlayTap}
            onPositionChange={moveOverlay}
            onDragEnd={schedulePushHistory}
            onDelete={removeOverlay}
            canvasSize={canvasSize}
          />
        );
      }),
    [
      overlays,
      selectedOverlayId,
      showMetaDeleteAll,
      editingTextId,
      colors.blue,
      isDark,
      onTextOverlayTap,
      onStickerOverlayTap,
      onMetaStickerTap,
      moveOverlay,
      schedulePushHistory,
      removeOverlay,
      updateOverlayText,
      finishTextEditing,
      canvasSize,
    ]
  );

  const overlayResizeSpec = useMemo(() => {
    if (!selectedOverlayId || cropMode) return null;
    const o = overlays.find((x) => x.id === selectedOverlayId);
    if (!o || o.kind === 'metaSticker') return null;
    if (o.kind === 'emoji') {
      return {
        kind: 'emoji' as const,
        id: o.id,
        value: o.size,
        min: 20,
        max: Math.min(140, Math.floor(canvasSize * 0.42)),
      };
    }
    if (o.kind === 'text') {
      return {
        kind: 'text' as const,
        id: o.id,
        value: o.fontSize,
        min: 12,
        max: 72,
      };
    }
    if (o.kind === 'imageSticker') {
      const maxS = Math.min(canvasSize - 8, 280);
      return {
        kind: 'imageSticker' as const,
        id: o.id,
        value: Math.max(o.w, o.h),
        min: 32,
        max: maxS,
      };
    }
    return null;
  }, [selectedOverlayId, overlays, cropMode, canvasSize]);

  const toggleEffects = useCallback(() => {
    setPanel((p) => {
      if (p === 'effects') {
        setEffectTuneFilterId(null);
        return null;
      }
      return 'effects';
    });
  }, []);

  const panelToolChipStyle = useCallback(
    (active: boolean) =>
      active
        ? [
            styles.toolChip,
            styles.toolChipEffectsActive,
            {
              borderColor: colors.blue,
              backgroundColor: isDark ? 'rgba(0,229,255,0.12)' : 'rgba(255,107,74,0.12)',
            },
          ]
        : [styles.toolChip, rowStyle, { borderColor: colors.border }],
    [rowStyle, isDark, colors.blue, colors.border]
  );

  const applyEditorLookPreset = useCallback(
    (p: EditorLookPreset) => {
      setFilterId(p.filterId);
      setFilterIntensities({ ...defaultFilterIntensities(), ...p.filterIntensities });
      setFilterTuneLift({ ...defaultFilterTuneZ(), ...p.filterTuneLift });
      setFilterTuneWarmth({ ...defaultFilterTuneZ(), ...p.filterTuneWarmth });
      setFilterTuneDepth({ ...defaultFilterTuneDepth(), ...p.filterTuneDepth });
      setFrameId(p.frameId);
      setToneBrightness(p.toneBrightness);
      setToneContrast(p.toneContrast);
      setToneSaturation(p.toneSaturation);
      setToneGrain(p.toneGrain);
      setToneVignette(p.toneVignette);
      setToneWarmth(p.toneWarmth);
      setToneFade(p.toneFade);
      setToneTint(p.toneTint);
      setToneShadows(p.toneShadows);
      setToneHighlights(p.toneHighlights);
      setEffectTuneFilterId(null);
      setLookPresetsModalVisible(false);
      setTimeout(() => {
        pushHistory({
          filterId: p.filterId,
          filterIntensities: { ...defaultFilterIntensities(), ...p.filterIntensities },
          filterTuneLift: { ...defaultFilterTuneZ(), ...p.filterTuneLift },
          filterTuneWarmth: { ...defaultFilterTuneZ(), ...p.filterTuneWarmth },
          filterTuneDepth: { ...defaultFilterTuneDepth(), ...p.filterTuneDepth },
          frameId: p.frameId,
          toneBrightness: p.toneBrightness,
          toneContrast: p.toneContrast,
          toneSaturation: p.toneSaturation,
          toneGrain: p.toneGrain,
          toneVignette: p.toneVignette,
          toneWarmth: p.toneWarmth,
          toneFade: p.toneFade,
          toneTint: p.toneTint,
          toneShadows: p.toneShadows,
          toneHighlights: p.toneHighlights,
        });
      }, 0);
    },
    [pushHistory]
  );

  const commitSaveEditorLook = useCallback(() => {
    const name = saveLookNameDraft.trim();
    if (!name) {
      Alert.alert('Пресет', 'Введите название.');
      return;
    }
    const b = editorStateRef.current;
    const preset: EditorLookPreset = {
      id: newId(),
      name: name.slice(0, 40),
      filterId: b.filterId,
      filterIntensities: { ...b.filterIntensities },
      filterTuneLift: { ...b.filterTuneLift },
      filterTuneWarmth: { ...b.filterTuneWarmth },
      filterTuneDepth: { ...b.filterTuneDepth },
      frameId: b.frameId,
      toneBrightness: b.toneBrightness,
      toneContrast: b.toneContrast,
      toneSaturation: b.toneSaturation,
      toneGrain: b.toneGrain,
      toneVignette: b.toneVignette,
      toneWarmth: b.toneWarmth,
      toneFade: b.toneFade,
      toneTint: b.toneTint,
      toneShadows: b.toneShadows,
      toneHighlights: b.toneHighlights,
    };
    setEditorLookPresets((prev) => {
      const next = [...prev, preset];
      void AsyncStorage.setItem(EDITOR_LOOK_PRESETS_KEY, JSON.stringify(next));
      return next;
    });
    setSaveLookNameDraft('');
    setSaveLookModalVisible(false);
    Alert.alert('Готово', `Пресет «${preset.name}» сохранён.`);
  }, [saveLookNameDraft]);

  const resetEffectsToDefaults = useCallback(() => {
    if (effectTuneFocusTimer.current) {
      clearTimeout(effectTuneFocusTimer.current);
      effectTuneFocusTimer.current = null;
    }
    setEffectTuneDragFocus(false);
    setEffectTuneFilterId(null);
    setFilterId('none');
    setFilterIntensities(defaultFilterIntensities());
    setFilterTuneLift(defaultFilterTuneZ());
    setFilterTuneWarmth(defaultFilterTuneZ());
    setFilterTuneDepth(defaultFilterTuneDepth());
    pushHistory({
      filterId: 'none',
      filterIntensities: defaultFilterIntensities(),
      filterTuneLift: defaultFilterTuneZ(),
      filterTuneWarmth: defaultFilterTuneZ(),
      filterTuneDepth: defaultFilterTuneDepth(),
    });
  }, [pushHistory]);

  /** Без обёртки холста в GestureDetector, пока открыта нижняя панель со скроллом/слайдерами — иначе RNGH перехватывает касания под панелью (Android). */
  const suppressCanvasPinchGesture =
    panel === 'tones' ||
    panel === 'effects' ||
    panel === 'frames' ||
    panel === 'format' ||
    panel === 'stickers';

  void historyTick;
  const canUndo = historyIndexRef.current > 0;
  const canRedo = historyIndexRef.current < historyRef.current.length - 1;

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={[styles.topBar, { paddingTop: insets.top + 4, borderBottomColor: colors.border }]}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.iconBtn} accessibilityLabel="Закрыть">
          <Ionicons name="close" size={28} color={colors.text} />
        </Pressable>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.topBarScroll}
          contentContainerStyle={styles.topBarScrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.topHistoryRow}>
            <Pressable
              onPress={undo}
              disabled={!canUndo || cropMode}
              hitSlop={10}
              style={[styles.iconBtnSm, !canUndo || cropMode ? styles.iconDisabled : null]}
              accessibilityLabel="Отменить"
            >
              <Ionicons name="arrow-undo" size={22} color={canUndo && !cropMode ? colors.text : colors.muted} />
            </Pressable>
            <Pressable
              onPress={redo}
              disabled={!canRedo || cropMode}
              hitSlop={10}
              style={[styles.iconBtnSm, !canRedo || cropMode ? styles.iconDisabled : null]}
              accessibilityLabel="Вернуть"
            >
              <Ionicons name="arrow-redo" size={22} color={canRedo && !cropMode ? colors.text : colors.muted} />
            </Pressable>
          </View>
          <Pressable
            onPress={() => setLookPresetsModalVisible(true)}
            disabled={cropMode}
            hitSlop={10}
            style={[styles.iconBtn, cropMode ? styles.iconDisabled : null]}
            accessibilityLabel="Пресеты: превью и применение"
          >
            <Ionicons name="color-palette-outline" size={24} color={cropMode ? colors.muted : colors.blue} />
          </Pressable>
          <Pressable
            onPress={() => setSaveLookModalVisible(true)}
            disabled={cropMode}
            hitSlop={10}
            style={[styles.iconBtn, cropMode ? styles.iconDisabled : null]}
            accessibilityLabel="Сохранить пресет вида"
          >
            <Ionicons name="bookmark-outline" size={24} color={cropMode ? colors.muted : colors.text} />
          </Pressable>
          <View style={styles.topBarActions}>
            <Pressable
              onPress={() => void persistToProfile()}
              disabled={saving || savingToGallery || shareBusy || copyBusy || imageBusy || cropMode}
              style={styles.iconBtn}
              accessibilityLabel="Сохранить в профиль"
            >
              {saving ? (
                <ActivityIndicator color={colors.blue} size="small" />
              ) : (
                <Ionicons name="checkmark-circle" size={26} color={cropMode ? colors.muted : colors.text} />
              )}
            </Pressable>
            <Pressable
              onPress={() => void shareExport()}
              disabled={shareBusy || saving || savingToGallery || copyBusy || imageBusy || cropMode}
              style={styles.iconBtn}
              accessibilityLabel="Поделиться"
            >
              {shareBusy ? (
                <ActivityIndicator color={colors.blue} size="small" />
              ) : (
                <Ionicons name="share-outline" size={26} color={cropMode ? colors.muted : colors.blue} />
              )}
            </Pressable>
            <Pressable
              onPress={() => void saveToGallery()}
              disabled={savingToGallery || saving || shareBusy || copyBusy || imageBusy || cropMode}
              style={styles.iconBtn}
              accessibilityLabel="Сохранить в галерею"
            >
              {savingToGallery ? (
                <ActivityIndicator color={colors.blue} size="small" />
              ) : (
                <Ionicons name="download-outline" size={30} color={cropMode ? colors.muted : colors.blue} />
              )}
            </Pressable>
          </View>
        </ScrollView>
      </View>

      <View style={[styles.canvasOuter, { paddingBottom: toolStackH + 10 }]}>
        {imageBusy && !cropMode ? (
          <View style={[styles.canvasBox, { width: canvasSize, height: canvasSize }]}>
            <ActivityIndicator color={colors.blue} size="large" />
          </View>
        ) : cropMode ? (
          <View style={{ alignItems: 'center', width: '100%' }}>
            {!cropHintDismissed ? (
              <View
                style={[
                  styles.cropHelpBanner,
                  cardStyle,
                  { borderColor: colors.border, borderWidth: softUi ? 0 : StyleSheet.hairlineWidth },
                ]}
              >
                <Text style={[styles.cropHelpText, { color: colors.text }]}>
                  Обрезка: одним пальцем сдвиг, щипок — масштаб. Сетка — правило третей. Кадр — квадрат.
                </Text>
                <Pressable
                  onPress={dismissCropHint}
                  hitSlop={12}
                  accessibilityLabel="Скрыть подсказку"
                  style={styles.cropHelpClose}
                >
                  <Ionicons name="close-circle" size={26} color={colors.muted} />
                </Pressable>
              </View>
            ) : null}
            <GestureDetector gesture={cropComposeGesture}>
              <View
                ref={cropViewRef}
                collapsable={false}
                style={[styles.cropFrame, { width: canvasSize, height: canvasSize }]}
              >
                {imgNatural ? (
                  <Image
                    source={{ uri: workingUri }}
                    style={{
                      position: 'absolute',
                      width: dispW,
                      height: dispH,
                      left: (canvasSize - dispW) / 2 + cropPan.x,
                      top: (canvasSize - dispH) / 2 + cropPan.y,
                    }}
                    resizeMode="stretch"
                  />
                ) : (
                  <ActivityIndicator color={colors.blue} style={{ marginTop: canvasSize / 2 - 10 }} />
                )}
                <CropRuleOfThirdsGrid lineColor={isDark ? 'rgba(255,255,255,0.38)' : 'rgba(0,0,0,0.35)'} />
              </View>
            </GestureDetector>
          </View>
        ) : compareMode ? (
          <View style={[styles.shot, { width: canvasSize, height: canvasSize }]}>
            <View style={[styles.canvasInner, { width: canvasSize, height: canvasSize }]}>
              <View style={[styles.compareRow, { width: canvasSize, height: canvasSize }]}>
                <View style={[styles.compareHalf, { width: canvasSize / 2, height: canvasSize }]}>
                  <Pressable onPress={handleCanvasBgPress} style={styles.compareHalfPress}>
                    <View style={[styles.compareClip, { width: canvasSize / 2, height: canvasSize }]}>
                      <View style={{ width: canvasSize, height: canvasSize }}>
                        <Image
                          source={{ uri: initialUri }}
                          style={[styles.baseImage, { width: canvasSize, height: canvasSize }]}
                          resizeMode="cover"
                        />
                      </View>
                    </View>
                  </Pressable>
                  <View style={[styles.compareLabelPill, styles.compareLabelLeft, { backgroundColor: colors.card }]}>
                    <Text style={[styles.compareLabelBold, { color: colors.text }]}>До</Text>
                  </View>
                </View>
                <View style={[styles.compareDivider, { height: canvasSize, backgroundColor: colors.blue }]} />
                <View style={[styles.compareHalf, { width: canvasSize / 2, height: canvasSize }]}>
                  <View style={[styles.compareClip, { width: canvasSize / 2, height: canvasSize }]}>
                    <View
                      style={[
                        styles.compareRightPane,
                        { width: canvasSize, height: canvasSize, marginLeft: -canvasSize / 2 },
                      ]}
                    >
                      <Pressable style={StyleSheet.absoluteFill} onPress={handleCanvasBgPress}>
                        <EditorPhotoLayer
                          uri={workingUri}
                          width={canvasSize}
                          height={canvasSize}
                          style={StyleSheet.flatten([
                            styles.baseImage,
                            { width: canvasSize, height: canvasSize },
                          ])}
                          saturate={editorPhotoSaturate}
                        />
                      </Pressable>
                      {filterOverlayResolved ? (
                        <View pointerEvents="none" style={[StyleSheet.absoluteFill, filterOverlayResolved]} />
                      ) : null}
                      {filterFineTuneLayers}
                      {extendedToneLayers}
                      {draggableOverlayElements}
                      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 28 }]}>
                        {drawingSvg}
                      </View>
                    </View>
                  </View>
                  <View style={[styles.compareLabelPill, styles.compareLabelRight, { backgroundColor: colors.card }]}>
                    <Text style={[styles.compareLabelBold, { color: colors.text }]}>После</Text>
                  </View>
                </View>
              </View>
              <View style={styles.compareExitChipWrap} pointerEvents="box-none">
                <Pressable
                  style={[styles.compareExitChip, cardStyle, { borderColor: colors.border }]}
                  onPress={() => setCompareMode(false)}
                  hitSlop={10}
                >
                  <Ionicons name="contract-outline" size={17} color={colors.blue} />
                  <Text style={[styles.compareExitChipText, { color: colors.text }]}>Закрыть</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : (
          <ViewShot
            ref={shotRef}
            options={{ format: 'jpg', quality: 0.92, result: 'tmpfile' }}
            style={[
              styles.shot,
              {
                width: frameLayout.outerW,
                height: frameLayout.outerH,
                borderRadius: frameLayout.outerRadius,
              },
            ]}
          >
            <View
              style={{
                width: frameLayout.outerW,
                height: frameLayout.outerH,
                backgroundColor: frameLayout.bg,
                borderWidth: frameLayout.borderW,
                borderColor: frameLayout.borderC,
                borderRadius: frameLayout.outerRadius,
                paddingLeft: frameLayout.padL,
                paddingRight: frameLayout.padR,
                paddingTop: frameLayout.padT,
                paddingBottom: frameLayout.padB,
                overflow: 'hidden',
              }}
            >
              <View
                style={[
                  styles.canvasInner,
                  {
                    width: canvasSize,
                    height: canvasSize,
                    borderRadius: frameLayout.innerRadius,
                  },
                ]}
              >
                {!cropMode && !drawMode && !compareMode ? (
                  suppressCanvasPinchGesture ? (
                    <Reanimated.View style={[StyleSheet.absoluteFillObject, zoomAnimatedStyle]}>
                      <Pressable
                        style={StyleSheet.absoluteFill}
                        delayLongPress={420}
                        onLongPress={() => setPeekOriginal(true)}
                        onPress={handleCanvasBgPress}
                      >
                        <EditorPhotoLayer
                          uri={workingUri}
                          width={canvasSize}
                          height={canvasSize}
                          style={StyleSheet.flatten([
                            styles.baseImage,
                            { width: canvasSize, height: canvasSize },
                          ])}
                          saturate={editorPhotoSaturate}
                        />
                      </Pressable>
                      {filterOverlayResolved ? (
                        <View pointerEvents="none" style={[StyleSheet.absoluteFill, filterOverlayResolved]} />
                      ) : null}
                      {filterFineTuneLayers}
                      {extendedToneLayers}
                      {draggableOverlayElements}
                      <View
                        pointerEvents="none"
                        style={[StyleSheet.absoluteFill, { zIndex: 28 }]}
                        collapsable={false}
                      >
                        {drawingSvg}
                      </View>
                      {exportFormatId !== '1:1' ? (
                        <ExportCropGuide
                          box={canvasSize}
                          rw={exportPresetDims.w}
                          rh={exportPresetDims.h}
                          color={colors.blue}
                        />
                      ) : null}
                    </Reanimated.View>
                  ) : (
                    <GestureDetector gesture={editZoomGesture}>
                      <Reanimated.View style={[StyleSheet.absoluteFillObject, zoomAnimatedStyle]}>
                        <Pressable
                          style={StyleSheet.absoluteFill}
                          delayLongPress={420}
                          onLongPress={() => setPeekOriginal(true)}
                          onPress={handleCanvasBgPress}
                        >
                          <EditorPhotoLayer
                            uri={workingUri}
                            width={canvasSize}
                            height={canvasSize}
                            style={StyleSheet.flatten([
                              styles.baseImage,
                              { width: canvasSize, height: canvasSize },
                            ])}
                            saturate={editorPhotoSaturate}
                          />
                        </Pressable>
                        {filterOverlayResolved ? (
                          <View pointerEvents="none" style={[StyleSheet.absoluteFill, filterOverlayResolved]} />
                        ) : null}
                        {filterFineTuneLayers}
                        {extendedToneLayers}
                        {draggableOverlayElements}
                        <View
                          pointerEvents="none"
                          style={[StyleSheet.absoluteFill, { zIndex: 28 }]}
                          collapsable={false}
                        >
                          {drawingSvg}
                        </View>
                        {exportFormatId !== '1:1' ? (
                          <ExportCropGuide
                            box={canvasSize}
                            rw={exportPresetDims.w}
                            rh={exportPresetDims.h}
                            color={colors.blue}
                          />
                        ) : null}
                      </Reanimated.View>
                    </GestureDetector>
                  )
                ) : (
                  <View style={StyleSheet.absoluteFillObject}>
                    <Pressable
                      style={StyleSheet.absoluteFill}
                      delayLongPress={420}
                      onLongPress={() => !drawMode && setPeekOriginal(true)}
                      onPress={handleCanvasBgPress}
                    >
                      <EditorPhotoLayer
                        uri={workingUri}
                        width={canvasSize}
                        height={canvasSize}
                        style={StyleSheet.flatten([
                          styles.baseImage,
                          { width: canvasSize, height: canvasSize },
                        ])}
                        saturate={editorPhotoSaturate}
                      />
                    </Pressable>
                    {filterOverlayResolved ? (
                      <View pointerEvents="none" style={[StyleSheet.absoluteFill, filterOverlayResolved]} />
                    ) : null}
                    {filterFineTuneLayers}
                    {extendedToneLayers}
                    {draggableOverlayElements}
                    <View
                      pointerEvents={drawMode ? 'auto' : 'none'}
                      style={[StyleSheet.absoluteFill, { zIndex: 28 }]}
                      collapsable={false}
                      {...(drawMode ? drawPanResponder.panHandlers : {})}
                    >
                      {drawingSvg}
                    </View>
                    {exportFormatId !== '1:1' ? (
                      <ExportCropGuide
                        box={canvasSize}
                        rw={exportPresetDims.w}
                        rh={exportPresetDims.h}
                        color={colors.blue}
                      />
                    ) : null}
                  </View>
                )}
                {peekOriginal ? (
                  <Pressable
                    style={[StyleSheet.absoluteFill, styles.peekLayer, { zIndex: 100 }]}
                    onPressOut={() => setPeekOriginal(false)}
                    accessibilityLabel="Оригинал до правок, отпустите палец"
                  >
                    <Image
                      source={{ uri: initialUri }}
                      style={[styles.baseImage, { width: canvasSize, height: canvasSize }]}
                      resizeMode="cover"
                    />
                  </Pressable>
                ) : null}
              </View>
            </View>
          </ViewShot>
        )}
      </View>

      <View style={styles.footerHost} pointerEvents="box-none">
        {overlayResizeSpec && !cropMode ? (
          <View
            style={[
              styles.overlayResizeBar,
              cardStyle,
              {
                borderColor: colors.border,
                borderWidth: softUi ? 0 : StyleSheet.hairlineWidth,
                bottom: toolStackH + 10,
              },
            ]}
          >
            <Text style={[styles.overlayResizeLabel, { color: colors.muted }]}>Размер</Text>
            <NativeViewGestureHandler disallowInterruption shouldActivateOnStart>
              <Slider
                style={styles.overlayResizeSlider}
                minimumValue={overlayResizeSpec.min}
                maximumValue={overlayResizeSpec.max}
                step={overlayResizeSpec.kind === 'text' ? 1 : overlayResizeSpec.kind === 'emoji' ? 1 : 2}
                value={overlayResizeSpec.value}
                onValueChange={(v) => {
                  if (overlayResizeSpec.kind === 'text') {
                    setOverlayTextFontSize(overlayResizeSpec.id, Math.round(v));
                  } else if (overlayResizeSpec.kind === 'emoji') {
                    setOverlayEmojiSize(overlayResizeSpec.id, Math.round(v));
                  } else {
                    setOverlayImageStickerMaxSide(overlayResizeSpec.id, Math.round(v));
                  }
                }}
                onSlidingComplete={() => setTimeout(() => pushHistory(), 0)}
                minimumTrackTintColor={colors.blue}
                maximumTrackTintColor={colors.border}
                thumbTintColor={colors.blue}
              />
            </NativeViewGestureHandler>
          </View>
        ) : null}
        {panel === 'effects' ? (
          <Animated.View
            style={[
              styles.effectsSheetFloat,
              cardStyle,
              {
                borderColor: colors.border,
                borderWidth: softUi ? 0 : StyleSheet.hairlineWidth,
                bottom: toolStackH + 8,
                transform: [{ translateY: sheetAnim }],
              },
            ]}
          >
            <View {...effectsGrabPan.panHandlers} style={styles.effectsSheetGrab}>
              <View style={[styles.grabBar, { backgroundColor: colors.divider }]} />
              <Text style={[styles.effectsSheetTitle, { color: colors.text }]}>Эффекты — превью</Text>
              <Text style={[styles.sheetPullHint, { color: colors.muted }]}>Потяните вниз, чтобы закрыть</Text>
            </View>
            <ScrollView
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={styles.effectsSheetBody}
              contentContainerStyle={styles.effectsSheetBodyContent}
            >
              {effectTuneFilterId && effectTuneFilterId !== 'none' ? (
                <View style={[styles.effectTuneBlock, { borderBottomColor: colors.divider }]}>
                  <View style={styles.effectTuneHeader}>
                    <Text style={[styles.effectTuneTitle, { color: colors.text }]}>
                      {FILTERS[effectTuneFilterId].label} — настройка
                    </Text>
                    <View style={styles.effectTuneHeaderActions}>
                      <Pressable
                        onPress={resetEffectsToDefaults}
                        hitSlop={10}
                        style={[styles.toneResetBtn, rowStyle, { borderColor: colors.border }]}
                        accessibilityLabel="Сбросить все эффекты"
                      >
                        <Ionicons name="refresh-outline" size={18} color={colors.blue} />
                        <Text style={[styles.toneResetBtnLabel, { color: colors.blue }]}>Сброс</Text>
                      </Pressable>
                      <Pressable onPress={() => setEffectTuneFilterId(null)} hitSlop={10} accessibilityLabel="Закрыть">
                        <Ionicons name="close-circle" size={24} color={colors.muted} />
                      </Pressable>
                    </View>
                  </View>
                  {(() => {
                    const fid = effectTuneFilterId;
                    return (
                      <>
                        <View style={styles.effectTuneSliderRow}>
                          <Text style={[styles.effectTuneSliderLabel, { color: colors.muted }]}>Сила эффекта</Text>
                          <NativeViewGestureHandler disallowInterruption shouldActivateOnStart>
                            <Slider
                              style={styles.toneSliderTrack}
                              minimumValue={0.2}
                              maximumValue={1.2}
                              step={0.02}
                              value={filterIntensities[fid] ?? 1}
                              onValueChange={(v) => setFilterIntensities((prev) => ({ ...prev, [fid]: v }))}
                              onSlidingStart={startEffectTuneSliderFocus}
                              onSlidingComplete={(v) => {
                                endEffectTuneSliderInteraction();
                                setTimeout(() => {
                                  const b = editorStateRef.current;
                                  pushHistory({
                                    filterIntensities: { ...b.filterIntensities, [fid]: v },
                                  });
                                }, 0);
                              }}
                              minimumTrackTintColor={colors.blue}
                              maximumTrackTintColor={colors.border}
                              thumbTintColor={colors.blue}
                            />
                          </NativeViewGestureHandler>
                        </View>
                        <View style={styles.effectTuneSliderRow}>
                          <Text style={[styles.effectTuneSliderLabel, { color: colors.muted }]}>
                            Глубина слоя (насыщенность цвета)
                          </Text>
                          <NativeViewGestureHandler disallowInterruption shouldActivateOnStart>
                            <Slider
                              style={styles.toneSliderTrack}
                              minimumValue={0.5}
                              maximumValue={1.3}
                              step={0.02}
                              value={filterTuneDepth[fid] ?? 1}
                              onValueChange={(v) => setFilterTuneDepth((prev) => ({ ...prev, [fid]: v }))}
                              onSlidingStart={startEffectTuneSliderFocus}
                              onSlidingComplete={(v) => {
                                endEffectTuneSliderInteraction();
                                setTimeout(() => {
                                  const b = editorStateRef.current;
                                  pushHistory({
                                    filterTuneDepth: { ...b.filterTuneDepth, [fid]: v },
                                  });
                                }, 0);
                              }}
                              minimumTrackTintColor={colors.blue}
                              maximumTrackTintColor={colors.border}
                              thumbTintColor={colors.blue}
                            />
                          </NativeViewGestureHandler>
                        </View>
                        <View style={styles.effectTuneSliderRow}>
                          <Text style={[styles.effectTuneSliderLabel, { color: colors.muted }]}>Свет</Text>
                          <NativeViewGestureHandler disallowInterruption shouldActivateOnStart>
                            <Slider
                              style={styles.toneSliderTrack}
                              minimumValue={-1}
                              maximumValue={1}
                              step={0.02}
                              value={filterTuneLift[fid] ?? 0}
                              onValueChange={(v) => setFilterTuneLift((prev) => ({ ...prev, [fid]: v }))}
                              onSlidingStart={startEffectTuneSliderFocus}
                              onSlidingComplete={(v) => {
                                endEffectTuneSliderInteraction();
                                setTimeout(() => {
                                  const b = editorStateRef.current;
                                  pushHistory({
                                    filterTuneLift: { ...b.filterTuneLift, [fid]: v },
                                  });
                                }, 0);
                              }}
                              minimumTrackTintColor={colors.blue}
                              maximumTrackTintColor={colors.border}
                              thumbTintColor={colors.blue}
                            />
                          </NativeViewGestureHandler>
                        </View>
                        <View style={styles.effectTuneSliderRow}>
                          <Text style={[styles.effectTuneSliderLabel, { color: colors.muted }]}>Тон (тёплый / холодный)</Text>
                          <NativeViewGestureHandler disallowInterruption shouldActivateOnStart>
                            <Slider
                              style={styles.toneSliderTrack}
                              minimumValue={-1}
                              maximumValue={1}
                              step={0.02}
                              value={filterTuneWarmth[fid] ?? 0}
                              onValueChange={(v) => setFilterTuneWarmth((prev) => ({ ...prev, [fid]: v }))}
                              onSlidingStart={startEffectTuneSliderFocus}
                              onSlidingComplete={(v) => {
                                endEffectTuneSliderInteraction();
                                setTimeout(() => {
                                  const b = editorStateRef.current;
                                  pushHistory({
                                    filterTuneWarmth: { ...b.filterTuneWarmth, [fid]: v },
                                  });
                                }, 0);
                              }}
                              minimumTrackTintColor={colors.blue}
                              maximumTrackTintColor={colors.border}
                              thumbTintColor={colors.blue}
                            />
                          </NativeViewGestureHandler>
                        </View>
                      </>
                    );
                  })()}
                  <Text style={[styles.effectTuneHint, { color: colors.muted }]}>
                    Полный пресет (с коррекцией) сохраняется кнопкой закладки вверху. «Сброс» обнуляет все фильтры.
                  </Text>
                </View>
              ) : (
                <Text style={[styles.effectsLongPressHint, { color: colors.muted }]}>
                  Удерживайте миниатюру — расширенная настройка эффекта
                </Text>
              )}
              <View style={styles.thumbStripHost} collapsable={false}>
                <GHScrollView
                  horizontal
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.thumbScroll}
                >
                  {FILTER_ORDER.map((id) => (
                    <FilterPreviewThumb
                      key={id}
                      uri={workingUri}
                      filterKey={id}
                      selected={filterId === id}
                      intensity={(filterIntensities[id] ?? 1) * (filterTuneDepth[id] ?? 1)}
                      onSelect={() => {
                        if (id === filterId) return;
                        setFilterId(id);
                        pushHistory({ filterId: id });
                      }}
                      onLongPress={
                        id === 'none'
                          ? undefined
                          : () => {
                              if (id !== filterId) {
                                setFilterId(id);
                                pushHistory({ filterId: id });
                              }
                              setEffectTuneFilterId(id);
                            }
                      }
                      colors={colors}
                    />
                  ))}
                </GHScrollView>
              </View>
            </ScrollView>
          </Animated.View>
        ) : null}

        {panel === 'tones' ? (
          <Animated.View
            style={[
              styles.inlineSheetFloat,
              !toneDragFocusKey && cardStyle,
              {
                bottom: toolStackH + 8,
                transform: [{ translateY: inlineSheetY }],
                ...(toneDragFocusKey
                  ? {
                      backgroundColor: 'transparent',
                      borderWidth: 0,
                      shadowOpacity: 0,
                      shadowRadius: 0,
                      shadowOffset: { width: 0, height: 0 },
                      elevation: 0,
                    }
                  : {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                      borderWidth: softUi ? 0 : StyleSheet.hairlineWidth,
                    }),
              },
            ]}
          >
            <View
              {...(toneDragFocusKey ? {} : inlineGrabPan.panHandlers)}
              style={[styles.sheetGrabArea, toneDragFocusKey ? styles.toneSheetChromeHidden : null]}
              pointerEvents={toneDragFocusKey ? 'none' : 'auto'}
            >
              <View style={[styles.grabBar, { backgroundColor: colors.divider }]} />
              <View style={styles.tonesSheetTitleRow}>
                <View style={styles.tonesSheetTitleSide} />
                <Text style={[styles.effectsSheetTitle, { color: colors.text }]}>Коррекция</Text>
                <View style={[styles.tonesSheetTitleSide, { alignItems: 'flex-end' }]}>
                  <Pressable
                    onPress={resetToneCorrection}
                    hitSlop={10}
                    style={[styles.toneResetBtn, rowStyle, { borderColor: colors.border }]}
                    accessibilityLabel="Сбросить коррекцию"
                  >
                    <Ionicons name="refresh-outline" size={18} color={colors.blue} />
                    <Text style={[styles.toneResetBtnLabel, { color: colors.blue }]}>Сброс</Text>
                  </Pressable>
                </View>
              </View>
              <Text style={[styles.sheetPullHint, { color: colors.muted }]}>Потяните вниз, чтобы закрыть</Text>
            </View>
            <View
              style={[
                styles.tonesPanel,
                {
                  borderWidth: 0,
                  marginHorizontal: 0,
                  marginBottom: 0,
                  flexShrink: 1,
                  backgroundColor: toneDragFocusKey ? 'transparent' : colors.card,
                },
              ]}
            >
              {!toneDragFocusKey ? (
                <GHScrollView
                  horizontal
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.toneChipScroll}
                >
                  {TONE_CONTROLS.map((c) => {
                    const active = c.key === tonePickerKey;
                    return (
                      <Pressable
                        key={c.key}
                        onPress={() => setTonePickerKey(c.key)}
                        style={[
                          styles.toolChip,
                          styles.toneToolChipSize,
                          active
                            ? [
                                styles.toolChipEffectsActive,
                                {
                                  borderColor: colors.blue,
                                  backgroundColor: isDark
                                    ? 'rgba(0,229,255,0.12)'
                                    : 'rgba(255,107,74,0.12)',
                                },
                              ]
                            : [
                                styles.toolChipFlat,
                                {
                                  backgroundColor: colors.card,
                                  borderColor: colors.border,
                                },
                              ],
                        ]}
                        accessibilityLabel={c.label}
                        accessibilityState={{ selected: active }}
                      >
                        <Ionicons name={c.icon} size={22} color={active ? colors.blue : colors.muted} />
                        <Text
                          style={[
                            styles.toolChipText,
                            { color: active ? colors.blue : colors.text },
                          ]}
                          numberOfLines={1}
                        >
                          {c.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </GHScrollView>
              ) : null}
              <View style={styles.toneSliderBlock} collapsable={false}>
                <View style={styles.toneLabelRow}>
                  <Text style={[styles.toneLabel, { color: colors.muted, flexShrink: 1 }]}>
                    {tonePanelSlider.row.label}
                  </Text>
                  <Text style={[styles.toneValueReadout, { color: colors.text }]}>
                    {formatToneRowValue(tonePanelSlider.row.key, tonePanelSlider.value)}
                  </Text>
                </View>
                <View style={styles.toneSliderHit} collapsable={false}>
                  <NativeViewGestureHandler disallowInterruption shouldActivateOnStart>
                    <Slider
                      style={styles.toneSliderTrack}
                      accessibilityLabel={tonePanelSlider.row.label}
                      minimumValue={tonePanelSlider.row.min}
                      maximumValue={tonePanelSlider.row.max}
                      value={tonePanelSlider.value}
                      onValueChange={tonePanelSlider.onValueChange}
                      onSlidingStart={tonePanelSlider.onSlidingStart}
                      onSlidingComplete={tonePanelSlider.onSlidingComplete}
                      minimumTrackTintColor={colors.blue}
                      maximumTrackTintColor={colors.border}
                      thumbTintColor={colors.blue}
                    />
                  </NativeViewGestureHandler>
                </View>
              </View>
            </View>
          </Animated.View>
        ) : null}

        {panel === 'frames' ? (
          <Animated.View
            style={[
              styles.inlineSheetFloat,
              cardStyle,
              {
                borderColor: colors.border,
                borderWidth: softUi ? 0 : StyleSheet.hairlineWidth,
                bottom: toolStackH + 8,
                transform: [{ translateY: inlineSheetY }],
              },
            ]}
          >
            <View {...inlineGrabPan.panHandlers} style={styles.sheetGrabArea}>
              <View style={[styles.grabBar, { backgroundColor: colors.divider }]} />
              <Text style={[styles.effectsSheetTitle, { color: colors.text }]}>Рамки</Text>
              <Text style={[styles.sheetPullHint, { color: colors.muted }]}>Потяните вниз, чтобы закрыть</Text>
            </View>
            <View style={[styles.inlinePanel, { borderWidth: 0, marginHorizontal: 0, marginBottom: 0, paddingTop: 0 }]}>
            <Text style={[styles.effectsSheetTitle, { color: colors.text, marginBottom: 8 }]}>Рамки — превью</Text>
            <View style={styles.thumbStripHost} collapsable={false}>
              <GHScrollView
                horizontal
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbScroll}
              >
                {FRAME_OPTIONS.map((f) => (
                  <FramePreviewThumb
                    key={f.id}
                    uri={workingUri}
                    frameKey={f.id}
                    label={f.label}
                    selected={frameId === f.id}
                    onSelect={() => {
                      setFrameId(f.id);
                      setTimeout(() => pushHistory({ frameId: f.id }), 0);
                    }}
                    colors={{ border: colors.border, blue: colors.blue, muted: colors.muted }}
                  />
                ))}
              </GHScrollView>
            </View>
            </View>
          </Animated.View>
        ) : null}

        {panel === 'meta' ? (
          <Animated.View
            style={[
              styles.inlineSheetFloat,
              cardStyle,
              {
                borderColor: colors.border,
                borderWidth: softUi ? 0 : StyleSheet.hairlineWidth,
                bottom: toolStackH + 8,
                transform: [{ translateY: inlineSheetY }],
              },
            ]}
          >
            <View {...inlineGrabPan.panHandlers} style={styles.sheetGrabArea}>
              <View style={[styles.grabBar, { backgroundColor: colors.divider }]} />
              <Text style={[styles.effectsSheetTitle, { color: colors.text }]}>Метки</Text>
              <Text style={[styles.sheetPullHint, { color: colors.muted }]}>Потяните вниз, чтобы закрыть</Text>
            </View>
            <View style={[styles.inlinePanel, { borderWidth: 0, marginHorizontal: 0, marginBottom: 0, paddingTop: 0 }]}>
            <Text style={[styles.stickerSectionTitle, { color: colors.muted }]}>Метки на фото</Text>
            <View style={styles.metaBtnRow}>
              <Pressable
                style={[styles.metaSmallBtn, rowStyle, { borderColor: colors.border }]}
                onPress={addTimeMeta}
                disabled={metaBusy}
              >
                <Ionicons name="time-outline" size={18} color={colors.blue} />
                <Text style={[styles.metaSmallBtnLabel, { color: colors.text }]}>Время</Text>
              </Pressable>
              <Pressable
                style={[styles.metaSmallBtn, rowStyle, { borderColor: colors.border }]}
                onPress={() => void addGeoMeta()}
                disabled={metaBusy}
              >
                <Ionicons name="location-outline" size={18} color={colors.blue} />
                <Text style={[styles.metaSmallBtnLabel, { color: colors.text }]}>Место</Text>
              </Pressable>
              <Pressable
                style={[styles.metaSmallBtn, rowStyle, { borderColor: colors.border }]}
                onPress={() => void addWeatherMeta()}
                disabled={metaBusy}
              >
                <Ionicons name="partly-sunny-outline" size={18} color={colors.blue} />
                <Text style={[styles.metaSmallBtnLabel, { color: colors.text }]}>Погода</Text>
              </Pressable>
            </View>
            <TextInput
              style={[styles.metaInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.bg }]}
              value={metaDraftLink}
              onChangeText={setMetaDraftLink}
              placeholder="Ссылка (URL)"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              keyboardType="url"
            />
            <Pressable
              style={[styles.metaAddBtn, { backgroundColor: colors.blue }]}
              onPress={addLinkMeta}
              disabled={metaBusy}
            >
              <Text style={styles.metaAddBtnLabel}>Добавить ссылку</Text>
            </Pressable>
            <TextInput
              style={[styles.metaInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.bg }]}
              value={metaDraftMusic}
              onChangeText={setMetaDraftMusic}
              placeholder="Музыка: исполнитель — трек"
              placeholderTextColor={colors.muted}
            />
            <Pressable
              style={[styles.metaAddBtn, { backgroundColor: colors.blue }]}
              onPress={addMusicMeta}
              disabled={metaBusy}
            >
              <Text style={styles.metaAddBtnLabel}>Добавить музыку</Text>
            </Pressable>
            {metaBusy ? <ActivityIndicator color={colors.blue} style={{ marginTop: 6 }} /> : null}
            </View>
          </Animated.View>
        ) : null}

        {panel === 'format' ? (
          <Animated.View
            style={[
              styles.inlineSheetFloat,
              cardStyle,
              {
                borderColor: colors.border,
                borderWidth: softUi ? 0 : StyleSheet.hairlineWidth,
                bottom: toolStackH + 8,
                transform: [{ translateY: inlineSheetY }],
              },
            ]}
          >
            <View {...inlineGrabPan.panHandlers} style={styles.sheetGrabArea}>
              <View style={[styles.grabBar, { backgroundColor: colors.divider }]} />
              <Text style={[styles.effectsSheetTitle, { color: colors.text }]}>Формат экспорта</Text>
              <Text style={[styles.sheetPullHint, { color: colors.muted }]}>Потяните вниз, чтобы закрыть</Text>
            </View>
            <View style={[styles.inlinePanel, { borderWidth: 0, marginHorizontal: 0, marginBottom: 0, paddingTop: 0 }]}>
            <Text style={[styles.effectsSheetTitle, { color: colors.text, marginBottom: 6 }]}>Соцсети и экспорт</Text>
            <Text style={[styles.formatHint, { color: colors.muted }]}>
              Рамка на превью — что попадёт в кадр при сохранении, галерее и «Поделиться».
            </Text>
            <View style={styles.formatThumbStripHost} collapsable={false}>
              <GHScrollView
                horizontal
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbScroll}
              >
                {EXPORT_FORMATS.map((fmt) => (
                  <Pressable
                    key={fmt.id}
                    onPress={() => setExportFormatId(fmt.id)}
                    style={[
                      styles.formatPresetChip,
                      rowStyle,
                      {
                        borderColor: exportFormatId === fmt.id ? colors.blue : colors.border,
                        borderWidth: exportFormatId === fmt.id ? 2 : StyleSheet.hairlineWidth,
                      },
                    ]}
                  >
                    <Text style={[styles.formatPresetTitle, { color: colors.text }]}>{fmt.label}</Text>
                    <Text style={[styles.formatPresetSub, { color: colors.muted }]}>{fmt.sub}</Text>
                  </Pressable>
                ))}
              </GHScrollView>
            </View>
            <View style={styles.formatPrivacyRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={[styles.formatPrivacyLabel, { color: colors.text }]}>Лёгкое сжатие при экспорте</Text>
                <Text style={[styles.formatPrivacyHint, { color: colors.muted }]}>
                  Снижает след метаданных (гео и т.д.) в JPEG.
                </Text>
              </View>
              <Switch
                value={stripMetadataOnExport}
                onValueChange={setStripMetadataOnExport}
                trackColor={{ false: colors.border, true: colors.blue }}
              />
            </View>
            <View style={styles.formatActionsRow}>
              <Pressable
                style={[styles.formatActionBtn, rowStyle, { borderColor: colors.border, flex: 1 }]}
                onPress={() => void copyExportToClipboard()}
                disabled={copyBusy || imageBusy || cropMode}
              >
                {copyBusy ? (
                  <ActivityIndicator color={colors.blue} size="small" />
                ) : (
                  <>
                    <Ionicons name="copy-outline" size={20} color={colors.blue} />
                    <Text style={[styles.formatActionBtnLabel, { color: colors.text }]}>В буфер</Text>
                  </>
                )}
              </Pressable>
              <Pressable
                style={[styles.formatActionBtn, { backgroundColor: colors.blue, flex: 1 }]}
                onPress={() => void shareExport()}
                disabled={shareBusy || imageBusy || cropMode}
              >
                {shareBusy ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <Ionicons name="share-social-outline" size={20} color="#fff" />
                    <Text style={styles.formatActionBtnLabelLight}>Поделиться</Text>
                  </>
                )}
              </Pressable>
            </View>
            </View>
          </Animated.View>
        ) : null}

        {panel === 'stickers' ? (
          <Animated.View
            style={[
              styles.inlineSheetFloat,
              cardStyle,
              {
                borderColor: colors.border,
                borderWidth: softUi ? 0 : StyleSheet.hairlineWidth,
                bottom: toolStackH + 8,
                transform: [{ translateY: inlineSheetY }],
              },
            ]}
          >
            <View {...inlineGrabPan.panHandlers} style={styles.sheetGrabArea}>
              <View style={[styles.grabBar, { backgroundColor: colors.divider }]} />
              <Text style={[styles.effectsSheetTitle, { color: colors.text }]}>Стикеры</Text>
              <Text style={[styles.sheetPullHint, { color: colors.muted }]}>Потяните вниз, чтобы закрыть</Text>
            </View>
            <View style={[styles.inlinePanel, { borderWidth: 0, marginHorizontal: 0, marginBottom: 0, paddingTop: 0 }]}>
            <Text style={[styles.stickerSectionTitle, { color: colors.muted }]}>Эмодзи</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stickerRow}>
              {STICKER_EMOJI.map((e) => (
                <Pressable key={e} style={styles.stickerHit} onPress={() => addEmoji(e)}>
                  <Text style={styles.stickerEmoji}>{e}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Text style={[styles.stickerSectionTitle, { color: colors.muted, marginTop: 10 }]}>Свой слой</Text>
            <Text style={[styles.stickerHint, { color: colors.muted }]}>
              Логотип, PNG с прозрачностью, вырезанное фото — перетаскивайте по кадру.
            </Text>
            <Pressable
              style={[styles.stickerImportBtn, rowStyle, { borderColor: colors.border }]}
              onPress={() => void pickImageStickerFromGallery()}
            >
              <Ionicons name="images-outline" size={22} color={colors.blue} />
              <Text style={[styles.stickerImportBtnLabel, { color: colors.text }]}>Из галереи</Text>
            </Pressable>
            </View>
          </Animated.View>
        ) : null}

        {panel === 'text' ? (
          <Animated.View
            style={[
              styles.inlineSheetFloat,
              cardStyle,
              {
                borderColor: colors.border,
                borderWidth: softUi ? 0 : StyleSheet.hairlineWidth,
                bottom: toolStackH + 8,
                transform: [{ translateY: inlineSheetY }],
              },
            ]}
          >
            <View {...inlineGrabPan.panHandlers} style={styles.sheetGrabArea}>
              <View style={[styles.grabBar, { backgroundColor: colors.divider }]} />
              <Text style={[styles.effectsSheetTitle, { color: colors.text }]}>Текст</Text>
              <Text style={[styles.sheetPullHint, { color: colors.muted }]}>Потяните вниз, чтобы закрыть</Text>
            </View>
            <View style={[styles.inlinePanel, { borderWidth: 0, marginHorizontal: 0, marginBottom: 0, paddingTop: 0 }]}>
            <View style={styles.colorRow}>
              {TEXT_COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setTextColor(c)}
                  style={[
                    styles.colorDot,
                    {
                      backgroundColor: c,
                      borderColor: textColor === c ? colors.blue : 'transparent',
                      borderWidth: textColor === c ? 3 : 1,
                    },
                  ]}
                />
              ))}
            </View>
            <View style={styles.textAddRow}>
              <TextInput
                style={[styles.textInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.bg }]}
                value={textDraft}
                onChangeText={setTextDraft}
                placeholder="Текст на фото"
                placeholderTextColor={colors.muted}
              />
              <Pressable style={[styles.addTextBtn, { backgroundColor: colors.blue }]} onPress={addText}>
                <Text style={styles.addTextBtnLabel}>Добавить</Text>
              </Pressable>
            </View>
            </View>
          </Animated.View>
        ) : null}

        <View
          style={[
            styles.toolDock,
            {
              backgroundColor: colors.bg,
              borderTopColor: colors.border,
              paddingBottom: insets.bottom,
            },
          ]}
        >
        {cropMode ? (
          <View
            style={[
              styles.cropBar,
              cardStyle,
              { borderColor: colors.border, borderWidth: softUi ? 0 : StyleSheet.hairlineWidth },
            ]}
          >
            <Pressable style={styles.cropBarBtn} onPress={() => setCropMode(false)}>
              <Text style={[styles.cropBarBtnText, { color: colors.text }]}>Отмена</Text>
            </Pressable>
            <Pressable style={[styles.cropBarBtnPrimary, { backgroundColor: colors.blue }]} onPress={() => void applyCropFromViewport()}>
              <Text style={styles.cropBarBtnPrimaryText}>Применить обрезку</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {drawMode ? (
              <View
                style={[
                  styles.drawBar,
                  cardStyle,
                  {
                    borderColor: colors.border,
                    borderWidth: softUi ? 0 : StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.drawColorRow}>
                  {DRAW_COLORS.map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setDrawColor(c)}
                      style={[
                        styles.drawColorDot,
                        {
                          backgroundColor: c,
                          borderColor: drawColor === c ? colors.blue : colors.border,
                          borderWidth: drawColor === c ? 3 : 1,
                        },
                      ]}
                    />
                  ))}
                </ScrollView>
                <Pressable
                  style={[
                    styles.drawClearBtn,
                    rowStyle,
                    {
                      borderColor: colors.border,
                      opacity: drawStrokes.length === 0 && !liveStroke ? 0.4 : 1,
                    },
                  ]}
                  onPress={clearDrawing}
                  disabled={drawStrokes.length === 0 && !liveStroke}
                  accessibilityLabel="Сбросить кисть"
                >
                  <Ionicons
                    name="trash-outline"
                    size={22}
                    color={drawStrokes.length === 0 && !liveStroke ? colors.muted : colors.text}
                  />
                </Pressable>
                <View style={styles.drawWidthBlock}>
                  <Text style={[styles.drawWidthLabel, { color: colors.muted }]}>Толщина</Text>
                  <Slider
                    style={styles.drawWidthSlider}
                    minimumValue={2}
                    maximumValue={18}
                    step={1}
                    value={drawWidth}
                    onValueChange={setDrawWidth}
                    minimumTrackTintColor={colors.blue}
                    maximumTrackTintColor={colors.border}
                    thumbTintColor={colors.blue}
                  />
                </View>
              </View>
            ) : null}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[
                styles.toolRow,
                cardStyle,
                {
                  borderTopColor: colors.border,
                  borderWidth: softUi ? 0 : StyleSheet.hairlineWidth,
                  borderBottomLeftRadius: 0,
                  borderBottomRightRadius: 0,
                },
              ]}
              keyboardShouldPersistTaps="handled"
            >
            <Pressable
              style={[styles.toolChip, rowStyle, { borderColor: colors.border }]}
              onPress={() => rotate(-90)}
              disabled={imageBusy}
            >
              <Ionicons name="arrow-undo" size={22} color={colors.text} />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>−90°</Text>
            </Pressable>
            <Pressable
              style={[styles.toolChip, rowStyle, { borderColor: colors.border }]}
              onPress={() => rotate(90)}
              disabled={imageBusy}
            >
              <Ionicons name="arrow-redo" size={22} color={colors.text} />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>+90°</Text>
            </Pressable>
            <Pressable
              style={[styles.toolChip, rowStyle, { borderColor: colors.border }]}
              onPress={() => void flipH()}
              disabled={imageBusy}
            >
              <Ionicons name="swap-horizontal" size={22} color={colors.text} />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>Зеркало</Text>
            </Pressable>
            <Pressable
              style={[styles.toolChip, rowStyle, { borderColor: colors.border }]}
              onPress={() => {
                setPanel(null);
                setEditingTextId(null);
                setCompareMode(false);
                setCropMode(true);
              }}
              disabled={imageBusy}
            >
              <Ionicons name="crop-outline" size={22} color={colors.text} />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>Обрезка</Text>
            </Pressable>
            <Pressable
              style={panelToolChipStyle(panel === 'text')}
              onPress={() => setPanel((p) => (p === 'text' ? null : 'text'))}
            >
              <Ionicons name="text" size={22} color={panel === 'text' ? colors.blue : colors.text} />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>Текст</Text>
            </Pressable>
            <Pressable
              style={panelToolChipStyle(panel === 'stickers')}
              onPress={() => setPanel((p) => (p === 'stickers' ? null : 'stickers'))}
            >
              <Ionicons name="happy-outline" size={22} color={panel === 'stickers' ? colors.blue : colors.text} />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>Стикеры</Text>
            </Pressable>
            <Pressable style={panelToolChipStyle(panel === 'effects')} onPress={toggleEffects}>
              <Ionicons
                name="color-wand-outline"
                size={22}
                color={panel === 'effects' ? colors.blue : colors.text}
              />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>Эффекты</Text>
            </Pressable>
            <Pressable
              style={panelToolChipStyle(panel === 'tones')}
              onPress={() => setPanel((p) => (p === 'tones' ? null : 'tones'))}
            >
              <Ionicons name="options-outline" size={22} color={panel === 'tones' ? colors.blue : colors.text} />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>Коррекция</Text>
            </Pressable>
            <Pressable
              style={panelToolChipStyle(panel === 'frames')}
              onPress={() => setPanel((p) => (p === 'frames' ? null : 'frames'))}
            >
              <Ionicons name="albums-outline" size={22} color={panel === 'frames' ? colors.blue : colors.text} />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>Рамки</Text>
            </Pressable>
            <Pressable
              style={panelToolChipStyle(panel === 'format')}
              onPress={() => setPanel((p) => (p === 'format' ? null : 'format'))}
            >
              <Ionicons
                name="phone-portrait-outline"
                size={22}
                color={panel === 'format' ? colors.blue : colors.text}
              />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>Формат</Text>
            </Pressable>
            <Pressable
              style={panelToolChipStyle(panel === 'meta')}
              onPress={() => setPanel((p) => (p === 'meta' ? null : 'meta'))}
            >
              <Ionicons name="pricetag-outline" size={22} color={panel === 'meta' ? colors.blue : colors.text} />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>Метки</Text>
            </Pressable>
            <Pressable
              style={panelToolChipStyle(drawMode)}
              onPress={() => {
                setDrawMode((v) => !v);
                setPanel(null);
                setSelectedOverlayId(null);
                setEditingTextId(null);
              }}
            >
              <Ionicons name="brush-outline" size={22} color={drawMode ? colors.blue : colors.text} />
              <Text style={[styles.toolChipText, { color: colors.muted }]}>Кисть</Text>
            </Pressable>
          </ScrollView>
          </>
        )}
        </View>
      </View>

      {editorHubFabOpen ? (
        <>
          <Pressable
            style={[styles.editorHubBackdrop, { zIndex: 210 }]}
            onPress={() => setEditorHubFabOpen(false)}
            accessibilityLabel="Закрыть меню"
          />
          <View pointerEvents="box-none" style={[StyleSheet.absoluteFillObject, { zIndex: 211 }]}>
            <View
              style={[
                styles.editorHubMenu,
                cardStyle,
                {
                  left: Math.max(12, insets.left + 4),
                  bottom: toolStackH + 16 + 56 + 10,
                  borderColor: colors.border,
                  borderWidth: softUi ? 0 : StyleSheet.hairlineWidth,
                },
              ]}
            >
              <Pressable
                style={styles.editorHubRow}
                onPress={() => {
                  setEditorHubFabOpen(false);
                  navigation.navigate('PhotoGallery');
                }}
              >
                <Ionicons name="images-outline" size={22} color={colors.blue} />
                <Text style={[styles.editorHubRowLabel, { color: colors.text }]}>Мои работы</Text>
              </Pressable>
              <Pressable
                style={styles.editorHubRow}
                onPress={() => {
                  setEditorHubFabOpen(false);
                  void openNewPhotoForEdit();
                }}
                disabled={imageBusy || cropMode}
              >
                <Ionicons name="image-outline" size={22} color={colors.blue} />
                <Text style={[styles.editorHubRowLabel, { color: colors.text }]}>Новое фото</Text>
              </Pressable>
            </View>
          </View>
        </>
      ) : null}
      <Pressable
        onPress={() => setEditorHubFabOpen((o) => !o)}
        disabled={imageBusy}
        style={[
          styles.editorHubFab,
          {
            backgroundColor: colors.blue,
            left: Math.max(12, insets.left + 4),
            bottom: toolStackH + 16,
            zIndex: 212,
            opacity: imageBusy ? 0.45 : 1,
          },
        ]}
        accessibilityLabel={editorHubFabOpen ? 'Закрыть меню' : 'Меню: галерея работ и новое фото'}
      >
        <Ionicons name={editorHubFabOpen ? 'close' : 'grid-outline'} size={26} color="#fff" />
      </Pressable>

      <Modal
        visible={lookPresetsModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setLookPresetsModalVisible(false)}
      >
        <Pressable
          style={styles.lookPresetModalBackdrop}
          onPress={() => setLookPresetsModalVisible(false)}
        >
          <Pressable
            style={[styles.lookPresetModalSheet, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.lookPresetModalHeader}>
              <Text style={[styles.lookPresetModalTitle, { color: colors.text }]}>Пресеты вида</Text>
              <Pressable onPress={() => setLookPresetsModalVisible(false)} hitSlop={12}>
                <Ionicons name="close" size={26} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={[styles.lookPresetModalHint, { color: colors.muted }]}>
              Превью на текущем фото (эффект + коррекция + рамка). Тап — применить, удержать — удалить.
            </Text>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.lookPresetGrid}
              showsVerticalScrollIndicator={false}
            >
              {editorLookPresets.length === 0 ? (
                <Text style={[styles.lookPresetEmpty, { color: colors.muted }]}>
                  Пока нет пресетов. Настройте эффекты и коррекцию, затем нажмите закладку вверху.
                </Text>
              ) : (
                editorLookPresets.map((p) => (
                  <EditorLookPresetThumb
                    key={p.id}
                    uri={workingUri}
                    preset={p}
                    colors={colors}
                    onApply={() => applyEditorLookPreset(p)}
                    onDeleteRequest={() => {
                      Alert.alert('Удалить пресет?', p.name, [
                        { text: 'Отмена', style: 'cancel' },
                        {
                          text: 'Удалить',
                          style: 'destructive',
                          onPress: () => {
                            const next = editorLookPresets.filter((x) => x.id !== p.id);
                            setEditorLookPresets(next);
                            void AsyncStorage.setItem(EDITOR_LOOK_PRESETS_KEY, JSON.stringify(next));
                          },
                        },
                      ]);
                    }}
                  />
                ))
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={saveLookModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setSaveLookModalVisible(false)}
      >
        <Pressable style={styles.lookPresetSaveBackdrop} onPress={() => setSaveLookModalVisible(false)}>
          <Pressable
            style={[styles.saveLookDialog, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={[styles.saveLookDialogTitle, { color: colors.text }]}>Сохранить пресет</Text>
            <Text style={[styles.lookPresetModalHint, { color: colors.muted, marginBottom: 10 }]}>
              Сохраняются эффекты, коррекция и рамка (не стикеры и не кисть).
            </Text>
            <TextInput
              value={saveLookNameDraft}
              onChangeText={setSaveLookNameDraft}
              placeholder="Название"
              placeholderTextColor={colors.muted}
              style={[
                styles.saveLookInput,
                { color: colors.text, borderColor: colors.border, backgroundColor: colors.bg },
              ]}
            />
            <View style={styles.saveLookDialogActions}>
              <Pressable
                onPress={() => setSaveLookModalVisible(false)}
                style={[styles.saveLookDialogBtn, { borderColor: colors.border }]}
              >
                <Text style={{ color: colors.text, fontWeight: '700' }}>Отмена</Text>
              </Pressable>
              <Pressable
                onPress={commitSaveEditorLook}
                style={[styles.saveLookDialogBtn, { backgroundColor: colors.blue, borderColor: colors.blue }]}
              >
                <Text style={{ color: '#fff', fontWeight: '800' }}>Сохранить</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  iconBtn: { padding: 8, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  iconBtnSm: { padding: 6, minWidth: 36, alignItems: 'center', justifyContent: 'center' },
  iconDisabled: { opacity: 0.45 },
  topHistoryRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  topBarActions: { flexDirection: 'row', alignItems: 'center' },
  topBarScroll: { flex: 1, minWidth: 0 },
  topBarScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 4,
  },
  titleSpacer: { flex: 1 },
  title: { flex: 1, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  canvasOuter: { flex: 1, justifyContent: 'flex-start', alignItems: 'center', minHeight: 120, paddingTop: 2 },
  canvasBox: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#111' },
  shot: { borderRadius: 12, overflow: 'hidden' },
  canvasInner: { position: 'relative', backgroundColor: '#000', borderRadius: 12, overflow: 'hidden' },
  baseImage: { position: 'absolute', left: 0, top: 0 },
  layerWrap: { position: 'absolute', zIndex: 10 },
  textDeleteHit: {
    position: 'absolute',
    top: -12,
    right: -12,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },
  peekLayer: { backgroundColor: '#000' },
  gridLineV: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth },
  gridLineH: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  cropHelpBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginHorizontal: 12,
    marginBottom: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 16,
    maxWidth: 420,
    width: '92%',
  },
  cropHelpText: { flex: 1, fontSize: 13, fontWeight: '600', lineHeight: 19 },
  cropHelpClose: { padding: 2 },
  cropHint: { fontSize: 12, textAlign: 'center', marginBottom: 8, paddingHorizontal: 20, lineHeight: 17 },
  compareRow: { flexDirection: 'row' },
  compareHalf: { position: 'relative' },
  compareHalfPress: { width: '100%', height: '100%' },
  compareClip: { overflow: 'hidden' },
  compareDivider: { width: 2, opacity: 0.85 },
  compareRightPane: { position: 'relative' },
  compareLabelPill: {
    position: 'absolute',
    top: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    zIndex: 6,
  },
  compareLabelLeft: { left: 8 },
  compareLabelRight: { right: 8 },
  compareLabelBold: { fontSize: 11, fontWeight: '900' },
  compareExitChipWrap: {
    position: 'absolute',
    top: 8,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 25,
  },
  compareExitChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  compareExitChipText: { fontSize: 12, fontWeight: '800' },
  cropFrame: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  cropBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  cropBarBtn: { paddingVertical: 12, paddingHorizontal: 16 },
  cropBarBtnText: { fontWeight: '800', fontSize: 15 },
  cropBarBtnPrimary: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  cropBarBtnPrimaryText: { color: '#fff', fontWeight: '900', fontSize: 15 },
  footerHost: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 200,
  },
  effectsSheetFloat: {
    position: 'absolute',
    left: 10,
    right: 10,
    height: EFFECTS_SHEET_H,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingBottom: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 10,
    overflow: 'hidden',
    flexDirection: 'column',
  },
  effectsSheetBody: { flex: 1, minHeight: 0 },
  effectsSheetBodyContent: { paddingBottom: 6, flexGrow: 1 },
  inlineSheetFloat: {
    position: 'absolute',
    left: 10,
    right: 10,
    maxHeight: 440,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingBottom: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 10,
    overflow: 'hidden',
  },
  sheetGrabArea: { alignItems: 'center', paddingTop: 6, paddingBottom: 2 },
  sheetPullHint: { fontSize: 10, fontWeight: '600', marginTop: 2 },
  toolDock: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  effectsSheetGrab: { alignItems: 'center', paddingTop: 4, paddingBottom: 2 },
  grabBar: { width: 36, height: 4, borderRadius: 2, marginBottom: 6 },
  effectsSheetTitle: { fontSize: 13, fontWeight: '800' },
  effectsLongPressHint: {
    fontSize: 11,
    fontWeight: '600',
    paddingHorizontal: 14,
    paddingBottom: 8,
    textAlign: 'center',
    lineHeight: 15,
  },
  effectTuneBlock: {
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  effectTuneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  effectTuneHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  effectTuneTitle: { fontSize: 13, fontWeight: '800', flex: 1, paddingRight: 8 },
  effectTuneHint: { fontSize: 10, fontWeight: '600', marginTop: 6, lineHeight: 14 },
  effectTuneSliderRow: { marginBottom: 8 },
  effectTuneSliderLabel: { fontSize: 11, fontWeight: '800', marginBottom: 4 },
  effectPresetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    marginBottom: 4,
  },
  effectPresetInput: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
    fontWeight: '600',
  },
  effectPresetSaveBtn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12 },
  effectPresetSaveBtnLabel: { color: '#fff', fontWeight: '800', fontSize: 13 },
  effectPresetList: { marginTop: 6 },
  effectPresetListTitle: { fontSize: 10, fontWeight: '700', marginBottom: 6 },
  effectPresetChipScroll: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 8 },
  effectPresetChip: {
    maxWidth: 140,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  effectPresetChipText: { fontSize: 12, fontWeight: '800' },
  /** Отдельная зона под горизонтальный скролл превью (жест закрытия только с язычка, см. PanResponder). */
  thumbStripHost: {
    flexGrow: 0,
    flexShrink: 0,
    minHeight: 92,
    width: '100%',
  },
  formatThumbStripHost: {
    flexGrow: 0,
    flexShrink: 0,
    minHeight: 118,
    width: '100%',
  },
  toneChipScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 4,
    gap: 8,
  },
  /** Чипы коррекции: чуть шире подписи, без elevation из raisedRow. */
  toneToolChipSize: { minWidth: 76 },
  toolChipFlat: {
    elevation: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
  },
  toneSliderBlock: { paddingHorizontal: 14, paddingBottom: 12, paddingTop: 2 },
  toneRowWrap: {
    marginBottom: 4,
  },
  tonesSheetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    paddingHorizontal: 4,
    marginTop: 2,
  },
  tonesSheetTitleSide: { flex: 1 },
  toneSheetChromeHidden: {
    height: 0,
    opacity: 0,
    overflow: 'hidden',
    paddingTop: 0,
    paddingBottom: 0,
    margin: 0,
  },
  toneRowFocusHidden: {
    height: 0,
    maxHeight: 0,
    opacity: 0,
    overflow: 'hidden',
    marginBottom: 0,
    marginTop: 0,
    paddingVertical: 0,
    pointerEvents: 'none',
  },
  toneRowFocusCard: {
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tonesScrollContentFocus: {
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  toneResetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toneResetBtnLabel: { fontSize: 12, fontWeight: '800' },
  toneLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 6,
    marginBottom: 2,
  },
  toneValueReadout: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  /** Зона касания под ползунок (отдельный hit, чтобы жест не терялся). */
  toneSliderHit: {
    paddingVertical: 12,
    paddingHorizontal: 2,
  },
  toneSliderTrack: {
    width: '100%',
    height: 40,
  },
  thumbScroll: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingTop: 4 },
  thumbPress: { width: 76, alignItems: 'center' },
  thumbFrame: {
    width: 72,
    height: 72,
    borderRadius: 12,
    overflow: 'hidden',
  },
  thumbImg: { ...StyleSheet.absoluteFillObject },
  thumbLabel: { fontSize: 10, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  tonesPanel: {
    marginHorizontal: 10,
    marginBottom: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    maxHeight: 400,
  },
  tonesScrollContent: { paddingBottom: 6 },
  toneLabel: { fontSize: 11, fontWeight: '800' },
  metaBtnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  metaSmallBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  metaSmallBtnLabel: { fontSize: 12, fontWeight: '800' },
  metaInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, marginBottom: 8 },
  metaAddBtn: { paddingVertical: 10, borderRadius: 12, alignItems: 'center', marginBottom: 8 },
  metaAddBtnLabel: { color: '#fff', fontWeight: '800', fontSize: 14 },
  metaStickerCard: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4,
  },
  metaStickerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaStickerLine1: { flex: 1, fontSize: 12, fontWeight: '800' },
  metaStickerLine2: { fontSize: 11, fontWeight: '600', marginLeft: 24 },
  metaQrWrap: { alignItems: 'center', marginTop: 6 },
  formatHint: { fontSize: 11, fontWeight: '600', lineHeight: 15, marginBottom: 8 },
  formatPresetChip: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, minWidth: 96 },
  formatPresetTitle: { fontSize: 14, fontWeight: '800' },
  formatPresetSub: { fontSize: 10, fontWeight: '600', marginTop: 2 },
  formatPrivacyRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, marginBottom: 8 },
  formatPrivacyLabel: { fontSize: 13, fontWeight: '800' },
  formatPrivacyHint: { fontSize: 10, fontWeight: '600', marginTop: 2, lineHeight: 14 },
  formatActionsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  formatActionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 12 },
  formatActionBtnLabel: { fontSize: 14, fontWeight: '800' },
  formatActionBtnLabelLight: { color: '#fff', fontSize: 14, fontWeight: '800' },
  drawBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 10,
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
  },
  drawColorRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 8 },
  drawColorDot: { width: 26, height: 26, borderRadius: 13 },
  drawClearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44,
  },
  drawWidthBlock: { flex: 1, minWidth: 120 },
  drawWidthLabel: { fontSize: 10, fontWeight: '800', marginBottom: 2 },
  drawWidthSlider: { width: '100%', height: 36 },
  inlinePanel: {
    marginHorizontal: 10,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toolChip: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 68,
  },
  /** Без второй «тени» поверх soft UI при активной панели эффектов */
  toolChipEffectsActive: {
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
    borderWidth: 2,
  },
  toolChipText: { fontSize: 9, fontWeight: '800', marginTop: 3 },
  stickerRow: { flexDirection: 'row', gap: 6 },
  stickerSectionTitle: { fontSize: 11, fontWeight: '800', marginBottom: 6 },
  stickerHint: { fontSize: 12, lineHeight: 17, marginBottom: 10 },
  stickerImportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
  },
  stickerImportBtnLabel: { fontSize: 15, fontWeight: '800' },
  stickerHit: { padding: 10, borderRadius: 12 },
  stickerEmoji: { fontSize: 28 },
  colorRow: { flexDirection: 'row', gap: 10, marginBottom: 10, flexWrap: 'wrap' },
  colorDot: { width: 28, height: 28, borderRadius: 14 },
  textAddRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  textInput: { flex: 1, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  addTextBtn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12 },
  addTextBtnLabel: { color: '#fff', fontWeight: '800', fontSize: 15 },
  inlineTextEdit: {
    minWidth: 40,
    minHeight: 22,
    padding: 0,
    margin: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  overlayResizeBar: {
    position: 'absolute',
    left: 10,
    right: 10,
    zIndex: 210,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
  },
  overlayResizeLabel: { fontSize: 11, fontWeight: '800', marginBottom: 4 },
  overlayResizeSlider: { width: '100%', height: 36 },
  lookPresetModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'flex-end',
  },
  lookPresetSaveBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    padding: 20,
  },
  lookPresetModalSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    maxHeight: '74%',
    paddingBottom: 28,
    paddingTop: 10,
  },
  lookPresetModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  lookPresetModalTitle: { fontSize: 17, fontWeight: '800' },
  lookPresetModalHint: { fontSize: 11, fontWeight: '600', paddingHorizontal: 16, marginBottom: 10, lineHeight: 15 },
  lookPresetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 16,
    justifyContent: 'flex-start',
  },
  lookPresetCard: { width: '31%', minWidth: 102, maxWidth: 130, marginBottom: 4 },
  lookPresetThumbFrame: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  lookPresetThumbImg: { width: '100%', height: '100%' },
  lookPresetCardLabel: { fontSize: 10, fontWeight: '700', marginTop: 6, textAlign: 'center' },
  lookPresetEmpty: { fontSize: 13, padding: 24, textAlign: 'center', lineHeight: 18 },
  saveLookDialog: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
  },
  saveLookDialogTitle: { fontSize: 17, fontWeight: '800', marginBottom: 4 },
  saveLookInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '600',
  },
  saveLookDialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 },
  saveLookDialogBtn: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  editorHubBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  editorHubMenu: {
    position: 'absolute',
    borderRadius: 16,
    overflow: 'hidden',
    minWidth: 208,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 8,
  },
  editorHubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  editorHubRowLabel: { fontSize: 16, fontWeight: '700' },
  editorHubFab: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 5,
    elevation: 6,
  },
});
