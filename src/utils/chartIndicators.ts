import type { Candle } from '../types';

/** Heikin-Ashi по ряду OHLC (после агрегации свечей). */
export function heikinAshiFromCandles(data: Candle[]): Candle[] {
  if (data.length === 0) return [];
  const out: Candle[] = [];
  let prevHaOpen = (data[0]!.open + data[0]!.close) / 2;
  let prevHaClose = (data[0]!.open + data[0]!.high + data[0]!.low + data[0]!.close) / 4;

  for (let i = 0; i < data.length; i++) {
    const c = data[i]!;
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const haOpen = i === 0 ? (c.open + c.close) / 2 : (prevHaOpen + prevHaClose) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    out.push({
      time: c.time,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
      volume: c.volume,
    });
    prevHaOpen = haOpen;
    prevHaClose = haClose;
  }
  return out;
}

/** RSI по массиву цен закрытия (Wilder / сглаженный). */
export function rsiFromCloses(closes: number[], period = 14): (number | null)[] {
  const n = closes.length;
  const out: (number | null)[] = Array(n).fill(null);
  if (n < period + 1) return out;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const ch = closes[i]! - closes[i - 1]!;
    if (ch >= 0) avgGain += ch;
    else avgLoss -= ch;
  }
  avgGain /= period;
  avgLoss /= period;

  const rs0 = avgLoss === 0 ? 100 : avgGain / avgLoss;
  out[period] = 100 - 100 / (1 + rs0);

  for (let i = period + 1; i < n; i++) {
    const ch = closes[i]! - closes[i - 1]!;
    const g = ch > 0 ? ch : 0;
    const l = ch < 0 ? -ch : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    out[i] = 100 - 100 / (1 + rs);
  }
  return out;
}
