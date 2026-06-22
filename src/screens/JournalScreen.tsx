import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import * as Sharing from 'expo-sharing';
import { Image as ExpoImage } from 'expo-image';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { CompositeNavigationProp } from '@react-navigation/native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Easing,
  FlatList,
  Keyboard,
  LayoutAnimation,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  UIManager,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import Reanimated, {
  Extrapolation,
  interpolate,
  runOnJS,
  runOnUI,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  Gesture,
  GestureDetector,
  ScrollView as GHScrollView,
  Swipeable,
} from 'react-native-gesture-handler';
import DraggableFlatList, {
  ScaleDecorator,
  ShadowDecorator,
  type DragEndParams,
  type RenderItemParams,
} from 'react-native-draggable-flatlist';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { BoardCanvasTextureOverlay } from '../components/journal/BoardCanvasTextureOverlay';
import { StickyPdfWebView } from '../components/journal/StickyPdfWebView';
import { BoardEdgeLinks } from '../components/journal/BoardEdgeLinks';
import { useBoardDrawingLayer } from '../components/journal/BoardDrawingLayer';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import type {
  BoardCanvasTexturePattern,
  BoardCard,
  BoardClockLook,
  BoardClockVariant,
  BoardDrawingStroke,
  BoardEdge,
  BoardEdgeDragOffsetPayload,
  BoardEdgeEndpointKind,
  BoardEvent,
  BoardMathBlock,
  BoardTableBlock,
  BoardWidget,
  BoardWidgetConfig,
  BoardWidgetKind,
  JournalEventRepeat,
  JournalInstrumentRef,
  JournalTableSnapshot,
  JournalNote,
  JournalNoteCategory,
  JournalNoteListFolder,
  JournalNoteListLayoutEntry,
  StickyContentMode,
  StickyEmbedKind,
  StickyEmbedPayload,
  StickyLine,
  JournalStickyDocument,
  JournalStickyDocumentFormat,
} from '../journal/journalTypes';
import type {
  BoardChartCandle,
  BoardChartKind,
  BoardChartPieSegment,
  BoardRecord,
  BoardXYChart,
  BoardXYChartSeries,
} from '../journal/journalTypes';
import {
  BOARD_CANVAS_BACKGROUND_OPTIONS,
  BOARD_CANVAS_COLOR_OPTIONS,
  BOARD_CANVAS_TEXTURE_OPTIONS,
  boardCanvasBackgroundColor,
  boardCanvasBackgroundTexturePattern,
  boardWidgetDefaultSize,
  boardCanvasObjectCount,
  STICKY_BODY_FONT_FAMILY_OPTIONS,
  STICKY_BODY_FONT_SIZES,
  STICKY_BODY_TEXT_COLOR_DEFAULT,
  STICKY_PALETTE,
  emptyJournal,
  stickyDescriptionTextStyle,
  type BoardCanvasBackgroundId,
} from '../journal/journalTypes';
import {
  edgesBlockingFolderMerge,
  edgesBlockingMixedMerge,
  edgesTouchingCard,
  edgesTouchingEndpoint,
  formatMergeEdgeLines,
  stripEdgesTouchingCard,
  stripEdgesTouchingEndpoint,
} from '../journal/boardFolderMerge';
import {
  boardEdgePairKey,
  boardEdgesAreDuplicate,
  defaultEdgeKind,
  edgeTouchesEndpoint,
  normalizeBoardEdgeEndpoints,
} from '../journal/journalBoardEdge';
import { normalizeHexColorLoose } from '../journal/hexColor';
import { pickStickyImageEmbed } from '../journal/journalImagePicker';
import { deleteJournalImageFile } from '../journal/journalImageStorage';
import { pickJournalBoardDocument } from '../journal/journalDocumentPicker';
import {
  copyJournalDocumentFile,
  createEmptyJournalPdfDocument,
  createEmptyJournalWordDocument,
  deleteJournalDocumentFile,
} from '../journal/journalDocumentStorage';
import { pickJournalBackupFile, parseJournalBackupString, shareJournalJsonFile } from '../journal/journalBackup';
import { applyEraserToPenStrokes } from '../journal/boardDrawingErase';
import { duplicateBoardCard, duplicateBoardXYChart, duplicateJournalNote } from '../journal/journalDuplicate';
import {
  BOARD_XY_DEFAULT_SERIES_COLORS,
  formatBoardXYChartSeriesForEditor,
  getBoardXYChartSeries,
  parseBoardXYPointsText,
} from '../journal/boardXYChart';
import {
  boardCandlesToText,
  DEFAULT_BOARD_CANDLES_TEXT,
  defaultPieSegments,
  getBoardChartKind,
  getBoardCandles,
  getBoardPieSegments,
  parseBoardCandlesText,
  placeholderBoardLineCompat,
} from '../journal/boardChart';
import ViewShot from 'react-native-view-shot';
import { BoardChartView } from '../components/journal/BoardChartView';
import { JournalReminderScheduleBlock } from '../components/journal/JournalReminderScheduleBlock';
import { BoardPinAndBellCorner } from '../components/journal/BoardPinAndBellCorner';
import { PinStampAnimation } from '../components/journal/PinStampAnimation';
import {
  buildReminderPayload,
  formatEventScheduleLine,
  formatNoteReminderLine,
  reminderDraftFromNote,
  type ReminderScheduleDraft,
} from '../journal/journalReminderUtils';
import { StickyBodyTextColorRingModal } from '../components/journal/StickyBodyTextColorRingModal';
import { StickyHoldTraceOverlay } from '../components/journal/StickyHoldTraceOverlay';
import { normalizeHexColor, XYChartLineColorWheel } from '../components/journal/XYChartLineColorWheel';
import {
  buildInitialNoteListLayout,
  buildNoteListRows,
  buildNotesDraggableRowsVisibleOnly,
  canonicalFolderBlockNotesFirst,
  filterNotesByQuery,
  insertEmptyNoteListFolderInLayout,
  moveNoteIntoNoteListFolder,
  moveNoteOutOfNoteListFolder,
  noteIdsInNoteListFolder,
  noteParentFolderIdsFromLayout,
  noteListLayoutFromVisibleDrag,
  reconcileNoteListLayout,
  removeFolderFromLayout,
  reorderNoteListFolderBlocksByPinned,
  reorderRootZoneNotesByPinned,
  resolveNoteListFolderDropHover,
  stripNoteListDraggableSections,
  withNoteListSectionHeaders,
  type NoteListRow,
  type NotesDraggableRow,
} from '../journal/journalNotesList';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { consumeJournalOpenTabPreference, loadJournal, saveJournal } from '../journal/journalStorage';
import { ensureJournalNotificationPermission, syncJournalEventNotifications } from '../journal/journalNotifications';
import { takePendingBoardCard, takePendingJournalNote } from '../journal/pendingJournal';
import {
  type CanvasFolderKind,
  type ExtractFolderItemResult,
  extractFolderItemToBoard,
  findBoardCanvasMergeHoverBestTargetForRect,
  findBoardCardMergeHoverBestTargetIdForRect,
  findFirstCanvasMergeTargetForRect,
  findFirstCardMergeTargetForRect,
  flattenFolderItems,
  FOLDER_EXPANDED_DROP_H,
  findMergeHoverTargetId,
  insertBoardCardIntoFolder,
  isPointOutsideFolderCombined,
  mergeCanvasIntoFolder,
  mergePairIntoBoardFolder,
  mergeTwoBoardCards,
  shouldMergeOnDrop,
  ungroupFolder,
  wrapBoardTableAsFolderPseudocard,
  wrapMathBlockAsFolderPseudocard,
  wrapXyChartAsFolderPseudocard,
} from '../journal/journalBoardFolder';
import { JournalStickyEmbed } from '../components/journal/JournalStickyEmbed';
import {
  BOARD_TABLE_MAX_DIM,
  NOTE_TABLE_MAX_DIM,
  STICKY_MODAL_TABLE_MAX_DIM,
  clampBoardTableDims,
  clampNoteTableDims,
  clampStickyModalTableDims,
  createEmptyTableSnapshot,
  patchTableCell,
  patchTableHeader,
  resizeTableSnapshot,
} from '../journal/tableEmbed';
import { androidFlatListPerf, androidFlatListWindowPerf } from '../utils/androidPerf';
import { formatJournalItemCreatedAt } from '../utils/format';
import { defaultProbabilitySnapshot, getProbabilityPreset, previewLineForProbability } from '../utils/probabilityBoardFormulas';
import { approximatePagesFromChars, computePlainTextStats, russianWordsLabel } from '../journal/plainTextStats';
import { flattenMarketPresets, MARKET_TAB_LABEL, type FlatMarketInstrument } from '../constants/marketPresets';
import { createStickyChartEmbedFromMarket, createStickyOrderBookEmbedFromMarket } from '../journal/stickyEmbedFromMarket';
import { shareStickyAsPdf, shareStickyAsWord } from '../journal/stickyExport';
import {
  appendEmbedPayload,
  cardWithStickyEmbeds,
  cloneStickyEmbedItems,
  ensureStableStickyEmbeds,
  getCardEmbeds,
  getNoteEmbeds,
  newStickyEmbedId,
  removeEmbedById,
  updateCardEmbedPayload,
} from '../journal/stickyEmbedsUtils';
import { BoardMathBlockView } from '../components/journal/BoardMathBlockView';
import { BoardTableBlockView } from '../components/journal/BoardTableBlockView';
import {
  BoardWidgetNewsPanel,
  BoardWidgetWeatherPanel,
  geocodeWeatherCity,
} from '../components/journal/BoardWidgetBoardOverlays';
import { BoardWidgetPickerModal, BOARD_WIDGET_PICKER_OPTIONS } from '../components/journal/BoardWidgetPickerModal';
import { BoardWidgetView } from '../components/journal/BoardWidgetView';
import { armBoardWidgetInstrumentPick } from '../journal/boardWidgetInstrumentPick';
import { BoardItemHintsProvider, useBoardItemHintsVisible } from '../context/BoardItemHintsContext';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';

type JournalScreenNav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

const NotesAnimatedFlatList = Reanimated.createAnimatedComponent(FlatList<NoteListRow>);

type BoardMergeHoverTarget =
  | { kind: 'card'; id: string }
  | { kind: 'xyChart'; id: string }
  | { kind: 'mathBlock'; id: string }
  | { kind: 'boardTable'; id: string };

/** Объекты в модалке «Доска» + подсветка на холсте (виджеты не участвуют в рёбрах). */
type BoardEditObjectKind = BoardEdgeEndpointKind | 'boardWidget';

/** Стандартный размер рабочей доски (одна текстурированная область, без «ломаной» сетки). */
const BOARD_WORK_W = 1200;
const BOARD_WORK_H = 960;
/** Упрощённый режим: меньше холст — меньше перерисовка. */
const BOARD_WORK_W_LITE = 960;
const BOARD_WORK_H_LITE = 720;
const BOARD_CUSTOM_MAX_W = 1800;
const BOARD_CUSTOM_MAX_H = 1600;
/** Минимальная ширина холста, если на доске ещё нет объектов и штрихов. */
const CANVAS_MIN_W = 420;

/** Диапазон скролла, за который сворачивается блок «Новая заметка»; тот же offset для стартового «прижатого» состояния. */
const NOTES_COLLAPSE_SCROLL_RANGE = 120;

/** Высота только кнопки «Новая заметка» (анимируем height по сглаженному прогрессу). */
const NOTES_ADD_BLOCK_EXPANDED_H = 56;

const NOTES_ADD_COLLAPSE_SPRING = { damping: 22, stiffness: 200, mass: 0.45 } as const;

/** Длительность удержания до открытия меню стикера / модалки пустого места (мс). */
const BOARD_HOLD_DURATION_MS = 540;
const BOARD_HOLD_DURATION_MS_LITE = 420;
/** Зона у края вьюпорта холста: панорамирование вместо «выезда» стикера под кнопки. */
const BOARD_EDGE_AUTOSCROLL_PX = 52;
/** Чуть меньший шаг — меньше рывков у края холста. */
const BOARD_EDGE_PAN_STEP = 6;

const BOARD_ZOOM_MAX = 3.35;
/** В облегчённом режиме — меньше масштабирование, проще кадры. */
const BOARD_ZOOM_MAX_LITE = 2.05;
const BOARD_ZOOM_SPRING_CFG = { damping: 20, stiffness: 210, mass: 0.84 } as const;
/** Вертикальный шаг между чипами справа (высота чипа ~44 + зазор). */
const BOARD_RIGHT_CHIP_GAP = 52;
const BOARD_DRAW_COLOR_PRESETS = ['#2563eb', '#dc2626', '#16a34a', '#ca8a04', '#9333ea', '#0f172a'] as const;
const BOARD_DRAW_TOOLBAR_SLIDE_PX = 200;
const BOARD_DRAW_PANEL_W_MIN = 200;
const BOARD_DRAW_PANEL_W_DEFAULT = 320;
const BOARD_DRAW_FAB_LONG_PRESS_MS = 620;
/** Запас вокруг штрихов — без огромных «пустых полей» вне текстуры. */
const BOARD_DRAW_BOUNDS_EXTRA = 64;

/** Удерживать левый верхний угол объекта внутри базовой рабочей зоны доски. */
function clampBoardItemToWorkZone(x: number, y: number, w: number, h: number, workW: number, workH: number) {
  const maxX = Math.max(0, workW - w);
  const maxY = Math.max(0, workH - h);
  return { x: Math.max(0, Math.min(x, maxX)), y: Math.max(0, Math.min(y, maxY)) };
}

function workZoneSizeForBoardRecord(b: BoardRecord, simplified: boolean) {
  return {
    w: simplified ? BOARD_WORK_W_LITE : (b.baseWidth ?? BOARD_WORK_W),
    h: simplified ? BOARD_WORK_H_LITE : (b.baseHeight ?? BOARD_WORK_H),
  };
}
/** Панорама: «резина» у края и пружина к границе (чуть мягче). */
const BOARD_PAN_RUBBER = 0.44;
/** Нормализация «натяжения» за край документа → интенсивность синего свечения (px). */
const BOARD_EDGE_GLOW_STRESS_PX = 52;
const BOARD_EDGE_SPRING = { damping: 22, stiffness: 280, mass: 0.72 } as const;
const BOARD_ZOOM_STEP = 1.14;

/** Мин. масштаб: вся доска помещается во вьюпорт (дальше отдалять нельзя). */
function boardMinFitScale(canvasW: number, canvasH: number, vpW: number, vpH: number): number {
  'worklet';
  if (canvasW < 1 || canvasH < 1 || vpW < 16 || vpH < 16) return 1;
  return Math.min(vpW / canvasW, vpH / canvasH);
}

/** Нижняя граница зума: не меньше «вписать доску», не больше 1 (не увеличивать холст при «отдалении»). */
function boardScaleFloor(canvasW: number, canvasH: number, vpW: number, vpH: number): number {
  'worklet';
  return Math.min(1, boardMinFitScale(canvasW, canvasH, vpW, vpH));
}

/**
 * Worklet: границы панорамы. Если доска меньше вьюпорта — центр холста (и текстуры) совпадает с центром экрана.
 * Если больше — панорамирование вдоль краёв.
 */
function boardPanHardClamp(
  tx: number,
  ty: number,
  scale: number,
  canvasW: number,
  canvasH: number,
  vpW: number,
  vpH: number
) {
  'worklet';
  if (vpW < 16 || vpH < 16) return { tx, ty };
  const sw = canvasW * scale;
  const sh = canvasH * scale;
  let minTx: number;
  let maxTx: number;
  if (sw > vpW) {
    minTx = vpW - sw;
    maxTx = 0;
  } else {
    const cx = (vpW - sw) / 2;
    minTx = cx;
    maxTx = cx;
  }
  let minTy: number;
  let maxTy: number;
  if (sh > vpH) {
    minTy = vpH - sh;
    maxTy = 0;
  } else {
    const cy = (vpH - sh) / 2;
    minTy = cy;
    maxTy = cy;
  }
  return {
    tx: Math.max(minTx, Math.min(maxTx, tx)),
    ty: Math.max(minTy, Math.min(maxTy, ty)),
  };
}

/** Worklet: резина у края. */
function boardPanApplyRubber(
  tx: number,
  ty: number,
  scale: number,
  canvasW: number,
  canvasH: number,
  vpW: number,
  vpH: number,
  rubber: number
) {
  'worklet';
  if (vpW < 16 || vpH < 16) return { tx, ty };
  const sw = canvasW * scale;
  const sh = canvasH * scale;
  let minTx: number;
  let maxTx: number;
  if (sw > vpW) {
    minTx = vpW - sw;
    maxTx = 0;
  } else {
    const cx = (vpW - sw) / 2;
    minTx = cx;
    maxTx = cx;
  }
  let minTy: number;
  let maxTy: number;
  if (sh > vpH) {
    minTy = vpH - sh;
    maxTy = 0;
  } else {
    const cy = (vpH - sh) / 2;
    minTy = cy;
    maxTy = cy;
  }
  let nx = tx;
  let ny = ty;
  if (nx < minTx) nx = minTx + (nx - minTx) * rubber;
  else if (nx > maxTx) nx = maxTx + (nx - maxTx) * rubber;
  if (ny < minTy) ny = minTy + (ny - minTy) * rubber;
  else if (ny > maxTy) ny = maxTy + (ny - maxTy) * rubber;
  return { tx: nx, ty: ny };
}

/** Worklet: на сколько пикселей запрошенный pan выходит за жёсткие границы (для edge-glow). */
function boardPanEdgeStress(
  tx: number,
  ty: number,
  scale: number,
  canvasW: number,
  canvasH: number,
  vpW: number,
  vpH: number
) {
  'worklet';
  if (vpW < 16 || vpH < 16) return { left: 0, right: 0, top: 0, bottom: 0 };
  const sw = canvasW * scale;
  const sh = canvasH * scale;
  let minTx: number;
  let maxTx: number;
  if (sw > vpW) {
    minTx = vpW - sw;
    maxTx = 0;
  } else {
    const cx = (vpW - sw) / 2;
    minTx = cx;
    maxTx = cx;
  }
  let minTy: number;
  let maxTy: number;
  if (sh > vpH) {
    minTy = vpH - sh;
    maxTy = 0;
  } else {
    const cy = (vpH - sh) / 2;
    minTy = cy;
    maxTy = cy;
  }
  return {
    left: Math.max(0, minTx - tx),
    right: Math.max(0, tx - maxTx),
    top: Math.max(0, minTy - ty),
    bottom: Math.max(0, ty - maxTy),
  };
}

function clampBoardDrawingPanelPos(
  x: number,
  y: number,
  panelW: number,
  panelH: number,
  winW: number,
  winH: number,
  safeTop: number,
  safeBottom: number
): { x: number; y: number } {
  const m = 6;
  const maxX = Math.max(m, winW - panelW - m);
  const maxY = Math.max(safeTop + m, winH - panelH - safeBottom - m);
  return {
    x: Math.max(m, Math.min(maxX, x)),
    y: Math.max(safeTop + m, Math.min(maxY, y)),
  };
}

/** Край вьюпорта холста (экранные координаты) — для автопрокрутки при перетаскивании стикера. */
type BoardViewportScreenRect = {
  pageX: number;
  pageY: number;
  width: number;
  height: number;
};

type BoardZoomCanvasHandle = {
  reset: () => void;
  /** Сдвиг холста в экранных пикселях (как при панорамировании пустого места). */
  nudgePan: (dx: number, dy: number) => void;
  getScale: () => number;
  /** Текущий pan/zoom в координатах вьюпорта (для перевода pageX/pageY в координаты холста). */
  getPanZoom: () => { tx: number; ty: number; scale: number };
  zoomIn: () => void;
  zoomOut: () => void;
  /** Центрировать вьюпорт на прямоугольнике в координатах холста (доски). */
  focusOnCanvasRect: (rect: { x: number; y: number; w: number; h: number }) => void;
};

const BOARD_OVERSCROLL_BAND = 72;
const BOARD_OVERSCROLL_BAND_WAVE = 78;
const BOARD_OVERSCROLL_SIDE = 56;

const TAU = Math.PI * 2;

function boardOverscrollTopWavePath(
  width: number,
  band: number,
  amp: number,
  waveCount: number,
  phase: number
): string {
  const n = Math.max(24, Math.ceil(width / 10));
  const yInner = (x: number) =>
    band - amp * 0.5 * (1 + Math.sin((TAU * waveCount * x) / width + phase));
  let d = `M 0 0 L ${width} 0 L ${width} ${yInner(width).toFixed(2)}`;
  for (let i = n - 1; i >= 0; i--) {
    const x = (width * i) / n;
    d += ` L ${x.toFixed(2)} ${yInner(x).toFixed(2)}`;
  }
  d += ' Z';
  return d;
}

function boardOverscrollBottomWavePath(
  width: number,
  band: number,
  amp: number,
  waveCount: number,
  phase: number
): string {
  const n = Math.max(24, Math.ceil(width / 10));
  const yInner = (x: number) => amp * 0.5 * (1 + Math.sin((TAU * waveCount * x) / width + phase));
  let d = `M 0 ${band} L ${width} ${band} L ${width} ${yInner(width).toFixed(2)}`;
  for (let i = n - 1; i >= 0; i--) {
    const x = (width * i) / n;
    d += ` L ${x.toFixed(2)} ${yInner(x).toFixed(2)}`;
  }
  d += ' Z';
  return d;
}

function boardOverscrollLeftWavePath(
  sw: number,
  sh: number,
  amp: number,
  waveCount: number,
  phase: number
): string {
  const n = Math.max(24, Math.ceil(sh / 10));
  const xInner = (y: number) => sw - amp * 0.5 * (1 + Math.sin((TAU * waveCount * y) / sh + phase));
  let d = `M 0 0 L 0 ${sh} L ${xInner(sh).toFixed(2)} ${sh}`;
  for (let i = n - 1; i >= 0; i--) {
    const y = (sh * i) / n;
    d += ` L ${xInner(y).toFixed(2)} ${y.toFixed(2)}`;
  }
  d += ' Z';
  return d;
}

function boardOverscrollRightWavePath(
  sw: number,
  sh: number,
  amp: number,
  waveCount: number,
  phase: number
): string {
  const n = Math.max(24, Math.ceil(sh / 10));
  const xInner = (y: number) => amp * 0.5 * (1 + Math.sin((TAU * waveCount * y) / sh + phase));
  let d = `M ${sw} 0 L ${sw} ${sh} L ${xInner(sh).toFixed(2)} ${sh}`;
  for (let i = n - 1; i >= 0; i--) {
    const y = (sh * i) / n;
    d += ` L ${xInner(y).toFixed(2)} ${y.toFixed(2)}`;
  }
  d += ' Z';
  return d;
}

/** Свечение у краёв вьюпорта при упоре в границу документа; в Soft UI — волны цвета акцента темы. */
function BoardViewportOverscrollGlow({
  w,
  h,
  gradIdPrefix,
  edgeL,
  edgeR,
  edgeT,
  edgeB,
  accentColor,
  waveEdges,
}: {
  w: number;
  h: number;
  gradIdPrefix: string;
  edgeL: SharedValue<number>;
  edgeR: SharedValue<number>;
  edgeT: SharedValue<number>;
  edgeB: SharedValue<number>;
  accentColor: string;
  waveEdges: boolean;
}) {
  const topStyle = useAnimatedStyle(() => ({ opacity: edgeT.value * (waveEdges ? 0.88 : 0.92) }));
  const bottomStyle = useAnimatedStyle(() => ({ opacity: edgeB.value * (waveEdges ? 0.88 : 0.92) }));
  const leftStyle = useAnimatedStyle(() => ({ opacity: edgeL.value * (waveEdges ? 0.88 : 0.92) }));
  const rightStyle = useAnimatedStyle(() => ({ opacity: edgeR.value * (waveEdges ? 0.88 : 0.92) }));
  const gt = `${gradIdPrefix}-t`;
  const gb = `${gradIdPrefix}-b`;
  const gl = `${gradIdPrefix}-l`;
  const gr = `${gradIdPrefix}-r`;
  const sideW = BOARD_OVERSCROLL_SIDE;
  const bandTB = waveEdges ? BOARD_OVERSCROLL_BAND_WAVE : BOARD_OVERSCROLL_BAND;
  const waveAmpTB = waveEdges ? 7 : 0;
  const waveAmpLR = waveEdges ? 5.5 : 0;
  const waveCyclesW = w >= 420 ? 2.5 : 2;
  const waveCyclesH = h >= 520 ? 2.5 : 2;
  const topD = useMemo(
    () => boardOverscrollTopWavePath(w, bandTB, waveAmpTB, waveCyclesW, 0),
    [w, bandTB, waveAmpTB, waveCyclesW, waveEdges]
  );
  const bottomD = useMemo(
    () => boardOverscrollBottomWavePath(w, bandTB, waveAmpTB, waveCyclesW, Math.PI * 0.85),
    [w, bandTB, waveAmpTB, waveCyclesW, waveEdges]
  );
  const leftD = useMemo(
    () => boardOverscrollLeftWavePath(sideW, h, waveAmpLR, waveCyclesH, Math.PI * 0.42),
    [h, waveAmpLR, waveCyclesH, waveEdges]
  );
  const rightD = useMemo(
    () => boardOverscrollRightWavePath(sideW, h, waveAmpLR, waveCyclesH, Math.PI * 1.33),
    [h, waveAmpLR, waveCyclesH, waveEdges]
  );
  const edgeOpacity = waveEdges ? '0.5' : '0.55';
  if (w < 8 || h < 8) return null;
  return (
    <View style={[StyleSheet.absoluteFillObject, { zIndex: 130 }]} pointerEvents="none">
      <Reanimated.View style={[{ position: 'absolute', top: 0, left: 0, width: w, height: bandTB }, topStyle]}>
        <Svg width={w} height={bandTB}>
          <Defs>
            <LinearGradient id={gt} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={accentColor} stopOpacity={edgeOpacity} />
              <Stop offset="0.55" stopColor={accentColor} stopOpacity={waveEdges ? '0.22' : '0.12'} />
              <Stop offset="1" stopColor={accentColor} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          {waveEdges ? (
            <Path d={topD} fill={`url(#${gt})`} />
          ) : (
            <Rect x={0} y={0} width={w} height={bandTB} fill={`url(#${gt})`} />
          )}
        </Svg>
      </Reanimated.View>
      <Reanimated.View style={[{ position: 'absolute', bottom: 0, left: 0, width: w, height: bandTB }, bottomStyle]}>
        <Svg width={w} height={bandTB}>
          <Defs>
            <LinearGradient id={gb} x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor={accentColor} stopOpacity={edgeOpacity} />
              <Stop offset="0.55" stopColor={accentColor} stopOpacity={waveEdges ? '0.22' : '0.12'} />
              <Stop offset="1" stopColor={accentColor} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          {waveEdges ? (
            <Path d={bottomD} fill={`url(#${gb})`} />
          ) : (
            <Rect x={0} y={0} width={w} height={bandTB} fill={`url(#${gb})`} />
          )}
        </Svg>
      </Reanimated.View>
      <Reanimated.View style={[{ position: 'absolute', top: 0, left: 0, width: sideW, height: h }, leftStyle]}>
        <Svg width={sideW} height={h}>
          <Defs>
            <LinearGradient id={gl} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={accentColor} stopOpacity={edgeOpacity} />
              <Stop offset="0.55" stopColor={accentColor} stopOpacity={waveEdges ? '0.22' : '0.12'} />
              <Stop offset="1" stopColor={accentColor} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          {waveEdges ? (
            <Path d={leftD} fill={`url(#${gl})`} />
          ) : (
            <Rect x={0} y={0} width={sideW} height={h} fill={`url(#${gl})`} />
          )}
        </Svg>
      </Reanimated.View>
      <Reanimated.View style={[{ position: 'absolute', top: 0, right: 0, width: sideW, height: h }, rightStyle]}>
        <Svg width={sideW} height={h}>
          <Defs>
            <LinearGradient id={gr} x1="1" y1="0" x2="0" y2="0">
              <Stop offset="0" stopColor={accentColor} stopOpacity={edgeOpacity} />
              <Stop offset="0.55" stopColor={accentColor} stopOpacity={waveEdges ? '0.22' : '0.12'} />
              <Stop offset="1" stopColor={accentColor} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          {waveEdges ? (
            <Path d={rightD} fill={`url(#${gr})`} />
          ) : (
            <Rect x={0} y={0} width={sideW} height={h} fill={`url(#${gr})`} />
          )}
        </Svg>
      </Reanimated.View>
    </View>
  );
}

type BoardZoomableCanvasProps = {
  canvasW: number;
  canvasH: number;
  /** Облегчённый режим: ниже максимальный зум. */
  lite?: boolean;
  /** Тот же цвет, что у холста: при отдалении заполняет весь вьюпорт, иначе вокруг масштабированного холста виден чужой фон. */
  viewportBackgroundColor: string;
  /**
   * Та же текстура, что на холсте — рисуется на весь вьюпорт под доской, чтобы при letterbox не было «пустых» полос без сетки.
   */
  viewportTexture?: { pattern: BoardCanvasTexturePattern; isDark: boolean } | null;
  scrollLocked: boolean;
  /** Режим рисования: одним пальцем — только кисть; щипок и перенос доски — двумя пальцами. */
  boardDrawingMode?: boolean;
  /** ref на трансформированный холст (для перевода касаний в координаты рисунка при pan/zoom). */
  boardTransformRef?: React.RefObject<View | null>;
  /** Слой поверх вьюпорта (напр. касания рисования на весь экран холста). */
  drawingViewportOverlay?: React.ReactNode;
  children: React.ReactNode;
  /** Касание по области вьюпорта вне/вокруг холста (напр. при отдалении) — тот же сценарий, что по пустому холсту. */
  onViewportEmptyPressIn?: (e: GestureResponderEvent) => void;
  onViewportEmptyPressOut?: () => void;
  onViewportScreenRect?: (r: BoardViewportScreenRect) => void;
  style?: ViewStyle;
  /** Цвет краевого свечения при упоре в границу доски (в Soft UI — обычно `colors.blue`). */
  overscrollAccentColor?: string;
  /** Мягкие «волны» по краю вместо прямой полосы (включать в Soft UI). */
  overscrollWaveEdges?: boolean;
};

const BoardZoomableCanvas = forwardRef<BoardZoomCanvasHandle, BoardZoomableCanvasProps>(
  function BoardZoomableCanvas(
    {
      canvasW,
      canvasH,
      lite = false,
      viewportBackgroundColor,
      viewportTexture = null,
      scrollLocked,
      boardDrawingMode = false,
      boardTransformRef,
      drawingViewportOverlay,
      children,
      onViewportEmptyPressIn,
      onViewportEmptyPressOut,
      onViewportScreenRect,
      style,
      overscrollAccentColor = '#2563eb',
      overscrollWaveEdges = false,
    },
    ref
  ) {
    const viewportRef = useRef<View>(null);
    const [viewportLayoutPx, setViewportLayoutPx] = useState({ w: 0, h: 0 });
    const edgeGlowGradPrefix = useId().replace(/:/g, '');
    const vpW = useSharedValue(0);
    const vpH = useSharedValue(0);
    const scale = useSharedValue(1);
    const savedScale = useSharedValue(1);
    const tx = useSharedValue(0);
    const ty = useSharedValue(0);
    const savedTx = useSharedValue(0);
    const savedTy = useSharedValue(0);
    const hasInitCamera = useSharedValue(0);
    const edgeGlowL = useSharedValue(0);
    const edgeGlowR = useSharedValue(0);
    const edgeGlowT = useSharedValue(0);
    const edgeGlowB = useSharedValue(0);
    const edgeShakeX = useSharedValue(0);

    const viewportShakeStyle = useAnimatedStyle(() => ({
      transform: [{ translateX: edgeShakeX.value }],
    }));

    const emitEdgeReleaseFeedback = useCallback(
      (gl: number, gr: number, gt: number, gb: number) => {
        const m = Math.max(gl, gr, gt, gb);
        if (m < 0.36) return;
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        runOnUI(() => {
          'worklet';
          edgeShakeX.value = withSequence(
            withTiming(-5, { duration: 42 }),
            withTiming(5, { duration: 48 }),
            withTiming(0, { duration: 88 })
          );
        })();
      },
      [edgeShakeX]
    );

    const resetZoom = useCallback(() => {
      runOnUI((cw: number, ch: number) => {
        'worklet';
        const minS = boardScaleFloor(cw, ch, vpW.value, vpH.value);
        scale.value = withSpring(minS, BOARD_ZOOM_SPRING_CFG);
        /** Как при первом показе доски: якорь (0,0), а не текущий сдвиг — иначе «сброс» почти ничего не меняет. */
        const s = boardPanHardClamp(0, 0, minS, cw, ch, vpW.value, vpH.value);
        tx.value = withSpring(s.tx, BOARD_ZOOM_SPRING_CFG);
        ty.value = withSpring(s.ty, BOARD_ZOOM_SPRING_CFG);
      })(canvasW, canvasH);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }, [scale, tx, ty, canvasW, canvasH, vpW, vpH]);

    const reportViewport = useCallback(() => {
      viewportRef.current?.measureInWindow((x, y, w, h) => {
        onViewportScreenRect?.({ pageX: x, pageY: y, width: w, height: h });
      });
    }, [onViewportScreenRect]);

    const onViewportLayout = useCallback(
      (e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout;
        setViewportLayoutPx({ w: width, h: height });
        vpW.value = width;
        vpH.value = height;
        reportViewport();
        runOnUI((cw: number, ch: number, w0: number, h0: number) => {
          'worklet';
          if (w0 < 16 || h0 < 16) return;
          const minS = boardScaleFloor(cw, ch, w0, h0);
          if (scale.value < minS) scale.value = minS;
          if (hasInitCamera.value === 0) {
            scale.value = minS;
            const s = boardPanHardClamp(0, 0, minS, cw, ch, w0, h0);
            tx.value = s.tx;
            ty.value = s.ty;
            hasInitCamera.value = 1;
          } else {
            const s = boardPanHardClamp(tx.value, ty.value, scale.value, cw, ch, w0, h0);
            tx.value = s.tx;
            ty.value = s.ty;
          }
        })(canvasW, canvasH, width, height);
      },
      [reportViewport, vpW, vpH, canvasW, canvasH, hasInitCamera, scale, tx, ty]
    );

    useEffect(() => {
      const id = requestAnimationFrame(reportViewport);
      return () => cancelAnimationFrame(id);
    }, [canvasW, canvasH, reportViewport]);

    useImperativeHandle(
      ref,
      () => ({
        reset: resetZoom,
        nudgePan: (dx: number, dy: number) => {
          const cw = canvasW;
          const ch = canvasH;
          runOnUI((ndx: number, ndy: number, cw0: number, ch0: number) => {
            'worklet';
            tx.value += ndx;
            ty.value += ndy;
            const s = boardPanHardClamp(
              tx.value,
              ty.value,
              scale.value,
              cw0,
              ch0,
              vpW.value,
              vpH.value
            );
            tx.value = s.tx;
            ty.value = s.ty;
          })(dx, dy, cw, ch);
        },
        getScale: () => scale.value,
        getPanZoom: () => ({ tx: tx.value, ty: ty.value, scale: scale.value }),
        zoomIn: () => {
          runOnUI((cw: number, ch: number, lite0: boolean) => {
            'worklet';
            const zMaxW = lite0 ? BOARD_ZOOM_MAX_LITE : BOARD_ZOOM_MAX;
            const minS = boardScaleFloor(cw, ch, vpW.value, vpH.value);
            const nextS = Math.min(zMaxW, Math.max(minS, scale.value * BOARD_ZOOM_STEP));
            scale.value = withSpring(nextS, BOARD_ZOOM_SPRING_CFG);
            const s = boardPanHardClamp(tx.value, ty.value, nextS, cw, ch, vpW.value, vpH.value);
            tx.value = withSpring(s.tx, BOARD_ZOOM_SPRING_CFG);
            ty.value = withSpring(s.ty, BOARD_ZOOM_SPRING_CFG);
          })(canvasW, canvasH, lite);
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        },
        zoomOut: () => {
          runOnUI((cw: number, ch: number, lite0: boolean) => {
            'worklet';
            const zMax = lite0 ? BOARD_ZOOM_MAX_LITE : BOARD_ZOOM_MAX;
            const minS = boardScaleFloor(cw, ch, vpW.value, vpH.value);
            const nextS = Math.min(zMax, Math.max(minS, scale.value / BOARD_ZOOM_STEP));
            scale.value = withSpring(nextS, BOARD_ZOOM_SPRING_CFG);
            const s = boardPanHardClamp(tx.value, ty.value, nextS, cw, ch, vpW.value, vpH.value);
            tx.value = withSpring(s.tx, BOARD_ZOOM_SPRING_CFG);
            ty.value = withSpring(s.ty, BOARD_ZOOM_SPRING_CFG);
          })(canvasW, canvasH, lite);
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        },
        focusOnCanvasRect: (rect: { x: number; y: number; w: number; h: number }) => {
          runOnUI(
            (rx: number, ry: number, rw: number, rh: number, cw0: number, ch0: number, lite0: boolean) => {
              'worklet';
              const vpWv = vpW.value;
              const vpHv = vpH.value;
              if (vpWv < 16 || vpHv < 16) return;
              const zMax = lite0 ? BOARD_ZOOM_MAX_LITE : BOARD_ZOOM_MAX;
              const minS = boardScaleFloor(cw0, ch0, vpWv, vpHv);
              const padding = 72;
              const rwSafe = Math.max(rw, 56);
              const rhSafe = Math.max(rh, 44);
              const fitRaw = Math.min(
                vpWv / (rwSafe + padding * 2),
                vpHv / (rhSafe + padding * 2)
              );
              const nextS = Math.min(zMax, Math.max(minS, fitRaw));
              scale.value = withSpring(nextS, BOARD_ZOOM_SPRING_CFG);
              const cx = rx + rw * 0.5;
              const cy = ry + rh * 0.5;
              const ntx = vpWv * 0.5 - cx * nextS;
              const nty = vpHv * 0.5 - cy * nextS;
              const clamped = boardPanHardClamp(ntx, nty, nextS, cw0, ch0, vpWv, vpHv);
              tx.value = withSpring(clamped.tx, BOARD_ZOOM_SPRING_CFG);
              ty.value = withSpring(clamped.ty, BOARD_ZOOM_SPRING_CFG);
            }
          )(rect.x, rect.y, rect.w, rect.h, canvasW, canvasH, lite);
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        },
      }),
      [resetZoom, tx, ty, scale, lite, canvasW, canvasH, vpW, vpH]
    );

    useEffect(() => {
      runOnUI((cw: number, ch: number) => {
        'worklet';
        const minS = boardScaleFloor(cw, ch, vpW.value, vpH.value);
        if (scale.value < minS) scale.value = minS;
        const s = boardPanHardClamp(tx.value, ty.value, scale.value, cw, ch, vpW.value, vpH.value);
        tx.value = s.tx;
        ty.value = s.ty;
      })(canvasW, canvasH);
    }, [canvasW, canvasH]);

    const pinchGesture = useMemo(
      () =>
        Gesture.Pinch()
          .enabled(!scrollLocked)
          .onBegin(() => {
            savedScale.value = scale.value;
            edgeGlowL.value = 0;
            edgeGlowR.value = 0;
            edgeGlowT.value = 0;
            edgeGlowB.value = 0;
          })
          .onUpdate((e) => {
            const zMax = lite ? BOARD_ZOOM_MAX_LITE : BOARD_ZOOM_MAX;
            const next = savedScale.value * e.scale;
            const minS = boardScaleFloor(canvasW, canvasH, vpW.value, vpH.value);
            scale.value = Math.min(zMax, Math.max(minS, next));
            const s = boardPanHardClamp(
              tx.value,
              ty.value,
              scale.value,
              canvasW,
              canvasH,
              vpW.value,
              vpH.value
            );
            tx.value = s.tx;
            ty.value = s.ty;
          })
          .onEnd(() => {
            const s = boardPanHardClamp(
              tx.value,
              ty.value,
              scale.value,
              canvasW,
              canvasH,
              vpW.value,
              vpH.value
            );
            tx.value = withSpring(s.tx, BOARD_EDGE_SPRING);
            ty.value = withSpring(s.ty, BOARD_EDGE_SPRING);
            edgeGlowL.value = withTiming(0, { duration: 180 });
            edgeGlowR.value = withTiming(0, { duration: 180 });
            edgeGlowT.value = withTiming(0, { duration: 180 });
            edgeGlowB.value = withTiming(0, { duration: 180 });
          }),
      [
        lite,
        scrollLocked,
        scale,
        savedScale,
        canvasW,
        canvasH,
        vpW,
        vpH,
        tx,
        ty,
        edgeGlowL,
        edgeGlowR,
        edgeGlowT,
        edgeGlowB,
      ]
    );

    const panGestureOneFinger = useMemo(
      () =>
        Gesture.Pan()
          .enabled(!scrollLocked && !boardDrawingMode)
          .minPointers(1)
          .maxPointers(1)
          .activeOffsetX([-12, 12])
          .activeOffsetY([-12, 12])
          .onBegin(() => {
            savedTx.value = tx.value;
            savedTy.value = ty.value;
          })
          .onUpdate((e) => {
            const nx = savedTx.value + e.translationX;
            const ny = savedTy.value + e.translationY;
            const stress = boardPanEdgeStress(
              nx,
              ny,
              scale.value,
              canvasW,
              canvasH,
              vpW.value,
              vpH.value
            );
            edgeGlowL.value = Math.min(1, stress.left / BOARD_EDGE_GLOW_STRESS_PX);
            edgeGlowR.value = Math.min(1, stress.right / BOARD_EDGE_GLOW_STRESS_PX);
            edgeGlowT.value = Math.min(1, stress.top / BOARD_EDGE_GLOW_STRESS_PX);
            edgeGlowB.value = Math.min(1, stress.bottom / BOARD_EDGE_GLOW_STRESS_PX);
            const r = boardPanApplyRubber(
              nx,
              ny,
              scale.value,
              canvasW,
              canvasH,
              vpW.value,
              vpH.value,
              BOARD_PAN_RUBBER
            );
            tx.value = r.tx;
            ty.value = r.ty;
          })
          .onEnd(() => {
            const gl = edgeGlowL.value;
            const gr = edgeGlowR.value;
            const gt = edgeGlowT.value;
            const gb = edgeGlowB.value;
            edgeGlowL.value = withTiming(0, { duration: 220 });
            edgeGlowR.value = withTiming(0, { duration: 220 });
            edgeGlowT.value = withTiming(0, { duration: 220 });
            edgeGlowB.value = withTiming(0, { duration: 220 });
            runOnJS(emitEdgeReleaseFeedback)(gl, gr, gt, gb);
            const s = boardPanHardClamp(
              tx.value,
              ty.value,
              scale.value,
              canvasW,
              canvasH,
              vpW.value,
              vpH.value
            );
            tx.value = withSpring(s.tx, BOARD_EDGE_SPRING);
            ty.value = withSpring(s.ty, BOARD_EDGE_SPRING);
          }),
      [
        scrollLocked,
        boardDrawingMode,
        savedTx,
        savedTy,
        tx,
        ty,
        canvasW,
        canvasH,
        vpW,
        vpH,
        edgeGlowL,
        edgeGlowR,
        edgeGlowT,
        edgeGlowB,
        emitEdgeReleaseFeedback,
      ]
    );

    const panGestureTwoFinger = useMemo(
      () =>
        Gesture.Pan()
          .enabled(!scrollLocked && boardDrawingMode)
          .minPointers(2)
          .maxPointers(2)
          .averageTouches(true)
          .activeOffsetX([-8, 8])
          .activeOffsetY([-8, 8])
          .onBegin(() => {
            savedTx.value = tx.value;
            savedTy.value = ty.value;
          })
          .onUpdate((e) => {
            const nx = savedTx.value + e.translationX;
            const ny = savedTy.value + e.translationY;
            const stress = boardPanEdgeStress(
              nx,
              ny,
              scale.value,
              canvasW,
              canvasH,
              vpW.value,
              vpH.value
            );
            edgeGlowL.value = Math.min(1, stress.left / BOARD_EDGE_GLOW_STRESS_PX);
            edgeGlowR.value = Math.min(1, stress.right / BOARD_EDGE_GLOW_STRESS_PX);
            edgeGlowT.value = Math.min(1, stress.top / BOARD_EDGE_GLOW_STRESS_PX);
            edgeGlowB.value = Math.min(1, stress.bottom / BOARD_EDGE_GLOW_STRESS_PX);
            const r = boardPanApplyRubber(
              nx,
              ny,
              scale.value,
              canvasW,
              canvasH,
              vpW.value,
              vpH.value,
              BOARD_PAN_RUBBER
            );
            tx.value = r.tx;
            ty.value = r.ty;
          })
          .onEnd(() => {
            const gl = edgeGlowL.value;
            const gr = edgeGlowR.value;
            const gt = edgeGlowT.value;
            const gb = edgeGlowB.value;
            edgeGlowL.value = withTiming(0, { duration: 220 });
            edgeGlowR.value = withTiming(0, { duration: 220 });
            edgeGlowT.value = withTiming(0, { duration: 220 });
            edgeGlowB.value = withTiming(0, { duration: 220 });
            runOnJS(emitEdgeReleaseFeedback)(gl, gr, gt, gb);
            const s = boardPanHardClamp(
              tx.value,
              ty.value,
              scale.value,
              canvasW,
              canvasH,
              vpW.value,
              vpH.value
            );
            tx.value = withSpring(s.tx, BOARD_EDGE_SPRING);
            ty.value = withSpring(s.ty, BOARD_EDGE_SPRING);
          }),
      [
        scrollLocked,
        boardDrawingMode,
        savedTx,
        savedTy,
        tx,
        ty,
        canvasW,
        canvasH,
        vpW,
        vpH,
        edgeGlowL,
        edgeGlowR,
        edgeGlowT,
        edgeGlowB,
        emitEdgeReleaseFeedback,
      ]
    );

    const composed = useMemo(
      () => Gesture.Simultaneous(pinchGesture, panGestureOneFinger, panGestureTwoFinger),
      [pinchGesture, panGestureOneFinger, panGestureTwoFinger]
    );

    /**
     * translate → scale с origin слева сверху: иначе scale по умолчанию от центра ломает
     * совпадение (tx,ty) с левым верхом доски, границы панорамы и pageToCanvas по measureInWindow.
     */
    const boardAnimStyle = useAnimatedStyle(() => ({
      width: canvasW,
      height: canvasH,
      transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
    }));

    return (
      <GestureDetector gesture={composed}>
        <Reanimated.View style={[{ flex: 1, minHeight: 0 }, viewportShakeStyle]}>
          <View
            ref={viewportRef}
            onLayout={onViewportLayout}
            style={[{ flex: 1, minHeight: 0, overflow: 'hidden', backgroundColor: viewportBackgroundColor }, style]}
            collapsable={false}
          >
            {viewportTexture && viewportLayoutPx.w > 0 && viewportLayoutPx.h > 0 ? (
              <View style={[StyleSheet.absoluteFillObject, { zIndex: 0 }]} pointerEvents="none">
                <BoardCanvasTextureOverlay
                  width={viewportLayoutPx.w}
                  height={viewportLayoutPx.h}
                  pattern={viewportTexture.pattern}
                  isDark={viewportTexture.isDark}
                />
              </View>
            ) : null}
            {onViewportEmptyPressIn ? (
              <Pressable
                style={[StyleSheet.absoluteFillObject, { zIndex: 0 }]}
                onPressIn={onViewportEmptyPressIn}
                onPressOut={onViewportEmptyPressOut}
              />
            ) : null}
            <Reanimated.View
              ref={boardTransformRef}
              style={[boardAnimStyle, { zIndex: 1, transformOrigin: [0, 0, 0] }]}
              collapsable={false}
            >
              {children}
            </Reanimated.View>
            <BoardViewportOverscrollGlow
              w={viewportLayoutPx.w}
              h={viewportLayoutPx.h}
              gradIdPrefix={edgeGlowGradPrefix}
              edgeL={edgeGlowL}
              edgeR={edgeGlowR}
              edgeT={edgeGlowT}
              edgeB={edgeGlowB}
              accentColor={overscrollAccentColor}
              waveEdges={overscrollWaveEdges}
            />
            {drawingViewportOverlay ? (
              <View style={[StyleSheet.absoluteFillObject, { zIndex: 200 }]} pointerEvents="box-none">
                {drawingViewportOverlay}
              </View>
            ) : null}
          </View>
        </Reanimated.View>
      </GestureDetector>
    );
  }
);

const STICKY_CORNER_RX = 10;

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clipStickyTitle(t: string, max = 12): string {
  const s = t.trim() || '—';
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function boardEdgeEndpointLabel(
  kind: BoardEdgeEndpointKind | undefined,
  id: string,
  cardById: Map<string, BoardCard>,
  xyChartById: Map<string, BoardXYChart>
): string {
  const k = defaultEdgeKind(kind);
  if (k === 'card') return clipStickyTitle(cardById.get(id)?.title ?? 'Стикер');
  if (k === 'xyChart') return clipStickyTitle(xyChartById.get(id)?.title ?? 'График');
  if (k === 'mathBlock') return 'Формула';
  return 'Таблица';
}

const STICKY_FORMAT_META: Record<StickyContentMode, { title: string; essence: string }> = {
  text: { title: 'Текст', essence: 'Свободное описание под заголовком' },
  numbered: { title: 'Пункты', essence: 'Нумерация 1, 2, 3…' },
  tasks: { title: 'Задачи', essence: 'Чеклист с отметкой «сделано»' },
  document: { title: 'Документ', essence: 'PDF или Word на стикере, просмотр и открытие во внешнем редакторе' },
};

const STICKY_HINTS_STORAGE_KEY = 'journal_sticky_format_hints_dismissed_v1';

function noteBodyDisplayText(note: JournalNote): string {
  const mode = note.contentMode ?? 'text';
  if (mode === 'text') {
    const t = note.body.trim();
    return t || '—';
  }
  const lines = note.lines ?? [];
  if (lines.length === 0) return '—';
  if (mode === 'numbered') {
    return lines.map((l, i) => `${i + 1}. ${l.text.trim() || '…'}`).join('\n');
  }
  return lines.map((l) => `${l.done ? '✓' : '○'} ${l.text.trim() || '…'}`).join('\n');
}

function notePreviewText(note: JournalNote): string {
  const b = noteBodyDisplayText(note);
  if (note.stickyEmbed?.kind === 'table') {
    if (b === '—') return 'Таблица';
    return `${b}\n+ таблица`;
  }
  if (note.stickyEmbed?.kind === 'image') {
    if (b === '—') return 'Фото';
    return `${b}\n+ фото`;
  }
  if (note.stickyEmbed?.kind === 'chart' || note.stickyEmbed?.kind === 'orderbook') {
    if (b === '—') return 'Вложение';
    return `${b}\n+ вложение`;
  }
  if (note.stickyEmbed?.kind === 'probability' && note.stickyEmbed.probability) {
    const line = previewLineForProbability(note.stickyEmbed.probability);
    if (b === '—') return line ? `Вероятности: ${line}` : 'Вероятности';
    return `${b}\n+ вероятности: ${line}`;
  }
  return b;
}

function folderItemPreviewLabel(item: BoardCard): string {
  if (item.folderEmbedKind === 'xyChart') return item.folderXyChart?.title?.trim() || 'График';
  if (item.folderEmbedKind === 'mathBlock') return 'Формулы';
  if (item.folderEmbedKind === 'boardTable') return 'Таблица';
  if ((item.contentMode ?? 'text') === 'document') {
    return item.stickyDocument?.fileName?.trim() || item.title.trim() || 'Документ';
  }
  return item.title.trim() || 'Стикер';
}

function folderItemPreviewColor(item: BoardCard): string {
  if (item.folderEmbedKind === 'xyChart') return '#e3f2fd';
  if (item.folderEmbedKind === 'mathBlock') return item.folderMathBlock?.color ?? '#fff3e0';
  if (item.folderEmbedKind === 'boardTable') return item.folderBoardTable?.color ?? '#e8f5e9';
  return item.color;
}

/** Стикер из заметки; `centerBoardX/Y` — центр карточки в координатах холста. */
function buildBoardCardFromNoteAtPoint(note: JournalNote, centerBoardX: number, centerBoardY: number): BoardCard {
  const embeds = getNoteEmbeds(note);
  const hasEmbed = embeds.length > 0;
  const mode = note.contentMode ?? 'text';
  const w = hasEmbed ? 228 : mode !== 'text' ? 200 : 168;
  const h = hasEmbed ? 196 : mode !== 'text' ? 168 : 140;
  const base: BoardCard = {
    id: newId('c'),
    title: note.title.trim() || 'Заметка',
    description: mode === 'text' ? note.body.trim() : '',
    ...(mode !== 'text' && note.lines
      ? {
          contentMode: mode,
          lines: note.lines.map((l) => ({
            id: l.id,
            text: l.text,
            ...(mode === 'tasks' ? { done: l.done === true } : {}),
          })),
        }
      : {}),
    x: Math.round(centerBoardX - w / 2),
    y: Math.round(centerBoardY - h / 2),
    w,
    h,
    color: note.color || STICKY_PALETTE[0],
    sourceNoteId: note.id,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    ...(note.instrument ? { instrument: note.instrument } : {}),
    ...(note.contextSource ? { contextSource: note.contextSource } : {}),
    ...(note.contextSnapshot ? { contextSnapshot: note.contextSnapshot } : {}),
  };
  if (!embeds.length) return base;
  return cardWithStickyEmbeds(base, cloneStickyEmbedItems(embeds));
}

const NOTE_REMINDER_EVENT_PREFIX = 'ev-note-';

const EMPTY_HOLD_RING_CORE = 76;

/** Кольцо на пустой доске: масштаб и яркость следуют за прогрессом удержания (0→1). */
function EmptyBoardHoldRing({
  anchorX,
  anchorY,
  progress,
  ringColor,
  glowTint,
}: {
  anchorX: number;
  anchorY: number;
  progress: Animated.Value;
  ringColor: string;
  glowTint: string;
}) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: anchorX,
        top: anchorY,
        width: 1,
        height: 1,
        zIndex: 3,
        overflow: 'visible',
      }}
    >
      <View
        style={{
          position: 'absolute',
          left: -EMPTY_HOLD_RING_CORE / 2,
          top: -EMPTY_HOLD_RING_CORE / 2,
          width: EMPTY_HOLD_RING_CORE,
          height: EMPTY_HOLD_RING_CORE,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Animated.View
          style={{
            position: 'absolute',
            width: 54,
            height: 54,
            borderRadius: 27,
            backgroundColor: glowTint,
            opacity: progress.interpolate({
              inputRange: [0, 0.15, 0.55, 0.92, 1],
              outputRange: [0, 0.35, 0.5, 0.28, 0.12],
            }),
            transform: [
              {
                scale: progress.interpolate({
                  inputRange: [0, 0.35, 0.72, 1],
                  outputRange: [0.2, 0.88, 1.35, 2.05],
                }),
              },
            ],
          }}
        />
        <Animated.View
          style={{
            position: 'absolute',
            width: EMPTY_HOLD_RING_CORE,
            height: EMPTY_HOLD_RING_CORE,
            borderRadius: EMPTY_HOLD_RING_CORE / 2,
            borderWidth: 3,
            borderColor: ringColor,
            opacity: progress.interpolate({
              inputRange: [0, 0.08, 0.45, 0.78, 1],
              outputRange: [0, 0.88, 0.72, 0.45, 0.18],
            }),
            transform: [
              {
                scale: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.22, 3.25],
                }),
              },
            ],
          }}
        />
        <Animated.View
          style={{
            position: 'absolute',
            width: EMPTY_HOLD_RING_CORE * 0.72,
            height: EMPTY_HOLD_RING_CORE * 0.72,
            borderRadius: (EMPTY_HOLD_RING_CORE * 0.72) / 2,
            borderWidth: 2,
            borderColor: ringColor,
            opacity: progress.interpolate({
              inputRange: [0, 0.12, 0.55, 1],
              outputRange: [0, 0.55, 0.35, 0],
            }),
            transform: [
              {
                scale: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.35, 2.4],
                }),
              },
            ],
          }}
        />
      </View>
    </View>
  );
}

const FOLDER_ROW_H = 76;

function FolderExpandRow({
  folder,
  child,
  index,
  colors,
  onExtract,
  onEdit,
}: {
  folder: BoardCard;
  child: BoardCard;
  index: number;
  colors: ReturnType<typeof useTheme>['colors'];
  onExtract: (childId: string, boardX: number, boardY: number) => void;
  onEdit: () => void;
}) {
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => setDrag({ x: 0, y: 0 }),
        onPanResponderMove: (_, g) => setDrag({ x: g.dx, y: g.dy }),
        onPanResponderRelease: (_, g) => {
          const nx = folder.x + 12 + g.dx;
          const ny = folder.y + folder.h + 8 + index * FOLDER_ROW_H + 36 + g.dy;
          if (isPointOutsideFolderCombined(nx, ny, folder)) {
            onExtract(child.id, Math.round(nx - 48), Math.round(ny - 24));
          }
          setDrag({ x: 0, y: 0 });
        },
        onPanResponderTerminate: () => setDrag({ x: 0, y: 0 }),
      }),
    [folder, index, child.id, onExtract]
  );
  const title = folderItemPreviewLabel(child);
  return (
    <View style={{ paddingHorizontal: 8, marginTop: index === 0 ? 4 : 0 }}>
      <Animated.View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          transform: [{ translateX: drag.x }, { translateY: drag.y }],
          backgroundColor: folderItemPreviewColor(child),
          borderRadius: 8,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: 'rgba(0,0,0,0.15)',
          paddingVertical: 12,
          paddingHorizontal: 10,
        }}
        {...pan.panHandlers}
      >
        <Ionicons name="reorder-three-outline" size={22} color={colors.muted} style={{ marginRight: 8 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: '#1a1a1a' }} numberOfLines={2}>
            {title}
          </Text>
        </View>
        <Pressable onPress={onEdit} hitSlop={8} accessibilityLabel="Редактировать вложение">
          <Ionicons name="create-outline" size={22} color={colors.blue} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

function FolderExpandOverlay({
  folder,
  colors,
  onExtractChild,
  onEditChild,
}: {
  folder: BoardCard;
  colors: ReturnType<typeof useTheme>['colors'];
  onExtractChild: (childId: string, boardX: number, boardY: number) => void;
  onEditChild: (child: BoardCard) => void;
}) {
  const items = folder.folderItems ?? [];
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: folder.x,
        top: folder.y + folder.h,
        width: folder.w,
        minHeight: FOLDER_EXPANDED_DROP_H,
        zIndex: 280,
        borderLeftWidth: StyleSheet.hairlineWidth,
        borderRightWidth: StyleSheet.hairlineWidth,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderColor: 'rgba(0,0,0,0.12)',
        borderBottomLeftRadius: 12,
        borderBottomRightRadius: 12,
        backgroundColor: 'rgba(252,252,254,0.97)',
        paddingBottom: 8,
      }}
    >
      <Text
        style={{
          paddingHorizontal: 10,
          paddingTop: 8,
          paddingBottom: 4,
          fontSize: 11,
          fontWeight: '700',
          color: colors.muted,
        }}
      >
        Перетащите за пределы рамки, чтобы вынуть на доску.
      </Text>
      {items.map((ch, index) => (
        <FolderExpandRow
          key={ch.id}
          folder={folder}
          child={ch}
          index={index}
          colors={colors}
          onExtract={onExtractChild}
          onEdit={() => onEditChild(ch)}
        />
      ))}
    </View>
  );
}

type BoardCardViewProps = {
  card: BoardCard;
  linkActive: boolean;
  linkSource: { kind: BoardEdgeEndpointKind; id: string } | null;
  colors: ReturnType<typeof useTheme>['colors'];
  holdTraceColor: string;
  /** Ширина холста — чтобы развёрнутый стикер влезал по горизонтали. */
  canvasW: number;
  isReadExpanded: boolean;
  onToggleReadExpand: (card: BoardCard) => void;
  pinAnimation: 'in' | 'out' | null;
  onPinAnimationFinished: () => void;
  onMove: (id: string, x: number, y: number) => void;
  onLinkTap: (kind: BoardEdgeEndpointKind, id: string) => void;
  onDragActive: (active: boolean) => void;
  onOpenActions: (card: BoardCard) => void;
  onToggleTaskLine?: (cardId: string, lineId: string) => void;
  onBoardTableHeaderChange?: (cardId: string, embedId: string, colIndex: number, text: string) => void;
  onBoardTableCellChange?: (cardId: string, embedId: string, rowIndex: number, colIndex: number, text: string) => void;
  onBoardTableReplace?: (cardId: string, embedId: string, table: JournalTableSnapshot) => void;
  onBoardProbabilityPresetChange?: (cardId: string, embedId: string, presetId: string) => void;
  onBoardProbabilityFieldChange?: (cardId: string, embedId: string, key: string, value: string) => void;
  stackZ: number;
  onOpenImagePreview: (uri: string) => void;
  boardZoomRef?: React.RefObject<BoardZoomCanvasHandle | null>;
  boardViewportRef?: React.MutableRefObject<BoardViewportScreenRect | null>;
  /** Смещение при перетаскивании (для линий связи на холсте). null — сброс. */
  onDragOffsetChange?: (payload: BoardEdgeDragOffsetPayload) => void;
  /** Напоминание на весь стикер (не на вложение). */
  hasWholeStickyEventReminder?: boolean;
  /** Ключи напоминаний на вложения: `cardId:embedId` или `cardId:kind` (старые данные). */
  stickyEmbedReminderKeySet?: Set<string>;
  /** Этот стикер сейчас перетаскивают. */
  isDragHighlighted?: boolean;
  /** Облегчённая доска: слабее обводки и тени, масштаб при перетаскивании. */
  boardSimplified?: boolean;
  /** Длительность long-press до меню (мс). */
  holdDurationMs?: number;
  /** Подсветка приёмника при перетаскивании — отпустите для слияния в папку. */
  isMergeHoverTarget?: boolean;
  /** Перетаскиваемый объект попал в зону слияния — показать подсказку. */
  isMergeDragSource?: boolean;
  /** Папка: одиночное касание — открыть/свернуть зону вложений на доске. */
  onFolderOpen?: (card: BoardCard) => void;
  /** Анимация «улетания» в папку — скрыть оригинал, показывается оверлей. */
  mergeFlyHidden?: boolean;
  /** Стикер-документ: открыть полноэкранный просмотр. */
  onOpenStickyDocumentViewer?: (card: BoardCard) => void;
  /** Стикер-документ: запросить выбор PDF или Word (развёрнутый пустой стикер). */
  onRequestStickyDocumentPick?: (card: BoardCard) => void;
};

const STICKY_EXPAND_SPRING = { damping: 18, stiffness: 205, mass: 0.82 } as const;

function BoardCardView({
  card,
  linkActive,
  linkSource,
  colors,
  holdTraceColor,
  canvasW,
  isReadExpanded,
  onToggleReadExpand,
  pinAnimation,
  onPinAnimationFinished,
  onMove,
  onLinkTap,
  onDragActive,
  onOpenActions,
  onToggleTaskLine,
  onBoardTableHeaderChange,
  onBoardTableCellChange,
  onBoardTableReplace,
  onBoardProbabilityPresetChange,
  onBoardProbabilityFieldChange,
  stackZ,
  onOpenImagePreview,
  boardZoomRef,
  boardViewportRef,
  onDragOffsetChange,
  hasWholeStickyEventReminder = false,
  stickyEmbedReminderKeySet,
  isDragHighlighted = false,
  boardSimplified = false,
  holdDurationMs = BOARD_HOLD_DURATION_MS,
  isMergeHoverTarget = false,
  isMergeDragSource = false,
  onFolderOpen,
  mergeFlyHidden = false,
  onOpenStickyDocumentViewer,
  onRequestStickyDocumentPick,
}: BoardCardViewProps) {
  const boardItemHintsVisible = useBoardItemHintsVisible();
  const expandW = useMemo(
    () => Math.min(448, Math.max(276, canvasW - card.x - 28)),
    [canvasW, card.x]
  );
  const expandH = useMemo(() => {
    let base = Math.max(332, Math.min(540, card.h + 252));
    const isDoc = (card.contentMode ?? 'text') === 'document';
    if (isDoc && card.stickyDocument) base = Math.max(base, 448);
    return base;
  }, [card.h, card.contentMode, card.stickyDocument]);

  const [folderBrowseIdx, setFolderBrowseIdx] = useState(0);
  useEffect(() => {
    setFolderBrowseIdx(0);
  }, [card.id, card.folderItems?.length]);

  const expandT = useSharedValue(isReadExpanded ? 1 : 0);
  const cw = useSharedValue(card.w);
  const ch = useSharedValue(card.h);
  const tw = useSharedValue(expandW);
  const th = useSharedValue(expandH);
  /** Фактическое смещение (в т.ч. автопанорама у края) — для линий и слияния. */
  const dragTx = useSharedValue(0);
  const dragTy = useSharedValue(0);
  /** Визуальное смещение с пружиной — плавнее следует за пальцем. */
  const dragVisX = useSharedValue(0);
  const dragVisY = useSharedValue(0);

  useEffect(() => {
    cw.value = card.w;
    ch.value = card.h;
    tw.value = expandW;
    th.value = expandH;
  }, [card.w, card.h, expandW, expandH, cw, ch, tw, th]);

  useEffect(() => {
    expandT.value = withSpring(isReadExpanded ? 1 : 0, STICKY_EXPAND_SPRING);
  }, [isReadExpanded, expandT]);

  const outerAnimatedStyle = useAnimatedStyle(() => {
    const w = interpolate(expandT.value, [0, 1], [cw.value, tw.value]);
    const mh = interpolate(expandT.value, [0, 1], [ch.value, th.value]);
    const mag = Math.abs(dragVisX.value) + Math.abs(dragVisY.value);
    const lift = Math.min(0.042, mag / 420);
    const liteDrag = boardSimplified && isDragHighlighted ? 1.022 : 1;
    return {
      width: w,
      minHeight: mh,
      transform: [
        { translateX: dragVisX.value },
        { translateY: dragVisY.value },
        { scale: (1 + lift) * liteDrag },
      ],
    };
  }, [boardSimplified, isDragHighlighted]);

  const shellGlowStyle = useAnimatedStyle(
    () => ({
      flex: 1,
      shadowColor: '#000',
      shadowOpacity:
        (boardSimplified ? (isDragHighlighted ? 0.1 : 0.08) : isDragHighlighted ? 0.22 : 0.12) +
        expandT.value * (boardSimplified ? 0.06 : 0.16),
      shadowRadius:
        (boardSimplified ? (isDragHighlighted ? 5 : 2) : isDragHighlighted ? 14 : 3) + expandT.value * (boardSimplified ? 4 : 12),
      shadowOffset: {
        width: 0,
        height: (boardSimplified ? (isDragHighlighted ? 2 : 1) : isDragHighlighted ? 6 : 1) + expandT.value * (boardSimplified ? 2 : 5),
      },
      elevation: (boardSimplified ? (isDragHighlighted ? 8 : 4) : isDragHighlighted ? 16 : 5) + expandT.value * (boardSimplified ? 4 : 12),
      transform: [{ scale: 1 + expandT.value * (boardSimplified ? 0.004 : 0.01) }],
    }),
    [boardSimplified, isDragHighlighted]
  );

  const start = useRef({ x: 0, y: 0 });
  const lastGesture = useRef({ dx: 0, dy: 0 });
  const pointerPageStart = useRef({ x: 0, y: 0 });
  /** Суммарный сдвиг в координатах доски от автопанорамы у края (коммит вместе с жестом). */
  const boardEdgeComp = useRef({ x: 0, y: 0 });
  const posRef = useRef({ x: card.x, y: card.y });
  posRef.current = { x: card.x, y: card.y };
  const cardLatestRef = useRef(card);
  cardLatestRef.current = card;
  const moved = useRef(false);
  const holdSucceededRef = useRef(false);
  /** Сброс через «Свернуть», чтобы release PanResponder не лишний раз дергал свёртку. */
  const skipReleaseExpandToggleRef = useRef(false);
  /** Двойной тап — переключить развёрнут/свёрнут. */
  const lastTapExpandMsRef = useRef(0);
  /** Папка: двойной тап — следующее превью по кругу; одиночный открывает зону после задержки. */
  const lastFolderTapMsRef = useRef(0);
  const folderOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Уже свернули развёрнутый стикер жестом перетаскивания в этом касании. */
  const collapsedByDragThisGestureRef = useRef(false);
  const holdProgress = useRef(new Animated.Value(0)).current;
  const holdAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  const cancelHoldAnim = useCallback(() => {
    holdAnimRef.current?.stop();
    holdAnimRef.current = null;
    holdProgress.stopAnimation();
    holdProgress.setValue(0);
  }, [holdProgress]);

  const startHoldAnim = useCallback(() => {
    cancelHoldAnim();
    holdSucceededRef.current = false;
    holdProgress.setValue(0);
    const anim = Animated.timing(holdProgress, {
      toValue: 1,
      duration: holdDurationMs,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    });
    holdAnimRef.current = anim;
    anim.start(({ finished }) => {
      holdAnimRef.current = null;
      if (!finished) return;
      holdSucceededRef.current = true;
      void Haptics.impactAsync(
        boardSimplified ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium
      );
      onOpenActions(cardLatestRef.current);
      holdProgress.setValue(0);
    });
  }, [boardSimplified, cancelHoldAnim, holdDurationMs, holdProgress, onOpenActions]);

  useEffect(() => () => cancelHoldAnim(), [cancelHoldAnim]);

  useEffect(
    () => () => {
      if (folderOpenTimerRef.current) clearTimeout(folderOpenTimerRef.current);
    },
    []
  );

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          const c = cardLatestRef.current;
          const maxW = isReadExpanded ? expandW : c.w;
          const maxH = isReadExpanded ? expandH : c.h;
          return locationX >= 0 && locationY >= 0 && locationX <= maxW && locationY <= maxH;
        },
        onMoveShouldSetPanResponder: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          const c = cardLatestRef.current;
          const maxW = isReadExpanded ? expandW : c.w;
          const maxH = isReadExpanded ? expandH : c.h;
          return locationX >= 0 && locationY >= 0 && locationX <= maxW && locationY <= maxH;
        },
        onPanResponderTerminationRequest: () => isReadExpanded,
        onPanResponderGrant: (evt) => {
          moved.current = false;
          collapsedByDragThisGestureRef.current = false;
          lastGesture.current = { dx: 0, dy: 0 };
          boardEdgeComp.current = { x: 0, y: 0 };
          pointerPageStart.current = { x: evt.nativeEvent.pageX, y: evt.nativeEvent.pageY };
          dragTx.value = 0;
          dragTy.value = 0;
          dragVisX.value = 0;
          dragVisY.value = 0;
          start.current = { ...posRef.current };
          onDragOffsetChange?.(null);
          if (!card.pinned) onDragActive(true);
          startHoldAnim();
        },
        onPanResponderMove: (evt, g) => {
          const rawDx = evt.nativeEvent.pageX - pointerPageStart.current.x;
          const rawDy = evt.nativeEvent.pageY - pointerPageStart.current.y;
          if (Math.abs(g.dx) > 10 || Math.abs(g.dy) > 10) {
            cancelHoldAnim();
            if (
              isReadExpanded &&
              !collapsedByDragThisGestureRef.current &&
              !card.pinned
            ) {
              collapsedByDragThisGestureRef.current = true;
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onToggleReadExpand(cardLatestRef.current);
            }
            moved.current = true;
          }
          if (card.pinned) return;
          if (moved.current) {
            lastGesture.current = { dx: rawDx, dy: rawDy };
            const vp = boardViewportRef?.current;
            const zoom = boardZoomRef?.current;
            if (vp && zoom) {
              const nx = evt.nativeEvent.pageX;
              const ny = evt.nativeEvent.pageY;
              const s = Math.max(0.35, zoom.getScale?.() ?? 1);
              const E = BOARD_EDGE_AUTOSCROLL_PX;
              const STEP = BOARD_EDGE_PAN_STEP;
              if (ny < vp.pageY + E) {
                zoom.nudgePan(0, STEP);
                const d = STEP / s;
                boardEdgeComp.current.y -= d;
              } else if (ny > vp.pageY + vp.height - E) {
                zoom.nudgePan(0, -STEP);
                const d = STEP / s;
                boardEdgeComp.current.y += d;
              }
              if (nx < vp.pageX + E) {
                zoom.nudgePan(STEP, 0);
                const d = STEP / s;
                boardEdgeComp.current.x -= d;
              } else if (nx > vp.pageX + vp.width - E) {
                zoom.nudgePan(-STEP, 0);
                const d = STEP / s;
                boardEdgeComp.current.x += d;
              }
            }
            const ec = boardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            const bx = rawDx / s + ec.x;
            const by = rawDy / s + ec.y;
            dragTx.value = bx;
            dragTy.value = by;
            dragVisX.value = bx;
            dragVisY.value = by;
            onDragOffsetChange?.({
              kind: 'card',
              id: card.id,
              dx: bx,
              dy: by,
            });
          }
        },
        onPanResponderRelease: () => {
          const holdOpenedMenu = holdSucceededRef.current;
          cancelHoldAnim();
          holdSucceededRef.current = false;
          const cur = cardLatestRef.current;
          const didDrag = moved.current;
          const { dx, dy } = lastGesture.current;

          const clearDragOffset = () => {
            dragTx.value = 0;
            dragTy.value = 0;
            dragVisX.value = 0;
            dragVisY.value = 0;
          };

          if (holdOpenedMenu) {
            clearDragOffset();
            onDragOffsetChange?.(null);
            onDragActive(false);
            return;
          }
          if (skipReleaseExpandToggleRef.current) {
            skipReleaseExpandToggleRef.current = false;
            clearDragOffset();
            onDragOffsetChange?.(null);
            onDragActive(false);
            return;
          }
          if (!didDrag) {
            if (linkActive) {
              onLinkTap('card', card.id);
            } else {
              const tapFolder = cardLatestRef.current;
              if (
                tapFolder.isFolder &&
                tapFolder.folderItems &&
                tapFolder.folderItems.length > 0 &&
                onFolderOpen
              ) {
                const n = tapFolder.folderItems.length;
                const now = Date.now();
                if (now - lastFolderTapMsRef.current < 420) {
                  lastFolderTapMsRef.current = 0;
                  if (folderOpenTimerRef.current) {
                    clearTimeout(folderOpenTimerRef.current);
                    folderOpenTimerRef.current = null;
                  }
                  if (n > 1) {
                    void Haptics.selectionAsync();
                    setFolderBrowseIdx((i) => (i + 1) % n);
                  } else {
                    void Haptics.selectionAsync();
                  }
                } else {
                  lastFolderTapMsRef.current = now;
                  if (folderOpenTimerRef.current) clearTimeout(folderOpenTimerRef.current);
                  folderOpenTimerRef.current = setTimeout(() => {
                    folderOpenTimerRef.current = null;
                    lastFolderTapMsRef.current = 0;
                    void Haptics.selectionAsync();
                    onFolderOpen(tapFolder);
                  }, 420);
                }
                clearDragOffset();
                onDragOffsetChange?.(null);
                onDragActive(false);
                return;
              }
              const now = Date.now();
              if (now - lastTapExpandMsRef.current < 400) {
                lastTapExpandMsRef.current = 0;
                void Haptics.selectionAsync();
                const tapCur = cardLatestRef.current;
                const tapEmbeds = getCardEmbeds(tapCur);
                const frameUri =
                  tapCur.photoFrameOnly === true &&
                  tapEmbeds.length === 1 &&
                  tapEmbeds[0]!.payload.kind === 'image'
                    ? tapEmbeds[0]!.payload.image?.uri
                    : undefined;
                if (frameUri) {
                  onOpenImagePreview(frameUri);
                } else {
                  onToggleReadExpand(tapCur);
                }
              } else {
                lastTapExpandMsRef.current = now;
              }
            }
            clearDragOffset();
            onDragOffsetChange?.(null);
            onDragActive(false);
            return;
          }
          if (!cur.pinned) {
            const ec = boardEdgeComp.current;
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            onMove(
              cur.id,
              Math.round(start.current.x + dx / s + ec.x),
              Math.round(start.current.y + dy / s + ec.y)
            );
            requestAnimationFrame(() => {
              clearDragOffset();
              onDragOffsetChange?.(null);
            });
          } else {
            clearDragOffset();
            onDragOffsetChange?.(null);
          }
          onDragActive(false);
        },
        onPanResponderTerminate: () => {
          cancelHoldAnim();
          holdSucceededRef.current = false;
          const cur = cardLatestRef.current;
          const didDrag = moved.current;
          const { dx, dy } = lastGesture.current;
          const ec = boardEdgeComp.current;
          if (didDrag && !cur.pinned) {
            const s = Math.max(0.35, boardZoomRef?.current?.getScale?.() ?? 1);
            onMove(
              cur.id,
              Math.round(start.current.x + dx / s + ec.x),
              Math.round(start.current.y + dy / s + ec.y)
            );
            requestAnimationFrame(() => {
              dragTx.value = 0;
              dragTy.value = 0;
              dragVisX.value = 0;
              dragVisY.value = 0;
              onDragOffsetChange?.(null);
            });
          } else {
            dragTx.value = 0;
            dragTy.value = 0;
            dragVisX.value = 0;
            dragVisY.value = 0;
            onDragOffsetChange?.(null);
          }
          onDragActive(false);
        },
      }),
    [
      card.id,
      card.pinned,
      isReadExpanded,
      expandW,
      expandH,
      cancelHoldAnim,
      startHoldAnim,
      linkActive,
      onDragActive,
      onDragOffsetChange,
      onLinkTap,
      onMove,
      onToggleReadExpand,
      onOpenImagePreview,
      onFolderOpen,
      holdDurationMs,
      boardSimplified,
      boardZoomRef,
    ]
  );

  const isLinkSource = linkSource?.kind === 'card' && linkSource.id === card.id;
  const pinned = card.pinned === true;
  const showPinBadge = pinned && pinAnimation == null;
  const topPadForPinOrBell = pinned || hasWholeStickyEventReminder;
  const holdScale = holdProgress.interpolate({
    inputRange: [0, 0.48, 1],
    outputRange: [1, 1.065, 1],
  });
  const mergeTargetScale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (boardSimplified) {
      mergeTargetScale.setValue(isMergeHoverTarget ? 1.03 : 1);
      return;
    }
    Animated.spring(mergeTargetScale, {
      toValue: isMergeHoverTarget ? 1.045 : 1,
      friction: 7,
      tension: 180,
      useNativeDriver: false,
    }).start();
  }, [boardSimplified, isMergeHoverTarget, mergeTargetScale]);

  const listMaxH = isReadExpanded ? 380 : 120;
  const mode = card.contentMode ?? 'text';
  const isDocumentSticky = mode === 'document';
  const bodyTextStyle = stickyDescriptionTextStyle(card);
  const cardEmbeds = getCardEmbeds(card);
  const isPhotoFrame =
    card.photoFrameOnly === true &&
    cardEmbeds.length === 1 &&
    cardEmbeds[0]!.payload.kind === 'image' &&
    !!cardEmbeds[0]!.payload.image?.uri;
  const photoUri = isPhotoFrame ? cardEmbeds[0]!.payload.image!.uri : '';

  const showBellForEmbedItem = (item: (typeof cardEmbeds)[0]) => {
    if (!stickyEmbedReminderKeySet) return false;
    if (stickyEmbedReminderKeySet.has(`${card.id}:${item.id}`)) return true;
    if (stickyEmbedReminderKeySet.has(`${card.id}:${item.payload.kind}`)) {
      const firstOfKind = cardEmbeds.findIndex((x) => x.payload.kind === item.payload.kind);
      const idx = cardEmbeds.findIndex((x) => x.id === item.id);
      return idx === firstOfKind;
    }
    return false;
  };

  return (
      <Reanimated.View
      style={[
        {
          position: 'absolute',
          left: card.x,
          top: card.y,
          zIndex: isDragHighlighted
            ? Math.max(stackZ, 300)
            : isMergeHoverTarget
              ? stackZ + 4
              : stackZ,
          elevation: isDragHighlighted ? 24 : isMergeHoverTarget ? 10 : stackZ > 120 ? 22 : 8,
          opacity: mergeFlyHidden ? 0 : 1,
        },
        outerAnimatedStyle,
      ]}
      collapsable={false}
      {...pan.panHandlers}
    >
      {pinAnimation ? <PinStampAnimation dir={pinAnimation} onFinished={onPinAnimationFinished} /> : null}
      {!isPhotoFrame ? (
        <BoardPinAndBellCorner showPin={showPinBadge} showBell={hasWholeStickyEventReminder} />
      ) : null}
      <Reanimated.View style={shellGlowStyle} collapsable={false}>
        <Animated.View
          style={{
            flex: 1,
            transform: [{ scale: Animated.multiply(holdScale, mergeTargetScale) }],
            backgroundColor: isPhotoFrame
              ? colors.surfaceElevated
              : card.isFolder
                ? '#eceff4'
                : card.color,
            borderRadius: isPhotoFrame ? 12 : STICKY_CORNER_RX,
            padding: isPhotoFrame ? 0 : card.isFolder ? 0 : 10,
            paddingTop: isPhotoFrame ? 0 : card.isFolder ? 0 : topPadForPinOrBell ? 22 : 10,
            borderWidth: isMergeHoverTarget
              ? 3
              : isMergeDragSource
                ? 3
                : boardSimplified && isDragHighlighted
                  ? 1
                  : isDragHighlighted
                    ? 3
                    : isLinkSource
                      ? 2
                      : pinned
                        ? 2
                        : StyleSheet.hairlineWidth,
            borderColor: isMergeHoverTarget
              ? 'rgba(33,150,243,0.95)'
              : isMergeDragSource
                ? 'rgba(33,150,243,0.9)'
                : boardSimplified && isDragHighlighted
                  ? colors.border
                  : isDragHighlighted
                    ? colors.blue
                    : isLinkSource
                      ? colors.blue
                      : pinned
                        ? 'rgba(93,64,55,0.35)'
                        : 'rgba(0,0,0,0.12)',
            shadowColor: isMergeHoverTarget ? colors.blue : '#000',
            shadowOpacity: isMergeHoverTarget ? 0.22 : boardSimplified ? 0.06 : 0.12,
            shadowRadius: isMergeHoverTarget ? 12 : boardSimplified ? 2 : 3,
            shadowOffset: { width: 0, height: pinned ? 3 : 2 },
            elevation: isMergeHoverTarget ? 8 : pinned ? 6 : boardSimplified ? 2 : 3,
            overflow: 'hidden',
          }}
        >
          {isMergeDragSource ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 8,
                left: 0,
                right: 0,
                zIndex: 40,
                alignItems: 'center',
              }}
            >
              <View
                style={{
                  backgroundColor: 'rgba(33,150,243,0.95)',
                  paddingHorizontal: 12,
                  paddingVertical: 5,
                  borderRadius: 999,
                  shadowColor: '#000',
                  shadowOpacity: 0.2,
                  shadowRadius: 6,
                  elevation: 8,
                }}
              >
                <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>Отпустите — в папку</Text>
              </View>
            </View>
          ) : null}
          {card.isFolder && card.folderItems && card.folderItems.length > 0 ? (
            <View style={{ width: card.w, height: card.h, position: 'relative' }}>
              {(() => {
                const items = card.folderItems!;
                const n = items.length;
                const layers = Math.min(3, n);
                return Array.from({ length: layers }).map((_, i) => {
                  const itemIdx = (folderBrowseIdx + i) % n;
                  const di = layers - 1 - i;
                  const ch = items[itemIdx]!;
                  const bg = folderItemPreviewColor(ch);
                  return (
                    <View
                      key={`stack-${card.id}-${folderBrowseIdx}-${itemIdx}-${i}`}
                      style={{
                        position: 'absolute',
                        left: di * 5,
                        top: di * 4,
                        width: card.w - di * 5,
                        height: card.h - di * 4,
                        backgroundColor: bg,
                        borderRadius: STICKY_CORNER_RX,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: 'rgba(0,0,0,0.14)',
                        shadowColor: '#000',
                        shadowOpacity: 0.12,
                        shadowRadius: 4,
                        shadowOffset: { width: 0, height: 2 },
                        elevation: 2 + i,
                      }}
                    />
                  );
                });
              })()}
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  right: 0,
                  bottom: 0,
                  justifyContent: 'center',
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                }}
              >
                <Text
                  style={{ color: '#1a1a1a', fontSize: 15, fontWeight: '800', lineHeight: 20 }}
                  numberOfLines={2}
                >
                  {card.title.trim() || 'Папка'}
                </Text>
                <Text style={{ marginTop: 6, fontSize: 12, fontWeight: '600', color: colors.muted }} numberOfLines={2}>
                  {folderItemPreviewLabel(card.folderItems[folderBrowseIdx % card.folderItems.length]!)}
                </Text>
                <Text style={{ marginTop: 4, fontSize: 12, fontWeight: '600', color: colors.muted }}>
                  {folderBrowseIdx + 1} / {card.folderItems.length} · {card.folderItems.length} во вложении
                </Text>
                {boardItemHintsVisible ? (
                  <Text style={{ marginTop: 4, fontSize: 11, color: colors.muted }}>
                    Двойной тап — следующее вложение (по кругу); одиночный — развернуть список
                  </Text>
                ) : null}
                {(() => {
                  const created = formatJournalItemCreatedAt(card.createdAt);
                  return created ? (
                    <Text style={{ marginTop: 6, fontSize: 10, fontWeight: '600', color: colors.muted }}>
                      Создано: {created}
                    </Text>
                  ) : null;
                })()}
              </View>
            </View>
          ) : isDocumentSticky ? (
            <>
              {isReadExpanded ? (
                <Pressable
                  onPress={() => {
                    skipReleaseExpandToggleRef.current = true;
                    onToggleReadExpand(card);
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginBottom: 6 }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Свернуть стикер"
                >
                  <Text style={{ fontSize: 12, fontWeight: '800', color: colors.muted }}>Свернуть</Text>
                  <Ionicons name="chevron-up" size={18} color={colors.muted} style={{ marginLeft: 4 }} />
                </Pressable>
              ) : null}
              <Text
                style={{ color: '#1a1a1a', fontSize: 15, fontWeight: '800', lineHeight: 20 }}
                numberOfLines={isReadExpanded ? undefined : 2}
              >
                {card.title.trim() || 'Документ'}
              </Text>
              {(() => {
                const created = formatJournalItemCreatedAt(card.createdAt);
                return created ? (
                  <Text style={{ marginTop: 4, fontSize: 10, fontWeight: '600', color: colors.muted }}>
                    Создано: {created}
                  </Text>
                ) : null;
              })()}
              {card.instrument ? (
                <Text
                  style={{ marginTop: 4, fontSize: 11, fontWeight: '800', color: colors.blue }}
                  numberOfLines={isReadExpanded ? undefined : 1}
                >
                  {(card.instrument.displaySymbol ?? card.instrument.symbol).toUpperCase()}
                </Text>
              ) : null}
              {(() => {
                const doc = card.stickyDocument;
                if (!isReadExpanded) {
                  if (doc) {
                    return (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
                        <Ionicons
                          name={doc.format === 'pdf' ? 'document-text' : 'document-outline'}
                          size={22}
                          color="#1565c0"
                        />
                        <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: '#333' }} numberOfLines={2}>
                          {doc.fileName}
                        </Text>
                      </View>
                    );
                  }
                  return (
                    <Text style={{ marginTop: 10, fontSize: 12, color: colors.muted, fontWeight: '600' }}>
                      Нет файла — разверните стикер и нажмите «+»
                    </Text>
                  );
                }
                if (!doc) {
                  return (
                    <View style={{ marginTop: 16, minHeight: 120, alignItems: 'center', justifyContent: 'center' }}>
                      <Pressable
                        onPress={() => onRequestStickyDocumentPick?.(card)}
                        hitSlop={16}
                        accessibilityRole="button"
                        accessibilityLabel="Добавить документ"
                        android_ripple={{ color: `${colors.blue}33` }}
                        style={{
                          width: 56,
                          height: 56,
                          borderRadius: 28,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: `${colors.blue}18`,
                          borderWidth: 2,
                          borderColor: colors.blue,
                        }}
                      >
                        <Ionicons name="add" size={32} color={colors.blue} />
                      </Pressable>
                      <Text style={{ marginTop: 10, fontSize: 12, color: colors.muted, fontWeight: '600' }}>
                        PDF или Word
                      </Text>
                    </View>
                  );
                }
                return (
                  <View style={{ marginTop: 10, position: 'relative' }}>
                    <View
                      style={{
                        height: 200,
                        borderRadius: 10,
                        overflow: 'hidden',
                        backgroundColor: 'rgba(0,0,0,0.06)',
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: 'rgba(0,0,0,0.1)',
                      }}
                    >
                      {doc.format === 'pdf' ? (
                        <StickyPdfWebView fileUri={doc.uri} mode="firstPage" style={{ flex: 1 }} />
                      ) : (
                        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 }}>
                          <Ionicons name="document-text-outline" size={44} color={colors.muted} />
                          <Text
                            style={{
                              marginTop: 8,
                              fontSize: 13,
                              fontWeight: '700',
                              color: colors.text,
                              textAlign: 'center',
                            }}
                            numberOfLines={3}
                          >
                            {doc.fileName}
                          </Text>
                          <Text style={{ marginTop: 6, fontSize: 11, color: colors.muted, textAlign: 'center' }}>
                            Первую страницу Word откройте в полноэкранном режиме
                          </Text>
                        </View>
                      )}
                    </View>
                    <Pressable
                      onPress={() => onOpenStickyDocumentViewer?.(card)}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel="Полноэкранный просмотр"
                      style={{
                        position: 'absolute',
                        top: 8,
                        right: 8,
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: 'rgba(255,255,255,0.95)',
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: 'rgba(0,0,0,0.12)',
                      }}
                    >
                      <Ionicons name="expand-outline" size={22} color={colors.blue} />
                    </Pressable>
                  </View>
                );
              })()}
              {linkActive && boardItemHintsVisible ? (
                <Text style={{ marginTop: 6, fontSize: 11, color: colors.muted }}>
                  Перенесите или коснитесь для связи
                </Text>
              ) : null}
            </>
          ) : isPhotoFrame ? (
            <View style={{ width: card.w, height: card.h, borderRadius: 10, overflow: 'hidden', position: 'relative' }}>
              <BoardPinAndBellCorner showPin={showPinBadge} showBell={hasWholeStickyEventReminder} />
              {cardEmbeds.length > 0 && showBellForEmbedItem(cardEmbeds[0]!) ? (
                <View
                  pointerEvents="none"
                  style={{ position: 'absolute', top: 6, right: 8, zIndex: 6 }}
                >
                  <Ionicons name="notifications" size={18} color="#1565c0" />
                </View>
              ) : null}
              <ExpoImage
                source={{ uri: photoUri }}
                style={{ width: card.w, height: card.h }}
                contentFit="cover"
              />
              <View
                style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  paddingVertical: 6,
                  paddingHorizontal: 8,
                  backgroundColor: 'rgba(0,0,0,0.55)',
                }}
              >
                <Text style={{ fontSize: 10, color: '#fff', textAlign: 'center', fontWeight: '700' }}>
                  Двойной тап — просмотр
                </Text>
              </View>
            </View>
          ) : (
            <>
              {isReadExpanded ? (
                <Pressable
                  onPress={() => {
                    skipReleaseExpandToggleRef.current = true;
                    onToggleReadExpand(card);
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginBottom: 6 }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Свернуть стикер"
                >
                  <Text style={{ fontSize: 12, fontWeight: '800', color: colors.muted }}>Свернуть</Text>
                  <Ionicons name="chevron-up" size={18} color={colors.muted} style={{ marginLeft: 4 }} />
                </Pressable>
              ) : null}
              <Text
                style={{ color: '#1a1a1a', fontSize: 15, fontWeight: '800', lineHeight: 20 }}
                numberOfLines={isReadExpanded ? undefined : 2}
              >
                {card.title.trim() || 'Стикер'}
              </Text>
              {(() => {
                const created = formatJournalItemCreatedAt(card.createdAt);
                return created ? (
                  <Text style={{ marginTop: 4, fontSize: 10, fontWeight: '600', color: colors.muted }}>
                    Создано: {created}
                  </Text>
                ) : null;
              })()}
              {card.instrument ? (
                <Text
                  style={{ marginTop: 4, fontSize: 11, fontWeight: '800', color: colors.blue }}
                  numberOfLines={isReadExpanded ? undefined : 1}
                >
                  {(card.instrument.displaySymbol ?? card.instrument.symbol).toUpperCase()}
                  {card.contextSnapshot?.source === 'heatmap'
                    ? ` · ${card.contextSnapshot.changePct >= 0 ? '+' : ''}${card.contextSnapshot.changePct.toFixed(2)}% (теплокарта)`
                    : ''}
                </Text>
              ) : null}
              {cardEmbeds.length > 0 ? (
            <>
              {cardEmbeds.map((item, ei) => (
                <View
                  key={item.id}
                  style={
                    ei > 0
                      ? {
                          marginTop: 10,
                          paddingTop: 10,
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: 'rgba(0,0,0,0.08)',
                        }
                      : undefined
                  }
                >
                  <JournalStickyEmbed
                    embed={item.payload}
                    width={Math.max(72, card.w - 20)}
                    expanded={isReadExpanded}
                    colors={colors}
                    tableFormulaMode={item.payload.kind === 'table'}
                    showReminderBell={showBellForEmbedItem(item)}
                    editable={
                      isReadExpanded &&
                      ((item.payload.kind === 'table' &&
                        onBoardTableHeaderChange != null &&
                        onBoardTableCellChange != null) ||
                        (item.payload.kind === 'probability' &&
                          onBoardProbabilityPresetChange != null &&
                          onBoardProbabilityFieldChange != null))
                    }
                    onTableHeaderChange={
                      item.payload.kind === 'table' && onBoardTableHeaderChange
                        ? (col, text) => onBoardTableHeaderChange(card.id, item.id, col, text)
                        : undefined
                    }
                    onTableCellChange={
                      item.payload.kind === 'table' && onBoardTableCellChange
                        ? (row, col, text) => onBoardTableCellChange(card.id, item.id, row, col, text)
                        : undefined
                    }
                    onTableReplace={
                      item.payload.kind === 'table' && onBoardTableReplace
                        ? (table) => onBoardTableReplace(card.id, item.id, table)
                        : undefined
                    }
                    tableMaxDim={BOARD_TABLE_MAX_DIM}
                    onProbabilityPresetChange={
                      item.payload.kind === 'probability' && onBoardProbabilityPresetChange
                        ? (presetId) => onBoardProbabilityPresetChange(card.id, item.id, presetId)
                        : undefined
                    }
                    onProbabilityFieldChange={
                      item.payload.kind === 'probability' && onBoardProbabilityFieldChange
                        ? (key, value) => onBoardProbabilityFieldChange(card.id, item.id, key, value)
                        : undefined
                    }
                    onImagePress={
                      isReadExpanded && item.payload.kind === 'image'
                        ? (uri) => onOpenImagePreview(uri)
                        : undefined
                    }
                  />
                </View>
              ))}
              {card.description.trim() ? (
                isReadExpanded ? (
                  <GHScrollView
                    style={{ maxHeight: listMaxH, marginTop: 8 }}
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator
                  >
                    <Text
                      style={{
                        color: bodyTextStyle.color,
                        fontSize: bodyTextStyle.fontSize,
                        lineHeight: bodyTextStyle.lineHeight,
                        fontWeight: bodyTextStyle.fontWeight,
                        fontStyle: bodyTextStyle.fontStyle,
                        ...(bodyTextStyle.fontFamily ? { fontFamily: bodyTextStyle.fontFamily } : {}),
                        opacity: 0.95,
                      }}
                    >
                      {card.description.trim()}
                    </Text>
                  </GHScrollView>
                ) : (
                  <Text
                    style={{
                      color: bodyTextStyle.color,
                      fontSize: bodyTextStyle.fontSize,
                      lineHeight: bodyTextStyle.lineHeight,
                      fontWeight: bodyTextStyle.fontWeight,
                      fontStyle: bodyTextStyle.fontStyle,
                      ...(bodyTextStyle.fontFamily ? { fontFamily: bodyTextStyle.fontFamily } : {}),
                      marginTop: 8,
                      opacity: 0.92,
                    }}
                    numberOfLines={4}
                  >
                    {card.description.trim()}
                  </Text>
                )
              ) : null}
            </>
          ) : mode === 'numbered' && card.lines && card.lines.length > 0 ? (
            <GHScrollView
              style={{ maxHeight: listMaxH, marginTop: 6 }}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={isReadExpanded}
            >
              {card.lines.map((l, i) => (
                <Text
                  key={l.id}
                  style={{ fontSize: 13, lineHeight: 18, color: '#333', marginBottom: 4 }}
                  numberOfLines={isReadExpanded ? undefined : 4}
                >
                  <Text style={{ fontWeight: '800', color: '#1a1a1a' }}>{i + 1}. </Text>
                  {l.text.trim() || '\u00a0'}
                </Text>
              ))}
            </GHScrollView>
          ) : mode === 'tasks' && card.lines && card.lines.length > 0 ? (
            <GHScrollView
              style={{ maxHeight: listMaxH, marginTop: 6 }}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={isReadExpanded}
            >
              {card.lines.map((l) => (
                <View key={l.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginBottom: 6 }}>
                  <Pressable
                    onPress={() => onToggleTaskLine?.(card.id, l.id)}
                    hitSlop={10}
                    accessibilityLabel={l.done ? 'Отметить невыполненной' : 'Отметить выполненной'}
                  >
                    <Ionicons
                      name={l.done ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={l.done ? colors.blue : '#555'}
                      style={{ marginTop: 1 }}
                    />
                  </Pressable>
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 13,
                      lineHeight: 18,
                      color: l.done ? colors.muted : '#333',
                      textDecorationLine: l.done ? 'line-through' : 'none',
                    }}
                    numberOfLines={isReadExpanded ? undefined : 4}
                  >
                    {l.text.trim() || '\u00a0'}
                  </Text>
                </View>
              ))}
            </GHScrollView>
          ) : isReadExpanded ? (
            <GHScrollView
              style={{ maxHeight: listMaxH, marginTop: 6 }}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
            >
              <Text
                style={{
                  color: bodyTextStyle.color,
                  fontSize: bodyTextStyle.fontSize,
                  lineHeight: bodyTextStyle.lineHeight,
                  fontWeight: bodyTextStyle.fontWeight,
                  fontStyle: bodyTextStyle.fontStyle,
                  ...(bodyTextStyle.fontFamily ? { fontFamily: bodyTextStyle.fontFamily } : {}),
                  opacity: 0.95,
                }}
              >
                {card.description.trim() || '\u00a0'}
              </Text>
            </GHScrollView>
          ) : (
            <Text
              style={{
                color: bodyTextStyle.color,
                fontSize: bodyTextStyle.fontSize,
                lineHeight: bodyTextStyle.lineHeight,
                fontWeight: bodyTextStyle.fontWeight,
                fontStyle: bodyTextStyle.fontStyle,
                ...(bodyTextStyle.fontFamily ? { fontFamily: bodyTextStyle.fontFamily } : {}),
                marginTop: 6,
                opacity: 0.92,
              }}
              numberOfLines={6}
            >
              {card.description.trim() || '\u00a0'}
            </Text>
          )}
              {linkActive && boardItemHintsVisible ? (
                <Text style={{ marginTop: 6, fontSize: 11, color: colors.muted }}>Перенесите или коснитесь для связи</Text>
              ) : null}
            </>
          )}
          <StickyHoldTraceOverlay
            w={card.w}
            h={isPhotoFrame ? card.h : Math.max(card.h, 168)}
            rx={STICKY_CORNER_RX}
            strokeColor={holdTraceColor}
            progress={holdProgress}
          />
        </Animated.View>
      </Reanimated.View>
    </Reanimated.View>
  );
}

/** Закреплённая шапка: поиск сразу под вкладками; кнопка «Создать» плавно меняет высоту (spring), без дёрганья от сырого скролла. */
function NotesTopChrome({
  scrollY,
  onAddText,
  padH,
  bg,
  blue,
  muted,
  textColor,
  borderColor,
  surfaceMuted,
  searchQuery,
  onSearchQueryChange,
  onExportPress,
  onImportPress,
}: {
  scrollY: SharedValue<number>;
  onAddText: () => void;
  padH: number;
  bg: string;
  blue: string;
  muted: string;
  textColor: string;
  borderColor: string;
  surfaceMuted: string;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onExportPress: () => void;
  onImportPress: () => void;
}) {
  const iconBtn = {
    padding: 10,
    borderRadius: 12,
    backgroundColor: surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor,
  } as const;

  const collapseProgress = useSharedValue(0);

  useAnimatedReaction(
    () => {
      const y = Math.max(0, scrollY.value);
      return interpolate(y, [0, NOTES_COLLAPSE_SCROLL_RANGE], [0, 1], Extrapolation.CLAMP);
    },
    (p) => {
      collapseProgress.value = withSpring(p, NOTES_ADD_COLLAPSE_SPRING);
    }
  );

  const addSlotStyle = useAnimatedStyle(() => {
    const p = collapseProgress.value;
    return {
      height: interpolate(p, [0, 1], [NOTES_ADD_BLOCK_EXPANDED_H, 0], Extrapolation.CLAMP),
      overflow: 'hidden' as const,
    };
  });

  return (
    <View
      style={{
        backgroundColor: bg,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: borderColor,
      }}
      collapsable={false}
    >
      <View style={{ paddingHorizontal: padH, paddingTop: 0, paddingBottom: 0 }} collapsable={false}>
        <Reanimated.View style={addSlotStyle} collapsable={false}>
          <Pressable
            onPress={onAddText}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              backgroundColor: blue,
              paddingVertical: 12,
              borderRadius: 12,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.12,
              shadowRadius: 6,
              elevation: 3,
            }}
          >
            <Ionicons name="add-circle-outline" size={22} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800' }}>Создать</Text>
          </Pressable>
        </Reanimated.View>
      </View>
      <View
        style={{
          paddingHorizontal: padH,
          paddingTop: 4,
          paddingBottom: 8,
        }}
        collapsable={false}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TextInput
            style={{
              flex: 1,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 10,
              color: textColor,
              backgroundColor: surfaceMuted,
              fontSize: 15,
            }}
            placeholder="Поиск по заметкам…"
            placeholderTextColor={muted}
            value={searchQuery}
            onChangeText={onSearchQueryChange}
            returnKeyType="search"
          />
          <Pressable
            onPress={onExportPress}
            accessibilityRole="button"
            accessibilityLabel="Экспорт резервной копии JSON"
            style={iconBtn}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          >
            <Ionicons name="cloud-upload-outline" size={24} color={blue} />
          </Pressable>
          <Pressable
            onPress={onImportPress}
            accessibilityRole="button"
            accessibilityLabel="Импорт резервной копии из файла"
            style={iconBtn}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          >
            <Ionicons name="cloud-download-outline" size={24} color={blue} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

type NoteListFolderDraggableRowProps = {
  folder: JournalNoteListFolder;
  noteListLayout: JournalNoteListLayoutEntry[];
  notes: JournalNote[];
  expanded: boolean;
  onToggleExpand: () => void;
  isActive: boolean;
  isDropHover: boolean;
  drag: () => void;
  colors: { blue: string; border: string; muted: string; surfaceMuted: string; text: string };
  tokens: { space: { md: number }; radii: { lg: number } };
  noteRowStyle: object;
  noteTitleStyle: object;
  notePreviewStyle: object;
  onRename: () => void;
  onDeleteFolder: () => void;
  onTogglePin: () => void;
  onOpenNote: (n: JournalNote) => void;
  onNoteLongPress: (n: JournalNote) => void;
  onNoteEdit: (n: JournalNote) => void;
  onNoteDeletePermanently: (id: string) => void;
  onNoteRemoveFromFolder: (folderId: string, noteId: string) => void;
};

/** Строка папки в списке «Все»: раскрытие вложенных заметок без модалки. */
function NoteListFolderDraggableRow({
  folder,
  noteListLayout,
  notes,
  expanded,
  onToggleExpand,
  isActive,
  isDropHover,
  drag,
  colors,
  tokens,
  noteRowStyle,
  noteTitleStyle,
  notePreviewStyle,
  onRename,
  onDeleteFolder,
  onTogglePin,
  onOpenNote,
  onNoteLongPress,
  onNoteEdit,
  onNoteDeletePermanently,
  onNoteRemoveFromFolder,
}: NoteListFolderDraggableRowProps) {
  const folderSwipeRef = useRef<Swipeable>(null);
  const renderFolderRenameLeft = useCallback(
    () => (
      <Pressable
        onPress={() => {
          folderSwipeRef.current?.close();
          onRename();
        }}
        style={{ flexDirection: 'row', height: '100%', alignItems: 'stretch' }}
      >
        <View
          style={{
            width: 96,
            backgroundColor: colors.surfaceMuted,
            justifyContent: 'center',
            alignItems: 'center',
            paddingVertical: 10,
            borderTopLeftRadius: tokens.radii.lg,
            borderBottomLeftRadius: tokens.radii.lg,
          }}
        >
          <Ionicons name="create-outline" size={26} color={colors.blue} />
          <Text style={{ color: colors.blue, fontSize: 11, fontWeight: '800', marginTop: 6, textAlign: 'center' }}>
            Имя папки
          </Text>
        </View>
        <View style={{ width: 4, alignSelf: 'stretch', backgroundColor: colors.blue }} />
      </Pressable>
    ),
    [colors.blue, colors.surfaceMuted, onRename, tokens.radii.lg]
  );

  const renderFolderDeleteRight = useCallback(
    () => (
      <Pressable
        onPress={() => {
          folderSwipeRef.current?.close();
          onDeleteFolder();
        }}
        style={{ flexDirection: 'row', height: '100%', alignItems: 'stretch' }}
      >
        <View style={{ width: 4, alignSelf: 'stretch', backgroundColor: '#c62828' }} />
        <View
          style={{
            width: 96,
            backgroundColor: '#c62828',
            justifyContent: 'center',
            alignItems: 'center',
            paddingVertical: 10,
            borderTopRightRadius: tokens.radii.lg,
            borderBottomRightRadius: tokens.radii.lg,
          }}
        >
          <Ionicons name="trash-outline" size={26} color="#fff" />
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800', marginTop: 6, textAlign: 'center' }}>
            Удалить
          </Text>
        </View>
      </Pressable>
    ),
    [onDeleteFolder, tokens.radii.lg]
  );

  const expandT = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(expandT, {
      toValue: expanded ? 1 : 0,
      friction: 8,
      tension: 132,
      useNativeDriver: false,
    }).start();
  }, [expanded, expandT]);

  const innerMaxH = expandT.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 3200],
  });
  const innerOpacity = expandT.interpolate({
    inputRange: [0, 0.15, 1],
    outputRange: [0, 0.85, 1],
  });

  const childIds = useMemo(
    () => noteIdsInNoteListFolder(noteListLayout, folder.id),
    [folder.id, noteListLayout]
  );
  const childNotes = useMemo(() => {
    const byId = new Map(notes.map((n) => [n.id, n]));
    return childIds.map((id) => byId.get(id)).filter((n): n is JournalNote => n != null);
  }, [childIds, notes]);

  return (
    <ScaleDecorator activeScale={1.02}>
      <ShadowDecorator>
        <View style={{ marginHorizontal: tokens.space.md, marginBottom: 10 }}>
          <Swipeable
            ref={folderSwipeRef}
            friction={2.2}
            overshootLeft={false}
            overshootRight={false}
            renderLeftActions={renderFolderRenameLeft}
            renderRightActions={renderFolderDeleteRight}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingVertical: 4,
                paddingLeft: 4,
                paddingRight: 8,
                borderRadius: tokens.radii.lg,
                backgroundColor: isDropHover ? `${colors.blue}22` : colors.surfaceMuted,
                borderWidth: isDropHover ? 2 : StyleSheet.hairlineWidth,
                borderColor: isDropHover ? colors.blue : isActive ? colors.blue : colors.border,
              }}
            >
              <Pressable
                onLongPress={drag}
                delayLongPress={380}
                hitSlop={8}
                accessibilityLabel="Удержите, чтобы перетаскивать папку"
                style={{ paddingVertical: 10, paddingHorizontal: 6 }}
              >
                <Ionicons
                  name="reorder-three-outline"
                  size={22}
                  color={isActive ? colors.blue : colors.muted}
                />
              </Pressable>
              <Pressable
                onPress={onTogglePin}
                hitSlop={10}
                accessibilityLabel={folder.pinned === true ? 'Открепить папку' : 'Закрепить папку'}
                style={{ paddingVertical: 10, paddingHorizontal: 4 }}
              >
                <Ionicons
                  name={folder.pinned === true ? 'pin' : 'pin-outline'}
                  size={20}
                  color={folder.pinned === true ? colors.blue : colors.muted}
                />
              </Pressable>
              <Pressable
                onPress={onToggleExpand}
                onLongPress={onRename}
                delayLongPress={450}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}
                accessibilityLabel="Открыть или свернуть заметки в папке; удержите — переименовать"
              >
                <Ionicons name="folder" size={20} color={colors.blue} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontWeight: '800', color: colors.text }} numberOfLines={1}>
                    {folder.title}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.muted, marginTop: 2 }} numberOfLines={1}>
                    {(() => {
                      const n = childNotes.length;
                      if (n === 0) return 'Пусто · перетащите заметку на папку';
                      const w =
                        n % 10 === 1 && n % 100 !== 11
                          ? 'заметка'
                          : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)
                            ? 'заметки'
                            : 'заметок';
                      return `${n} ${w} · нажмите, чтобы развернуть`;
                    })()}
                  </Text>
                </View>
                <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
              </Pressable>
            </View>
          </Swipeable>
          <Animated.View
            style={{
              maxHeight: innerMaxH,
              opacity: innerOpacity,
              overflow: 'hidden',
              paddingLeft: 10,
              borderLeftWidth: 3,
              borderLeftColor: `${colors.blue}55`,
              marginLeft: 10,
              marginTop: expanded ? 6 : 0,
            }}
          >
            {childNotes.length === 0 ? (
              <Text
                style={{
                  color: colors.muted,
                  fontSize: 13,
                  lineHeight: 19,
                  paddingVertical: 10,
                  paddingRight: 8,
                }}
              >
                Перетащите заметку на строку папки или отпустите её прямо на папку — заметка войдёт внутрь, как при
                слиянии на доске.
              </Text>
            ) : (
              childNotes.map((n) => (
                <View key={n.id} style={{ marginBottom: 8 }}>
                  <JournalNoteSwipeRow
                    item={n}
                    outerStyle={{ marginHorizontal: 0, marginBottom: 0 }}
                    noteRowStyle={noteRowStyle}
                    noteTitleStyle={noteTitleStyle}
                    notePreviewStyle={notePreviewStyle}
                    surfaceMuted={colors.surfaceMuted}
                    blue={colors.blue}
                    muted={colors.muted}
                    onPress={() => onOpenNote(n)}
                    onLongPress={() => onNoteLongPress(n)}
                    onSwipeEdit={() => onNoteEdit(n)}
                    onSwipeDeleteRequest={() => onNoteDeletePermanently(n.id)}
                    rightAction="removeFromFolder"
                    onRemoveFromFolder={() => onNoteRemoveFromFolder(folder.id, n.id)}
                    radiiLg={tokens.radii.lg}
                    hasReminder={!!n.reminderAt}
                  />
                </View>
              ))
            )}
          </Animated.View>
        </View>
      </ShadowDecorator>
    </ScaleDecorator>
  );
}

function JournalNoteSwipeRow({
  item,
  outerStyle,
  noteRowStyle,
  noteTitleStyle,
  notePreviewStyle,
  surfaceMuted,
  blue,
  muted,
  onPress,
  onLongPress,
  onSwipeEdit,
  onSwipeDeleteRequest,
  radiiLg,
  hasReminder,
  rightAction = 'delete',
  onRemoveFromFolder,
}: {
  item: JournalNote;
  outerStyle: { marginHorizontal: number; marginBottom: number };
  noteRowStyle: object;
  noteTitleStyle: object;
  notePreviewStyle: object;
  surfaceMuted: string;
  blue: string;
  muted: string;
  onPress: () => void;
  onLongPress: () => void;
  onSwipeEdit: () => void;
  onSwipeDeleteRequest: () => void;
  radiiLg: number;
  hasReminder?: boolean;
  /** В раскрытой папке справа — «из папки» (крестик), не удаление заметки. */
  rightAction?: 'delete' | 'removeFromFolder';
  onRemoveFromFolder?: () => void;
}) {
  const swipeRef = useRef<Swipeable>(null);
  const noteLongPressScale = useRef(new Animated.Value(1)).current;
  const longPressAnimRunningRef = useRef<Animated.CompositeAnimation | null>(null);

  const handleLongPress = useCallback(() => {
    longPressAnimRunningRef.current?.stop?.();
    longPressAnimRunningRef.current = null;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    noteLongPressScale.stopAnimation();
    noteLongPressScale.setValue(1);
    const anim = Animated.sequence([
      Animated.timing(noteLongPressScale, {
        toValue: 0.94,
        duration: 95,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(noteLongPressScale, {
        toValue: 1,
        useNativeDriver: true,
        friction: 9,
        tension: 210,
        restDisplacementThreshold: 0.001,
        restSpeedThreshold: 0.001,
      }),
    ]);
    longPressAnimRunningRef.current = anim;
    anim.start(({ finished }) => {
      longPressAnimRunningRef.current = null;
      if (finished) onLongPress();
    });
  }, [noteLongPressScale, onLongPress]);

  useEffect(
    () => () => {
      longPressAnimRunningRef.current?.stop?.();
    },
    []
  );

  const renderLeft = useCallback(
    () => (
      <Pressable
        onPress={() => {
          swipeRef.current?.close();
          onSwipeEdit();
        }}
        style={{ flexDirection: 'row', height: '100%', alignItems: 'stretch' }}
      >
        <View
          style={{
            width: 96,
            backgroundColor: surfaceMuted,
            justifyContent: 'center',
            alignItems: 'center',
            paddingVertical: 10,
            borderTopLeftRadius: radiiLg,
            borderBottomLeftRadius: radiiLg,
          }}
        >
          <Ionicons name="create-outline" size={26} color={blue} />
          <Text style={{ color: blue, fontSize: 11, fontWeight: '800', marginTop: 6, textAlign: 'center' }}>
            Редактировать
          </Text>
        </View>
        <View style={{ width: 4, alignSelf: 'stretch', backgroundColor: blue }} />
      </Pressable>
    ),
    [blue, onSwipeEdit, radiiLg, surfaceMuted]
  );

  const renderRight = useCallback(
    () => {
      const removeFromFolder = rightAction === 'removeFromFolder';
      const accent = removeFromFolder ? blue : '#c62828';
      return (
        <Pressable
          onPress={() => {
            swipeRef.current?.close();
            if (removeFromFolder) onRemoveFromFolder?.();
            else onSwipeDeleteRequest();
          }}
          style={{ flexDirection: 'row', height: '100%', alignItems: 'stretch' }}
        >
          <View style={{ width: 4, alignSelf: 'stretch', backgroundColor: accent }} />
          <View
            style={{
              width: 96,
              backgroundColor: surfaceMuted,
              justifyContent: 'center',
              alignItems: 'center',
              paddingVertical: 10,
              borderTopRightRadius: radiiLg,
              borderBottomRightRadius: radiiLg,
            }}
          >
            <Ionicons name={removeFromFolder ? 'close-outline' : 'trash-outline'} size={26} color={accent} />
            <Text style={{ color: accent, fontSize: 11, fontWeight: '800', marginTop: 6, textAlign: 'center' }}>
              {removeFromFolder ? 'Из папки' : 'Удалить'}
            </Text>
          </View>
        </Pressable>
      );
    },
    [blue, onRemoveFromFolder, onSwipeDeleteRequest, radiiLg, rightAction, surfaceMuted]
  );

  return (
    <View style={outerStyle}>
      <Swipeable
        ref={swipeRef}
        friction={2.2}
        overshootLeft={false}
        overshootRight={false}
        renderLeftActions={renderLeft}
        renderRightActions={renderRight}
      >
        <Animated.View
          style={{ transform: [{ scale: noteLongPressScale }] }}
          collapsable={false}
        >
          <Pressable
            onPress={onPress}
            onLongPress={handleLongPress}
            delayLongPress={420}
            android_ripple={{ color: `${blue}22` }}
            style={[
              noteRowStyle,
              { marginHorizontal: 0, marginBottom: 0, borderLeftWidth: 4, borderLeftColor: item.color },
            ]}
          >
            {item.instrument ? (
              <Text
                style={{ fontSize: 12, fontWeight: '800', color: blue, marginBottom: 4 }}
                numberOfLines={1}
              >
                {(item.instrument.displaySymbol ?? item.instrument.symbol).toUpperCase()} · {item.instrument.market}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <Text style={[noteTitleStyle, { flex: 1 }]} numberOfLines={2}>
                {item.title.trim() || 'Без названия'}
              </Text>
              {item.pinned ? (
                <Ionicons name="pin" size={16} color={blue} style={{ marginTop: 3 }} />
              ) : null}
              {hasReminder ? (
                <Ionicons name="notifications-outline" size={18} color={blue} style={{ marginTop: 2 }} />
              ) : null}
            </View>
            <Text style={[notePreviewStyle, { marginTop: 6 }]} numberOfLines={5}>
              {notePreviewText(item)}
            </Text>
            {(() => {
              const created = formatJournalItemCreatedAt(item.createdAt);
              return created ? (
                <Text style={{ fontSize: 11, fontWeight: '600', color: muted, marginTop: 8 }}>
                  Создано: {created}
                </Text>
              ) : null;
            })()}
          </Pressable>
        </Animated.View>
      </Swipeable>
    </View>
  );
}

const BOARD_GLANCE_WIDGET_OPTIONS: {
  kind: 'watchlist' | 'clock' | 'portfolio_balance';
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { kind: 'watchlist', label: 'Список наблюдения', icon: 'list-outline' },
  { kind: 'clock', label: 'Часы', icon: 'time-outline' },
  { kind: 'portfolio_balance', label: 'Баланс портфеля', icon: 'wallet-outline' },
];

const BOARD_CLOCK_STYLE_OPTIONS: { id: BoardClockVariant; label: string }[] = [
  { id: 'time', label: 'Только время' },
  { id: 'time_date', label: 'Время и дата' },
  { id: 'time_seconds', label: 'С секундами' },
];

const BOARD_CLOCK_LOOK_OPTIONS: { id: BoardClockLook; label: string }[] = [
  { id: 'standard', label: 'Классика' },
  { id: 'soft_inset', label: 'Мягкая панель' },
  { id: 'framed', label: 'В рамке' },
  { id: 'split', label: 'Дата и время в ряд' },
  { id: 'neon', label: 'Неоновый акцент' },
];

function applyStickySaveToBoard(list: BoardCard[], draftId: string, normalized: BoardCard): BoardCard[] {
  if (list.some((c) => c.id === draftId)) {
    return list.map((c) => (c.id === draftId ? normalized : c));
  }
  const inFolder = list.some(
    (c) => c.isFolder === true && c.folderItems?.some((it) => it.id === draftId)
  );
  if (inFolder) {
    return list.map((c) => {
      if (!c.isFolder || !c.folderItems) return c;
      const ix = c.folderItems.findIndex((it) => it.id === draftId);
      if (ix < 0) return c;
      const nextItems = [...c.folderItems];
      nextItems[ix] = normalized;
      return { ...c, folderItems: nextItems };
    });
  }
  return [...list, normalized];
}

function boardEditObjectsForBoard(b: BoardRecord): { kind: BoardEditObjectKind; id: string; title: string }[] {
  const out: { kind: BoardEditObjectKind; id: string; title: string }[] = [];
  for (const c of b.cards) {
    out.push({ kind: 'card', id: c.id, title: c.title?.trim() || 'Стикер' });
  }
  for (const ch of b.xyCharts ?? []) {
    out.push({ kind: 'xyChart', id: ch.id, title: ch.title?.trim() || 'График' });
  }
  for (const mb of b.mathBlocks ?? []) {
    out.push({
      kind: 'mathBlock',
      id: mb.id,
      title: mb.snapshot?.presetId ? `Формула · ${mb.snapshot.presetId}` : 'Формула',
    });
  }
  for (const tb of b.boardTables ?? []) {
    const h0 = tb.table.headers[0]?.trim();
    out.push({
      kind: 'boardTable',
      id: tb.id,
      title: h0 || 'Таблица',
    });
  }
  for (const bw of b.boardWidgets ?? []) {
    const label = BOARD_WIDGET_PICKER_OPTIONS.find((o) => o.kind === bw.kind)?.label ?? 'Виджет';
    out.push({ kind: 'boardWidget', id: bw.id, title: label });
  }
  return out;
}

type FolderStickyActionsModalPalette = {
  card: string;
  text: string;
  muted: string;
  border: string;
  blue: string;
};

/** Долгое нажатие на папку: название сверху (переименование), FAB «выпадают» из иконки папки. */
function FolderStickyActionsModalContent({
  card,
  colors,
  isDark,
  topInset,
  bottomInset,
  reduceMotion,
  onClose,
  onPinPress,
  onDuplicate,
  onMoveBoard,
  onUngroup,
  onSaveTitle,
}: {
  card: BoardCard;
  colors: FolderStickyActionsModalPalette;
  isDark: boolean;
  topInset: number;
  bottomInset: number;
  reduceMotion: boolean;
  onClose: () => void;
  onPinPress: () => void;
  onDuplicate: () => void;
  onMoveBoard: () => void;
  onUngroup: () => void;
  onSaveTitle: (title: string) => void;
}) {
  const { modalBackdrop, modalSurface } = useTheme();
  const { width: winW } = useWindowDimensions();
  const folderItems = card.folderItems ?? [];
  const isPinned = card.pinned === true;
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(card.title ?? '');
  const titleDraftRef = useRef(titleDraft);
  const editingTitleRef = useRef(false);
  titleDraftRef.current = titleDraft;
  editingTitleRef.current = editingTitle;

  useEffect(() => {
    setTitleDraft(card.title ?? '');
    setEditingTitle(false);
  }, [card.id]);

  useEffect(() => {
    if (!editingTitle) setTitleDraft(card.title ?? '');
  }, [card.title, editingTitle]);

  const fabAnims = useRef([0, 1, 2, 3].map(() => new Animated.Value(0))).current;
  const folderPop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      fabAnims.forEach((a) => a.setValue(1));
      folderPop.setValue(1);
      return;
    }
    folderPop.setValue(0);
    fabAnims.forEach((a) => a.setValue(0));
    Animated.spring(folderPop, {
      toValue: 1,
      friction: 8,
      tension: 118,
      useNativeDriver: true,
    }).start();
    Animated.stagger(
      48,
      fabAnims.map((a) =>
        Animated.spring(a, {
          toValue: 1,
          friction: 7,
          tension: 132,
          useNativeDriver: true,
        })
      )
    ).start();
  }, [card.id, reduceMotion]);

  const commitTitle = useCallback(() => {
    if (!editingTitleRef.current) return;
    editingTitleRef.current = false;
    const t = titleDraftRef.current.trim() || 'Папка';
    onSaveTitle(t);
    setEditingTitle(false);
  }, [onSaveTitle]);

  useEffect(() => {
    if (!editingTitle) return;
    const eventName = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const sub = Keyboard.addListener(eventName, () => {
      commitTitle();
    });
    return () => sub.remove();
  }, [editingTitle, commitTitle]);

  const displayTitle = card.title?.trim() || 'Папка';

  const fabBlue = colors.blue;
  const fabGreen = isDark ? '#2e7d32' : '#43a047';
  const fabPurple = isDark ? '#6a1b9a' : '#8e24aa';
  const fabIndigo = isDark ? '#3949ab' : '#5c6bc0';

  return (
    <Pressable
      style={{ flex: 1, backgroundColor: modalBackdrop }}
      onPress={() => {
        if (editingTitle) {
          Keyboard.dismiss();
          commitTitle();
          return;
        }
        onClose();
      }}
    >
      <View style={{ flex: 1 }} pointerEvents="box-none">
        <View
          style={{
            position: 'absolute',
            top: topInset + 6,
            left: 0,
            right: 0,
            zIndex: 20,
            alignItems: 'center',
            paddingHorizontal: 20,
          }}
          pointerEvents="box-none"
        >
          {editingTitle ? (
            <TextInput
              value={titleDraft}
              onChangeText={setTitleDraft}
              autoFocus
              selectTextOnFocus
              onBlur={commitTitle}
              onSubmitEditing={commitTitle}
              returnKeyType="done"
              placeholder="Название папки"
              placeholderTextColor={colors.muted}
              style={{
                fontSize: 20,
                fontWeight: '800',
                color: colors.text,
                textAlign: 'center',
                minWidth: Math.min(280, winW - 48),
                maxWidth: winW - 40,
                paddingVertical: 10,
                paddingHorizontal: 14,
                borderRadius: 14,
                backgroundColor: modalSurface(colors.card),
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.blue,
              }}
            />
          ) : (
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                setTitleDraft(card.title ?? '');
                setEditingTitle(true);
              }}
              style={{
                paddingVertical: 10,
                paddingHorizontal: 16,
                borderRadius: 14,
                maxWidth: winW - 32,
              }}
            >
              <Text
                style={{
                  fontSize: 20,
                  fontWeight: '800',
                  color: '#ffffff',
                  textAlign: 'center',
                }}
                numberOfLines={2}
              >
                {displayTitle}
              </Text>
            </Pressable>
          )}
          <Text style={{ fontSize: 13, color: 'rgba(255,255,255,0.72)', marginTop: 4 }}>
            {folderItems.length} во вложении
          </Text>
        </View>

        <View
          style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 88 }}
          pointerEvents="box-none"
        >
          <Pressable style={{ alignItems: 'center' }} onPress={() => undefined}>
            <Animated.View
              style={{
                opacity: folderPop,
                transform: [
                  {
                    scale: folderPop.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.9, 1],
                    }),
                  },
                ],
              }}
            >
              <View
                style={{
                  width: 136,
                  height: 112,
                  borderRadius: 18,
                  backgroundColor: '#eceff4',
                  overflow: 'hidden',
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.border,
                  shadowColor: '#000',
                  shadowOpacity: 0.12,
                  shadowRadius: 10,
                  elevation: 6,
                }}
              >
                {Array.from({ length: Math.min(3, folderItems.length) }).map((_, i) => {
                  const layers = Math.min(3, folderItems.length);
                  const di = layers - 1 - i;
                  const bg = folderItems[i]!.color ?? '#ffffff';
                  return (
                    <View
                      key={`folder-layer-${i}`}
                      style={{
                        position: 'absolute',
                        left: 10 + di * 5,
                        top: 10 + di * 5,
                        width: 116 - di * 8,
                        height: 78 - di * 4,
                        borderRadius: 10,
                        backgroundColor: bg,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: 'rgba(0,0,0,0.08)',
                      }}
                    />
                  );
                })}
              </View>
            </Animated.View>

            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: 14,
                marginTop: 20,
                maxWidth: 360,
                paddingHorizontal: 12,
              }}
            >
              {[
                {
                  key: 'pin',
                  bg: fabBlue,
                  icon: (isPinned ? 'pin-outline' : 'pin') as React.ComponentProps<typeof Ionicons>['name'],
                  label: isPinned ? 'Открепить' : 'Закрепить',
                  onPress: onPinPress,
                },
                {
                  key: 'dup',
                  bg: fabGreen,
                  icon: 'copy-outline' as React.ComponentProps<typeof Ionicons>['name'],
                  label: 'Копия',
                  onPress: onDuplicate,
                },
                {
                  key: 'move',
                  bg: fabPurple,
                  icon: 'arrow-forward-circle-outline' as React.ComponentProps<typeof Ionicons>['name'],
                  label: 'На доску',
                  onPress: onMoveBoard,
                },
                {
                  key: 'ungroup',
                  bg: fabIndigo,
                  icon: 'layers-outline' as React.ComponentProps<typeof Ionicons>['name'],
                  label: 'Разгрупп.',
                  onPress: onUngroup,
                },
              ].map((fab, i) => (
                <Animated.View
                  key={fab.key}
                  style={{
                    opacity: fabAnims[i],
                    transform: [
                      {
                        translateY: fabAnims[i].interpolate({
                          inputRange: [0, 1],
                          outputRange: [40, 0],
                        }),
                      },
                    ],
                  }}
                >
                  <Pressable
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      fab.onPress();
                    }}
                    style={{
                      width: 76,
                      height: 76,
                      borderRadius: 38,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: fab.bg,
                      shadowColor: '#000',
                      shadowOpacity: 0.18,
                      shadowRadius: 8,
                      elevation: 10,
                    }}
                  >
                    <Ionicons name={fab.icon} size={26} color="#ffffff" />
                    <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700', marginTop: 4, textAlign: 'center' }}>
                      {fab.label}
                    </Text>
                  </Pressable>
                </Animated.View>
              ))}
            </View>
          </Pressable>
        </View>

        <Pressable
          onPress={() => {
            if (editingTitle) {
              Keyboard.dismiss();
              commitTitle();
            }
            onClose();
          }}
          style={{ position: 'absolute', bottom: bottomInset + 12, alignSelf: 'center', paddingVertical: 10 }}
        >
          <Text style={{ color: colors.muted, fontWeight: '700' }}>Закрыть</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

export function JournalScreen() {
  const { colors, tokens, isDark, softUi, modalBackdrop, modalSurface } = useTheme();
  const {
    boardLinkAnimationsEnabled,
    setBoardLinkAnimationsEnabled,
    boardSimplifiedMode,
    setBoardSimplifiedMode,
    reduceMotion: prefsReduceMotion,
  } = usePrefs();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);
  const navigation = useNavigation<JournalScreenNav>();
  const { width: winW, height: winH } = useWindowDimensions();
  const [tab, setTab] = useState<'notes' | 'board'>('notes');
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const [notes, setNotes] = useState<JournalNote[]>([]);
  const [noteCategories, setNoteCategories] = useState<JournalNoteCategory[]>([]);
  /** Папки и порядок строк во вкладке «Заметки» (категория «Все», без поиска). */
  const [noteListFolders, setNoteListFolders] = useState<JournalNoteListFolder[]>([]);
  const [noteListLayout, setNoteListLayout] = useState<JournalNoteListLayoutEntry[]>([]);
  const [noteListFolderRename, setNoteListFolderRename] = useState<{
    id: string;
    titleDraft: string;
  } | null>(null);
  /** Раскрытая папка в списке «Все»: заметки показываются под строкой папки, без модалки. */
  const [expandedNoteListFolderId, setExpandedNoteListFolderId] = useState<string | null>(null);
  /** Подсветка папки при перетаскивании заметки (drop в эту папку). */
  const [notesDragHoverFolderId, setNotesDragHoverFolderId] = useState<string | null>(null);
  const notesDragHoverFolderIdRef = useRef<string | null>(null);
  const notesDragFromRef = useRef<{ kind: 'note' | 'folder'; index: number; key: string } | null>(null);
  /** Строки без заголовков секций — для сравнения до/после DnD. */
  const notesDraggableRowsRef = useRef<NotesDraggableRow[]>([]);
  const notesDraggableDisplayRowsRef = useRef<NotesDraggableRow[]>([]);
  const notesDraggableDisplayBeforeDragRef = useRef<NotesDraggableRow[] | null>(null);
  const [selectedNoteCategoryId, setSelectedNoteCategoryId] = useState<string>('all');
  const [noteCategoryPickerOpen, setNoteCategoryPickerOpen] = useState(false);
  const [noteCategoryManageOpen, setNoteCategoryManageOpen] = useState(false);
  const [noteCategoryEdit, setNoteCategoryEdit] = useState<{ id: string; titleDraft: string } | null>(null);
  const [categoryEditFabShown, setCategoryEditFabShown] = useState(false);
  const categoryFabAnim = useRef(new Animated.Value(0)).current;
  const [noteCreateKindModalOpen, setNoteCreateKindModalOpen] = useState(false);
  const [newNoteCategoryTitle, setNewNoteCategoryTitle] = useState('');
  const [noteCreateCategoryModalOpen, setNoteCreateCategoryModalOpen] = useState(false);
  const [notesListViewportH, setNotesListViewportH] = useState(0);
  const [boards, setBoards] = useState<BoardRecord[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<string>('');
  const [archivedBoards, setArchivedBoards] = useState<BoardRecord[]>([]);
  const [newBoardModalOpen, setNewBoardModalOpen] = useState(false);
  const [boardCanvasBgModalOpen, setBoardCanvasBgModalOpen] = useState(false);
  const [boardCanvasBgTab, setBoardCanvasBgTab] = useState<'color' | 'texture'>('color');
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [newBoardStandardMode, setNewBoardStandardMode] = useState(true);
  const [newBoardCustomWidth, setNewBoardCustomWidth] = useState(String(BOARD_WORK_W));
  const [newBoardCustomHeight, setNewBoardCustomHeight] = useState(String(BOARD_WORK_H));
  /** Долгое нажатие на вкладку: название и объекты; листание между досками свайпом. */
  const [boardEditSession, setBoardEditSession] = useState<{
    boardId: string;
    titleById: Record<string, string>;
  } | null>(null);
  /** Горизонтальная карусель редактирования досок (FlatList — цикл и вложенный скролл стабильнее PagerView). */
  const boardEditCarouselListRef = useRef<FlatList<{ key: string; board: BoardRecord }> | null>(null);
  const [boardEditCarouselPageW, setBoardEditCarouselPageW] = useState(0);
  const boardEditCarouselInitRef = useRef(false);
  /** Предотвращает повторный onMomentumScrollEnd при scrollToOffset (кольцо). */
  const boardEditCarouselSyncingRef = useRef(false);
  const [boardWidgetPickerOpen, setBoardWidgetPickerOpen] = useState(false);
  /** Краткая подсветка объекта на холсте после «посмотреть» из модалки вкладки. */
  const [boardSpotlight, setBoardSpotlight] = useState<{ kind: BoardEditObjectKind; id: string } | null>(null);
  const [boardImagePreviewUri, setBoardImagePreviewUri] = useState<string | null>(null);
  const [noteSearchQuery, setNoteSearchQuery] = useState('');
  const [undoDeletePayload, setUndoDeletePayload] = useState<{ note: JournalNote; events: BoardEvent[] } | null>(null);
  const undoDeleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [events, setEvents] = useState<BoardEvent[]>([]);
  /** Временное расширение холста при черновом штрихе у края (до фиксации штриха). */
  const [boardDrawingPad, setBoardDrawingPad] = useState({ dw: 0, dh: 0 });
  const [boardDrawHintVisible, setBoardDrawHintVisible] = useState(false);

  const setCards = useCallback(
    (updater: SetStateAction<BoardCard[]>) => {
      const ts = new Date().toISOString();
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== activeBoardId) return b;
          const nextCards = typeof updater === 'function' ? updater(b.cards) : updater;
          return { ...b, cards: nextCards, updatedAt: ts };
        })
      );
    },
    [activeBoardId]
  );

  const setEdges = useCallback(
    (updater: SetStateAction<BoardEdge[]>) => {
      const ts = new Date().toISOString();
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== activeBoardId) return b;
          const nextEdges = typeof updater === 'function' ? updater(b.edges) : updater;
          return { ...b, edges: nextEdges, updatedAt: ts };
        })
      );
    },
    [activeBoardId]
  );

  const setXyCharts = useCallback(
    (updater: SetStateAction<BoardXYChart[]>) => {
      const ts = new Date().toISOString();
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== activeBoardId) return b;
          const cur = b.xyCharts ?? [];
          const next = typeof updater === 'function' ? updater(cur) : updater;
          return { ...b, xyCharts: next, updatedAt: ts };
        })
      );
    },
    [activeBoardId]
  );

  const setMathBlocks = useCallback(
    (updater: SetStateAction<BoardMathBlock[]>) => {
      const ts = new Date().toISOString();
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== activeBoardId) return b;
          const cur = b.mathBlocks ?? [];
          const next = typeof updater === 'function' ? updater(cur) : updater;
          return { ...b, mathBlocks: next, updatedAt: ts };
        })
      );
    },
    [activeBoardId]
  );

  const setBoardTables = useCallback(
    (updater: SetStateAction<BoardTableBlock[]>) => {
      const ts = new Date().toISOString();
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== activeBoardId) return b;
          const cur = b.boardTables ?? [];
          const next = typeof updater === 'function' ? updater(cur) : updater;
          return { ...b, boardTables: next, updatedAt: ts };
        })
      );
    },
    [activeBoardId]
  );

  const setBoardWidgets = useCallback(
    (updater: SetStateAction<BoardWidget[]>) => {
      const ts = new Date().toISOString();
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== activeBoardId) return b;
          const cur = b.boardWidgets ?? [];
          const next = typeof updater === 'function' ? updater(cur) : updater;
          return { ...b, boardWidgets: next, updatedAt: ts };
        })
      );
    },
    [activeBoardId]
  );

  const commitBoardDrawingStroke = useCallback(
    (stroke: BoardDrawingStroke) => {
      setBoardDrawingPad({ dw: 0, dh: 0 });
      const ts = new Date().toISOString();
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== activeBoardId) return b;
          const cur = (b.boardDrawings ?? []).filter((s) => s.tool === 'pen');
          if (stroke.tool === 'eraser') {
            const next = applyEraserToPenStrokes(cur, stroke);
            return { ...b, boardDrawings: next, updatedAt: ts };
          }
          return { ...b, boardDrawings: [...cur, stroke], updatedAt: ts };
        })
      );
    },
    [activeBoardId]
  );

  const clearBoardDrawings = useCallback(() => {
    setBoardDrawingPad({ dw: 0, dh: 0 });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const ts = new Date().toISOString();
    setBoards((prev) =>
      prev.map((b) => (b.id === activeBoardId ? { ...b, boardDrawings: [], updatedAt: ts } : b))
    );
  }, [activeBoardId]);

  const cards = useMemo(
    () => boards.find((b) => b.id === activeBoardId)?.cards ?? [],
    [boards, activeBoardId]
  );
  const edges = useMemo(
    () => boards.find((b) => b.id === activeBoardId)?.edges ?? [],
    [boards, activeBoardId]
  );
  const xyCharts = useMemo(
    () => boards.find((b) => b.id === activeBoardId)?.xyCharts ?? [],
    [boards, activeBoardId]
  );
  const mathBlocks = useMemo(
    () => boards.find((b) => b.id === activeBoardId)?.mathBlocks ?? [],
    [boards, activeBoardId]
  );
  const boardTables = useMemo(
    () => boards.find((b) => b.id === activeBoardId)?.boardTables ?? [],
    [boards, activeBoardId]
  );
  const boardWidgets = useMemo(
    () => boards.find((b) => b.id === activeBoardId)?.boardWidgets ?? [],
    [boards, activeBoardId]
  );
  const boardDrawings = useMemo(
    () =>
      (boards.find((b) => b.id === activeBoardId)?.boardDrawings ?? []).filter((s) => s.tool === 'pen'),
    [boards, activeBoardId]
  );

  const activeBoardRecord = useMemo(
    () => boards.find((b) => b.id === activeBoardId),
    [boards, activeBoardId]
  );
  const boardSimplifiedAvailable = !(activeBoardRecord?.disableSimplifiedToggle ?? false);
  const boardSimplifiedActive = boardSimplifiedAvailable && boardSimplifiedMode;
  const boardWorkBounds = useMemo(
    () => ({
      w: boardSimplifiedActive ? BOARD_WORK_W_LITE : (activeBoardRecord?.baseWidth ?? BOARD_WORK_W),
      h: boardSimplifiedActive ? BOARD_WORK_H_LITE : (activeBoardRecord?.baseHeight ?? BOARD_WORK_H),
    }),
    [boardSimplifiedActive, activeBoardRecord?.baseWidth, activeBoardRecord?.baseHeight]
  );
  const boardCanvasBgResolved = useMemo(
    () => boardCanvasBackgroundColor(activeBoardRecord?.canvasBackgroundId, isDark),
    [activeBoardRecord?.canvasBackgroundId, isDark]
  );
  const boardCanvasTexturePattern = useMemo(
    () => boardCanvasBackgroundTexturePattern(activeBoardRecord?.canvasBackgroundId),
    [activeBoardRecord?.canvasBackgroundId]
  );

  useEffect(() => {
    if (!boardCanvasBgModalOpen) return;
    const id = activeBoardRecord?.canvasBackgroundId ?? 'default';
    const opt = BOARD_CANVAS_BACKGROUND_OPTIONS.find((o) => o.id === id);
    setBoardCanvasBgTab(opt?.kind === 'texture' ? 'texture' : 'color');
  }, [boardCanvasBgModalOpen, activeBoardRecord?.canvasBackgroundId]);

  const cardIdsWithWholeStickyEventReminders = useMemo(() => {
    const s = new Set<string>();
    for (const e of events) {
      if (e.cardId && !e.xyChartId && !e.stickyEmbedTarget) s.add(e.cardId);
    }
    return s;
  }, [events]);

  const stickyEmbedEventReminderKeys = useMemo(() => {
    const s = new Set<string>();
    for (const e of events) {
      if (e.cardId && !e.xyChartId && (e.stickyEmbedTarget || e.stickyEmbedItemId)) {
        if (e.stickyEmbedItemId) s.add(`${e.cardId}:${e.stickyEmbedItemId}`);
        if (e.stickyEmbedTarget) s.add(`${e.cardId}:${e.stickyEmbedTarget}`);
      }
    }
    return s;
  }, [events]);

  const xyChartIdsWithEventReminders = useMemo(() => {
    const s = new Set<string>();
    for (const e of events) {
      if (e.xyChartId) s.add(e.xyChartId);
    }
    return s;
  }, [events]);

  const xyChartUndoStackRef = useRef<BoardXYChart[][]>([]);
  const xyChartRedoStackRef = useRef<BoardXYChart[][]>([]);
  const xyChartShotRefs = useRef<Record<string, InstanceType<typeof ViewShot> | null>>({});

  useEffect(() => {
    xyChartUndoStackRef.current = [];
    xyChartRedoStackRef.current = [];
  }, [activeBoardId]);

  const pushXyUndoSnapshot = useCallback((list: BoardXYChart[]) => {
    xyChartUndoStackRef.current.push(JSON.parse(JSON.stringify(list)));
    xyChartRedoStackRef.current = [];
    if (xyChartUndoStackRef.current.length > 45) xyChartUndoStackRef.current.shift();
  }, []);

  const [loaded, setLoaded] = useState(false);
  const [scrollLocked, setScrollLocked] = useState(false);
  /** Какой объект доски сейчас перетаскивают (подсветка). */
  const [boardDraggingId, setBoardDraggingId] = useState<string | null>(null);
  /** Карта под курсором при перетаскивании — зона слияния (подсветка). */
  const [boardMergeHoverTarget, setBoardMergeHoverTarget] = useState<BoardMergeHoverTarget | null>(null);
  const mergeHoverPrevRef = useRef<string | null>(null);
  const boardItemDragActive = useCallback((id: string, active: boolean) => {
    setScrollLocked(active);
    setBoardDraggingId(active ? id : null);
    if (active) {
      setBoardWidgetWeatherDropdownId(null);
      setBoardWidgetNewsDropdownId(null);
    }
  }, []);
  const [linkActive, setLinkActive] = useState(false);
  const linkActiveRef = useRef(linkActive);
  linkActiveRef.current = linkActive;
  const [linkSource, setLinkSource] = useState<{ kind: BoardEdgeEndpointKind; id: string } | null>(null);
  const [boardDrawingMode, setBoardDrawingMode] = useState(false);
  const [boardDrawingTool, setBoardDrawingTool] = useState<'pen' | 'eraser'>('pen');
  const [boardDrawingColor, setBoardDrawingColor] = useState('#2563eb');
  const [boardDrawingWidth, setBoardDrawingWidth] = useState(3.5);
  /** Панель инструментов: скрыта крестиком, пока режим рисования включён. */
  const [boardDrawingPanelVisible, setBoardDrawingPanelVisible] = useState(true);
  const [boardDrawingPanelPos, setBoardDrawingPanelPos] = useState<{ x: number; y: number } | null>(null);
  const [boardDrawingPanelW, setBoardDrawingPanelW] = useState(BOARD_DRAW_PANEL_W_DEFAULT);
  const [boardDrawingPanelH, setBoardDrawingPanelH] = useState(260);
  const drawingFabLongPressConsumedRef = useRef(false);
  const drawToolbarAnim = useSharedValue(0);
  /** Смещение перетаскиваемого объекта доски — чтобы линии связей шли за ним. */
  const [stickyEdgeDragOffset, setStickyEdgeDragOffset] = useState<BoardEdgeDragOffsetPayload>(null);
  const stickyDragPendingRef = useRef<BoardEdgeDragOffsetPayload | null>(null);
  const stickyDragRafRef = useRef<number | null>(null);
  const [noteModal, setNoteModal] = useState<JournalNote | null>(null);
  /** В модалке заметки: полный список папок вместо первых четырёх. */
  const [noteModalFolderListExpanded, setNoteModalFolderListExpanded] = useState(false);
  /** Подмодалка быстрого меню заметки: выбор папки или доски. */
  const [noteQuickSubModal, setNoteQuickSubModal] = useState<null | 'folder' | 'board'>(null);
  const [noteDetailModal, setNoteDetailModal] = useState<JournalNote | null>(null);
  const [noteQuickMenu, setNoteQuickMenu] = useState<JournalNote | null>(null);
  useEffect(() => {
    if (!noteQuickMenu) setNoteQuickSubModal(null);
  }, [noteQuickMenu]);
  const [stickyModal, setStickyModal] = useState<BoardCard | null>(null);
  const documentAddTargetRef = useRef<{ kind: 'board'; card: BoardCard } | { kind: 'stickyModal' } | null>(null);
  const [documentAddSheetOpen, setDocumentAddSheetOpen] = useState(false);
  const pendingWordCreateTargetRef = useRef<{ kind: 'board'; card: BoardCard } | { kind: 'stickyModal' } | null>(null);
  const [wordCreateNameModalOpen, setWordCreateNameModalOpen] = useState(false);
  const [wordCreateNameDraft, setWordCreateNameDraft] = useState('Новый документ');
  const [eventModal, setEventModal] = useState<{
    open: boolean;
    title: string;
    cardId?: string;
    xyChartId?: string;
    stickyEmbedTarget?: StickyEmbedKind;
    stickyEmbedItemId?: string;
    boardWidgetId?: string;
    /** Таблица/фото в модалке — только для «отдельного» события, не при привязке к стикеру. */
    showBoardExtras: boolean;
    boardTableCols: number;
    boardTableRows: number;
  }>({ open: false, title: '', showBoardExtras: false, boardTableCols: 4, boardTableRows: 4 });
  const [noteReminderDraft, setNoteReminderDraft] = useState<ReminderScheduleDraft>(() => reminderDraftFromNote(null));
  const [eventReminderDraft, setEventReminderDraft] = useState<ReminderScheduleDraft>(() => reminderDraftFromNote(null));
  const noteModalScrollRef = useRef<React.ComponentRef<typeof GHScrollView> | null>(null);
  /** RN ScrollView (не RNGH): иначе Pan «часов» не может заблокировать внешний скролл через blocksExternalGesture. */
  const eventModalScrollRef = useRef<ScrollView | null>(null);
  const [stickyActionsCard, setStickyActionsCard] = useState<BoardCard | null>(null);
  const [xyChartActionsChart, setXyChartActionsChart] = useState<BoardXYChart | null>(null);
  const [mathBlockActionsBlock, setMathBlockActionsBlock] = useState<BoardMathBlock | null>(null);
  const [mathBlockEditModal, setMathBlockEditModal] = useState<BoardMathBlock | null>(null);
  const [boardTableActionsBlock, setBoardTableActionsBlock] = useState<BoardTableBlock | null>(null);
  const [tableBlockEditModal, setTableBlockEditModal] = useState<BoardTableBlock | null>(null);
  /** Выбор доски для переноса стикера или графика X–Y. */
  const [pickBoardForMove, setPickBoardForMove] = useState<
    | null
    | { kind: 'card'; card: BoardCard }
    | { kind: 'xy'; chart: BoardXYChart }
    | { kind: 'math'; block: BoardMathBlock }
    | { kind: 'table'; block: BoardTableBlock }
    | { kind: 'widget'; widgetId: string }
  >(null);
  /** Долгое нажатие на виджет доски — те же действия, что у стикера (плюс города для погоды). */
  const [boardWidgetActionsWidgetId, setBoardWidgetActionsWidgetId] = useState<string | null>(null);
  const [boardWidgetWeatherCityDraft, setBoardWidgetWeatherCityDraft] = useState('');
  const [pinAnim, setPinAnim] = useState<{ cardId: string; dir: 'in' | 'out' } | null>(null);
  const pinAnimRef = useRef(pinAnim);
  pinAnimRef.current = pinAnim;

  const [xyPinAnim, setXyPinAnim] = useState<{ chartId: string; dir: 'in' | 'out' } | null>(null);
  const xyPinAnimRef = useRef(xyPinAnim);
  xyPinAnimRef.current = xyPinAnim;

  /** Панель под доской: связи и события (сворачивается, чтобы не терять доступ при прокрутке). */
  const [boardLinksEventsOpen, setBoardLinksEventsOpen] = useState(true);
  /** Холст доски свёрнут — видна только полоска «Доска». */
  const [boardCanvasCollapsed, setBoardCanvasCollapsed] = useState(false);
  /** Полноэкранный режим рабочей области доски (инструменты в FAB). */
  const [boardWorkspaceFullscreen, setBoardWorkspaceFullscreen] = useState(false);
  const [boardToolsFabOpen, setBoardToolsFabOpen] = useState(false);
  /** Долгое нажатие на FAB полноэкрана: чипы под ним «прячутся» в него / обратно. */
  const [boardRightChipsCollapsed, setBoardRightChipsCollapsed] = useState(false);
  /** Подсказки-жесты под стикерами, таблицами, формулами, графиками и виджетами. */
  const [boardItemHintsVisible, setBoardItemHintsVisible] = useState(true);
  /** Показ доп-меню FAB связей (выезд кнопок влево). */
  const [boardLinkFabMenuOpen, setBoardLinkFabMenuOpen] = useState(false);
  /** Подписи к кнопкам меню связей: показываем только в самый первый показ меню. */
  const [boardLinkFabHintPending, setBoardLinkFabHintPending] = useState(true);
  const [boardLinkFabShowHint, setBoardLinkFabShowHint] = useState(false);
  const boardLinkFabMenuAnim = useSharedValue(0);
  const boardRightChipsCollapseAnim = useSharedValue(0);
  const fullscreenFabLongPressConsumedRef = useRef(false);
  const linkFabLongPressConsumedRef = useRef(false);
  /** Временное скрытие отрисовки линий связей на холсте. */
  const [boardLinksVisible, setBoardLinksVisible] = useState(true);

  useEffect(() => {
    if (boardDrawingMode && boardDrawingPanelVisible) {
      drawToolbarAnim.value = 0;
      drawToolbarAnim.value = withTiming(1, { duration: 240 });
    } else {
      drawToolbarAnim.value = withTiming(0, { duration: 160 });
    }
  }, [boardDrawingMode, boardDrawingPanelVisible, drawToolbarAnim]);

  useEffect(() => {
    setBoardDrawingMode(false);
    setBoardDrawingPanelVisible(true);
    setBoardDrawingPanelPos(null);
    setBoardRightChipsCollapsed(false);
    setBoardLinkFabMenuOpen(false);
    setBoardDrawingPad({ dw: 0, dh: 0 });
    setBoardDrawHintVisible(false);
  }, [activeBoardId]);

  useEffect(() => {
    if (!boardDrawingMode) {
      setBoardDrawingPanelPos(null);
      setBoardDrawingPanelW(BOARD_DRAW_PANEL_W_DEFAULT);
      setBoardDrawingPad({ dw: 0, dh: 0 });
      setBoardDrawHintVisible(false);
      return;
    }
    setBoardLinkFabMenuOpen(false);
  }, [boardDrawingMode]);

  useEffect(() => {
    if (!boardDrawingMode || !boardDrawingPanelVisible) return;
    if (boardDrawingPanelPos !== null) return;
    const w = Math.min(BOARD_DRAW_PANEL_W_DEFAULT, winW - 16);
    setBoardDrawingPanelW(w);
    const estH = boardDrawingPanelH;
    setBoardDrawingPanelPos(
      clampBoardDrawingPanelPos(
        8,
        Math.max(insets.top + 48, winH - estH - Math.max(insets.bottom, 12) - 12),
        w,
        estH,
        winW,
        winH,
        insets.top,
        insets.bottom
      )
    );
  }, [
    boardDrawingMode,
    boardDrawingPanelVisible,
    boardDrawingPanelPos,
    winW,
    winH,
    insets.top,
    insets.bottom,
    boardDrawingPanelH,
  ]);

  const boardDrawToolbarAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(drawToolbarAnim.value, [0, 1], [BOARD_DRAW_TOOLBAR_SLIDE_PX, 0]) },
    ],
  }));

  const boardRightChipTops = useMemo(
    () => ({
      link: 10 + BOARD_RIGHT_CHIP_GAP,
      draw: 10 + BOARD_RIGHT_CHIP_GAP * 2,
      hints: 10 + BOARD_RIGHT_CHIP_GAP * 3,
    }),
    []
  );

  const BOARD_FS_CHIP_TOP = 10;

  useEffect(() => {
    boardRightChipsCollapseAnim.value = withSpring(boardRightChipsCollapsed ? 1 : 0, {
      damping: 18,
      stiffness: 220,
      mass: 0.45,
    });
  }, [boardRightChipsCollapsed, boardRightChipsCollapseAnim]);

  useEffect(() => {
    boardLinkFabMenuAnim.value = withSpring(boardLinkFabMenuOpen ? 1 : 0, {
      damping: 18,
      stiffness: 220,
      mass: 0.45,
    });
  }, [boardLinkFabMenuOpen, boardLinkFabMenuAnim]);

  useEffect(() => {
    if (!boardLinkFabMenuOpen) setBoardLinkFabShowHint(false);
  }, [boardLinkFabMenuOpen]);

  const boardRightLinkChipCollapseStyle = useAnimatedStyle(
    () => ({
      transform: [
        {
          translateY: interpolate(boardRightChipsCollapseAnim.value, [0, 1], [
            0,
            -(boardRightChipTops.link - BOARD_FS_CHIP_TOP),
          ]),
        },
        { scale: interpolate(boardRightChipsCollapseAnim.value, [0, 1], [1, 0.32]) },
      ],
      opacity: interpolate(boardRightChipsCollapseAnim.value, [0, 1], [1, 0]),
    }),
    [boardRightChipTops]
  );

  const boardRightDrawChipCollapseStyle = useAnimatedStyle(
    () => ({
      transform: [
        {
          translateY: interpolate(boardRightChipsCollapseAnim.value, [0, 1], [
            0,
            -(boardRightChipTops.draw - BOARD_FS_CHIP_TOP),
          ]),
        },
        { scale: interpolate(boardRightChipsCollapseAnim.value, [0, 1], [1, 0.32]) },
      ],
      opacity: interpolate(boardRightChipsCollapseAnim.value, [0, 1], [1, 0]),
    }),
    [boardRightChipTops]
  );

  const boardRightHintsChipCollapseStyle = useAnimatedStyle(
    () => ({
      transform: [
        {
          translateY: interpolate(boardRightChipsCollapseAnim.value, [0, 1], [
            0,
            -(boardRightChipTops.hints - BOARD_FS_CHIP_TOP),
          ]),
        },
        { scale: interpolate(boardRightChipsCollapseAnim.value, [0, 1], [1, 0.32]) },
      ],
      opacity: interpolate(boardRightChipsCollapseAnim.value, [0, 1], [1, 0]),
    }),
    [boardRightChipTops]
  );

  const boardLinkFabMenuItemStyle1 = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(boardLinkFabMenuAnim.value, [0, 1], [0, -58]) },
      { scale: interpolate(boardLinkFabMenuAnim.value, [0, 1], [0.86, 1]) },
    ],
    opacity: interpolate(boardLinkFabMenuAnim.value, [0, 1], [0, 1]),
  }));
  const boardLinkFabMenuItemStyle2 = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(boardLinkFabMenuAnim.value, [0, 1], [0, -114]) },
      { scale: interpolate(boardLinkFabMenuAnim.value, [0, 1], [0.86, 1]) },
    ],
    opacity: interpolate(boardLinkFabMenuAnim.value, [0, 1], [0, 1]),
  }));
  const boardLinkFabMenuItemStyle3 = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(boardLinkFabMenuAnim.value, [0, 1], [0, -170]) },
      { scale: interpolate(boardLinkFabMenuAnim.value, [0, 1], [0.86, 1]) },
    ],
    opacity: interpolate(boardLinkFabMenuAnim.value, [0, 1], [0, 1]),
  }));

  const boardDrawingPanelPosRef = useRef(boardDrawingPanelPos);
  boardDrawingPanelPosRef.current = boardDrawingPanelPos;
  const boardDrawingPanelWRef = useRef(boardDrawingPanelW);
  boardDrawingPanelWRef.current = boardDrawingPanelW;
  const boardDrawingPanelHRef = useRef(boardDrawingPanelH);
  boardDrawingPanelHRef.current = boardDrawingPanelH;
  const panelDragGrantRef = useRef({ px: 0, py: 0 });
  const panelResizeGrantRef = useRef({ w: 0 });

  const boardDrawingPanelHeaderPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2,
        onPanResponderGrant: () => {
          const p = boardDrawingPanelPosRef.current;
          panelDragGrantRef.current = {
            px: p?.x ?? 8,
            py: p?.y ?? 0,
          };
        },
        onPanResponderMove: (_, g) => {
          const start = panelDragGrantRef.current;
          const nx = start.px + g.dx;
          const ny = start.py + g.dy;
          const w = boardDrawingPanelWRef.current;
          const h = boardDrawingPanelHRef.current;
          setBoardDrawingPanelPos(
            clampBoardDrawingPanelPos(nx, ny, w, h, winW, winH, insets.top, insets.bottom)
          );
        },
      }),
    [winW, winH, insets.top, insets.bottom]
  );

  const boardDrawingPanelResizePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          panelResizeGrantRef.current = { w: boardDrawingPanelWRef.current };
        },
        onPanResponderMove: (_, g) => {
          const start = panelResizeGrantRef.current;
          const maxW = Math.max(BOARD_DRAW_PANEL_W_MIN, winW - 16);
          const nw = Math.min(maxW, Math.max(BOARD_DRAW_PANEL_W_MIN, start.w + g.dx));
          setBoardDrawingPanelW(nw);
          setBoardDrawingPanelPos((p) =>
            p
              ? clampBoardDrawingPanelPos(
                  p.x,
                  p.y,
                  nw,
                  boardDrawingPanelHRef.current,
                  winW,
                  winH,
                  insets.top,
                  insets.bottom
                )
              : p
          );
        },
      }),
    [winW, winH, insets.top, insets.bottom]
  );

  const [boardEmptyMenuSpot, setBoardEmptyMenuSpot] = useState<{ x: number; y: number } | null>(null);
  const [xyChartEditor, setXyChartEditor] = useState<
    null | { mode: 'create'; ax: number; ay: number; chartKind: BoardChartKind } | { mode: 'edit'; chart: BoardXYChart }
  >(null);
  const [xyFormTitle, setXyFormTitle] = useState('');
  const [xyFormDesc, setXyFormDesc] = useState('');
  const [xyFormXL, setXyFormXL] = useState('X');
  const [xyFormYL, setXyFormYL] = useState('Y');
  const [xyFormChartKind, setXyFormChartKind] = useState<BoardChartKind>('line');
  const [xyFormCandlesText, setXyFormCandlesText] = useState(DEFAULT_BOARD_CANDLES_TEXT);
  const [xyFormPieRows, setXyFormPieRows] = useState<
    { id: string; label: string; value: string; color: string }[]
  >(() =>
    defaultPieSegments().map((s, i) => ({
      id: `pie-${i}`,
      label: s.label,
      value: String(s.value),
      color: s.color,
    }))
  );
  const [xyFormSeries, setXyFormSeries] = useState<
    { id: string; label: string; pointsText: string; stroke: string }[]
  >([]);
  const canvasTapCoordsRef = useRef<{ x: number; y: number } | null>(null);
  const [emptyBoardHoldActive, setEmptyBoardHoldActive] = useState(false);
  const emptyBoardHoldAnchorRef = useRef({ x: 0, y: 0 });
  const emptyHoldProgress = useRef(new Animated.Value(0)).current;
  const emptyHoldAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const emptyHoldCompletedRef = useRef(false);
  const emptyBoardLastTapMsRef = useRef(0);
  const [boardExpandedStickyId, setBoardExpandedStickyId] = useState<string | null>(null);
  /** Развёрнутый виджет (калькулятор, котировки) — анимация как у стикера. */
  const [boardExpandedWidgetId, setBoardExpandedWidgetId] = useState<string | null>(null);
  /** Выпадающая панель под виджетом погоды / новостей (как у папки). */
  const [boardWidgetWeatherDropdownId, setBoardWidgetWeatherDropdownId] = useState<string | null>(null);
  const [boardWidgetNewsDropdownId, setBoardWidgetNewsDropdownId] = useState<string | null>(null);
  /** Развёрнутая папка: зона вложений под стопкой на доске. */
  const [boardExpandedFolderId, setBoardExpandedFolderId] = useState<string | null>(null);
  useEffect(() => {
    setBoardExpandedFolderId(null);
    setBoardExpandedWidgetId(null);
    setBoardWidgetWeatherDropdownId(null);
    setBoardWidgetNewsDropdownId(null);
  }, [activeBoardId]);
  const [boardExpandedMathBlockId, setBoardExpandedMathBlockId] = useState<string | null>(null);
  const [boardExpandedTableBlockId, setBoardExpandedTableBlockId] = useState<string | null>(null);
  /** Подменю «Вставить» в модалке стикера. */
  const [stickyInsertMenuOpen, setStickyInsertMenuOpen] = useState(false);
  const [dismissedStickyHints, setDismissedStickyHints] = useState<Set<StickyContentMode>>(() => new Set());
  const [stickyFormatMenuOpen, setStickyFormatMenuOpen] = useState(false);
  /** Подменю у иконок размера / стиля шрифта описания (только режим «текст» или текст под вложением). */
  const [stickyTextFormatSubmenu, setStickyTextFormatSubmenu] = useState<'none' | 'size' | 'style' | 'family'>(
    'none'
  );
  const [stickyTextStatsDetailOpen, setStickyTextStatsDetailOpen] = useState(false);
  const [stickyTextColorRingOpen, setStickyTextColorRingOpen] = useState(false);
  const [stickyBoardCols, setStickyBoardCols] = useState('4');
  const [stickyBoardRows, setStickyBoardRows] = useState('4');
  const [stickySnapshotKindModalOpen, setStickySnapshotKindModalOpen] = useState(false);
  const [stickySnapshotInstrumentModalOpen, setStickySnapshotInstrumentModalOpen] = useState(false);
  const [pendingStickySnapshotKind, setPendingStickySnapshotKind] = useState<'chart' | 'orderbook' | null>(null);
  const [snapshotInstrumentQuery, setSnapshotInstrumentQuery] = useState('');
  const [stickySnapshotLoading, setStickySnapshotLoading] = useState(false);
  const [noteAddTableCols, setNoteAddTableCols] = useState('3');
  const [noteAddTableRows, setNoteAddTableRows] = useState('3');
  const [quickBoardTableOpen, setQuickBoardTableOpen] = useState(false);
  const [quickBoardTableCols, setQuickBoardTableCols] = useState('4');
  const [quickBoardTableRows, setQuickBoardTableRows] = useState('4');
  const boardZoomRef = useRef<BoardZoomCanvasHandle | null>(null);
  /** Холст с transform (pan/zoom) — для перевода касаний рисования в координаты холста. */
  const boardTransformRef = useRef<View | null>(null);
  const boardViewportRef = useRef<BoardViewportScreenRect | null>(null);
  const onBoardViewportScreenRect = useCallback((r: BoardViewportScreenRect) => {
    boardViewportRef.current = r;
  }, []);

  const persistDismissStickyHint = useCallback((mode: StickyContentMode) => {
    setDismissedStickyHints((prev) => {
      if (prev.has(mode)) return prev;
      const next = new Set(prev);
      next.add(mode);
      void AsyncStorage.setItem(STICKY_HINTS_STORAGE_KEY, JSON.stringify([...next]));
      return next;
    });
  }, []);

  const auraGlow = useMemo(
    () => (isDark ? 'rgba(130,180,255,0.48)' : 'rgba(33,150,243,0.4)'),
    [isDark]
  );

  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(STICKY_HINTS_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed)) return;
        const s = new Set<StickyContentMode>();
        for (const x of parsed) {
          if (x === 'text' || x === 'numbered' || x === 'tasks') s.add(x);
        }
        setDismissedStickyHints(s);
      } catch {
        /* ignore */
      }
    })();
  }, []);

  useEffect(() => {
    void ensureJournalNotificationPermission();
  }, []);

  useEffect(() => {
    if (tab !== 'board') setBoardWorkspaceFullscreen(false);
  }, [tab]);
  useEffect(() => {
    if (boardCanvasCollapsed) setBoardWorkspaceFullscreen(false);
  }, [boardCanvasCollapsed]);

  /** В полноэкране доски убираем шапку Drawer («Ежедневник»), остаются только вкладки-папки и холст. */
  useLayoutEffect(() => {
    const hideHeader = tab === 'board' && boardWorkspaceFullscreen;
    navigation.setOptions({ headerShown: !hideHeader });
  }, [navigation, tab, boardWorkspaceFullscreen]);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const [d, tabPref] = await Promise.all([loadJournal(), consumeJournalOpenTabPreference()]);
        const pendingCard = takePendingBoardCard();
        const pendingNote = takePendingJournalNote();
        const mergedNotes = pendingNote ? [pendingNote, ...d.notes] : d.notes;
        setNotes(mergedNotes);
        setNoteCategories(d.noteCategories ?? []);
        const folders = d.noteListFolders ?? [];
        setNoteListFolders(folders);
        const baseLayout =
          d.noteListLayout && d.noteListLayout.length > 0
            ? d.noteListLayout
            : buildInitialNoteListLayout(d.notes);
        const layoutWithPending = pendingNote
          ? [
              { type: 'note' as const, id: pendingNote.id },
              ...baseLayout.filter((e) => !(e.type === 'note' && e.id === pendingNote.id)),
            ]
          : baseLayout;
        setNoteListLayout(
          reconcileNoteListLayout(layoutWithPending, mergedNotes, folders.map((f) => f.id))
        );
        if (pendingCard) {
          setBoards(
            d.boards.map((b) =>
              b.id === d.activeBoardId
                ? { ...b, cards: [...b.cards, pendingCard], updatedAt: new Date().toISOString() }
                : b
            )
          );
        } else {
          setBoards(d.boards);
        }
        setActiveBoardId(d.activeBoardId);
        setArchivedBoards(d.archivedBoards);
        setEvents(d.events);
        setLoaded(true);
        if (pendingCard) setTab('board');
        else if (pendingNote) setTab('notes');
        else if (tabPref) setTab(tabPref);
      })();
      return () => {
        navigation.setOptions({ headerShown: true });
      };
    }, [navigation])
  );

  useEffect(() => {
    if (!loaded) return;
    void saveJournal({
      version: 2,
      notes,
      noteCategories,
      noteListFolders,
      noteListLayout,
      boards,
      activeBoardId,
      archivedBoards,
      events,
    });
  }, [loaded, notes, noteCategories, noteListFolders, noteListLayout, boards, activeBoardId, archivedBoards, events]);

  useEffect(() => {
    if (!loaded) return;
    void syncJournalEventNotifications(events);
  }, [loaded, events]);
  useEffect(() => {
    if (!loaded) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        // Пересинхронизируем локальные триггеры после возврата в приложение:
        // если пользователь менял системное время/часовой пояс, расписание обновится.
        void syncJournalEventNotifications(events);
      }
    });
    return () => sub.remove();
  }, [loaded, events]);

  useEffect(() => {
    if (selectedNoteCategoryId === 'all') return;
    if (noteCategories.some((c) => c.id === selectedNoteCategoryId)) return;
    setSelectedNoteCategoryId('all');
  }, [selectedNoteCategoryId, noteCategories]);

  useEffect(() => {
    if (stickyModal != null) return;
    setStickyFormatMenuOpen(false);
    setStickyInsertMenuOpen(false);
    setStickyTextFormatSubmenu('none');
    setStickyTextStatsDetailOpen(false);
    setStickyTextColorRingOpen(false);
  }, [stickyModal]);

  useEffect(() => {
    setStickyEdgeDragOffset(null);
  }, [activeBoardId]);

  useEffect(() => {
    if (!stickyModal) return;
    const hasEmb = getCardEmbeds(stickyModal).length > 0;
    const showDesc = hasEmb || (stickyModal.contentMode ?? 'text') === 'text';
    if (!showDesc) setStickyTextFormatSubmenu('none');
  }, [stickyModal]);

  useEffect(() => {
    if (!xyChartEditor) return;
    if (xyChartEditor.mode === 'edit') {
      const c = xyChartEditor.chart;
      setXyFormTitle(c.title);
      setXyFormDesc(c.description);
      setXyFormXL(c.xAxisLabel);
      setXyFormYL(c.yAxisLabel);
      setXyFormChartKind(getBoardChartKind(c));
      setXyFormSeries(formatBoardXYChartSeriesForEditor(getBoardXYChartSeries(c)));
      setXyFormCandlesText(boardCandlesToText(getBoardCandles(c)));
      setXyFormPieRows(
        getBoardPieSegments(c).map((s, i) => ({
          id: `pie-${c.id}-${i}`,
          label: s.label,
          value: String(s.value),
          color: s.color,
        }))
      );
    } else {
      const k = xyChartEditor.chartKind;
      setXyFormTitle(k === 'candle' ? 'Свечи' : k === 'pie' ? 'Доли' : 'График');
      setXyFormDesc('');
      setXyFormXL(k === 'candle' ? 'Период' : k === 'pie' ? 'Категория' : 'X');
      setXyFormYL(k === 'candle' ? 'Цена' : k === 'pie' ? 'Значение' : 'Y');
      setXyFormChartKind(k);
      setXyFormSeries([
        {
          id: newId('xys'),
          label: 'Серия 1',
          pointsText: '0 0\n1 2\n2 1\n3 3',
          stroke: BOARD_XY_DEFAULT_SERIES_COLORS[0],
        },
      ]);
      setXyFormCandlesText(DEFAULT_BOARD_CANDLES_TEXT);
      setXyFormPieRows(
        defaultPieSegments().map((s, i) => ({
          id: `${newId('pie')}-${i}`,
          label: s.label,
          value: String(s.value),
          color: s.color,
        }))
      );
    }
  }, [xyChartEditor]);

  useEffect(() => {
    if (!stickyModal) return;
    const tableEmb = getCardEmbeds(stickyModal).find((it) => it.payload.kind === 'table' && it.payload.table);
    const t = tableEmb?.payload.kind === 'table' ? tableEmb.payload.table : undefined;
    if (t) {
      setStickyBoardCols(String(t.headers.length));
      setStickyBoardRows(String(t.rows.length));
    } else {
      setStickyBoardCols('4');
      setStickyBoardRows('4');
    }
  }, [stickyModal]);

  useEffect(() => {
    if (!noteModal) return;
    const t = noteModal.stickyEmbed?.table;
    if (t) {
      setNoteAddTableCols(String(t.headers.length));
      setNoteAddTableRows(String(t.rows.length));
    }
  }, [noteModal?.stickyEmbed?.table]);

  useEffect(() => {
    if (!noteModal?.stickyEmbed?.table) {
      setNoteAddTableCols('3');
      setNoteAddTableRows('3');
    }
  }, [noteModal?.id]);

  const noteModalIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!noteModal) {
      noteModalIdRef.current = null;
      return;
    }
    if (noteModalIdRef.current !== noteModal.id) {
      noteModalIdRef.current = noteModal.id;
      setNoteReminderDraft(reminderDraftFromNote(noteModal));
    }
  }, [noteModal]);

  useEffect(() => {
    setNoteModalFolderListExpanded(false);
  }, [noteModal?.id]);

  useEffect(() => {
    if (stickyModal != null) {
      setBoardExpandedStickyId(null);
      setBoardExpandedMathBlockId(null);
      setBoardExpandedTableBlockId(null);
    }
  }, [stickyModal]);

  useEffect(() => {
    if (linkActive) {
      setBoardExpandedStickyId(null);
      setBoardExpandedMathBlockId(null);
      setBoardExpandedTableBlockId(null);
    }
  }, [linkActive]);

  const canvasSize = useMemo(() => {
    const boardBaseW = activeBoardRecord?.baseWidth ?? BOARD_WORK_W;
    const boardBaseH = activeBoardRecord?.baseHeight ?? BOARD_WORK_H;
    const baseW = boardSimplifiedActive ? BOARD_WORK_W_LITE : boardBaseW;
    const baseH = boardSimplifiedActive ? BOARD_WORK_H_LITE : boardBaseH;
    const padX = 48;
    const padY = 56;
    const hasItems =
      cards.length > 0 ||
      xyCharts.length > 0 ||
      mathBlocks.length > 0 ||
      boardTables.length > 0 ||
      boardWidgets.length > 0;

    if (!hasItems && boardDrawings.length === 0) {
      return { w: baseW, h: baseH };
    }

    let minX = 0;
    let minY = 0;
    let maxR = Math.max(baseW, CANVAS_MIN_W);
    let maxB = baseH;

    if (hasItems) {
      for (const c of cards) {
        minX = Math.min(minX, c.x);
        minY = Math.min(minY, c.y);
      }
      for (const ch of xyCharts) {
        minX = Math.min(minX, ch.x);
        minY = Math.min(minY, ch.y);
      }
      for (const m of mathBlocks) {
        minX = Math.min(minX, m.x);
        minY = Math.min(minY, m.y);
      }
      for (const t of boardTables) {
        minX = Math.min(minX, t.x);
        minY = Math.min(minY, t.y);
      }
      for (const bw of boardWidgets) {
        minX = Math.min(minX, bw.x);
        minY = Math.min(minY, bw.y);
      }
      for (const c of cards) {
        maxR = Math.max(maxR, c.x + c.w);
        maxB = Math.max(maxB, c.y + c.h);
      }
      for (const ch of xyCharts) {
        maxR = Math.max(maxR, ch.x + ch.w);
        maxB = Math.max(maxB, ch.y + ch.h);
      }
      for (const m of mathBlocks) {
        maxR = Math.max(maxR, m.x + m.w);
        maxB = Math.max(maxB, m.y + m.h);
      }
      for (const t of boardTables) {
        maxR = Math.max(maxR, t.x + t.w);
        maxB = Math.max(maxB, t.y + t.h);
      }
      for (const bw of boardWidgets) {
        maxR = Math.max(maxR, bw.x + bw.w);
        maxB = Math.max(maxB, bw.y + bw.h);
      }
    }

    for (const s of boardDrawings) {
      if (s.tool !== 'pen') continue;
      const hw = Math.max(s.width * 0.5, 2) + 8;
      for (const p of s.points) {
        minX = Math.min(minX, p.x - hw);
        minY = Math.min(minY, p.y - hw);
        maxR = Math.max(maxR, p.x + hw);
        maxB = Math.max(maxB, p.y + hw);
      }
    }

    const w = Math.max(baseW, maxR - minX + padX * 2 + BOARD_DRAW_BOUNDS_EXTRA);
    const h = Math.max(baseH, maxB - minY + padY * 2 + BOARD_DRAW_BOUNDS_EXTRA);
    return { w, h };
  }, [
    activeBoardRecord?.baseHeight,
    activeBoardRecord?.baseWidth,
    boardSimplifiedActive,
    cards,
    xyCharts,
    mathBlocks,
    boardTables,
    boardWidgets,
    boardDrawings,
  ]);

  const boardCanvasW = canvasSize.w + boardDrawingPad.dw;
  const boardCanvasH = canvasSize.h + boardDrawingPad.dh;

  const onBoardDraftExtentChange = useCallback(
    (b: { maxX: number; maxY: number }) => {
      const margin = 80;
      setBoardDrawingPad((prev) => {
        const effW = canvasSize.w + prev.dw;
        const effH = canvasSize.h + prev.dh;
        const needW = Math.max(0, b.maxX + margin - effW);
        const needH = Math.max(0, b.maxY + margin - effH);
        if (needW <= 0 && needH <= 0) return prev;
        return { dw: prev.dw + needW, dh: prev.dh + needH };
      });
    },
    [canvasSize.w, canvasSize.h]
  );

  const boardDrawingLayer = useBoardDrawingLayer({
    canvasW: boardCanvasW,
    canvasH: boardCanvasH,
    strokes: boardDrawings,
    interactive: boardDrawingMode,
    tool: boardDrawingTool,
    color: boardDrawingColor,
    strokeWidth: boardDrawingWidth,
    onStrokeEnd: commitBoardDrawingStroke,
    onDraftExtentChange: boardDrawingMode ? onBoardDraftExtentChange : undefined,
    transformedBoardRef: boardTransformRef,
  });

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const xyChartById = useMemo(() => new Map(xyCharts.map((c) => [c.id, c])), [xyCharts]);
  const mathBlockById = useMemo(() => new Map(mathBlocks.map((b) => [b.id, b])), [mathBlocks]);
  const boardTableById = useMemo(() => new Map(boardTables.map((t) => [t.id, t])), [boardTables]);

  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const edgesRef = useRef(edges);
  edgesRef.current = edges;
  const cardByIdRef = useRef(cardById);
  cardByIdRef.current = cardById;
  const xyChartByIdRef = useRef(xyChartById);
  xyChartByIdRef.current = xyChartById;
  const xyChartsRef = useRef(xyCharts);
  xyChartsRef.current = xyCharts;
  const mathBlocksRef = useRef(mathBlocks);
  mathBlocksRef.current = mathBlocks;
  const boardTablesRef = useRef(boardTables);
  boardTablesRef.current = boardTables;
  const boardWidgetsRef = useRef(boardWidgets);
  boardWidgetsRef.current = boardWidgets;

  const [mergeFly, setMergeFly] = useState<{
    sourceKind: BoardEdgeEndpointKind;
    targetKind: BoardEdgeEndpointKind;
    sourceId: string;
    targetId: string;
    x: number;
    y: number;
    w: number;
    h: number;
    color: string;
    title: string;
    dx: number;
    dy: number;
    progress: Animated.Value;
  } | null>(null);

  const handleBoardEdgeDragOffset = useCallback((payload: BoardEdgeDragOffsetPayload) => {
    if (payload == null) {
      stickyDragPendingRef.current = null;
      if (stickyDragRafRef.current != null) {
        cancelAnimationFrame(stickyDragRafRef.current);
        stickyDragRafRef.current = null;
      }
      setStickyEdgeDragOffset(null);
      setBoardMergeHoverTarget(null);
      mergeHoverPrevRef.current = null;
      return;
    }
    stickyDragPendingRef.current = payload;
    if (stickyDragRafRef.current != null) return;
    stickyDragRafRef.current = requestAnimationFrame(() => {
      stickyDragRafRef.current = null;
      const p = stickyDragPendingRef.current;
      if (!p) return;
      setStickyEdgeDragOffset(p);
      if (linkActiveRef.current) {
        setBoardMergeHoverTarget(null);
        mergeHoverPrevRef.current = null;
        return;
      }
      if (p.kind === 'card') {
        const dragged = cardsRef.current.find((c) => c.id === p.id);
        if (!dragged || dragged.pinned) {
          setBoardMergeHoverTarget(null);
          mergeHoverPrevRef.current = null;
          return;
        }
        const newX = Math.round(dragged.x + p.dx);
        const newY = Math.round(dragged.y + p.dy);
        const nextId = findMergeHoverTargetId(cardsRef.current, p.id, newX, newY);
        const next: BoardMergeHoverTarget | null = nextId ? { kind: 'card', id: nextId } : null;
        const key = next ? `${next.kind}:${next.id}` : null;
        if (mergeHoverPrevRef.current !== key && key != null) {
          void Haptics.selectionAsync();
        }
        mergeHoverPrevRef.current = key;
        setBoardMergeHoverTarget(next);
        return;
      }

      let rect: { x: number; y: number; w: number; h: number } | null = null;
      if (p.kind === 'xyChart') {
        const dragged = xyChartsRef.current.find((c) => c.id === p.id);
        if (!dragged || dragged.pinned) {
          setBoardMergeHoverTarget(null);
          mergeHoverPrevRef.current = null;
          return;
        }
        rect = {
          x: Math.round(dragged.x + p.dx),
          y: Math.round(dragged.y + p.dy),
          w: dragged.w,
          h: dragged.h,
        };
      } else if (p.kind === 'mathBlock') {
        const dragged = mathBlocksRef.current.find((c) => c.id === p.id);
        if (!dragged || dragged.pinned) {
          setBoardMergeHoverTarget(null);
          mergeHoverPrevRef.current = null;
          return;
        }
        rect = {
          x: Math.round(dragged.x + p.dx),
          y: Math.round(dragged.y + p.dy),
          w: dragged.w,
          h: dragged.h,
        };
      } else if (p.kind === 'boardTable') {
        const dragged = boardTablesRef.current.find((c) => c.id === p.id);
        if (!dragged || dragged.pinned) {
          setBoardMergeHoverTarget(null);
          mergeHoverPrevRef.current = null;
          return;
        }
        rect = {
          x: Math.round(dragged.x + p.dx),
          y: Math.round(dragged.y + p.dy),
          w: dragged.w,
          h: dragged.h,
        };
      }
      if (!rect) {
        setBoardMergeHoverTarget(null);
        mergeHoverPrevRef.current = null;
        return;
      }
      const cardHoverId = findBoardCardMergeHoverBestTargetIdForRect(cardsRef.current, rect);
      let next: BoardMergeHoverTarget | null = null;
      if (cardHoverId) {
        next = { kind: 'card', id: cardHoverId };
      } else {
        const skip =
          p.kind === 'xyChart'
            ? { kind: 'xyChart' as const, id: p.id }
            : p.kind === 'mathBlock'
              ? { kind: 'mathBlock' as const, id: p.id }
              : { kind: 'boardTable' as const, id: p.id };
        const canvasT = findBoardCanvasMergeHoverBestTargetForRect(
          rect,
          xyChartsRef.current,
          mathBlocksRef.current,
          boardTablesRef.current,
          skip
        );
        if (canvasT) next = canvasT;
      }
      const key = next ? `${next.kind}:${next.id}` : null;
      if (mergeHoverPrevRef.current !== key && key != null) {
        void Haptics.selectionAsync();
      }
      mergeHoverPrevRef.current = key;
      setBoardMergeHoverTarget(next);
    });
  }, []);

  /** Без LayoutAnimation: на Fabric/Android он ломает смену крупных веток (заметки ↔ доска). */
  const switchTabWithAnimation = useCallback((next: 'notes' | 'board') => {
    setTab(next);
  }, []);

  const goBoardFromSwipe = useCallback(() => {
    if (tabRef.current !== 'notes') return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    switchTabWithAnimation('board');
  }, [switchTabWithAnimation]);

  const goNotesFromSwipe = useCallback(() => {
    if (tabRef.current !== 'board') return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    switchTabWithAnimation('notes');
  }, [switchTabWithAnimation]);

  const notesSwipeToBoardGesture = useMemo(
    () =>
      Gesture.Pan()
        .maxPointers(1)
        .activeOffsetX(-32)
        .failOffsetY([-24, 24])
        .onEnd((e) => {
          'worklet';
          const { translationX, translationY } = e;
          if (translationX < -96 && Math.abs(translationX) > Math.abs(translationY) + 18) {
            runOnJS(goBoardFromSwipe)();
          }
        }),
    [goBoardFromSwipe]
  );

  const boardSwipeToNotesGesture = useMemo(
    () =>
      Gesture.Pan()
        .maxPointers(1)
        .activeOffsetX(32)
        .failOffsetY([-24, 24])
        .onEnd((e) => {
          'worklet';
          const { translationX, translationY } = e;
          if (translationX > 96 && Math.abs(translationX) > Math.abs(translationY) + 18) {
            runOnJS(goNotesFromSwipe)();
          }
        }),
    [goNotesFromSwipe]
  );

  const addNoteText = useCallback((categoryId?: string) => {
    const now = new Date().toISOString();
    const n: JournalNote = {
      id: newId('n'),
      title: '',
      body: '',
      color: STICKY_PALETTE[notes.length % STICKY_PALETTE.length],
      ...(categoryId ? { categoryId } : {}),
      createdAt: now,
      updatedAt: now,
    };
    setNoteModal(n);
  }, [notes.length]);

  const openCreateNotePicker = useCallback(() => {
    setNoteCreateKindModalOpen(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const createNoteCategory = useCallback(() => {
    const title = newNoteCategoryTitle.trim();
    if (!title) return;
    const now = new Date().toISOString();
    const category: JournalNoteCategory = {
      id: newId('nc'),
      title,
      createdAt: now,
      updatedAt: now,
    };
    setNoteCategories((prev) => [category, ...prev]);
    setSelectedNoteCategoryId(category.id);
    setNewNoteCategoryTitle('');
    setNoteCreateCategoryModalOpen(false);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [newNoteCategoryTitle]);

  const hideCategoryEditFab = useCallback(() => {
    Animated.timing(categoryFabAnim, {
      toValue: 0,
      duration: 170,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setCategoryEditFabShown(false);
    });
  }, [categoryFabAnim]);

  const showCategoryEditFab = useCallback(() => {
    setCategoryEditFabShown(true);
    categoryFabAnim.setValue(0);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Animated.spring(categoryFabAnim, {
      toValue: 1,
      friction: 8,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [categoryFabAnim]);

  const applyNoteCategoryRename = useCallback(() => {
    if (!noteCategoryEdit) return;
    const title = noteCategoryEdit.titleDraft.trim() || 'Категория';
    const now = new Date().toISOString();
    const id = noteCategoryEdit.id;
    setNoteCategories((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title, updatedAt: now } : c))
    );
    setNoteCategoryEdit(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [noteCategoryEdit]);

  const deleteNoteCategoryById = useCallback((id: string) => {
    Alert.alert('Удалить категорию?', 'Заметки останутся в списке, но без этой категории.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () => {
          setNoteCategories((prev) => prev.filter((c) => c.id !== id));
          setNotes((list) =>
            list.map((n) => (n.categoryId === id ? { ...n, categoryId: undefined } : n))
          );
          setSelectedNoteCategoryId((sel) => (sel === id ? 'all' : sel));
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        },
      },
    ]);
  }, []);

  const categoryEditFabAnimatedStyle = useMemo(
    () => ({
      opacity: categoryFabAnim,
      transform: [
        {
          translateX: categoryFabAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [-22, 0],
          }),
        },
        {
          scale: categoryFabAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [0.86, 1],
          }),
        },
      ],
    }),
    [categoryFabAnim]
  );

  const addBoardTableCard = useCallback(
    (rowsIn: number, colsIn: number) => {
      const { rows, cols } = clampBoardTableDims(rowsIn, colsIn);
      const table = createEmptyTableSnapshot(rows, cols, BOARD_TABLE_MAX_DIM);
      const now = new Date().toISOString();
      const card: BoardCard = {
        id: newId('c'),
        title: 'Таблица',
        description: '',
        x: 32 + (cards.length % 4) * 24,
        y: 48 + (cards.length % 5) * 28,
        w: 260,
        h: 220,
        color: STICKY_PALETTE[cards.length % STICKY_PALETTE.length],
        stickyEmbed: { kind: 'table', table },
        createdAt: now,
        updatedAt: now,
      };
      setCards((list) => [...list, card]);
      switchTabWithAnimation('board');
    },
    [cards.length, switchTabWithAnimation, setCards]
  );

  /** Отдельный блок формул на холсте (не стикер). */
  const addBoardMathBlock = useCallback(() => {
    const block: BoardMathBlock = {
      id: newId('mb'),
      x: 32 + (mathBlocks.length % 4) * 24,
      y: 48 + (mathBlocks.length % 5) * 28,
      w: 288,
      h: 260,
      color: STICKY_PALETTE[mathBlocks.length % STICKY_PALETTE.length],
      snapshot: defaultProbabilitySnapshot(),
    };
    setMathBlocks((list) => [...list, block]);
    switchTabWithAnimation('board');
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [mathBlocks.length, switchTabWithAnimation, setMathBlocks]);

  /** Отдельная таблица на холсте (не стикер), до 32×32, формулы как в Excel. */
  const addBoardTableBlock = useCallback(
    (rowsIn: number, colsIn: number) => {
      const { rows, cols } = clampBoardTableDims(rowsIn, colsIn);
      const table = createEmptyTableSnapshot(rows, cols, BOARD_TABLE_MAX_DIM);
      const block: BoardTableBlock = {
        id: newId('bt'),
        x: 32 + (boardTables.length % 4) * 24,
        y: 48 + (boardTables.length % 5) * 28,
        w: 300,
        h: 240,
        color: STICKY_PALETTE[boardTables.length % STICKY_PALETTE.length],
        table,
      };
      setBoardTables((list) => [...list, block]);
      switchTabWithAnimation('board');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [boardTables.length, switchTabWithAnimation, setBoardTables]
  );

  const addBoardImageCard = useCallback(async () => {
    const embed = await pickStickyImageEmbed();
    if (!embed) return;
    const now = new Date().toISOString();
    const card: BoardCard = {
      id: newId('c'),
      title: '',
      description: '',
      x: 32 + (cards.length % 4) * 24,
      y: 48 + (cards.length % 5) * 28,
      w: 220,
      h: 220,
      color: STICKY_PALETTE[cards.length % STICKY_PALETTE.length],
      stickyEmbed: embed,
      photoFrameOnly: true,
      createdAt: now,
      updatedAt: now,
    };
    setCards((list) => [...list, card]);
    switchTabWithAnimation('board');
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [cards.length, switchTabWithAnimation, setCards]);

  const removeNoteStickyEmbed = useCallback(() => {
    setNoteModal((prev) => {
      if (!prev) return null;
      if (prev.stickyEmbed?.kind === 'image' && prev.stickyEmbed.image?.uri) {
        void deleteJournalImageFile(prev.stickyEmbed.image.uri);
      }
      return { ...prev, stickyEmbed: undefined };
    });
  }, []);

  const removeStickyEmbedById = useCallback((embedId: string) => {
    setStickyModal((prev) => {
      if (!prev) return null;
      const items = getCardEmbeds(prev);
      const toRemove = items.find((it) => it.id === embedId);
      if (toRemove?.payload.kind === 'image' && toRemove.payload.image?.uri) {
        void deleteJournalImageFile(toRemove.payload.image.uri);
      }
      return cardWithStickyEmbeds(prev, removeEmbedById(items, embedId));
    });
  }, []);

  const patchStickyModalEmbedPayload = useCallback(
    (embedId: string, fn: (p: StickyEmbedPayload) => StickyEmbedPayload) => {
      setStickyModal((prev) => {
        if (!prev) return null;
        const items = getCardEmbeds(prev);
        return cardWithStickyEmbeds(
          prev,
          items.map((it) => (it.id === embedId ? { ...it, payload: fn(it.payload) } : it))
        );
      });
    },
    []
  );

  const attachPhotoToNoteModal = useCallback(async () => {
    const embed = await pickStickyImageEmbed();
    if (!embed) return;
    setNoteModal((prev) => {
      if (!prev) return null;
      if (prev.stickyEmbed?.kind === 'image' && prev.stickyEmbed.image?.uri) {
        void deleteJournalImageFile(prev.stickyEmbed.image.uri);
      }
      return { ...prev, stickyEmbed: embed };
    });
  }, []);

  const attachPhotoToStickyModal = useCallback(async () => {
    const embed = await pickStickyImageEmbed();
    if (!embed) return;
    setStickyModal((prev) => {
      if (!prev) return null;
      const base = ensureStableStickyEmbeds(prev);
      const items = getCardEmbeds(base);
      return cardWithStickyEmbeds(base, appendEmbedPayload(items, embed));
    });
  }, []);

  const marketPresetsFlat = useMemo(() => flattenMarketPresets(), []);
  const snapshotInstrumentFiltered = useMemo(() => {
    const q = snapshotInstrumentQuery.trim().toLowerCase();
    if (!q) return marketPresetsFlat;
    return marketPresetsFlat.filter(
      (p) => p.label.toLowerCase().includes(q) || p.symbol.toLowerCase().includes(q)
    );
  }, [marketPresetsFlat, snapshotInstrumentQuery]);

  const onStickySnapshotPickInstrument = useCallback(async (item: FlatMarketInstrument) => {
    const kind = pendingStickySnapshotKind;
    if (!kind) return;
    setStickySnapshotLoading(true);
    try {
      const common = {
        market: item.market,
        symbol: item.symbol,
        displaySymbol: item.symbol,
        name: item.label,
      };
      if (kind === 'chart') {
        const r = await createStickyChartEmbedFromMarket(common);
        if (!r) {
          Alert.alert('Нет данных', 'Не удалось построить график по выбранному инструменту.');
          return;
        }
        setStickyModal((prev) => {
          if (!prev) return null;
          const base = ensureStableStickyEmbeds(prev);
          const items = getCardEmbeds(base);
          return cardWithStickyEmbeds(
            {
              ...base,
              instrument: r.instrument,
              contextSource: 'manual',
              contentMode: undefined,
              lines: undefined,
            },
            appendEmbedPayload(items, r.embed)
          );
        });
      } else {
        const r = await createStickyOrderBookEmbedFromMarket(common);
        if (!r) {
          Alert.alert('Нет данных', 'Не удалось загрузить стакан по выбранному инструменту.');
          return;
        }
        setStickyModal((prev) => {
          if (!prev) return null;
          const base = ensureStableStickyEmbeds(prev);
          const items = getCardEmbeds(base);
          return cardWithStickyEmbeds(
            {
              ...base,
              instrument: r.instrument,
              contextSource: 'manual',
              contentMode: undefined,
              lines: undefined,
            },
            appendEmbedPayload(items, r.embed)
          );
        });
      }
      setStickySnapshotInstrumentModalOpen(false);
      setPendingStickySnapshotKind(null);
      setSnapshotInstrumentQuery('');
    } finally {
      setStickySnapshotLoading(false);
    }
  }, [pendingStickySnapshotKind]);

  const exportCurrentStickyPdf = useCallback(async () => {
    if (!stickyModal) return;
    try {
      await shareStickyAsPdf(stickyModal);
    } catch (e) {
      Alert.alert('PDF', e instanceof Error ? e.message : 'Не удалось поделиться файлом.');
    }
  }, [stickyModal]);

  const exportCurrentStickyWord = useCallback(async () => {
    if (!stickyModal) return;
    try {
      await shareStickyAsWord(stickyModal);
    } catch (e) {
      Alert.alert('Word', e instanceof Error ? e.message : 'Не удалось поделиться файлом.');
    }
  }, [stickyModal]);

  const exportBoardStickyPdf = useCallback(async (card: BoardCard) => {
    try {
      await shareStickyAsPdf(card);
    } catch (e) {
      Alert.alert('PDF', e instanceof Error ? e.message : 'Не удалось поделиться файлом.');
    }
  }, []);

  const exportBoardStickyWord = useCallback(async (card: BoardCard) => {
    try {
      await shareStickyAsWord(card);
    } catch (e) {
      Alert.alert('Word', e instanceof Error ? e.message : 'Не удалось поделиться файлом.');
    }
  }, []);

  const notesScrollY = useSharedValue(0);
  const notesScrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
      notesScrollY.value = y < 0 ? 0 : y;
    },
  });

  const saveNote = useCallback(
    (draft: JournalNote, reminderPayload: { reminderAt: string; repeat: JournalEventRepeat } | null) => {
      const now = new Date().toISOString();
      const updated: JournalNote = { ...draft, updatedAt: now };
      if (reminderPayload) {
        updated.reminderAt = reminderPayload.reminderAt;
        updated.reminderRepeat = reminderPayload.repeat;
      } else {
        delete updated.reminderAt;
        delete updated.reminderRepeat;
      }
      setNotes((list) => {
        const i = list.findIndex((x) => x.id === draft.id);
        if (i < 0) {
          const nextList = [...list, { ...updated, createdAt: now }];
          setNoteListLayout((prev) =>
            reconcileNoteListLayout(prev, nextList, noteListFolders.map((f) => f.id))
          );
          return nextList;
        }
        const next = [...list];
        const merged = { ...list[i], ...updated } as JournalNote;
        if (!reminderPayload) {
          delete merged.reminderAt;
          delete merged.reminderRepeat;
        }
        next[i] = merged;
        return next;
      });
      const evId = `${NOTE_REMINDER_EVENT_PREFIX}${draft.id}`;
      setEvents((evs) => {
        const rest = evs.filter((e) => e.id !== evId && e.noteId !== draft.id);
        if (reminderPayload) {
          return [
            ...rest,
            {
              id: evId,
              title: draft.title.trim() || 'Заметка',
              at: reminderPayload.reminderAt,
              noteId: draft.id,
              repeat: reminderPayload.repeat,
            },
          ];
        }
        return rest;
      });
      setNoteModal(null);
    },
    [noteListFolders]
  );

  const deleteNoteWithUndo = useCallback(
    (id: string) => {
      const note = notes.find((x) => x.id === id);
      if (!note) return;
      const relatedEvents = events.filter(
        (e) => e.noteId === id || e.id === `${NOTE_REMINDER_EVENT_PREFIX}${id}`
      );
      setNotes((list) => list.filter((x) => x.id !== id));
      setNoteListLayout((prev) => prev.filter((e) => !(e.type === 'note' && e.id === id)));
      setEvents((evs) => evs.filter((e) => !relatedEvents.some((r) => r.id === e.id)));
      setNoteModal(null);
      setNoteDetailModal((n) => (n?.id === id ? null : n));
      setNoteQuickMenu((n) => (n?.id === id ? null : n));
      if (undoDeleteTimerRef.current) clearTimeout(undoDeleteTimerRef.current);
      setUndoDeletePayload({ note, events: relatedEvents });
      undoDeleteTimerRef.current = setTimeout(() => {
        undoDeleteTimerRef.current = null;
        setUndoDeletePayload(null);
      }, 8000);
    },
    [notes, events]
  );

   const undoDeleteNote = useCallback(() => {
    if (!undoDeletePayload) return;
    const nid = undoDeletePayload.note.id;
    setNoteListLayout((prev) => [
      { type: 'note', id: nid },
      ...prev.filter((e) => !(e.type === 'note' && e.id === nid)),
    ]);
    setNotes((list) => [undoDeletePayload.note, ...list]);
    setEvents((evs) => [...evs, ...undoDeletePayload.events]);
    setUndoDeletePayload(null);
    if (undoDeleteTimerRef.current) clearTimeout(undoDeleteTimerRef.current);
    undoDeleteTimerRef.current = null;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [undoDeletePayload]);

  useEffect(
    () => () => {
      if (undoDeleteTimerRef.current) clearTimeout(undoDeleteTimerRef.current);
    },
    []
  );

  const confirmDeleteNote = useCallback(
    (id: string) => {
      Alert.alert('Удалить заметку?', 'Можно будет отменить в течение нескольких секунд.', [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Удалить', style: 'destructive', onPress: () => deleteNoteWithUndo(id) },
      ]);
    },
    [deleteNoteWithUndo]
  );

  const duplicateNoteFromMenu = useCallback((note: JournalNote) => {
    const copy = duplicateJournalNote(note, newId);
    setNoteListLayout((prev) => [{ type: 'note', id: copy.id }, ...prev]);
    setNotes((list) => [copy, ...list]);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, []);

  const toggleNotePinned = useCallback(
    (noteId: string) => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      const now = new Date().toISOString();
      setNotes((list) => {
        const next = list.map((n) => {
          if (n.id !== noteId) return n;
          const toPinned = !(n.pinned === true);
          return {
            ...n,
            pinned: toPinned,
            pinnedAt: toPinned ? now : undefined,
            updatedAt: now,
          };
        });
        setNoteListLayout((prev) =>
          reconcileNoteListLayout(
            reorderRootZoneNotesByPinned(prev, next),
            next,
            noteListFolders.map((f) => f.id)
          )
        );
        return next;
      });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [noteListFolders]
  );

  const duplicateStickyCard = useCallback((card: BoardCard) => {
    const dup = duplicateBoardCard(card, newId);
    const doc = card.stickyDocument;
    setCards((list) => [...list, dup]);
    if (doc?.uri) {
      void (async () => {
        const newUri = await copyJournalDocumentFile(doc.uri, doc.format);
        if (!newUri) return;
        const dupDoc = { ...doc, uri: newUri, addedAt: new Date().toISOString() };
        setCards((list) => list.map((c) => (c.id === dup.id ? { ...c, stickyDocument: dupDoc } : c)));
      })();
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [setCards]);

  const moveCardToBoard = useCallback(
    (cardId: string, targetBoardId: string) => {
      if (targetBoardId === activeBoardId) {
        setPickBoardForMove(null);
        return;
      }
      setBoardExpandedStickyId((cur) => (cur === cardId ? null : cur));
      const now = new Date().toISOString();
      setBoards((prev) => {
        const sourceIdx = prev.findIndex((b) => b.id === activeBoardId);
        const targetIdx = prev.findIndex((b) => b.id === targetBoardId);
        if (sourceIdx < 0 || targetIdx < 0) return prev;
        const source = prev[sourceIdx];
        const card = source.cards.find((c) => c.id === cardId);
        if (!card) return prev;
        const nextSourceCards = source.cards.filter((c) => c.id !== cardId);
        const nextSourceEdges = source.edges.filter((e) => !edgeTouchesEndpoint(e, 'card', cardId));
        const target = prev[targetIdx];
        const nextTargetCards = [...target.cards, { ...card }];
        const next = [...prev];
        next[sourceIdx] = { ...source, cards: nextSourceCards, edges: nextSourceEdges, updatedAt: now };
        next[targetIdx] = { ...target, cards: nextTargetCards, updatedAt: now };
        return next;
      });
      setActiveBoardId(targetBoardId);
      setPickBoardForMove(null);
      setStickyActionsCard(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [activeBoardId]
  );

  const moveXyChartToBoard = useCallback(
    (chartId: string, targetBoardId: string) => {
      if (targetBoardId === activeBoardId) {
        setPickBoardForMove(null);
        return;
      }
      const now = new Date().toISOString();
      setBoards((prev) => {
        const sourceIdx = prev.findIndex((b) => b.id === activeBoardId);
        const targetIdx = prev.findIndex((b) => b.id === targetBoardId);
        if (sourceIdx < 0 || targetIdx < 0) return prev;
        const source = prev[sourceIdx];
        const srcXy = source.xyCharts ?? [];
        const ch = srcXy.find((x) => x.id === chartId);
        if (!ch) return prev;
        const nextSourceXy = srcXy.filter((x) => x.id !== chartId);
        const target = prev[targetIdx];
        const moved = { ...ch, updatedAt: now };
        const nextTargetXy = [...(target.xyCharts ?? []), moved];
        const next = [...prev];
        next[sourceIdx] = { ...source, xyCharts: nextSourceXy, updatedAt: now };
        next[targetIdx] = { ...target, xyCharts: nextTargetXy, updatedAt: now };
        return next;
      });
      setActiveBoardId(targetBoardId);
      setPickBoardForMove(null);
      setXyChartActionsChart(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [activeBoardId]
  );

  const moveMathBlockToBoard = useCallback(
    (blockId: string, targetBoardId: string) => {
      if (targetBoardId === activeBoardId) {
        setPickBoardForMove(null);
        return;
      }
      const now = new Date().toISOString();
      setBoards((prev) => {
        const sourceIdx = prev.findIndex((b) => b.id === activeBoardId);
        const targetIdx = prev.findIndex((b) => b.id === targetBoardId);
        if (sourceIdx < 0 || targetIdx < 0) return prev;
        const source = prev[sourceIdx];
        const srcMb = source.mathBlocks ?? [];
        const bl = srcMb.find((x) => x.id === blockId);
        if (!bl) return prev;
        const nextSourceMb = srcMb.filter((x) => x.id !== blockId);
        const target = prev[targetIdx];
        const nextTargetMb = [...(target.mathBlocks ?? []), bl];
        const next = [...prev];
        next[sourceIdx] = { ...source, mathBlocks: nextSourceMb, updatedAt: now };
        next[targetIdx] = { ...target, mathBlocks: nextTargetMb, updatedAt: now };
        return next;
      });
      setActiveBoardId(targetBoardId);
      setPickBoardForMove(null);
      setMathBlockActionsBlock(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [activeBoardId]
  );

  const moveBoardTableBlockToBoard = useCallback(
    (blockId: string, targetBoardId: string) => {
      if (targetBoardId === activeBoardId) {
        setPickBoardForMove(null);
        return;
      }
      const now = new Date().toISOString();
      setBoards((prev) => {
        const sourceIdx = prev.findIndex((b) => b.id === activeBoardId);
        const targetIdx = prev.findIndex((b) => b.id === targetBoardId);
        if (sourceIdx < 0 || targetIdx < 0) return prev;
        const source = prev[sourceIdx];
        const srcBt = source.boardTables ?? [];
        const bl = srcBt.find((x) => x.id === blockId);
        if (!bl) return prev;
        const nextSourceBt = srcBt.filter((x) => x.id !== blockId);
        const target = prev[targetIdx];
        const nextTargetBt = [...(target.boardTables ?? []), bl];
        const next = [...prev];
        next[sourceIdx] = { ...source, boardTables: nextSourceBt, updatedAt: now };
        next[targetIdx] = { ...target, boardTables: nextTargetBt, updatedAt: now };
        return next;
      });
      setActiveBoardId(targetBoardId);
      setPickBoardForMove(null);
      setBoardTableActionsBlock(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [activeBoardId]
  );

  const moveBoardWidgetToBoard = useCallback(
    (widgetId: string, targetBoardId: string) => {
      if (targetBoardId === activeBoardId) {
        setPickBoardForMove(null);
        return;
      }
      setBoardExpandedWidgetId((cur) => (cur === widgetId ? null : cur));
      setBoardWidgetWeatherDropdownId((cur) => (cur === widgetId ? null : cur));
      setBoardWidgetNewsDropdownId((cur) => (cur === widgetId ? null : cur));
      const now = new Date().toISOString();
      setBoards((prev) => {
        const sourceIdx = prev.findIndex((b) => b.id === activeBoardId);
        const targetIdx = prev.findIndex((b) => b.id === targetBoardId);
        if (sourceIdx < 0 || targetIdx < 0) return prev;
        const source = prev[sourceIdx];
        const srcWidgets = source.boardWidgets ?? [];
        const w = srcWidgets.find((x) => x.id === widgetId);
        if (!w) return prev;
        const nextSourceWidgets = srcWidgets.filter((x) => x.id !== widgetId);
        const target = prev[targetIdx];
        const nextTargetWidgets = [...(target.boardWidgets ?? []), { ...w }];
        const next = [...prev];
        next[sourceIdx] = { ...source, boardWidgets: nextSourceWidgets, updatedAt: now };
        next[targetIdx] = { ...target, boardWidgets: nextTargetWidgets, updatedAt: now };
        return next;
      });
      setActiveBoardId(targetBoardId);
      setPickBoardForMove(null);
      setBoardWidgetActionsWidgetId(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [activeBoardId]
  );

  const duplicateBoardWidget = useCallback(
    (w: BoardWidget) => {
      const cfg = w.config;
      const nextConfig: BoardWidgetConfig | undefined = cfg
        ? {
            ...cfg,
            weatherPlaces: cfg.weatherPlaces?.map((p) => ({ ...p })),
            instrument: cfg.instrument ? { ...cfg.instrument } : undefined,
          }
        : undefined;
      const dup: BoardWidget = {
        ...w,
        id: newId('bw'),
        x: w.x + 22,
        y: w.y + 18,
        pinned: false,
        ...(nextConfig ? { config: nextConfig } : {}),
      };
      setBoardWidgets((list) => [...list, dup]);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [setBoardWidgets]
  );

  const filteredNotesForList = useMemo(
    () =>
      filterNotesByQuery(notes, noteSearchQuery).filter((n) =>
        selectedNoteCategoryId === 'all' ? true : n.categoryId === selectedNoteCategoryId
      ),
    [notes, noteSearchQuery, selectedNoteCategoryId]
  );

  const noteListRows = useMemo(
    () => buildNoteListRows(filteredNotesForList, { pinnedOnTop: selectedNoteCategoryId === 'all' }),
    [filteredNotesForList, selectedNoteCategoryId]
  );

  /** Режим «Все» без поиска: плоский порядок и папки из `noteListLayout`. */
  const notesListDraggableMode =
    selectedNoteCategoryId === 'all' && noteSearchQuery.trim().length === 0;

  const notesDraggableRows = useMemo(() => {
    if (!notesListDraggableMode) {
      notesDraggableRowsRef.current = [];
      notesDraggableDisplayRowsRef.current = [];
      return [] as NotesDraggableRow[];
    }
    const laidOut = reconcileNoteListLayout(
      noteListLayout,
      filteredNotesForList,
      noteListFolders.map((f) => f.id)
    );
    const rows = buildNotesDraggableRowsVisibleOnly(laidOut, filteredNotesForList, noteListFolders);
    notesDraggableRowsRef.current = rows;
    const display = withNoteListSectionHeaders(rows);
    notesDraggableDisplayRowsRef.current = display;
    return display;
  }, [notesListDraggableMode, noteListLayout, filteredNotesForList, noteListFolders]);

  const addNoteListFolder = useCallback(() => {
    const now = new Date().toISOString();
    const id = newId('nf');
    const folder: JournalNoteListFolder = { id, title: 'Папка', createdAt: now, updatedAt: now };
    setNoteListFolders((prev) => {
      const nextFolders = [...prev, folder];
      setNoteListLayout((layoutPrev) =>
        reconcileNoteListLayout(
          insertEmptyNoteListFolderInLayout(layoutPrev, id),
          notes,
          nextFolders.map((f) => f.id)
        )
      );
      return nextFolders;
    });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, [notes]);

  const removeNoteListFolder = useCallback((folderId: string) => {
    setExpandedNoteListFolderId((prev) => (prev === folderId ? null : prev));
    setNoteListFolders((prev) => prev.filter((f) => f.id !== folderId));
    setNoteListLayout((prev) => removeFolderFromLayout(prev, folderId));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, []);

  const toggleNoteListFolderPin = useCallback((folderId: string) => {
    setNoteListFolders((prev) => {
      const now = new Date().toISOString();
      const next = prev.map((f) => {
        if (f.id !== folderId) return f;
        const toPinned = !(f.pinned === true);
        return {
          ...f,
          pinned: toPinned,
          pinnedAt: toPinned ? now : undefined,
          updatedAt: now,
        };
      });
      setNoteListLayout((layoutPrev) =>
        reconcileNoteListLayout(
          reorderNoteListFolderBlocksByPinned(layoutPrev, next),
          notes,
          next.map((f) => f.id)
        )
      );
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      return next;
    });
  }, [notes]);

  const onNotesDragEnd = useCallback(
    ({ data, to }: DragEndParams<NotesDraggableRow>) => {
      const hoverFolderAtDrop = notesDragHoverFolderIdRef.current;
      notesDragHoverFolderIdRef.current = null;
      setNotesDragHoverFolderId(null);
      const fromRef = notesDragFromRef.current;
      notesDragFromRef.current = null;
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      notesDraggableDisplayBeforeDragRef.current = null;
      const stripAfter = stripNoteListDraggableSections(data);
      const merged = canonicalFolderBlockNotesFirst(stripAfter);
      const ended =
        fromRef?.key != null ? data.find((r) => r.kind !== 'section' && r.key === fromRef.key) : data[to];
      let draggedIdx = -1;
      let tuckFolderId: string | null = null;
      if (ended?.kind === 'note') {
        draggedIdx = merged.findIndex((r) => r.key === ended.key);
        tuckFolderId = hoverFolderAtDrop;
      }
      setNoteListLayout((prev) =>
        reconcileNoteListLayout(
          noteListLayoutFromVisibleDrag(prev, merged, draggedIdx, tuckFolderId),
          notes,
          noteListFolders.map((f) => f.id)
        )
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [notes, noteListFolders]
  );

  const moveNoteOutOfNoteListFolderRow = useCallback((folderId: string, noteId: string) => {
    setNoteListLayout((prev) => moveNoteOutOfNoteListFolder(prev, folderId, noteId));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, []);

  const moveNoteIntoNoteListFolderRow = useCallback(
    (folderId: string, noteId: string) => {
      setNoteListLayout((prev) =>
        reconcileNoteListLayout(
          moveNoteIntoNoteListFolder(prev, folderId, noteId),
          notes,
          noteListFolders.map((f) => f.id)
        )
      );
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    },
    [notes, noteListFolders]
  );

  const applyNoteListFolderRename = useCallback(() => {
    if (!noteListFolderRename) return;
    const title = noteListFolderRename.titleDraft.trim() || 'Папка';
    const now = new Date().toISOString();
    const id = noteListFolderRename.id;
    setNoteListFolders((prev) =>
      prev.map((f) => (f.id === id ? { ...f, title, updatedAt: now } : f))
    );
    setNoteListFolderRename(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [noteListFolderRename]);

  const exportJournalBackup = useCallback(async () => {
    try {
      await shareJournalJsonFile({
        version: 2,
        notes,
        noteCategories,
        noteListFolders,
        noteListLayout,
        boards,
        activeBoardId,
        archivedBoards,
        events,
      });
    } catch {
      Alert.alert('Ошибка', 'Не удалось подготовить файл резервной копии.');
    }
  }, [notes, noteCategories, noteListFolders, noteListLayout, boards, activeBoardId, archivedBoards, events]);

  const importJournalBackup = useCallback(async () => {
    try {
      const raw = await pickJournalBackupFile();
      if (!raw) return;
      const parsed = parseJournalBackupString(raw);
      if (!parsed) {
        Alert.alert('Ошибка', 'Файл не похож на резервную копию ежедневника.');
        return;
      }
      Alert.alert(
        'Заменить данные?',
        'Текущие заметки, доски и напоминания будут заменены содержимым файла.',
        [
          { text: 'Отмена', style: 'cancel' },
          {
            text: 'Заменить',
            style: 'destructive',
            onPress: () => {
              setNotes(parsed.notes);
              setNoteCategories(parsed.noteCategories ?? []);
              const impFolders = parsed.noteListFolders ?? [];
              setNoteListFolders(impFolders);
              setNoteListLayout(
                parsed.noteListLayout?.length
                  ? reconcileNoteListLayout(
                      parsed.noteListLayout,
                      parsed.notes,
                      impFolders.map((f) => f.id)
                    )
                  : buildInitialNoteListLayout(parsed.notes)
              );
              setBoards(parsed.boards);
              setActiveBoardId(parsed.activeBoardId);
              setArchivedBoards(parsed.archivedBoards);
              setEvents(parsed.events);
              setNoteSearchQuery('');
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            },
          },
        ]
      );
    } catch {
      Alert.alert('Ошибка', 'Не удалось прочитать файл.');
    }
  }, []);

  const onExportBackupIconPress = useCallback(() => {
    Alert.alert(
      'Экспорт резервной копии',
      'Сохранить заметки, доски и напоминания в JSON-файл. Можно передать файл на другое устройство или хранить как резервную копию.',
      [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Экспорт', onPress: () => void exportJournalBackup() },
      ]
    );
  }, [exportJournalBackup]);

  const onImportBackupIconPress = useCallback(() => {
    Alert.alert(
      'Импорт из файла',
      'Выбрать JSON резервной копии. После выбора файла можно заменить текущие заметки, доски и напоминания.',
      [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Выбрать файл', onPress: () => void importJournalBackup() },
      ]
    );
  }, [importJournalBackup]);

  const setNoteContentModeForNote = useCallback((mode: StickyContentMode) => {
    setNoteModal((prev) => {
      if (!prev) return prev;
      if (mode === 'text') {
        const fromLines = prev.lines?.map((l) => l.text).join('\n') ?? '';
        return {
          ...prev,
          contentMode: undefined,
          lines: undefined,
          body: fromLines.trim() || prev.body,
        };
      }
      const baseLines: StickyLine[] =
        prev.lines && prev.lines.length > 0
          ? prev.lines.map((l) => ({
              id: l.id,
              text: l.text,
              ...(mode === 'tasks' ? { done: prev.contentMode === 'tasks' ? l.done === true : false } : {}),
            }))
          : prev.body.trim()
            ? prev.body.split('\n').map((t) => ({
                id: newId('ln'),
                text: t,
                ...(mode === 'tasks' ? { done: false } : {}),
              }))
            : [{ id: newId('ln'), text: '', ...(mode === 'tasks' ? { done: false } : {}) }];
      return { ...prev, contentMode: mode, lines: baseLines, body: '' };
    });
  }, []);

  const updateNoteLineTextModal = useCallback((lineId: string, text: string) => {
    setNoteModal((prev) => {
      if (!prev?.lines) return prev;
      return { ...prev, lines: prev.lines.map((l) => (l.id === lineId ? { ...l, text } : l)) };
    });
  }, []);

  const toggleNoteLineDoneModal = useCallback((lineId: string) => {
    setNoteModal((prev) => {
      if (!prev?.lines || prev.contentMode !== 'tasks') return prev;
      return {
        ...prev,
        lines: prev.lines.map((l) => (l.id === lineId ? { ...l, done: !l.done } : l)),
      };
    });
  }, []);

  const addNoteLineModal = useCallback((afterIndex?: number) => {
    setNoteModal((prev) => {
      if (!prev || prev.contentMode === 'text') return prev;
      const row: StickyLine = {
        id: newId('ln'),
        text: '',
        ...(prev.contentMode === 'tasks' ? { done: false } : {}),
      };
      const cur = [...(prev.lines ?? [])];
      if (afterIndex == null || afterIndex >= cur.length) cur.push(row);
      else cur.splice(afterIndex + 1, 0, row);
      return { ...prev, lines: cur };
    });
  }, []);

  const removeNoteLineModal = useCallback((lineId: string) => {
    setNoteModal((prev) => {
      if (!prev?.lines) return prev;
      const next = prev.lines.filter((l) => l.id !== lineId);
      if (next.length === 0) {
        const empty: StickyLine = {
          id: newId('ln'),
          text: '',
          ...(prev.contentMode === 'tasks' ? { done: false } : {}),
        };
        return { ...prev, lines: [empty] };
      }
      return { ...prev, lines: next };
    });
  }, []);

  const sendNoteToBoard = useCallback(
    (note: JournalNote, targetBoardId?: string) => {
      const boardId = targetBoardId ?? activeBoardId;
      const embeds = getNoteEmbeds(note);
      const hasEmbed = embeds.length > 0;
      const mode = note.contentMode ?? 'text';
      const w = hasEmbed ? 228 : mode !== 'text' ? 200 : 168;
      const h = hasEmbed ? 196 : mode !== 'text' ? 168 : 140;
      const ts = new Date().toISOString();
      setBoards((prev) => {
        const b = prev.find((x) => x.id === boardId);
        if (!b) return prev;
        const len = b.cards.length;
        const tx = 32 + (len % 4) * 24;
        const ty = 48 + (len % 5) * 28;
        const card = buildBoardCardFromNoteAtPoint(note, tx + w / 2, ty + h / 2);
        return prev.map((bb) =>
          bb.id === boardId ? { ...bb, cards: [...bb.cards, card], updatedAt: ts } : bb
        );
      });
      if (boardId !== activeBoardId) {
        boardZoomRef.current?.reset();
        setActiveBoardId(boardId);
        setLinkActive(false);
        setLinkSource(null);
        setBoardExpandedStickyId(null);
        setBoardExpandedMathBlockId(null);
        setBoardDraggingId(null);
      }
      switchTabWithAnimation('board');
    },
    [activeBoardId, switchTabWithAnimation]
  );

  /** Черновик в модалке: на доску попадает только после «Сохранить» (отмена не оставляет пустой стикер). */
  const addStickyAtPoint = useCallback(
    (x: number, y: number) => {
      const sw = 168;
      const sh = 140;
      const cw = canvasSize.w;
      const ch = canvasSize.h;
      const nx = Math.round(Math.max(16, Math.min(x - sw / 2, cw - sw - 16)));
      const ny = Math.round(Math.max(16, Math.min(y - sh / 2, ch - sh - 16)));
      const now = new Date().toISOString();
      const card: BoardCard = {
        id: newId('c'),
        title: 'Новый стикер',
        description: '',
        x: nx,
        y: ny,
        w: sw,
        h: sh,
        color: STICKY_PALETTE[cards.length % STICKY_PALETTE.length],
        createdAt: now,
        updatedAt: now,
      };
      setStickyModal(ensureStableStickyEmbeds(card));
    },
    [canvasSize.w, canvasSize.h, cards.length]
  );

  const addDocumentStickyAtPoint = useCallback(
    (x: number, y: number) => {
      const sw = 200;
      const sh = 148;
      const cw = canvasSize.w;
      const ch = canvasSize.h;
      const nx = Math.round(Math.max(16, Math.min(x - sw / 2, cw - sw - 16)));
      const ny = Math.round(Math.max(16, Math.min(y - sh / 2, ch - sh - 16)));
      const now = new Date().toISOString();
      const card: BoardCard = {
        id: newId('c'),
        title: 'Документ',
        description: '',
        contentMode: 'document',
        x: nx,
        y: ny,
        w: sw,
        h: sh,
        color: STICKY_PALETTE[cards.length % STICKY_PALETTE.length],
        createdAt: now,
        updatedAt: now,
      };
      setCards((list) => [...list, card]);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [canvasSize.w, canvasSize.h, cards.length, setCards]
  );

  const closeDocumentAddSheet = useCallback(() => {
    setDocumentAddSheetOpen(false);
    documentAddTargetRef.current = null;
  }, []);

  const applyJournalDocumentToBoardCard = useCallback((card: BoardCard, doc: JournalStickyDocument) => {
    const now = new Date().toISOString();
    setCards((list) => {
      const prev = list.find((c) => c.id === card.id);
      if (prev?.stickyDocument?.uri) void deleteJournalDocumentFile(prev.stickyDocument.uri);
      const nextCard: BoardCard = {
        ...card,
        stickyDocument: doc,
        contentMode: 'document',
        title: card.title.trim() || doc.fileName.replace(/\.[^/.]+$/, '') || 'Документ',
        updatedAt: now,
      };
      return applyStickySaveToBoard(list, card.id, nextCard);
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [setCards]);

  const handleDocumentSheetPickFile = useCallback(
    async (format: JournalStickyDocumentFormat) => {
      const ctx = documentAddTargetRef.current;
      closeDocumentAddSheet();
      const picked = await pickJournalBoardDocument(format);
      if (!picked || !ctx) return;
      if (ctx.kind === 'board') {
        applyJournalDocumentToBoardCard(ctx.card, picked);
      } else {
        setStickyModal((prev) => {
          if (!prev) return prev;
          if (prev.stickyDocument?.uri) void deleteJournalDocumentFile(prev.stickyDocument.uri);
          return { ...prev, stickyDocument: picked, contentMode: 'document' };
        });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    },
    [closeDocumentAddSheet, applyJournalDocumentToBoardCard]
  );

  const handleDocumentSheetEmptyPdf = useCallback(async () => {
    const ctx = documentAddTargetRef.current;
    closeDocumentAddSheet();
    const doc = await createEmptyJournalPdfDocument();
    if (!doc || !ctx) return;
    if (ctx.kind === 'board') {
      applyJournalDocumentToBoardCard(ctx.card, doc);
    } else {
      setStickyModal((prev) => {
        if (!prev) return prev;
        if (prev.stickyDocument?.uri) void deleteJournalDocumentFile(prev.stickyDocument.uri);
        return { ...prev, stickyDocument: doc, contentMode: 'document' };
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  }, [closeDocumentAddSheet, applyJournalDocumentToBoardCard]);

  const handleDocumentSheetEmptyWord = useCallback(() => {
    pendingWordCreateTargetRef.current = documentAddTargetRef.current;
    closeDocumentAddSheet();
    setWordCreateNameDraft('Новый документ');
    setWordCreateNameModalOpen(true);
  }, [closeDocumentAddSheet]);

  const confirmWordCreateName = useCallback(async () => {
    const ctx = pendingWordCreateTargetRef.current;
    pendingWordCreateTargetRef.current = null;
    setWordCreateNameModalOpen(false);
    const title = wordCreateNameDraft.trim() || 'Новый документ';
    const doc = await createEmptyJournalWordDocument(title);
    if (!doc || !ctx) return;
    if (ctx.kind === 'board') {
      applyJournalDocumentToBoardCard(ctx.card, doc);
    } else {
      setStickyModal((prev) => {
        if (!prev) return prev;
        if (prev.stickyDocument?.uri) void deleteJournalDocumentFile(prev.stickyDocument.uri);
        return { ...prev, stickyDocument: doc, contentMode: 'document' };
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  }, [wordCreateNameDraft, applyJournalDocumentToBoardCard]);

  const promptPickDocumentForBoardCard = useCallback((card: BoardCard) => {
    documentAddTargetRef.current = { kind: 'board', card };
    setDocumentAddSheetOpen(true);
  }, []);

  const addStickyNearCard = useCallback(
    (anchor: BoardCard) => {
      const cw = canvasSize.w;
      const ch = canvasSize.h;
      const sw = 168;
      const sh = 140;
      const gap = 16;
      let nx = anchor.x + anchor.w + gap;
      let ny = anchor.y;
      if (nx + sw > cw - 16) {
        nx = anchor.x - sw - gap;
      }
      if (nx < 16) {
        nx = anchor.x;
        ny = anchor.y + anchor.h + gap;
      }
      nx = Math.round(Math.max(16, Math.min(nx, cw - sw - 16)));
      ny = Math.round(Math.max(16, Math.min(ny, ch - sh - 16)));
      const now = new Date().toISOString();
      const card: BoardCard = {
        id: newId('c'),
        title: 'Новый стикер',
        description: '',
        x: nx,
        y: ny,
        w: sw,
        h: sh,
        color: STICKY_PALETTE[cards.length % STICKY_PALETTE.length],
        createdAt: now,
        updatedAt: now,
      };
      setStickyModal(ensureStableStickyEmbeds(card));
    },
    [canvasSize.w, canvasSize.h, cards.length]
  );

  const onEmptyBoardPressIn = useCallback(
    (e: GestureResponderEvent) => {
      if (scrollLocked) return;
      const now = Date.now();
      const prevTap = emptyBoardLastTapMsRef.current;
      if (prevTap > 0 && now - prevTap < 400) {
        emptyBoardLastTapMsRef.current = 0;
        emptyHoldAnimRef.current?.stop();
        emptyHoldAnimRef.current = null;
        emptyHoldProgress.stopAnimation();
        emptyHoldProgress.setValue(0);
        setEmptyBoardHoldActive(false);
        emptyHoldCompletedRef.current = false;
        boardZoomRef.current?.reset();
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        return;
      }
      emptyBoardLastTapMsRef.current = now;

      emptyHoldCompletedRef.current = false;
      const { locationX, locationY } = e.nativeEvent;
      canvasTapCoordsRef.current = { x: locationX, y: locationY };
      emptyBoardHoldAnchorRef.current = { x: locationX, y: locationY };
      setEmptyBoardHoldActive(true);
      emptyHoldProgress.setValue(0);
      emptyHoldAnimRef.current?.stop();
      const anim = Animated.timing(emptyHoldProgress, {
        toValue: 1,
        duration: boardSimplifiedActive ? BOARD_HOLD_DURATION_MS_LITE : BOARD_HOLD_DURATION_MS,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      });
      emptyHoldAnimRef.current = anim;
      anim.start(({ finished }) => {
        emptyHoldAnimRef.current = null;
        if (!finished) return;
        emptyHoldCompletedRef.current = true;
        emptyBoardLastTapMsRef.current = 0;
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setEmptyBoardHoldActive(false);
        emptyHoldProgress.setValue(0);
        setBoardEmptyMenuSpot({ x: locationX, y: locationY });
      });
    },
    [boardSimplifiedActive, scrollLocked, emptyHoldProgress]
  );

  const onEmptyBoardPressOut = useCallback(() => {
    const completed = emptyHoldCompletedRef.current;
    emptyHoldAnimRef.current?.stop();
    emptyHoldAnimRef.current = null;
    if (!completed) {
      emptyHoldProgress.setValue(0);
      setEmptyBoardHoldActive(false);
    }
    emptyHoldCompletedRef.current = false;
  }, [emptyHoldProgress]);

  const toggleBoardStickyExpand = useCallback(
    (card: BoardCard) => {
      if (linkActive) return;
      if (card.isFolder) return;
      if (card.photoFrameOnly && card.stickyEmbed?.kind === 'image') return;
      setBoardExpandedFolderId(null);
      setBoardExpandedWidgetId(null);
      setBoardWidgetWeatherDropdownId(null);
      setBoardWidgetNewsDropdownId(null);
      setBoardExpandedStickyId((id) => (id === card.id ? null : card.id));
    },
    [linkActive]
  );

  const toggleBoardWidgetExpand = useCallback((widgetId: string) => {
    setBoardWidgetWeatherDropdownId(null);
    setBoardWidgetNewsDropdownId(null);
    setBoardExpandedStickyId(null);
    setBoardExpandedFolderId(null);
    setBoardExpandedWidgetId((cur) => (cur === widgetId ? null : widgetId));
  }, []);

  const toggleBoardWidgetWeatherDropdown = useCallback((widgetId: string) => {
    setBoardExpandedWidgetId(null);
    setBoardExpandedStickyId(null);
    setBoardWidgetNewsDropdownId(null);
    setBoardWidgetWeatherDropdownId((cur) => (cur === widgetId ? null : widgetId));
  }, []);

  const toggleBoardWidgetNewsDropdown = useCallback((widgetId: string) => {
    setBoardExpandedWidgetId(null);
    setBoardExpandedStickyId(null);
    setBoardWidgetWeatherDropdownId(null);
    setBoardWidgetNewsDropdownId((cur) => (cur === widgetId ? null : widgetId));
  }, []);

  const commitFolderMergeToBoard = useCallback(
    (movedId: string, targetId: string, x: number, y: number) => {
      setCards((list) => {
        const next = mergeTwoBoardCards(list, movedId, targetId, { x, y }, newId);
        const newFolder = next.find((c) => !list.some((l) => l.id === c.id));
        if (newFolder) {
          queueMicrotask(() => {
            setEvents((ev) =>
              ev.map((e) =>
                e.cardId === movedId || e.cardId === targetId ? { ...e, cardId: newFolder.id } : e
              )
            );
            setEdges((edgeList) => {
              const mapped = edgeList.map((e) => {
                const fk = defaultEdgeKind(e.fromKind);
                const tk = defaultEdgeKind(e.toKind);
                const newFrom =
                  fk === 'card' && (e.fromId === movedId || e.fromId === targetId) ? newFolder.id : e.fromId;
                const newTo =
                  tk === 'card' && (e.toId === movedId || e.toId === targetId) ? newFolder.id : e.toId;
                return { ...e, fromId: newFrom, toId: newTo };
              });
              const seen = new Set<string>();
              return mapped.filter((e) => {
                const fk = defaultEdgeKind(e.fromKind);
                const tk = defaultEdgeKind(e.toKind);
                if (fk === tk && e.fromId === e.toId) return false;
                const key = boardEdgePairKey(e);
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
              });
            });
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          });
        }
        setBoardExpandedFolderId((fid) => {
          if (fid === movedId || fid === targetId) return null;
          return fid;
        });
        return next;
      });
    },
    [setCards, setEvents, setEdges]
  );

  const commitPairFolderMerge = useCallback(
    (
      mergeRes: NonNullable<ReturnType<typeof mergePairIntoBoardFolder>>,
      removedCardIds: string[],
      stripCanvasEndpoints: { kind: BoardEdgeEndpointKind; id: string }[]
    ) => {
      setCards(mergeRes.cards);
      setXyCharts(mergeRes.xyCharts);
      setMathBlocks(mergeRes.mathBlocks);
      setBoardTables(mergeRes.boardTables);
      const fid = mergeRes.newFolderId;
      queueMicrotask(() => {
        setEvents((ev) =>
          ev.map((e) =>
            e.cardId != null && removedCardIds.includes(e.cardId) ? { ...e, cardId: fid } : e
          )
        );
        setEdges((edgeList) => {
          let mapped = edgeList.map((e) => {
            let fromId = e.fromId;
            let toId = e.toId;
            const fk = defaultEdgeKind(e.fromKind);
            const tk = defaultEdgeKind(e.toKind);
            if (fk === 'card' && removedCardIds.includes(fromId)) fromId = fid;
            if (tk === 'card' && removedCardIds.includes(toId)) toId = fid;
            return { ...e, fromId, toId, fromKind: fk, toKind: tk };
          });
          for (const sc of stripCanvasEndpoints) {
            mapped = mapped.filter((ex) => !edgeTouchesEndpoint(ex, sc.kind, sc.id));
          }
          const seen = new Set<string>();
          return mapped.filter((e) => {
            const fk = defaultEdgeKind(e.fromKind);
            const tk = defaultEdgeKind(e.toKind);
            if (fk === tk && e.fromId === e.toId) return false;
            const key = boardEdgePairKey(e);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      });
      setBoardExpandedFolderId((expId) =>
        expId != null && removedCardIds.includes(expId) ? null : expId
      );
      setBoardMergeHoverTarget(null);
      mergeHoverPrevRef.current = null;
    },
    [setCards, setXyCharts, setMathBlocks, setBoardTables, setEvents, setEdges]
  );

  const startMergeFlyToFolderAnimation = useCallback(
    (args: {
      sourceKind: BoardEdgeEndpointKind;
      sourceId: string;
      targetKind: BoardEdgeEndpointKind;
      targetId: string;
      flyX: number;
      flyY: number;
      flyW: number;
      flyH: number;
      flyColor: string;
      flyTitle: string;
      tcx: number;
      tcy: number;
      commit: () => void;
    }) => {
      const dx = args.tcx - (args.flyX + args.flyW / 2);
      const dy = args.tcy - (args.flyY + args.flyH / 2);
      const progress = new Animated.Value(0);
      setMergeFly({
        sourceKind: args.sourceKind,
        targetKind: args.targetKind,
        sourceId: args.sourceId,
        targetId: args.targetId,
        x: args.flyX,
        y: args.flyY,
        w: args.flyW,
        h: args.flyH,
        color: args.flyColor,
        title: args.flyTitle,
        dx,
        dy,
        progress,
      });
      Animated.timing(progress, {
        toValue: 1,
        duration: 420,
        useNativeDriver: true,
        easing: Easing.out(Easing.cubic),
      }).start(({ finished }) => {
        if (finished) {
          args.commit();
          requestAnimationFrame(() => setMergeFly(null));
        }
      });
    },
    []
  );

  const startFolderMergeAnimation = useCallback(
    (movedId: string, targetId: string, x: number, y: number, moved: BoardCard, target: BoardCard) => {
      const tcx = target.x + target.w / 2;
      const tcy = target.y + target.h / 2;
      startMergeFlyToFolderAnimation({
        sourceKind: 'card',
        sourceId: movedId,
        targetKind: 'card',
        targetId,
        flyX: x,
        flyY: y,
        flyW: moved.w,
        flyH: moved.h,
        flyColor: moved.isFolder ? '#eceff4' : moved.color ?? '#eceff4',
        flyTitle: moved.title?.trim() || 'Стикер',
        tcx,
        tcy,
        commit: () => commitFolderMergeToBoard(movedId, targetId, x, y),
      });
    },
    [commitFolderMergeToBoard, startMergeFlyToFolderAnimation]
  );

  const scheduleFolderMerge = useCallback(
    (movedId: string, targetId: string, x: number, y: number) => {
      const edgesSnap = edgesRef.current;
      const touching = edgesTouchingCard(edgesSnap, movedId);
      const blocking = edgesBlockingFolderMerge(edgesSnap, movedId, targetId);
      const moved = cardsRef.current.find((c) => c.id === movedId);
      const target = cardsRef.current.find((c) => c.id === targetId);
      if (!moved || !target) return;

      const runMerge = () => {
        const blockNow = edgesBlockingFolderMerge(edgesRef.current, movedId, targetId);
        if (blockNow.length > 0) {
          setEdges((e) => stripEdgesTouchingCard(e, movedId));
        }
        const m = cardsRef.current.find((c) => c.id === movedId);
        const t = cardsRef.current.find((c) => c.id === targetId);
        if (!m || !t) return;
        startFolderMergeAnimation(movedId, targetId, x, y, m, t);
      };

      if (touching.length === 0) {
        runMerge();
        return;
      }

      const showAlert = () => {
        const lines =
          blocking.length > 0
            ? formatMergeEdgeLines(blocking, movedId, (kind, id) =>
                boardEdgeEndpointLabel(kind, id, cardByIdRef.current, xyChartByIdRef.current)
              )
            : [];
        const body =
          blocking.length > 0
            ? lines.length > 0
              ? `У стикера есть связи с:\n${lines.map((line) => `• ${line}`).join('\n')}\n\nСвязи будут удалены. Переместить в папку?`
              : 'У стикера есть связи с другими объектами. Связи будут удалены. Переместить в папку?'
            : 'У стикера есть связь с этой папкой. При объединении она будет перенесена на новую папку. Продолжить?';
        Alert.alert('Перемещение в папку', body, [
          { text: 'Отмена', style: 'cancel' },
          { text: 'Да', onPress: runMerge },
        ]);
      };

      if (Platform.OS === 'android') {
        setTimeout(showAlert, 32);
      } else {
        showAlert();
      }
    },
       [setEdges, startFolderMergeAnimation]
  );

  const scheduleCanvasCardPairMerge = useCallback(
    (movedKind: CanvasFolderKind, movedCanvasId: string, targetCardId: string, dropX: number, dropY: number) => {
      const mk: BoardEdgeEndpointKind =
        movedKind === 'xyChart' ? 'xyChart' : movedKind === 'mathBlock' ? 'mathBlock' : 'boardTable';
      const card = cardsRef.current.find((c) => c.id === targetCardId);
      if (!card || card.pinned || card.isFolder) return;

      let flyX = 0;
      let flyY = 0;
      let flyW = 200;
      let flyH = 172;
      let flyColor = '#e3f2fd';
      let flyTitle = 'Объект';
      if (movedKind === 'xyChart') {
        const ch = xyChartsRef.current.find((c) => c.id === movedCanvasId);
        if (!ch) return;
        flyX = ch.x;
        flyY = ch.y;
        flyW = ch.w;
        flyH = ch.h;
        flyColor = '#e3f2fd';
        flyTitle = ch.title.trim() || 'График';
      } else if (movedKind === 'mathBlock') {
        const bl = mathBlocksRef.current.find((b) => b.id === movedCanvasId);
        if (!bl) return;
        flyX = bl.x;
        flyY = bl.y;
        flyW = bl.w;
        flyH = bl.h;
        flyColor = bl.color;
        flyTitle = 'Формулы';
      } else {
        const tb = boardTablesRef.current.find((t) => t.id === movedCanvasId);
        if (!tb) return;
        flyX = tb.x;
        flyY = tb.y;
        flyW = tb.w;
        flyH = tb.h;
        flyColor = tb.color;
        flyTitle = 'Таблица';
      }

      const runMerge = () => {
        if (edgesBlockingMixedMerge(edgesRef.current, mk, movedCanvasId, 'card', targetCardId).length > 0) {
          setEdges((e) => stripEdgesTouchingEndpoint(e, mk, movedCanvasId));
        }
        const t = cardsRef.current.find((c) => c.id === targetCardId);
        if (!t || t.pinned || t.isFolder) return;
        const tcx = t.x + t.w / 2;
        const tcy = t.y + t.h / 2;
        startMergeFlyToFolderAnimation({
          sourceKind: mk,
          sourceId: movedCanvasId,
          targetKind: 'card',
          targetId: targetCardId,
          flyX,
          flyY,
          flyW,
          flyH,
          flyColor,
          flyTitle,
          tcx,
          tcy,
          commit: () => {
            const cNow = cardsRef.current.find((c) => c.id === targetCardId);
            if (!cNow || cNow.pinned || cNow.isFolder) return;
            const wid = newId('c');
            let wrap: BoardCard;
            if (movedKind === 'xyChart') {
              const ch = xyChartsRef.current.find((x) => x.id === movedCanvasId);
              if (!ch) return;
              wrap = wrapXyChartAsFolderPseudocard(ch, wid);
            } else if (movedKind === 'mathBlock') {
              const bl = mathBlocksRef.current.find((b) => b.id === movedCanvasId);
              if (!bl) return;
              wrap = wrapMathBlockAsFolderPseudocard(bl, wid);
            } else {
              const tb = boardTablesRef.current.find((x) => x.id === movedCanvasId);
              if (!tb) return;
              wrap = wrapBoardTableAsFolderPseudocard(tb, wid);
            }
            const rx: string[] = [];
            const rmb: string[] = [];
            const rtb: string[] = [];
            if (movedKind === 'xyChart') rx.push(movedCanvasId);
            else if (movedKind === 'mathBlock') rmb.push(movedCanvasId);
            else rtb.push(movedCanvasId);
            const res = mergePairIntoBoardFolder(
              cardsRef.current,
              xyChartsRef.current,
              mathBlocksRef.current,
              boardTablesRef.current,
              [wrap],
              flattenFolderItems(cNow),
              { x: dropX, y: dropY },
              { x: cNow.x, y: cNow.y },
              [cNow.id],
              rx,
              rmb,
              rtb,
              newId
            );
            if (res) {
              commitPairFolderMerge(res, [cNow.id], [{ kind: mk, id: movedCanvasId }]);
            }
          },
        });
      };

      const touching = edgesTouchingEndpoint(edgesRef.current, mk, movedCanvasId);
      if (touching.length === 0) {
        runMerge();
        return;
      }
      const blocking = edgesBlockingMixedMerge(edgesRef.current, mk, movedCanvasId, 'card', targetCardId);
      const showAlert = () => {
        const body =
          blocking.length > 0
            ? 'У объекта есть связи с другими элементами доски. Связи будут удалены. Сложить в папку?'
            : 'У объекта есть связь с целью. При объединении она будет перенесена на новую папку. Продолжить?';
        Alert.alert('Перемещение в папку', body, [
          { text: 'Отмена', style: 'cancel' },
          { text: 'Да', onPress: runMerge },
        ]);
      };
      if (Platform.OS === 'android') {
        setTimeout(showAlert, 32);
      } else {
        showAlert();
      }
    },
    [commitPairFolderMerge, setEdges, startMergeFlyToFolderAnimation]
  );

  const scheduleStickerCanvasPairMerge = useCallback(
    (movedCardId: string, targetKind: CanvasFolderKind, targetCanvasId: string, dropX: number, dropY: number) => {
      const tk: BoardEdgeEndpointKind =
        targetKind === 'xyChart' ? 'xyChart' : targetKind === 'mathBlock' ? 'mathBlock' : 'boardTable';
      const moved = cardsRef.current.find((c) => c.id === movedCardId);
      if (!moved || moved.pinned) return;

      let tcx = 0;
      let tcy = 0;
      if (targetKind === 'xyChart') {
        const ch = xyChartsRef.current.find((c) => c.id === targetCanvasId);
        if (!ch) return;
        tcx = ch.x + ch.w / 2;
        tcy = ch.y + ch.h / 2;
      } else if (targetKind === 'mathBlock') {
        const bl = mathBlocksRef.current.find((b) => b.id === targetCanvasId);
        if (!bl) return;
        tcx = bl.x + bl.w / 2;
        tcy = bl.y + bl.h / 2;
      } else {
        const tb = boardTablesRef.current.find((t) => t.id === targetCanvasId);
        if (!tb) return;
        tcx = tb.x + tb.w / 2;
        tcy = tb.y + tb.h / 2;
      }

      const runMerge = () => {
        if (edgesBlockingMixedMerge(edgesRef.current, 'card', movedCardId, tk, targetCanvasId).length > 0) {
          setEdges((e) => stripEdgesTouchingCard(e, movedCardId));
        }
        const m = cardsRef.current.find((c) => c.id === movedCardId);
        if (!m || m.pinned) return;
        startMergeFlyToFolderAnimation({
          sourceKind: 'card',
          sourceId: movedCardId,
          targetKind: tk,
          targetId: targetCanvasId,
          flyX: dropX,
          flyY: dropY,
          flyW: m.w,
          flyH: m.h,
          flyColor: m.isFolder ? '#eceff4' : m.color ?? '#eceff4',
          flyTitle: m.title?.trim() || 'Стикер',
          tcx,
          tcy,
          commit: () => {
            const mNow = cardsRef.current.find((c) => c.id === movedCardId);
            if (!mNow || mNow.pinned) return;
            const wid = newId('c');
            let wrap: BoardCard;
            if (targetKind === 'xyChart') {
              const ch = xyChartsRef.current.find((c) => c.id === targetCanvasId);
              if (!ch) return;
              wrap = wrapXyChartAsFolderPseudocard(ch, wid);
            } else if (targetKind === 'mathBlock') {
              const bl = mathBlocksRef.current.find((b) => b.id === targetCanvasId);
              if (!bl) return;
              wrap = wrapMathBlockAsFolderPseudocard(bl, wid);
            } else {
              const tb = boardTablesRef.current.find((t) => t.id === targetCanvasId);
              if (!tb) return;
              wrap = wrapBoardTableAsFolderPseudocard(tb, wid);
            }
            const rx: string[] = [];
            const rmb: string[] = [];
            const rtb: string[] = [];
            if (targetKind === 'xyChart') rx.push(targetCanvasId);
            else if (targetKind === 'mathBlock') rmb.push(targetCanvasId);
            else rtb.push(targetCanvasId);
            const res = mergePairIntoBoardFolder(
              cardsRef.current,
              xyChartsRef.current,
              mathBlocksRef.current,
              boardTablesRef.current,
              flattenFolderItems(mNow),
              [wrap],
              { x: dropX, y: dropY },
              targetKind === 'xyChart'
                ? (() => {
                    const ch = xyChartsRef.current.find((c) => c.id === targetCanvasId)!;
                    return { x: ch.x, y: ch.y };
                  })()
                : targetKind === 'mathBlock'
                  ? (() => {
                      const bl = mathBlocksRef.current.find((b) => b.id === targetCanvasId)!;
                      return { x: bl.x, y: bl.y };
                    })()
                  : (() => {
                      const tb = boardTablesRef.current.find((t) => t.id === targetCanvasId)!;
                      return { x: tb.x, y: tb.y };
                    })(),
              [mNow.id],
              rx,
              rmb,
              rtb,
              newId
            );
            if (res) {
              commitPairFolderMerge(res, [mNow.id], [{ kind: tk, id: targetCanvasId }]);
            }
          },
        });
      };

      const touching = edgesTouchingCard(edgesRef.current, movedCardId);
      if (touching.length === 0) {
        runMerge();
        return;
      }
      const blocking = edgesBlockingMixedMerge(edgesRef.current, 'card', movedCardId, tk, targetCanvasId);
      const showAlert = () => {
        const lines =
          blocking.length > 0
            ? formatMergeEdgeLines(blocking, movedCardId, (kind, eid) =>
                boardEdgeEndpointLabel(kind, eid, cardByIdRef.current, xyChartByIdRef.current)
              )
            : [];
        const body =
          blocking.length > 0
            ? lines.length > 0
              ? `У стикера есть связи с:\n${lines.map((line) => `• ${line}`).join('\n')}\n\nСвязи будут удалены. Переместить в папку?`
              : 'У стикера есть связи с другими объектами. Связи будут удалены. Переместить в папку?'
            : 'У стикера есть связь с этим объектом. При объединении она будет перенесена на новую папку. Продолжить?';
        Alert.alert('Перемещение в папку', body, [
          { text: 'Отмена', style: 'cancel' },
          { text: 'Да', onPress: runMerge },
        ]);
      };
      if (Platform.OS === 'android') {
        setTimeout(showAlert, 32);
      } else {
        showAlert();
      }
    },
    [commitPairFolderMerge, setEdges, startMergeFlyToFolderAnimation]
  );

  const scheduleCanvasCanvasPairMerge = useCallback(
    (
      movedKind: CanvasFolderKind,
      movedId: string,
      targetKind: CanvasFolderKind,
      targetId: string,
      dropX: number,
      dropY: number
    ) => {
      const mk: BoardEdgeEndpointKind =
        movedKind === 'xyChart' ? 'xyChart' : movedKind === 'mathBlock' ? 'mathBlock' : 'boardTable';
      const tk: BoardEdgeEndpointKind =
        targetKind === 'xyChart' ? 'xyChart' : targetKind === 'mathBlock' ? 'mathBlock' : 'boardTable';

      let flyX = 0;
      let flyY = 0;
      let flyW = 200;
      let flyH = 172;
      let flyColor = '#e3f2fd';
      let flyTitle = 'Объект';
      if (movedKind === 'xyChart') {
        const ch = xyChartsRef.current.find((c) => c.id === movedId);
        if (!ch) return;
        flyX = ch.x;
        flyY = ch.y;
        flyW = ch.w;
        flyH = ch.h;
        flyColor = '#e3f2fd';
        flyTitle = ch.title.trim() || 'График';
      } else if (movedKind === 'mathBlock') {
        const bl = mathBlocksRef.current.find((b) => b.id === movedId);
        if (!bl) return;
        flyX = bl.x;
        flyY = bl.y;
        flyW = bl.w;
        flyH = bl.h;
        flyColor = bl.color;
        flyTitle = 'Формулы';
      } else {
        const tb = boardTablesRef.current.find((t) => t.id === movedId);
        if (!tb) return;
        flyX = tb.x;
        flyY = tb.y;
        flyW = tb.w;
        flyH = tb.h;
        flyColor = tb.color;
        flyTitle = 'Таблица';
      }

      let tcx = 0;
      let tcy = 0;
      let ax = 0;
      let ay = 0;
      if (targetKind === 'xyChart') {
        const ch = xyChartsRef.current.find((c) => c.id === targetId);
        if (!ch) return;
        tcx = ch.x + ch.w / 2;
        tcy = ch.y + ch.h / 2;
        ax = ch.x;
        ay = ch.y;
      } else if (targetKind === 'mathBlock') {
        const bl = mathBlocksRef.current.find((b) => b.id === targetId);
        if (!bl) return;
        tcx = bl.x + bl.w / 2;
        tcy = bl.y + bl.h / 2;
        ax = bl.x;
        ay = bl.y;
      } else {
        const tb = boardTablesRef.current.find((t) => t.id === targetId);
        if (!tb) return;
        tcx = tb.x + tb.w / 2;
        tcy = tb.y + tb.h / 2;
        ax = tb.x;
        ay = tb.y;
      }

      const runMerge = () => {
        if (edgesBlockingMixedMerge(edgesRef.current, mk, movedId, tk, targetId).length > 0) {
          setEdges((e) => stripEdgesTouchingEndpoint(e, mk, movedId));
        }
        startMergeFlyToFolderAnimation({
          sourceKind: mk,
          sourceId: movedId,
          targetKind: tk,
          targetId,
          flyX,
          flyY,
          flyW,
          flyH,
          flyColor,
          flyTitle,
          tcx,
          tcy,
          commit: () => {
            const widA = newId('c');
            const widB = newId('c');
            let wrapA: BoardCard;
            let wrapB: BoardCard;
            if (movedKind === 'xyChart') {
              const ch = xyChartsRef.current.find((c) => c.id === movedId);
              if (!ch) return;
              wrapA = wrapXyChartAsFolderPseudocard(ch, widA);
            } else if (movedKind === 'mathBlock') {
              const bl = mathBlocksRef.current.find((b) => b.id === movedId);
              if (!bl) return;
              wrapA = wrapMathBlockAsFolderPseudocard(bl, widA);
            } else {
              const tb = boardTablesRef.current.find((t) => t.id === movedId);
              if (!tb) return;
              wrapA = wrapBoardTableAsFolderPseudocard(tb, widA);
            }
            if (targetKind === 'xyChart') {
              const ch = xyChartsRef.current.find((c) => c.id === targetId);
              if (!ch) return;
              wrapB = wrapXyChartAsFolderPseudocard(ch, widB);
            } else if (targetKind === 'mathBlock') {
              const bl = mathBlocksRef.current.find((b) => b.id === targetId);
              if (!bl) return;
              wrapB = wrapMathBlockAsFolderPseudocard(bl, widB);
            } else {
              const tb = boardTablesRef.current.find((t) => t.id === targetId);
              if (!tb) return;
              wrapB = wrapBoardTableAsFolderPseudocard(tb, widB);
            }
            const rx: string[] = [];
            const rmb: string[] = [];
            const rtb: string[] = [];
            if (movedKind === 'xyChart') rx.push(movedId);
            else if (movedKind === 'mathBlock') rmb.push(movedId);
            else rtb.push(movedId);
            if (targetKind === 'xyChart') rx.push(targetId);
            else if (targetKind === 'mathBlock') rmb.push(targetId);
            else rtb.push(targetId);
            const res = mergePairIntoBoardFolder(
              cardsRef.current,
              xyChartsRef.current,
              mathBlocksRef.current,
              boardTablesRef.current,
              [wrapA],
              [wrapB],
              { x: dropX, y: dropY },
              { x: ax, y: ay },
              [],
              rx,
              rmb,
              rtb,
              newId
            );
            if (res) {
              commitPairFolderMerge(res, [], [
                { kind: mk, id: movedId },
                { kind: tk, id: targetId },
              ]);
            }
          },
        });
      };

      const touching = edgesTouchingEndpoint(edgesRef.current, mk, movedId);
      if (touching.length === 0) {
        runMerge();
        return;
      }
      const blocking = edgesBlockingMixedMerge(edgesRef.current, mk, movedId, tk, targetId);
      const showAlert = () => {
        const body =
          blocking.length > 0
            ? 'У объекта есть связи с другими элементами доски. Связи будут удалены. Сложить в папку?'
            : 'У объекта есть связь с целью. При объединении она будет перенесена на новую папку. Продолжить?';
        Alert.alert('Перемещение в папку', body, [
          { text: 'Отмена', style: 'cancel' },
          { text: 'Да', onPress: runMerge },
        ]);
      };
      if (Platform.OS === 'android') {
        setTimeout(showAlert, 32);
      } else {
        showAlert();
      }
    },
    [commitPairFolderMerge, setEdges, startMergeFlyToFolderAnimation]
  );

  const moveCard = useCallback(
    (id: string, x: number, y: number) => {
      const moved0 = cardsRef.current.find((c) => c.id === id);
      if (!moved0) return;
      const { w: ww, h: wh } = boardWorkBounds;
      const { x: cx, y: cy } = clampBoardItemToWorkZone(x, y, moved0.w, moved0.h, ww, wh);
      if (linkActiveRef.current) {
        setCards((list) => list.map((c) => (c.id === id && !c.pinned ? { ...c, x: cx, y: cy } : c)));
        return;
      }
      setCards((list) => {
        const moved = list.find((c) => c.id === id);
        if (!moved || moved.pinned) {
          return list.map((c) => (c.id === id ? { ...c, x: cx, y: cy } : c));
        }
        const others = list.filter((c) => c.id !== id);
        const target = others.find((o) => shouldMergeOnDrop(moved, cx, cy, o));
        if (target) {
          const tid = target.id;
          const dropX = cx;
          const dropY = cy;
          requestAnimationFrame(() => {
            scheduleFolderMerge(id, tid, dropX, dropY);
          });
        } else {
          const rect = { x: cx, y: cy, w: moved.w, h: moved.h };
          const canvasT = findFirstCanvasMergeTargetForRect(
            rect,
            xyChartsRef.current,
            mathBlocksRef.current,
            boardTablesRef.current
          );
          if (canvasT) {
            const dropX = cx;
            const dropY = cy;
            requestAnimationFrame(() => {
              scheduleStickerCanvasPairMerge(id, canvasT.kind, canvasT.id, dropX, dropY);
            });
          }
        }
        return list.map((c) => (c.id === id ? { ...c, x: cx, y: cy } : c));
      });
    },
    [setCards, scheduleFolderMerge, scheduleStickerCanvasPairMerge, boardWorkBounds]
  );

  const extractFolderChildToBoard = useCallback(
    (folderId: string, childId: string, boardX: number, boardY: number) => {
      let promoted: ExtractFolderItemResult['promoted'];
      let residualPromoted: ExtractFolderItemResult['residualPromoted'];
      setCards((list) => {
        const { cards: next, promoted: p, residualPromoted: r } = extractFolderItemToBoard(
          list,
          folderId,
          childId,
          boardX,
          boardY
        );
        promoted = p;
        residualPromoted = r;
        return next;
      });
      const applyCanvasPromoted = (p: ExtractFolderItemResult['promoted']) => {
        if (p?.kind === 'xyChart') {
          setXyCharts((prev) => [...prev, p.chart]);
        } else if (p?.kind === 'mathBlock') {
          setMathBlocks((prev) => [...prev, p.block]);
        } else if (p?.kind === 'boardTable') {
          setBoardTables((prev) => [...prev, p.table]);
        }
      };
      applyCanvasPromoted(promoted);
      applyCanvasPromoted(residualPromoted);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    },
    [setCards, setXyCharts, setMathBlocks, setBoardTables]
  );

  const openFolderChildEditor = useCallback((child: BoardCard) => {
    setStickyModal(ensureStableStickyEmbeds(child));
  }, []);

  const ungroupFolderFromMenu = useCallback(
    (folderId: string) => {
      let firstChildId: string | undefined;
      let extraXy: BoardXYChart[] = [];
      let extraMb: BoardMathBlock[] = [];
      let extraBt: BoardTableBlock[] = [];
      setCards((list) => {
        const folder = list.find((c) => c.id === folderId);
        firstChildId = folder?.folderItems?.[0]?.id;
        const res = ungroupFolder(list, folderId);
        extraXy = res.extraXyCharts;
        extraMb = res.extraMathBlocks;
        extraBt = res.extraBoardTables;
        return res.cards;
      });
      if (extraXy.length) setXyCharts((prev) => [...prev, ...extraXy]);
      if (extraMb.length) setMathBlocks((prev) => [...prev, ...extraMb]);
      if (extraBt.length) setBoardTables((prev) => [...prev, ...extraBt]);
      if (firstChildId) {
        setEvents((ev) =>
          ev.map((e) => (e.cardId === folderId ? { ...e, cardId: firstChildId! } : e))
        );
      }
      setBoardExpandedFolderId(null);
      setStickyActionsCard(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [setCards, setXyCharts, setMathBlocks, setBoardTables, setEvents]
  );

  const commitCanvasFolderMerge = useCallback(
    (kind: CanvasFolderKind, itemId: string, targetFolderId: string) => {
      const c = cardsRef.current;
      const xy = xyChartsRef.current;
      const mb = mathBlocksRef.current;
      const bt = boardTablesRef.current;
      const wrapperId = newId('c');
      const res = mergeCanvasIntoFolder(c, xy, mb, bt, kind, itemId, targetFolderId, wrapperId);
      if (!res) return;
      setCards(res.cards);
      setXyCharts(res.xyCharts);
      setMathBlocks(res.mathBlocks);
      setBoardTables(res.boardTables);
      const edgeKind: BoardEdgeEndpointKind =
        kind === 'xyChart' ? 'xyChart' : kind === 'mathBlock' ? 'mathBlock' : 'boardTable';
      setEdges((edges) => edges.filter((e) => !edgeTouchesEndpoint(e, edgeKind, itemId)));
      setBoardMergeHoverTarget(null);
      mergeHoverPrevRef.current = null;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [setCards, setXyCharts, setMathBlocks, setBoardTables, setEdges]
  );

  const moveXyChart = useCallback(
    (id: string, x: number, y: number) => {
      const ts = new Date().toISOString();
      const item0 = xyChartsRef.current.find((c) => c.id === id);
      if (!item0) return;
      const { w: ww, h: wh } = boardWorkBounds;
      const { x: cx, y: cy } = clampBoardItemToWorkZone(x, y, item0.w, item0.h, ww, wh);
      if (linkActiveRef.current) {
        setXyCharts((list) =>
          list.map((c) => (c.id === id && !c.pinned ? { ...c, x: cx, y: cy, updatedAt: ts } : c))
        );
        return;
      }
      const item = xyChartsRef.current.find((c) => c.id === id);
      if (!item) return;
      if (item.pinned) {
        setXyCharts((list) => list.map((c) => (c.id === id ? { ...c, x: cx, y: cy, updatedAt: ts } : c)));
        return;
      }
      const rect = { x: cx, y: cy, w: item.w, h: item.h };
      const cardT = findFirstCardMergeTargetForRect(cardsRef.current, rect);
      if (cardT) {
        if (cardT.isFolder) {
          commitCanvasFolderMerge('xyChart', id, cardT.id);
          return;
        }
        scheduleCanvasCardPairMerge('xyChart', id, cardT.id, cx, cy);
        return;
      }
      const canvT = findFirstCanvasMergeTargetForRect(
        rect,
        xyChartsRef.current,
        mathBlocksRef.current,
        boardTablesRef.current,
        { kind: 'xyChart', id }
      );
      if (canvT) {
        scheduleCanvasCanvasPairMerge('xyChart', id, canvT.kind, canvT.id, cx, cy);
        return;
      }
      setXyCharts((list) => list.map((c) => (c.id === id ? { ...c, x: cx, y: cy, updatedAt: ts } : c)));
    },
    [setXyCharts, commitCanvasFolderMerge, scheduleCanvasCardPairMerge, scheduleCanvasCanvasPairMerge, boardWorkBounds]
  );

  const moveMathBlock = useCallback(
    (id: string, x: number, y: number) => {
      const item0 = mathBlocksRef.current.find((b) => b.id === id);
      if (!item0) return;
      const { w: ww, h: wh } = boardWorkBounds;
      const { x: cx, y: cy } = clampBoardItemToWorkZone(x, y, item0.w, item0.h, ww, wh);
      if (linkActiveRef.current) {
        setMathBlocks((list) => list.map((b) => (b.id === id && !b.pinned ? { ...b, x: cx, y: cy } : b)));
        return;
      }
      const item = mathBlocksRef.current.find((b) => b.id === id);
      if (!item) return;
      if (item.pinned) {
        setMathBlocks((list) => list.map((b) => (b.id === id ? { ...b, x: cx, y: cy } : b)));
        return;
      }
      const rect = { x: cx, y: cy, w: item.w, h: item.h };
      const cardT = findFirstCardMergeTargetForRect(cardsRef.current, rect);
      if (cardT) {
        if (cardT.isFolder) {
          commitCanvasFolderMerge('mathBlock', id, cardT.id);
          return;
        }
        scheduleCanvasCardPairMerge('mathBlock', id, cardT.id, cx, cy);
        return;
      }
      const canvT = findFirstCanvasMergeTargetForRect(
        rect,
        xyChartsRef.current,
        mathBlocksRef.current,
        boardTablesRef.current,
        { kind: 'mathBlock', id }
      );
      if (canvT) {
        scheduleCanvasCanvasPairMerge('mathBlock', id, canvT.kind, canvT.id, cx, cy);
        return;
      }
      setMathBlocks((list) => list.map((b) => (b.id === id ? { ...b, x: cx, y: cy } : b)));
    },
    [setMathBlocks, commitCanvasFolderMerge, scheduleCanvasCardPairMerge, scheduleCanvasCanvasPairMerge, boardWorkBounds]
  );

  const moveBoardTableBlock = useCallback(
    (id: string, x: number, y: number) => {
      const item0 = boardTablesRef.current.find((b) => b.id === id);
      if (!item0) return;
      const { w: ww, h: wh } = boardWorkBounds;
      const { x: cx, y: cy } = clampBoardItemToWorkZone(x, y, item0.w, item0.h, ww, wh);
      if (linkActiveRef.current) {
        setBoardTables((list) => list.map((b) => (b.id === id && !b.pinned ? { ...b, x: cx, y: cy } : b)));
        return;
      }
      const item = boardTablesRef.current.find((b) => b.id === id);
      if (!item) return;
      if (item.pinned) {
        setBoardTables((list) => list.map((b) => (b.id === id ? { ...b, x: cx, y: cy } : b)));
        return;
      }
      const rect = { x: cx, y: cy, w: item.w, h: item.h };
      const cardT = findFirstCardMergeTargetForRect(cardsRef.current, rect);
      if (cardT) {
        if (cardT.isFolder) {
          commitCanvasFolderMerge('boardTable', id, cardT.id);
          return;
        }
        scheduleCanvasCardPairMerge('boardTable', id, cardT.id, cx, cy);
        return;
      }
      const canvT = findFirstCanvasMergeTargetForRect(
        rect,
        xyChartsRef.current,
        mathBlocksRef.current,
        boardTablesRef.current,
        { kind: 'boardTable', id }
      );
      if (canvT) {
        scheduleCanvasCanvasPairMerge('boardTable', id, canvT.kind, canvT.id, cx, cy);
        return;
      }
      setBoardTables((list) => list.map((b) => (b.id === id ? { ...b, x: cx, y: cy } : b)));
    },
    [setBoardTables, commitCanvasFolderMerge, scheduleCanvasCardPairMerge, scheduleCanvasCanvasPairMerge, boardWorkBounds]
  );

  const moveBoardWidget = useCallback(
    (id: string, x: number, y: number) => {
      const w0 = boardWidgetsRef.current.find((w) => w.id === id);
      if (!w0) return;
      const { w: ww, h: wh } = boardWorkBounds;
      const { x: cx, y: cy } = clampBoardItemToWorkZone(x, y, w0.w, w0.h, ww, wh);
      setBoardWidgets((list) => list.map((w) => (w.id === id ? { ...w, x: cx, y: cy } : w)));
    },
    [setBoardWidgets, boardWorkBounds]
  );

  const removeBoardWidget = useCallback(
    (id: string) => {
      setBoardWidgets((list) => list.filter((w) => w.id !== id));
      setBoardExpandedWidgetId((cur) => (cur === id ? null : cur));
      setBoardWidgetWeatherDropdownId((cur) => (cur === id ? null : cur));
      setBoardWidgetNewsDropdownId((cur) => (cur === id ? null : cur));
      setEvents((evs) => evs.filter((e) => e.boardWidgetId !== id));
    },
    [setBoardWidgets, setEvents]
  );

  const updateBoardWidgetConfig = useCallback(
    (id: string, config: BoardWidgetConfig) => {
      setBoardWidgets((list) =>
        list.map((w) => (w.id === id ? { ...w, config: { ...w.config, ...config } } : w))
      );
    },
    [setBoardWidgets]
  );

  const requestBoardWidgetMarketPick = useCallback(
    (widgetId: string, kind: 'news_headlines' | 'quote_spark') => {
      armBoardWidgetInstrumentPick({ widgetId, kind }, (instr) => {
        updateBoardWidgetConfig(widgetId, {
          instrument: {
            market: instr.market,
            symbol: instr.symbol,
            displaySymbol: instr.displaySymbol,
            name: instr.name,
          },
        });
      });
      navigation.navigate('MainTabs', { screen: 'Instruments' });
    },
    [navigation, updateBoardWidgetConfig]
  );

  const openBoardQuoteInstrumentChartFullscreen = useCallback(
    (instr: JournalInstrumentRef) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      navigation.navigate('Instrument', {
        market: instr.market,
        symbol: instr.symbol,
        displaySymbol: instr.displaySymbol,
        description: instr.name,
        openChartFullscreen: true,
      });
    },
    [navigation]
  );

  const appendBoardWidgetKind = useCallback(
    (kind: BoardWidgetKind) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setBoardWidgetPickerOpen(false);
      setBoardToolsFabOpen(false);
      const { w, h } = boardWidgetDefaultSize(kind);
      const id = newId('bw');
      setBoardWidgets((prev) => [
        ...prev,
        {
          id,
          kind,
          x: 32 + (prev.length % 4) * 24,
          y: 48 + (prev.length % 5) * 28,
          w,
          h,
          ...(kind === 'weather'
            ? {
                config: {
                  weatherPlaces: [{ label: 'Рядом с вами', geo: true }],
                  weatherPlaceIndex: 0,
                },
              }
            : {}),
        },
      ]);
    },
    [setBoardWidgets]
  );

  const updateBoardTableBlockTable = useCallback(
    (id: string, table: BoardTableBlock['table']) => {
      setBoardTables((list) => list.map((b) => (b.id === id ? { ...b, table } : b)));
    },
    [setBoardTables]
  );

  const updateMathBlockSnapshot = useCallback(
    (id: string, snapshot: BoardMathBlock['snapshot']) => {
      setMathBlocks((list) => list.map((b) => (b.id === id ? { ...b, snapshot } : b)));
    },
    [setMathBlocks]
  );

  const toggleBoardMathExpand = useCallback((id: string) => {
    setBoardExpandedMathBlockId((cur) => (cur === id ? null : id));
  }, []);

  const toggleBoardTableBlockExpand = useCallback((id: string) => {
    setBoardExpandedTableBlockId((cur) => (cur === id ? null : id));
  }, []);

  const openMathBlockActionsMenu = useCallback((block: BoardMathBlock) => {
    setMathBlockActionsBlock(block);
  }, []);

  const openBoardTableActionsMenu = useCallback((block: BoardTableBlock) => {
    setBoardTableActionsBlock(block);
  }, []);

  const duplicateMathBlockFromMenu = useCallback(
    (b: BoardMathBlock) => {
      setMathBlocks((prev) => [
        ...prev,
        {
          ...b,
          id: newId('mb'),
          x: b.x + 24,
          y: b.y + 24,
          pinned: false,
        },
      ]);
      setMathBlockActionsBlock(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [setMathBlocks]
  );

  const confirmRemoveMathBlock = useCallback(
    (blockId: string) => {
      setMathBlockActionsBlock(null);
      Alert.alert('Удалить блок формул?', 'Он будет удалён с доски.', [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: () => {
            setMathBlocks((prev) => prev.filter((x) => x.id !== blockId));
            setEdges((edges) => edges.filter((e) => !edgeTouchesEndpoint(e, 'mathBlock', blockId)));
            setBoardExpandedMathBlockId((cur) => (cur === blockId ? null : cur));
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ]);
    },
    [setMathBlocks, setEdges]
  );

  const toggleMathBlockPinned = useCallback(
    (blockId: string, toPinned: boolean) => {
      setMathBlockActionsBlock(null);
      setMathBlocks((list) =>
        list.map((b) => (b.id === blockId ? { ...b, pinned: toPinned } : b))
      );
      void Haptics.selectionAsync();
    },
    [setMathBlocks]
  );

  const duplicateBoardTableBlockFromMenu = useCallback(
    (b: BoardTableBlock) => {
      setBoardTables((prev) => [
        ...prev,
        {
          ...b,
          id: newId('bt'),
          x: b.x + 24,
          y: b.y + 24,
          pinned: false,
        },
      ]);
      setBoardTableActionsBlock(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [setBoardTables]
  );

  const confirmRemoveBoardTableBlock = useCallback(
    (blockId: string) => {
      setBoardTableActionsBlock(null);
      Alert.alert('Удалить таблицу с доски?', 'Данные таблицы будут удалены.', [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: () => {
            setBoardTables((prev) => prev.filter((x) => x.id !== blockId));
            setEdges((edges) => edges.filter((e) => !edgeTouchesEndpoint(e, 'boardTable', blockId)));
            setBoardExpandedTableBlockId((cur) => (cur === blockId ? null : cur));
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ]);
    },
    [setBoardTables, setEdges]
  );

  const toggleBoardTableBlockPinned = useCallback(
    (blockId: string, toPinned: boolean) => {
      setBoardTableActionsBlock(null);
      setBoardTables((list) =>
        list.map((b) => (b.id === blockId ? { ...b, pinned: toPinned } : b))
      );
      void Haptics.selectionAsync();
    },
    [setBoardTables]
  );

  const updateXyChartSeries = useCallback(
    (id: string, series: BoardXYChartSeries[]) => {
      const ts = new Date().toISOString();
      setXyCharts((list) => {
        pushXyUndoSnapshot(list);
        return list.map((c) => {
          if (c.id !== id) return c;
          if (getBoardChartKind(c) !== 'line') return c;
          const points = series[0]?.points ?? c.points;
          const strokeColor = series[0]?.strokeColor ?? c.strokeColor;
          return { ...c, series, points, strokeColor, updatedAt: ts };
        });
      });
    },
    [setXyCharts, pushXyUndoSnapshot]
  );

  const updateXyChartCandles = useCallback(
    (id: string, candles: BoardChartCandle[]) => {
      const ts = new Date().toISOString();
      const ph = placeholderBoardLineCompat();
      setXyCharts((list) => {
        pushXyUndoSnapshot(list);
        return list.map((c) => {
          if (c.id !== id) return c;
          if (getBoardChartKind(c) !== 'candle') return c;
          return { ...c, candles, ...ph, updatedAt: ts };
        });
      });
    },
    [setXyCharts, pushXyUndoSnapshot]
  );

  const updateXyChartPieSegments = useCallback(
    (id: string, pieSegments: BoardChartPieSegment[]) => {
      const ts = new Date().toISOString();
      const ph = placeholderBoardLineCompat();
      setXyCharts((list) => {
        pushXyUndoSnapshot(list);
        return list.map((c) => {
          if (c.id !== id) return c;
          if (getBoardChartKind(c) !== 'pie') return c;
          return { ...c, pieSegments, ...ph, updatedAt: ts };
        });
      });
    },
    [setXyCharts, pushXyUndoSnapshot]
  );

  const undoXyCharts = useCallback(() => {
    const snap = xyChartUndoStackRef.current.pop();
    if (!snap) return;
    setXyCharts((cur) => {
      xyChartRedoStackRef.current.push(JSON.parse(JSON.stringify(cur)));
      return snap;
    });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [setXyCharts]);

  const redoXyCharts = useCallback(() => {
    const snap = xyChartRedoStackRef.current.pop();
    if (!snap) return;
    setXyCharts((cur) => {
      xyChartUndoStackRef.current.push(JSON.parse(JSON.stringify(cur)));
      return snap;
    });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [setXyCharts]);

  const duplicateXyChartFromMenu = useCallback(
    (ch: BoardXYChart) => {
      setXyCharts((prev) => {
        pushXyUndoSnapshot(prev);
        return [...prev, duplicateBoardXYChart(ch, newId)];
      });
      setXyChartActionsChart(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [setXyCharts, pushXyUndoSnapshot]
  );

  const shareXyChartPng = useCallback(async (chartId: string) => {
    setXyChartActionsChart(null);
    const shot = xyChartShotRefs.current[chartId];
    try {
      const uri = await shot?.capture?.();
      if (!uri) {
        Alert.alert('Снимок', 'Не удалось снять график. Повторите попытку.');
        return;
      }
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'График' });
      } else {
        Alert.alert('Поделиться', 'На этом устройстве общий доступ к файлам недоступен.');
      }
    } catch {
      Alert.alert('Не удалось поделиться', 'Повторите попытку.');
    }
  }, []);

  const openXyChartActionsMenu = useCallback((chart: BoardXYChart) => {
    setXyChartActionsChart(chart);
  }, []);

  const handleFolderExpandEditChild = useCallback(
    (folder: BoardCard, child: BoardCard) => {
      if (child.folderEmbedKind === 'xyChart' && child.folderXyChart) {
        const chartId = child.folderXyChart.id;
        extractFolderChildToBoard(folder.id, child.id, folder.x + folder.w + 24, folder.y);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const chart = xyChartsRef.current.find((c) => c.id === chartId);
            if (chart) openXyChartActionsMenu(chart);
          });
        });
        return;
      }
      if (child.folderEmbedKind === 'mathBlock' && child.folderMathBlock) {
        const blockId = child.folderMathBlock.id;
        extractFolderChildToBoard(folder.id, child.id, folder.x + folder.w + 24, folder.y);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const block = mathBlocksRef.current.find((b) => b.id === blockId);
            if (block) openMathBlockActionsMenu(block);
          });
        });
        return;
      }
      if (child.folderEmbedKind === 'boardTable' && child.folderBoardTable) {
        const tableId = child.folderBoardTable.id;
        extractFolderChildToBoard(folder.id, child.id, folder.x + folder.w + 24, folder.y);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const table = boardTablesRef.current.find((t) => t.id === tableId);
            if (table) openBoardTableActionsMenu(table);
          });
        });
        return;
      }
      openFolderChildEditor(child);
    },
    [
      extractFolderChildToBoard,
      openFolderChildEditor,
      openXyChartActionsMenu,
      openMathBlockActionsMenu,
      openBoardTableActionsMenu,
    ]
  );

  const openXyChartEditorFromMenu = useCallback((chart: BoardXYChart) => {
    setXyChartActionsChart(null);
    setXyChartEditor({ mode: 'edit', chart: { ...chart } });
  }, []);

  const confirmRemoveXyChart = useCallback(
    (chartId: string) => {
      setXyChartActionsChart(null);
      Alert.alert('Удалить график?', 'График будет удалён с доски.', [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: () => {
            setXyCharts((prev) => {
              pushXyUndoSnapshot(prev);
              return prev.filter((x) => x.id !== chartId);
            });
            setEdges((edges) => edges.filter((e) => !edgeTouchesEndpoint(e, 'xyChart', chartId)));
            setEvents((ev) => ev.filter((e) => e.xyChartId !== chartId));
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ]);
    },
    [setXyCharts, setEdges, setEvents, pushXyUndoSnapshot]
  );

  const saveXYChartModal = useCallback(() => {
    if (!xyChartEditor) return;
    const now = new Date().toISOString();
    const title = xyFormTitle.trim() || 'График';
    const description = xyFormDesc.trim();
    const xAxisLabel = xyFormXL.trim() || 'X';
    const yAxisLabel = xyFormYL.trim() || 'Y';
    const ph = placeholderBoardLineCompat();

    const buildLineChart = (): Omit<BoardXYChart, 'id' | 'x' | 'y' | 'w' | 'h' | 'createdAt' | 'updatedAt'> => {
      const rows =
        xyFormSeries.length > 0
          ? xyFormSeries
          : [{ id: newId('xys'), label: 'Серия 1', pointsText: '', stroke: BOARD_XY_DEFAULT_SERIES_COLORS[0] }];
      const parsedSeries = rows.map((row, i) => ({
        id: row.id,
        label: row.label.trim() || `Серия ${i + 1}`,
        strokeColor: normalizeHexColor(row.stroke),
        points: parseBoardXYPointsText(row.pointsText),
      }));
      const points = parsedSeries[0].points;
      const strokeColor = parsedSeries[0].strokeColor;
      return {
        title,
        description,
        xAxisLabel,
        yAxisLabel,
        kind: 'line' as const,
        points,
        strokeColor,
        series: parsedSeries,
        candles: undefined,
        pieSegments: undefined,
      };
    };

    const buildCandleChart = (): Omit<BoardXYChart, 'id' | 'x' | 'y' | 'w' | 'h' | 'createdAt' | 'updatedAt'> => {
      const candles = parseBoardCandlesText(xyFormCandlesText);
      return {
        title,
        description,
        xAxisLabel,
        yAxisLabel,
        kind: 'candle' as const,
        candles,
        ...ph,
        pieSegments: undefined,
      };
    };

    const buildPieChart = (): Omit<BoardXYChart, 'id' | 'x' | 'y' | 'w' | 'h' | 'createdAt' | 'updatedAt'> => {
      const pieSegments = xyFormPieRows
        .map((r) => ({
          label: r.label.trim() || '—',
          value: parseFloat(String(r.value).replace(',', '.')),
          color: normalizeHexColor(r.color),
        }))
        .filter((s) => Number.isFinite(s.value) && s.value > 0);
      const segs = pieSegments.length >= 1 ? pieSegments : defaultPieSegments();
      return {
        title,
        description,
        xAxisLabel,
        yAxisLabel,
        kind: 'pie' as const,
        pieSegments: segs,
        ...ph,
        candles: undefined,
      };
    };

    let payload: Omit<BoardXYChart, 'id' | 'x' | 'y' | 'w' | 'h' | 'createdAt' | 'updatedAt'>;
    if (xyFormChartKind === 'line') payload = buildLineChart();
    else if (xyFormChartKind === 'candle') payload = buildCandleChart();
    else payload = buildPieChart();

    if (xyChartEditor.mode === 'create') {
      const w = 280;
      const h = xyFormChartKind === 'pie' ? 340 : 300;
      const cx = Math.max(16, Math.min(xyChartEditor.ax - w / 2, canvasSize.w - w - 16));
      const cy = Math.max(16, Math.min(xyChartEditor.ay - 50, canvasSize.h - h - 16));
      const chart: BoardXYChart = {
        ...payload,
        id: newId('xy'),
        x: Math.round(cx),
        y: Math.round(cy),
        w,
        h,
        createdAt: now,
        updatedAt: now,
      };
      setXyCharts((prev) => {
        pushXyUndoSnapshot(prev);
        return [...prev, chart];
      });
    } else {
      const c = xyChartEditor.chart;
      setXyCharts((prev) => {
        pushXyUndoSnapshot(prev);
        return prev.map((x) =>
          x.id === c.id
            ? {
                ...x,
                ...payload,
                updatedAt: now,
              }
            : x
        );
      });
    }
    setXyChartEditor(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [
    xyChartEditor,
    xyFormTitle,
    xyFormDesc,
    xyFormXL,
    xyFormYL,
    xyFormChartKind,
    xyFormCandlesText,
    xyFormPieRows,
    xyFormSeries,
    canvasSize.w,
    canvasSize.h,
    setXyCharts,
    pushXyUndoSnapshot,
  ]);

  const openStickyActions = useCallback((card: BoardCard) => {
    setStickyActionsCard(card);
  }, []);

  const handlePinAnimationFinished = useCallback(() => {
    const p = pinAnimRef.current;
    if (!p) return;
    setCards((list) => list.map((c) => (c.id === p.cardId ? { ...c, pinned: p.dir === 'in' } : c)));
    setPinAnim(null);
  }, [setCards]);

  const handleXyPinAnimationFinished = useCallback(() => {
    const p = xyPinAnimRef.current;
    if (!p) return;
    const ts = new Date().toISOString();
    setXyCharts((list) =>
      list.map((c) => (c.id === p.chartId ? { ...c, pinned: p.dir === 'in', updatedAt: ts } : c))
    );
    setXyPinAnim(null);
  }, [setXyCharts]);

  const startPinTransition = useCallback((card: BoardCard, toPinned: boolean) => {
    setStickyActionsCard(null);
    if (toPinned === (card.pinned === true)) return;
    setPinAnim({ cardId: card.id, dir: toPinned ? 'in' : 'out' });
  }, []);

  const startXyPinTransition = useCallback((chart: BoardXYChart, toPinned: boolean) => {
    setXyChartActionsChart(null);
    if (toPinned === (chart.pinned === true)) return;
    setXyPinAnim({ chartId: chart.id, dir: toPinned ? 'in' : 'out' });
  }, []);

  const onLinkTap = useCallback(
    (kind: BoardEdgeEndpointKind, id: string) => {
      if (!linkActive) return;
      if (!linkSource) {
        setLinkSource({ kind, id });
        return;
      }
      if (linkSource.kind === kind && linkSource.id === id) {
        setLinkSource(null);
        return;
      }
      const n = normalizeBoardEdgeEndpoints(linkSource, { kind, id });
      const nextEdge: BoardEdge = {
        id: newId('e'),
        fromId: n.fromId,
        toId: n.toId,
        fromKind: n.fromKind,
        toKind: n.toKind,
      };
      setEdges((list) => {
        if (list.some((e) => boardEdgesAreDuplicate(e, nextEdge))) return list;
        return [...list, nextEdge];
      });
      setLinkSource(null);
    },
    [linkActive, linkSource, setEdges]
  );

  const removeEdge = useCallback((edgeId: string) => {
    setEdges((e) => e.filter((x) => x.id !== edgeId));
  }, [setEdges]);

  const removeCard = useCallback((id: string) => {
    setCards((c) => {
      const victim = c.find((x) => x.id === id);
      if (victim?.stickyDocument?.uri) void deleteJournalDocumentFile(victim.stickyDocument.uri);
      return c.filter((x) => x.id !== id);
    });
    setEdges((e) => e.filter((x) => !edgeTouchesEndpoint(x, 'card', id)));
    setEvents((ev) => ev.filter((x) => x.cardId !== id));
  }, [setCards, setEdges, setEvents]);

  const toggleTaskLineOnBoard = useCallback((cardId: string, lineId: string) => {
    void Haptics.selectionAsync();
    setCards((list) =>
      list.map((c) => {
        if (c.id !== cardId || c.contentMode !== 'tasks' || !c.lines) return c;
        return {
          ...c,
          lines: c.lines.map((l) => (l.id === lineId ? { ...l, done: !l.done } : l)),
        };
      })
    );
  }, [setCards]);

  const onBoardTableHeaderChange = useCallback((cardId: string, embedId: string, colIndex: number, text: string) => {
    setCards((list) =>
      list.map((c) => {
        if (c.id !== cardId) return c;
        return updateCardEmbedPayload(c, embedId, (p) => {
          if (p.kind !== 'table' || !p.table) return p;
          return { kind: 'table', table: patchTableHeader(p.table, colIndex, text) };
        });
      })
    );
  }, [setCards]);

  const onBoardTableCellChange = useCallback(
    (cardId: string, embedId: string, rowIndex: number, colIndex: number, text: string) => {
      setCards((list) =>
        list.map((c) => {
          if (c.id !== cardId) return c;
          return updateCardEmbedPayload(c, embedId, (p) => {
            if (p.kind !== 'table' || !p.table) return p;
            return { kind: 'table', table: patchTableCell(p.table, rowIndex, colIndex, text) };
          });
        })
      );
    },
    [setCards]
  );

  const onBoardTableReplace = useCallback((cardId: string, embedId: string, table: JournalTableSnapshot) => {
    setCards((list) =>
      list.map((c) => {
        if (c.id !== cardId) return c;
        return updateCardEmbedPayload(c, embedId, (p) => {
          if (p.kind !== 'table') return p;
          return { kind: 'table', table };
        });
      })
    );
  }, [setCards]);

  const onBoardProbabilityPresetChange = useCallback((cardId: string, embedId: string, presetId: string) => {
    setCards((list) =>
      list.map((c) => {
        if (c.id !== cardId) return c;
        const def = getProbabilityPreset(presetId);
        if (!def) return c;
        return updateCardEmbedPayload(c, embedId, () => ({
          kind: 'probability',
          probability: { presetId: def.id, fields: { ...def.defaultFields } },
        }));
      })
    );
  }, [setCards]);

  const onBoardProbabilityFieldChange = useCallback(
    (cardId: string, embedId: string, key: string, value: string) => {
      setCards((list) =>
        list.map((c) => {
          if (c.id !== cardId) return c;
          return updateCardEmbedPayload(c, embedId, (p) => {
            if (p.kind !== 'probability' || !p.probability) return p;
            return {
              kind: 'probability',
              probability: {
                ...p.probability,
                fields: { ...p.probability.fields, [key]: value },
              },
            };
          });
        })
      );
    },
    [setCards]
  );

  const setStickyContentMode = useCallback((mode: StickyContentMode) => {
    setStickyModal((prev) => {
      if (!prev) return prev;
      if (mode === 'text') {
        if (prev.stickyDocument?.uri) void deleteJournalDocumentFile(prev.stickyDocument.uri);
        const fromLines =
          prev.lines && prev.lines.length > 0 ? prev.lines.map((l) => l.text).join('\n') : '';
        const desc = fromLines.trim() || prev.description;
        return {
          ...prev,
          contentMode: undefined,
          lines: undefined,
          description: desc,
          stickyDocument: undefined,
        };
      }
      if (mode === 'document') {
        const items = getCardEmbeds(prev);
        for (const it of items) {
          if (it.payload.kind === 'image' && it.payload.image?.uri) {
            void deleteJournalImageFile(it.payload.image.uri);
          }
        }
        if (prev.contentMode !== 'document' && prev.stickyDocument?.uri) {
          void deleteJournalDocumentFile(prev.stickyDocument.uri);
        }
        const keepDoc = prev.contentMode === 'document' ? prev.stickyDocument : undefined;
        return cardWithStickyEmbeds(
          {
            ...prev,
            contentMode: 'document',
            lines: undefined,
            description: '',
            stickyDocument: keepDoc,
          },
          []
        );
      }
      if (prev.stickyDocument?.uri) void deleteJournalDocumentFile(prev.stickyDocument.uri);
      const baseLines: StickyLine[] =
        prev.lines && prev.lines.length > 0
          ? prev.lines.map((l) => ({
              id: l.id,
              text: l.text,
              ...(mode === 'tasks'
                ? { done: prev.contentMode === 'tasks' ? l.done === true : false }
                : {}),
            }))
          : prev.description.trim()
            ? prev.description.split('\n').map((t) => ({
                id: newId('ln'),
                text: t,
                ...(mode === 'tasks' ? { done: false } : {}),
              }))
            : [{ id: newId('ln'), text: '', ...(mode === 'tasks' ? { done: false } : {}) }];
      const items = getCardEmbeds(prev);
      for (const it of items) {
        if (it.payload.kind === 'image' && it.payload.image?.uri) {
          void deleteJournalImageFile(it.payload.image.uri);
        }
      }
      return cardWithStickyEmbeds(
        { ...prev, contentMode: mode, lines: baseLines, description: '', stickyDocument: undefined },
        []
      );
    });
  }, []);

  const updateStickyLineText = useCallback((lineId: string, text: string) => {
    setStickyModal((prev) => {
      if (!prev?.lines) return prev;
      return { ...prev, lines: prev.lines.map((l) => (l.id === lineId ? { ...l, text } : l)) };
    });
  }, []);

  const toggleStickyLineDoneModal = useCallback((lineId: string) => {
    setStickyModal((prev) => {
      if (!prev?.lines || prev.contentMode !== 'tasks') return prev;
      return {
        ...prev,
        lines: prev.lines.map((l) => (l.id === lineId ? { ...l, done: !l.done } : l)),
      };
    });
  }, []);

  const addStickyLineModal = useCallback((afterIndex?: number) => {
    setStickyModal((prev) => {
      if (!prev || prev.contentMode === 'text' || prev.contentMode === 'document') return prev;
      const row: StickyLine = {
        id: newId('ln'),
        text: '',
        ...(prev.contentMode === 'tasks' ? { done: false } : {}),
      };
      const cur = [...(prev.lines ?? [])];
      if (afterIndex == null || afterIndex >= cur.length) cur.push(row);
      else cur.splice(afterIndex + 1, 0, row);
      return { ...prev, lines: cur };
    });
  }, []);

  const clearJournalDocumentInModal = useCallback(() => {
    setStickyModal((prev) => {
      if (!prev?.stickyDocument?.uri) return prev;
      void deleteJournalDocumentFile(prev.stickyDocument.uri);
      return { ...prev, stickyDocument: undefined };
    });
  }, []);

  const removeStickyLineModal = useCallback((lineId: string) => {
    setStickyModal((prev) => {
      if (!prev?.lines) return prev;
      const next = prev.lines.filter((l) => l.id !== lineId);
      if (next.length === 0) {
        const empty: StickyLine = {
          id: newId('ln'),
          text: '',
          ...(prev.contentMode === 'tasks' ? { done: false } : {}),
        };
        return { ...prev, lines: [empty] };
      }
      return { ...prev, lines: next };
    });
  }, []);

  const saveSticky = useCallback((draft: BoardCard) => {
    const title = draft.title.trim() || 'Стикер';
    const now = new Date().toISOString();
    const modeEarly = draft.contentMode ?? 'text';
    if (modeEarly === 'document') {
      const normalized: BoardCard = {
        ...draft,
        title: draft.title.trim() || 'Документ',
        description: '',
        contentMode: 'document',
        lines: undefined,
        stickyEmbed: undefined,
        stickyEmbeds: undefined,
        stickyDocument: draft.stickyDocument,
        createdAt: draft.createdAt ?? now,
        updatedAt: now,
      };
      setCards((list) => applyStickySaveToBoard(list, draft.id, normalized));
      setStickyModal(null);
      return;
    }
    const embeds = getCardEmbeds(draft);
    if (embeds.length > 0) {
      const normalized = cardWithStickyEmbeds(
        {
          ...draft,
          title,
          description: (draft.description ?? '').trim(),
          contentMode: undefined,
          lines: undefined,
          createdAt: draft.createdAt ?? now,
          updatedAt: now,
        },
        embeds
      );
      setCards((list) => applyStickySaveToBoard(list, draft.id, normalized));
      setStickyModal(null);
      return;
    }
    const mode = draft.contentMode ?? 'text';
    const normalized: BoardCard = {
      ...draft,
      title,
      description: mode === 'text' ? draft.description.trim() : '',
      contentMode: mode === 'text' ? undefined : mode,
      stickyDocument: undefined,
      createdAt: draft.createdAt ?? now,
      updatedAt: now,
      lines:
        mode === 'text'
          ? undefined
          : (() => {
              let lines = (draft.lines ?? []).map((l) => ({
                id: l.id,
                text: l.text.trimEnd(),
                ...(mode === 'tasks' ? { done: l.done === true } : {}),
              }));
              if (lines.length === 0) {
                lines = [{ id: newId('ln'), text: '', ...(mode === 'tasks' ? { done: false } : {}) }];
              }
              return lines;
            })(),
    };
    setCards((list) => applyStickySaveToBoard(list, draft.id, normalized));
    setStickyModal(null);
  }, [setCards]);

  const openEventModal = useCallback(
    (opts?: {
      card?: BoardCard;
      xyChart?: BoardXYChart;
      stickyEmbedTarget?: StickyEmbedKind;
      stickyEmbedItemId?: string;
      boardWidgetId?: string;
    }) => {
      setEventReminderDraft({
        enabled: true,
        mode: 'once',
        at: new Date(Date.now() + 60 * 60 * 1000),
        weekdays: [2, 3, 4, 5, 6],
        dailySkipWeekdays: [],
      });
      const card = opts?.card;
      const xyChart = opts?.xyChart;
      const stickyEmbedTarget = opts?.stickyEmbedTarget;
      const stickyEmbedItemId = opts?.stickyEmbedItemId;
      const boardWidgetId = opts?.boardWidgetId;
      const embedLabels: Record<StickyEmbedKind, string> = {
        chart: 'график',
        orderbook: 'стакан',
        table: 'таблица',
        image: 'фото',
        probability: 'вероятности',
      };
      let title = 'Событие';
      if (boardWidgetId) {
        title = 'Новое событие';
      } else if (xyChart) {
        title = `График: ${xyChart.title.trim().slice(0, 40) || 'График'}`;
      } else if (card && stickyEmbedTarget) {
        const st = card.title.trim().slice(0, 28) || 'Стикер';
        title = `${st} · ${embedLabels[stickyEmbedTarget]}`;
      } else if (card) {
        title = `Стикер: ${card.title.trim().slice(0, 40)}`;
      }
      setEventModal({
        open: true,
        title,
        cardId: xyChart ? undefined : card?.id,
        xyChartId: xyChart?.id,
        stickyEmbedTarget: xyChart ? undefined : stickyEmbedTarget,
        stickyEmbedItemId: xyChart ? undefined : stickyEmbedItemId,
        boardWidgetId,
        showBoardExtras: card == null && !xyChart && !boardWidgetId,
        boardTableCols: 4,
        boardTableRows: 4,
      });
    },
    []
  );

  const addBoardTableFromEventModal = useCallback(() => {
    addBoardTableCard(eventModal.boardTableRows, eventModal.boardTableCols);
    setEventModal((s) => ({ ...s, open: false }));
  }, [eventModal.boardTableCols, eventModal.boardTableRows, addBoardTableCard]);

  const saveEvent = useCallback(() => {
    const payload = buildReminderPayload(eventReminderDraft);
    if (!payload) {
      Alert.alert(
        'Напоминание',
        'Включите напоминание и укажите корректные параметры: для «один раз» нужна дата и время в будущем; для «по дням» выберите хотя бы один день недели.'
      );
      return;
    }
    const title = eventModal.title.trim() || 'Напоминание';
    const ev: BoardEvent = {
      id: newId('ev'),
      title,
      at: payload.reminderAt,
      repeat: payload.repeat,
    };
    if (eventModal.boardWidgetId) {
      ev.boardWidgetId = eventModal.boardWidgetId;
    } else if (eventModal.xyChartId) {
      ev.xyChartId = eventModal.xyChartId;
    } else if (eventModal.cardId) {
      ev.cardId = eventModal.cardId;
      if (eventModal.stickyEmbedTarget) {
        ev.stickyEmbedTarget = eventModal.stickyEmbedTarget;
      }
      if (eventModal.stickyEmbedItemId) {
        ev.stickyEmbedItemId = eventModal.stickyEmbedItemId;
      }
    }
    if (!ev.boardWidgetId && ev.cardId && !ev.xyChartId) {
      if (ev.stickyEmbedTarget || ev.stickyEmbedItemId) {
        const dup = events.some((ex) => {
          if (ex.cardId !== ev.cardId || ex.xyChartId) return false;
          if (ev.stickyEmbedItemId) return ex.stickyEmbedItemId === ev.stickyEmbedItemId;
          if (ev.stickyEmbedTarget) {
            return ex.stickyEmbedTarget === ev.stickyEmbedTarget && !ex.stickyEmbedItemId;
          }
          return false;
        });
        if (dup) {
          Alert.alert('Напоминание', 'На этом вложении уже есть напоминание. Сначала уберите его в меню стикера.');
          return;
        }
      } else {
        const dup = events.some(
          (e) => e.cardId === ev.cardId && !e.xyChartId && !e.stickyEmbedTarget && !e.stickyEmbedItemId
        );
        if (dup) {
          Alert.alert('Напоминание', 'На этом стикере уже есть напоминание. Сначала уберите его в меню стикера.');
          return;
        }
      }
    }
    setEvents((list) => [...list, ev]);
    setEventModal((s) => ({ ...s, open: false }));
  }, [
    events,
    eventModal.boardWidgetId,
    eventModal.cardId,
    eventModal.xyChartId,
    eventModal.stickyEmbedTarget,
    eventModal.stickyEmbedItemId,
    eventModal.title,
    eventReminderDraft,
  ]);

  const toggleCalendarEventDone = useCallback((id: string) => {
    setEvents((list) =>
      list.map((e) => (e.id === id ? { ...e, calendarDone: !(e.calendarDone === true) } : e))
    );
  }, []);

  const removeEvent = useCallback((id: string) => {
    setEvents((list) => list.filter((e) => e.id !== id));
  }, []);

  const removeWholeStickyReminder = useCallback((cardId: string) => {
    setEvents((list) =>
      list.filter(
        (e) => !(e.cardId === cardId && !e.xyChartId && !e.stickyEmbedTarget && !e.stickyEmbedItemId)
      )
    );
  }, []);

  const removeStickyEmbedReminder = useCallback(
    (cardId: string, kind: StickyEmbedKind, embedItemId?: string) => {
      setEvents((list) =>
        list.filter((e) => {
          if (e.cardId !== cardId || e.xyChartId) return true;
          if (embedItemId) return e.stickyEmbedItemId !== embedItemId;
          return !(e.stickyEmbedTarget === kind && !e.stickyEmbedItemId);
        })
      );
    },
    []
  );

  const switchActiveBoard = useCallback((id: string) => {
    boardZoomRef.current?.reset();
    setActiveBoardId(id);
    setLinkActive(false);
    setLinkSource(null);
    setBoardExpandedStickyId(null);
    setBoardExpandedMathBlockId(null);
    setBoardDraggingId(null);
  }, []);

  const closeBoardTab = useCallback((boardId: string) => {
    setBoards((prev) => {
      if (prev.length <= 1) {
        Alert.alert('Нельзя закрыть последнюю доску', 'Создайте ещё одну доску кнопкой +, затем закройте эту вкладку.');
        return prev;
      }
      const closing = prev.find((b) => b.id === boardId);
      if (!closing) return prev;
      const next = prev.filter((b) => b.id !== boardId);
      const now = new Date().toISOString();
      const firstRemaining = next[0]!;
      Promise.resolve().then(() => {
        setArchivedBoards((a) => [{ ...closing, updatedAt: now }, ...a]);
        setActiveBoardId((cur) => (cur === boardId ? firstRemaining.id : cur));
      });
      return next;
    });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const setActiveBoardCanvasBackground = useCallback(
    (id: BoardCanvasBackgroundId) => {
      const ts = new Date().toISOString();
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== activeBoardId) return b;
          if (id === 'default') {
            const { canvasBackgroundId: _drop, ...rest } = b;
            return { ...rest, updatedAt: ts };
          }
          return { ...b, canvasBackgroundId: id, updatedAt: ts };
        })
      );
      setBoardCanvasBgModalOpen(false);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [activeBoardId]
  );

  const confirmCreateBoard = useCallback(() => {
    const title = newBoardTitle.trim() || `Доска ${boards.length + 1}`;
    const now = new Date().toISOString();
    const id = newId('b');
    const customWRaw = parseInt(newBoardCustomWidth.replace(/\D/g, ''), 10);
    const customHRaw = parseInt(newBoardCustomHeight.replace(/\D/g, ''), 10);
    const customW = Number.isFinite(customWRaw) ? Math.min(BOARD_CUSTOM_MAX_W, Math.max(600, customWRaw)) : BOARD_WORK_W;
    const customH = Number.isFinite(customHRaw)
      ? Math.min(BOARD_CUSTOM_MAX_H, Math.max(480, customHRaw))
      : BOARD_WORK_H;
    const nb: BoardRecord = {
      id,
      title,
      cards: [],
      edges: [],
      xyCharts: [],
      mathBlocks: [],
      boardTables: [],
      boardWidgets: [],
      createdAt: now,
      updatedAt: now,
      ...(newBoardStandardMode
        ? {}
        : {
            baseWidth: customW,
            baseHeight: customH,
            disableSimplifiedToggle: true,
          }),
    };
    setBoards((prev) => [...prev, nb]);
    setActiveBoardId(id);
    setLinkActive(false);
    setLinkSource(null);
    setNewBoardModalOpen(false);
    setNewBoardTitle('');
    setNewBoardStandardMode(true);
    setNewBoardCustomWidth(String(BOARD_WORK_W));
    setNewBoardCustomHeight(String(BOARD_WORK_H));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [newBoardTitle, boards.length, newBoardCustomHeight, newBoardCustomWidth, newBoardStandardMode]);

  const openCreateBoardModal = useCallback(() => {
    setNewBoardTitle(`Доска ${boards.length + 1}`);
    setNewBoardStandardMode(true);
    setNewBoardCustomWidth(String(BOARD_WORK_W));
    setNewBoardCustomHeight(String(BOARD_WORK_H));
    setNewBoardModalOpen(true);
  }, [boards.length]);

  const openBoardEditModal = useCallback((b: BoardRecord) => {
    setBoardEditSession({
      boardId: b.id,
      titleById: Object.fromEntries(boards.map((x) => [x.id, x.title])),
    });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, [boards]);

  const saveBoardTitleFromModal = useCallback(() => {
    if (!boardEditSession) return;
    const now = new Date().toISOString();
    setBoards((prev) =>
      prev.map((b) => {
        const d = boardEditSession.titleById[b.id];
        if (d === undefined) return b;
        const t = d.trim() || 'Доска';
        if (t === b.title) return b;
        return { ...b, title: t, updatedAt: now };
      })
    );
    setBoardEditSession(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [boardEditSession]);

  const confirmResetBoardObjectsLayout = useCallback(() => {
    if (!boardEditSession) return;
    const boardId = boardEditSession.boardId;
    Alert.alert(
      'Собрать объекты в центр',
      'Стикеры, графики, формулы, таблицы и виджеты будут разложены компактно в центре рабочей зоны этой доски.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Собрать',
          onPress: () => {
            const ts = new Date().toISOString();
            setBoards((prev) =>
              prev.map((b) => {
                if (b.id !== boardId) return b;
                const { w: ww, h: wh } = workZoneSizeForBoardRecord(b, boardSimplifiedActive);
                let idx = 0;
                const nextSpot = (iw: number, ih: number) => {
                  const col = idx % 3;
                  const row = Math.floor(idx / 3);
                  idx += 1;
                  const nx = Math.round(ww / 2 - iw / 2 + (col - 1) * 34);
                  const ny = Math.round(wh / 2 - ih / 2 + (row - 1) * 38);
                  return clampBoardItemToWorkZone(nx, ny, iw, ih, ww, wh);
                };
                return {
                  ...b,
                  cards: b.cards.map((c) => ({ ...c, ...nextSpot(c.w, c.h) })),
                  xyCharts: (b.xyCharts ?? []).map((ch) => ({
                    ...ch,
                    ...nextSpot(ch.w, ch.h),
                    updatedAt: ts,
                  })),
                  mathBlocks: (b.mathBlocks ?? []).map((m) => ({ ...m, ...nextSpot(m.w, m.h) })),
                  boardTables: (b.boardTables ?? []).map((t) => ({ ...t, ...nextSpot(t.w, t.h) })),
                  boardWidgets: (b.boardWidgets ?? []).map((bw) => ({
                    ...bw,
                    ...nextSpot(bw.w, bw.h),
                  })),
                  updatedAt: ts,
                };
              })
            );
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ]
    );
  }, [boardEditSession, boardSimplifiedActive, setBoards]);

  const removeBoardObjectFromBoard = useCallback(
    (boardId: string, kind: BoardEditObjectKind, objectId: string) => {
      const ts = new Date().toISOString();
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== boardId) return b;
          if (kind === 'card') {
            return {
              ...b,
              cards: b.cards.filter((c) => c.id !== objectId),
              edges: b.edges.filter((e) => !edgeTouchesEndpoint(e, 'card', objectId)),
              updatedAt: ts,
            };
          }
          if (kind === 'xyChart') {
            return {
              ...b,
              xyCharts: (b.xyCharts ?? []).filter((x) => x.id !== objectId),
              edges: b.edges.filter((e) => !edgeTouchesEndpoint(e, 'xyChart', objectId)),
              updatedAt: ts,
            };
          }
          if (kind === 'mathBlock') {
            return {
              ...b,
              mathBlocks: (b.mathBlocks ?? []).filter((m) => m.id !== objectId),
              edges: b.edges.filter((e) => !edgeTouchesEndpoint(e, 'mathBlock', objectId)),
              updatedAt: ts,
            };
          }
          if (kind === 'boardTable') {
            return {
              ...b,
              boardTables: (b.boardTables ?? []).filter((t) => t.id !== objectId),
              edges: b.edges.filter((e) => !edgeTouchesEndpoint(e, 'boardTable', objectId)),
              updatedAt: ts,
            };
          }
          if (kind === 'boardWidget') {
            return {
              ...b,
              boardWidgets: (b.boardWidgets ?? []).filter((w) => w.id !== objectId),
              updatedAt: ts,
            };
          }
          return b;
        })
      );
      if (kind === 'boardWidget') {
        setBoardExpandedWidgetId((cur) => (cur === objectId ? null : cur));
        setBoardWidgetWeatherDropdownId((cur) => (cur === objectId ? null : cur));
        setBoardWidgetNewsDropdownId((cur) => (cur === objectId ? null : cur));
      }
      setEvents((ev) => {
        if (kind === 'card') return ev.filter((e) => e.cardId !== objectId);
        if (kind === 'xyChart') return ev.filter((e) => e.xyChartId !== objectId);
        if (kind === 'boardWidget') return ev.filter((e) => e.boardWidgetId !== objectId);
        return ev;
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [setBoards, setEvents, setBoardExpandedWidgetId, setBoardWidgetWeatherDropdownId, setBoardWidgetNewsDropdownId]
  );

  const previewBoardObjectFromEditModal = useCallback(
    (boardId: string, kind: BoardEditObjectKind, objectId: string) => {
      const b = boards.find((x) => x.id === boardId);
      if (!b) return;
      let rect: { x: number; y: number; w: number; h: number } | null = null;
      if (kind === 'card') {
        const c = b.cards.find((x) => x.id === objectId);
        if (!c) return;
        rect = { x: c.x, y: c.y, w: c.w, h: c.h };
      } else if (kind === 'xyChart') {
        const ch = (b.xyCharts ?? []).find((x) => x.id === objectId);
        if (!ch) return;
        rect = { x: ch.x, y: ch.y, w: ch.w, h: ch.h };
      } else if (kind === 'mathBlock') {
        const m = (b.mathBlocks ?? []).find((x) => x.id === objectId);
        if (!m) return;
        rect = { x: m.x, y: m.y, w: m.w, h: m.h };
      } else if (kind === 'boardTable') {
        const t = (b.boardTables ?? []).find((x) => x.id === objectId);
        if (!t) return;
        rect = { x: t.x, y: t.y, w: t.w, h: t.h };
      } else if (kind === 'boardWidget') {
        const bw = (b.boardWidgets ?? []).find((x) => x.id === objectId);
        if (!bw) return;
        rect = { x: bw.x, y: bw.y, w: bw.w, h: bw.h };
      }
      if (!rect) return;
      setActiveBoardId(boardId);
      setBoardEditSession(null);
      setBoardSpotlight({ kind, id: objectId });
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          boardZoomRef.current?.focusOnCanvasRect(rect!);
        });
      });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    },
    [boards, boardZoomRef]
  );

  const restoreArchivedBoard = useCallback((boardId: string) => {
    const board = archivedBoards.find((b) => b.id === boardId);
    if (!board) return;
    setArchivedBoards((a) => a.filter((b) => b.id !== boardId));
    setBoards((prev) => [...prev, board]);
    setActiveBoardId(boardId);
    setArchiveModalOpen(false);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, [archivedBoards]);

  const deleteArchivedBoardPermanently = useCallback(
    (boardId: string) => {
      const board = archivedBoards.find((b) => b.id === boardId);
      if (!board) return;
      const cardIds = new Set(board.cards.map((c) => c.id));
      Alert.alert('Удалить доску навсегда?', 'Стикеры и связи на ней будут удалены без восстановления.', [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: () => {
            setArchivedBoards((a) => a.filter((b) => b.id !== boardId));
            setEvents((ev) => ev.filter((e) => !e.cardId || !cardIds.has(e.cardId)));
          },
        },
      ]);
    },
    [archivedBoards]
  );

  /** Сдвигает все объекты на холсте так, чтобы центр их «кучи» совпал с точкой удержания (координаты доски). */
  const gatherBoardObjectsToAnchor = useCallback(
    (anchorX: number, anchorY: number) => {
      const ts = new Date().toISOString();
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== activeBoardId) return b;
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          let has = false;
          const bump = (x0: number, y0: number, w: number, h: number) => {
            minX = Math.min(minX, x0);
            minY = Math.min(minY, y0);
            maxX = Math.max(maxX, x0 + w);
            maxY = Math.max(maxY, y0 + h);
            has = true;
          };
          for (const c of b.cards) {
            bump(c.x, c.y, c.w, c.h);
          }
          for (const ch of b.xyCharts) {
            bump(ch.x, ch.y, ch.w, ch.h);
          }
          for (const mb of b.mathBlocks ?? []) {
            bump(mb.x, mb.y, mb.w, mb.h);
          }
          for (const tb of b.boardTables ?? []) {
            bump(tb.x, tb.y, tb.w, tb.h);
          }
          for (const w of b.boardWidgets ?? []) {
            bump(w.x, w.y, w.w, w.h);
          }
          for (const st of b.boardDrawings ?? []) {
            for (const p of st.points) {
              minX = Math.min(minX, p.x);
              minY = Math.min(minY, p.y);
              maxX = Math.max(maxX, p.x);
              maxY = Math.max(maxY, p.y);
              has = true;
            }
          }
          if (!has) {
            return { ...b, updatedAt: ts };
          }
          const cx = (minX + maxX) / 2;
          const cy = (minY + maxY) / 2;
          const dx = anchorX - cx;
          const dy = anchorY - cy;
          if (dx === 0 && dy === 0) {
            return { ...b, updatedAt: ts };
          }
          return {
            ...b,
            updatedAt: ts,
            cards: b.cards.map((c) => ({ ...c, x: c.x + dx, y: c.y + dy })),
            xyCharts: b.xyCharts.map((c) => ({ ...c, x: c.x + dx, y: c.y + dy })),
            mathBlocks: (b.mathBlocks ?? []).map((m) => ({ ...m, x: m.x + dx, y: m.y + dy })),
            boardTables: (b.boardTables ?? []).map((t) => ({ ...t, x: t.x + dx, y: t.y + dy })),
            boardWidgets: (b.boardWidgets ?? []).map((w) => ({ ...w, x: w.x + dx, y: w.y + dy })),
            boardDrawings: (b.boardDrawings ?? []).map((st) => ({
              ...st,
              points: st.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
            })),
          };
        })
      );
    },
    [activeBoardId]
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        tabs: {
          flexDirection: 'row',
          marginHorizontal: tokens.space.md,
          marginBottom: tokens.space.xs,
          backgroundColor: colors.surfaceMuted,
          borderRadius: tokens.radii.lg,
          padding: 4,
        },
        tab: {
          flex: 1,
          paddingVertical: 10,
          alignItems: 'center',
          borderRadius: tokens.radii.md,
        },
        tabOn: { backgroundColor: colors.surfaceElevated },
        tabText: { fontWeight: '700', fontSize: 15 },
        boardBar: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
          paddingHorizontal: tokens.space.md,
          paddingBottom: 8,
          alignItems: 'center',
        },
        noteRow: {
          marginHorizontal: tokens.space.md,
          marginBottom: 10,
          padding: 14,
          borderRadius: tokens.radii.lg,
          backgroundColor: colors.card,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        noteTitle: { fontWeight: '800', fontSize: 16, color: colors.text, marginBottom: 4 },
        notePreview: { color: colors.muted, fontSize: 14 },
        modalCard: {
          margin: 24,
          padding: 20,
          borderRadius: 16,
          backgroundColor: modalSurface(colors.card),
          borderWidth: 1,
          borderColor: colors.border,
          maxHeight: '88%',
        },
        label: { fontSize: 13, fontWeight: '700', color: colors.muted, marginBottom: 6 },
        input: {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          borderRadius: 10,
          padding: 12,
          color: colors.text,
          marginBottom: 12,
        },
        chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
        chip: { width: 28, height: 28, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
      }),
    [colors, tokens, modalSurface]
  );

  const renderNotesDraggableItem = useCallback(
    ({ item, drag, isActive }: RenderItemParams<NotesDraggableRow>) => {
      if (item.kind === 'section') {
        return (
          <View style={{ marginHorizontal: tokens.space.md, marginTop: 10, marginBottom: 4 }}>
            <Text
              style={{
                fontSize: 12,
                fontWeight: '800',
                color: colors.muted,
                letterSpacing: 0.5,
              }}
            >
              {item.label}
            </Text>
          </View>
        );
      }
      if (item.kind === 'folder') {
        return (
          <NoteListFolderDraggableRow
            folder={item.folder}
            noteListLayout={noteListLayout}
            notes={notes}
            expanded={expandedNoteListFolderId === item.folder.id}
            onToggleExpand={() =>
              setExpandedNoteListFolderId((prev) => (prev === item.folder.id ? null : item.folder.id))
            }
            isActive={isActive}
            isDropHover={notesDragHoverFolderId === item.folder.id}
            drag={drag}
            colors={colors}
            tokens={tokens}
            noteRowStyle={styles.noteRow}
            noteTitleStyle={styles.noteTitle}
            notePreviewStyle={styles.notePreview}
            onRename={() => setNoteListFolderRename({ id: item.folder.id, titleDraft: item.folder.title })}
            onDeleteFolder={() => removeNoteListFolder(item.folder.id)}
            onTogglePin={() => toggleNoteListFolderPin(item.folder.id)}
            onOpenNote={(n) => setNoteDetailModal(n)}
            onNoteLongPress={(n) => setNoteQuickMenu(n)}
            onNoteEdit={(n) => setNoteModal(n)}
            onNoteDeletePermanently={deleteNoteWithUndo}
            onNoteRemoveFromFolder={moveNoteOutOfNoteListFolderRow}
          />
        );
      }
      const indentPad = item.indent ? 18 : 0;
      return (
        <ScaleDecorator activeScale={1.02}>
          <ShadowDecorator>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'stretch',
                marginHorizontal: tokens.space.md,
                marginBottom: 10,
                borderRadius: tokens.radii.lg,
                borderWidth: isActive ? 2 : 0,
                borderColor: isActive ? colors.blue : 'transparent',
                overflow: 'hidden',
              }}
            >
              <Pressable
                onLongPress={drag}
                delayLongPress={380}
                style={{
                  paddingRight: 6,
                  justifyContent: 'center',
                  paddingLeft: 4 + indentPad,
                }}
                accessibilityLabel="Удержите, чтобы перетаскивать заметку"
              >
                <Ionicons
                  name="reorder-three-outline"
                  size={22}
                  color={isActive ? colors.blue : colors.muted}
                />
              </Pressable>
              <View style={{ flex: 1 }}>
                <JournalNoteSwipeRow
                  item={item.note}
                  outerStyle={{ marginHorizontal: 0, marginBottom: 0 }}
                  noteRowStyle={styles.noteRow}
                  noteTitleStyle={styles.noteTitle}
                  notePreviewStyle={styles.notePreview}
                  surfaceMuted={colors.surfaceMuted}
                  blue={colors.blue}
                  muted={colors.muted}
                  onPress={() => setNoteDetailModal(item.note)}
                  onLongPress={() => setNoteQuickMenu(item.note)}
                  onSwipeEdit={() => setNoteModal(item.note)}
                  onSwipeDeleteRequest={() => deleteNoteWithUndo(item.note.id)}
                  radiiLg={tokens.radii.lg}
                  hasReminder={!!item.note.reminderAt}
                />
              </View>
            </View>
          </ShadowDecorator>
        </ScaleDecorator>
      );
    },
    [
      colors,
      deleteNoteWithUndo,
      expandedNoteListFolderId,
      moveNoteOutOfNoteListFolderRow,
      noteListLayout,
      notes,
      notesDragHoverFolderId,
      removeNoteListFolder,
      styles.notePreview,
      styles.noteRow,
      styles.noteTitle,
      toggleNoteListFolderPin,
      tokens,
    ]
  );

  const resetJournal = useCallback(() => {
    Alert.alert(
      'Сбросить ежедневник?',
      'Все заметки, стикеры, связи и напоминания будут удалены.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Сбросить',
          style: 'destructive',
          onPress: () => {
            const empty = emptyJournal();
            setNotes(empty.notes);
            setNoteCategories(empty.noteCategories);
            setNoteListFolders(empty.noteListFolders ?? []);
            setNoteListLayout(empty.noteListLayout ?? []);
            setBoards(empty.boards);
            setActiveBoardId(empty.activeBoardId);
            setArchivedBoards(empty.archivedBoards);
            setEvents(empty.events);
          },
        },
      ]
    );
  }, []);

  useEffect(() => {
    if (!boardSpotlight) return;
    const t = setTimeout(() => setBoardSpotlight(null), 2800);
    return () => clearTimeout(t);
  }, [boardSpotlight]);

  const boardEditIdx = boardEditSession ? boards.findIndex((x) => x.id === boardEditSession.boardId) : -1;

  const boardEditCarouselRing = useMemo((): { key: string; board: BoardRecord }[] => {
    if (boards.length <= 1) {
      return boards.map((b) => ({ key: b.id, board: b }));
    }
    const n = boards.length;
    return [
      { key: `__dup_tail_${boards[n - 1]!.id}`, board: boards[n - 1]! },
      ...boards.map((b) => ({ key: b.id, board: b })),
      { key: `__dup_head_${boards[0]!.id}`, board: boards[0]! },
    ];
  }, [boards]);

  useEffect(() => {
    if (!boardEditSession) {
      boardEditCarouselInitRef.current = false;
      setBoardEditCarouselPageW(0);
    }
  }, [boardEditSession]);

  useLayoutEffect(() => {
    if (!boardEditSession || boardEditCarouselPageW <= 0 || boards.length <= 1) return;
    if (boardEditCarouselInitRef.current) return;
    const idx = Math.max(0, boards.findIndex((b) => b.id === boardEditSession.boardId));
    const offset = (1 + idx) * boardEditCarouselPageW;
    boardEditCarouselListRef.current?.scrollToOffset({ offset, animated: false });
    boardEditCarouselInitRef.current = true;
  }, [boardEditSession, boardEditSession?.boardId, boardEditCarouselPageW, boards]);

  return (
    <View style={styles.root}>
      <StatusBar style={isDark ? 'light' : 'dark'} hidden={tab === 'board' && boardWorkspaceFullscreen} />
      {!(tab === 'board' && boardWorkspaceFullscreen) ? (
        <View style={[styles.tabs, { zIndex: 100, elevation: 24 }]}>
          <Pressable
            style={[styles.tab, tab === 'notes' && styles.tabOn]}
            onPress={() => switchTabWithAnimation('notes')}
          >
            <Text style={[styles.tabText, { color: tab === 'notes' ? colors.blue : colors.muted }]}>
              Заметки
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tab, tab === 'board' && styles.tabOn]}
            onPress={() => switchTabWithAnimation('board')}
          >
            <Text style={[styles.tabText, { color: tab === 'board' ? colors.blue : colors.muted }]}>Доска</Text>
          </Pressable>
        </View>
      ) : null}

      {tab === 'notes' ? (
        <GestureDetector gesture={notesSwipeToBoardGesture}>
          <View style={{ flex: 1 }} collapsable={false}>
            <NotesTopChrome
              scrollY={notesScrollY}
              onAddText={openCreateNotePicker}
              padH={tokens.space.md}
              bg={colors.bg}
              blue={colors.blue}
              muted={colors.muted}
              textColor={colors.text}
              borderColor={colors.border}
              surfaceMuted={colors.surfaceMuted}
              searchQuery={noteSearchQuery}
              onSearchQueryChange={setNoteSearchQuery}
              onExportPress={onExportBackupIconPress}
              onImportPress={onImportBackupIconPress}
            />
            <View
              style={{
                paddingHorizontal: tokens.space.md,
                paddingTop: 6,
                paddingBottom: 8,
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
                <Pressable
                  onPress={() => {
                    if (categoryEditFabShown) {
                      hideCategoryEditFab();
                      return;
                    }
                    setNoteCategoryPickerOpen(true);
                  }}
                  onLongPress={showCategoryEditFab}
                  delayLongPress={420}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 999,
                    backgroundColor: colors.surfaceMuted,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                  }}
                >
                  <Ionicons name="folder-open-outline" size={16} color={colors.blue} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                    {selectedNoteCategoryId === 'all'
                      ? 'Категория: Все'
                      : `Категория: ${noteCategories.find((c) => c.id === selectedNoteCategoryId)?.title ?? 'Все'}`}
                  </Text>
                  <Ionicons name="chevron-down" size={14} color={colors.muted} />
                </Pressable>
                {categoryEditFabShown ? (
                  <Animated.View style={[categoryEditFabAnimatedStyle, { marginLeft: 8 }]}>
                    <Pressable
                      onPress={() => {
                        setNoteCategoryManageOpen(true);
                        hideCategoryEditFab();
                      }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        borderRadius: 999,
                        backgroundColor: colors.blue,
                        shadowColor: '#000',
                        shadowOffset: { width: 0, height: 4 },
                        shadowOpacity: 0.22,
                        shadowRadius: 6,
                        elevation: 6,
                      }}
                    >
                      <Ionicons name="create-outline" size={18} color="#fff" />
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#fff' }}>Редактировать</Text>
                    </Pressable>
                  </Animated.View>
                ) : null}
              </View>
              {notesListDraggableMode ? (
                <Pressable
                  onPress={addNoteListFolder}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 999,
                    backgroundColor: `${colors.blue}18`,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.blue,
                  }}
                >
                  <Ionicons name="add-circle-outline" size={18} color={colors.blue} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.blue }}>Папка</Text>
                </Pressable>
              ) : null}
            </View>
            {notesListDraggableMode ? (
              <DraggableFlatList
                data={notesDraggableRows}
                extraData={`${notes.length}-${noteListLayout.length}-${noteListFolders.length}-${notesDragHoverFolderId ?? ''}`}
                keyExtractor={(row) => row.key}
                onDragEnd={onNotesDragEnd}
                onDragBegin={(index) => {
                  notesDraggableDisplayBeforeDragRef.current = [...notesDraggableDisplayRowsRef.current];
                  const row = notesDraggableDisplayRowsRef.current[index];
                  notesDragFromRef.current =
                    row && (row.kind === 'folder' || row.kind === 'note')
                      ? { index, kind: row.kind, key: row.key }
                      : null;
                  if (!row || row.kind !== 'note') {
                    notesDragHoverFolderIdRef.current = null;
                    setNotesDragHoverFolderId(null);
                  }
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                }}
                onPlaceholderIndexChange={(ph) => {
                  const from = notesDragFromRef.current;
                  if (!from || from.kind !== 'note') {
                    notesDragHoverFolderIdRef.current = null;
                    setNotesDragHoverFolderId(null);
                    return;
                  }
                  const fid = resolveNoteListFolderDropHover(notesDraggableDisplayRowsRef.current, ph);
                  notesDragHoverFolderIdRef.current = fid;
                  setNotesDragHoverFolderId(fid);
                }}
                activationDistance={12}
                renderItem={renderNotesDraggableItem}
                containerStyle={{ flex: 1 }}
                style={{ flex: 1 }}
                bounces
                alwaysBounceVertical
                overScrollMode="always"
                {...androidFlatListPerf}
                {...androidFlatListWindowPerf}
                scrollEnabled
                onLayout={(e) => setNotesListViewportH(e.nativeEvent.layout.height)}
                onScrollOffsetChange={(offset) => {
                  const y = offset < 0 ? 0 : offset;
                  notesScrollY.value = y;
                }}
                contentContainerStyle={{
                  paddingBottom: 40,
                  flexGrow: 0,
                  minHeight:
                    Math.max(
                      winH,
                      (notesListViewportH || 0) + 140,
                      NOTES_COLLAPSE_SCROLL_RANGE + 80
                    ) + NOTES_COLLAPSE_SCROLL_RANGE,
                }}
                ListEmptyComponent={
                  <Text
                    style={{
                      textAlign: 'center',
                      color: colors.muted,
                      marginTop: 40,
                      paddingHorizontal: 24,
                      lineHeight: 20,
                    }}
                  >
                    {notes.length === 0
                      ? 'Пока нет заметок. Поиск под вкладками; кнопка «Создать» появляется при прокрутке к началу. Порядок и папки: удерживайте полоску слева и перетащите строку; «Папка» — рядом с категорией.'
                      : 'Ничего не найдено. Измените запрос поиска.'}
                  </Text>
                }
              />
            ) : (
              <NotesAnimatedFlatList
                style={{ flex: 1 }}
                data={noteListRows}
                keyExtractor={(item) => item.key}
                bounces
                alwaysBounceVertical
                overScrollMode="always"
                scrollEventThrottle={16}
                onScroll={notesScrollHandler}
                {...androidFlatListPerf}
                {...androidFlatListWindowPerf}
                scrollEnabled
                onLayout={(e) => setNotesListViewportH(e.nativeEvent.layout.height)}
                contentContainerStyle={{
                  paddingBottom: 40,
                  // flexGrow: 1 при 1–2 заметках даёт высоту ровно по экрану (почти без прокрутки), шапка не скрывается.
                  flexGrow: 0,
                  minHeight:
                    Math.max(
                      winH,
                      (notesListViewportH || 0) + 140,
                      NOTES_COLLAPSE_SCROLL_RANGE + 80
                    ) + NOTES_COLLAPSE_SCROLL_RANGE,
                }}
                ListEmptyComponent={
                  <Text
                    style={{
                      textAlign: 'center',
                      color: colors.muted,
                      marginTop: 40,
                      paddingHorizontal: 24,
                      lineHeight: 20,
                    }}
                  >
                    {notes.length === 0
                      ? 'Пока нет заметок. Поиск сразу под вкладками; кнопка «Создать» плавно появляется при прокрутке к началу списка.'
                      : 'Ничего не найдено. Измените запрос поиска.'}
                  </Text>
                }
                renderItem={({ item }) =>
                  item.type === 'header' ? (
                    <Text
                      style={{
                        marginHorizontal: tokens.space.md,
                        marginTop: 14,
                        marginBottom: 6,
                        fontSize: 12,
                        fontWeight: '800',
                        color: colors.muted,
                        letterSpacing: 0.5,
                      }}
                    >
                      {item.label}
                    </Text>
                  ) : (
                    <JournalNoteSwipeRow
                      item={item.note}
                      outerStyle={{ marginHorizontal: tokens.space.md, marginBottom: 10 }}
                      noteRowStyle={styles.noteRow}
                      noteTitleStyle={styles.noteTitle}
                      notePreviewStyle={styles.notePreview}
                      surfaceMuted={colors.surfaceMuted}
                      blue={colors.blue}
                      muted={colors.muted}
                      onPress={() => setNoteDetailModal(item.note)}
                      onLongPress={() => setNoteQuickMenu(item.note)}
                      onSwipeEdit={() => setNoteModal(item.note)}
                      onSwipeDeleteRequest={() => deleteNoteWithUndo(item.note.id)}
                      radiiLg={tokens.radii.lg}
                      hasReminder={!!item.note.reminderAt}
                    />
                  )
                }
              />
            )}
          </View>
        </GestureDetector>
      ) : (
        <View style={{ flex: 1 }}>
          {!boardWorkspaceFullscreen ? (
          <GestureDetector gesture={boardSwipeToNotesGesture}>
            <View
              collapsable={false}
              style={{
                zIndex: 22,
                elevation: 18,
                backgroundColor: colors.bg,
              }}
            >
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{
                  paddingHorizontal: tokens.space.md,
                  paddingTop: 4,
                  paddingBottom: 10,
                  gap: 8,
                  alignItems: 'center',
                }}
              >
                {boards.map((b) => {
                  const active = b.id === activeBoardId;
                  return (
                    <View
                      key={b.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        borderRadius: 12,
                        paddingLeft: 12,
                        paddingRight: 4,
                        paddingVertical: 8,
                        backgroundColor: active ? colors.surfaceElevated : colors.surfaceMuted,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: active ? colors.blue : colors.border,
                        maxWidth: 220,
                      }}
                    >
                      <Pressable
                        onPress={() => switchActiveBoard(b.id)}
                        onLongPress={() => openBoardEditModal(b)}
                        delayLongPress={380}
                        style={{ flexShrink: 1, maxWidth: 168, flexDirection: 'row', alignItems: 'center', gap: 6 }}
                        accessibilityHint="Нажмите, чтобы переключить доску. Удержите для переименования и объектов на доске"
                      >
                        <Text style={{ fontWeight: '800', fontSize: 14, color: colors.text, flexShrink: 1 }} numberOfLines={1}>
                          {b.title}
                        </Text>
                        <View
                          style={{
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 8,
                            backgroundColor: active ? `${colors.blue}24` : `${colors.muted}18`,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: '800',
                              color: active ? colors.blue : colors.muted,
                              fontVariant: ['tabular-nums'],
                            }}
                          >
                            {boardCanvasObjectCount(b)}
                          </Text>
                        </View>
                      </Pressable>
                      <Pressable onPress={() => closeBoardTab(b.id)} hitSlop={8} accessibilityLabel="Закрыть доску">
                        <Ionicons name="close-circle" size={22} color={colors.muted} />
                      </Pressable>
                    </View>
                  );
                })}
              </ScrollView>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: tokens.space.md,
                  paddingBottom: 8,
                }}
              >
                <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                  <Pressable
                    onPress={() => boardZoomRef.current?.reset()}
                    hitSlop={12}
                    accessibilityLabel="Сбросить масштаб и сдвиг доски"
                    disabled={boardCanvasCollapsed}
                    style={{ opacity: boardCanvasCollapsed ? 0.35 : 1 }}
                  >
                    <Ionicons name="contract-outline" size={22} color={colors.muted} />
                  </Pressable>
                  {boardSimplifiedAvailable ? (
                    <Pressable
                      onPress={() => {
                        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setBoardSimplifiedMode(!boardSimplifiedActive);
                      }}
                      hitSlop={12}
                      accessibilityLabel={
                        boardSimplifiedActive
                          ? 'Выключить облегчённый режим доски'
                          : 'Включить облегчённый режим доски (меньше нагрузка)'
                      }
                      disabled={boardCanvasCollapsed}
                      style={{ opacity: boardCanvasCollapsed ? 0.35 : 1 }}
                    >
                      <Ionicons
                        name={boardSimplifiedActive ? 'flash' : 'flash-outline'}
                        size={22}
                        color={boardSimplifiedActive ? colors.blue : colors.muted}
                      />
                    </Pressable>
                  ) : null}
                  <Pressable onPress={resetJournal} hitSlop={12} accessibilityLabel="Очистить ежедневник">
                    <Ionicons name="refresh-outline" size={22} color={colors.muted} />
                  </Pressable>
                  <Pressable
                    onPress={() => setBoardCanvasCollapsed((c) => !c)}
                    hitSlop={12}
                    accessibilityLabel={boardCanvasCollapsed ? 'Развернуть доску' : 'Свернуть доску'}
                  >
                    <Ionicons
                      name={boardCanvasCollapsed ? 'chevron-down' : 'chevron-up'}
                      size={22}
                      color={colors.muted}
                    />
                  </Pressable>
                </View>
                <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <Pressable
                    onPress={openCreateBoardModal}
                    hitSlop={12}
                    accessibilityLabel="Новая доска"
                  >
                    <Ionicons name="add-circle-outline" size={28} color={colors.blue} />
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setBoardWidgetPickerOpen(true);
                    }}
                    hitSlop={12}
                    accessibilityLabel="Виджеты"
                  >
                    <Ionicons name="apps-outline" size={26} color={colors.blue} />
                  </Pressable>
                  <Pressable
                    onPress={() => setBoardCanvasBgModalOpen(true)}
                    hitSlop={12}
                    accessibilityLabel="Фон холста доски"
                  >
                    <Ionicons name="brush-outline" size={26} color={colors.blue} />
                  </Pressable>
                  <Pressable onPress={() => setArchiveModalOpen(true)} hitSlop={12} accessibilityLabel="Архив досок">
                    <Ionicons name="menu-outline" size={26} color={colors.muted} />
                  </Pressable>
                </View>
              </View>
              {linkActive ? (
                <Text style={{ paddingHorizontal: tokens.space.md, marginBottom: 6, color: colors.muted, fontSize: 13 }}>
                  {linkSource
                    ? 'Нажмите второй объект, чтобы провести связь. Повторный тап сбрасывает выбор.'
                    : 'Нажмите первый объект (стикер, график, формулу или таблицу), затем второй.'}
                </Text>
              ) : null}
            </View>
          </GestureDetector>
          ) : !boardCanvasCollapsed ? (
            <View
              style={{
                zIndex: 30,
                elevation: 22,
                backgroundColor: colors.bg,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.border,
                paddingTop: insets.top + 6,
                paddingBottom: 4,
              }}
            >
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{
                  paddingHorizontal: 10,
                  paddingBottom: 2,
                  gap: 0,
                  alignItems: 'flex-end',
                  minHeight: 52,
                }}
              >
                {boards.map((b, bi) => {
                  const active = b.id === activeBoardId;
                  return (
                    <View
                      key={b.id}
                      style={{
                        marginLeft: bi > 0 ? -8 : 0,
                        zIndex: active ? 10 : bi,
                        elevation: active ? 6 : 2,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          borderTopLeftRadius: 12,
                          borderTopRightRadius: 12,
                          paddingLeft: 12,
                          paddingRight: 4,
                          paddingTop: 10,
                          paddingBottom: active ? 12 : 8,
                          marginTop: active ? 0 : 6,
                          backgroundColor: active ? colors.surfaceElevated : colors.surfaceMuted,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderBottomWidth: 0,
                          borderColor: active ? colors.blue : colors.border,
                          minWidth: 128,
                          maxWidth: 200,
                          shadowColor: '#000',
                          shadowOpacity: active ? 0.12 : 0.04,
                          shadowRadius: active ? 8 : 4,
                          shadowOffset: { width: 0, height: -2 },
                        }}
                      >
                        <Pressable
                          onPress={() => switchActiveBoard(b.id)}
                          onLongPress={() => openBoardEditModal(b)}
                          delayLongPress={380}
                          style={{ flexShrink: 1, maxWidth: 148, flexDirection: 'row', alignItems: 'center', gap: 6 }}
                          accessibilityHint="Нажмите, чтобы переключить доску. Удержите для редактирования"
                        >
                          <Text style={{ fontWeight: '800', fontSize: 13, color: colors.text, flexShrink: 1 }} numberOfLines={1}>
                            {b.title}
                          </Text>
                          <View
                            style={{
                              paddingHorizontal: 5,
                              paddingVertical: 1,
                              borderRadius: 6,
                              backgroundColor: active ? `${colors.blue}28` : `${colors.muted}20`,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 10,
                                fontWeight: '800',
                                color: active ? colors.blue : colors.muted,
                                fontVariant: ['tabular-nums'],
                              }}
                            >
                              {boardCanvasObjectCount(b)}
                            </Text>
                          </View>
                        </Pressable>
                        <Pressable onPress={() => closeBoardTab(b.id)} hitSlop={8} accessibilityLabel="Закрыть доску">
                          <Ionicons name="close-circle" size={20} color={colors.muted} />
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          <View style={{ flex: 1, minHeight: 0 }}>
          {boardCanvasCollapsed ? (
            <Pressable
              onPress={() => setBoardCanvasCollapsed(false)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 14,
                paddingHorizontal: tokens.space.md,
                backgroundColor: colors.surfaceMuted,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.border,
              }}
              accessibilityRole="button"
              accessibilityLabel="Развернуть доску"
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', fontSize: 16, color: colors.text }}>Доска</Text>
                <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>
                  Стикеров: {cards.length} · Графиков: {xyCharts.length} · Формул: {mathBlocks.length} · Таблиц:{' '}
                  {boardTables.length} · Виджетов: {boardWidgets.length}. Нажмите,
                  чтобы развернуть.
                </Text>
              </View>
              <Ionicons name="chevron-down" size={24} color={colors.muted} />
            </Pressable>
          ) : (
          <View style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <BoardItemHintsProvider value={boardItemHintsVisible}>
          <BoardZoomableCanvas
            ref={boardZoomRef}
            style={{ flex: 1, minHeight: 0 }}
            canvasW={boardCanvasW}
            canvasH={boardCanvasH}
            lite={boardSimplifiedActive}
            viewportBackgroundColor={boardCanvasBgResolved}
            viewportTexture={
              boardCanvasTexturePattern ? { pattern: boardCanvasTexturePattern, isDark } : null
            }
            scrollLocked={scrollLocked}
            boardDrawingMode={boardDrawingMode}
            boardTransformRef={boardTransformRef}
            drawingViewportOverlay={boardDrawingLayer.viewportTouchOverlay}
            onViewportEmptyPressIn={boardDrawingMode ? undefined : onEmptyBoardPressIn}
            onViewportEmptyPressOut={boardDrawingMode ? undefined : onEmptyBoardPressOut}
            onViewportScreenRect={onBoardViewportScreenRect}
            overscrollAccentColor={colors.blue}
            overscrollWaveEdges={softUi}
          >
            <View
              style={{
                width: boardCanvasW,
                height: boardCanvasH,
                backgroundColor: boardCanvasBgResolved,
                position: 'relative',
              }}
            >
              {boardCanvasTexturePattern ? (
                <BoardCanvasTextureOverlay
                  width={boardCanvasW}
                  height={boardCanvasH}
                  pattern={boardCanvasTexturePattern}
                  isDark={isDark}
                />
              ) : null}
              <View
                pointerEvents={boardDrawingMode ? 'none' : 'auto'}
                style={StyleSheet.absoluteFillObject}
              >
              <Pressable
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: boardCanvasW,
                  height: boardCanvasH,
                  zIndex: 0,
                }}
                onPressIn={onEmptyBoardPressIn}
                onPressOut={onEmptyBoardPressOut}
              />
              {mergeFly ? (
                <Animated.View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: mergeFly.x,
                    top: mergeFly.y,
                    width: mergeFly.w,
                    height: mergeFly.h,
                    zIndex: 9800,
                    transform: [
                      {
                        translateX: mergeFly.progress.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, mergeFly.dx],
                        }),
                      },
                      {
                        translateY: mergeFly.progress.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, mergeFly.dy],
                        }),
                      },
                      {
                        scale: mergeFly.progress.interpolate({
                          inputRange: [0, 1],
                          outputRange: [1, 0.14],
                        }),
                      },
                    ],
                    opacity: mergeFly.progress.interpolate({
                      inputRange: [0, 0.88, 1],
                      outputRange: [1, 1, 0],
                    }),
                  }}
                >
                  <View
                    style={{
                      flex: 1,
                      backgroundColor: mergeFly.color,
                      borderRadius: STICKY_CORNER_RX,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.border,
                      justifyContent: 'center',
                      paddingHorizontal: 8,
                      shadowColor: '#000',
                      shadowOpacity: 0.22,
                      shadowRadius: 8,
                      elevation: 10,
                    }}
                  >
                    <Text
                      numberOfLines={2}
                      style={{
                        fontWeight: '800',
                        fontSize: 13,
                        color: colors.text,
                        textAlign: 'center',
                      }}
                    >
                      {mergeFly.title}
                    </Text>
                  </View>
                </Animated.View>
              ) : null}
              {emptyBoardHoldActive && !boardSimplifiedActive ? (
                <EmptyBoardHoldRing
                  anchorX={emptyBoardHoldAnchorRef.current.x}
                  anchorY={emptyBoardHoldAnchorRef.current.y}
                  progress={emptyHoldProgress}
                  ringColor={colors.blue}
                  glowTint={auraGlow}
                />
              ) : null}
              {xyCharts.map((ch) => (
                <ViewShot
                  key={ch.id}
                  ref={(r) => {
                    xyChartShotRefs.current[ch.id] = r;
                  }}
                  options={{ format: 'png', quality: 0.92 }}
                  style={{
                    position: 'absolute',
                    left: ch.x,
                    top: ch.y,
                    width: ch.w,
                    opacity:
                      mergeFly != null &&
                      mergeFly.sourceKind === 'xyChart' &&
                      mergeFly.sourceId === ch.id
                        ? 0
                        : 1,
                  }}
                >
                  <BoardChartView
                    chart={{ ...ch, x: 0, y: 0 }}
                    dragOriginX={ch.x}
                    dragOriginY={ch.y}
                    colors={{
                      text: colors.text,
                      muted: colors.muted,
                      border: colors.border,
                      card: colors.card,
                    }}
                    holdTraceColor={colors.blue}
                    onMove={moveXyChart}
                    onSeriesChange={updateXyChartSeries}
                    onCandlesChange={updateXyChartCandles}
                    onPieSegmentsChange={updateXyChartPieSegments}
                    onDragActive={(a) => boardItemDragActive(ch.id, a)}
                    onOpenActions={openXyChartActionsMenu}
                    holdDurationMs={
                      boardSimplifiedActive ? BOARD_HOLD_DURATION_MS_LITE : BOARD_HOLD_DURATION_MS
                    }
                    boardZoomRef={boardZoomRef}
                    boardViewportRef={boardViewportRef}
                    pinAnimation={xyPinAnim?.chartId === ch.id ? xyPinAnim.dir : null}
                    onPinAnimationFinished={handleXyPinAnimationFinished}
                    hasEventReminder={xyChartIdsWithEventReminders.has(ch.id)}
                    isDragHighlighted={
                      boardDraggingId === ch.id ||
                      (boardSpotlight?.kind === 'xyChart' && boardSpotlight.id === ch.id)
                    }
                    boardSimplified={boardSimplifiedActive}
                    linkActive={linkActive}
                    isLinkSource={linkSource?.kind === 'xyChart' && linkSource.id === ch.id}
                    onLinkTap={() => onLinkTap('xyChart', ch.id)}
                    onBoardDragOffsetChange={handleBoardEdgeDragOffset}
                    isMergeHoverTarget={
                      boardMergeHoverTarget != null &&
                      boardMergeHoverTarget.kind === 'xyChart' &&
                      boardMergeHoverTarget.id === ch.id
                    }
                    isMergeDragSource={
                      boardDraggingId === ch.id &&
                      boardMergeHoverTarget != null &&
                      !(boardMergeHoverTarget.kind === 'xyChart' && boardMergeHoverTarget.id === ch.id)
                    }
                  />
                </ViewShot>
              ))}
              {mathBlocks.map((mb) => (
                <BoardMathBlockView
                  key={mb.id}
                  block={mb}
                  colors={{
                    text: colors.text,
                    muted: colors.muted,
                    border: colors.border,
                    blue: colors.blue,
                    green: colors.green,
                    red: colors.red,
                    card: colors.card,
                  }}
                  holdTraceColor={colors.blue}
                  onMove={moveMathBlock}
                  onDragActive={(a) => boardItemDragActive(mb.id, a)}
                  onOpenActions={openMathBlockActionsMenu}
                  onSnapshotChange={updateMathBlockSnapshot}
                  holdDurationMs={
                    boardSimplifiedActive ? BOARD_HOLD_DURATION_MS_LITE : BOARD_HOLD_DURATION_MS
                  }
                  expanded={boardExpandedMathBlockId === mb.id}
                  onToggleExpand={toggleBoardMathExpand}
                  boardZoomRef={boardZoomRef}
                  boardViewportRef={boardViewportRef}
                  isDragHighlighted={
                    boardDraggingId === mb.id ||
                    (boardSpotlight?.kind === 'mathBlock' && boardSpotlight.id === mb.id)
                  }
                  boardSimplified={boardSimplifiedActive}
                  linkActive={linkActive}
                  isLinkSource={linkSource?.kind === 'mathBlock' && linkSource.id === mb.id}
                  onLinkTap={() => onLinkTap('mathBlock', mb.id)}
                  onBoardDragOffsetChange={handleBoardEdgeDragOffset}
                  isMergeHoverTarget={
                    boardMergeHoverTarget != null &&
                    boardMergeHoverTarget.kind === 'mathBlock' &&
                    boardMergeHoverTarget.id === mb.id
                  }
                  isMergeDragSource={
                    boardDraggingId === mb.id &&
                    boardMergeHoverTarget != null &&
                    !(boardMergeHoverTarget.kind === 'mathBlock' && boardMergeHoverTarget.id === mb.id)
                  }
                  mergeFlyHidden={
                    mergeFly != null &&
                    mergeFly.sourceKind === 'mathBlock' &&
                    mergeFly.sourceId === mb.id
                  }
                />
              ))}
              {boardTables.map((tb) => (
                <BoardTableBlockView
                  key={tb.id}
                  block={tb}
                  colors={{
                    text: colors.text,
                    muted: colors.muted,
                    border: colors.border,
                    blue: colors.blue,
                    green: colors.green,
                    red: colors.red,
                    card: colors.card,
                  }}
                  holdTraceColor={colors.blue}
                  onMove={moveBoardTableBlock}
                  onDragActive={(a) => boardItemDragActive(tb.id, a)}
                  onOpenActions={openBoardTableActionsMenu}
                  onTableChange={updateBoardTableBlockTable}
                  holdDurationMs={
                    boardSimplifiedActive ? BOARD_HOLD_DURATION_MS_LITE : BOARD_HOLD_DURATION_MS
                  }
                  expanded={boardExpandedTableBlockId === tb.id}
                  onToggleExpand={toggleBoardTableBlockExpand}
                  boardZoomRef={boardZoomRef}
                  boardViewportRef={boardViewportRef}
                  isDragHighlighted={
                    boardDraggingId === tb.id ||
                    (boardSpotlight?.kind === 'boardTable' && boardSpotlight.id === tb.id)
                  }
                  boardSimplified={boardSimplifiedActive}
                  linkActive={linkActive}
                  isLinkSource={linkSource?.kind === 'boardTable' && linkSource.id === tb.id}
                  onLinkTap={() => onLinkTap('boardTable', tb.id)}
                  onBoardDragOffsetChange={handleBoardEdgeDragOffset}
                  isMergeHoverTarget={
                    boardMergeHoverTarget != null &&
                    boardMergeHoverTarget.kind === 'boardTable' &&
                    boardMergeHoverTarget.id === tb.id
                  }
                  isMergeDragSource={
                    boardDraggingId === tb.id &&
                    boardMergeHoverTarget != null &&
                    !(boardMergeHoverTarget.kind === 'boardTable' && boardMergeHoverTarget.id === tb.id)
                  }
                  mergeFlyHidden={
                    mergeFly != null &&
                    mergeFly.sourceKind === 'boardTable' &&
                    mergeFly.sourceId === tb.id
                  }
                />
              ))}
              {boardWidgets.map((bw) => (
                <BoardWidgetView
                  key={bw.id}
                  widget={bw}
                  canvasW={boardCanvasW}
                  isExpanded={
                    boardExpandedWidgetId === bw.id &&
                    (bw.kind === 'calculator' ||
                      bw.kind === 'economic_calendar' ||
                      bw.kind === 'watchlist' ||
                      (bw.kind === 'quote_spark' && !!bw.config?.instrument))
                  }
                  onToggleExpand={
                    bw.kind === 'calculator' ||
                    bw.kind === 'economic_calendar' ||
                    bw.kind === 'watchlist' ||
                    (bw.kind === 'quote_spark' && !!bw.config?.instrument)
                      ? () => toggleBoardWidgetExpand(bw.id)
                      : undefined
                  }
                  weatherDropdownOpen={boardWidgetWeatherDropdownId === bw.id}
                  newsDropdownOpen={boardWidgetNewsDropdownId === bw.id}
                  onRequestWeatherDropdown={
                    bw.kind === 'weather' ? () => toggleBoardWidgetWeatherDropdown(bw.id) : undefined
                  }
                  onRequestNewsDropdown={
                    bw.kind === 'news_headlines' && bw.config?.instrument
                      ? () => toggleBoardWidgetNewsDropdown(bw.id)
                      : undefined
                  }
                  colors={{
                    text: colors.text,
                    muted: colors.muted,
                    border: colors.border,
                    blue: colors.blue,
                    green: colors.green,
                    red: colors.red,
                    card: colors.card,
                    surfaceMuted: colors.surfaceMuted,
                  }}
                  holdTraceColor={colors.blue}
                  onMove={moveBoardWidget}
                  onDragActive={(a) => boardItemDragActive(bw.id, a)}
                  onOpenMenu={(w) => {
                    setBoardWidgetWeatherCityDraft('');
                    setBoardWidgetActionsWidgetId(w.id);
                  }}
                  onUpdateConfig={updateBoardWidgetConfig}
                  onRequestMarketPick={requestBoardWidgetMarketPick}
                  onOpenQuoteInstrumentFullscreen={
                    bw.kind === 'quote_spark' ? openBoardQuoteInstrumentChartFullscreen : undefined
                  }
                  boardEvents={events}
                  onRequestCalendarAddEvent={(widgetId) => openEventModal({ boardWidgetId: widgetId })}
                  onToggleCalendarEventDone={toggleCalendarEventDone}
                  holdDurationMs={
                    boardSimplifiedActive ? BOARD_HOLD_DURATION_MS_LITE : BOARD_HOLD_DURATION_MS
                  }
                  boardZoomRef={boardZoomRef}
                  boardViewportRef={boardViewportRef}
                  isDragHighlighted={
                    (boardSpotlight?.kind === 'boardWidget' && boardSpotlight.id === bw.id) ||
                    boardDraggingId === bw.id
                  }
                  boardSimplified={boardSimplifiedActive}
                />
              ))}
              {boardWidgetWeatherDropdownId != null
                ? (() => {
                    const w = boardWidgets.find((x) => x.id === boardWidgetWeatherDropdownId);
                    if (!w || w.kind !== 'weather') return null;
                    const idx = Math.min(
                      Math.max(0, w.config?.weatherPlaceIndex ?? 0),
                      Math.max(0, (w.config?.weatherPlaces?.length ?? 1) - 1)
                    );
                    return (
                      <BoardWidgetWeatherPanel
                        key={`wd-${w.id}`}
                        widget={w}
                        colors={{
                          text: colors.text,
                          muted: colors.muted,
                          border: colors.border,
                          blue: colors.blue,
                          card: colors.card,
                          surfaceMuted: colors.surfaceMuted,
                        }}
                        placeIndex={idx}
                        onUpdateConfig={updateBoardWidgetConfig}
                        onClose={() => setBoardWidgetWeatherDropdownId(null)}
                      />
                    );
                  })()
                : null}
              {boardWidgetNewsDropdownId != null
                ? (() => {
                    const w = boardWidgets.find((x) => x.id === boardWidgetNewsDropdownId);
                    const instr = w?.config?.instrument;
                    if (!w || w.kind !== 'news_headlines' || !instr) return null;
                    return (
                      <BoardWidgetNewsPanel
                        key={`nd-${w.id}`}
                        widget={w}
                        colors={{
                          text: colors.text,
                          muted: colors.muted,
                          border: colors.border,
                          blue: colors.blue,
                          card: colors.card,
                          surfaceMuted: colors.surfaceMuted,
                        }}
                        instr={instr}
                        onNavigateNewsSection={(query, label) => {
                          setBoardWidgetNewsDropdownId(null);
                          navigation.navigate('News', {
                            focusInstrumentQuery: query,
                            focusInstrumentLabel: label,
                          });
                        }}
                      />
                    );
                  })()
                : null}
              {cards.map((c) => (
                <BoardCardView
                  key={c.id}
                  card={c}
                  linkActive={linkActive}
                  linkSource={linkSource}
                  colors={colors}
                  holdTraceColor={colors.blue}
                  canvasW={boardCanvasW}
                  boardSimplified={boardSimplifiedActive}
                  holdDurationMs={
                    boardSimplifiedActive ? BOARD_HOLD_DURATION_MS_LITE : BOARD_HOLD_DURATION_MS
                  }
                  isReadExpanded={boardExpandedStickyId === c.id}
                  onToggleReadExpand={toggleBoardStickyExpand}
                  pinAnimation={pinAnim?.cardId === c.id ? pinAnim.dir : null}
                  onPinAnimationFinished={handlePinAnimationFinished}
                  onMove={moveCard}
                  onLinkTap={onLinkTap}
                  onDragActive={(a) => boardItemDragActive(c.id, a)}
                  onOpenActions={openStickyActions}
                  onToggleTaskLine={toggleTaskLineOnBoard}
                  onBoardTableHeaderChange={onBoardTableHeaderChange}
                  onBoardTableCellChange={onBoardTableCellChange}
                  onBoardTableReplace={onBoardTableReplace}
                  onBoardProbabilityPresetChange={onBoardProbabilityPresetChange}
                  onBoardProbabilityFieldChange={onBoardProbabilityFieldChange}
                  stackZ={boardExpandedStickyId === c.id ? 200 : 6}
                  onOpenImagePreview={(uri) => setBoardImagePreviewUri(uri)}
                  boardZoomRef={boardZoomRef}
                  boardViewportRef={boardViewportRef}
                  onDragOffsetChange={handleBoardEdgeDragOffset}
                  hasWholeStickyEventReminder={cardIdsWithWholeStickyEventReminders.has(c.id)}
                  stickyEmbedReminderKeySet={stickyEmbedEventReminderKeys}
                  isDragHighlighted={
                    boardDraggingId === c.id ||
                    (boardSpotlight?.kind === 'card' && boardSpotlight.id === c.id)
                  }
                  isMergeHoverTarget={
                    boardMergeHoverTarget != null &&
                    boardMergeHoverTarget.kind === 'card' &&
                    boardMergeHoverTarget.id === c.id
                  }
                  isMergeDragSource={
                    boardDraggingId === c.id &&
                    boardMergeHoverTarget != null &&
                    !(boardMergeHoverTarget.kind === 'card' && boardMergeHoverTarget.id === c.id)
                  }
                  onFolderOpen={(fc) => {
                    setBoardExpandedFolderId((id) => (id === fc.id ? null : fc.id));
                    setBoardExpandedStickyId(null);
                    setBoardExpandedWidgetId(null);
                    setBoardWidgetWeatherDropdownId(null);
                    setBoardWidgetNewsDropdownId(null);
                  }}
                  mergeFlyHidden={
                    mergeFly != null &&
                    mergeFly.sourceKind === 'card' &&
                    mergeFly.sourceId === c.id
                  }
                  onOpenStickyDocumentViewer={(bc) => {
                    const d = bc.stickyDocument;
                    if (!d) return;
                    if (d.format === 'word') {
                      navigation.navigate('WordDocumentEditor', { uri: d.uri, fileName: d.fileName });
                    } else {
                      navigation.navigate('StickyDocumentViewer', {
                        uri: d.uri,
                        fileName: d.fileName,
                        format: d.format,
                      });
                    }
                  }}
                  onRequestStickyDocumentPick={promptPickDocumentForBoardCard}
                />
              ))}
              {boardExpandedFolderId != null
                ? (() => {
                    const fc = cards.find((x) => x.id === boardExpandedFolderId);
                    if (!fc?.isFolder) return null;
                    return (
                      <FolderExpandOverlay
                        folder={fc}
                        colors={colors}
                        onExtractChild={(childId, bx, by) =>
                          extractFolderChildToBoard(fc.id, childId, bx, by)
                        }
                        onEditChild={(ch) => handleFolderExpandEditChild(fc, ch)}
                      />
                    );
                  })()
                : null}
              {boardLinksVisible ? (
                <BoardEdgeLinks
                  edges={edges}
                  cardById={cardById}
                  xyChartById={xyChartById}
                  mathBlockById={mathBlockById}
                  boardTableById={boardTableById}
                  canvasW={boardCanvasW}
                  canvasH={boardCanvasH}
                  strokeColor={colors.blue}
                  stickyEdgeDragOffset={stickyEdgeDragOffset}
                />
              ) : null}
              </View>
              {boardDrawingLayer.embedded}
            </View>
          </BoardZoomableCanvas>
          </BoardItemHintsProvider>
          <Pressable
            delayLongPress={BOARD_DRAW_FAB_LONG_PRESS_MS}
            onPress={() => {
              if (fullscreenFabLongPressConsumedRef.current) {
                fullscreenFabLongPressConsumedRef.current = false;
                return;
              }
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setBoardWorkspaceFullscreen((v) => !v);
              setBoardToolsFabOpen(false);
              setBoardLinkFabMenuOpen(false);
            }}
            onLongPress={() => {
              fullscreenFabLongPressConsumedRef.current = true;
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setBoardRightChipsCollapsed((c) => !c);
            }}
            style={{
              position: 'absolute',
              right: 10,
              top: 10,
              zIndex: 205,
              borderRadius: 22,
              padding: 10,
              backgroundColor: isDark ? 'rgba(28,32,40,0.94)' : 'rgba(255,255,255,0.96)',
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              shadowColor: '#000',
              shadowOpacity: 0.2,
              shadowRadius: 8,
              elevation: 10,
            }}
            accessibilityLabel={boardWorkspaceFullscreen ? 'Выйти из полноэкранного режима' : 'Полноэкранный режим доски'}
            accessibilityHint={
              boardRightChipsCollapsed
                ? 'Долгое нажатие — снова показать кнопки связей, рисования и подсказок'
                : 'Долгое нажатие — спрятать кнопки под эту кнопку'
            }
            pointerEvents={boardDrawingMode ? 'none' : 'auto'}
          >
            <Ionicons
              name={boardWorkspaceFullscreen ? 'contract-outline' : 'expand-outline'}
              size={24}
              color={colors.blue}
            />
          </Pressable>
          <Reanimated.View
            pointerEvents={
              boardDrawingMode || boardRightChipsCollapsed ? 'none' : 'auto'
            }
            style={[
              {
                position: 'absolute',
                right: 10,
                top: boardRightChipTops.link,
                zIndex: 200,
              },
              boardRightLinkChipCollapseStyle,
            ]}
          >
            <Reanimated.View
              pointerEvents={boardLinkFabMenuOpen ? 'auto' : 'none'}
              style={[
                {
                  position: 'absolute',
                  right: 0,
                  top: 0,
                  zIndex: 199,
                },
                boardLinkFabMenuItemStyle1,
              ]}
            >
              <View style={{ alignItems: 'center' }}>
                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setBoardLinkAnimationsEnabled(!boardLinkAnimationsEnabled);
                  }}
                  style={{
                    borderRadius: 18,
                    width: 36,
                    height: 36,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isDark ? 'rgba(28,32,40,0.96)' : 'rgba(255,255,255,0.98)',
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                    shadowColor: '#000',
                    shadowOpacity: 0.18,
                    shadowRadius: 6,
                    elevation: 9,
                  }}
                  accessibilityLabel={
                    boardLinkAnimationsEnabled
                      ? 'Выключить анимацию линий связей на доске'
                      : 'Включить анимацию линий связей на доске'
                  }
                  accessibilityHint={
                    prefsReduceMotion && boardLinkAnimationsEnabled
                      ? 'Глобально включено «меньше анимаций» — движение штрихов отключено'
                      : undefined
                  }
                >
                  <Ionicons
                    name={boardLinkAnimationsEnabled ? 'pulse-outline' : 'pause-outline'}
                    size={19}
                    color={boardLinkAnimationsEnabled && !prefsReduceMotion ? colors.blue : colors.muted}
                  />
                </Pressable>
                {boardLinkFabShowHint ? (
                  <Text style={{ marginTop: 2, fontSize: 9, fontWeight: '700', color: colors.muted }}>
                    Анимация
                  </Text>
                ) : null}
              </View>
            </Reanimated.View>
            <Reanimated.View
              pointerEvents={boardLinkFabMenuOpen ? 'auto' : 'none'}
              style={[
                {
                  position: 'absolute',
                  right: 0,
                  top: 0,
                  zIndex: 199,
                },
                boardLinkFabMenuItemStyle2,
              ]}
            >
              <View style={{ alignItems: 'center' }}>
                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setBoardLinksVisible((v) => !v);
                  }}
                  style={{
                    borderRadius: 18,
                    width: 36,
                    height: 36,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isDark ? 'rgba(28,32,40,0.96)' : 'rgba(255,255,255,0.98)',
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                    shadowColor: '#000',
                    shadowOpacity: 0.18,
                    shadowRadius: 6,
                    elevation: 9,
                  }}
                  accessibilityLabel={boardLinksVisible ? 'Скрыть линии связей на доске' : 'Показать линии связей на доске'}
                >
                  <Ionicons name={boardLinksVisible ? 'eye-outline' : 'eye-off-outline'} size={19} color={colors.blue} />
                </Pressable>
                {boardLinkFabShowHint ? (
                  <Text style={{ marginTop: 2, fontSize: 9, fontWeight: '700', color: colors.muted }}>
                    Видимость
                  </Text>
                ) : null}
              </View>
            </Reanimated.View>
            <Reanimated.View
              pointerEvents={boardLinkFabMenuOpen ? 'auto' : 'none'}
              style={[
                {
                  position: 'absolute',
                  right: 0,
                  top: 0,
                  zIndex: 199,
                },
                boardLinkFabMenuItemStyle3,
              ]}
            >
              <View style={{ alignItems: 'center' }}>
                <Pressable
                  onPress={() => {
                    if (edges.length === 0) return;
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                    setEdges([]);
                    setLinkSource(null);
                    setLinkActive(false);
                    setBoardLinkFabMenuOpen(false);
                  }}
                  style={{
                    borderRadius: 18,
                    width: 36,
                    height: 36,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isDark ? 'rgba(56,26,26,0.96)' : 'rgba(255,246,246,0.98)',
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                    shadowColor: '#000',
                    shadowOpacity: 0.18,
                    shadowRadius: 6,
                    elevation: 9,
                    opacity: edges.length > 0 ? 1 : 0.5,
                  }}
                  accessibilityLabel="Удалить все связи на текущей доске"
                >
                  <Ionicons name="trash-outline" size={19} color={colors.red} />
                </Pressable>
                {boardLinkFabShowHint ? (
                  <Text style={{ marginTop: 2, fontSize: 9, fontWeight: '700', color: colors.muted }}>
                    Очистить
                  </Text>
                ) : null}
              </View>
            </Reanimated.View>
            <Pressable
              delayLongPress={BOARD_DRAW_FAB_LONG_PRESS_MS}
              onPress={() => {
                if (linkFabLongPressConsumedRef.current) {
                  linkFabLongPressConsumedRef.current = false;
                  return;
                }
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                setBoardLinkFabMenuOpen(false);
                setBoardDrawingMode(false);
                setLinkActive((prev) => {
                  if (prev) setLinkSource(null);
                  return !prev;
                });
              }}
              onLongPress={() => {
                linkFabLongPressConsumedRef.current = true;
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setBoardLinkFabMenuOpen((v) => {
                  const next = !v;
                  if (next && boardLinkFabHintPending) {
                    setBoardLinkFabShowHint(true);
                    setBoardLinkFabHintPending(false);
                  }
                  return next;
                });
              }}
              style={{
                borderRadius: 22,
                padding: 10,
                backgroundColor: linkActive ? colors.blue : isDark ? 'rgba(28,32,40,0.94)' : 'rgba(255,255,255,0.96)',
                borderWidth: linkActive ? 0 : StyleSheet.hairlineWidth,
                borderColor: colors.border,
                shadowColor: '#000',
                shadowOpacity: 0.22,
                shadowRadius: 8,
                elevation: 10,
              }}
              accessibilityLabel={linkActive ? 'Выйти из режима связей' : 'Режим связей между объектами'}
              accessibilityHint="Нажатие — режим связей; долгое нажатие — меню связей"
            >
              <Ionicons
                name={linkActive ? 'git-network' : 'git-network-outline'}
                size={24}
                color={linkActive ? '#ffffff' : colors.blue}
              />
            </Pressable>
          </Reanimated.View>
          <Reanimated.View
            pointerEvents={boardRightChipsCollapsed ? 'none' : 'auto'}
            style={[
              {
                position: 'absolute',
                right: 10,
                top: boardRightChipTops.draw,
                zIndex: 200,
              },
              boardRightDrawChipCollapseStyle,
            ]}
          >
            <Pressable
              delayLongPress={BOARD_DRAW_FAB_LONG_PRESS_MS}
              onPress={() => {
                if (drawingFabLongPressConsumedRef.current) {
                  drawingFabLongPressConsumedRef.current = false;
                  return;
                }
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setBoardDrawingMode((v) => {
                  const next = !v;
                  if (next) {
                    setLinkActive(false);
                    setLinkSource(null);
                    setBoardLinkFabMenuOpen(false);
                    setBoardDrawingPanelVisible(true);
                  } else {
                    setBoardDrawingPanelVisible(true);
                  }
                  return next;
                });
                setBoardToolsFabOpen(false);
              }}
              onLongPress={() => {
                if (!boardDrawingMode) return;
                if (boardDrawingPanelVisible) return;
                drawingFabLongPressConsumedRef.current = true;
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                setBoardDrawingPanelVisible(true);
              }}
              style={{
                borderRadius: 22,
                padding: 10,
                backgroundColor: boardDrawingMode ? colors.blue : isDark ? 'rgba(28,32,40,0.94)' : 'rgba(255,255,255,0.96)',
                borderWidth: boardDrawingMode ? 0 : StyleSheet.hairlineWidth,
                borderColor: colors.border,
                shadowColor: '#000',
                shadowOpacity: 0.2,
                shadowRadius: 8,
                elevation: 10,
              }}
              accessibilityLabel={boardDrawingMode ? 'Выйти из режима рисования' : 'Режим рисования на доске'}
              accessibilityHint={
                boardDrawingMode && !boardDrawingPanelVisible
                  ? 'Долгое нажатие — снова показать панель инструментов'
                  : undefined
              }
            >
              <Ionicons
                name={boardDrawingMode ? 'brush' : 'brush-outline'}
                size={24}
                color={boardDrawingMode ? '#ffffff' : colors.blue}
              />
            </Pressable>
          </Reanimated.View>
          <Reanimated.View
            pointerEvents={boardDrawingMode || boardRightChipsCollapsed ? 'none' : 'auto'}
            style={[
              {
                position: 'absolute',
                right: 10,
                top: boardRightChipTops.hints,
                zIndex: 200,
              },
              boardRightHintsChipCollapseStyle,
            ]}
          >
            <Pressable
              delayLongPress={BOARD_DRAW_FAB_LONG_PRESS_MS}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setBoardItemHintsVisible((v) => !v);
              }}
              style={{
                borderRadius: 22,
                padding: 10,
                backgroundColor: boardItemHintsVisible
                  ? isDark
                    ? 'rgba(28,32,40,0.94)'
                    : 'rgba(255,255,255,0.96)'
                  : `${colors.blue}22`,
                borderWidth: boardItemHintsVisible ? StyleSheet.hairlineWidth : 0,
                borderColor: colors.border,
                shadowColor: '#000',
                shadowOpacity: 0.2,
                shadowRadius: 8,
                elevation: 10,
              }}
              accessibilityLabel={
                boardItemHintsVisible
                  ? 'Скрыть подсказки под объектами доски'
                  : 'Показать подсказки под объектами доски'
              }
            >
              <Ionicons
                name={boardItemHintsVisible ? 'chatbubbles-outline' : 'chatbubbles'}
                size={24}
                color={boardItemHintsVisible ? colors.blue : colors.muted}
              />
            </Pressable>
          </Reanimated.View>
          {boardDrawingMode && boardDrawingPanelVisible && boardDrawingPanelPos ? (
            <View pointerEvents="box-none" style={[StyleSheet.absoluteFillObject, { zIndex: 210 }]}>
              <Reanimated.View
                style={[
                  {
                    position: 'absolute',
                    left: boardDrawingPanelPos.x,
                    top: boardDrawingPanelPos.y,
                    width: boardDrawingPanelW,
                  },
                  boardDrawToolbarAnimatedStyle,
                ]}
              >
                <View style={{ position: 'relative' }}>
                  <View
                    onLayout={(e) => {
                      const h = e.nativeEvent.layout.height;
                      if (Math.abs(h - boardDrawingPanelH) > 2) {
                        setBoardDrawingPanelH(h);
                        setBoardDrawingPanelPos((p) =>
                          p
                            ? clampBoardDrawingPanelPos(
                                p.x,
                                p.y,
                                boardDrawingPanelW,
                                h,
                                winW,
                                winH,
                                insets.top,
                                insets.bottom
                              )
                            : p
                        );
                      }
                    }}
                    style={{
                      borderRadius: 16,
                      backgroundColor: colors.card,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.border,
                      paddingVertical: 12,
                      paddingHorizontal: 12,
                      paddingRight: 18,
                      shadowColor: '#000',
                      shadowOpacity: 0.2,
                      shadowRadius: 12,
                      elevation: 14,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 10,
                        gap: 6,
                      }}
                      {...boardDrawingPanelHeaderPan.panHandlers}
                    >
                      <View style={{ flexDirection: 'column', gap: 4, marginRight: 2 }}>
                        <Pressable
                          onPress={() => boardZoomRef.current?.zoomOut()}
                          hitSlop={6}
                          accessibilityLabel="Уменьшить масштаб доски"
                          style={{
                            paddingVertical: 4,
                            paddingHorizontal: 8,
                            borderRadius: 10,
                            backgroundColor: colors.surfaceMuted,
                            borderWidth: StyleSheet.hairlineWidth,
                            borderColor: colors.border,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Ionicons name="remove" size={16} color={colors.text} />
                        </Pressable>
                        <Pressable
                          onPress={() => boardZoomRef.current?.zoomIn()}
                          hitSlop={6}
                          accessibilityLabel="Увеличить масштаб доски"
                          style={{
                            paddingVertical: 4,
                            paddingHorizontal: 8,
                            borderRadius: 10,
                            backgroundColor: colors.surfaceMuted,
                            borderWidth: StyleSheet.hairlineWidth,
                            borderColor: colors.border,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Ionicons name="add" size={16} color={colors.text} />
                        </Pressable>
                      </View>
                      <Ionicons name="reorder-three-outline" size={22} color={colors.muted} />
                      <Text style={{ flex: 1, fontWeight: '800', fontSize: 14, color: colors.text }}>
                        Рисование
                      </Text>
                      <Pressable
                        onPress={() => {
                          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setBoardDrawHintVisible(true);
                        }}
                        hitSlop={10}
                        accessibilityLabel="Подсказка: инструменты и жесты"
                      >
                        <Ionicons name="help-circle-outline" size={22} color={colors.muted} />
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setBoardDrawingPanelVisible(false);
                        }}
                        hitSlop={10}
                        accessibilityLabel="Скрыть панель (рисование остаётся включённым)"
                      >
                        <Ionicons name="close" size={20} color={colors.muted} />
                      </Pressable>
                    </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setBoardDrawingTool('pen');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                    borderRadius: 12,
                    backgroundColor: boardDrawingTool === 'pen' ? colors.blue + '33' : colors.surfaceMuted,
                  }}
                >
                  <Ionicons name="pencil" size={18} color={boardDrawingTool === 'pen' ? colors.blue : colors.muted} />
                  <Text style={{ fontWeight: '700', color: boardDrawingTool === 'pen' ? colors.blue : colors.muted }}>Кисть</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setBoardDrawingTool('eraser');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                    borderRadius: 12,
                    backgroundColor: boardDrawingTool === 'eraser' ? colors.blue + '33' : colors.surfaceMuted,
                  }}
                >
                  <Ionicons
                    name="backspace-outline"
                    size={18}
                    color={boardDrawingTool === 'eraser' ? colors.blue : colors.muted}
                  />
                  <Text style={{ fontWeight: '700', color: boardDrawingTool === 'eraser' ? colors.blue : colors.muted }}>
                    Ластик
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    Alert.alert('Стереть всё рисование?', 'Все штрихи на этой доске будут удалены.', [
                      { text: 'Отмена', style: 'cancel' },
                      { text: 'Стереть', style: 'destructive', onPress: clearBoardDrawings },
                    ]);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                    borderRadius: 12,
                    backgroundColor: colors.surfaceMuted,
                  }}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.red} />
                  <Text style={{ fontWeight: '700', color: colors.red }}>Сброс</Text>
                </Pressable>
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.muted, marginBottom: 6 }}>Цвет</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                {BOARD_DRAW_COLOR_PRESETS.map((c) => {
                  const selected = boardDrawingColor.toLowerCase() === c.toLowerCase();
                  return (
                    <Pressable
                      key={c}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setBoardDrawingColor(c);
                        setBoardDrawingTool('pen');
                      }}
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 16,
                        backgroundColor: c,
                        borderWidth: selected ? 3 : 0,
                        borderColor: colors.blue,
                      }}
                    />
                  );
                })}
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.muted, marginBottom: 6 }}>Толщина</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[
                  { w: 2, label: 'Тонко' },
                  { w: 3.5, label: 'Средне' },
                  { w: 6, label: 'Жирно' },
                ].map(({ w, label }) => {
                  const selected = Math.abs(boardDrawingWidth - w) < 0.3;
                  return (
                    <Pressable
                      key={label}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setBoardDrawingWidth(w);
                      }}
                      style={{
                        flex: 1,
                        paddingVertical: 8,
                        borderRadius: 12,
                        backgroundColor: selected ? colors.blue + '33' : colors.surfaceMuted,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontWeight: '700', fontSize: 12, color: selected ? colors.blue : colors.text }}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <View
              {...boardDrawingPanelResizePan.panHandlers}
              accessibilityLabel="Ширина панели"
              accessibilityHint="Потяните влево или вправо, чтобы изменить ширину"
              style={{
                position: 'absolute',
                right: -8,
                top: 24,
                bottom: 24,
                width: 18,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <View
                style={{
                  width: 5,
                  flex: 1,
                  maxHeight: 112,
                  borderRadius: 3,
                  backgroundColor: colors.border,
                }}
              />
            </View>
          </View>
        </Reanimated.View>
      </View>
          ) : null}
          <Modal
            visible={boardDrawHintVisible}
            transparent
            animationType="fade"
            onRequestClose={() => setBoardDrawHintVisible(false)}
            statusBarTranslucent
          >
            <View style={{ flex: 1 }}>
              <Pressable
                style={[StyleSheet.absoluteFillObject, { backgroundColor: modalBackdrop }]}
                onPress={() => setBoardDrawHintVisible(false)}
                accessibilityLabel="Закрыть подсказку"
              />
              <View
                pointerEvents="box-none"
                style={{
                  flex: 1,
                  justifyContent: 'center',
                  alignItems: 'center',
                  paddingHorizontal: 22,
                }}
              >
                <View
                  style={{
                    width: '100%',
                    maxWidth: 340,
                    borderRadius: 18,
                    backgroundColor: modalSurface(colors.card),
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                    paddingVertical: 18,
                    paddingHorizontal: 18,
                    shadowColor: '#000',
                    shadowOpacity: 0.28,
                    shadowRadius: 22,
                    elevation: 16,
                    borderLeftWidth: 4,
                    borderLeftColor: colors.blue,
                  }}
                >
                  <Text style={{ fontWeight: '800', fontSize: 17, color: colors.text, marginBottom: 12 }}>
                    Рисование и жесты
                  </Text>
                  <Text style={{ fontSize: 14, lineHeight: 22, color: colors.text }}>
                    Кисть и ластик — переключение кнопками ниже.
                    {'\n\n'}
                    Жесты на доске:{'\n'}
                    • Один палец — рисование.{'\n'}
                    • Два пальца: щипок — масштаб, сдвиг — перенос доски.{'\n'}
                    • Кнопки «−» и «+» слева в этой панели — шаг масштаба.
                    {'\n\n'}
                    Холст подстраивается под объекты и штрихи; при рисовании у края он может плавно
                    расширяться, чтобы линия не обрезалась.
                  </Text>
                  <Pressable
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setBoardDrawHintVisible(false);
                    }}
                    style={{
                      alignSelf: 'flex-end',
                      marginTop: 16,
                      paddingVertical: 10,
                      paddingHorizontal: 18,
                      borderRadius: 12,
                      backgroundColor: colors.blue,
                    }}
                  >
                    <Text style={{ fontWeight: '700', fontSize: 15, color: '#ffffff' }}>Понятно</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </Modal>
          {boardWorkspaceFullscreen ? (
            <>
              <Pressable
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  setBoardToolsFabOpen((o) => !o);
                }}
                pointerEvents={boardDrawingMode ? 'none' : 'auto'}
                style={{
                  position: 'absolute',
                  right: 10,
                  bottom: Math.max(insets.bottom, 12) + 8,
                  zIndex: 200,
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.blue,
                  shadowColor: '#000',
                  shadowOpacity: 0.3,
                  shadowRadius: 10,
                  elevation: 14,
                }}
                accessibilityLabel="Инструменты доски"
              >
                <Ionicons name="construct-outline" size={28} color="#ffffff" />
              </Pressable>
              <Modal
                visible={boardToolsFabOpen}
                transparent
                animationType="fade"
                onRequestClose={() => setBoardToolsFabOpen(false)}
              >
                <Pressable
                  style={[StyleSheet.absoluteFill, { backgroundColor: modalBackdrop }]}
                  onPress={() => setBoardToolsFabOpen(false)}
                />
                <View
                  style={{
                    position: 'absolute',
                    right: 16,
                    bottom: Math.max(insets.bottom, 12) + 78,
                    width: 288,
                    maxWidth: '90%',
                    borderRadius: 16,
                    backgroundColor: modalSurface(colors.card),
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                    paddingVertical: 6,
                    shadowColor: '#000',
                    shadowOpacity: 0.25,
                    shadowRadius: 16,
                    elevation: 20,
                  }}
                  pointerEvents="box-none"
                >
                  <Text
                    style={{
                      paddingHorizontal: 14,
                      paddingTop: 10,
                      paddingBottom: 4,
                      fontSize: 12,
                      fontWeight: '800',
                      color: colors.muted,
                      letterSpacing: 0.4,
                    }}
                  >
                    Инструменты
                  </Text>
                  <Pressable
                    onPress={() => {
                      setBoardToolsFabOpen(false);
                      boardZoomRef.current?.reset();
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      opacity: pressed ? 0.75 : 1,
                    })}
                    disabled={boardCanvasCollapsed}
                  >
                    <Ionicons name="contract-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>Сбросить масштаб</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setBoardToolsFabOpen(false);
                      resetJournal();
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Ionicons name="refresh-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>Очистить ежедневник</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setBoardToolsFabOpen(false);
                      setBoardCanvasCollapsed((c) => !c);
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Ionicons
                      name={boardCanvasCollapsed ? 'chevron-down' : 'chevron-up'}
                      size={22}
                      color={colors.text}
                    />
                    <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>
                      {boardCanvasCollapsed ? 'Развернуть холст' : 'Свернуть холст'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setBoardToolsFabOpen(false);
                      openCreateBoardModal();
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Ionicons name="add-circle-outline" size={24} color={colors.blue} />
                    <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>Новая доска</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setBoardToolsFabOpen(false);
                      setBoardCanvasBgModalOpen(true);
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Ionicons name="brush-outline" size={24} color={colors.blue} />
                    <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>Фон холста</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setBoardToolsFabOpen(false);
                      setBoardWidgetPickerOpen(true);
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Ionicons name="grid-outline" size={24} color={colors.blue} />
                    <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>Виджет</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setBoardToolsFabOpen(false);
                      setArchiveModalOpen(true);
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Ionicons name="menu-outline" size={24} color={colors.muted} />
                    <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>Архив досок</Text>
                  </Pressable>
                </View>
              </Modal>
            </>
          ) : null}
          </View>
          )}

          {!boardWorkspaceFullscreen ? (
          <GestureDetector gesture={boardSwipeToNotesGesture}>
            <View
              collapsable={false}
              style={
                boardCanvasCollapsed
                  ? { flex: 1, minHeight: 0, flexShrink: 1 }
                  : { flexShrink: 0 }
              }
            >
              <View
                style={{
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: colors.border,
                  backgroundColor: colors.headerSurface,
                  flex: boardCanvasCollapsed ? 1 : undefined,
                  minHeight: 0,
                }}
              >
                <Pressable
                  onPress={() => setBoardLinksEventsOpen((v) => !v)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingHorizontal: tokens.space.md,
                    paddingVertical: 12,
                    gap: 10,
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    boardLinksEventsOpen
                      ? 'Свернуть блок связей и напоминаний'
                      : 'Развернуть связи и напоминания'
                  }
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', fontSize: 15, color: colors.text }}>
                      Связи и напоминания
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>
                      Связей: {edges.length} · Событий: {events.length}
                    </Text>
                  </View>
                  <Ionicons
                    name={boardLinksEventsOpen ? 'chevron-up' : 'chevron-down'}
                    size={22}
                    color={colors.muted}
                  />
                </Pressable>

                {boardLinksEventsOpen ? (
                  <ScrollView
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator
                    style={boardCanvasCollapsed ? { flex: 1 } : { maxHeight: 220 }}
                    contentContainerStyle={{ paddingBottom: 8 }}
                  >
                    {edges.length > 0 ? (
                      <View style={{ paddingHorizontal: tokens.space.md, paddingBottom: 10 }}>
                        <Text style={{ fontWeight: '700', fontSize: 13, color: colors.muted, marginBottom: 6 }}>
                          Связи (нажмите, чтобы убрать)
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                          {edges.map((e) => {
                            const la = boardEdgeEndpointLabel(e.fromKind, e.fromId, cardById, xyChartById);
                            const lb = boardEdgeEndpointLabel(e.toKind, e.toId, cardById, xyChartById);
                            const label = `${la} → ${lb}`;
                            return (
                              <Pressable
                                key={e.id}
                                onPress={() => removeEdge(e.id)}
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 6,
                                  paddingHorizontal: 12,
                                  paddingVertical: 8,
                                  marginRight: 8,
                                  borderRadius: 999,
                                  backgroundColor: colors.surfaceMuted,
                                  borderWidth: StyleSheet.hairlineWidth,
                                  borderColor: colors.border,
                                }}
                              >
                                <Text style={{ fontSize: 12, color: colors.text, maxWidth: 160 }} numberOfLines={1}>
                                  {label}
                                </Text>
                                <Ionicons name="close" size={16} color={colors.muted} />
                              </Pressable>
                            );
                          })}
                        </ScrollView>
                      </View>
                    ) : (
                      <View style={{ paddingHorizontal: tokens.space.md, paddingBottom: 8 }}>
                        <Text style={{ fontSize: 13, color: colors.muted }}>Связей пока нет.</Text>
                      </View>
                    )}

                    <View
                      style={{
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: colors.border,
                        padding: tokens.space.md,
                        paddingBottom: 12,
                        backgroundColor: colors.headerSurface,
                      }}
                    >
                      <Text style={{ fontWeight: '800', marginBottom: 8, color: colors.text }}>Напоминания</Text>
                      {events.length === 0 ? (
                        <Text style={{ color: colors.muted, fontSize: 14 }}>Событий пока нет.</Text>
                      ) : (
                        events.map((ev) => (
                          <View
                            key={ev.id}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: 8,
                            }}
                          >
                            <View style={{ flex: 1, paddingRight: 8 }}>
                              <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>
                                {ev.title}
                              </Text>
                              <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={2}>
                                {formatEventScheduleLine(ev)}
                              </Text>
                            </View>
                            <Pressable onPress={() => removeEvent(ev.id)} hitSlop={8}>
                              <Ionicons name="close-circle" size={22} color={colors.muted} />
                            </Pressable>
                          </View>
                        ))
                      )}
                    </View>
                  </ScrollView>
                ) : null}
              </View>
            </View>
          </GestureDetector>
          ) : null}
          </View>
        </View>
      )}

      <Modal visible={boardEmptyMenuSpot != null} transparent animationType="fade">
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'flex-end' }}
          onPress={() => setBoardEmptyMenuSpot(null)}
        >
          <Pressable
            style={{
              marginHorizontal: 12,
              marginBottom: 24,
              borderRadius: 16,
              backgroundColor: modalSurface(colors.card),
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              overflow: 'hidden',
            }}
            onPress={(e) => e.stopPropagation()}
          >
            <Text
              style={{
                paddingHorizontal: 18,
                paddingTop: 16,
                paddingBottom: 8,
                fontSize: 13,
                fontWeight: '800',
                color: colors.muted,
              }}
            >
              Доска
            </Text>
            <Pressable
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 14,
                paddingHorizontal: 18,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.divider,
              }}
              onPress={() => {
                const s = boardEmptyMenuSpot;
                setBoardEmptyMenuSpot(null);
                if (s) {
                  gatherBoardObjectsToAnchor(s.x, s.y);
                }
                boardZoomRef.current?.reset();
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              }}
            >
              <Ionicons name="locate-outline" size={22} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                Перенести всё сюда и сбросить вид
              </Text>
            </Pressable>
            <Pressable
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 14,
                paddingHorizontal: 18,
              }}
              onPress={() => {
                const s = boardEmptyMenuSpot;
                setBoardEmptyMenuSpot(null);
                if (s) addStickyAtPoint(s.x, s.y);
              }}
            >
              <Ionicons name="document-text-outline" size={22} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Создать стикер здесь</Text>
            </Pressable>
            <Pressable
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 14,
                paddingHorizontal: 18,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.divider,
              }}
              onPress={() => {
                const s = boardEmptyMenuSpot;
                setBoardEmptyMenuSpot(null);
                if (s) addDocumentStickyAtPoint(s.x, s.y);
              }}
            >
              <Ionicons name="attach-outline" size={22} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Стикер-документ (PDF / Word)</Text>
            </Pressable>
            <Pressable
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 14,
                paddingHorizontal: 18,
              }}
              onPress={() => {
                const s = boardEmptyMenuSpot;
                setBoardEmptyMenuSpot(null);
                if (s) setXyChartEditor({ mode: 'create', ax: s.x, ay: s.y, chartKind: 'line' });
              }}
            >
              <Ionicons name="analytics-outline" size={22} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>График линий (X–Y)</Text>
            </Pressable>
            <Pressable
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 14,
                paddingHorizontal: 18,
              }}
              onPress={() => {
                const s = boardEmptyMenuSpot;
                setBoardEmptyMenuSpot(null);
                if (s) setXyChartEditor({ mode: 'create', ax: s.x, ay: s.y, chartKind: 'candle' });
              }}
            >
              <Ionicons name="bar-chart-outline" size={22} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>График свечей</Text>
            </Pressable>
            <Pressable
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 14,
                paddingHorizontal: 18,
              }}
              onPress={() => {
                const s = boardEmptyMenuSpot;
                setBoardEmptyMenuSpot(null);
                if (s) setXyChartEditor({ mode: 'create', ax: s.x, ay: s.y, chartKind: 'pie' });
              }}
            >
              <Ionicons name="pie-chart-outline" size={22} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Круговой график</Text>
            </Pressable>
            <Pressable
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 14,
                paddingHorizontal: 18,
              }}
              onPress={() => {
                setBoardEmptyMenuSpot(null);
                if (linkActive) {
                  setLinkActive(false);
                  setLinkSource(null);
                } else {
                  setLinkActive(true);
                }
              }}
            >
              <Ionicons name="git-network-outline" size={22} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                {linkActive ? 'Отключить режим связей' : 'Активировать режим связей'}
              </Text>
            </Pressable>
            <Pressable
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 14,
                paddingHorizontal: 18,
              }}
              onPress={() => {
                setBoardEmptyMenuSpot(null);
                openEventModal();
              }}
            >
              <Ionicons name="alarm-outline" size={22} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Событие</Text>
            </Pressable>
            <Pressable
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 14,
                paddingHorizontal: 18,
              }}
              onPress={() => {
                setBoardEmptyMenuSpot(null);
                setQuickBoardTableOpen(true);
              }}
            >
              <Ionicons name="grid-outline" size={22} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                Создать таблицу (до {BOARD_TABLE_MAX_DIM}×{BOARD_TABLE_MAX_DIM})
              </Text>
            </Pressable>
            <Pressable
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 14,
                paddingHorizontal: 18,
              }}
              onPress={() => {
                setBoardEmptyMenuSpot(null);
                addBoardMathBlock();
              }}
            >
              <Ionicons name="calculator-outline" size={22} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                Формула на доске (отдельно от стикера)
              </Text>
            </Pressable>
            <Pressable
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 14,
                paddingHorizontal: 18,
              }}
              onPress={() => {
                setBoardEmptyMenuSpot(null);
                void addBoardImageCard();
              }}
            >
              <Ionicons name="image-outline" size={22} color={colors.text} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Фото из галереи</Text>
            </Pressable>
            <Pressable style={{ paddingVertical: 14, alignItems: 'center' }} onPress={() => setBoardEmptyMenuSpot(null)}>
              <Text style={{ color: colors.muted, fontWeight: '700' }}>Отмена</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={xyChartEditor != null}
        transparent
        animationType="fade"
        onRequestClose={() => setXyChartEditor(null)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setXyChartEditor(null)}
        >
          <Pressable style={[styles.modalCard, { maxHeight: '92%' }]} onPress={(e) => e.stopPropagation()}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 14,
                  gap: 8,
                }}
              >
                <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, flex: 1 }} numberOfLines={1}>
                  {xyFormChartKind === 'line'
                    ? 'Линейный график'
                    : xyFormChartKind === 'candle'
                      ? 'Свечной график'
                      : 'Круговой график'}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Pressable
                    onPress={saveXYChartModal}
                    hitSlop={12}
                    accessibilityRole="button"
                    accessibilityLabel="Сохранить"
                    style={{ padding: 6 }}
                  >
                    <Ionicons name="save-outline" size={26} color={colors.blue} />
                  </Pressable>
                  <Pressable
                    onPress={() => setXyChartEditor(null)}
                    hitSlop={12}
                    accessibilityRole="button"
                    accessibilityLabel="Закрыть"
                    style={{ padding: 6 }}
                  >
                    <Ionicons name="close" size={28} color={colors.muted} />
                  </Pressable>
                </View>
              </View>
              <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 14, lineHeight: 18 }}>
                {xyFormChartKind === 'line'
                  ? 'Несколько линий (серий): для каждой — подпись, цвет и точки «x y» по строкам. На доске график переносится за иконку ≡ справа от заголовка. Вершины можно двигать; по отрезку — удержание для новой вершины; у вершины — удаление вершины; на пустом месте — новая линия из (0, 0). Короткое касание — координаты точки. Удержание заголовка — меню.'
                  : xyFormChartKind === 'candle'
                    ? 'В каждой строке четыре числа через пробел: открытие, максимум, минимум, закрытие (OHLC). На доске — перенос за ≡, меню по удержанию заголовка.'
                    : 'Секторы: подпись, числовое значение и цвет. Сумма долей считается автоматически. На доске — перенос за ≡, меню по удержанию заголовка.'}
              </Text>
              <Text style={styles.label}>Название</Text>
              <TextInput
                value={xyFormTitle}
                onChangeText={setXyFormTitle}
                placeholder="Заголовок"
                placeholderTextColor={colors.muted}
                style={[styles.input, { color: colors.text, borderColor: colors.border }]}
              />
              <Text style={styles.label}>Описание</Text>
              <TextInput
                value={xyFormDesc}
                onChangeText={setXyFormDesc}
                placeholder="Кратко, что показывает график"
                placeholderTextColor={colors.muted}
                multiline
                style={[
                  styles.input,
                  { color: colors.text, borderColor: colors.border, minHeight: 72, textAlignVertical: 'top' },
                ]}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Подпись оси X</Text>
                  <TextInput
                    value={xyFormXL}
                    onChangeText={setXyFormXL}
                    placeholder="X"
                    placeholderTextColor={colors.muted}
                    style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Подпись оси Y</Text>
                  <TextInput
                    value={xyFormYL}
                    onChangeText={setXyFormYL}
                    placeholder="Y"
                    placeholderTextColor={colors.muted}
                    style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                  />
                </View>
              </View>
              {xyFormChartKind === 'line' ? (
                <>
                  {xyFormSeries.map((row, idx) => (
                    <View key={row.id} style={{ marginBottom: 16 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <Text style={styles.label}>Серия {idx + 1}</Text>
                        {xyFormSeries.length > 1 ? (
                          <Pressable
                            onPress={() => setXyFormSeries((prev) => prev.filter((_, j) => j !== idx))}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel="Удалить серию"
                          >
                            <Text style={{ fontSize: 13, color: colors.muted, fontWeight: '600' }}>Удалить</Text>
                          </Pressable>
                        ) : null}
                      </View>
                      <Text style={styles.label}>Подпись в легенде</Text>
                      <TextInput
                        value={row.label}
                        onChangeText={(t) =>
                          setXyFormSeries((prev) => prev.map((r, j) => (j === idx ? { ...r, label: t } : r)))
                        }
                        placeholder={`Серия ${idx + 1}`}
                        placeholderTextColor={colors.muted}
                        style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                      />
                      <Text style={styles.label}>Точки (x y по строкам)</Text>
                      <TextInput
                        value={row.pointsText}
                        onChangeText={(t) =>
                          setXyFormSeries((prev) => prev.map((r, j) => (j === idx ? { ...r, pointsText: t } : r)))
                        }
                        placeholder={'0 0\n1 2\n2 1'}
                        placeholderTextColor={colors.muted}
                        multiline
                        style={[
                          styles.input,
                          { color: colors.text, borderColor: colors.border, minHeight: 100, textAlignVertical: 'top' },
                        ]}
                      />
                      <Text style={styles.label}>Цвет линии</Text>
                      <XYChartLineColorWheel
                        value={row.stroke}
                        onChange={(c) =>
                          setXyFormSeries((prev) => prev.map((r, j) => (j === idx ? { ...r, stroke: c } : r)))
                        }
                        borderColor={colors.border}
                        selectionRingColor={colors.blue}
                        labelColor={colors.text}
                        mutedColor={colors.muted}
                      />
                    </View>
                  ))}
                  <Pressable
                    onPress={() =>
                      setXyFormSeries((prev) => [
                        ...prev,
                        {
                          id: newId('xys'),
                          label: `Серия ${prev.length + 1}`,
                          pointsText: '0 0\n1 1',
                          stroke: BOARD_XY_DEFAULT_SERIES_COLORS[prev.length % BOARD_XY_DEFAULT_SERIES_COLORS.length],
                        },
                      ])
                    }
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      paddingVertical: 12,
                      marginBottom: 8,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderStyle: 'dashed',
                      borderColor: colors.border,
                    }}
                  >
                    <Ionicons name="add-circle-outline" size={22} color={colors.blue} />
                    <Text style={{ fontSize: 15, fontWeight: '700', color: colors.blue }}>Добавить серию</Text>
                  </Pressable>
                </>
              ) : xyFormChartKind === 'candle' ? (
                <>
                  <Text style={styles.label}>Свечи (OHLC по строкам)</Text>
                  <TextInput
                    value={xyFormCandlesText}
                    onChangeText={setXyFormCandlesText}
                    placeholder={DEFAULT_BOARD_CANDLES_TEXT}
                    placeholderTextColor={colors.muted}
                    multiline
                    style={[
                      styles.input,
                      { color: colors.text, borderColor: colors.border, minHeight: 140, textAlignVertical: 'top' },
                    ]}
                  />
                </>
              ) : (
                <>
                  {xyFormPieRows.map((row, idx) => (
                    <View key={row.id} style={{ marginBottom: 16 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <Text style={styles.label}>Сектор {idx + 1}</Text>
                        {xyFormPieRows.length > 1 ? (
                          <Pressable
                            onPress={() => setXyFormPieRows((prev) => prev.filter((_, j) => j !== idx))}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel="Удалить сектор"
                          >
                            <Text style={{ fontSize: 13, color: colors.muted, fontWeight: '600' }}>Удалить</Text>
                          </Pressable>
                        ) : null}
                      </View>
                      <Text style={styles.label}>Подпись</Text>
                      <TextInput
                        value={row.label}
                        onChangeText={(t) =>
                          setXyFormPieRows((prev) => prev.map((r, j) => (j === idx ? { ...r, label: t } : r)))
                        }
                        placeholder={`Сектор ${idx + 1}`}
                        placeholderTextColor={colors.muted}
                        style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                      />
                      <Text style={styles.label}>Значение</Text>
                      <TextInput
                        value={row.value}
                        onChangeText={(t) =>
                          setXyFormPieRows((prev) => prev.map((r, j) => (j === idx ? { ...r, value: t } : r)))
                        }
                        placeholder="42"
                        keyboardType="decimal-pad"
                        placeholderTextColor={colors.muted}
                        style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                      />
                      <Text style={styles.label}>Цвет</Text>
                      <XYChartLineColorWheel
                        value={row.color}
                        onChange={(c) =>
                          setXyFormPieRows((prev) => prev.map((r, j) => (j === idx ? { ...r, color: c } : r)))
                        }
                        borderColor={colors.border}
                        selectionRingColor={colors.blue}
                        labelColor={colors.text}
                        mutedColor={colors.muted}
                      />
                    </View>
                  ))}
                  <Pressable
                    onPress={() =>
                      setXyFormPieRows((prev) => [
                        ...prev,
                        {
                          id: newId('pie'),
                          label: `Сектор ${prev.length + 1}`,
                          value: '10',
                          color: BOARD_XY_DEFAULT_SERIES_COLORS[prev.length % BOARD_XY_DEFAULT_SERIES_COLORS.length],
                        },
                      ])
                    }
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      paddingVertical: 12,
                      marginBottom: 8,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderStyle: 'dashed',
                      borderColor: colors.border,
                    }}
                  >
                    <Ionicons name="add-circle-outline" size={22} color={colors.blue} />
                    <Text style={{ fontSize: 15, fontWeight: '700', color: colors.blue }}>Добавить сектор</Text>
                  </Pressable>
                </>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={stickyActionsCard != null} transparent animationType="fade">
        {(() => {
          const card =
            stickyActionsCard != null
              ? cards.find((x) => x.id === stickyActionsCard.id) ?? stickyActionsCard
              : null;
          if (!card) return null;
          if (card.isFolder === true && card.folderItems && card.folderItems.length > 0) {
            const isPinned = card.pinned === true;
            return (
              <FolderStickyActionsModalContent
                card={card}
                colors={{
                  card: colors.card,
                  text: colors.text,
                  muted: colors.muted,
                  border: colors.border,
                  blue: colors.blue,
                }}
                isDark={isDark}
                topInset={insets.top}
                bottomInset={Math.max(insets.bottom, 16)}
                reduceMotion={prefsReduceMotion}
                onClose={() => setStickyActionsCard(null)}
                onPinPress={() => startPinTransition(card, !isPinned)}
                onDuplicate={() => {
                  duplicateStickyCard(card);
                  setStickyActionsCard(null);
                }}
                onMoveBoard={() => setPickBoardForMove({ kind: 'card', card })}
                onUngroup={() => ungroupFolderFromMenu(card.id)}
                onSaveTitle={(title) => {
                  setCards((list) => list.map((c) => (c.id === card.id ? { ...c, title } : c)));
                }}
              />
            );
          }
          return (
            <Pressable
              style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'flex-end' }}
              onPress={() => setStickyActionsCard(null)}
            >
              <View
                style={{
                  marginHorizontal: 12,
                  marginBottom: Math.max(insets.bottom, 16) + 8,
                  borderRadius: 16,
                  backgroundColor: modalSurface(colors.card),
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.border,
                  overflow: 'hidden',
                }}
              >
                {(() => {
                  const isPinned = card.pinned === true;
              const hasWholeStickyReminder = cardIdsWithWholeStickyEventReminders.has(card.id);
              const cardEmbedsMenu = getCardEmbeds(card);
              const stickyActionsSheetMaxH = Math.min(winH * 0.78, winH - insets.top - insets.bottom - 20);
              return (
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator
                  bounces={Platform.OS === 'ios'}
                  nestedScrollEnabled
                  style={{ maxHeight: stickyActionsSheetMaxH }}
                >
                  <Text
                    style={{
                      paddingHorizontal: 18,
                      paddingTop: 16,
                      paddingBottom: 8,
                      fontSize: 13,
                      fontWeight: '800',
                      color: colors.muted,
                    }}
                  >
                    Доска
                  </Text>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      addStickyNearCard(card);
                    }}
                  >
                    <Ionicons name="document-text-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Новый стикер рядом</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      if (linkActive) {
                        setLinkActive(false);
                        setLinkSource(null);
                      } else {
                        setLinkActive(true);
                        setLinkSource({ kind: 'card', id: card.id });
                      }
                    }}
                  >
                    <Ionicons name="git-network-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      {linkActive ? 'Отключить режим связей' : 'Активировать режим связей'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      openEventModal();
                    }}
                  >
                    <Ionicons name="alarm-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Событие</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      setQuickBoardTableOpen(true);
                    }}
                  >
                    <Ionicons name="grid-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      Создать таблицу (до {BOARD_TABLE_MAX_DIM}×{BOARD_TABLE_MAX_DIM})
                    </Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      addBoardMathBlock();
                    }}
                  >
                    <Ionicons name="calculator-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      Формула на доске (отдельно)
                    </Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      void addBoardImageCard();
                    }}
                  >
                    <Ionicons name="image-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Фото из галереи</Text>
                  </Pressable>
                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginVertical: 8 }} />
                  <Text
                    style={{
                      paddingHorizontal: 18,
                      paddingTop: 4,
                      paddingBottom: 8,
                      fontSize: 13,
                      fontWeight: '800',
                      color: colors.muted,
                    }}
                  >
                    Стикер
                  </Text>
                  <Pressable
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 18 }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      setStickyModal(ensureStableStickyEmbeds(card));
                    }}
                  >
                    <Ionicons name="pencil-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Редактировать</Text>
                  </Pressable>
                  <Pressable
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 18 }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      duplicateStickyCard(card);
                    }}
                  >
                    <Ionicons name="copy-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Дублировать</Text>
                  </Pressable>
                  <Pressable
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 18 }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      void exportBoardStickyPdf(card);
                    }}
                  >
                    <Ionicons name="document-text-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Поделиться PDF</Text>
                  </Pressable>
                  <Pressable
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 18 }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      void exportBoardStickyWord(card);
                    }}
                  >
                    <Ionicons name="document-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Поделиться Word</Text>
                  </Pressable>
                  <Pressable
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 18 }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      setPickBoardForMove({ kind: 'card', card });
                    }}
                  >
                    <Ionicons name="arrow-forward-circle-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      Переместить на другую доску
                    </Text>
                  </Pressable>
                  <Pressable
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 18 }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      if (hasWholeStickyReminder) {
                        removeWholeStickyReminder(card.id);
                      } else {
                        openEventModal({ card });
                      }
                    }}
                  >
                    <Ionicons
                      name={hasWholeStickyReminder ? 'notifications-off-outline' : 'alarm-outline'}
                      size={22}
                      color={hasWholeStickyReminder ? '#c62828' : colors.text}
                    />
                    <Text
                      style={{
                        color: hasWholeStickyReminder ? '#c62828' : colors.text,
                        fontSize: 16,
                        fontWeight: '600',
                      }}
                    >
                      {hasWholeStickyReminder ? 'Убрать напоминание' : 'Напоминание'}
                    </Text>
                  </Pressable>
                  {cardEmbedsMenu.map((it, ei) => {
                    const embedReminderKey = `${card.id}:${it.id}`;
                    const hasEmbedReminder = stickyEmbedEventReminderKeys.has(embedReminderKey);
                    const kindLabel =
                      it.payload.kind === 'chart'
                        ? 'график'
                        : it.payload.kind === 'orderbook'
                          ? 'стакан'
                          : it.payload.kind === 'table'
                            ? 'таблица'
                            : it.payload.kind === 'probability'
                              ? 'вероятности'
                              : 'фото';
                    return (
                      <Pressable
                        key={it.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          paddingVertical: 14,
                          paddingHorizontal: 18,
                        }}
                        onPress={() => {
                          setStickyActionsCard(null);
                          if (hasEmbedReminder) {
                            removeStickyEmbedReminder(card.id, it.payload.kind, it.id);
                          } else {
                            openEventModal({
                              card,
                              stickyEmbedTarget: it.payload.kind,
                              stickyEmbedItemId: it.id,
                            });
                          }
                        }}
                      >
                        <Ionicons
                          name={hasEmbedReminder ? 'notifications-off-outline' : 'notifications-outline'}
                          size={22}
                          color={hasEmbedReminder ? '#c62828' : colors.text}
                        />
                        <Text
                          style={{
                            color: hasEmbedReminder ? '#c62828' : colors.text,
                            fontSize: 16,
                            fontWeight: '600',
                          }}
                        >
                          {hasEmbedReminder
                            ? `Убрать напоминание (влож. ${ei + 1})`
                            : `Напоминание: ${kindLabel} (${ei + 1})`}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <Pressable
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 18 }}
                    onPress={() => startPinTransition(card, !isPinned)}
                  >
                    <Ionicons name={isPinned ? 'pin-outline' : 'pin'} size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      {isPinned ? 'Открепить с доски' : 'Закрепить на доске'}
                    </Text>
                  </Pressable>
                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginVertical: 4 }} />
                  <Pressable
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 18 }}
                    onPress={() => {
                      setStickyActionsCard(null);
                      Alert.alert('Удалить стикер?', '', [
                        { text: 'Отмена', style: 'cancel' },
                        { text: 'Удалить', style: 'destructive', onPress: () => removeCard(card.id) },
                      ]);
                    }}
                  >
                    <Ionicons name="trash-outline" size={22} color="#c62828" />
                    <Text style={{ color: '#c62828', fontSize: 16, fontWeight: '600' }}>Удалить</Text>
                  </Pressable>
                  <Pressable
                    style={{ paddingVertical: 14, alignItems: 'center' }}
                    onPress={() => setStickyActionsCard(null)}
                  >
                    <Text style={{ color: colors.muted, fontWeight: '700' }}>Отмена</Text>
                  </Pressable>
                </ScrollView>
              );
                })()}
              </View>
            </Pressable>
          );
        })()}
      </Modal>

      <Modal
        visible={boardWidgetActionsWidgetId != null}
        transparent
        animationType="fade"
        onRequestClose={() => setBoardWidgetActionsWidgetId(null)}
      >
        {(() => {
          const bw =
            boardWidgetActionsWidgetId != null
              ? boardWidgets.find((x) => x.id === boardWidgetActionsWidgetId)
              : null;
          if (!bw) return null;
          const isPinned = bw.pinned === true;
          const widgetSheetMaxH = Math.min(winH * 0.78, winH - insets.top - insets.bottom - 20);
          return (
            <Pressable
              style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'flex-end' }}
              onPress={() => setBoardWidgetActionsWidgetId(null)}
            >
              <Pressable
                style={{
                  marginHorizontal: 12,
                  marginBottom: Math.max(insets.bottom, 16) + 8,
                  borderRadius: 16,
                  backgroundColor: modalSurface(colors.card),
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.border,
                  overflow: 'hidden',
                }}
                onPress={(e) => e.stopPropagation()}
              >
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator
                  bounces={Platform.OS === 'ios'}
                  nestedScrollEnabled
                  style={{ maxHeight: widgetSheetMaxH }}
                >
                  <Text
                    style={{
                      paddingHorizontal: 18,
                      paddingTop: 16,
                      paddingBottom: 8,
                      fontSize: 13,
                      fontWeight: '800',
                      color: colors.muted,
                    }}
                  >
                    Виджет
                  </Text>
                  {bw.kind === 'weather' ? (
                    <>
                      <Text
                        style={{
                          paddingHorizontal: 18,
                          paddingBottom: 6,
                          fontSize: 14,
                          fontWeight: '700',
                          color: colors.text,
                        }}
                      >
                        Города и «Рядом с вами»
                      </Text>
                      {(bw.config?.weatherPlaces ?? []).map((p, i) => (
                        <View
                          key={`${p.label}-${i}`}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                            paddingVertical: 10,
                            paddingHorizontal: 18,
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: colors.divider,
                          }}
                        >
                          <Text style={{ flex: 1, fontSize: 15, color: colors.text, fontWeight: '600' }}>
                            {p.geo ? 'Рядом с вами' : p.label}
                          </Text>
                          <Pressable
                            onPress={() => {
                              const places = [...(bw.config?.weatherPlaces ?? [])];
                              places.splice(i, 1);
                              let idx = bw.config?.weatherPlaceIndex ?? 0;
                              if (places.length === 0) {
                                updateBoardWidgetConfig(bw.id, {
                                  ...bw.config,
                                  weatherPlaces: [{ label: 'Рядом с вами', geo: true }],
                                  weatherPlaceIndex: 0,
                                });
                              } else {
                                if (idx >= places.length) idx = places.length - 1;
                                updateBoardWidgetConfig(bw.id, {
                                  ...bw.config,
                                  weatherPlaces: places,
                                  weatherPlaceIndex: idx,
                                });
                              }
                            }}
                            hitSlop={8}
                            style={{ padding: 6 }}
                          >
                            <Ionicons name="trash-outline" size={22} color="#c62828" />
                          </Pressable>
                        </View>
                      ))}
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          paddingHorizontal: 18,
                          paddingTop: 8,
                          paddingBottom: 12,
                        }}
                      >
                        <TextInput
                          value={boardWidgetWeatherCityDraft}
                          onChangeText={setBoardWidgetWeatherCityDraft}
                          placeholder="Добавить город"
                          placeholderTextColor={colors.muted}
                          style={{
                            flex: 1,
                            borderWidth: StyleSheet.hairlineWidth,
                            borderColor: colors.border,
                            borderRadius: 10,
                            paddingHorizontal: 10,
                            paddingVertical: 8,
                            fontSize: 14,
                            color: colors.text,
                            backgroundColor: colors.surfaceMuted,
                          }}
                          onSubmitEditing={() => {
                            void (async () => {
                              const name = boardWidgetWeatherCityDraft.trim();
                              if (!name) return;
                              const g = await geocodeWeatherCity(name);
                              if (!g) return;
                              const list = [...(bw.config?.weatherPlaces ?? [])];
                              list.push({ label: g.label, lat: g.lat, lon: g.lon });
                              updateBoardWidgetConfig(bw.id, {
                                ...bw.config,
                                weatherPlaces: list,
                                weatherPlaceIndex: list.length - 1,
                              });
                              setBoardWidgetWeatherCityDraft('');
                            })();
                          }}
                        />
                        <Pressable
                          onPress={() => {
                            void (async () => {
                              const name = boardWidgetWeatherCityDraft.trim();
                              if (!name) return;
                              const g = await geocodeWeatherCity(name);
                              if (!g) return;
                              const list = [...(bw.config?.weatherPlaces ?? [])];
                              list.push({ label: g.label, lat: g.lat, lon: g.lon });
                              updateBoardWidgetConfig(bw.id, {
                                ...bw.config,
                                weatherPlaces: list,
                                weatherPlaceIndex: list.length - 1,
                              });
                              setBoardWidgetWeatherCityDraft('');
                            })();
                          }}
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 12,
                            backgroundColor: colors.blue,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Ionicons name="add" size={26} color="#fff" />
                        </Pressable>
                      </View>
                      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginVertical: 8 }} />
                    </>
                  ) : null}
                  {bw.kind === 'watchlist' || bw.kind === 'clock' || bw.kind === 'portfolio_balance' ? (
                    <>
                      <Text
                        style={{
                          paddingHorizontal: 18,
                          paddingTop: 4,
                          paddingBottom: 6,
                          fontSize: 13,
                          fontWeight: '800',
                          color: colors.muted,
                        }}
                      >
                        Вид на доске
                      </Text>
                      <Text
                        style={{
                          paddingHorizontal: 18,
                          paddingBottom: 10,
                          fontSize: 12,
                          color: colors.muted,
                          lineHeight: 16,
                        }}
                      >
                        Выберите список наблюдения, часы или баланс. Для часов ниже — что показывать и оформление.
                      </Text>
                      {BOARD_GLANCE_WIDGET_OPTIONS.map((opt) => (
                        <Pressable
                          key={opt.kind}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 12,
                            paddingVertical: 12,
                            paddingHorizontal: 18,
                            backgroundColor: bw.kind === opt.kind ? `${colors.blue}16` : 'transparent',
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: colors.divider,
                          }}
                          onPress={() => {
                            if (bw.kind === opt.kind) return;
                            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            setBoardWidgets((list) =>
                              list.map((w) => {
                                if (w.id !== bw.id) return w;
                                if (opt.kind === 'clock') {
                                  return {
                                    ...w,
                                    kind: 'clock',
                                    config: {
                                      clockVariant:
                                        w.kind === 'clock' ? w.config?.clockVariant ?? 'time_date' : 'time_date',
                                      ...(w.kind === 'clock' && w.config?.clockLook
                                        ? { clockLook: w.config.clockLook }
                                        : {}),
                                    },
                                  };
                                }
                                return { ...w, kind: opt.kind, config: undefined };
                              })
                            );
                            setBoardWidgetActionsWidgetId(null);
                          }}
                        >
                          <Ionicons
                            name={opt.icon}
                            size={22}
                            color={bw.kind === opt.kind ? colors.blue : colors.text}
                          />
                          <Text
                            style={{
                              color: colors.text,
                              fontSize: 16,
                              fontWeight: '600',
                              flex: 1,
                            }}
                          >
                            {opt.label}
                          </Text>
                          {bw.kind === opt.kind ? (
                            <Ionicons name="checkmark-circle" size={22} color={colors.blue} />
                          ) : null}
                        </Pressable>
                      ))}
                      {bw.kind === 'clock' ? (
                        <>
                          <Text
                            style={{
                              paddingHorizontal: 18,
                              paddingTop: 12,
                              paddingBottom: 6,
                              fontSize: 13,
                              fontWeight: '800',
                              color: colors.muted,
                            }}
                          >
                            Показ времени
                          </Text>
                          {BOARD_CLOCK_STYLE_OPTIONS.map((opt) => {
                            const active = (bw.config?.clockVariant ?? 'time_date') === opt.id;
                            return (
                              <Pressable
                                key={opt.id}
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 12,
                                  paddingVertical: 12,
                                  paddingHorizontal: 18,
                                  backgroundColor: active ? `${colors.blue}16` : 'transparent',
                                  borderTopWidth: StyleSheet.hairlineWidth,
                                  borderTopColor: colors.divider,
                                }}
                                onPress={() => {
                                  void Haptics.selectionAsync();
                                  updateBoardWidgetConfig(bw.id, { clockVariant: opt.id });
                                }}
                              >
                                <Text
                                  style={{
                                    color: colors.text,
                                    fontSize: 16,
                                    fontWeight: '600',
                                    flex: 1,
                                  }}
                                >
                                  {opt.label}
                                </Text>
                                {active ? (
                                  <Ionicons name="checkmark-circle" size={22} color={colors.blue} />
                                ) : null}
                              </Pressable>
                            );
                          })}
                          <Text
                            style={{
                              paddingHorizontal: 18,
                              paddingTop: 12,
                              paddingBottom: 6,
                              fontSize: 13,
                              fontWeight: '800',
                              color: colors.muted,
                            }}
                          >
                            Оформление
                          </Text>
                          {BOARD_CLOCK_LOOK_OPTIONS.map((opt) => {
                            const active = (bw.config?.clockLook ?? 'standard') === opt.id;
                            return (
                              <Pressable
                                key={opt.id}
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 12,
                                  paddingVertical: 12,
                                  paddingHorizontal: 18,
                                  backgroundColor: active ? `${colors.blue}16` : 'transparent',
                                  borderTopWidth: StyleSheet.hairlineWidth,
                                  borderTopColor: colors.divider,
                                }}
                                onPress={() => {
                                  void Haptics.selectionAsync();
                                  updateBoardWidgetConfig(bw.id, { clockLook: opt.id });
                                }}
                              >
                                <Text
                                  style={{
                                    color: colors.text,
                                    fontSize: 16,
                                    fontWeight: '600',
                                    flex: 1,
                                  }}
                                >
                                  {opt.label}
                                </Text>
                                {active ? (
                                  <Ionicons name="checkmark-circle" size={22} color={colors.blue} />
                                ) : null}
                              </Pressable>
                            );
                          })}
                        </>
                      ) : null}
                      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginVertical: 8 }} />
                    </>
                  ) : null}
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setBoardWidgets((list) =>
                        list.map((w) => (w.id === bw.id ? { ...w, pinned: !isPinned } : w))
                      );
                      setBoardWidgetActionsWidgetId(null);
                    }}
                  >
                    <Ionicons name={isPinned ? 'pin-outline' : 'pin'} size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      {isPinned ? 'Открепить с доски' : 'Закрепить на доске'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      duplicateBoardWidget(bw);
                      setBoardWidgetActionsWidgetId(null);
                    }}
                  >
                    <Ionicons name="copy-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Дублировать</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setBoardWidgetActionsWidgetId(null);
                      setPickBoardForMove({ kind: 'widget', widgetId: bw.id });
                    }}
                  >
                    <Ionicons name="arrow-forward-circle-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      Переместить на другую доску
                    </Text>
                  </Pressable>
                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginVertical: 4 }} />
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setBoardWidgetActionsWidgetId(null);
                      Alert.alert('Удалить виджет?', '', [
                        { text: 'Отмена', style: 'cancel' },
                        { text: 'Удалить', style: 'destructive', onPress: () => removeBoardWidget(bw.id) },
                      ]);
                    }}
                  >
                    <Ionicons name="trash-outline" size={22} color="#c62828" />
                    <Text style={{ color: '#c62828', fontSize: 16, fontWeight: '600' }}>Удалить</Text>
                  </Pressable>
                  <Pressable
                    style={{ paddingVertical: 14, alignItems: 'center' }}
                    onPress={() => setBoardWidgetActionsWidgetId(null)}
                  >
                    <Text style={{ color: colors.muted, fontWeight: '700' }}>Отмена</Text>
                  </Pressable>
                </ScrollView>
              </Pressable>
            </Pressable>
          );
        })()}
      </Modal>

      <Modal visible={xyChartActionsChart != null} transparent animationType="fade">
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'flex-end' }}
          onPress={() => setXyChartActionsChart(null)}
        >
          <Pressable
            style={{
              marginHorizontal: 12,
              marginBottom: 24,
              borderRadius: 16,
              backgroundColor: modalSurface(colors.card),
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              overflow: 'hidden',
            }}
            onPress={(e) => e.stopPropagation()}
          >
            {(() => {
              const ch =
                xyChartActionsChart != null
                  ? xyCharts.find((x) => x.id === xyChartActionsChart.id) ?? xyChartActionsChart
                  : null;
              if (!ch) return null;
              return (
                <>
                  <Text
                    style={{
                      paddingHorizontal: 18,
                      paddingTop: 16,
                      paddingBottom: 8,
                      fontSize: 13,
                      fontWeight: '800',
                      color: colors.muted,
                    }}
                  >
                    Доска
                  </Text>
                  <Text
                    style={{
                      paddingHorizontal: 18,
                      paddingBottom: 8,
                      fontSize: 13,
                      fontWeight: '800',
                      color: colors.muted,
                    }}
                  >
                    График
                  </Text>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => openXyChartEditorFromMenu(ch)}
                  >
                    <Ionicons name="pencil-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Редактировать</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => duplicateXyChartFromMenu(ch)}
                  >
                    <Ionicons name="copy-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Дублировать</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => shareXyChartPng(ch.id)}
                  >
                    <Ionicons name="share-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Поделиться (PNG)</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setXyChartActionsChart(null);
                      openEventModal({ xyChart: ch });
                    }}
                  >
                    <Ionicons name="alarm-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Напоминание</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                      opacity: xyChartUndoStackRef.current.length > 0 ? 1 : 0.35,
                    }}
                    onPress={() => {
                      if (xyChartUndoStackRef.current.length > 0) undoXyCharts();
                      setXyChartActionsChart(null);
                    }}
                  >
                    <Ionicons name="arrow-undo-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Отменить правку</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                      opacity: xyChartRedoStackRef.current.length > 0 ? 1 : 0.35,
                    }}
                    onPress={() => {
                      if (xyChartRedoStackRef.current.length > 0) redoXyCharts();
                      setXyChartActionsChart(null);
                    }}
                  >
                    <Ionicons name="arrow-redo-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Вернуть</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => startXyPinTransition(ch, !(ch.pinned === true))}
                  >
                    <Ionicons name={ch.pinned === true ? 'pin-outline' : 'pin'} size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      {ch.pinned === true ? 'Открепить с доски' : 'Закрепить на доске'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setXyChartActionsChart(null);
                      setPickBoardForMove({ kind: 'xy', chart: ch });
                    }}
                  >
                    <Ionicons name="arrow-forward-circle-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      Переместить на другую доску
                    </Text>
                  </Pressable>
                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginVertical: 4 }} />
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => confirmRemoveXyChart(ch.id)}
                  >
                    <Ionicons name="trash-outline" size={22} color="#c62828" />
                    <Text style={{ color: '#c62828', fontSize: 16, fontWeight: '600' }}>Удалить</Text>
                  </Pressable>
                  <Pressable
                    style={{ paddingVertical: 14, alignItems: 'center' }}
                    onPress={() => setXyChartActionsChart(null)}
                  >
                    <Text style={{ color: colors.muted, fontWeight: '700' }}>Отмена</Text>
                  </Pressable>
                </>
              );
            })()}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={mathBlockActionsBlock != null} transparent animationType="fade">
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'flex-end' }}
          onPress={() => setMathBlockActionsBlock(null)}
        >
          <Pressable
            style={{
              marginHorizontal: 12,
              marginBottom: 24,
              borderRadius: 16,
              backgroundColor: modalSurface(colors.card),
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              overflow: 'hidden',
            }}
            onPress={(e) => e.stopPropagation()}
          >
            {(() => {
              const bl =
                mathBlockActionsBlock != null
                  ? mathBlocks.find((x) => x.id === mathBlockActionsBlock.id) ?? mathBlockActionsBlock
                  : null;
              if (!bl) return null;
              return (
                <>
                  <Text
                    style={{
                      paddingHorizontal: 18,
                      paddingTop: 16,
                      paddingBottom: 8,
                      fontSize: 13,
                      fontWeight: '800',
                      color: colors.muted,
                    }}
                  >
                    Формула на доске
                  </Text>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setMathBlockActionsBlock(null);
                      setMathBlockEditModal(bl);
                    }}
                  >
                    <Ionicons name="create-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Редактировать</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => duplicateMathBlockFromMenu(bl)}
                  >
                    <Ionicons name="copy-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Дублировать</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setMathBlockActionsBlock(null);
                      setPickBoardForMove({ kind: 'math', block: bl });
                    }}
                  >
                    <Ionicons name="arrow-forward-circle-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      Переместить на другую доску
                    </Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => toggleMathBlockPinned(bl.id, !(bl.pinned === true))}
                  >
                    <Ionicons name={bl.pinned === true ? 'pin-outline' : 'pin'} size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      {bl.pinned === true ? 'Открепить с доски' : 'Закрепить на доске'}
                    </Text>
                  </Pressable>
                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginVertical: 4 }} />
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => confirmRemoveMathBlock(bl.id)}
                  >
                    <Ionicons name="trash-outline" size={22} color="#c62828" />
                    <Text style={{ color: '#c62828', fontSize: 16, fontWeight: '600' }}>Удалить</Text>
                  </Pressable>
                  <Pressable
                    style={{ paddingVertical: 14, alignItems: 'center' }}
                    onPress={() => setMathBlockActionsBlock(null)}
                  >
                    <Text style={{ color: colors.muted, fontWeight: '700' }}>Отмена</Text>
                  </Pressable>
                </>
              );
            })()}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={boardTableActionsBlock != null}
        transparent
        animationType="fade"
        onRequestClose={() => setBoardTableActionsBlock(null)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'flex-end' }}
          onPress={() => setBoardTableActionsBlock(null)}
        >
          <Pressable
            style={{
              marginHorizontal: 12,
              marginBottom: 24,
              borderRadius: 16,
              backgroundColor: modalSurface(colors.card),
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              overflow: 'hidden',
            }}
            onPress={(e) => e.stopPropagation()}
          >
            {(() => {
              const bl =
                boardTableActionsBlock != null
                  ? boardTables.find((x) => x.id === boardTableActionsBlock.id) ?? boardTableActionsBlock
                  : null;
              if (!bl) return null;
              return (
                <>
                  <Text
                    style={{
                      paddingHorizontal: 18,
                      paddingTop: 16,
                      paddingBottom: 8,
                      fontSize: 13,
                      fontWeight: '800',
                      color: colors.muted,
                    }}
                  >
                    Таблица на доске
                  </Text>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setBoardTableActionsBlock(null);
                      setTableBlockEditModal(bl);
                    }}
                  >
                    <Ionicons name="create-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Редактировать</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => duplicateBoardTableBlockFromMenu(bl)}
                  >
                    <Ionicons name="copy-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Дублировать</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => {
                      setBoardTableActionsBlock(null);
                      setPickBoardForMove({ kind: 'table', block: bl });
                    }}
                  >
                    <Ionicons name="arrow-forward-circle-outline" size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      Переместить на другую доску
                    </Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => toggleBoardTableBlockPinned(bl.id, !(bl.pinned === true))}
                  >
                    <Ionicons name={bl.pinned === true ? 'pin-outline' : 'pin'} size={22} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                      {bl.pinned === true ? 'Открепить с доски' : 'Закрепить на доске'}
                    </Text>
                  </Pressable>
                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginVertical: 4 }} />
                  <Pressable
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 18,
                    }}
                    onPress={() => confirmRemoveBoardTableBlock(bl.id)}
                  >
                    <Ionicons name="trash-outline" size={22} color="#c62828" />
                    <Text style={{ color: '#c62828', fontSize: 16, fontWeight: '600' }}>Удалить</Text>
                  </Pressable>
                  <Pressable
                    style={{ paddingVertical: 14, alignItems: 'center' }}
                    onPress={() => setBoardTableActionsBlock(null)}
                  >
                    <Text style={{ color: colors.muted, fontWeight: '700' }}>Отмена</Text>
                  </Pressable>
                </>
              );
            })()}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={mathBlockEditModal != null}
        transparent
        animationType="fade"
        onRequestClose={() => setMathBlockEditModal(null)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center', padding: 16 }}
          onPress={() => setMathBlockEditModal(null)}
        >
          <Pressable
            style={[
              styles.modalCard,
              {
                maxHeight: '88%',
                width: '100%',
                maxWidth: 440,
                alignSelf: 'center',
                paddingBottom: 18,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            {(() => {
              const bl =
                mathBlockEditModal != null
                  ? mathBlocks.find((x) => x.id === mathBlockEditModal.id) ?? mathBlockEditModal
                  : null;
              if (!bl) return null;
              return (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>Редактировать формулу</Text>
                    <Pressable onPress={() => setMathBlockEditModal(null)} hitSlop={10}>
                      <Ionicons name="close" size={26} color={colors.muted} />
                    </Pressable>
                  </View>
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator
                    style={{ maxHeight: 520 }}
                  >
                    <JournalStickyEmbed
                      embed={{ kind: 'probability', probability: bl.snapshot }}
                      width={Math.min(400, winW - 48)}
                      expanded
                      colors={{
                        text: colors.text,
                        muted: colors.muted,
                        border: colors.border,
                        blue: colors.blue,
                        green: colors.green,
                        red: colors.red,
                      }}
                      editable
                      onProbabilityPresetChange={(presetId) => {
                        const def = getProbabilityPreset(presetId);
                        if (!def) return;
                        updateMathBlockSnapshot(bl.id, { presetId: def.id, fields: { ...def.defaultFields } });
                      }}
                      onProbabilityFieldChange={(key, value) => {
                        updateMathBlockSnapshot(bl.id, {
                          ...bl.snapshot,
                          fields: { ...bl.snapshot.fields, [key]: value },
                        });
                      }}
                    />
                  </ScrollView>
                </>
              );
            })()}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={tableBlockEditModal != null}
        transparent
        animationType="fade"
        onRequestClose={() => setTableBlockEditModal(null)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center', padding: 16 }}
          onPress={() => setTableBlockEditModal(null)}
        >
          <Pressable
            style={[
              styles.modalCard,
              {
                maxHeight: '90%',
                width: '100%',
                maxWidth: 460,
                alignSelf: 'center',
                paddingBottom: 18,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            {(() => {
              const bl =
                tableBlockEditModal != null
                  ? boardTables.find((x) => x.id === tableBlockEditModal.id) ?? tableBlockEditModal
                  : null;
              if (!bl) return null;
              return (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>Редактировать таблицу</Text>
                    <Pressable onPress={() => setTableBlockEditModal(null)} hitSlop={10}>
                      <Ionicons name="close" size={26} color={colors.muted} />
                    </Pressable>
                  </View>
                  <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 10, lineHeight: 17 }}>
                    Строка 1 — заголовки (A1, B1…). Данные с A2. Пример: =SUM(A2:A10), =B2*C2.
                  </Text>
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator
                    style={{ maxHeight: 560 }}
                  >
                    <JournalStickyEmbed
                      embed={{ kind: 'table', table: bl.table }}
                      width={Math.min(420, winW - 48)}
                      expanded
                      colors={{
                        text: colors.text,
                        muted: colors.muted,
                        border: colors.border,
                        blue: colors.blue,
                        green: colors.green,
                        red: colors.red,
                      }}
                      editable
                      tableFormulaMode
                      onTableHeaderChange={(col, text) => {
                        updateBoardTableBlockTable(bl.id, patchTableHeader(bl.table, col, text));
                      }}
                      onTableCellChange={(row, col, text) => {
                        updateBoardTableBlockTable(bl.id, patchTableCell(bl.table, row, col, text));
                      }}
                      onTableReplace={(table) => updateBoardTableBlockTable(bl.id, table)}
                      tableMaxDim={BOARD_TABLE_MAX_DIM}
                    />
                  </ScrollView>
                </>
              );
            })()}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={pickBoardForMove != null}
        transparent
        animationType="fade"
        onRequestClose={() => setPickBoardForMove(null)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center', padding: 20 }}
          onPress={() => setPickBoardForMove(null)}
        >
          <Pressable
            style={[styles.modalCard, { maxHeight: '78%', width: '100%', maxWidth: 400, alignSelf: 'center' }]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>Выберите доску</Text>
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 14, lineHeight: 18 }}>
              {pickBoardForMove?.kind === 'card'
                ? 'Стикер (график, таблица, фото внутри) переносится на выбранную вкладку. Связи с другими стикерами на этой доске будут сняты.'
                : pickBoardForMove?.kind === 'math'
                  ? 'Блок формул будет перенесён на выбранную вкладку.'
                  : pickBoardForMove?.kind === 'table'
                    ? 'Таблица на доске будет перенесена на выбранную вкладку.'
                    : pickBoardForMove?.kind === 'widget'
                      ? 'Виджет будет перенесён на выбранную вкладку.'
                      : 'График будет перенесён на выбранную вкладку.'}
            </Text>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 360 }}
            >
              {boards.filter((b) => b.id !== activeBoardId).length === 0 ? (
                <Text style={{ fontSize: 14, color: colors.muted, lineHeight: 20 }}>
                  Нет других досок. Создайте вкладку кнопкой «+» на панели досок.
                </Text>
              ) : (
                boards
                  .filter((b) => b.id !== activeBoardId)
                  .map((b) => (
                    <Pressable
                      key={b.id}
                      onPress={() => {
                        if (!pickBoardForMove) return;
                        if (pickBoardForMove.kind === 'card') {
                          moveCardToBoard(pickBoardForMove.card.id, b.id);
                        } else if (pickBoardForMove.kind === 'xy') {
                          moveXyChartToBoard(pickBoardForMove.chart.id, b.id);
                        } else if (pickBoardForMove.kind === 'math') {
                          moveMathBlockToBoard(pickBoardForMove.block.id, b.id);
                        } else if (pickBoardForMove.kind === 'table') {
                          moveBoardTableBlockToBoard(pickBoardForMove.block.id, b.id);
                        } else {
                          moveBoardWidgetToBoard(pickBoardForMove.widgetId, b.id);
                        }
                      }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingVertical: 14,
                        paddingHorizontal: 14,
                        borderRadius: 12,
                        marginBottom: 8,
                        backgroundColor: colors.surfaceMuted,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: colors.border,
                      }}
                    >
                      <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={2}>
                        {b.title.trim() || 'Доска'}
                      </Text>
                      <Text style={{ fontSize: 12, color: colors.muted, marginLeft: 8 }}>
                        {boardCanvasObjectCount(b)} объектов
                      </Text>
                    </Pressable>
                  ))
              )}
            </ScrollView>
            <Pressable
              style={{
                marginTop: 14,
                paddingVertical: 12,
                alignItems: 'center',
                borderRadius: 12,
                backgroundColor: colors.surfaceMuted,
              }}
              onPress={() => setPickBoardForMove(null)}
            >
              <Text style={{ fontWeight: '700', color: colors.muted }}>Отмена</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={noteCategoryPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setNoteCategoryPickerOpen(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setNoteCategoryPickerOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 8 }}>
              Категория заметок
            </Text>
            <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
              {[
                { id: 'all', title: 'Все' },
                ...noteCategories.map((c) => ({ id: c.id, title: c.title })),
              ].map((cat) => {
                const active = selectedNoteCategoryId === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => {
                      setSelectedNoteCategoryId(cat.id);
                      setNoteCategoryPickerOpen(false);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      paddingVertical: 12,
                      paddingHorizontal: 12,
                      borderRadius: 12,
                      backgroundColor: active ? `${colors.blue}1c` : colors.surfaceMuted,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: active ? colors.blue : colors.border,
                      marginBottom: 8,
                    }}
                  >
                    <Ionicons
                      name={cat.id === 'all' ? 'albums-outline' : 'folder-open-outline'}
                      size={18}
                      color={active ? colors.blue : colors.muted}
                    />
                    <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: colors.text }}>
                      {cat.title}
                    </Text>
                    {active ? <Ionicons name="checkmark" size={18} color={colors.blue} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={noteCategoryManageOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setNoteCategoryManageOpen(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setNoteCategoryManageOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 8 }}>
              Категории
            </Text>
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 12, lineHeight: 18 }}>
              Переименуйте или удалите категории. Заметки с удалённой категорией останутся без метки.
            </Text>
            <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
              {noteCategories.length === 0 ? (
                <Text style={{ color: colors.muted, paddingVertical: 12, textAlign: 'center' }}>
                  Категорий пока нет — создайте через «Создать → Категория».
                </Text>
              ) : (
                noteCategories.map((c) => (
                  <View
                    key={c.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingVertical: 10,
                      paddingHorizontal: 10,
                      borderRadius: 12,
                      backgroundColor: colors.surfaceMuted,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.border,
                      marginBottom: 8,
                    }}
                  >
                    <Ionicons name="folder-open-outline" size={20} color={colors.blue} />
                    <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: colors.text }} numberOfLines={2}>
                      {c.title}
                    </Text>
                    <Pressable
                      onPress={() =>
                        setNoteCategoryEdit({ id: c.id, titleDraft: c.title })
                      }
                      hitSlop={10}
                      accessibilityLabel="Переименовать категорию"
                    >
                      <Ionicons name="create-outline" size={24} color={colors.blue} />
                    </Pressable>
                    <Pressable
                      onPress={() => deleteNoteCategoryById(c.id)}
                      hitSlop={10}
                      accessibilityLabel="Удалить категорию"
                    >
                      <Ionicons name="trash-outline" size={24} color="#c62828" />
                    </Pressable>
                  </View>
                ))
              )}
            </ScrollView>
            <Pressable
              style={{
                marginTop: 14,
                paddingVertical: 12,
                alignItems: 'center',
                borderRadius: 12,
                backgroundColor: colors.surfaceMuted,
              }}
              onPress={() => setNoteCategoryManageOpen(false)}
            >
              <Text style={{ fontWeight: '700', color: colors.muted }}>Закрыть</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={noteCategoryEdit != null}
        transparent
        animationType="fade"
        onRequestClose={() => setNoteCategoryEdit(null)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setNoteCategoryEdit(null)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 8 }}>
              Название категории
            </Text>
            <TextInput
              value={noteCategoryEdit?.titleDraft ?? ''}
              onChangeText={(t) =>
                setNoteCategoryEdit((prev) => (prev ? { ...prev, titleDraft: t } : prev))
              }
              placeholder="Категория"
              placeholderTextColor={colors.muted}
              autoFocus
              style={{
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 12,
                color: colors.text,
                backgroundColor: colors.surfaceMuted,
                fontSize: 16,
                marginBottom: 14,
              }}
            />
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <Pressable
                onPress={() => setNoteCategoryEdit(null)}
                style={{ paddingVertical: 12, paddingHorizontal: 16 }}
              >
                <Text style={{ fontWeight: '700', color: colors.muted }}>Отмена</Text>
              </Pressable>
              <Pressable
                onPress={applyNoteCategoryRename}
                style={{
                  paddingVertical: 12,
                  paddingHorizontal: 18,
                  borderRadius: 12,
                  backgroundColor: colors.blue,
                }}
              >
                <Text style={{ fontWeight: '800', color: '#fff' }}>Сохранить</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={noteListFolderRename != null}
        transparent
        animationType="fade"
        onRequestClose={() => setNoteListFolderRename(null)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setNoteListFolderRename(null)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 8 }}>
              Название папки
            </Text>
            <TextInput
              value={noteListFolderRename?.titleDraft ?? ''}
              onChangeText={(t) =>
                setNoteListFolderRename((prev) => (prev ? { ...prev, titleDraft: t } : prev))
              }
              placeholder="Папка"
              placeholderTextColor={colors.muted}
              autoFocus
              style={{
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 12,
                color: colors.text,
                backgroundColor: colors.surfaceMuted,
                fontSize: 16,
                marginBottom: 14,
              }}
            />
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <Pressable
                onPress={() => setNoteListFolderRename(null)}
                style={{ paddingVertical: 12, paddingHorizontal: 16 }}
              >
                <Text style={{ fontWeight: '700', color: colors.muted }}>Отмена</Text>
              </Pressable>
              <Pressable
                onPress={applyNoteListFolderRename}
                style={{
                  paddingVertical: 12,
                  paddingHorizontal: 18,
                  borderRadius: 12,
                  backgroundColor: colors.blue,
                }}
              >
                <Text style={{ fontWeight: '800', color: '#fff' }}>Сохранить</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={noteCreateKindModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setNoteCreateKindModalOpen(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setNoteCreateKindModalOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 8 }}>
              Создать
            </Text>
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 14 }}>
              Что вы хотите создать?
            </Text>
            <Pressable
              onPress={() => {
                const categoryId =
                  selectedNoteCategoryId !== 'all' &&
                  noteCategories.some((c) => c.id === selectedNoteCategoryId)
                    ? selectedNoteCategoryId
                    : undefined;
                setNoteCreateKindModalOpen(false);
                addNoteText(categoryId);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 12,
                paddingHorizontal: 12,
                borderRadius: 12,
                backgroundColor: colors.surfaceMuted,
                marginBottom: 10,
              }}
            >
              <Ionicons name="document-text-outline" size={22} color={colors.blue} />
              <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>Заметка</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setNoteCreateKindModalOpen(false);
                setNoteCreateCategoryModalOpen(true);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 12,
                paddingHorizontal: 12,
                borderRadius: 12,
                backgroundColor: colors.surfaceMuted,
              }}
            >
              <Ionicons name="folder-open-outline" size={22} color={colors.blue} />
              <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>Категория</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={noteCreateCategoryModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setNoteCreateCategoryModalOpen(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setNoteCreateCategoryModalOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 8 }}>
              Новая категория
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Название категории"
              placeholderTextColor={colors.muted}
              value={newNoteCategoryTitle}
              onChangeText={setNewNoteCategoryTitle}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                style={{ flex: 1, backgroundColor: colors.surfaceMuted, padding: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={() => setNoteCreateCategoryModalOpen(false)}
              >
                <Text style={{ fontWeight: '700', color: colors.text }}>Отмена</Text>
              </Pressable>
              <Pressable
                style={{
                  flex: 1,
                  backgroundColor: newNoteCategoryTitle.trim() ? colors.blue : colors.surfaceElevated,
                  padding: 14,
                  borderRadius: 12,
                  alignItems: 'center',
                  opacity: newNoteCategoryTitle.trim() ? 1 : 0.5,
                }}
                onPress={createNoteCategory}
                disabled={!newNoteCategoryTitle.trim()}
              >
                <Text style={{ fontWeight: '800', color: '#fff' }}>Создать</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={noteDetailModal != null} transparent animationType="fade" onRequestClose={() => setNoteDetailModal(null)}>
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setNoteDetailModal(null)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {noteDetailModal ? (
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <View style={{ width: 4, height: 28, borderRadius: 4, backgroundColor: noteDetailModal.color, marginBottom: 12 }} />
                <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text, marginBottom: 10 }}>
                  {noteDetailModal.title.trim() || 'Без названия'}
                </Text>
                {noteDetailModal.instrument ? (
                  <Text
                    style={{ fontSize: 13, fontWeight: '800', color: colors.blue, marginBottom: 12 }}
                    numberOfLines={2}
                  >
                    {(noteDetailModal.instrument.displaySymbol ?? noteDetailModal.instrument.symbol).toUpperCase()} ·{' '}
                    {noteDetailModal.instrument.market}
                  </Text>
                ) : null}
                {noteDetailModal.reminderAt ? (
                  <Text style={{ fontSize: 13, color: colors.blue, fontWeight: '700', marginBottom: 10 }}>
                    Напоминание: {formatNoteReminderLine(noteDetailModal)}
                  </Text>
                ) : null}
                <Text style={{ fontSize: 15, lineHeight: 22, color: colors.text }}>
                  {noteBodyDisplayText(noteDetailModal)}
                </Text>
                {noteDetailModal.stickyEmbed ? (
                  <View style={{ marginTop: 16 }}>
                    <JournalStickyEmbed
                      embed={noteDetailModal.stickyEmbed}
                      width={Math.min(380, winW - 56)}
                      expanded
                      colors={colors}
                    />
                  </View>
                ) : null}
                <Pressable
                  onPress={() => setNoteDetailModal(null)}
                  style={{
                    marginTop: 20,
                    backgroundColor: colors.surfaceMuted,
                    paddingVertical: 14,
                    borderRadius: 12,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ fontWeight: '800', color: colors.text }}>Закрыть</Text>
                </Pressable>
              </ScrollView>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={noteQuickMenu != null} transparent animationType="fade" onRequestClose={() => setNoteQuickMenu(null)}>
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'flex-start' }}
          onPress={() => setNoteQuickMenu(null)}
        >
          <Pressable
            style={{ paddingTop: insets.top + 12, paddingHorizontal: tokens.space.md }}
            pointerEvents="box-none"
            onPress={(e) => e.stopPropagation()}
          >
            <View
              style={{
                borderRadius: tokens.radii.lg,
                backgroundColor: modalSurface(colors.card),
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
                overflow: 'hidden',
              }}
            >
              <Pressable
                onPress={() => {
                  setNoteQuickMenu(null);
                  openCreateNotePicker();
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 16 }}
                android_ripple={{ color: `${colors.blue}18` }}
              >
                <Ionicons name="document-text-outline" size={24} color={colors.blue} />
                <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: colors.text }}>Создать</Text>
              </Pressable>
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 54 }} />
              <Pressable
                onPress={() => {
                  const n = noteQuickMenu;
                  setNoteQuickMenu(null);
                  if (n) setNoteModal(n);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 16 }}
                android_ripple={{ color: `${colors.blue}18` }}
              >
                <Ionicons name="create-outline" size={24} color={colors.blue} />
                <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: colors.text }}>Редактировать</Text>
              </Pressable>
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 54 }} />
              <Pressable
                onPress={() => {
                  const n = noteQuickMenu;
                  setNoteQuickMenu(null);
                  if (n) toggleNotePinned(n.id);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 16 }}
                android_ripple={{ color: `${colors.blue}18` }}
              >
                <Ionicons
                  name={noteQuickMenu?.pinned ? 'pin' : 'pin-outline'}
                  size={24}
                  color={noteQuickMenu?.pinned ? colors.blue : colors.muted}
                />
                <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: colors.text }}>
                  {noteQuickMenu?.pinned ? 'Открепить' : 'Закрепить'}
                </Text>
              </Pressable>
              {noteQuickMenu && noteListFolders.length > 0 ? (
                <>
                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 54 }} />
                  <Pressable
                    onPress={() => setNoteQuickSubModal('folder')}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 16 }}
                    android_ripple={{ color: `${colors.blue}18` }}
                  >
                    <Ionicons name="folder-open-outline" size={24} color={colors.blue} />
                    <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: colors.text }}>В папку</Text>
                    <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                  </Pressable>
                </>
              ) : null}
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 54 }} />
              <Pressable
                onPress={() => setNoteQuickSubModal('board')}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 16 }}
                android_ripple={{ color: `${colors.blue}18` }}
              >
                <Ionicons name="clipboard-outline" size={24} color={colors.muted} />
                <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: colors.text }}>На доску</Text>
                <Ionicons name="chevron-forward" size={20} color={colors.muted} />
              </Pressable>
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 54 }} />
              <Pressable
                onPress={() => {
                  const n = noteQuickMenu;
                  setNoteQuickMenu(null);
                  if (n) duplicateNoteFromMenu(n);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 16 }}
                android_ripple={{ color: `${colors.blue}18` }}
              >
                <Ionicons name="copy-outline" size={24} color={colors.blue} />
                <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: colors.text }}>Дублировать</Text>
              </Pressable>
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 54 }} />
              <Pressable
                onPress={() => {
                  const n = noteQuickMenu;
                  setNoteQuickMenu(null);
                  if (n) confirmDeleteNote(n.id);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 16 }}
                android_ripple={{ color: '#c6282822' }}
              >
                <Ionicons name="trash-outline" size={24} color="#c62828" />
                <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: '#c62828' }}>Удалить</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={noteQuickMenu != null && noteQuickSubModal != null}
        transparent
        animationType="fade"
        onRequestClose={() => setNoteQuickSubModal(null)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setNoteQuickSubModal(null)}
        >
          <Pressable style={[styles.modalCard, { maxHeight: '82%' }]} onPress={(e) => e.stopPropagation()}>
            {noteQuickSubModal === 'folder' && noteQuickMenu ? (() => {
              const qNote = noteQuickMenu;
              const parentFolderId = noteParentFolderIdsFromLayout(noteListLayout).get(qNote.id) ?? null;
              const folderOrderIds = noteListLayout.filter((e) => e.type === 'folder').map((e) => e.id);
              const foldersOrdered = folderOrderIds
                .map((id) => noteListFolders.find((f) => f.id === id))
                .filter((f): f is JournalNoteListFolder => f != null);
              return (
                <>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>
                    В папку
                  </Text>
                  <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 14, lineHeight: 18 }}>
                    Выберите папку в списке заметок. Текущее место:{' '}
                    {parentFolderId == null
                      ? 'корень'
                      : noteListFolders.find((f) => f.id === parentFolderId)?.title ?? 'папка'}
                    .
                  </Text>
                  <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
                    <View style={{ gap: 8 }}>
                      {foldersOrdered.map((f) => {
                        const on = parentFolderId === f.id;
                        return (
                          <Pressable
                            key={f.id}
                            onPress={() => {
                              if (!on) moveNoteIntoNoteListFolderRow(f.id, qNote.id);
                              setNoteQuickSubModal(null);
                            }}
                            style={{
                              paddingVertical: 14,
                              paddingHorizontal: 12,
                              borderRadius: 12,
                              backgroundColor: on ? `${colors.blue}18` : colors.surfaceMuted,
                              borderWidth: StyleSheet.hairlineWidth,
                              borderColor: on ? colors.blue : colors.border,
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 15,
                                fontWeight: '700',
                                color: on ? colors.blue : colors.text,
                                flex: 1,
                              }}
                              numberOfLines={2}
                            >
                              {f.title}
                            </Text>
                            {on ? <Ionicons name="checkmark-circle" size={22} color={colors.blue} /> : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  </ScrollView>
                  {parentFolderId != null ? (
                    <Pressable
                      onPress={() => {
                        moveNoteOutOfNoteListFolderRow(parentFolderId, qNote.id);
                        setNoteQuickSubModal(null);
                      }}
                      style={{ marginTop: 14, paddingVertical: 12 }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '700', color: colors.muted }}>
                        Убрать из папки (в корень)
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    style={{
                      marginTop: 12,
                      paddingVertical: 14,
                      borderRadius: 12,
                      backgroundColor: colors.surfaceMuted,
                      alignItems: 'center',
                    }}
                    onPress={() => setNoteQuickSubModal(null)}
                  >
                    <Text style={{ fontWeight: '800', color: colors.text }}>Закрыть</Text>
                  </Pressable>
                </>
              );
            })() : null}
            {noteQuickSubModal === 'board' && noteQuickMenu ? (
              <>
                <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>
                  На доску
                </Text>
                <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 14, lineHeight: 18 }}>
                  Заметка станет стикером на выбранной доске; при необходимости эта доска станет активной.
                </Text>
                <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 400 }} showsVerticalScrollIndicator={false}>
                  <View style={{ gap: 8 }}>
                    {boards.map((b) => {
                      const active = b.id === activeBoardId;
                      const cnt = boardCanvasObjectCount(b);
                      return (
                        <Pressable
                          key={b.id}
                          onPress={() => {
                            const n = noteQuickMenu;
                            setNoteQuickSubModal(null);
                            setNoteQuickMenu(null);
                            if (n) void sendNoteToBoard(n, b.id);
                          }}
                          style={{
                            paddingVertical: 14,
                            paddingHorizontal: 12,
                            borderRadius: 12,
                            backgroundColor: active ? `${colors.blue}12` : colors.surfaceMuted,
                            borderWidth: StyleSheet.hairlineWidth,
                            borderColor: active ? colors.blue : colors.border,
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 15,
                              fontWeight: '700',
                              color: colors.text,
                              flex: 1,
                            }}
                            numberOfLines={2}
                          >
                            {b.title}
                          </Text>
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: '800',
                              color: active ? colors.blue : colors.muted,
                              fontVariant: ['tabular-nums'],
                            }}
                          >
                            {cnt}
                          </Text>
                          {active ? <Ionicons name="checkmark-circle" size={22} color={colors.blue} /> : null}
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
                <Pressable
                  style={{
                    marginTop: 14,
                    paddingVertical: 14,
                    borderRadius: 12,
                    backgroundColor: colors.surfaceMuted,
                    alignItems: 'center',
                  }}
                  onPress={() => setNoteQuickSubModal(null)}
                >
                  <Text style={{ fontWeight: '800', color: colors.text }}>Закрыть</Text>
                </Pressable>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={noteModal != null} transparent animationType="fade" onRequestClose={() => setNoteModal(null)}>
        <View style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setNoteModal(null)}
            accessibilityRole="button"
            accessibilityLabel="Закрыть"
          />
          <View
            style={[styles.modalCard, { maxHeight: '92%', alignSelf: 'center', width: '100%', zIndex: 1 }]}
            collapsable={false}
          >
            {noteModal ? (
              <GHScrollView
                ref={noteModalScrollRef}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
                bounces
                style={{ maxHeight: '100%' }}
                contentContainerStyle={{ flexGrow: 0, paddingBottom: 8 }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 14,
                    gap: 8,
                  }}
                >
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, flex: 1 }} numberOfLines={1}>
                    Заметка
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Pressable
                      onPress={() => {
                        const nm = noteModal;
                        const reminderPayload = buildReminderPayload(noteReminderDraft);
                        if (noteReminderDraft.enabled && !reminderPayload) {
                          Alert.alert(
                            'Напоминание',
                            'Укажите дату и время в будущем для режима «один раз» или выберите дни недели для «по дням».'
                          );
                          return;
                        }
                        const mode = nm.contentMode ?? 'text';
                        let draft: JournalNote = { ...nm };
                        if (mode === 'text') {
                          draft = {
                            ...draft,
                            body: draft.body.trim(),
                            contentMode: undefined,
                            lines: undefined,
                          };
                        } else {
                          draft = {
                            ...draft,
                            body: '',
                            contentMode: mode,
                            lines: (draft.lines ?? []).map((l) => ({
                              id: l.id,
                              text: l.text.trimEnd(),
                              ...(mode === 'tasks' ? { done: l.done === true } : {}),
                            })),
                          };
                        }
                        saveNote(draft, reminderPayload);
                      }}
                      hitSlop={12}
                      accessibilityRole="button"
                      accessibilityLabel="Сохранить"
                      style={{ padding: 6 }}
                    >
                      <Ionicons name="save-outline" size={26} color={colors.blue} />
                    </Pressable>
                    <Pressable
                      onPress={() => setNoteModal(null)}
                      hitSlop={12}
                      accessibilityRole="button"
                      accessibilityLabel="Закрыть"
                      style={{ padding: 6 }}
                    >
                      <Ionicons name="close" size={28} color={colors.muted} />
                    </Pressable>
                  </View>
                </View>
                {(() => {
                  const noteInstrumentEmbed =
                    noteModal.stickyEmbed?.kind === 'chart' || noteModal.stickyEmbed?.kind === 'orderbook';
                  return (
                    <>
                      <View style={{ marginBottom: 12 }}>
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '800',
                            color: colors.muted,
                            letterSpacing: 0.8,
                            textTransform: 'uppercase',
                            marginBottom: 8,
                          }}
                        >
                          Категория
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                            <Pressable
                              onPress={() => setNoteModal((prev) => (prev ? { ...prev, categoryId: undefined } : prev))}
                              style={{
                                paddingHorizontal: 12,
                                paddingVertical: 7,
                                borderRadius: 999,
                                backgroundColor: !noteModal.categoryId ? `${colors.blue}22` : colors.surfaceMuted,
                                borderWidth: StyleSheet.hairlineWidth,
                                borderColor: !noteModal.categoryId ? colors.blue : colors.border,
                              }}
                            >
                              <Text style={{ fontSize: 13, fontWeight: '700', color: !noteModal.categoryId ? colors.blue : colors.text }}>
                                Без категории
                              </Text>
                            </Pressable>
                            {noteCategories.map((cat) => {
                              const active = noteModal.categoryId === cat.id;
                              return (
                                <Pressable
                                  key={cat.id}
                                  onPress={() => setNoteModal((prev) => (prev ? { ...prev, categoryId: cat.id } : prev))}
                                  style={{
                                    paddingHorizontal: 12,
                                    paddingVertical: 7,
                                    borderRadius: 999,
                                    backgroundColor: active ? `${colors.blue}22` : colors.surfaceMuted,
                                    borderWidth: StyleSheet.hairlineWidth,
                                    borderColor: active ? colors.blue : colors.border,
                                  }}
                                >
                                  <Text style={{ fontSize: 13, fontWeight: '700', color: active ? colors.blue : colors.text }}>
                                    {cat.title}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        </ScrollView>
                      </View>
                      {noteListFolders.length > 0 ? (() => {
                        const parentFolderId = noteParentFolderIdsFromLayout(noteListLayout).get(noteModal.id) ?? null;
                        const folderOrderIds = noteListLayout
                          .filter((e) => e.type === 'folder')
                          .map((e) => e.id);
                        const foldersOrdered = folderOrderIds
                          .map((id) => noteListFolders.find((f) => f.id === id))
                          .filter((f): f is JournalNoteListFolder => f != null);
                        const quick = foldersOrdered.slice(0, 4);
                        const more = foldersOrdered.slice(4);
                        const currentTitle =
                          parentFolderId == null
                            ? 'В корне списка'
                            : noteListFolders.find((f) => f.id === parentFolderId)?.title ?? 'Папка';
                        return (
                          <View style={{ marginBottom: 14 }}>
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: '800',
                                color: colors.muted,
                                letterSpacing: 0.8,
                                textTransform: 'uppercase',
                                marginBottom: 8,
                              }}
                            >
                              Папка в списке
                            </Text>
                            <Text style={{ fontSize: 13, color: colors.text, marginBottom: 10, fontWeight: '600' }}>
                              Сейчас: {currentTitle}
                            </Text>
                            {noteModalFolderListExpanded ? (
                              <>
                                <Pressable
                                  onPress={() => setNoteModalFolderListExpanded(false)}
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 6,
                                    marginBottom: 10,
                                    paddingVertical: 8,
                                  }}
                                >
                                  <Ionicons name="chevron-back" size={20} color={colors.blue} />
                                  <Text style={{ fontSize: 14, fontWeight: '800', color: colors.blue }}>
                                    Быстрый выбор
                                  </Text>
                                </Pressable>
                                <View style={{ gap: 6 }}>
                                  {foldersOrdered.map((f) => {
                                    const on = parentFolderId === f.id;
                                    return (
                                      <Pressable
                                        key={f.id}
                                        onPress={() => {
                                          if (!on) moveNoteIntoNoteListFolderRow(f.id, noteModal.id);
                                          setNoteModalFolderListExpanded(false);
                                        }}
                                        style={{
                                          paddingVertical: 12,
                                          paddingHorizontal: 14,
                                          borderRadius: 12,
                                          backgroundColor: on ? `${colors.blue}18` : colors.surfaceMuted,
                                          borderWidth: StyleSheet.hairlineWidth,
                                          borderColor: on ? colors.blue : colors.border,
                                        }}
                                      >
                                        <Text
                                          style={{
                                            fontSize: 15,
                                            fontWeight: '700',
                                            color: on ? colors.blue : colors.text,
                                          }}
                                          numberOfLines={1}
                                        >
                                          {f.title}
                                        </Text>
                                      </Pressable>
                                    );
                                  })}
                                </View>
                              </>
                            ) : (
                              <>
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                                  {quick.map((f) => {
                                    const on = parentFolderId === f.id;
                                    return (
                                      <Pressable
                                        key={f.id}
                                        onPress={() => {
                                          if (!on) moveNoteIntoNoteListFolderRow(f.id, noteModal.id);
                                        }}
                                        style={{
                                          paddingHorizontal: 12,
                                          paddingVertical: 8,
                                          borderRadius: 12,
                                          backgroundColor: on ? `${colors.blue}22` : colors.surfaceMuted,
                                          borderWidth: StyleSheet.hairlineWidth,
                                          borderColor: on ? colors.blue : colors.border,
                                          maxWidth: '48%',
                                        }}
                                      >
                                        <Text
                                          style={{
                                            fontSize: 13,
                                            fontWeight: '700',
                                            color: on ? colors.blue : colors.text,
                                          }}
                                          numberOfLines={1}
                                        >
                                          {f.title}
                                        </Text>
                                      </Pressable>
                                    );
                                  })}
                                </View>
                                {more.length > 0 ? (
                                  <Pressable
                                    onPress={() => setNoteModalFolderListExpanded(true)}
                                    style={{
                                      marginTop: 10,
                                      paddingVertical: 12,
                                      paddingHorizontal: 14,
                                      borderRadius: 12,
                                      borderWidth: StyleSheet.hairlineWidth,
                                      borderStyle: 'dashed',
                                      borderColor: colors.blue,
                                      backgroundColor: `${colors.blue}0c`,
                                      alignItems: 'center',
                                    }}
                                  >
                                    <Text style={{ fontSize: 14, fontWeight: '800', color: colors.blue }}>
                                      Все папки ({foldersOrdered.length})…
                                    </Text>
                                  </Pressable>
                                ) : null}
                              </>
                            )}
                            {parentFolderId != null ? (
                              <Pressable
                                onPress={() => moveNoteOutOfNoteListFolderRow(parentFolderId, noteModal.id)}
                                style={{ marginTop: 12, paddingVertical: 10 }}
                              >
                                <Text style={{ fontSize: 14, fontWeight: '700', color: colors.muted }}>
                                  Убрать из папки (в корень)
                                </Text>
                              </Pressable>
                            ) : null}
                          </View>
                        );
                      })() : null}
                      {!noteInstrumentEmbed ? (
                        <View style={{ marginBottom: 14 }}>
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: '800',
                              color: colors.muted,
                              letterSpacing: 0.8,
                              textTransform: 'uppercase',
                              marginBottom: 8,
                            }}
                          >
                            Тип заметки
                          </Text>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                            {(
                              [
                                { mode: 'text' as const, iconOn: 'document-text' as const, iconOff: 'document-text-outline' as const },
                                { mode: 'numbered' as const, iconOn: 'list' as const, iconOff: 'list-outline' as const },
                                { mode: 'tasks' as const, iconOn: 'checkmark-circle' as const, iconOff: 'checkmark-circle-outline' as const },
                              ] as const
                            ).map(({ mode, iconOn, iconOff }) => {
                              const active = (noteModal.contentMode ?? 'text') === mode;
                              return (
                                <Pressable
                                  key={mode}
                                  onPress={() => setNoteContentModeForNote(mode)}
                                  android_ripple={{ color: `${colors.blue}33` }}
                                  style={{
                                    width: 44,
                                    height: 44,
                                    borderRadius: 12,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    backgroundColor: active ? colors.blue : colors.surfaceElevated,
                                    borderWidth: active ? 0 : StyleSheet.hairlineWidth,
                                    borderColor: colors.border,
                                  }}
                                >
                                  <Ionicons name={active ? iconOn : iconOff} size={22} color={active ? '#fff' : colors.muted} />
                                </Pressable>
                              );
                            })}
                          </View>
                          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8, lineHeight: 17 }}>
                            {STICKY_FORMAT_META[noteModal.contentMode ?? 'text'].essence}
                          </Text>
                        </View>
                      ) : null}
                      <Text style={styles.label}>Заголовок</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="Название"
                        placeholderTextColor={colors.muted}
                        value={noteModal.title}
                        onChangeText={(t) => setNoteModal((prev) => (prev ? { ...prev, title: t } : null))}
                      />
                      {noteInstrumentEmbed ? (
                        <>
                          <Text style={styles.label}>Текст</Text>
                          <TextInput
                            style={[styles.input, { minHeight: 120, textAlignVertical: 'top' }]}
                            multiline
                            placeholder="Ваш текст"
                            placeholderTextColor={colors.muted}
                            value={noteModal.body}
                            onChangeText={(t) => setNoteModal((prev) => (prev ? { ...prev, body: t } : null))}
                          />
                        </>
                      ) : (noteModal.contentMode ?? 'text') === 'text' ? (
                        <>
                          <Text style={styles.label}>Текст</Text>
                          <TextInput
                            style={[styles.input, { minHeight: 120, textAlignVertical: 'top' }]}
                            multiline
                            placeholder="Ваш текст"
                            placeholderTextColor={colors.muted}
                            value={noteModal.body}
                            onChangeText={(t) => setNoteModal((prev) => (prev ? { ...prev, body: t } : null))}
                          />
                        </>
                      ) : (
                        <>
                          <Text style={[styles.label, { marginTop: 4 }]}>
                            {noteModal.contentMode === 'numbered'
                              ? 'Пункты'
                              : 'Задачи'}
                          </Text>
                          {(noteModal.lines ?? []).map((line, index) => (
                            <View
                              key={line.id}
                              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}
                            >
                              {noteModal.contentMode === 'numbered' ? (
                                <Text style={{ width: 22, fontWeight: '800', color: colors.text, fontSize: 15 }}>
                                  {index + 1}.
                                </Text>
                              ) : (
                                <Pressable onPress={() => toggleNoteLineDoneModal(line.id)} hitSlop={8}>
                                  <Ionicons
                                    name={line.done ? 'checkbox' : 'square-outline'}
                                    size={24}
                                    color={line.done ? colors.blue : colors.muted}
                                  />
                                </Pressable>
                              )}
                              <TextInput
                                style={[styles.input, { flex: 1, marginBottom: 0, minHeight: 44 }]}
                                placeholder="Текст…"
                                placeholderTextColor={colors.muted}
                                value={line.text}
                                onChangeText={(t) => updateNoteLineTextModal(line.id, t)}
                                onSubmitEditing={() => addNoteLineModal(index)}
                                blurOnSubmit={false}
                                returnKeyType="next"
                              />
                              <Pressable onPress={() => removeNoteLineModal(line.id)} hitSlop={8}>
                                <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
                              </Pressable>
                            </View>
                          ))}
                          <Pressable
                            onPress={() => addNoteLineModal()}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                              paddingVertical: 10,
                              marginBottom: 8,
                            }}
                          >
                            <Ionicons name="add-circle-outline" size={22} color={colors.blue} />
                            <Text style={{ color: colors.blue, fontWeight: '700' }}>Добавить строку</Text>
                          </Pressable>
                        </>
                      )}
                      <JournalReminderScheduleBlock
                        draft={noteReminderDraft}
                        onChange={setNoteReminderDraft}
                        timeWheelBlocksScrollRef={noteModalScrollRef}
                        colors={{
                          text: colors.text,
                          muted: colors.muted,
                          border: colors.border,
                          blue: colors.blue,
                          surfaceMuted: colors.surfaceMuted,
                          surfaceElevated: colors.surfaceElevated,
                        }}
                      />
                      <Text style={[styles.label, { marginTop: 4 }]}>Вложение</Text>
                      {noteModal.stickyEmbed?.kind === 'table' && noteModal.stickyEmbed.table ? (
                        <View style={{ marginBottom: 12 }}>
                          <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 8, lineHeight: 18 }}>
                            Таблица до {NOTE_TABLE_MAX_DIM}×{NOTE_TABLE_MAX_DIM}
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                            <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 72 }}>Столбцов</Text>
                            <TextInput
                              style={[styles.input, { flex: 1, marginBottom: 0 }]}
                              keyboardType="number-pad"
                              value={String(noteModal.stickyEmbed.table.headers.length)}
                              onChangeText={(t) => {
                                const c = parseInt(t.replace(/\D/g, ''), 10);
                                if (!Number.isFinite(c)) return;
                                setNoteModal((prev) => {
                                  if (!prev?.stickyEmbed?.table) return prev;
                                  const nt = clampNoteTableDims(prev.stickyEmbed.table.rows.length, c);
                                  return {
                                    ...prev,
                                    stickyEmbed: {
                                      kind: 'table',
                                      table: resizeTableSnapshot(prev.stickyEmbed.table, nt.rows, nt.cols, NOTE_TABLE_MAX_DIM),
                                    },
                                  };
                                });
                              }}
                            />
                            <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 48 }}>Строк</Text>
                            <TextInput
                              style={[styles.input, { flex: 1, marginBottom: 0 }]}
                              keyboardType="number-pad"
                              value={String(noteModal.stickyEmbed.table.rows.length)}
                              onChangeText={(t) => {
                                const r = parseInt(t.replace(/\D/g, ''), 10);
                                if (!Number.isFinite(r)) return;
                                setNoteModal((prev) => {
                                  if (!prev?.stickyEmbed?.table) return prev;
                                  const nt = clampNoteTableDims(r, prev.stickyEmbed.table.headers.length);
                                  return {
                                    ...prev,
                                    stickyEmbed: {
                                      kind: 'table',
                                      table: resizeTableSnapshot(prev.stickyEmbed.table, nt.rows, nt.cols, NOTE_TABLE_MAX_DIM),
                                    },
                                  };
                                });
                              }}
                            />
                          </View>
                          <JournalStickyEmbed
                            embed={noteModal.stickyEmbed}
                            width={Math.min(360, winW - 80)}
                            expanded
                            colors={colors}
                            editable
                            tableFormulaMode
                            onTableHeaderChange={(col, text) =>
                              setNoteModal((prev) => {
                                if (!prev?.stickyEmbed?.table) return prev;
                                return {
                                  ...prev,
                                  stickyEmbed: {
                                    kind: 'table',
                                    table: patchTableHeader(prev.stickyEmbed.table, col, text),
                                  },
                                };
                              })
                            }
                            onTableCellChange={(row, col, text) =>
                              setNoteModal((prev) => {
                                if (!prev?.stickyEmbed?.table) return prev;
                                return {
                                  ...prev,
                                  stickyEmbed: {
                                    kind: 'table',
                                    table: patchTableCell(prev.stickyEmbed.table, row, col, text),
                                  },
                                };
                              })
                            }
                            onTableReplace={(table) =>
                              setNoteModal((prev) => {
                                if (!prev?.stickyEmbed) return prev;
                                return { ...prev, stickyEmbed: { kind: 'table', table } };
                              })
                            }
                            tableMaxDim={NOTE_TABLE_MAX_DIM}
                          />
                          <Pressable style={{ marginTop: 8 }} onPress={removeNoteStickyEmbed}>
                            <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13 }}>Убрать таблицу</Text>
                          </Pressable>
                        </View>
                      ) : noteModal.stickyEmbed?.kind === 'probability' && noteModal.stickyEmbed.probability ? (
                        <View style={{ marginBottom: 12 }}>
                          <JournalStickyEmbed
                            embed={noteModal.stickyEmbed}
                            width={Math.min(360, winW - 80)}
                            expanded
                            colors={colors}
                            editable
                            onProbabilityPresetChange={(presetId) =>
                              setNoteModal((prev) => {
                                if (!prev?.stickyEmbed || prev.stickyEmbed.kind !== 'probability') return prev;
                                const def = getProbabilityPreset(presetId);
                                if (!def) return prev;
                                return {
                                  ...prev,
                                  stickyEmbed: {
                                    kind: 'probability',
                                    probability: { presetId: def.id, fields: { ...def.defaultFields } },
                                  },
                                };
                              })
                            }
                            onProbabilityFieldChange={(key, value) =>
                              setNoteModal((prev) => {
                                if (!prev?.stickyEmbed || prev.stickyEmbed.kind !== 'probability' || !prev.stickyEmbed.probability) {
                                  return prev;
                                }
                                return {
                                  ...prev,
                                  stickyEmbed: {
                                    kind: 'probability',
                                    probability: {
                                      ...prev.stickyEmbed.probability,
                                      fields: { ...prev.stickyEmbed.probability.fields, [key]: value },
                                    },
                                  },
                                };
                              })
                            }
                          />
                          <Pressable style={{ marginTop: 8 }} onPress={removeNoteStickyEmbed}>
                            <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13 }}>Убрать калькулятор</Text>
                          </Pressable>
                        </View>
                      ) : noteModal.stickyEmbed?.kind === 'image' && noteModal.stickyEmbed.image ? (
                        <View style={{ marginBottom: 12 }}>
                          <JournalStickyEmbed
                            embed={noteModal.stickyEmbed}
                            width={Math.min(360, winW - 80)}
                            expanded
                            colors={colors}
                          />
                          <Pressable style={{ marginTop: 10 }} onPress={removeNoteStickyEmbed}>
                            <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13 }}>Убрать фото</Text>
                          </Pressable>
                          <Pressable
                            style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}
                            onPress={() => void attachPhotoToNoteModal()}
                          >
                            <Ionicons name="image-outline" size={20} color={colors.blue} />
                            <Text style={{ color: colors.blue, fontWeight: '700', fontSize: 14 }}>Заменить фото</Text>
                          </Pressable>
                        </View>
                      ) : noteInstrumentEmbed && noteModal.stickyEmbed ? (
                        <View style={{ marginBottom: 12 }}>
                          <JournalStickyEmbed
                            embed={noteModal.stickyEmbed}
                            width={Math.min(360, winW - 80)}
                            expanded
                            colors={colors}
                          />
                          <Pressable style={{ marginTop: 8 }} onPress={removeNoteStickyEmbed}>
                            <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13 }}>Убрать вложение</Text>
                          </Pressable>
                        </View>
                      ) : !noteInstrumentEmbed ? (
                        <View style={{ marginBottom: 12 }}>
                          <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 8, lineHeight: 18 }}>
                            Добавить таблицу (макс. {NOTE_TABLE_MAX_DIM}×{NOTE_TABLE_MAX_DIM})
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                            <TextInput
                              style={[styles.input, { flex: 1, marginBottom: 0 }]}
                              keyboardType="number-pad"
                              placeholder="Столб."
                              placeholderTextColor={colors.muted}
                              value={noteAddTableCols}
                              onChangeText={setNoteAddTableCols}
                            />
                            <Text style={{ color: colors.muted, fontWeight: '800' }}>×</Text>
                            <TextInput
                              style={[styles.input, { flex: 1, marginBottom: 0 }]}
                              keyboardType="number-pad"
                              placeholder="Строк"
                              placeholderTextColor={colors.muted}
                              value={noteAddTableRows}
                              onChangeText={setNoteAddTableRows}
                            />
                          </View>
                          <Pressable
                            style={{
                              alignSelf: 'flex-start',
                              paddingVertical: 10,
                              paddingHorizontal: 12,
                              borderRadius: 10,
                              backgroundColor: colors.blue,
                            }}
                            onPress={() => {
                              const c = parseInt(noteAddTableCols.replace(/\D/g, ''), 10);
                              const r = parseInt(noteAddTableRows.replace(/\D/g, ''), 10);
                              const { rows, cols } = clampNoteTableDims(
                                Number.isFinite(r) ? r : 3,
                                Number.isFinite(c) ? c : 3
                              );
                              setNoteModal((prev) => {
                                if (!prev) return null;
                                if (prev.stickyEmbed?.kind === 'image' && prev.stickyEmbed.image?.uri) {
                                  void deleteJournalImageFile(prev.stickyEmbed.image.uri);
                                }
                                return {
                                  ...prev,
                                  stickyEmbed: {
                                    kind: 'table',
                                    table: createEmptyTableSnapshot(rows, cols, NOTE_TABLE_MAX_DIM),
                                  },
                                };
                              });
                            }}
                          >
                            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>Добавить таблицу</Text>
                          </Pressable>
                          <Pressable
                            style={{
                              marginTop: 12,
                              alignSelf: 'flex-start',
                              paddingVertical: 10,
                              paddingHorizontal: 12,
                              borderRadius: 10,
                              borderWidth: StyleSheet.hairlineWidth,
                              borderColor: colors.border,
                              backgroundColor: colors.surfaceMuted,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 10,
                            }}
                            onPress={() =>
                              setNoteModal((prev) => {
                                if (!prev) return null;
                                if (prev.stickyEmbed?.kind === 'image' && prev.stickyEmbed.image?.uri) {
                                  void deleteJournalImageFile(prev.stickyEmbed.image.uri);
                                }
                                return {
                                  ...prev,
                                  stickyEmbed: { kind: 'probability', probability: defaultProbabilitySnapshot() },
                                };
                              })
                            }
                          >
                            <Ionicons name="calculator-outline" size={22} color={colors.blue} />
                            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>Калькулятор вероятностей</Text>
                          </Pressable>
                          <Pressable
                            style={{
                              marginTop: 12,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 10,
                              alignSelf: 'flex-start',
                              paddingVertical: 10,
                              paddingHorizontal: 12,
                              borderRadius: 10,
                              borderWidth: StyleSheet.hairlineWidth,
                              borderColor: colors.border,
                              backgroundColor: colors.surfaceMuted,
                            }}
                            onPress={() => void attachPhotoToNoteModal()}
                          >
                            <Ionicons name="image-outline" size={22} color={colors.blue} />
                            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>Фото из галереи</Text>
                          </Pressable>
                        </View>
                      ) : null}
                      <Text style={styles.label}>Цвет</Text>
                      <View style={styles.chipRow}>
                        {STICKY_PALETTE.map((col) => (
                          <Pressable
                            key={col}
                            style={[
                              styles.chip,
                              { backgroundColor: col },
                              noteModal.color === col && { borderWidth: 3, borderColor: colors.blue },
                            ]}
                            onPress={() => setNoteModal((prev) => (prev ? { ...prev, color: col } : null))}
                          />
                        ))}
                      </View>
                    </>
                  );
                })()}
              </GHScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal visible={stickyModal != null} transparent animationType="fade">
        <Pressable style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }} onPress={() => setStickyModal(null)}>
          <Pressable style={[styles.modalCard, { maxHeight: '92%' }]} onPress={(e) => e.stopPropagation()}>
            {stickyModal ? (
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 4 }}>Стикер</Text>
                <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 14, lineHeight: 18 }}>
                  {getCardEmbeds(stickyModal).length > 0
                    ? 'Можно добавить несколько вложений: таблица, фото, формулы, снимок рынка. Порядок — как в списке ниже; описание — под блоками.'
                    : 'Сначала выберите тип блока (или оставьте текст), затем нажмите «Вставить» и добавьте таблицу, фото или формулы — таблица до ' +
                      STICKY_MODAL_TABLE_MAX_DIM +
                      '×' +
                      STICKY_MODAL_TABLE_MAX_DIM +
                      '.'}
                </Text>
                {getCardEmbeds(stickyModal).length === 0 ? (
                  <>
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '800',
                        color: colors.muted,
                        letterSpacing: 0.8,
                        textTransform: 'uppercase',
                        marginBottom: 8,
                      }}
                    >
                      Тип содержимого
                    </Text>
                    <View style={{ marginBottom: 16 }}>
                      <Pressable
                        onPress={() => setStickyFormatMenuOpen((o) => !o)}
                        android_ripple={{ color: `${colors.blue}22` }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          paddingVertical: 11,
                          paddingHorizontal: 12,
                          borderRadius: tokens.radii.lg,
                          backgroundColor: colors.surfaceMuted,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: colors.border,
                          gap: 12,
                        }}
                      >
                        <View
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: colors.surfaceElevated,
                          }}
                        >
                          <Ionicons
                            name={stickyFormatMenuOpen ? 'chevron-down' : 'chevron-forward'}
                            size={20}
                            color={colors.blue}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                            {STICKY_FORMAT_META[stickyModal.contentMode ?? 'text'].title}
                          </Text>
                          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }} numberOfLines={1}>
                            {stickyFormatMenuOpen ? 'Свернуть' : 'Открыть выбор'}
                          </Text>
                        </View>
                      </Pressable>

                      {stickyFormatMenuOpen ? (
                        <View
                          style={{
                            flexDirection: 'row',
                            flexWrap: 'wrap',
                            gap: 10,
                            marginTop: 10,
                            paddingLeft: 2,
                          }}
                        >
                          {(
                            [
                              {
                                mode: 'text' as const,
                                iconOn: 'document-text' as const,
                                iconOff: 'document-text-outline' as const,
                              },
                              {
                                mode: 'numbered' as const,
                                iconOn: 'list' as const,
                                iconOff: 'list-outline' as const,
                              },
                              {
                                mode: 'tasks' as const,
                                iconOn: 'checkmark-circle' as const,
                                iconOff: 'checkmark-circle-outline' as const,
                              },
                              {
                                mode: 'document' as const,
                                iconOn: 'attach' as const,
                                iconOff: 'attach-outline' as const,
                              },
                            ] as const
                          ).map(({ mode, iconOn, iconOff }) => {
                            const active =
                              mode === 'text'
                                ? (stickyModal.contentMode ?? 'text') === 'text'
                                : (stickyModal.contentMode ?? 'text') === mode;
                            return (
                              <Pressable
                                key={mode}
                                onPress={() => {
                                  setStickyContentMode(mode);
                                  setStickyFormatMenuOpen(false);
                                }}
                                android_ripple={{ color: `${colors.blue}33` }}
                                style={{
                                  width: 44,
                                  height: 44,
                                  borderRadius: 12,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  backgroundColor: active ? colors.blue : colors.surfaceElevated,
                                  borderWidth: active ? 0 : StyleSheet.hairlineWidth,
                                  borderColor: colors.border,
                                }}
                              >
                                <Ionicons
                                  name={active ? iconOn : iconOff}
                                  size={22}
                                  color={active ? '#fff' : colors.muted}
                                />
                              </Pressable>
                            );
                          })}
                        </View>
                      ) : null}

                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '800',
                          color: colors.muted,
                          letterSpacing: 0.8,
                          textTransform: 'uppercase',
                          marginTop: 14,
                          marginBottom: 8,
                        }}
                      >
                        Подсказки
                      </Text>
                      {(['text', 'numbered', 'tasks', 'document'] as const).map((mode) => {
                        if (dismissedStickyHints.has(mode)) return null;
                        const meta = STICKY_FORMAT_META[mode];
                        return (
                          <View
                            key={mode}
                            style={{
                              marginBottom: 10,
                              paddingHorizontal: 12,
                              paddingVertical: 10,
                              paddingRight: 36,
                              borderRadius: 12,
                              backgroundColor: colors.surfaceElevated,
                              borderWidth: StyleSheet.hairlineWidth,
                              borderColor: colors.border,
                              position: 'relative',
                            }}
                          >
                            <Pressable
                              onPress={() => persistDismissStickyHint(mode)}
                              hitSlop={10}
                              style={{ position: 'absolute', top: 6, right: 6, zIndex: 2 }}
                              accessibilityLabel="Скрыть подсказку"
                            >
                              <Ionicons name="close-circle" size={22} color={colors.muted} />
                            </Pressable>
                            <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>{meta.title}</Text>
                            <Text style={{ fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 6 }}>
                              {meta.essence}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </>
                ) : null}
                <Text style={styles.label}>Название</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Заголовок"
                  placeholderTextColor={colors.muted}
                  value={stickyModal.title}
                  onChangeText={(t) => setStickyModal((prev) => (prev ? { ...prev, title: t } : null))}
                />
                {(stickyModal.contentMode ?? 'text') === 'document' ? (
                  <View style={{ marginBottom: 14 }}>
                    <Text style={styles.label}>Файл</Text>
                    {stickyModal.stickyDocument ? (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          marginBottom: 10,
                          padding: 12,
                          borderRadius: 12,
                          backgroundColor: colors.surfaceMuted,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: colors.border,
                        }}
                      >
                        <Ionicons
                          name={stickyModal.stickyDocument.format === 'pdf' ? 'document-text' : 'document-outline'}
                          size={24}
                          color={colors.blue}
                        />
                        <Text style={{ flex: 1, fontWeight: '700', color: colors.text }} numberOfLines={2}>
                          {stickyModal.stickyDocument.fileName}
                        </Text>
                        <Pressable onPress={clearJournalDocumentInModal} hitSlop={8}>
                          <Text style={{ color: '#c62828', fontWeight: '800' }}>Удалить</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <Text style={{ color: colors.muted, marginBottom: 10 }}>Файл не выбран</Text>
                    )}
                    <Pressable
                      style={{
                        paddingVertical: 14,
                        borderRadius: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: `${colors.blue}12`,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: colors.blue,
                      }}
                      onPress={() => {
                        documentAddTargetRef.current = { kind: 'stickyModal' };
                        setDocumentAddSheetOpen(true);
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <Ionicons name="add-circle-outline" size={24} color={colors.blue} />
                        <Text style={{ fontWeight: '800', color: colors.blue, fontSize: 15 }}>
                          Добавить или создать документ
                        </Text>
                      </View>
                    </Pressable>
                  </View>
                ) : null}
                {(getCardEmbeds(stickyModal).length > 0 || (stickyModal.contentMode ?? 'text') === 'text') ? (
                  <>
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '800',
                        color: colors.muted,
                        letterSpacing: 0.8,
                        textTransform: 'uppercase',
                        marginBottom: 8,
                      }}
                    >
                      Оформление текста
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: stickyTextFormatSubmenu !== 'none' ? 6 : 0 }}>
                      <Pressable
                        onPress={() => setStickyTextFormatSubmenu((s) => (s === 'size' ? 'none' : 'size'))}
                        accessibilityRole="button"
                        accessibilityLabel="Размер шрифта описания"
                        android_ripple={{ color: `${colors.blue}33` }}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: stickyTextFormatSubmenu === 'size' ? `${colors.blue}22` : colors.surfaceElevated,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: stickyTextFormatSubmenu === 'size' ? colors.blue : colors.border,
                        }}
                      >
                        <Ionicons
                          name="text-outline"
                          size={22}
                          color={stickyTextFormatSubmenu === 'size' ? colors.blue : colors.muted}
                        />
                      </Pressable>
                      <Pressable
                        onPress={() => setStickyTextFormatSubmenu((s) => (s === 'style' ? 'none' : 'style'))}
                        accessibilityRole="button"
                        accessibilityLabel="Стиль шрифта описания"
                        android_ripple={{ color: `${colors.blue}33` }}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: stickyTextFormatSubmenu === 'style' ? `${colors.blue}22` : colors.surfaceElevated,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: stickyTextFormatSubmenu === 'style' ? colors.blue : colors.border,
                        }}
                      >
                        <Ionicons
                          name="brush-outline"
                          size={22}
                          color={stickyTextFormatSubmenu === 'style' ? colors.blue : colors.muted}
                        />
                      </Pressable>
                      <Pressable
                        onPress={() => setStickyTextFormatSubmenu((s) => (s === 'family' ? 'none' : 'family'))}
                        accessibilityRole="button"
                        accessibilityLabel="Гарнитура шрифта описания"
                        android_ripple={{ color: `${colors.blue}33` }}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: stickyTextFormatSubmenu === 'family' ? `${colors.blue}22` : colors.surfaceElevated,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: stickyTextFormatSubmenu === 'family' ? colors.blue : colors.border,
                        }}
                      >
                        <Ionicons
                          name="book-outline"
                          size={22}
                          color={stickyTextFormatSubmenu === 'family' ? colors.blue : colors.muted}
                        />
                      </Pressable>
                      <Pressable
                        onPress={() => setStickyTextColorRingOpen(true)}
                        accessibilityRole="button"
                        accessibilityLabel="Цвет текста описания"
                        android_ripple={{ color: `${colors.blue}33` }}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: colors.surfaceElevated,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: colors.border,
                        }}
                      >
                        <Ionicons name="color-palette-outline" size={22} color={colors.muted} />
                      </Pressable>
                    </View>
                    {stickyTextFormatSubmenu === 'size' ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                        {STICKY_BODY_FONT_SIZES.map((sz) => {
                          const cur = stickyModal.stickyBodyFontSizePx ?? 13;
                          const active = cur === sz;
                          return (
                            <Pressable
                              key={sz}
                              onPress={() => {
                                setStickyModal((prev) => (prev ? { ...prev, stickyBodyFontSizePx: sz } : null));
                                setStickyTextFormatSubmenu('none');
                              }}
                              android_ripple={{ color: `${colors.blue}33` }}
                              style={{
                                paddingVertical: 8,
                                paddingHorizontal: 12,
                                borderRadius: 10,
                                backgroundColor: active ? colors.blue : colors.surfaceElevated,
                                borderWidth: active ? 0 : StyleSheet.hairlineWidth,
                                borderColor: colors.border,
                              }}
                            >
                              <Text style={{ fontSize: 14, fontWeight: '700', color: active ? '#fff' : colors.text }}>{sz}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}
                    {stickyTextFormatSubmenu === 'style' ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                        {(
                          [
                            { v: 'regular' as const, label: 'Обычный' },
                            { v: 'bold' as const, label: 'Жирный' },
                            { v: 'italic' as const, label: 'Курсив' },
                            { v: 'boldItalic' as const, label: 'Жирный курсив' },
                          ] as const
                        ).map(({ v, label }) => {
                          const active = (stickyModal.stickyBodyFontVariant ?? 'regular') === v;
                          return (
                            <Pressable
                              key={v}
                              onPress={() => {
                                setStickyModal((prev) => (prev ? { ...prev, stickyBodyFontVariant: v } : null));
                                setStickyTextFormatSubmenu('none');
                              }}
                              android_ripple={{ color: `${colors.blue}33` }}
                              style={{
                                paddingVertical: 8,
                                paddingHorizontal: 10,
                                borderRadius: 10,
                                backgroundColor: active ? colors.blue : colors.surfaceElevated,
                                borderWidth: active ? 0 : StyleSheet.hairlineWidth,
                                borderColor: colors.border,
                              }}
                            >
                              <Text style={{ fontSize: 13, fontWeight: '700', color: active ? '#fff' : colors.text }}>{label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}
                    {stickyTextFormatSubmenu === 'family' ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                        {STICKY_BODY_FONT_FAMILY_OPTIONS.map(({ id, label, subtitle }) => {
                          const active = (stickyModal.stickyBodyFontFamily ?? 'system') === id;
                          return (
                            <Pressable
                              key={id}
                              onPress={() => {
                                setStickyModal((prev) =>
                                  prev ? { ...prev, stickyBodyFontFamily: id === 'system' ? undefined : id } : null
                                );
                                setStickyTextFormatSubmenu('none');
                              }}
                              android_ripple={{ color: `${colors.blue}33` }}
                              style={{
                                paddingVertical: 8,
                                paddingHorizontal: 10,
                                borderRadius: 10,
                                maxWidth: '100%',
                                backgroundColor: active ? colors.blue : colors.surfaceElevated,
                                borderWidth: active ? 0 : StyleSheet.hairlineWidth,
                                borderColor: colors.border,
                              }}
                            >
                              <Text style={{ fontSize: 13, fontWeight: '800', color: active ? '#fff' : colors.text }}>
                                {label}
                              </Text>
                              {subtitle ? (
                                <Text
                                  style={{
                                    fontSize: 11,
                                    marginTop: 2,
                                    color: active ? 'rgba(255,255,255,0.88)' : colors.muted,
                                  }}
                                  numberOfLines={1}
                                >
                                  {subtitle}
                                </Text>
                              ) : null}
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}
                    <Text style={[styles.label, { marginTop: 4 }]}>Описание</Text>
                    <TextInput
                      style={[
                        styles.input,
                        { minHeight: 120, textAlignVertical: 'top' },
                        (() => {
                          const s = stickyDescriptionTextStyle(stickyModal);
                          return {
                            fontSize: s.fontSize,
                            lineHeight: s.lineHeight,
                            fontWeight: s.fontWeight,
                            fontStyle: s.fontStyle,
                            color: s.color,
                            ...(s.fontFamily ? { fontFamily: s.fontFamily } : {}),
                          };
                        })(),
                      ]}
                      multiline
                      placeholder="Текст под названием"
                      placeholderTextColor={colors.muted}
                      value={stickyModal.description}
                      onChangeText={(t) => setStickyModal((prev) => (prev ? { ...prev, description: t } : null))}
                    />
                    {(() => {
                      const st = computePlainTextStats(stickyModal.description);
                      return (
                        <Pressable
                          onPress={() => setStickyTextStatsDetailOpen(true)}
                          accessibilityRole="button"
                          accessibilityLabel="Подробная статистика текста"
                          style={{
                            marginTop: 10,
                            paddingVertical: 10,
                            paddingHorizontal: 12,
                            borderRadius: 12,
                            backgroundColor: colors.surfaceElevated,
                            borderWidth: StyleSheet.hairlineWidth,
                            borderColor: colors.border,
                          }}
                        >
                          <Text style={{ fontSize: 13, color: colors.text, fontWeight: '600' }}>
                            {st.charsWithSpaces} символов с пробелами · {st.charsWithoutSpaces} без пробелов · {st.words}{' '}
                            {russianWordsLabel(st.words)}
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 6 }}>
                            <Ionicons name="bar-chart-outline" size={16} color={colors.blue} />
                            <Text style={{ fontSize: 12, color: colors.blue, fontWeight: '700' }}>
                              Подробная статистика
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })()}
                  </>
                ) : (
                  <>
                    <Text style={[styles.label, { marginTop: 4 }]}>
                      {(stickyModal.contentMode ?? 'text') === 'numbered'
                        ? 'Пункты (Enter / «Далее» — новый пункт)'
                        : 'Задачи (галочка — выполнено)'}
                    </Text>
                    {(stickyModal.lines ?? []).map((line, index) => (
                      <View
                        key={line.id}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}
                      >
                        {stickyModal.contentMode === 'numbered' ? (
                          <Text style={{ width: 22, fontWeight: '800', color: colors.text, fontSize: 15 }}>
                            {index + 1}.
                          </Text>
                        ) : (
                          <Pressable onPress={() => toggleStickyLineDoneModal(line.id)} hitSlop={8}>
                            <Ionicons
                              name={line.done ? 'checkbox' : 'square-outline'}
                              size={24}
                              color={line.done ? colors.blue : colors.muted}
                            />
                          </Pressable>
                        )}
                        <TextInput
                          style={[styles.input, { flex: 1, marginBottom: 0, minHeight: 44 }]}
                          placeholder="Текст…"
                          placeholderTextColor={colors.muted}
                          value={line.text}
                          onChangeText={(t) => updateStickyLineText(line.id, t)}
                          onSubmitEditing={() => addStickyLineModal(index)}
                          blurOnSubmit={false}
                          returnKeyType="next"
                        />
                        <Pressable onPress={() => removeStickyLineModal(line.id)} hitSlop={8}>
                          <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
                        </Pressable>
                      </View>
                    ))}
                    <Pressable
                      onPress={() => addStickyLineModal()}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        paddingVertical: 10,
                        marginBottom: 8,
                      }}
                    >
                      <Ionicons name="add-circle-outline" size={22} color={colors.blue} />
                      <Text style={{ color: colors.blue, fontWeight: '700' }}>Добавить строку</Text>
                    </Pressable>
                  </>
                )}
                <View style={{ marginBottom: 16 }}>
                  <Pressable
                    onPress={() => setStickyInsertMenuOpen((o) => !o)}
                    android_ripple={{ color: `${colors.blue}22` }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      borderRadius: tokens.radii.lg,
                      backgroundColor: colors.surfaceMuted,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.border,
                      gap: 12,
                    }}
                  >
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: `${colors.blue}18`,
                      }}
                    >
                      <Ionicons name="add-circle-outline" size={22} color={colors.blue} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>Вставить</Text>
                      <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>
                        {stickyInsertMenuOpen ? 'Свернуть меню' : 'Таблица, фото, формулы, снимок рынка…'}
                      </Text>
                    </View>
                    <Ionicons
                      name={stickyInsertMenuOpen ? 'chevron-up' : 'chevron-down'}
                      size={22}
                      color={colors.muted}
                    />
                  </Pressable>
                  {stickyInsertMenuOpen ? (
                    <View
                      style={{
                        marginTop: 12,
                        paddingVertical: 8,
                        paddingHorizontal: 12,
                        borderRadius: 12,
                        backgroundColor: colors.surfaceElevated,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: colors.border,
                        gap: 12,
                      }}
                    >
                      <Text style={{ fontSize: 12, color: colors.muted, fontWeight: '700' }}>
                        Таблица (до {STICKY_MODAL_TABLE_MAX_DIM}×{STICKY_MODAL_TABLE_MAX_DIM})
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 72 }}>Столбцов</Text>
                        <TextInput
                          style={[styles.input, { flex: 1, marginBottom: 0 }]}
                          keyboardType="number-pad"
                          value={stickyBoardCols}
                          onChangeText={setStickyBoardCols}
                        />
                        <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 48 }}>Строк</Text>
                        <TextInput
                          style={[styles.input, { flex: 1, marginBottom: 0 }]}
                          keyboardType="number-pad"
                          value={stickyBoardRows}
                          onChangeText={setStickyBoardRows}
                        />
                      </View>
                      <Pressable
                        style={{
                          alignSelf: 'flex-start',
                          backgroundColor: colors.blue,
                          paddingVertical: 10,
                          paddingHorizontal: 14,
                          borderRadius: 10,
                        }}
                        onPress={() => {
                          const c = parseInt(stickyBoardCols.replace(/\D/g, ''), 10);
                          const r = parseInt(stickyBoardRows.replace(/\D/g, ''), 10);
                          const { rows, cols } = clampStickyModalTableDims(
                            Number.isFinite(r) ? r : 4,
                            Number.isFinite(c) ? c : 4
                          );
                          setStickyModal((prev) => {
                            if (!prev) return null;
                            const base = ensureStableStickyEmbeds(prev);
                            const items = getCardEmbeds(base);
                            const table = createEmptyTableSnapshot(rows, cols, STICKY_MODAL_TABLE_MAX_DIM);
                            return cardWithStickyEmbeds(
                              { ...base, contentMode: undefined, lines: undefined },
                              appendEmbedPayload(items, { kind: 'table', table })
                            );
                          });
                          setStickyInsertMenuOpen(false);
                        }}
                      >
                        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>Таблица</Text>
                      </Pressable>
                      <Pressable
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          paddingVertical: 10,
                          paddingHorizontal: 12,
                          borderRadius: 10,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: colors.border,
                          backgroundColor: colors.surfaceMuted,
                        }}
                        onPress={() => {
                          setStickyModal((prev) => {
                            if (!prev) return null;
                            const base = ensureStableStickyEmbeds(prev);
                            const items = getCardEmbeds(base);
                            return cardWithStickyEmbeds(
                              { ...base, contentMode: undefined, lines: undefined },
                              appendEmbedPayload(items, {
                                kind: 'probability',
                                probability: defaultProbabilitySnapshot(),
                              })
                            );
                          });
                          setStickyInsertMenuOpen(false);
                        }}
                      >
                        <Ionicons name="calculator-outline" size={22} color={colors.blue} />
                        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>Формулы (вероятности)</Text>
                      </Pressable>
                      <Pressable
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          paddingVertical: 10,
                          paddingHorizontal: 12,
                          borderRadius: 10,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: colors.border,
                          backgroundColor: colors.surfaceMuted,
                        }}
                        onPress={() => {
                          setStickySnapshotKindModalOpen(true);
                          setStickyInsertMenuOpen(false);
                        }}
                      >
                        <Ionicons name="camera-outline" size={22} color={colors.blue} />
                        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>Снимок рынка</Text>
                      </Pressable>
                      <Pressable
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          paddingVertical: 10,
                          paddingHorizontal: 12,
                          borderRadius: 10,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: colors.border,
                          backgroundColor: colors.surfaceMuted,
                        }}
                        onPress={() => {
                          void attachPhotoToStickyModal();
                          setStickyInsertMenuOpen(false);
                        }}
                      >
                        <Ionicons name="image-outline" size={22} color={colors.blue} />
                        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>Фото из галереи</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
                {getCardEmbeds(stickyModal).map((item, idx) => {
                  const label =
                    item.payload.kind === 'table'
                      ? 'Таблица'
                      : item.payload.kind === 'image'
                        ? 'Фото'
                        : item.payload.kind === 'probability'
                          ? 'Формулы'
                          : item.payload.kind === 'chart'
                            ? 'График'
                            : item.payload.kind === 'orderbook'
                              ? 'Стакан'
                              : 'Вложение';
                  return (
                    <View
                      key={item.id}
                      style={{
                        marginBottom: 14,
                        paddingBottom: 14,
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: colors.divider,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                          {idx + 1}. {label}
                        </Text>
                        <Pressable onPress={() => removeStickyEmbedById(item.id)} hitSlop={10}>
                          <Text style={{ color: '#c62828', fontWeight: '700', fontSize: 13 }}>Удалить</Text>
                        </Pressable>
                      </View>
                      {item.payload.kind === 'table' && item.payload.table ? (
                        <>
                          <Text style={styles.label}>
                            Размер (до {STICKY_MODAL_TABLE_MAX_DIM}×{STICKY_MODAL_TABLE_MAX_DIM})
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                            <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 72 }}>Столбцов</Text>
                            <TextInput
                              style={[styles.input, { flex: 1, marginBottom: 0 }]}
                              keyboardType="number-pad"
                              value={String(item.payload.table.headers.length)}
                              onChangeText={(t) => {
                                const c = parseInt(t.replace(/\D/g, ''), 10);
                                if (!Number.isFinite(c)) return;
                                patchStickyModalEmbedPayload(item.id, (p) => {
                                  if (p.kind !== 'table' || !p.table) return p;
                                  const nt = clampStickyModalTableDims(p.table.rows.length, c);
                                  return {
                                    kind: 'table',
                                    table: resizeTableSnapshot(p.table, nt.rows, nt.cols, STICKY_MODAL_TABLE_MAX_DIM),
                                  };
                                });
                              }}
                            />
                            <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 48 }}>Строк</Text>
                            <TextInput
                              style={[styles.input, { flex: 1, marginBottom: 0 }]}
                              keyboardType="number-pad"
                              value={String(item.payload.table.rows.length)}
                              onChangeText={(t) => {
                                const r = parseInt(t.replace(/\D/g, ''), 10);
                                if (!Number.isFinite(r)) return;
                                patchStickyModalEmbedPayload(item.id, (p) => {
                                  if (p.kind !== 'table' || !p.table) return p;
                                  const nt = clampStickyModalTableDims(r, p.table.headers.length);
                                  return {
                                    kind: 'table',
                                    table: resizeTableSnapshot(p.table, nt.rows, nt.cols, STICKY_MODAL_TABLE_MAX_DIM),
                                  };
                                });
                              }}
                            />
                          </View>
                          <JournalStickyEmbed
                            embed={item.payload}
                            width={Math.min(360, winW - 80)}
                            expanded
                            colors={colors}
                            editable
                            tableFormulaMode
                            onTableHeaderChange={(col, text) =>
                              patchStickyModalEmbedPayload(item.id, (p) => {
                                if (p.kind !== 'table' || !p.table) return p;
                                return { kind: 'table', table: patchTableHeader(p.table, col, text) };
                              })
                            }
                            onTableCellChange={(row, col, text) =>
                              patchStickyModalEmbedPayload(item.id, (p) => {
                                if (p.kind !== 'table' || !p.table) return p;
                                return { kind: 'table', table: patchTableCell(p.table, row, col, text) };
                              })
                            }
                            onTableReplace={(table) =>
                              patchStickyModalEmbedPayload(item.id, (p) => {
                                if (p.kind !== 'table') return p;
                                return { kind: 'table', table };
                              })
                            }
                            tableMaxDim={STICKY_MODAL_TABLE_MAX_DIM}
                          />
                        </>
                      ) : item.payload.kind === 'image' && item.payload.image ? (
                        <>
                          <JournalStickyEmbed
                            embed={item.payload}
                            width={Math.min(360, winW - 80)}
                            expanded
                            colors={colors}
                          />
                          <Pressable
                            style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}
                            onPress={() => void attachPhotoToStickyModal()}
                          >
                            <Ionicons name="image-outline" size={20} color={colors.blue} />
                            <Text style={{ color: colors.blue, fontWeight: '700', fontSize: 14 }}>Добавить ещё фото</Text>
                          </Pressable>
                        </>
                      ) : item.payload.kind === 'probability' && item.payload.probability ? (
                        <JournalStickyEmbed
                          embed={item.payload}
                          width={Math.min(360, winW - 80)}
                          expanded
                          colors={colors}
                          editable
                          onProbabilityPresetChange={(presetId) => {
                            const def = getProbabilityPreset(presetId);
                            if (!def) return;
                            patchStickyModalEmbedPayload(item.id, () => ({
                              kind: 'probability',
                              probability: { presetId: def.id, fields: { ...def.defaultFields } },
                            }));
                          }}
                          onProbabilityFieldChange={(key, value) =>
                            patchStickyModalEmbedPayload(item.id, (p) => {
                              if (p.kind !== 'probability' || !p.probability) return p;
                              return {
                                kind: 'probability',
                                probability: {
                                  ...p.probability,
                                  fields: { ...p.probability.fields, [key]: value },
                                },
                              };
                            })
                          }
                        />
                      ) : (
                        <JournalStickyEmbed
                          embed={item.payload}
                          width={Math.min(360, winW - 80)}
                          expanded
                          colors={colors}
                        />
                      )}
                    </View>
                  );
                })}
                <Text style={styles.label}>Экспорт</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                  <Pressable
                    style={{
                      flex: 1,
                      minWidth: 120,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      paddingVertical: 12,
                      paddingHorizontal: 12,
                      borderRadius: 12,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.border,
                      backgroundColor: colors.surfaceMuted,
                    }}
                    onPress={() => void exportCurrentStickyPdf()}
                  >
                    <Ionicons name="document-text-outline" size={20} color={colors.blue} />
                    <Text style={{ fontWeight: '800', color: colors.text, fontSize: 14 }}>Поделиться PDF</Text>
                  </Pressable>
                  <Pressable
                    style={{
                      flex: 1,
                      minWidth: 120,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      paddingVertical: 12,
                      paddingHorizontal: 12,
                      borderRadius: 12,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.border,
                      backgroundColor: colors.surfaceMuted,
                    }}
                    onPress={() => void exportCurrentStickyWord()}
                  >
                    <Ionicons name="document-outline" size={20} color={colors.blue} />
                    <Text style={{ fontWeight: '800', color: colors.text, fontSize: 14 }}>Поделиться Word</Text>
                  </Pressable>
                </View>
                <Text style={styles.label}>Цвет</Text>
                <View style={styles.chipRow}>
                  {STICKY_PALETTE.map((col) => (
                    <Pressable
                      key={col}
                      style={[
                        styles.chip,
                        { backgroundColor: col },
                        stickyModal.color === col && { borderWidth: 3, borderColor: colors.blue },
                      ]}
                      onPress={() => setStickyModal((prev) => (prev ? { ...prev, color: col } : null))}
                    />
                  ))}
                </View>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                  <Pressable
                    style={{ flex: 1, backgroundColor: colors.surfaceMuted, padding: 14, borderRadius: 12, alignItems: 'center' }}
                    onPress={() => setStickyModal(null)}
                  >
                    <Text style={{ fontWeight: '700', color: colors.text }}>Отмена</Text>
                  </Pressable>
                  <Pressable
                    style={{ flex: 1, backgroundColor: colors.blue, padding: 14, borderRadius: 12, alignItems: 'center' }}
                    onPress={() => saveSticky(stickyModal)}
                  >
                    <Text style={{ fontWeight: '800', color: '#fff' }}>OK</Text>
                  </Pressable>
                </View>
              </ScrollView>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={documentAddSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={closeDocumentAddSheet}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'flex-end' }}
          onPress={closeDocumentAddSheet}
        >
          <Pressable onPress={(e) => e.stopPropagation()}>
            <View
              style={{
                borderTopLeftRadius: tokens.radii.lg,
                borderTopRightRadius: tokens.radii.lg,
                paddingTop: 10,
                paddingBottom: Math.max(insets.bottom, 14) + 6,
                backgroundColor: modalSurface(colors.card),
                borderWidth: StyleSheet.hairlineWidth,
                borderBottomWidth: 0,
                borderColor: colors.border,
              }}
            >
              <View
                style={{
                  width: 40,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: colors.divider,
                  alignSelf: 'center',
                  marginBottom: 14,
                }}
              />
              <Text
                style={{
                  fontSize: 20,
                  fontWeight: '800',
                  color: colors.text,
                  paddingHorizontal: 20,
                  marginBottom: 6,
                }}
              >
                Документ
              </Text>
              <Text
                style={{
                  fontSize: 14,
                  color: colors.muted,
                  paddingHorizontal: 20,
                  marginBottom: 8,
                  lineHeight: 20,
                }}
              >
                Загрузите файл или создайте пустой документ
              </Text>
              <View style={{ paddingHorizontal: 12, gap: 8, marginBottom: 6 }}>
                <Pressable
                  onPress={() => void handleDocumentSheetPickFile('pdf')}
                  android_ripple={{ color: `${colors.blue}22` }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 14,
                    paddingVertical: 14,
                    paddingHorizontal: 14,
                    borderRadius: tokens.radii.lg,
                    backgroundColor: colors.surfaceMuted,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                  }}
                >
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 12,
                      backgroundColor: modalSurface(colors.card),
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.border,
                    }}
                  >
                    <Ionicons name="document-text-outline" size={24} color={colors.blue} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>Загрузить PDF</Text>
                    <Text style={{ fontSize: 13, color: colors.muted, marginTop: 3 }}>С устройства</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                </Pressable>
                <Pressable
                  onPress={() => void handleDocumentSheetPickFile('word')}
                  android_ripple={{ color: `${colors.blue}22` }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 14,
                    paddingVertical: 14,
                    paddingHorizontal: 14,
                    borderRadius: tokens.radii.lg,
                    backgroundColor: colors.surfaceMuted,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                  }}
                >
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 12,
                      backgroundColor: modalSurface(colors.card),
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.border,
                    }}
                  >
                    <Ionicons name="document-outline" size={24} color={colors.blue} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>Загрузить Word</Text>
                    <Text style={{ fontSize: 13, color: colors.muted, marginTop: 3 }}>Файлы .doc или .docx</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                </Pressable>
                <Pressable
                  onPress={() => void handleDocumentSheetEmptyPdf()}
                  android_ripple={{ color: `${colors.blue}22` }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 14,
                    paddingVertical: 14,
                    paddingHorizontal: 14,
                    borderRadius: tokens.radii.lg,
                    backgroundColor: colors.surfaceMuted,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                  }}
                >
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 12,
                      backgroundColor: `${colors.blue}14`,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: `${colors.blue}44`,
                    }}
                  >
                    <Ionicons name="sparkles-outline" size={24} color={colors.blue} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>Пустой PDF</Text>
                    <Text style={{ fontSize: 13, color: colors.muted, marginTop: 3 }}>Новая страница в приложении</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                </Pressable>
                <Pressable
                  onPress={handleDocumentSheetEmptyWord}
                  android_ripple={{ color: `${colors.blue}22` }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 14,
                    paddingVertical: 14,
                    paddingHorizontal: 14,
                    borderRadius: tokens.radii.lg,
                    backgroundColor: colors.surfaceMuted,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                  }}
                >
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 12,
                      backgroundColor: `${colors.blue}14`,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: `${colors.blue}44`,
                    }}
                  >
                    <Ionicons name="create-outline" size={24} color={colors.blue} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>Пустой Word</Text>
                    <Text style={{ fontSize: 13, color: colors.muted, marginTop: 3 }}>
                      Редактор в приложении (HTML .doc)
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                </Pressable>
              </View>
              <Pressable
                onPress={closeDocumentAddSheet}
                style={{ paddingVertical: 14, alignItems: 'center', marginTop: 4 }}
              >
                <Text style={{ fontWeight: '800', color: colors.muted, fontSize: 16 }}>Отмена</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={wordCreateNameModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          pendingWordCreateTargetRef.current = null;
          setWordCreateNameModalOpen(false);
        }}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center', padding: 20 }}
          onPress={() => {
            pendingWordCreateTargetRef.current = null;
            setWordCreateNameModalOpen(false);
          }}
        >
          <Pressable style={[styles.modalCard, { maxWidth: 420, alignSelf: 'center' }]} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>Новый Word-документ</Text>
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 12, lineHeight: 18 }}>
              Укажите имя файла (расширение .doc будет добавлено автоматически).
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Название"
              placeholderTextColor={colors.muted}
              value={wordCreateNameDraft}
              onChangeText={setWordCreateNameDraft}
              autoFocus
              autoCapitalize="sentences"
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <Pressable
                style={{ flex: 1, backgroundColor: colors.surfaceMuted, padding: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={() => {
                  pendingWordCreateTargetRef.current = null;
                  setWordCreateNameModalOpen(false);
                }}
              >
                <Text style={{ fontWeight: '700', color: colors.text }}>Отмена</Text>
              </Pressable>
              <Pressable
                style={{ flex: 1, backgroundColor: colors.blue, padding: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={() => void confirmWordCreateName()}
              >
                <Text style={{ fontWeight: '800', color: '#fff' }}>Создать</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={stickySnapshotKindModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setStickySnapshotKindModalOpen(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center', padding: 20 }}
          onPress={() => setStickySnapshotKindModalOpen(false)}
        >
          <Pressable style={[styles.modalCard, { maxWidth: 420, alignSelf: 'center' }]} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>Вставить снимок</Text>
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 14, lineHeight: 18 }}>
              Выберите тип снимка, затем инструмент из пресетов рынка (как на экране «Рынки»).
            </Text>
            <Pressable
              style={{
                paddingVertical: 14,
                paddingHorizontal: 14,
                borderRadius: 12,
                marginBottom: 10,
                backgroundColor: colors.surfaceMuted,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
              }}
              onPress={() => {
                setStickySnapshotKindModalOpen(false);
                setPendingStickySnapshotKind('chart');
                setSnapshotInstrumentQuery('');
                setStickySnapshotInstrumentModalOpen(true);
              }}
            >
              <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>Снимок графика</Text>
              <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>Свечи 5 мин (последние точки)</Text>
            </Pressable>
            <Pressable
              style={{
                paddingVertical: 14,
                paddingHorizontal: 14,
                borderRadius: 12,
                marginBottom: 14,
                backgroundColor: colors.surfaceMuted,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
              }}
              onPress={() => {
                setStickySnapshotKindModalOpen(false);
                setPendingStickySnapshotKind('orderbook');
                setSnapshotInstrumentQuery('');
                setStickySnapshotInstrumentModalOpen(true);
              }}
            >
              <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>Снимок стакана</Text>
              <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>Заявки bid/ask (где доступно по API)</Text>
            </Pressable>
            <Pressable
              style={{ alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16 }}
              onPress={() => setStickySnapshotKindModalOpen(false)}
            >
              <Text style={{ fontWeight: '700', color: colors.muted }}>Отмена</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={stickySnapshotInstrumentModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setStickySnapshotInstrumentModalOpen(false);
          setPendingStickySnapshotKind(null);
          setSnapshotInstrumentQuery('');
        }}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'flex-end' }}
          onPress={() => {
            if (stickySnapshotLoading) return;
            setStickySnapshotInstrumentModalOpen(false);
            setPendingStickySnapshotKind(null);
            setSnapshotInstrumentQuery('');
          }}
        >
          <Pressable
            style={[
              styles.modalCard,
              {
                maxHeight: '88%',
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
                paddingBottom: Math.max(insets.bottom, 16),
                position: 'relative',
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 12 }}>
              {pendingStickySnapshotKind === 'orderbook' ? 'Инструмент для стакана' : 'Инструмент для графика'}
            </Text>
            <TextInput
              style={[styles.input, { marginBottom: 12 }]}
              placeholder="Поиск по названию или тикеру"
              placeholderTextColor={colors.muted}
              value={snapshotInstrumentQuery}
              onChangeText={setSnapshotInstrumentQuery}
              autoCorrect={false}
              autoCapitalize="none"
            />
            <FlatList
              data={snapshotInstrumentFiltered}
              keyExtractor={(item) => `${item.market}:${item.symbol}`}
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: winH * 0.5 }}
              {...androidFlatListPerf}
              renderItem={({ item }) => (
                <Pressable
                  style={{
                    paddingVertical: 12,
                    paddingHorizontal: 4,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: colors.border,
                  }}
                  onPress={() => void onStickySnapshotPickInstrument(item)}
                  disabled={stickySnapshotLoading}
                >
                  <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>{item.label}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>
                    {item.symbol} · {MARKET_TAB_LABEL[item.market]}
                  </Text>
                </Pressable>
              )}
            />
            {stickySnapshotLoading ? (
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: 0,
                  bottom: 0,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: modalSurface(colors.card),
                }}
              >
                <ActivityIndicator size="large" color={colors.blue} />
              </View>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={stickyTextStatsDetailOpen && stickyModal != null}
        transparent
        animationType="fade"
        onRequestClose={() => setStickyTextStatsDetailOpen(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center', padding: 20 }}
          onPress={() => setStickyTextStatsDetailOpen(false)}
        >
          <Pressable
            style={[styles.modalCard, { maxWidth: 400, alignSelf: 'center' }]}
            onPress={(e) => e.stopPropagation()}
          >
            {stickyModal ? (
              <>
                <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 4 }}>Статистика</Text>
                <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 14, lineHeight: 17 }}>
                  Страницы — приблизительно (~1800 знаков с пробелами на страницу).
                </Text>
                {(() => {
                  const st = computePlainTextStats(stickyModal.description);
                  const pages = approximatePagesFromChars(st.charsWithSpaces);
                  const rows: { label: string; value: string | number }[] = [
                    { label: 'Страниц (приблизительно)', value: st.charsWithSpaces === 0 ? 0 : pages },
                    { label: 'Слов', value: st.words },
                    { label: 'Знаков (без пробелов)', value: st.charsWithoutSpaces },
                    { label: 'Знаков (с пробелами)', value: st.charsWithSpaces },
                    { label: 'Абзацев', value: st.paragraphs },
                    { label: 'Строк', value: st.lines },
                  ];
                  return (
                    <View style={{ marginBottom: 16 }}>
                      {rows.map((row, i) => (
                        <View
                          key={row.label}
                          style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            gap: 12,
                            paddingVertical: 10,
                            borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth,
                            borderColor: colors.border,
                          }}
                        >
                          <Text style={{ flex: 1, fontSize: 15, color: colors.muted }}>{row.label}</Text>
                          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{row.value}</Text>
                        </View>
                      ))}
                    </View>
                  );
                })()}
                <Pressable
                  style={{
                    backgroundColor: colors.blue,
                    paddingVertical: 14,
                    borderRadius: 12,
                    alignItems: 'center',
                  }}
                  onPress={() => setStickyTextStatsDetailOpen(false)}
                >
                  <Text style={{ fontWeight: '800', color: '#fff' }}>Закрыть</Text>
                </Pressable>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <StickyBodyTextColorRingModal
        visible={stickyTextColorRingOpen && stickyModal != null}
        initialHex={
          stickyModal?.stickyBodyTextColor != null && stickyModal.stickyBodyTextColor.trim() !== ''
            ? stickyModal.stickyBodyTextColor
            : STICKY_BODY_TEXT_COLOR_DEFAULT
        }
        onClose={() => setStickyTextColorRingOpen(false)}
        onConfirm={(hex) => {
          const h = normalizeHexColorLoose(hex);
          setStickyModal((prev) =>
            prev ? { ...prev, stickyBodyTextColor: h === '#333333' ? undefined : h } : null
          );
          setStickyTextColorRingOpen(false);
        }}
        colors={{ blue: colors.blue, border: colors.border, surfaceElevated: colors.surfaceElevated }}
      />

      <Modal visible={quickBoardTableOpen} transparent animationType="fade" onRequestClose={() => setQuickBoardTableOpen(false)}>
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setQuickBoardTableOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>Таблица на доске</Text>
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 14, lineHeight: 18 }}>
              Максимум {BOARD_TABLE_MAX_DIM}×{BOARD_TABLE_MAX_DIM}. Отдельный блок на холсте (не стикер). Формулы в ячейках: =A2+B2,
              =SUM(A2:A5). Разверните блок двойным тапом для редактирования.
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 72 }}>Столбцов</Text>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                keyboardType="number-pad"
                value={quickBoardTableCols}
                onChangeText={setQuickBoardTableCols}
              />
              <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 48 }}>Строк</Text>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                keyboardType="number-pad"
                value={quickBoardTableRows}
                onChangeText={setQuickBoardTableRows}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                style={{ flex: 1, backgroundColor: colors.surfaceMuted, padding: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={() => setQuickBoardTableOpen(false)}
              >
                <Text style={{ fontWeight: '700', color: colors.text }}>Отмена</Text>
              </Pressable>
              <Pressable
                style={{ flex: 1, backgroundColor: colors.blue, padding: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={() => {
                  const c = parseInt(quickBoardTableCols.replace(/\D/g, ''), 10);
                  const r = parseInt(quickBoardTableRows.replace(/\D/g, ''), 10);
                  addBoardTableBlock(Number.isFinite(r) ? r : 4, Number.isFinite(c) ? c : 4);
                  setQuickBoardTableOpen(false);
                }}
              >
                <Text style={{ fontWeight: '800', color: '#fff' }}>Создать</Text>
              </Pressable>
            </View>
            <Pressable
              style={{
                marginTop: 14,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                paddingVertical: 12,
                borderRadius: 12,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
                backgroundColor: colors.surfaceMuted,
              }}
              onPress={() => {
                setQuickBoardTableOpen(false);
                void addBoardImageCard();
              }}
            >
              <Ionicons name="image-outline" size={22} color={colors.blue} />
              <Text style={{ fontWeight: '800', color: colors.text }}>Фото из галереи</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={newBoardModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setNewBoardModalOpen(false);
          setNewBoardStandardMode(true);
        }}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => {
            setNewBoardModalOpen(false);
            setNewBoardStandardMode(true);
          }}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 14 }}>Новая доска</Text>
            <Text style={styles.label}>Название</Text>
            <TextInput
              style={styles.input}
              placeholder="Например: Идеи, План…"
              placeholderTextColor={colors.muted}
              value={newBoardTitle}
              onChangeText={setNewBoardTitle}
            />
            <Pressable
              onPress={() => setNewBoardStandardMode((v) => !v)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                marginBottom: 10,
                paddingVertical: 10,
              }}
            >
              <Ionicons
                name={newBoardStandardMode ? 'checkbox-outline' : 'square-outline'}
                size={20}
                color={newBoardStandardMode ? colors.blue : colors.muted}
              />
              <Text style={{ color: colors.text, fontWeight: '700' }}>Стандартный режим</Text>
            </Pressable>
            {!newBoardStandardMode ? (
              <>
                <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 8, lineHeight: 17 }}>
                  Свои настройки: максимум {BOARD_CUSTOM_MAX_W}x{BOARD_CUSTOM_MAX_H}. Для такой доски всегда включается полная
                  рабочая зона и скрывается кнопка упрощенного режима.
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 56 }}>Ширина</Text>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    keyboardType="number-pad"
                    value={newBoardCustomWidth}
                    onChangeText={setNewBoardCustomWidth}
                    placeholder={`до ${BOARD_CUSTOM_MAX_W}`}
                    placeholderTextColor={colors.muted}
                  />
                  <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 52 }}>Высота</Text>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    keyboardType="number-pad"
                    value={newBoardCustomHeight}
                    onChangeText={setNewBoardCustomHeight}
                    placeholder={`до ${BOARD_CUSTOM_MAX_H}`}
                    placeholderTextColor={colors.muted}
                  />
                </View>
              </>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <Pressable
                style={{ flex: 1, backgroundColor: colors.surfaceMuted, padding: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={() => {
                  setNewBoardModalOpen(false);
                  setNewBoardStandardMode(true);
                  setNewBoardCustomWidth(String(BOARD_WORK_W));
                  setNewBoardCustomHeight(String(BOARD_WORK_H));
                }}
              >
                <Text style={{ fontWeight: '700', color: colors.text }}>Отмена</Text>
              </Pressable>
              <Pressable
                style={{ flex: 1, backgroundColor: colors.blue, padding: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={confirmCreateBoard}
              >
                <Text style={{ fontWeight: '800', color: '#fff' }}>Создать</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={boardCanvasBgModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setBoardCanvasBgModalOpen(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center', padding: 16 }}
          onPress={() => setBoardCanvasBgModalOpen(false)}
        >
          <Pressable
            style={[styles.modalCard, { maxHeight: '88%' }]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>
              Фон холста
            </Text>
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 10, lineHeight: 18 }}>
              Только для этой доски. В светлой и тёмной теме подбираются оттенки.
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              <Pressable
                onPress={() => setBoardCanvasBgTab('color')}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 12,
                  alignItems: 'center',
                  backgroundColor: boardCanvasBgTab === 'color' ? `${colors.blue}22` : colors.surfaceMuted,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: boardCanvasBgTab === 'color' ? colors.blue : colors.border,
                }}
              >
                <Text
                  style={{
                    fontWeight: '800',
                    fontSize: 14,
                    color: boardCanvasBgTab === 'color' ? colors.blue : colors.text,
                  }}
                >
                  Цветовые
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setBoardCanvasBgTab('texture')}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 12,
                  alignItems: 'center',
                  backgroundColor: boardCanvasBgTab === 'texture' ? `${colors.blue}22` : colors.surfaceMuted,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: boardCanvasBgTab === 'texture' ? colors.blue : colors.border,
                }}
              >
                <Text
                  style={{
                    fontWeight: '800',
                    fontSize: 14,
                    color: boardCanvasBgTab === 'texture' ? colors.blue : colors.text,
                  }}
                >
                  Текстуры
                </Text>
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 420 }}
            >
              {(boardCanvasBgTab === 'color' ? BOARD_CANVAS_COLOR_OPTIONS : BOARD_CANVAS_TEXTURE_OPTIONS).map(
                (opt) => {
                  const selected = (activeBoardRecord?.canvasBackgroundId ?? 'default') === opt.id;
                  const preview = isDark ? opt.dark : opt.light;
                  const isTexture = opt.kind === 'texture';
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => setActiveBoardCanvasBackground(opt.id)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 12,
                        paddingVertical: 12,
                        paddingHorizontal: 4,
                        borderRadius: 12,
                        marginBottom: 4,
                        backgroundColor: selected ? `${colors.blue}14` : 'transparent',
                      }}
                    >
                      <View
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 10,
                          overflow: 'hidden',
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: colors.border,
                          backgroundColor: preview,
                          position: 'relative',
                        }}
                      >
                        {isTexture ? (
                          <BoardCanvasTextureOverlay
                            width={44}
                            height={44}
                            pattern={opt.pattern}
                            isDark={isDark}
                          />
                        ) : null}
                      </View>
                      <Text style={{ flex: 1, fontSize: 16, fontWeight: '600', color: colors.text }}>
                        {opt.label}
                      </Text>
                      {selected ? <Ionicons name="checkmark-circle" size={24} color={colors.blue} /> : null}
                    </Pressable>
                  );
                }
              )}
            </ScrollView>
            <Pressable
              style={{
                marginTop: 12,
                paddingVertical: 14,
                borderRadius: 12,
                backgroundColor: colors.surfaceMuted,
                alignItems: 'center',
              }}
              onPress={() => setBoardCanvasBgModalOpen(false)}
            >
              <Text style={{ fontWeight: '800', color: colors.text }}>Закрыть</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <BoardWidgetPickerModal
        visible={boardWidgetPickerOpen}
        onClose={() => setBoardWidgetPickerOpen(false)}
        onSelect={appendBoardWidgetKind}
      />

      <Modal
        visible={boardEditSession != null}
        transparent
        animationType="fade"
        onRequestClose={() => setBoardEditSession(null)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setBoardEditSession(null)}
        >
          <Pressable style={[styles.modalCard, { maxHeight: '92%' }]} onPress={(e) => e.stopPropagation()}>
            <Pressable
              delayLongPress={520}
              onLongPress={confirmResetBoardObjectsLayout}
              style={({ pressed }) => ({ opacity: pressed ? 0.88 : 1, alignSelf: 'flex-start' })}
            >
              <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>Доска</Text>
            </Pressable>
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 12, lineHeight: 18 }}>
              Листайте доски горизонтально (с последней на первую по кругу). Список объектов — вертикальной
              прокруткой только в области списка. Удерживайте заголовок «Доска», чтобы собрать все объекты в центр
              рабочей зоны.
            </Text>
            {boardEditSession ? (
              <>
                <View
                  style={{ width: '100%' }}
                  onLayout={(e) => {
                    const w = Math.round(e.nativeEvent.layout.width);
                    if (w > 0 && w !== boardEditCarouselPageW) setBoardEditCarouselPageW(w);
                  }}
                >
                  {boardEditCarouselPageW > 0 ? (
                    <FlatList<{ key: string; board: BoardRecord }>
                      ref={boardEditCarouselListRef}
                      data={boardEditCarouselRing}
                      horizontal
                      pagingEnabled
                      scrollEnabled={boards.length > 1}
                      nestedScrollEnabled
                      keyboardShouldPersistTaps="handled"
                      showsHorizontalScrollIndicator={false}
                      decelerationRate="fast"
                      removeClippedSubviews={false}
                      extraData={boardEditSession}
                      keyExtractor={(it) => it.key}
                      getItemLayout={(_, index) => ({
                        length: boardEditCarouselPageW,
                        offset: boardEditCarouselPageW * index,
                        index,
                      })}
                      onMomentumScrollEnd={(ev) => {
                        if (boardEditCarouselSyncingRef.current) return;
                        const w = boardEditCarouselPageW;
                        if (w <= 0) return;
                        const n = boards.length;
                        if (n <= 1) {
                          const nb = boards[0];
                          if (nb) setBoardEditSession((s) => (s ? { ...s, boardId: nb.id } : s));
                          return;
                        }
                        const x = ev.nativeEvent.contentOffset.x;
                        const page = Math.min(n + 1, Math.max(0, Math.round(x / w)));
                        if (page === 0) {
                          const last = boards[n - 1]!;
                          setBoardEditSession((s) => (s ? { ...s, boardId: last.id } : s));
                          boardEditCarouselSyncingRef.current = true;
                          requestAnimationFrame(() => {
                            boardEditCarouselListRef.current?.scrollToOffset({
                              offset: n * w,
                              animated: false,
                            });
                            requestAnimationFrame(() => {
                              boardEditCarouselSyncingRef.current = false;
                            });
                          });
                          return;
                        }
                        if (page === n + 1) {
                          const first = boards[0]!;
                          setBoardEditSession((s) => (s ? { ...s, boardId: first.id } : s));
                          boardEditCarouselSyncingRef.current = true;
                          requestAnimationFrame(() => {
                            boardEditCarouselListRef.current?.scrollToOffset({
                              offset: w,
                              animated: false,
                            });
                            requestAnimationFrame(() => {
                              boardEditCarouselSyncingRef.current = false;
                            });
                          });
                          return;
                        }
                        const nb = boards[page - 1];
                        if (nb) setBoardEditSession((s) => (s ? { ...s, boardId: nb.id } : s));
                      }}
                      style={{ height: 428 }}
                      renderItem={({ item: { board: b } }) => {
                        const objs = boardEditObjectsForBoard(b);
                        const draftVal = boardEditSession.titleById[b.id] ?? b.title;
                        return (
                          <View
                            style={{ width: boardEditCarouselPageW, height: 428 }}
                            collapsable={false}
                          >
                            <Text style={styles.label}>Название</Text>
                            <TextInput
                              style={styles.input}
                              placeholder="Название доски"
                              placeholderTextColor={colors.muted}
                              value={draftVal}
                              onChangeText={(text) =>
                                setBoardEditSession((s) =>
                                  s ? { ...s, titleById: { ...s.titleById, [b.id]: text } } : s
                                )
                              }
                            />
                            {objs.length > 0 ? (
                              <>
                                <Text style={[styles.label, { marginTop: 4 }]}>Объекты на доске</Text>
                                <FlatList
                                  data={objs}
                                  keyExtractor={(row) => `${row.kind}:${row.id}`}
                                  style={{ flex: 1 }}
                                  nestedScrollEnabled
                                  keyboardShouldPersistTaps="handled"
                                  scrollEventThrottle={16}
                                  removeClippedSubviews={false}
                                  showsVerticalScrollIndicator
                                  bounces={Platform.OS === 'ios'}
                                  overScrollMode="never"
                                  contentContainerStyle={{ paddingBottom: 8 }}
                                  renderItem={({ item: row }) => (
                                    <View
                                      style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 8,
                                        paddingVertical: 8,
                                        paddingHorizontal: 8,
                                        marginBottom: 6,
                                        borderRadius: 10,
                                        backgroundColor: colors.surfaceMuted,
                                      }}
                                    >
                                      <Text
                                        style={{
                                          flex: 1,
                                          fontSize: 14,
                                          fontWeight: '600',
                                          color: colors.text,
                                        }}
                                        numberOfLines={2}
                                      >
                                        {row.title}
                                      </Text>
                                      <Pressable
                                        hitSlop={8}
                                        onPress={() =>
                                          previewBoardObjectFromEditModal(b.id, row.kind, row.id)
                                        }
                                        style={{ padding: 6 }}
                                      >
                                        <Ionicons name="eye-outline" size={22} color={colors.blue} />
                                      </Pressable>
                                      <Pressable
                                        hitSlop={8}
                                        onPress={() =>
                                          removeBoardObjectFromBoard(b.id, row.kind, row.id)
                                        }
                                        style={{ padding: 6 }}
                                      >
                                        <Ionicons name="trash-outline" size={22} color={colors.red} />
                                      </Pressable>
                                    </View>
                                  )}
                                />
                              </>
                            ) : null}
                          </View>
                        );
                      }}
                    />
                  ) : (
                    <View style={{ height: 428 }} />
                  )}
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'center',
                    alignItems: 'center',
                    marginTop: 14,
                    marginBottom: 6,
                    flexWrap: 'wrap',
                  }}
                >
                  {boards.map((b, i) => {
                    const active = i === boardEditIdx;
                    return (
                      <View
                        key={b.id}
                        style={{
                          height: 6,
                          borderRadius: 3,
                          marginHorizontal: 3,
                          marginVertical: 3,
                          width: active ? 22 : 6,
                          backgroundColor: active ? colors.blue : `${colors.muted}44`,
                        }}
                      />
                    );
                  })}
                </View>
              </>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
              <Pressable
                style={{ flex: 1, backgroundColor: colors.surfaceMuted, padding: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={() => setBoardEditSession(null)}
              >
                <Text style={{ fontWeight: '700', color: colors.text }}>Отмена</Text>
              </Pressable>
              <Pressable
                style={{ flex: 1, backgroundColor: colors.blue, padding: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={saveBoardTitleFromModal}
              >
                <Text style={{ fontWeight: '800', color: '#fff' }}>Сохранить</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={boardImagePreviewUri != null}
        transparent
        animationType="fade"
        onRequestClose={() => setBoardImagePreviewUri(null)}
      >
        <View style={{ flex: 1, backgroundColor: modalBackdrop }}>
          <Pressable
            style={{ position: 'absolute', top: 52, right: 16, zIndex: 10, padding: 8 }}
            onPress={() => setBoardImagePreviewUri(null)}
            accessibilityLabel="Закрыть просмотр"
          >
            <Ionicons name="close" size={30} color="#fff" />
          </Pressable>
          <Pressable
            style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
            onPress={() => setBoardImagePreviewUri(null)}
          >
            {boardImagePreviewUri ? (
              <ExpoImage
                source={{ uri: boardImagePreviewUri }}
                style={{ width: winW, height: winH * 0.82 }}
                contentFit="contain"
              />
            ) : null}
          </Pressable>
        </View>
      </Modal>

      <Modal visible={archiveModalOpen} transparent animationType="fade" onRequestClose={() => setArchiveModalOpen(false)}>
        <Pressable
          style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center' }}
          onPress={() => setArchiveModalOpen(false)}
        >
          <Pressable style={[styles.modalCard, { maxHeight: '82%' }]} onPress={(e) => e.stopPropagation()}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 }}>Архив досок</Text>
            <Text style={{ fontSize: 13, color: colors.muted, marginBottom: 14, lineHeight: 18 }}>
              Вкладки, которые вы закрыли крестиком. Иконки: вернуть или удалить.
            </Text>
            <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 380 }}>
              {archivedBoards.length === 0 ? (
                <Text style={{ color: colors.muted, textAlign: 'center', paddingVertical: 28 }}>Архив пуст</Text>
              ) : (
                archivedBoards.map((b) => (
                  <View
                    key={b.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingVertical: 12,
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.border,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontWeight: '800', color: colors.text }} numberOfLines={1}>
                        {b.title}
                      </Text>
                      <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }} numberOfLines={2}>
                        {boardCanvasObjectCount(b)} объектов · {b.edges.length} связей
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => restoreArchivedBoard(b.id)}
                      hitSlop={10}
                      accessibilityLabel="Вернуть доску"
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        backgroundColor: `${colors.blue}18`,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Ionicons name="arrow-undo-outline" size={24} color={colors.blue} />
                    </Pressable>
                    <Pressable
                      onPress={() => deleteArchivedBoardPermanently(b.id)}
                      hitSlop={10}
                      accessibilityLabel="Удалить доску навсегда"
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        backgroundColor: '#c6282818',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Ionicons name="trash-outline" size={24} color="#c62828" />
                    </Pressable>
                  </View>
                ))
              )}
            </ScrollView>
            <Pressable
              style={{
                marginTop: 16,
                paddingVertical: 14,
                borderRadius: 12,
                backgroundColor: colors.surfaceMuted,
                alignItems: 'center',
              }}
              onPress={() => setArchiveModalOpen(false)}
            >
              <Text style={{ fontWeight: '800', color: colors.text }}>Закрыть</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={eventModal.open}
        transparent
        animationType="fade"
        onRequestClose={() => setEventModal((s) => ({ ...s, open: false }))}
      >
        <View style={{ flex: 1, backgroundColor: modalBackdrop, justifyContent: 'center', paddingVertical: 12 }}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setEventModal((s) => ({ ...s, open: false }))}
            accessibilityRole="button"
            accessibilityLabel="Закрыть"
          />
          <View
            style={[
              styles.modalCard,
              {
                maxHeight: winH * 0.92,
                width: '100%',
                maxWidth: 440,
                alignSelf: 'center',
                overflow: 'hidden',
                zIndex: 1,
              },
            ]}
            collapsable={false}
          >
            <ScrollView
              ref={eventModalScrollRef}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
              nestedScrollEnabled
              bounces
              style={{ maxHeight: winH * 0.84 }}
              contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20), flexGrow: 0 }}
            >
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 14 }}>Событие и напоминание</Text>
            <Text style={styles.label}>Текст уведомления</Text>
            <TextInput
              style={styles.input}
              placeholder="Что напомнить"
              placeholderTextColor={colors.muted}
              value={eventModal.title}
              onChangeText={(t) => setEventModal((s) => ({ ...s, title: t }))}
            />
            <JournalReminderScheduleBlock
              draft={eventReminderDraft}
              onChange={setEventReminderDraft}
              timeWheelBlocksScrollRef={eventModalScrollRef}
              colors={{
                text: colors.text,
                muted: colors.muted,
                border: colors.border,
                blue: colors.blue,
                surfaceMuted: colors.surfaceMuted,
                surfaceElevated: colors.surfaceElevated,
              }}
            />
            {eventModal.showBoardExtras ? (
              <View
                style={{
                  marginTop: 14,
                  paddingTop: 14,
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: colors.border,
                }}
              >
                <Text style={{ fontWeight: '800', color: colors.text, marginBottom: 4 }}>Таблица на доске</Text>
                <Text style={{ fontSize: 12, color: colors.muted, marginBottom: 8, lineHeight: 17 }}>
                  По желанию. Максимум {BOARD_TABLE_MAX_DIM}×{BOARD_TABLE_MAX_DIM} ячеек.
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 72 }}>Столбцов</Text>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    keyboardType="number-pad"
                    value={String(eventModal.boardTableCols)}
                    onChangeText={(t) => {
                      const n = parseInt(t.replace(/\D/g, ''), 10);
                      setEventModal((s) => ({
                        ...s,
                        boardTableCols: Number.isFinite(n)
                          ? Math.min(BOARD_TABLE_MAX_DIM, Math.max(1, n))
                          : 1,
                      }));
                    }}
                  />
                  <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 13, width: 48 }}>Строк</Text>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    keyboardType="number-pad"
                    value={String(eventModal.boardTableRows)}
                    onChangeText={(t) => {
                      const n = parseInt(t.replace(/\D/g, ''), 10);
                      setEventModal((s) => ({
                        ...s,
                        boardTableRows: Number.isFinite(n)
                          ? Math.min(BOARD_TABLE_MAX_DIM, Math.max(1, n))
                          : 1,
                      }));
                    }}
                  />
                </View>
                <Pressable
                  style={{
                    backgroundColor: colors.surfaceMuted,
                    paddingVertical: 12,
                    borderRadius: 12,
                    alignItems: 'center',
                    marginBottom: 4,
                  }}
                  onPress={addBoardTableFromEventModal}
                >
                  <Text style={{ fontWeight: '800', color: colors.text }}>Создать таблицу на доске</Text>
                </Pressable>
                <Pressable
                  style={{
                    backgroundColor: colors.surfaceMuted,
                    paddingVertical: 12,
                    borderRadius: 12,
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'center',
                    gap: 8,
                    marginBottom: 4,
                  }}
                  onPress={() => void addBoardImageCard()}
                >
                  <Ionicons name="image-outline" size={20} color={colors.text} />
                  <Text style={{ fontWeight: '800', color: colors.text }}>Добавить фото на доску</Text>
                </Pressable>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                style={{ flex: 1, backgroundColor: colors.surfaceMuted, padding: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={() => setEventModal((s) => ({ ...s, open: false }))}
              >
                <Text style={{ fontWeight: '700', color: colors.text }}>Отмена</Text>
              </Pressable>
              <Pressable
                style={{ flex: 1, backgroundColor: colors.blue, padding: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={saveEvent}
              >
                <Text style={{ fontWeight: '800', color: '#fff' }}>Запланировать</Text>
              </Pressable>
            </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {undoDeletePayload ? (
        <View
          style={{
            position: 'absolute',
            left: 12,
            right: 12,
            bottom: Math.max(insets.bottom, 10) + 6,
            zIndex: 60,
            elevation: 14,
          }}
          pointerEvents="box-none"
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: 12,
              paddingHorizontal: 14,
              borderRadius: 14,
              backgroundColor: colors.surfaceElevated,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              shadowColor: '#000',
              shadowOpacity: 0.12,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 4 },
            }}
          >
            <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>
              Заметка удалена
            </Text>
            <Pressable onPress={undoDeleteNote} hitSlop={12} accessibilityRole="button" accessibilityLabel="Отменить удаление">
              <Text style={{ color: colors.blue, fontWeight: '800' }}>Отменить</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}
