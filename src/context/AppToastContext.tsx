import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from './ThemeContext';

export type AppToastVariant = 'trade' | 'limit_filled' | 'limit_partial' | 'limit_cancelled';

export type AppToastPayload = {
  id: string;
  title: string;
  subtitle: string;
  /** Подробности для модалки (лимитные заявки, сделки с деталями) */
  detail?: string;
  variant: AppToastVariant;
};

type Ctx = {
  showTradeSuccess: (p: {
    title: string;
    subtitle: string;
    detail?: string;
    variant?: AppToastVariant;
  }) => void;
};

const ToastCtx = createContext<Ctx | null>(null);

/** Высота колонки баннеров (с отступом под safe area) — чтобы сдвинуть другие in-app уведомления вниз */
const AppToastColumnHeightCtx = createContext(0);

export function useAppToastColumnHeight(): number {
  return useContext(AppToastColumnHeightCtx);
}

const HIDDEN_SLIDE = -48;
const MAX_VISIBLE = 8;

function newToastId(): string {
  return `toast-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

type RowStyles = {
  bannerSwipe: object;
  iconWrap: object;
  textCol: object;
  title: object;
  subtitle: object;
  closeBtn: object;
  swipeHint: object;
};

type RowProps = {
  payload: AppToastPayload;
  colors: ReturnType<typeof useTheme>['colors'];
  accent: string;
  iconName: React.ComponentProps<typeof Ionicons>['name'];
  onRemove: (id: string) => void;
  onOpenDetail: (p: AppToastPayload) => void;
  bannerStyle: object;
  styles: RowStyles;
};

function AppToastRow({ payload, colors, accent, iconName, onRemove, onOpenDetail, bannerStyle, styles }: RowProps) {
  const translateY = useRef(new Animated.Value(HIDDEN_SLIDE)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const startYRef = useRef(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideBannerRef = useRef<() => void>(() => {});

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const hideBanner = useCallback(() => {
    clearHideTimer();
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: HIDDEN_SLIDE,
        duration: 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) onRemove(payload.id);
    });
  }, [clearHideTimer, onRemove, opacity, payload.id, translateY]);

  hideBannerRef.current = hideBanner;

  useEffect(() => {
    translateY.setValue(HIDDEN_SLIDE);
    opacity.setValue(0);
    requestAnimationFrame(() => {
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          friction: 8,
          tension: 65,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    });
    hideTimerRef.current = setTimeout(() => hideBannerRef.current(), 8000);
    return () => clearHideTimer();
  }, [payload.id, clearHideTimer, opacity, translateY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 || Math.abs(g.dx) > 6,
        onPanResponderGrant: () => {
          clearHideTimer();
          translateY.stopAnimation((v) => {
            startYRef.current = v;
          });
        },
        onPanResponderMove: (_, g) => {
          const next = Math.min(40, startYRef.current + g.dy);
          translateY.setValue(next);
        },
        onPanResponderRelease: (_, g) => {
          const end = startYRef.current + g.dy;
          if (Math.abs(g.dx) > 72) {
            hideBanner();
            return;
          }
          if (end < -48 || g.vy < -0.65) {
            hideBanner();
            return;
          }
          Animated.spring(translateY, {
            toValue: 0,
            friction: 7,
            tension: 80,
            useNativeDriver: true,
          }).start();
          hideTimerRef.current = setTimeout(() => hideBanner(), 6500);
        },
      }),
    [clearHideTimer, hideBanner, translateY]
  );

  return (
    <Animated.View style={{ opacity, transform: [{ translateY }] }}>
      <View style={[bannerStyle, { borderLeftColor: accent }]}>
        <View style={styles.bannerSwipe} {...panResponder.panHandlers}>
          <Pressable
            style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}
            onPress={() => {
              if (payload.detail) onOpenDetail(payload);
            }}
            accessibilityRole="button"
            accessibilityLabel={payload.detail ? 'Подробнее об уведомлении' : undefined}
          >
            <View style={[styles.iconWrap, { backgroundColor: `${accent}22` }]}>
              <Ionicons name={iconName} size={22} color={accent} />
            </View>
            <View style={styles.textCol}>
              <Text style={styles.title}>{payload.title}</Text>
              <Text style={styles.subtitle} numberOfLines={3}>
                {payload.subtitle}
              </Text>
              <Text style={styles.swipeHint}>
                {payload.detail
                  ? 'Нажмите для подробностей · смахните или ✕'
                  : 'Смахните вверх/в сторону или нажмите ✕'}
              </Text>
            </View>
          </Pressable>
        </View>
        <Pressable
          style={styles.closeBtn}
          onPress={hideBanner}
          accessibilityRole="button"
          accessibilityLabel="Закрыть уведомление"
          hitSlop={8}
        >
          <Ionicons name="close" size={18} color={colors.text} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

export function AppToastProvider({ children }: { children: React.ReactNode }) {
  const { colors, modalBackdrop, modalSurface } = useTheme();
  const insets = useSafeAreaInsets();
  const [queue, setQueue] = useState<AppToastPayload[]>([]);
  const [detail, setDetail] = useState<AppToastPayload | null>(null);
  const [columnHeight, setColumnHeight] = useState(0);

  const removeById = useCallback((id: string) => {
    setQueue((q) => q.filter((x) => x.id !== id));
  }, []);

  const openDetailFromBanner = useCallback(() => {
    // handled per-row via onOpenDetail
  }, []);

  const onOpenDetail = useCallback((p: AppToastPayload) => {
    if (p.detail) setDetail(p);
    setQueue((q) => q.filter((x) => x.id !== p.id));
  }, []);

  const showTradeSuccess = useCallback(
    (p: { title: string; subtitle: string; detail?: string; variant?: AppToastVariant }) => {
      const payload: AppToastPayload = {
        id: newToastId(),
        title: p.title,
        subtitle: p.subtitle,
        detail: p.detail,
        variant: p.variant ?? 'trade',
      };
      setQueue((q) => [...q, payload].slice(-MAX_VISIBLE));
    },
    []
  );

  const accentForVariant = useCallback(
    (v: AppToastVariant): string => {
      switch (v) {
        case 'limit_cancelled':
          return colors.red;
        case 'limit_partial':
          return colors.blue;
        case 'limit_filled':
          return colors.green;
        default:
          return colors.green;
      }
    },
    [colors.blue, colors.green, colors.red]
  );

  const iconForVariant = useCallback((v: AppToastVariant): React.ComponentProps<typeof Ionicons>['name'] => {
    switch (v) {
      case 'limit_cancelled':
        return 'close-circle-outline';
      case 'limit_partial':
        return 'pie-chart-outline';
      case 'limit_filled':
        return 'checkmark-done-circle-outline';
      default:
        return 'checkmark-circle';
    }
  }, []);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        overlay: {
          ...StyleSheet.absoluteFillObject,
          zIndex: 10002,
          pointerEvents: 'box-none',
        },
        stackColumn: {
          marginHorizontal: 14,
          paddingTop: Math.max(8, insets.top + 4),
          gap: 8,
        },
        banner: {
          borderRadius: 16,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.border,
          paddingVertical: 12,
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 8,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.18,
          shadowRadius: 14,
          elevation: 10,
          borderLeftWidth: 4,
        },
        bannerSwipe: {
          flex: 1,
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 10,
        },
        iconWrap: {
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: 'center',
          justifyContent: 'center',
        },
        textCol: { flex: 1, gap: 4 },
        title: { color: colors.text, fontSize: 15, fontWeight: '800' },
        subtitle: { color: colors.muted, fontSize: 12, fontWeight: '600', lineHeight: 16 },
        closeBtn: {
          width: 30,
          height: 30,
          borderRadius: 15,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.border,
          marginTop: 2,
        },
        swipeHint: { color: colors.muted, fontSize: 10, fontWeight: '600', marginTop: 2 },
        modalBackdrop: {
          flex: 1,
          backgroundColor: modalBackdrop,
          justifyContent: 'center',
          padding: 20,
        },
        modalCard: {
          borderRadius: 16,
          padding: 18,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          backgroundColor: modalSurface(colors.card),
          maxHeight: '88%',
        },
        modalTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
        modalBody: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 10 },
        modalOk: {
          marginTop: 16,
          paddingVertical: 12,
          borderRadius: 12,
          backgroundColor: colors.blue,
          alignItems: 'center',
        },
        modalOkText: { color: '#fff', fontWeight: '800', fontSize: 15 },
      }),
    [colors, insets.top, modalBackdrop, modalSurface]
  );

  const value = useMemo(() => ({ showTradeSuccess }), [showTradeSuccess]);

  useEffect(() => {
    if (queue.length === 0) setColumnHeight(0);
  }, [queue.length]);

  return (
    <AppToastColumnHeightCtx.Provider value={columnHeight}>
      <ToastCtx.Provider value={value}>
        {children}
        {queue.length > 0 ? (
          <View style={styles.overlay} pointerEvents="box-none">
            <View
              style={styles.stackColumn}
              onLayout={(e) => setColumnHeight(e.nativeEvent.layout.height)}
            >
              {queue.map((item) => (
                <AppToastRow
                  key={item.id}
                  payload={item}
                  colors={colors}
                  accent={accentForVariant(item.variant)}
                  iconName={iconForVariant(item.variant)}
                  onRemove={removeById}
                  onOpenDetail={onOpenDetail}
                  bannerStyle={styles.banner}
                  styles={styles}
                />
              ))}
            </View>
          </View>
        ) : null}

        <Modal visible={detail != null} transparent animationType="fade" onRequestClose={() => setDetail(null)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setDetail(null)}>
            <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
              {detail ? (
                <>
                  <Text style={styles.modalTitle}>{detail.title}</Text>
                  <Text style={[styles.modalTitle, { fontSize: 15, marginTop: 6, fontWeight: '700' }]}>
                    {detail.subtitle}
                  </Text>
                  <Text style={styles.modalBody}>{detail.detail}</Text>
                  <Pressable style={styles.modalOk} onPress={() => setDetail(null)}>
                    <Text style={styles.modalOkText}>Понятно</Text>
                  </Pressable>
                </>
              ) : null}
            </Pressable>
          </Pressable>
        </Modal>
      </ToastCtx.Provider>
    </AppToastColumnHeightCtx.Provider>
  );
}

export function useAppToast(): Ctx {
  const c = useContext(ToastCtx);
  if (!c) throw new Error('useAppToast outside AppToastProvider');
  return c;
}
