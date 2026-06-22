import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  Image,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  type TextStyle,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HintsSurfaceText } from '../components/HintsSurfaceText';
import { usePortfolio } from '../context/PortfolioContext';
import { usePrefs } from '../context/PrefsContext';
import { useTheme } from '../context/ThemeContext';
import { useWatchlist } from '../context/WatchlistContext';
import { scheduleNewsDigestReminder } from '../services/newsNotifications';
import { fetchGoogleNewsRss, formatNewsFetchError, type RssNewsItem } from '../services/newsRss';
import {
  loadBlockedDomains,
  loadBookmarks,
  loadCustomQueries,
  loadDigestEnabled,
  loadFeedCache,
  saveBlockedDomains,
  saveCustomQueries,
  saveDigestEnabled,
  saveFeedCache,
  removeBookmark,
  toggleBookmark,
  type NewsBookmark,
  type NewsCustomQueries,
} from '../services/newsUserData';
import { cardBase, raisedRow } from '../theme/viewStyles';
import {
  filterNewsByBlockedDomains,
  filterNewsByPortfolioKeywords,
  formatNewsMetaLine,
  normalizeNewsPreviewText,
  onlyRecent24h,
} from '../utils/newsFormat';
import { hapticLight, hapticSuccess } from '../utils/haptics';
import { buildNewsCategoryList, type NewsCategoryDef } from './news/NewsCategories';
import type { MainDrawerParamList } from '../navigation/RootNavigator';

const AnimatedPager = Animated.createAnimatedComponent(GHScrollView);

/** Открытие FAB — пружина; закрытие — timing, чтобы затемнение и кнопки шли в одном темпе. */
const FAB_SPRING_OPEN = { tension: 78, friction: 11 } as const;
const FAB_CLOSE_MS = 200;

type HorizontalPagerRef = { scrollTo: (o: { x: number; y: number; animated?: boolean }) => void };

/**
 * Заголовок рубрики по offset пейджера: не трогает родителя на каждом scroll-событии
 * (иначе тяжёлый NewsScreen отстаёт и подпись «догоняет» свайп на секунды).
 */
function NewsPagerSectionTitle({
  scrollX,
  windowWidth,
  labels,
  style,
}: {
  scrollX: Animated.Value;
  windowWidth: number;
  labels: string[];
  style: TextStyle | TextStyle[];
}) {
  const [index, setIndex] = useState(0);

  const pageFromOffset = useCallback(
    (x: number) => {
      const w = Math.max(1, windowWidth);
      const max = Math.max(0, labels.length - 1);
      const page = Math.round(x / w);
      return Math.min(max, Math.max(0, page));
    },
    [windowWidth, labels.length]
  );

  useLayoutEffect(() => {
    const id = scrollX.addListener(({ value }) => {
      const next = pageFromOffset(value);
      setIndex((prev) => (prev === next ? prev : next));
    });
    const raw = scrollX as unknown as { _value?: number };
    if (typeof raw._value === 'number') {
      setIndex(pageFromOffset(raw._value));
    }
    return () => {
      scrollX.removeListener(id);
    };
  }, [scrollX, pageFromOffset]);

  useEffect(() => {
    setIndex((i) => Math.min(labels.length - 1, Math.max(0, i)));
  }, [labels.length]);

  return (
    <Text style={style} numberOfLines={1}>
      {labels[index] ?? ''}
    </Text>
  );
}

const TICKER_CARD_W = 260;
const TICKER_CARD_GAP_X = 6;
const TICKER_STEP_W = TICKER_CARD_W + TICKER_CARD_GAP_X * 2;

type NewsCategorySlideProps = {
  category: NewsCategoryDef;
  items: RssNewsItem[];
  error: string | null;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onRetryLoad: () => void;
  headerPad: number;
  colors: ReturnType<typeof useTheme>['colors'];
  isDark: boolean;
  portfolioFilterEmpty: boolean;
  bookmarkedLinks: Set<string>;
  onToggleBookmark: (item: RssNewsItem) => void;
  onShareItem: (item: RssNewsItem) => void;
  onOpenArticle: (url: string) => void;
  /** Вертикальный offset ленты: для показа «Обновлено…» при pull-to-refresh. */
  onVerticalScroll?: (offsetY: number) => void;
};

function NewsCategorySlide({
  category,
  items,
  error,
  loading,
  refreshing,
  onRefresh,
  onRetryLoad,
  headerPad,
  colors,
  isDark,
  portfolioFilterEmpty,
  bookmarkedLinks,
  onToggleBookmark,
  onShareItem,
  onOpenArticle,
  onVerticalScroll,
}: NewsCategorySlideProps) {
  const { tokens, typography, softUi } = useTheme();
  const tickerX = useRef(new Animated.Value(0)).current;
  const tickerAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const [tickerViewportW, setTickerViewportW] = useState(0);

  const tickerItems = useMemo(() => onlyRecent24h(items).slice(0, 8), [items]);
  const tickerRunItems = useMemo(() => [...tickerItems, ...tickerItems], [tickerItems]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        slideInner: { paddingHorizontal: tokens.space.md, paddingTop: 0 },
        /** Горизонтальный тикер без тяжёлой карточной подложки */
        tickerViewport: {
          marginTop: 0,
          marginBottom: tokens.space.sm,
          overflow: 'hidden',
        },
        tickerRow: { flexDirection: 'row', alignItems: 'center' },
        tickerCard: {
          width: TICKER_CARD_W,
          marginHorizontal: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
        },
        tickerThumb: {
          width: 42,
          height: 42,
          borderRadius: tokens.radii.sm,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.card,
        },
        tickerTextCol: { flex: 1, gap: tokens.space.xs },
        card: {
          ...cardBase(colors, isDark, tokens, softUi),
          padding: tokens.space.lg,
          marginBottom: tokens.space.sm,
          flexDirection: 'row',
          gap: tokens.space.md,
          alignItems: 'flex-start',
        },
        cardThumb: {
          width: 68,
          height: 68,
          borderRadius: tokens.radii.md,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        cardTextCol: { flex: 1, gap: tokens.space.xs + tokens.space.xs / 2, minWidth: 0 },
        cardActions: { alignItems: 'center', gap: tokens.space.sm, paddingTop: tokens.space.xs },
        err: { color: colors.red, textAlign: 'center', paddingHorizontal: tokens.space.xxl },
        retry: {
          marginTop: tokens.space.sm,
          paddingHorizontal: tokens.space.lg,
          paddingVertical: tokens.space.sm,
          borderRadius: tokens.radii.lg,
          backgroundColor: colors.blue,
        },
        retryText: { color: '#fff', fontWeight: '700' },
        emptySlide: { color: colors.muted, paddingHorizontal: tokens.space.md },
      }),
    [colors, isDark, tokens, softUi]
  );

  useEffect(() => {
    if (tickerAnimRef.current) {
      tickerAnimRef.current.stop();
      tickerAnimRef.current = null;
    }
    if (tickerItems.length === 0 || tickerViewportW <= 0) {
      tickerX.setValue(0);
      return;
    }
    const cycleDistance = tickerItems.length * TICKER_STEP_W;
    tickerX.setValue(0);
    const duration = Math.max(12000, Math.round(cycleDistance * 18));
    const anim = Animated.loop(
      Animated.timing(tickerX, {
        toValue: -cycleDistance,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    tickerAnimRef.current = anim;
    anim.start();
    return () => {
      anim.stop();
      tickerAnimRef.current = null;
    };
  }, [tickerItems, tickerViewportW, tickerX]);

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{
        paddingTop: headerPad,
        paddingBottom: tokens.space.xxxxxl * 2 + tokens.space.xxl + tokens.space.fab + tokens.space.lg,
      }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} />}
      keyboardShouldPersistTaps="handled"
      onScroll={
        onVerticalScroll
          ? (e) => onVerticalScroll(e.nativeEvent.contentOffset.y)
          : undefined
      }
      scrollEventThrottle={onVerticalScroll ? 16 : undefined}
    >
      <View style={styles.slideInner}>
        <View style={styles.tickerViewport} onLayout={(e) => setTickerViewportW(e.nativeEvent.layout.width)}>
          {tickerRunItems.length > 0 ? (
            <Animated.View style={[styles.tickerRow, { transform: [{ translateX: tickerX }] }]}>
              {tickerRunItems.map((item, i) => (
                <Pressable
                  key={`${category.id}-${item.link}-${i}`}
                  style={({ pressed }) => [styles.tickerCard, pressed && { opacity: 0.88 }]}
                  onPress={() => {
                    void onOpenArticle(item.link);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.title}. ${formatNewsMetaLine(item)}`}
                >
                  {item.imageUrl ? (
                    <Image source={{ uri: item.imageUrl }} style={styles.tickerThumb} resizeMode="cover" />
                  ) : (
                    <View style={[styles.tickerThumb, { alignItems: 'center', justifyContent: 'center' }]}>
                      <Ionicons name="flash-outline" size={16} color={colors.blue} />
                    </View>
                  )}
                  <View style={styles.tickerTextCol}>
                    <Text numberOfLines={2} style={typography.newsTickerTitle}>
                      {item.title}
                    </Text>
                    <Text style={typography.newsMetaLine} numberOfLines={1}>
                      {formatNewsMetaLine(item)}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </Animated.View>
          ) : (
            <Text style={[typography.bodyMuted, styles.emptySlide]}>Нет свежих новостей за сутки.</Text>
          )}
        </View>

        {error ? (
          <View style={{ marginBottom: tokens.space.lg }}>
            <Text style={[typography.bodySmall, styles.err]}>{error}</Text>
            <Pressable style={styles.retry} onPress={() => void onRetryLoad()}>
              <Text style={styles.retryText}>Повторить</Text>
            </Pressable>
          </View>
        ) : null}

        {portfolioFilterEmpty ? (
          <Text style={[typography.bodyMuted, { marginBottom: tokens.space.md }]}>
            Нет статей с упоминанием тикеров из портфеля и избранного. Добавьте бумаги или отключите фильтр «Портфель».
          </Text>
        ) : null}

        {items.map((item, i) => {
          const bm = bookmarkedLinks.has(item.link);
          return (
            <View key={`${category.id}-${item.link}-${i}`} style={styles.card}>
              <Pressable
                style={{ flex: 1, flexDirection: 'row', gap: tokens.space.md, minWidth: 0 }}
                onPress={() => onOpenArticle(item.link)}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}. ${formatNewsMetaLine(item)}`}
              >
                <View style={styles.cardThumb}>
                  {item.imageUrl ? (
                    <Image source={{ uri: item.imageUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  ) : (
                    <Ionicons name="newspaper-outline" size={22} color={colors.blue} />
                  )}
                </View>
                <View style={styles.cardTextCol}>
                  <Text style={typography.newsArticleTitle}>{item.title}</Text>
                  <Text style={typography.newsMetaLine} numberOfLines={1}>
                    {formatNewsMetaLine(item)}
                  </Text>
                  {item.description ? (
                    <Text style={typography.newsPreview} numberOfLines={2}>
                      {normalizeNewsPreviewText(item.description)}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
              <View style={styles.cardActions}>
                <Pressable
                  onPress={() => onToggleBookmark(item)}
                  accessibilityLabel={bm ? 'Убрать из сохранённых' : 'Сохранить статью'}
                  hitSlop={8}
                >
                  <Ionicons name={bm ? 'star' : 'star-outline'} size={22} color={bm ? colors.blue : colors.muted} />
                </Pressable>
                <Pressable
                  onPress={() => onShareItem(item)}
                  accessibilityLabel="Поделиться"
                  hitSlop={8}
                >
                  <Ionicons name="share-outline" size={20} color={colors.muted} />
                </Pressable>
              </View>
            </View>
          );
        })}

        {!loading && items.length === 0 && !error && !portfolioFilterEmpty ? (
          <Text style={typography.bodyMuted}>Нет записей.</Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

function BookmarksPanel({
  bookmarks,
  onOpen,
  onRemove,
  onShare,
}: {
  bookmarks: NewsBookmark[];
  onOpen: (url: string) => void;
  onRemove: (link: string) => void;
  onShare: (b: NewsBookmark) => void;
}) {
  const { colors, isDark, tokens, typography, softUi } = useTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        row: {
          ...raisedRow(colors, isDark, tokens, softUi),
          padding: tokens.space.md,
          marginBottom: tokens.space.sm,
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: tokens.space.sm,
        },
        title: { ...typography.newsArticleTitle, flex: 1 },
        meta: { ...typography.newsMetaLine, marginTop: tokens.space.xs },
        actions: { flexDirection: 'row', gap: tokens.space.sm, alignItems: 'center' },
      }),
    [colors, isDark, tokens, typography, softUi]
  );

  if (bookmarks.length === 0) {
    return <Text style={[typography.bodyMuted, { paddingHorizontal: tokens.space.lg }]}>Пока нет сохранённых статей.</Text>;
  }

  return (
    <>
      {bookmarks.map((b) => (
        <View key={b.link} style={styles.row}>
          <Pressable style={{ flex: 1 }} onPress={() => onOpen(b.link)}>
            <Text style={styles.title} numberOfLines={3}>
              {b.title}
            </Text>
            {b.source ? <Text style={styles.meta}>{b.source}</Text> : null}
          </Pressable>
          <View style={styles.actions}>
            <Pressable onPress={() => onShare(b)} hitSlop={8}>
              <Ionicons name="share-outline" size={20} color={colors.muted} />
            </Pressable>
            <Pressable onPress={() => onRemove(b.link)} hitSlop={8}>
              <Ionicons name="trash-outline" size={20} color={colors.red} />
            </Pressable>
          </View>
        </View>
      ))}
    </>
  );
}

function NewsSettingsModal({
  visible,
  onClose,
  blockedText,
  setBlockedText,
  custom,
  setCustom,
  digestEnabled,
  setDigestEnabled,
  onSave,
}: {
  visible: boolean;
  onClose: () => void;
  blockedText: string;
  setBlockedText: (s: string) => void;
  custom: NewsCustomQueries;
  setCustom: (q: NewsCustomQueries) => void;
  digestEnabled: boolean;
  setDigestEnabled: (v: boolean) => void;
  onSave: () => void;
}) {
  const { colors, tokens, typography, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        backdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'flex-end',
        },
        sheet: {
          backgroundColor: modalSurface(colors.card),
          borderTopLeftRadius: tokens.radii.xxl,
          borderTopRightRadius: tokens.radii.xxl,
          padding: tokens.space.lg,
          paddingBottom: tokens.space.lg + insets.bottom,
          maxHeight: '88%',
          borderWidth: 1,
          borderColor: colors.border,
        },
        title: { ...typography.title, marginBottom: tokens.space.sm },
        label: { ...typography.label, marginTop: tokens.space.md },
        input: {
          marginTop: tokens.space.xs,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: tokens.radii.md,
          padding: tokens.space.sm,
          color: colors.text,
          backgroundColor: colors.surfaceMuted,
          minHeight: tokens.controls.minHeightInput,
        },
        hint: { ...typography.caption, marginTop: tokens.space.xs },
        row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: tokens.space.lg },
        saveBtn: {
          marginTop: tokens.space.xl,
          backgroundColor: colors.blue,
          paddingVertical: tokens.space.md,
          borderRadius: tokens.radii.md,
          alignItems: 'center',
          minHeight: tokens.controls.minHeightButton,
          justifyContent: 'center',
        },
        saveText: { color: '#fff', fontWeight: '800', fontSize: 16 },
      }),
    [colors, insets.bottom, tokens, typography, modalBackdrop, modalSurface]
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.title}>Настройки новостей</Text>
          <Text style={styles.label}>Скрыть источники (домены через запятую)</Text>
          <TextInput
            style={styles.input}
            value={blockedText}
            onChangeText={setBlockedText}
            placeholder="например: example.com, news.ru"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <HintsSurfaceText style={styles.hint}>Статьи с этих доменов не показываются в ленте.</HintsSurfaceText>

          <Text style={styles.label}>Свой запрос 1</Text>
          <TextInput
            style={styles.input}
            value={custom.query1}
            onChangeText={(query1) => setCustom({ ...custom, query1 })}
            placeholder="Поисковая строка для Google News"
            placeholderTextColor={colors.muted}
          />
          <TextInput
            style={[styles.input, { minHeight: tokens.controls.minHeightInput - 8 }]}
            value={custom.label1}
            onChangeText={(label1) => setCustom({ ...custom, label1 })}
            placeholder="Подпись вкладки (необязательно)"
            placeholderTextColor={colors.muted}
          />

          <Text style={styles.label}>Свой запрос 2</Text>
          <TextInput
            style={styles.input}
            value={custom.query2}
            onChangeText={(query2) => setCustom({ ...custom, query2 })}
            placeholder="Вторая пользовательская лента"
            placeholderTextColor={colors.muted}
          />
          <TextInput
            style={[styles.input, { minHeight: tokens.controls.minHeightInput - 8 }]}
            value={custom.label2}
            onChangeText={(label2) => setCustom({ ...custom, label2 })}
            placeholder="Подпись вкладки (необязательно)"
            placeholderTextColor={colors.muted}
          />

          <View style={styles.row}>
            <Text style={typography.body}>Напоминание каждый день в 9:00</Text>
            <Switch
              value={digestEnabled}
              onValueChange={setDigestEnabled}
              trackColor={{ false: colors.border, true: `${colors.blue}88` }}
              thumbColor={digestEnabled ? colors.blue : colors.muted}
            />
          </View>
          <HintsSurfaceText style={styles.hint}>Нужно разрешение на уведомления.</HintsSurfaceText>

          <Pressable
            style={styles.saveBtn}
            onPress={onSave}
          >
            <Text style={styles.saveText}>Сохранить</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function NewsScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<MainDrawerParamList, 'News'>>();
  const { colors, isDark, tokens, typography, softUi } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { holdings } = usePortfolio();
  const { items: watchlistItems } = useWatchlist();
  const { newsOnlyPortfolioWatchlist, setNewsOnlyPortfolioWatchlist } = usePrefs();

  const pagePagerRef = useRef<React.ComponentRef<typeof AnimatedPager>>(null);
  const scrollX = useRef(new Animated.Value(0)).current;

  const [customQueries, setCustomQueries] = useState<NewsCustomQueries>({
    query1: '',
    query2: '',
    label1: '',
    label2: '',
  });
  const [bookmarks, setBookmarks] = useState<NewsBookmark[]>([]);
  const [blockedDomains, setBlockedDomains] = useState<string[]>([]);
  const [blockedText, setBlockedText] = useState('');
  const [digestEnabled, setDigestEnabled] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [feeds, setFeeds] = useState<Record<string, RssNewsItem[]>>({});
  const [pageIndex, setPageIndex] = useState(0);
  const pageIndexRef = useRef(pageIndex);
  pageIndexRef.current = pageIndex;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [viewMode, setViewMode] = useState<'feed' | 'saved'>('feed');
  const [fabOpen, setFabOpen] = useState(false);
  /** Временная рубрика при открытии из виджета ежедневника. */
  const [newsFromWidget, setNewsFromWidget] = useState<{ query: string; label: string } | null>(null);
  const fabExpand = useRef(new Animated.Value(0)).current;
  /** Не даём toggle/меню накладываться на двух анимациях сразу (рваные нажатия). */
  const fabAnimatingRef = useRef(false);
  /** Показ строки «Обновлено…» при pull / во время refresh (не висит в шапке постоянно). */
  const metaRevealAnim = useRef(new Animated.Value(0)).current;

  const categoryList = useMemo((): NewsCategoryDef[] => {
    const base = buildNewsCategoryList(customQueries);
    if (newsFromWidget) {
      return [
        {
          id: '__journal_widget',
          label: newsFromWidget.label,
          query: newsFromWidget.query,
        },
        ...base,
      ];
    }
    return base;
  }, [customQueries, newsFromWidget]);
  const categoryLabels = useMemo(() => categoryList.map((c) => c.label), [categoryList]);
  const PAGE_COUNT = categoryList.length;

  const portfolioTickers = useMemo(() => {
    const s = new Set<string>();
    for (const h of holdings) {
      if (h.quantity > 0) {
        s.add(h.displaySymbol.toUpperCase());
        s.add(h.symbol.toUpperCase());
      }
    }
    for (const w of watchlistItems) {
      s.add(w.displaySymbol.toUpperCase());
      s.add(w.symbol.toUpperCase());
    }
    return [...s].filter((t) => t.length >= 2);
  }, [holdings, watchlistItems]);

  const bookmarkedSet = useMemo(() => new Set(bookmarks.map((b) => b.link)), [bookmarks]);

  const w = Math.max(1, windowWidth);

  /** Запас до первого onLayout шапки (оверлей absolute). Без верхних кнопок — только мета + заголовок рубрики + точки. */
  const headerContentPadFallback = useMemo(
    () => Math.max(8, insets.top) + 44 + 8,
    [insets.top]
  );
  const [headerBarHeight, setHeaderBarHeight] = useState(0);
  const headerPadForContent =
    headerBarHeight > 0 ? headerBarHeight : headerContentPadFallback;

  /** Без listener: заголовок рубрики читает scrollX в NewsPagerSectionTitle (без ре-рендера всего экрана). */
  const onPagerScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
        useNativeDriver: false,
      }),
    [scrollX]
  );

  const dotOpacities = useMemo(() => {
    return categoryList.map((_, i) =>
      scrollX.interpolate({
        inputRange: [(i - 1) * w, i * w, (i + 1) * w],
        outputRange: [0.35, 1, 0.35],
        extrapolate: 'clamp',
      })
    );
  }, [scrollX, w, categoryList.length]);

  const hydrateUserData = useCallback(async () => {
    const [bm, blocked, custom, digest, cached] = await Promise.all([
      loadBookmarks(),
      loadBlockedDomains(),
      loadCustomQueries(),
      loadDigestEnabled(),
      loadFeedCache(),
    ]);
    setBookmarks(bm);
    setBlockedDomains(blocked);
    setBlockedText(blocked.join(', '));
    setCustomQueries(custom);
    setDigestEnabled(digest);
    if (cached?.feeds && Object.keys(cached.feeds).length > 0) {
      setFeeds(cached.feeds);
      setLastUpdatedAt(cached.updatedAt);
      setFromCache(true);
    }
  }, []);

  useEffect(() => {
    void hydrateUserData();
  }, [hydrateUserData]);

  useEffect(() => {
    const p = route.params;
    if (!p || typeof p !== 'object') return;
    const raw = p as { focusInstrumentQuery?: string; focusInstrumentLabel?: string };
    const q = raw.focusInstrumentQuery;
    const lbl = raw.focusInstrumentLabel;
    if (typeof q === 'string' && q.trim()) {
      setNewsFromWidget({
        query: q.trim(),
        label: typeof lbl === 'string' && lbl.trim() ? lbl.trim() : 'С виджета',
      });
      navigation.setParams({ focusInstrumentQuery: undefined, focusInstrumentLabel: undefined } as never);
    }
  }, [route.params, navigation]);

  useFocusEffect(
    useCallback(() => {
      return () => setNewsFromWidget(null);
    }, [])
  );

  useEffect(() => {
    if (!newsFromWidget) return;
    scrollX.setValue(0);
    setPageIndex(0);
    requestAnimationFrame(() => {
      (pagePagerRef.current as unknown as HorizontalPagerRef | null)?.scrollTo({ x: 0, y: 0, animated: false });
    });
  }, [newsFromWidget, scrollX]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const results = await Promise.all(
        categoryList.map(async (c) => {
          try {
            const list = await fetchGoogleNewsRss(c.query, 18);
            const filtered = filterNewsByBlockedDomains(onlyRecent24h(list), blockedDomains);
            return { id: c.id, list: filtered, ok: true as const };
          } catch (e) {
            return { id: c.id, list: [] as RssNewsItem[], ok: false as const, err: e };
          }
        })
      );
      const next: Record<string, RssNewsItem[]> = {};
      let fail = 0;
      let firstErr: unknown;
      for (const r of results) {
        next[r.id] = r.list;
        if (!r.ok) {
          fail += 1;
          if (firstErr == null) firstErr = r.err;
        }
      }
      if (fail === categoryList.length) {
        const msg = formatNewsFetchError(firstErr);
        const cached = await loadFeedCache();
        if (cached?.feeds && Object.keys(cached.feeds).length > 0) {
          setFeeds(cached.feeds);
          setLastUpdatedAt(cached.updatedAt);
          setFromCache(true);
          setError(`${msg} Показан кэш.`);
        } else {
          setError(msg);
        }
      } else {
        setFeeds(next);
        const now = Date.now();
        setLastUpdatedAt(now);
        setFromCache(false);
        await saveFeedCache({
          feeds: next,
          updatedAt: now,
          categoryIds: categoryList.map((c) => c.id),
        });
        if (fail > 0) {
          setError(
            `Часть рубрик не загрузилась (${fail} из ${categoryList.length}). Остальные обновлены — потяните экран вниз, чтобы повторить.`
          );
        }
      }
    } catch (e) {
      const msg = formatNewsFetchError(e);
      const cached = await loadFeedCache();
      if (cached?.feeds && Object.keys(cached.feeds).length > 0) {
        setFeeds(cached.feeds);
        setLastUpdatedAt(cached.updatedAt);
        setFromCache(true);
        setError(`${msg} Показан кэш.`);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [categoryList, blockedDomains]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load();
  }, [load]);

  const handleVerticalScroll = useCallback(
    (offsetY: number) => {
      if (refreshing) return;
      const v = offsetY < -6 ? Math.min(1, (-offsetY - 6) / 56) : 0;
      metaRevealAnim.setValue(v);
    },
    [refreshing, metaRevealAnim]
  );

  useEffect(() => {
    metaRevealAnim.stopAnimation();
    if (refreshing) {
      Animated.spring(metaRevealAnim, {
        toValue: 1,
        useNativeDriver: true,
        tension: 96,
        friction: 11,
      }).start();
    } else {
      Animated.timing(metaRevealAnim, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }, [refreshing, metaRevealAnim]);

  const closeFab = useCallback(
    (afterClose?: () => void) => {
      fabExpand.stopAnimation();
      fabAnimatingRef.current = true;
      Animated.timing(fabExpand, {
        toValue: 0,
        duration: FAB_CLOSE_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        fabAnimatingRef.current = false;
        setFabOpen(false);
        fabExpand.setValue(0);
        if (finished && afterClose) {
          afterClose();
        }
      });
    },
    [fabExpand]
  );

  const toggleFab = useCallback(() => {
    fabExpand.stopAnimation();
    if (fabOpen) {
      closeFab();
      return;
    }
    setFabOpen(true);
    Animated.spring(fabExpand, {
      toValue: 1,
      useNativeDriver: true,
      ...FAB_SPRING_OPEN,
    }).start();
  }, [fabExpand, fabOpen, closeFab]);

  useEffect(() => {
    if (!fabOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeFab();
      return true;
    });
    return () => sub.remove();
  }, [fabOpen, closeFab]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        fabExpand.stopAnimation();
        fabExpand.setValue(0);
        fabAnimatingRef.current = false;
        metaRevealAnim.stopAnimation();
        metaRevealAnim.setValue(0);
        setFabOpen(false);
      };
    }, [fabExpand, metaRevealAnim])
  );

  const fabBottom = tokens.space.xxl + insets.bottom;
  /** Одна шкала для FAB и затемнения — иначе фон «висит» после схлопывания меню. */
  const fabBackdropOpacity = fabExpand.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
  const fabRotate = fabExpand.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] });
  const fabSubOpacity = fabExpand.interpolate({ inputRange: [0, 0.06, 1], outputRange: [0, 1, 1] });
  const fabSubLift = fabExpand.interpolate({ inputRange: [0, 1], outputRange: [32, 0] });
  const fabSubScale = fabExpand.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] });

  const onFabFeed = useCallback(() => {
    if (fabAnimatingRef.current) return;
    hapticLight();
    closeFab(() => {
      setViewMode('feed');
      setNewsOnlyPortfolioWatchlist(false);
    });
  }, [closeFab, setNewsOnlyPortfolioWatchlist]);

  const onFabSaved = useCallback(() => {
    if (fabAnimatingRef.current) return;
    hapticLight();
    closeFab(() => {
      setViewMode('saved');
    });
  }, [closeFab]);

  const onFabSettings = useCallback(() => {
    if (fabAnimatingRef.current) return;
    hapticLight();
    closeFab(() => {
      setSettingsOpen(true);
    });
  }, [closeFab]);

  const onFabPortfolio = useCallback(() => {
    if (fabAnimatingRef.current) return;
    if (viewMode !== 'feed' || portfolioTickers.length === 0) return;
    hapticLight();
    closeFab(() => {
      setNewsOnlyPortfolioWatchlist(!newsOnlyPortfolioWatchlist);
    });
  }, [closeFab, portfolioTickers.length, viewMode, newsOnlyPortfolioWatchlist, setNewsOnlyPortfolioWatchlist]);

  const onPageMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      const page = Math.round(x / Math.max(1, windowWidth));
      setPageIndex(Math.min(PAGE_COUNT - 1, Math.max(0, page)));
    },
    [windowWidth, PAGE_COUNT]
  );

  const goToPage = useCallback(
    (page: number) => {
      hapticLight();
      const x = page * windowWidth;
      (pagePagerRef.current as unknown as HorizontalPagerRef | null)?.scrollTo({ x, y: 0, animated: true });
      setPageIndex(page);
    },
    [windowWidth]
  );

  useEffect(() => {
    if (pageIndex >= PAGE_COUNT) setPageIndex(Math.max(0, PAGE_COUNT - 1));
  }, [PAGE_COUNT, pageIndex]);

  useEffect(() => {
    if (portfolioTickers.length === 0) setNewsOnlyPortfolioWatchlist(false);
  }, [portfolioTickers.length, setNewsOnlyPortfolioWatchlist]);

  useEffect(() => {
    const x = pageIndexRef.current * windowWidth;
    (pagePagerRef.current as unknown as HorizontalPagerRef | null)?.scrollTo({ x, y: 0, animated: false });
    scrollX.setValue(x);
  }, [windowWidth, scrollX]);

  const openArticle = useCallback(async (url: string) => {
    hapticLight();
    await WebBrowser.openBrowserAsync(url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET });
  }, []);

  const handleShare = useCallback(async (item: Pick<RssNewsItem, 'title' | 'link'>) => {
    hapticLight();
    if (item.link) {
      await Share.share({ message: `${item.title}\n${item.link}`, title: item.title });
    }
  }, []);

  const handleToggleBookmark = useCallback(async (item: RssNewsItem) => {
    const added = await toggleBookmark(item);
    setBookmarks(await loadBookmarks());
    if (added) hapticSuccess();
    else hapticLight();
  }, []);

  const saveSettings = useCallback(async () => {
    const domains = blockedText
      .split(/[,;\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    await saveBlockedDomains(domains);
    setBlockedDomains(domains);
    await saveCustomQueries(customQueries);
    await saveDigestEnabled(digestEnabled);
    await scheduleNewsDigestReminder(digestEnabled);
    setSettingsOpen(false);
    void load();
  }, [blockedText, customQueries, digestEnabled, load]);

  const getItemsForCategory = useCallback(
    (catId: string): RssNewsItem[] => {
      const raw = feeds[catId] ?? [];
      if (!newsOnlyPortfolioWatchlist || portfolioTickers.length === 0) return raw;
      return filterNewsByPortfolioKeywords(raw, portfolioTickers);
    },
    [feeds, newsOnlyPortfolioWatchlist, portfolioTickers]
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        center: {
          flex: 1,
          backgroundColor: colors.bg,
          paddingTop: 120,
          alignItems: 'center',
          gap: tokens.space.md,
        },
        /** Без фона и тени — контент ленты виден под шапкой (прозрачная «панель»). */
        headerBar: {
          paddingTop: Math.max(6, insets.top),
          paddingBottom: 0,
          backgroundColor: 'transparent',
          elevation: 0,
          shadowOpacity: 0,
        },
        headerTopRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'flex-start',
          paddingHorizontal: tokens.space.sm,
          marginBottom: 4,
        },
        headerMetaLeft: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: tokens.space.sm,
          minWidth: 0,
        },
        metaText: { ...typography.caption },
        fabBackdrop: {
          ...StyleSheet.absoluteFillObject,
          backgroundColor: 'rgba(0,0,0,0.22)',
          zIndex: 40,
          elevation: 40,
        },
        fabWrap: {
          position: 'absolute',
          right: tokens.space.lg,
          bottom: tokens.space.xxl,
          zIndex: 50,
          alignItems: 'flex-end',
        },
        fabSubOuter: {
          position: 'absolute',
          right: 0,
          bottom: tokens.space.fabStackOffset,
          alignItems: 'flex-end',
          flexDirection: 'column-reverse',
          gap: tokens.space.sm,
        },
        fabSubBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tokens.space.sm,
          paddingVertical: tokens.space.sm,
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.space.xxl,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.border,
          elevation: 3,
          shadowColor: '#000',
          shadowOpacity: 0.1,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 2 },
        },
        fabSubBtnOn: {
          borderColor: colors.blue,
          backgroundColor: isDark ? `${colors.blue}22` : `${colors.blue}12`,
        },
        fabSubLabel: { color: colors.text, fontWeight: '700', fontSize: 13 },
        fabMainBtn: {
          width: tokens.space.fab,
          height: tokens.space.fab,
          borderRadius: tokens.space.fab / 2,
          backgroundColor: colors.blue,
          alignItems: 'center',
          justifyContent: 'center',
          elevation: 5,
          shadowColor: '#000',
          shadowOpacity: 0.12,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
        },
        sectionTitleWrap: {
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: tokens.space.lg,
          paddingTop: 2,
          paddingBottom: 4,
          minHeight: 36,
        },
        sectionTitleCenter: {
          ...typography.titleLarge,
          fontWeight: '800',
          textAlign: 'center',
          letterSpacing: -0.2,
        },
        tabDotsRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: tokens.space.sm,
          marginTop: 0,
          paddingBottom: 2,
        },
        tabDot: { width: 10, height: 10, borderRadius: 5 },
      }),
    [colors, insets.top, isDark, tokens, typography]
  );

  const metaUpdatedLine = useMemo(() => {
    if (lastUpdatedAt == null) return null;
    const t = new Date(lastUpdatedAt);
    return `Обновлено: ${t.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
  }, [lastUpdatedAt]);

  const metaRevealTranslate = metaRevealAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-12, 0],
  });

  if (loading && Object.values(feeds).every((x) => x.length === 0)) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.blue} />
        <Text style={typography.bodyMuted}>Загрузка новостей…</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {viewMode === 'feed' ? (
        <AnimatedPager
          ref={pagePagerRef}
          horizontal
          pagingEnabled
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          bounces={false}
          keyboardShouldPersistTaps="handled"
          decelerationRate="fast"
          scrollEventThrottle={16}
          onScroll={onPagerScroll}
          onMomentumScrollEnd={onPageMomentumEnd}
          style={{ flex: 1 }}
        >
          {categoryList.map((c) => {
            const raw = getItemsForCategory(c.id);
            const portfolioEmpty = newsOnlyPortfolioWatchlist && portfolioTickers.length > 0 && raw.length === 0;
            return (
              <View key={c.id} style={{ width: windowWidth, flex: 1 }}>
                <NewsCategorySlide
                  category={c}
                  items={raw}
                  error={error}
                  loading={loading}
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  onRetryLoad={load}
                  headerPad={headerPadForContent}
                  colors={colors}
                  isDark={isDark}
                  portfolioFilterEmpty={portfolioEmpty}
                  bookmarkedLinks={bookmarkedSet}
                  onToggleBookmark={handleToggleBookmark}
                  onShareItem={handleShare}
                  onOpenArticle={openArticle}
                  onVerticalScroll={handleVerticalScroll}
                />
              </View>
            );
          })}
        </AnimatedPager>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingTop: headerPadForContent + tokens.space.xs,
            paddingBottom: tokens.space.xxxxxl * 2 + tokens.space.fab + tokens.space.lg,
            paddingHorizontal: tokens.space.sm,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <BookmarksPanel
            bookmarks={bookmarks}
            onOpen={(url) => void openArticle(url)}
            onRemove={async (link) => {
              await removeBookmark(link);
              setBookmarks(await loadBookmarks());
            }}
            onShare={(b) => void Share.share({ message: `${b.title}\n${b.link}`, title: b.title })}
          />
        </ScrollView>
      )}

      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 10,
        }}
      >
        <View
          style={styles.headerBar}
          onLayout={(e) => setHeaderBarHeight(e.nativeEvent.layout.height)}
        >
          <View style={styles.headerTopRow}>
            <View style={styles.headerMetaLeft}>
              {viewMode === 'feed' ? (
                <Animated.View
                  pointerEvents="none"
                  style={{
                    opacity: metaRevealAnim,
                    transform: [{ translateY: metaRevealTranslate }],
                  }}
                >
                  <Text style={styles.metaText} numberOfLines={1}>
                    {metaUpdatedLine ?? (refreshing ? 'Обновление…' : 'Потяните для обновления')}
                  </Text>
                </Animated.View>
              ) : metaUpdatedLine ? (
                <Text style={styles.metaText} numberOfLines={1}>
                  {metaUpdatedLine}
                </Text>
              ) : null}
              {fromCache ? (
                <Text style={[styles.metaText, { color: colors.blue }]}>Кэш</Text>
              ) : null}
            </View>
          </View>
          {viewMode === 'feed' ? (
            <>
              <View style={styles.sectionTitleWrap}>
                <NewsPagerSectionTitle
                  scrollX={scrollX}
                  windowWidth={windowWidth}
                  labels={categoryLabels}
                  style={styles.sectionTitleCenter}
                />
              </View>
              <View style={styles.tabDotsRow}>
                {categoryList.map((c, i) => (
                  <Pressable
                    key={`dot-${c.id}`}
                    hitSlop={10}
                    onPress={() => goToPage(i)}
                    accessibilityLabel={c.label}
                    accessibilityRole="button"
                  >
                    <Animated.View style={{ opacity: dotOpacities[i] }}>
                      <View style={[styles.tabDot, { backgroundColor: colors.blue }]} />
                    </Animated.View>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
        </View>
      </View>

      <>
        {fabOpen ? (
          <Animated.View style={[styles.fabBackdrop, { opacity: fabBackdropOpacity }]} pointerEvents="auto">
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => closeFab()}
              accessibilityRole="button"
              accessibilityLabel="Закрыть меню"
            />
          </Animated.View>
        ) : null}
        <View style={[styles.fabWrap, { bottom: fabBottom }]} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.fabSubOuter,
              {
                opacity: fabSubOpacity,
                transform: [{ translateY: fabSubLift }, { scale: fabSubScale }],
              },
            ]}
            pointerEvents={fabOpen ? 'box-none' : 'none'}
          >
            <Pressable
              style={[
                styles.fabSubBtn,
                newsOnlyPortfolioWatchlist && viewMode === 'feed' && styles.fabSubBtnOn,
              ]}
              onPress={onFabPortfolio}
              disabled={portfolioTickers.length === 0 || viewMode !== 'feed'}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            >
              <Ionicons name="pie-chart-outline" size={22} color={colors.blue} />
              <Text
                style={[
                  styles.fabSubLabel,
                  (portfolioTickers.length === 0 || viewMode !== 'feed') && { opacity: 0.45 },
                ]}
              >
                Лента по портфелю
              </Text>
            </Pressable>
            <Pressable
              style={styles.fabSubBtn}
              onPress={onFabSettings}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            >
              <Ionicons name="settings-outline" size={22} color={colors.blue} />
              <Text style={styles.fabSubLabel}>Настройки</Text>
            </Pressable>
            <Pressable
              style={[styles.fabSubBtn, viewMode === 'saved' && styles.fabSubBtnOn]}
              onPress={onFabSaved}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            >
              <Ionicons name="bookmark-outline" size={22} color={colors.blue} />
              <Text style={styles.fabSubLabel}>Сохранённые ({bookmarks.length})</Text>
            </Pressable>
            <Pressable
              style={[
                styles.fabSubBtn,
                viewMode === 'feed' && !newsOnlyPortfolioWatchlist && styles.fabSubBtnOn,
              ]}
              onPress={onFabFeed}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            >
              <Ionicons name="newspaper-outline" size={22} color={colors.blue} />
              <Text style={styles.fabSubLabel}>Лента</Text>
            </Pressable>
          </Animated.View>
          <Animated.View style={{ transform: [{ rotate: fabRotate }] }} pointerEvents="box-none">
            <Pressable
              style={styles.fabMainBtn}
              onPress={toggleFab}
              hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
              accessibilityRole="button"
              accessibilityLabel="Меню: лента, сохранённые, настройки, портфель"
              accessibilityState={{ expanded: fabOpen }}
            >
              <Ionicons name="add" size={30} color="#fff" />
            </Pressable>
          </Animated.View>
        </View>
      </>

      <NewsSettingsModal
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        blockedText={blockedText}
        setBlockedText={setBlockedText}
        custom={customQueries}
        setCustom={setCustomQueries}
        digestEnabled={digestEnabled}
        setDigestEnabled={setDigestEnabled}
        onSave={() => void saveSettings()}
      />
    </View>
  );
}
