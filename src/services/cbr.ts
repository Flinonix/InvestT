/** Курсы валют к RUB по данным ЦБ РФ (XML дневного курса). */

export type CbrDailyRates = {
  usdRub: number;
  eurRub: number;
  cnyRub: number;
  /** Дата курса в формате ЦБ, напр. 26.03.2026 */
  date: string;
};

/** Все валюты из дневного XML: CharCode → курс за 1 единицу в ₽ (с учётом Nominal). */
export type CbrRatesMap = {
  date: string;
  rates: Record<string, number>;
};

export type CbrHistoryPoint = {
  date: string;
  value: number;
};

let cachedXml: { xml: string; fetchedAt: number } | null = null;
/** Кэш, чтобы не долбить сеть слишком часто.
 *  ЦБ публикует курсы обычно раз в сутки, но UI просит обновления «в реальном времени».
 *  Поэтому держим небольшой TTL и обновляем периодически в `PortfolioContext`.
 */
const TTL_MS = 5 * 60 * 1000; // 5 минут

function parseValuteRate(xml: string, valuteId: string): number | null {
  const block = xml.match(new RegExp(`<Valute[^>]*ID="${valuteId}"[\\s\\S]*?</Valute>`));
  if (!block) return null;
  const nominalMatch = block[0].match(/<Nominal>([^<]+)<\/Nominal>/);
  const valueMatch = block[0].match(/<Value>([^<]+)<\/Value>/);
  if (!valueMatch) return null;
  const nominalRaw = nominalMatch ? nominalMatch[1].replace(',', '.') : '1';
  const nominal = parseFloat(nominalRaw);
  const raw = valueMatch[1].replace(',', '.');
  const valueTotal = parseFloat(raw);
  if (!Number.isFinite(valueTotal) || valueTotal <= 0) return null;
  const n = Number.isFinite(nominal) && nominal > 0 ? nominal : 1;
  return valueTotal / n;
}

function parseCbrDate(xml: string): string {
  const m = xml.match(/<ValCurs[^>]*Date="([^"]+)"/);
  return m ? m[1] : '';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toCbrReqDate(d: Date): string {
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function parseValuteIdByCharCode(xml: string, charCode: string): string | null {
  const code = charCode.trim().toUpperCase();
  const re = /<Valute[^>]*ID="([^"]+)"[^>]*>([\s\S]*?)<\/Valute>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const id = m[1];
    const block = m[2];
    const codeM = block.match(/<CharCode>([^<]+)<\/CharCode>/);
    if (!codeM) continue;
    if (codeM[1].trim().toUpperCase() === code) return id;
  }
  return null;
}

function parseDynamicHistory(xml: string): CbrHistoryPoint[] {
  const out: CbrHistoryPoint[] = [];
  const re = /<Record[^>]*Date="([^"]+)"[^>]*>([\s\S]*?)<\/Record>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const date = m[1];
    const block = m[2];
    const nominalM = block.match(/<Nominal>([^<]+)<\/Nominal>/);
    const valueM = block.match(/<Value>([^<]+)<\/Value>/);
    if (!valueM) continue;
    const nominal = parseFloat((nominalM?.[1] ?? '1').replace(',', '.'));
    const total = parseFloat(valueM[1].replace(',', '.'));
    const n = Number.isFinite(nominal) && nominal > 0 ? nominal : 1;
    if (!Number.isFinite(total) || total <= 0) continue;
    out.push({ date, value: total / n });
  }
  return out;
}

/** Парсит все блоки Valute: CharCode → ₽ за 1 единицу валюты. */
export function parseAllCbrRatesFromXml(xml: string): Record<string, number> {
  const out: Record<string, number> = {};
  const re = /<Valute[^>]*>([\s\S]*?)<\/Valute>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const block = m[1];
    const codeM = block.match(/<CharCode>([^<]+)<\/CharCode>/);
    if (!codeM) continue;
    const code = codeM[1].trim().toUpperCase();
    const nominalMatch = block.match(/<Nominal>([^<]+)<\/Nominal>/);
    const valueMatch = block.match(/<Value>([^<]+)<\/Value>/);
    if (!valueMatch) continue;
    const nominalRaw = nominalMatch ? nominalMatch[1].replace(',', '.') : '1';
    const nominal = parseFloat(nominalRaw);
    const raw = valueMatch[1].replace(',', '.');
    const valueTotal = parseFloat(raw);
    if (!Number.isFinite(valueTotal) || valueTotal <= 0) continue;
    const n = Number.isFinite(nominal) && nominal > 0 ? nominal : 1;
    out[code] = valueTotal / n;
  }
  return out;
}

async function fetchCbrXml(): Promise<string> {
  const now = Date.now();
  if (cachedXml && now - cachedXml.fetchedAt < TTL_MS) {
    return cachedXml.xml;
  }
  const res = await fetch('https://www.cbr.ru/scripts/XML_daily.asp');
  const text = await res.text();
  cachedXml = { xml: text, fetchedAt: now };
  return text;
}

/**
 * Загружает курсы ЦБ (USD, EUR, CNY к рублю).
 * ID: USD R01235, EUR R01239, CNY R01375.
 */
export async function fetchCbrDailyRates(): Promise<CbrDailyRates> {
  const text = await fetchCbrXml();
  const usdRub = parseValuteRate(text, 'R01235');
  const eurRub = parseValuteRate(text, 'R01239');
  const cnyRub = parseValuteRate(text, 'R01375');
  if (usdRub == null || eurRub == null || cnyRub == null) {
    throw new Error('Не удалось получить курсы ЦБ РФ');
  }
  return {
    usdRub,
    eurRub,
    cnyRub,
    date: parseCbrDate(text),
  };
}

/**
 * Полный список валют из дневного XML ЦБ (CharCode → ₽ за 1 единицу).
 * Использует тот же кэш TTL, что и `fetchCbrDailyRates`.
 */
export async function fetchCbrDailyRatesMap(): Promise<CbrRatesMap> {
  const text = await fetchCbrXml();
  const date = parseCbrDate(text);
  const rates = parseAllCbrRatesFromXml(text);
  return { date, rates };
}

/** История курса валюты (к RUB) по дневным данным ЦБ за N дней. */
export async function fetchCbrCurrencyHistory(
  charCode: string,
  days = 90
): Promise<CbrHistoryPoint[]> {
  const xml = await fetchCbrXml();
  const id = parseValuteIdByCharCode(xml, charCode);
  if (!id) throw new Error(`Валюта ${charCode} не найдена в списке ЦБ`);
  const end = new Date();
  const start = new Date(end.getTime() - Math.max(2, days) * 24 * 60 * 60 * 1000);
  const url = `https://www.cbr.ru/scripts/XML_dynamic.asp?date_req1=${encodeURIComponent(
    toCbrReqDate(start)
  )}&date_req2=${encodeURIComponent(toCbrReqDate(end))}&VAL_NM_RQ=${encodeURIComponent(id)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`История ЦБ: ${res.status}`);
  const dynXml = await res.text();
  return parseDynamicHistory(dynXml);
}

/** Совместимость: только USD/RUB. */
export async function fetchUsdRub(): Promise<number> {
  const r = await fetchCbrDailyRates();
  return r.usdRub;
}
