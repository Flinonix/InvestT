/**
 * Локальный расчёт для подсказки ИИ (арифметика, процент «от числа»).
 * Без eval произвольного кода: только проверенное выражение из цифр и операторов + − × / со скобками.
 */

export type AdvisorMathScratchpad = {
  expression: string;
  value: number;
};

function formatMathResult(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  if (Math.abs(n) >= 1e9 || (Math.abs(n) < 1e-6 && n !== 0)) return n.toExponential(4);
  const r = Math.round(n * 1e8) / 1e8;
  return Number.isInteger(r) ? String(r) : String(r);
}

/** Число для показа пользователю (dry-run, уведомления). */
export function formatAdvisorMathNumber(n: number): string {
  return formatMathResult(n);
}

/** Безопасное вычисление: только цифры, точка, + - * / ( ) после нормализации % → /100. */
export function evaluateSafeArithmetic(expr: string): number | null {
  let e = expr.replace(/\s+/g, '').replace(/,/g, '.');
  e = e.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
  if (!/^[\d.+\-*/()]+$/.test(e)) return null;
  try {
    const v = new Function(`"use strict"; return (${e});`)() as unknown;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

function tryPercentOfPhrase(lower: string): string | null {
  const patterns = [
    /(\d+(?:[.,]\d+)?)\s*%\s*(?:от|из)\s*(\d+(?:[.,]\d+)?)/i,
    /(\d+(?:[.,]\d+)?)\s*(?:процент|процентов)\s*(?:от|из)\s*(\d+(?:[.,]\d+)?)/i,
  ];
  for (const re of patterns) {
    const m = re.exec(lower);
    if (m) {
      const a = m[1]!.replace(',', '.');
      const b = m[2]!.replace(',', '.');
      return `(${a}/100)*(${b})`;
    }
  }
  return null;
}

/** Единый вид символов и хвостов «как в школе» (=, ?). */
function normalizeMathUnicode(s: string): string {
  return s
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2212\u2013\u2014\u2010\u2011]/g, '-')
    .replace(/[\u00b7\u22c5\u00d7]/g, '*')
    .replace(/\u00f7/g, '/')
    .replace(/\uff0c/g, ',')
    .replace(/\uff0b/g, '+')
    .replace(/\uff0d/g, '-')
    .replace(/\uff0f/g, '/')
    .replace(/\uff1d/g, '=')
    .replace(/\uff08/g, '(')
    .replace(/\uff09/g, ')')
    .replace(/[\uff1f\u003f]+$/g, '')
    .replace(/[=]+$/g, '')
    .trim();
}

function stripRussianNoise(lower: string): string {
  return lower
    .replace(/сколько\s+(будет|это)\s*/g, '')
    .replace(/скольк\s+будет\s*/g, '')
    .replace(/посчитай(те)?\s*[:：]?\s*/g, '')
    .replace(/вычисли(те)?\s*[:：]?\s*/g, '')
    .replace(/чему\s+равн\w*\s*[:：]?\s*/g, '')
    .replace(/найди(те)?\s+(значени\w*|ответ)\s*[:：]?\s*/g, '')
    .replace(/дай(те)?\s+(ответ|результат|итог)\s*[:：]?\s*/g, '')
    .replace(/(?:реши(те)?|пример|задача)\s*[:：]?\s*/g, '')
    .replace(/калькулятор\s*/g, '')
    .replace(/х/g, '*')
    .replace(/÷/g, '/')
    .replace(/×/g, '*')
    .replace(/,/g, '.');
}

/** Сообщение почти целиком — формула (цифры и операторы), без постороннего текста. */
function isBareArithmeticLine(s: string): boolean {
  const compact = s.replace(/\s+/g, '');
  if (compact.length < 3) return false;
  if (!/^[\d.+\-*/()%=?]+$/u.test(compact)) return false;
  if (!/\d/.test(compact)) return false;
  return (
    /\d[+\-*/]\d/.test(compact) ||
    /\d%/.test(compact) ||
    /%\d/.test(compact) ||
    /\([^)]*\d[^)]*\)/.test(compact)
  );
}

function looksLikeMathRequest(lower: string): boolean {
  if (
    /сколько|посчитай|вычисли|чему\s+равн|скольк\s+будет|процент|%\s*(?:от|из)|найди(те)?\s+(?:значени\w*|ответ)|(?:дай|дайте)\s+(?:ответ|результат|итог)|результат\s*[:：]|(?:^|\s)итого(?=\s|[:：=]|$)|реши(те)?|пример\s*[:：]|задача\s*[:：]|посчитайте|вычислите/i.test(
      lower
    )
  ) {
    return true;
  }
  if (/\d\s*[%+\-*/]\s*\d|\(\s*\d/.test(lower)) return true;
  if (isBareArithmeticLine(lower)) return true;
  return false;
}

/**
 * Если сообщение похоже на запрос посчитать — возвращает выражение и результат для augment к ИИ.
 */
export function tryAdvisorMathScratchpad(raw: string): AdvisorMathScratchpad | null {
  const t = normalizeMathUnicode(raw.trim());
  if (t.length < 2 || t.length > 240) return null;
  const lower = t.toLowerCase();

  if (!looksLikeMathRequest(lower)) return null;

  let expr = tryPercentOfPhrase(lower);
  if (!expr) {
    let s = stripRussianNoise(lower);
    s = normalizeMathUnicode(s);
    s = s.replace(/^[=?]+|[=?]+$/g, '');
    s = s.replace(/[^\d.+\-*/()%]/g, '');
    if (s.length < 3) return null;
    expr = s;
  }

  const val = evaluateSafeArithmetic(expr);
  if (val == null) return null;
  return { expression: expr, value: val };
}

/** Текст блока для coach augment (system). */
export function formatMathScratchpadForCoach(r: AdvisorMathScratchpad): string {
  return `Проверка в приложении: ${r.expression} → **${formatMathResult(r.value)}**. Ответь разговорно в 1–2 фразах («Понял вас…», «Считаю…»), назови число. Не объясняй порядок действий, если пользователь не спрашивал. Можно в конце спросить, есть ли ещё вопрос. Не называй это «локальным расчётом» или «системой».`;
}
