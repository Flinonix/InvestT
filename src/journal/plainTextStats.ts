/** Статистика по обычному тексту (количество слов, знаков, абзацев). */

export type PlainTextStats = {
  /** Знаков с пробелами */
  charsWithSpaces: number;
  /** Знаков без пробелов */
  charsWithoutSpaces: number;
  /** Слов */
  words: number;
  /** Абзацев (разделитель — пустая строка или несколько переводов строки) */
  paragraphs: number;
  /** Строк (переводы строки) */
  lines: number;
};

/** Грубая оценка страниц (≈ 1800 знаков с пробелами на страницу A4, 12 pt). */
export function approximatePagesFromChars(charsWithSpaces: number): number {
  if (charsWithSpaces <= 0) return 0;
  return Math.max(1, Math.ceil(charsWithSpaces / 1800));
}

/** Подпись к числу: «1 слово», «2 слова», «5 слов». */
export function russianWordsLabel(n: number): string {
  const n100 = n % 100;
  const n10 = n % 10;
  if (n100 >= 11 && n100 <= 14) return 'слов';
  if (n10 === 1) return 'слово';
  if (n10 >= 2 && n10 <= 4) return 'слова';
  return 'слов';
}

export function computePlainTextStats(text: string): PlainTextStats {
  const t = text ?? '';
  if (t.length === 0) {
    return {
      charsWithSpaces: 0,
      charsWithoutSpaces: 0,
      words: 0,
      paragraphs: 0,
      lines: 0,
    };
  }
  const charsWithSpaces = t.length;
  const charsWithoutSpaces = t.replace(/\s/g, '').length;
  const trimmed = t.trim();
  const words = trimmed.length === 0 ? 0 : trimmed.split(/\s+/).filter(Boolean).length;
  const lines = t.split('\n').length;
  const paragraphs =
    trimmed.length === 0 ? 0 : trimmed.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length;
  return {
    charsWithSpaces,
    charsWithoutSpaces,
    words,
    paragraphs,
    lines,
  };
}
