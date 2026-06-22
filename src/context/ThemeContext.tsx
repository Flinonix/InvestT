import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { usePrefs } from './PrefsContext';
import { resolveTypography, type AppTypography } from '../theme/typography';
import { darkColors, lightColors, type ThemeColors } from '../theme/theme';
import { softDarkColors, softLightColors, softUiTokens } from '../theme/softUi';
import { applyModalSurfaceTransparency, resolveModalBackdrop } from '../theme/modalChrome';
import { scaleThemeTokensTypography, themeTokens, type ThemeTokens } from '../theme/tokens';

const STORAGE_KEY = '@invest_sim_theme_mode';
const STORAGE_SOFT_UI = '@invest_sim_soft_ui';
const STORAGE_TRANSPARENT_DRAWER = '@invest_sim_transparent_drawer';
const STORAGE_TRANSPARENT_MODALS = '@invest_sim_transparent_modals';
/** Размытая «жидкая» подложка у плавающих таббаров (главная, мессенджер). */
const STORAGE_LIQUID_GLASS = '@invest_sim_liquid_glass_v1';
/** Старый ключ «жидкого стекла» — миграция в прозрачное меню. */
const STORAGE_GLASS_UI_LEGACY = '@invest_sim_glass_ui';

export type ThemeMode = 'light' | 'dark' | 'system';

type Ctx = {
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  /** Режим Soft UI (neumorphism): мягкие тени, скругления, палитра из пресета. */
  softUi: boolean;
  setSoftUi: (v: boolean) => void;
  /** Прозрачная панель бокового меню (размытие фона); не влияет на остальной интерфейс. Совместимо с Soft UI. */
  transparentDrawer: boolean;
  setTransparentDrawer: (v: boolean) => void;
  /** Слабее затемнение и слегка прозрачные панели у всех модальных окон приложения. */
  transparentModals: boolean;
  setTransparentModals: (v: boolean) => void;
  /**
   * Режим «жидкого стекла» (Liquid Glass): размытие контента под нижними капсулами таббара
   * на главной и в мессенджере.
   */
  liquidGlass: boolean;
  setLiquidGlass: (v: boolean) => void;
  /** Затемнение под модальными окнами. */
  modalBackdrop: string;
  /** Подложка содержимого модалки по сплошному цвету темы (например colors.card). */
  modalSurface: (solidColor: string) => string;
  /** Resolved palette (system → light/dark; при softUi — отдельные палитры). */
  colors: ThemeColors;
  isDark: boolean;
  /** Отступы, радиусы (при softUi — увеличенные радиусы). */
  tokens: ThemeTokens;
  /** Единая типографика (текст, числа, новости). */
  typography: AppTypography;
};

const ThemeCtx = createContext<Ctx | null>(null);

function resolveMode(mode: ThemeMode, systemIsDark: boolean | null | undefined): 'light' | 'dark' {
  if (mode === 'system') return systemIsDark ? 'dark' : 'light';
  return mode;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { fontScale, softUiIntensity, softUiLite, reduceMotion } = usePrefs();
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('dark');
  const [softUi, setSoftUiState] = useState(false);
  const [transparentDrawer, setTransparentDrawerState] = useState(false);
  const [transparentModals, setTransparentModalsState] = useState(false);
  const [liquidGlass, setLiquidGlassState] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw === 'light' || raw === 'dark' || raw === 'system') setModeState(raw);
        const softRaw = await AsyncStorage.getItem(STORAGE_SOFT_UI);
        if (softRaw === '1') setSoftUiState(true);
        let drawerRaw = await AsyncStorage.getItem(STORAGE_TRANSPARENT_DRAWER);
        if (drawerRaw == null) {
          const legacyGlass = await AsyncStorage.getItem(STORAGE_GLASS_UI_LEGACY);
          if (legacyGlass === '1') {
            drawerRaw = '1';
            await AsyncStorage.setItem(STORAGE_TRANSPARENT_DRAWER, '1');
            await AsyncStorage.removeItem(STORAGE_GLASS_UI_LEGACY);
          }
        }
        if (drawerRaw === '1') setTransparentDrawerState(true);
        const modalsRaw = await AsyncStorage.getItem(STORAGE_TRANSPARENT_MODALS);
        if (modalsRaw === '1') setTransparentModalsState(true);
        const liquidRaw = await AsyncStorage.getItem(STORAGE_LIQUID_GLASS);
        if (liquidRaw === '1') setLiquidGlassState(true);
      } catch {
        /* ignore */
      }
    })();
  }, []);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    requestAnimationFrame(() => {
      void AsyncStorage.setItem(STORAGE_KEY, m);
    });
  }, []);

  const setSoftUi = useCallback((v: boolean) => {
    setSoftUiState(v);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    requestAnimationFrame(() => {
      void AsyncStorage.setItem(STORAGE_SOFT_UI, v ? '1' : '0');
    });
  }, []);

  const setTransparentDrawer = useCallback((v: boolean) => {
    setTransparentDrawerState(v);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    requestAnimationFrame(() => {
      void AsyncStorage.setItem(STORAGE_TRANSPARENT_DRAWER, v ? '1' : '0');
    });
  }, []);

  const setTransparentModals = useCallback((v: boolean) => {
    setTransparentModalsState(v);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    requestAnimationFrame(() => {
      void AsyncStorage.setItem(STORAGE_TRANSPARENT_MODALS, v ? '1' : '0');
    });
  }, []);

  const setLiquidGlass = useCallback((v: boolean) => {
    setLiquidGlassState(v);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    requestAnimationFrame(() => {
      void AsyncStorage.setItem(STORAGE_LIQUID_GLASS, v ? '1' : '0');
    });
  }, []);

  const resolved = resolveMode(mode, systemScheme === 'dark');
  const isDark = resolved === 'dark';

  /** Лёгкие тени: явно в настройках или при «Уменьшить анимации». */
  const effectiveSoftLite = softUi && (softUiLite || reduceMotion);

  const colors = useMemo(() => {
    const base = softUi ? (isDark ? softDarkColors : softLightColors) : isDark ? darkColors : lightColors;
    if (!softUi || !effectiveSoftLite) return base;
    return {
      ...base,
      focusRing: isDark ? 'rgba(0, 229, 255, 0.28)' : 'rgba(255, 107, 74, 0.32)',
    };
  }, [softUi, isDark, effectiveSoftLite]);

  const tokens = useMemo((): ThemeTokens => {
    const scaled = scaleThemeTokensTypography(softUi ? softUiTokens(themeTokens) : themeTokens, fontScale);
    if (!softUi) return scaled;
    return { ...scaled, softUiRender: { intensity: softUiIntensity, lite: effectiveSoftLite } };
  }, [softUi, fontScale, softUiIntensity, effectiveSoftLite]);

  const typography: AppTypography = useMemo(
    () => resolveTypography(softUi, isDark, fontScale),
    [softUi, isDark, fontScale]
  );

  const modalBackdrop = useMemo(
    () => resolveModalBackdrop(isDark, transparentModals),
    [isDark, transparentModals]
  );

  const modalSurface = useCallback(
    (solidColor: string) => applyModalSurfaceTransparency(transparentModals, solidColor),
    [transparentModals]
  );

  const value = useMemo(
    () => ({
      mode,
      setMode,
      softUi,
      setSoftUi,
      transparentDrawer,
      setTransparentDrawer,
      transparentModals,
      setTransparentModals,
      liquidGlass,
      setLiquidGlass,
      modalBackdrop,
      modalSurface,
      colors,
      isDark,
      tokens,
      typography,
    }),
    [
      mode,
      setMode,
      softUi,
      setSoftUi,
      transparentDrawer,
      setTransparentDrawer,
      transparentModals,
      setTransparentModals,
      liquidGlass,
      setLiquidGlass,
      modalBackdrop,
      modalSurface,
      colors,
      isDark,
      tokens,
      typography,
    ]
  );

  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme(): Ctx {
  const c = useContext(ThemeCtx);
  if (!c) throw new Error('useTheme outside ThemeProvider');
  return c;
}
