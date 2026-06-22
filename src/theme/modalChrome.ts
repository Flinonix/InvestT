/** Затемнение за модальным окном: при «прозрачных модалках» слабее, фон приложения просвечивает сильнее. */
export function resolveModalBackdrop(isDark: boolean, transparentModals: boolean): string {
  if (!transparentModals) {
    return isDark ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.45)';
  }
  return isDark ? 'rgba(0,0,0,0.26)' : 'rgba(0,0,0,0.2)';
}

function hexWithAlpha6(hex6: string, alphaByte: string): string {
  return `#${hex6}${alphaByte}`;
}

/**
 * Делает заливку панели модалки слегка прозрачной (8‑hex), если включён режим прозрачных модалок.
 * Для уже rgba / не‑hex цветов возвращает исходное значение.
 */
export function applyModalSurfaceTransparency(transparentModals: boolean, solidColor: string): string {
  if (!transparentModals) return solidColor;
  const t = solidColor.trim();
  const m = /^#([0-9a-fA-F]{6})$/.exec(t);
  if (m) return hexWithAlpha6(m[1]!, 'D9');
  return solidColor;
}
