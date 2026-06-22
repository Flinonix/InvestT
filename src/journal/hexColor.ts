/** Нормализация #RGB / #RRGGBB для полей вроде цвета текста стикера. */
export function normalizeHexColorLoose(input: string): string {
  const t = input.trim();
  if (!t) return '#333333';
  let h = t.startsWith('#') ? t.slice(1) : t;
  if (h.length === 3) {
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-f]{6}$/i.test(h)) return '#333333';
  return `#${h.toLowerCase()}`;
}
