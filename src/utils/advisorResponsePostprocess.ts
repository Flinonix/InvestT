/**
 * Локальная постобработка ответа ИИ без второго запроса к API.
 */

/** Для кириллицы `\b` в JS ненадёжен — не используем границы слова в русских шаблонах. */
const RISKY_PATTERNS: RegExp[] = [
  /гарантированн/i,
  /гарантиру[а-я]*\s+доход/i,
  /безрисков/i,
  /100\s*%[\s\u00A0]*доход/i,
  /точно\s+выраст/i,
  /обещаю[а-я]*\s+доход/i,
  /уверен[а-я]*,\s*что\s+.+\s+(выраст|вырос)/i,
  /непременно\s+будет\s+рост/i,
  /уверенн[а-я]*\s+рост\s+на\s+\d+/i,
  /\bguaranteed\s+return/i,
  /\bno\s*risk\s*(invest|portfolio)/i,
];

const SAFETY_NOTE =
  '\n\n— *Напоминание:* абсолютные гарантии доходности в инвестициях недопустимы; прорабатывайте сценарии и риски без обещаний результата.';

/**
 * Если в тексте встречаются типичные «запретные» формулировки — добавляет короткий дисклеймер.
 */
export function applyAdvisorSoftSafetyPostprocess(text: string): string {
  if (!text || !text.trim()) return text;
  if (text.includes('абсолютные гарантии доходности в инвестициях недопустимы')) return text;
  const hit = RISKY_PATTERNS.some((re) => re.test(text));
  return hit ? text + SAFETY_NOTE : text;
}

/**
 * Сжатое изложение: первые предложения до maxChars (без второго запроса к модели).
 * Блоки ``` ... ``` выкидываются из оценки длины.
 */
export function extractAdvisorBriefLocal(raw: string, maxChars = 420): string {
  const stripped = raw.replace(/```[\s\S]*?```/g, '').trim();
  if (!stripped) return raw.trim().slice(0, maxChars);
  if (stripped.length <= maxChars) return stripped;

  const parts = stripped.split(/(?<=[.!?…])\s+/).filter(Boolean);
  let out = '';
  for (const p of parts) {
    const next = out ? `${out} ${p}` : p;
    if (next.length > maxChars) break;
    out = next;
  }
  if (out.length >= 40) return `${out.trim()}…`;

  const slice = stripped.slice(0, maxChars);
  const cut = slice.lastIndexOf(' ');
  return `${(cut > 60 ? slice.slice(0, cut) : slice).trim()}…`;
}
