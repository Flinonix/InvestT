import { Platform } from 'react-native';
import { normalizeHexColorLoose } from './hexColor';
import type { Market } from '../types';
import type { OrderBookSnapshot } from '../services/instrumentOrderBook';

/** Режим графика на стикере / в заметке (как на экране инструмента). */
export type JournalChartDisplayMode = 'line' | 'candle' | 'heikin' | 'bars';

/** Снимок свечей для отрисовки PriceChart без сети. */
export type JournalChartSnapshot = {
  mode: JournalChartDisplayMode;
  /** Подпись периода, напр. «День», «Все». */
  rangeLabel: string;
  capturedAt: string;
  candles: {
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume?: number;
  }[];
};

export type JournalTableSnapshot = {
  headers: string[];
  rows: string[][];
};

/** Фото из галереи; `uri` — путь в каталоге приложения (после копирования). */
export type JournalImageSnapshot = {
  uri: string;
  addedAt: string;
};

export type StickyEmbedKind = 'chart' | 'orderbook' | 'table' | 'image' | 'probability';

/** Сохранённые поля калькулятора теории вероятностей на стикере. */
export type ProbabilityCalculatorSnapshot = {
  presetId: string;
  fields: Record<string, string>;
};

/** Вложение: график, стакан, таблица, фото или калькулятор вероятностей — на доске и опционально в заметке. */
export type StickyEmbedPayload = {
  kind: StickyEmbedKind;
  chart?: JournalChartSnapshot;
  orderBook?: OrderBookSnapshot;
  table?: JournalTableSnapshot;
  image?: JournalImageSnapshot;
  /** kind === 'probability' */
  probability?: ProbabilityCalculatorSnapshot;
};

/** Одно вложение на стикере / в заметке (несколько штук на одном блоке). */
export type StickyEmbedItem = {
  id: string;
  payload: StickyEmbedPayload;
};

/** Блок калькулятора вероятностей на холсте доски (отдельно от стикеров). */
export type BoardMathBlock = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  snapshot: ProbabilityCalculatorSnapshot;
  pinned?: boolean;
};

/** Таблица на холсте доски (отдельно от стикеров), до 32×32, формулы как в Excel. */
export type BoardTableBlock = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  table: JournalTableSnapshot;
  pinned?: boolean;
};

/** Привязка к инструменту (рынок, тикер) для заметок и стикеров. */
export type JournalInstrumentRef = {
  market: Market;
  symbol: string;
  displaySymbol?: string;
  name?: string;
};

export type JournalContextSource = 'manual' | 'heatmap';

/** Снимок контекста с тепловой карты на момент создания. */
export type JournalHeatmapSnapshot = {
  source: 'heatmap';
  heatmapTitle: string;
  changePct: number;
  capturedAt: string;
  price?: number;
};

export type StickyContentMode = 'text' | 'numbered' | 'tasks' | 'document';

/** Вложенный PDF или Word на стикере-документе (`contentMode === 'document'`). */
export type JournalStickyDocumentFormat = 'pdf' | 'word';

export type JournalStickyDocument = {
  /** Локальный file:// путь в каталоге приложения. */
  uri: string;
  fileName: string;
  format: JournalStickyDocumentFormat;
  addedAt: string;
};

/** Начертание описания стикера (режим «текст» и текст под вложением). */
export type StickyBodyFontVariant = 'regular' | 'bold' | 'italic' | 'boldItalic';

/** Допустимые размеры шрифта описания (по умолчанию на доске — 13). */
export const STICKY_BODY_FONT_SIZES = [12, 13, 14, 16, 18, 20] as const;

/**
 * Гарнитура описания стикера. На Android часть имён заменена на generic (serif/sans-serif),
 * на iOS — системные шрифты вроде Times New Roman / Georgia.
 */
export type StickyBodyFontFamily = 'system' | 'serif' | 'georgia' | 'palatino' | 'sans' | 'mono';

export const STICKY_BODY_FONT_FAMILY_OPTIONS: {
  id: StickyBodyFontFamily;
  label: string;
  /** Подсказка с привычным именем шрифта */
  subtitle?: string;
}[] = [
  { id: 'system', label: 'Системный' },
  { id: 'serif', label: 'С засечками', subtitle: 'Times New Roman' },
  { id: 'georgia', label: 'Georgia' },
  { id: 'palatino', label: 'Palatino' },
  { id: 'sans', label: 'Без засечек', subtitle: 'Arial / Roboto' },
  { id: 'mono', label: 'Моноширинный', subtitle: 'Courier' },
];

/** Имя шрифта для React Native `fontFamily` (на Android часть имён недоступна — подставляем generic). */
export function stickyBodyFontFamilyResolve(id: StickyBodyFontFamily | undefined): string | undefined {
  switch (id ?? 'system') {
    case 'system':
      return undefined;
    case 'serif':
      return Platform.select({ ios: 'Times New Roman', android: 'serif', default: 'serif' });
    case 'georgia':
      return Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' });
    case 'palatino':
      return Platform.select({ ios: 'Palatino', android: 'serif', default: 'serif' });
    case 'sans':
      return Platform.select({ ios: 'Arial', android: 'sans-serif', default: 'sans-serif' });
    case 'mono':
      return Platform.select({ ios: 'Courier New', android: 'monospace', default: 'monospace' });
    default:
      return undefined;
  }
}

export type StickyLine = {
  id: string;
  text: string;
  /** только для contentMode === 'tasks' */
  done?: boolean;
};

/**
 * Дни недели в формате Expo `weekly` trigger: 1 = воскресенье … 7 = суббота.
 * @see https://docs.expo.dev/versions/latest/sdk/notifications/#weeklytriggerinput
 */
export type JournalWeekdayExpo = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type JournalEventRepeat =
  | { kind: 'once' }
  /** `skipWeekdays` — дни (Expo 1=вс…7=сб), когда уведомление не приходит; без поля — каждый день. */
  | { kind: 'daily'; skipWeekdays?: JournalWeekdayExpo[] }
  | { kind: 'weekly'; weekdays: JournalWeekdayExpo[] };

export type JournalNote = {
  id: string;
  title: string;
  body: string;
  color: string;
  /** Категория заметки; при отсутствии заметка отображается в «Все». */
  categoryId?: string;
  /** Закреплённая заметка всегда выше остальных во вкладке «Все». */
  pinned?: boolean;
  /** ISO — когда закрепили; порядок среди закреплённых по убыванию (новее выше). */
  pinnedAt?: string;
  createdAt: string;
  updatedAt: string;
  instrument?: JournalInstrumentRef;
  contextSource?: JournalContextSource;
  contextSnapshot?: JournalHeatmapSnapshot;
  /** Обычная заметка: текст; иначе нумерованные пункты или задачи. */
  contentMode?: StickyContentMode;
  lines?: StickyLine[];
  /** ISO — момент (один раз) или опорная дата/время для повторов (берутся часы и минуты локально). */
  reminderAt?: string;
  /** Режим повтора напоминания; без поля — как «один раз» для старых данных. */
  reminderRepeat?: JournalEventRepeat;
  /** @deprecated одно вложение — мигрирует в stickyEmbeds */
  stickyEmbed?: StickyEmbedPayload;
  /** Вложения (график, таблица, фото, формула…); при отсутствии читается stickyEmbed. */
  stickyEmbeds?: StickyEmbedItem[];
};

export type JournalNoteCategory = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

/** Папка в списке заметок (не категория фильтра): порядок задаётся `noteListLayout`. */
export type JournalNoteListFolder = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  /** Закреплённые папки показываются выше остальных в списке «Все». */
  pinned?: boolean;
  /** ISO — когда закрепили; порядок среди закреплённых папок по убыванию (новее выше). */
  pinnedAt?: string;
};

/**
 * Порядок строк в списке заметок: папка или заметка.
 * Заметки сразу после папки — внутри неё, пока не встретится другая папка или `root_zone`.
 * `root_zone` — всё после него до следующей папки считается корневыми заметками (папки «сверху»).
 */
export type JournalNoteListLayoutEntry =
  | { type: 'folder'; id: string }
  | { type: 'note'; id: string }
  | { type: 'root_zone' };

export type BoardCard = {
  id: string;
  /** Заголовок на стикере */
  title: string;
  /** Описание — при contentMode === 'text'; для списков дублирует строки при необходимости */
  description: string;
  /** Режим: обычный текст | нумерованные пункты | задачи с галочками */
  contentMode?: StickyContentMode;
  /** Строки для numbered / tasks */
  lines?: StickyLine[];
  /** Прикреплённый файл для режима `document`. */
  stickyDocument?: JournalStickyDocument;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  /** Закреплённый стикер нельзя перетаскивать. */
  pinned?: boolean;
  sourceNoteId?: string;
  instrument?: JournalInstrumentRef;
  contextSource?: JournalContextSource;
  contextSnapshot?: JournalHeatmapSnapshot;
  /** @deprecated одно вложение — мигрирует в stickyEmbeds */
  stickyEmbed?: StickyEmbedPayload;
  /** Несколько вложений на одном стикере; при отсутствии читается stickyEmbed. */
  stickyEmbeds?: StickyEmbedItem[];
  /**
   * Только рамка с фото (без оформления стикера). Ставится при добавлении фото с доски из меню/модалок;
   * стикер с фото из редактора — обычный блок без этого флага.
   */
  photoFrameOnly?: boolean;
  /** Размер шрифта поля «Описание» (текст и под вложением). Если не задан — 13. */
  stickyBodyFontSizePx?: number;
  /** Стиль шрифта описания. Если не задан — обычный. */
  stickyBodyFontVariant?: StickyBodyFontVariant;
  /** Гарнитура описания (Times, Georgia и т.д.). Если не задан — системная. */
  stickyBodyFontFamily?: StickyBodyFontFamily;
  /** Цвет текста описания (#RRGGBB). Если не задан — #333333. */
  stickyBodyTextColor?: string;
  /** Папка на доске: вложенные стикеры (не отдельные карты на холсте). */
  isFolder?: boolean;
  /** Элементы папки (полные BoardCard; x/y при вложении не используются). */
  folderItems?: BoardCard[];
  /**
   * Элемент папки: объект доски (график X–Y, блок формул, таблица), перенесённый с холста.
   * Для такого элемента позиции в payload игнорируются до извлечения на доску.
   */
  folderEmbedKind?: 'xyChart' | 'mathBlock' | 'boardTable';
  folderXyChart?: BoardXYChart;
  folderMathBlock?: BoardMathBlock;
  folderBoardTable?: BoardTableBlock;
  /** ISO — момент создания стикера (старые данные могут быть без поля). */
  createdAt?: string;
  /** ISO — последнее изменение. */
  updatedAt?: string;
};

/** Конец ребра связи на доске (стикер, график X–Y, блок формул, таблица). */
export type BoardEdgeEndpointKind = 'card' | 'xyChart' | 'mathBlock' | 'boardTable';

export type BoardEdge = {
  id: string;
  fromId: string;
  toId: string;
  /** По умолчанию `card` — совместимость со старыми данными. */
  fromKind?: BoardEdgeEndpointKind;
  toKind?: BoardEdgeEndpointKind;
};

/** Смещение при перетаскивании объекта доски (для линий связей). null — сброс. */
export type BoardEdgeDragOffsetPayload =
  | { kind: BoardEdgeEndpointKind; id: string; dx: number; dy: number }
  | null;

/** Тип графика на холсте доски (не стикер). */
export type BoardChartKind = 'line' | 'candle' | 'pie';

/** Свеча OHLC для доски. */
export type BoardChartCandle = {
  o: number;
  h: number;
  l: number;
  c: number;
  /** Подпись по оси X (опционально). */
  label?: string;
};

/** Сектор кругового (пончик) графика на доске. */
export type BoardChartPieSegment = {
  label: string;
  value: number;
  color: string;
};

/** Точка для пользовательского графика X–Y на доске (не стикер, не снимок инструмента). */
export type BoardXYChartPoint = { x: number; y: number };

/** Одна линия (ряд точек) на графике X–Y. */
export type BoardXYChartSeries = {
  id: string;
  /** Подпись в легенде. */
  label: string;
  strokeColor: string;
  points: BoardXYChartPoint[];
  /**
   * Серия создана жестом «новая линия с вершины» — первая точка совпадает с вершиной родительской линии.
   * Нужно, чтобы не плодить несколько таких веток с одной и той же вершины.
   */
  branchOrigin?: boolean;
  /** Скрыта с графика (легенда / переключатель видимости). */
  hidden?: boolean;
};

/** Отдельный график на холсте: линии X–Y, свечи или круговой. */
export type BoardXYChart = {
  id: string;
  title: string;
  /** Описание графика (подпись к данным). */
  description: string;
  /** По умолчанию линейный график (совместимость со старыми данными). */
  kind?: BoardChartKind;
  xAxisLabel: string;
  yAxisLabel: string;
  /**
   * Первая серия (совместимость со старыми данными без `series`).
   * При наличии `series` дублирует `series[0]`.
   */
  points: BoardXYChartPoint[];
  /** Для `kind === 'candle'`. */
  candles?: BoardChartCandle[];
  /** Для `kind === 'pie'`. */
  pieSegments?: BoardChartPieSegment[];
  x: number;
  y: number;
  w: number;
  h: number;
  /** Цвет первой линии (совместимость). */
  strokeColor: string;
  /** Несколько линий на одном графике; если отсутствует — используются только `points` и `strokeColor`. */
  series?: BoardXYChartSeries[];
  createdAt: string;
  updatedAt: string;
  /** Закреплённый график нельзя перетаскивать по доске (как стикер). */
  pinned?: boolean;
};

export type BoardEvent = {
  id: string;
  title: string;
  /** ISO 8601 — для «один раз» момент срабатывания; для повторов — дата/время с нужными локальными часами и минутами */
  at: string;
  /** Событие из виджета календаря на доске (привязка к конкретному виджету). */
  boardWidgetId?: string;
  /** Отметка «выполнено» в списке виджета-календаря (не влияет на напоминание). */
  calendarDone?: boolean;
  cardId?: string;
  noteId?: string;
  /** График X–Y / свечи / круговой на холсте (не стикер). Не сочетать с cardId. */
  xyChartId?: string;
  /** Вместе с cardId — напоминание привязано к вложению стикера (график, стакан, таблица, фото). */
  stickyEmbedTarget?: StickyEmbedKind;
  /** Конкретное вложение стикера (предпочтительнее stickyEmbedTarget при нескольких блоках одного типа). */
  stickyEmbedItemId?: string;
  /** Повтор; для старых данных считается «один раз». */
  repeat?: JournalEventRepeat;
};

/** @deprecated загрузка мигрирует в JournalPersistV2 */
export type JournalPersistV1 = {
  version: 1;
  notes: JournalNote[];
  cards: BoardCard[];
  edges: BoardEdge[];
  events: BoardEvent[];
};

/** Цветовые фоны холста (без текстуры). */
export const BOARD_CANVAS_COLOR_OPTIONS = [
  { id: 'default' as const, kind: 'color' as const, label: 'Как в приложении', light: '#e8ecf1', dark: '#1e2228' },
  { id: 'slate' as const, kind: 'color' as const, label: 'Сланец', light: '#cfd8dc', dark: '#263238' },
  { id: 'warm' as const, kind: 'color' as const, label: 'Тёплый', light: '#faf3e0', dark: '#2d2640' },
  { id: 'mint' as const, kind: 'color' as const, label: 'Мята', light: '#e8f5e9', dark: '#1b2e1f' },
  { id: 'lavender' as const, kind: 'color' as const, label: 'Лаванда', light: '#f3e5f5', dark: '#2a1f2e' },
  { id: 'paper' as const, kind: 'color' as const, label: 'Бумага', light: '#f5f5f0', dark: '#252520' },
  { id: 'ocean' as const, kind: 'color' as const, label: 'Океан', light: '#e3f2fd', dark: '#0d1b2a' },
  { id: 'sand' as const, kind: 'color' as const, label: 'Песок', light: '#efebe9', dark: '#3e2723' },
  { id: 'rose' as const, kind: 'color' as const, label: 'Розовый', light: '#fce4ec', dark: '#311b26' },
  { id: 'sky' as const, kind: 'color' as const, label: 'Небо', light: '#e1f5fe', dark: '#102a3a' },
  { id: 'charcoal' as const, kind: 'color' as const, label: 'Графит', light: '#eceff1', dark: '#181c20' },
  { id: 'forest' as const, kind: 'color' as const, label: 'Лес', light: '#e8f5e9', dark: '#142018' },
  { id: 'peach' as const, kind: 'color' as const, label: 'Персик', light: '#fff3e0', dark: '#2d2218' },
  { id: 'ink' as const, kind: 'color' as const, label: 'Тушь', light: '#eef1f5', dark: '#12151a' },
  { id: 'ivory' as const, kind: 'color' as const, label: 'Слоновая кость', light: '#fffff5', dark: '#232320' },
  { id: 'storm' as const, kind: 'color' as const, label: 'Буря', light: '#e8eaf0', dark: '#1a1d26' },
] as const;

/** Фоны с базовым цветом + текстурой. */
export const BOARD_CANVAS_TEXTURE_OPTIONS = [
  { id: 'tex_grid' as const, kind: 'texture' as const, label: 'Сетка', light: '#eef2f6', dark: '#1c2128', pattern: 'grid' as const },
  { id: 'tex_dots' as const, kind: 'texture' as const, label: 'Точки', light: '#f0f4f8', dark: '#1e232b', pattern: 'dots' as const },
  { id: 'tex_diagonal' as const, kind: 'texture' as const, label: 'Диагональ', light: '#edf1f5', dark: '#1a1f26', pattern: 'diagonal' as const },
  { id: 'tex_stripes' as const, kind: 'texture' as const, label: 'Рейки', light: '#f2f5f8', dark: '#1d2229', pattern: 'stripes' as const },
  { id: 'tex_cross' as const, kind: 'texture' as const, label: 'Перекрёсток', light: '#eceff3', dark: '#1b2026', pattern: 'cross' as const },
  { id: 'tex_graph' as const, kind: 'texture' as const, label: 'Миллиметровка', light: '#e8ecf2', dark: '#181d24', pattern: 'graph' as const },
  { id: 'tex_canvas' as const, kind: 'texture' as const, label: 'Холст', light: '#f1ede8', dark: '#221e1a', pattern: 'canvas' as const },
  { id: 'tex_speckle' as const, kind: 'texture' as const, label: 'Зерно', light: '#f5f3ef', dark: '#1f1e1c', pattern: 'speckle' as const },
  { id: 'tex_blueprint' as const, kind: 'texture' as const, label: 'Чертёж', light: '#e3ecf5', dark: '#152028', pattern: 'graph' as const },
  { id: 'tex_kraft' as const, kind: 'texture' as const, label: 'Крафт', light: '#ede6dc', dark: '#252018', pattern: 'canvas' as const },
  { id: 'tex_hex' as const, kind: 'texture' as const, label: 'Соты', light: '#eef1f5', dark: '#1c2026', pattern: 'hex' as const },
  { id: 'tex_brick' as const, kind: 'texture' as const, label: 'Кирпич', light: '#f0ebe6', dark: '#231c18', pattern: 'brick' as const },
  { id: 'tex_wave' as const, kind: 'texture' as const, label: 'Волны', light: '#e8f4f4', dark: '#152428', pattern: 'wave' as const },
  { id: 'tex_isometric' as const, kind: 'texture' as const, label: 'Изометрия', light: '#eceff4', dark: '#1a1e24', pattern: 'isometric' as const },
  { id: 'tex_fiber' as const, kind: 'texture' as const, label: 'Волокно', light: '#f2f0ec', dark: '#1e1d1b', pattern: 'fiber' as const },
] as const;

export type BoardCanvasTexturePattern = (typeof BOARD_CANVAS_TEXTURE_OPTIONS)[number]['pattern'];

/** Все варианты фона холста (цвет + текстура). */
export const BOARD_CANVAS_BACKGROUND_OPTIONS = [
  ...BOARD_CANVAS_COLOR_OPTIONS,
  ...BOARD_CANVAS_TEXTURE_OPTIONS,
] as const;

export type BoardCanvasBackgroundId = (typeof BOARD_CANVAS_BACKGROUND_OPTIONS)[number]['id'];

export function boardCanvasBackgroundColor(id: BoardCanvasBackgroundId | undefined, isDark: boolean): string {
  const key = id ?? 'default';
  const opt = BOARD_CANVAS_BACKGROUND_OPTIONS.find((o) => o.id === key);
  if (!opt) return isDark ? '#1e2228' : '#e8ecf1';
  return isDark ? opt.dark : opt.light;
}

/** Если выбран текстурированный фон — какой паттерн рисовать поверх заливки. */
export function boardCanvasBackgroundTexturePattern(
  id: BoardCanvasBackgroundId | undefined
): BoardCanvasTexturePattern | null {
  const key = id ?? 'default';
  const opt = BOARD_CANVAS_BACKGROUND_OPTIONS.find((o) => o.id === key);
  if (!opt || opt.kind !== 'texture') return null;
  return opt.pattern;
}

/** Одна доска: стикеры и связи только внутри неё. */
/** Штрих рисования по холсту (координаты в логике доски). */
export type BoardDrawingStroke = {
  id: string;
  tool: 'pen' | 'eraser';
  color: string;
  width: number;
  points: { x: number; y: number }[];
};

export type BoardWidgetKind =
  | 'portfolio_balance'
  | 'calculator'
  | 'quote_spark'
  | 'news_headlines'
  | 'weather'
  | 'watchlist'
  | 'clock'
  | 'economic_calendar';

/** Вариант отображения виджета «Часы» на доске. */
export type BoardClockVariant = 'time' | 'time_date' | 'time_seconds';

/** Визуальное оформление виджета «Часы» (корпус, акценты). */
export type BoardClockLook =
  | 'standard'
  | 'soft_inset'
  | 'framed'
  | 'split'
  | 'neon';

/** Режим мини-котировки на доске (двойной тап переключает). */
export type BoardQuoteViewMode = 'chart' | 'orderbook' | 'candle';

/** Слот погоды: геолокация или город с координатами (после геокодирования). */
export type BoardWeatherPlace = {
  label: string;
  geo?: boolean;
  lat?: number;
  lon?: number;
};

export type BoardWidgetConfig = {
  symbol?: string;
  city?: string;
  label?: string;
  /** Калькулятор: строка выражения / результат */
  calcDisplay?: string;
  /** Погода: список мест; geo — «рядом с вами» */
  weatherPlaces?: BoardWeatherPlace[];
  weatherPlaceIndex?: number;
  /** Инструмент рынка для новостей и котировок */
  instrument?: JournalInstrumentRef;
  quoteView?: BoardQuoteViewMode;
  /** Виджет «Часы»: стиль отображения */
  clockVariant?: BoardClockVariant;
  /** Виджет «Часы»: оформление */
  clockLook?: BoardClockLook;
};

export type BoardWidget = {
  id: string;
  kind: BoardWidgetKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Закреплённый виджет нельзя перетаскивать по доске. */
  pinned?: boolean;
  config?: BoardWidgetConfig;
};

/** Подобранные размеры по умолчанию для нового виджета на холсте. */
export function boardWidgetDefaultSize(kind: BoardWidgetKind): { w: number; h: number } {
  if (kind === 'calculator') return { w: 204, h: 92 };
  if (kind === 'economic_calendar') return { w: 228, h: 102 };
  if (kind === 'clock') return { w: 168, h: 96 };
  return { w: 178, h: 120 };
}

export type BoardRecord = {
  id: string;
  title: string;
  cards: BoardCard[];
  edges: BoardEdge[];
  /** Графики X–Y на холсте (отдельно от стикеров). */
  xyCharts: BoardXYChart[];
  /** Калькуляторы вероятностей на холсте (отдельно от стикеров). */
  mathBlocks: BoardMathBlock[];
  /** Таблицы на холсте (отдельно от стикеров). */
  boardTables: BoardTableBlock[];
  createdAt: string;
  updatedAt: string;
  /** Фон холста (рабочей области). */
  canvasBackgroundId?: BoardCanvasBackgroundId;
  /** Векторные штрихи рисования по холсту. */
  boardDrawings?: BoardDrawingStroke[];
  /** Виджеты на холсте (мини-панели). */
  boardWidgets?: BoardWidget[];
  /** Базовый размер рабочей зоны (кастомный режим). */
  baseWidth?: number;
  baseHeight?: number;
  /** Если true — не показываем кнопку облегчённого режима для этой доски. */
  disableSimplifiedToggle?: boolean;
};

/** Объекты на холсте для счётчиков (стикеры, графики, формулы, таблицы, виджеты). */
export function boardCanvasObjectCount(
  b: Pick<BoardRecord, 'cards' | 'xyCharts' | 'mathBlocks' | 'boardTables' | 'boardWidgets'>
): number {
  return (
    b.cards.length +
    b.xyCharts.length +
    (b.mathBlocks?.length ?? 0) +
    (b.boardTables?.length ?? 0) +
    (b.boardWidgets?.length ?? 0)
  );
}

export type JournalPersistV2 = {
  version: 2;
  notes: JournalNote[];
  noteCategories: JournalNoteCategory[];
  /** Папки в списке заметок (перетаскивание, вложенность через `noteListLayout`). */
  noteListFolders?: JournalNoteListFolder[];
  /** Линейный порядок: после строки `folder` следующие `note` до следующей `folder` — внутри папки. */
  noteListLayout?: JournalNoteListLayoutEntry[];
  events: BoardEvent[];
  /** Открытые доски (вкладки), порядок = порядок вкладок */
  boards: BoardRecord[];
  activeBoardId: string;
  /** Закрытые вкладки — архив */
  archivedBoards: BoardRecord[];
};

export type JournalPersist = JournalPersistV2;

export const STICKY_PALETTE = ['#fff9c4', '#ffccbc', '#c8e6c9', '#bbdefb', '#e1bee7', '#f0f4c3'];

const STICKY_BODY_SIZE_SET = new Set<number>(STICKY_BODY_FONT_SIZES);

/** Цвет текста описания стикера по умолчанию (тёмно-серый). */
export const STICKY_BODY_TEXT_COLOR_DEFAULT = '#333333';

/** Стили для текста описания стикера на доске и в редакторе. */
export function stickyDescriptionTextStyle(card: {
  stickyBodyFontSizePx?: number;
  stickyBodyFontVariant?: StickyBodyFontVariant;
  stickyBodyFontFamily?: StickyBodyFontFamily;
  stickyBodyTextColor?: string;
}): {
  fontSize: number;
  lineHeight: number;
  fontWeight: '400' | '700';
  fontStyle: 'normal' | 'italic';
  fontFamily?: string;
  color: string;
} {
  const raw = card.stickyBodyFontSizePx;
  const rounded = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : NaN;
  const fontSize = STICKY_BODY_SIZE_SET.has(rounded) ? rounded : 13;
  const v = card.stickyBodyFontVariant ?? 'regular';
  const fontWeight: '400' | '700' = v === 'bold' || v === 'boldItalic' ? '700' : '400';
  const fontStyle: 'normal' | 'italic' = v === 'italic' || v === 'boldItalic' ? 'italic' : 'normal';
  const lineHeight = Math.round(fontSize * 1.42);
  const fontFamily = stickyBodyFontFamilyResolve(card.stickyBodyFontFamily);
  const color = normalizeHexColorLoose(card.stickyBodyTextColor ?? STICKY_BODY_TEXT_COLOR_DEFAULT);
  return { fontSize, lineHeight, fontWeight, fontStyle, color, ...(fontFamily ? { fontFamily } : {}) };
}

export function emptyJournal(): JournalPersistV2 {
  const now = new Date().toISOString();
  const id = `b-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    version: 2,
    notes: [],
    noteCategories: [],
    noteListFolders: [],
    noteListLayout: [],
    events: [],
    boards: [
      {
        id,
        title: 'Доска',
        cards: [],
        edges: [],
        xyCharts: [],
        mathBlocks: [],
        boardTables: [],
        boardWidgets: [],
        createdAt: now,
        updatedAt: now,
      },
    ],
    activeBoardId: id,
    archivedBoards: [],
  };
}

/** Добавить стикер на активную доску (из хуков «На доску»). */
export function appendCardToActiveBoard(data: JournalPersistV2, card: BoardCard): JournalPersistV2 {
  const now = new Date().toISOString();
  return {
    ...data,
    boards: data.boards.map((b) =>
      b.id === data.activeBoardId ? { ...b, cards: [...b.cards, card], updatedAt: now } : b
    ),
  };
}
