import React from 'react';
import { Shadow } from 'react-native-shadow-2';
import { getSoftUiRenderConfig } from '../../theme/softUi';
import type { ThemeTokens } from '../../theme/tokens';

type Variant = 'card' | 'row';

export type NeomorphShadowProps = {
  variant: Variant;
  isDark: boolean;
  tokens: ThemeTokens;
  children: React.ReactNode;
};

/**
 * Мягкая внешняя тень для Soft UI (карточка / строка).
 * Интенсивность и «лёгкий режим» берутся из `tokens.softUiRender`.
 */
export function NeomorphShadow({ variant, isDark, tokens, children }: NeomorphShadowProps) {
  const r = variant === 'card' ? tokens.radii.card : tokens.radii.lg;
  const cfg = getSoftUiRenderConfig(tokens);
  const strong = cfg.intensity === 'strong';
  const lite = cfg.lite;

  const scale = lite ? 0.62 : 1;
  const strongMul = strong ? 1.22 : 1;

  const darkBase = { distance: 6, offset: [2, 3] as [number, number], start: '#00000045', end: '#00000006' };
  const lightBase = { distance: 7, offset: [3, 4] as [number, number], start: '#8b9cb360', end: '#8b9cb314' };

  const raw = isDark ? darkBase : lightBase;
  const distance = Math.max(3, Math.round(raw.distance * scale * strongMul));
  const offset: [number, number] = [
    Math.round(raw.offset[0] * scale * strongMul),
    Math.round(raw.offset[1] * scale * strongMul),
  ];

  // react-native-shadow-2 keeps layout + gradient id state in useState; when only distance/offset
  // change, Android can leave stale measurements so content (text) stops painting. Remount fixes it.
  const shadowRemountKey = `${variant}-${isDark ? 1 : 0}-${cfg.intensity}-${cfg.lite ? 1 : 0}-${distance}-${offset[0]}-${offset[1]}`;

  return (
    <Shadow
      key={shadowRemountKey}
      distance={distance}
      offset={offset}
      startColor={raw.start}
      endColor={raw.end}
      style={{ borderRadius: r }}
      containerStyle={{ backgroundColor: 'transparent', alignSelf: 'stretch' }}
      stretch
    >
      {children}
    </Shadow>
  );
}
