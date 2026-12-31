export type Bar = {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};

export function ema(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = [];
  const weight = 2 / (period + 1);
  let previous: number | null = null;
  for (let index = 0; index < values.length; index += 1) {
    if (index < period - 1) {
      out.push(null);
      continue;
    }
    if (previous == null) {
      let sum = 0;
      for (let offset = 0; offset < period; offset += 1) sum += values[index - period + 1 + offset];
      previous = sum / period;
    } else {
      previous = values[index] * weight + previous * (1 - weight);
    }
    out.push(previous);
  }
  return out;
}

export function sma(values: number[], period: number): Array<number | null> {
  return values.map((_, index) => {
    if (index < period - 1) return null;
    let sum = 0;
    for (let offset = 0; offset < period; offset += 1) sum += values[index - offset];
    return sum / period;
  });
}

/** Wilder RSI. İlk ortalama ilk `period` değişimden gelir. */
export function rsi(closes: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = closes.map(() => null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let index = 1; index <= period; index += 1) {
    const diff = closes[index] - closes[index - 1];
    if (diff >= 0) gain += diff;
    else loss -= diff;
  }
  gain /= period;
  loss /= period;
  const value = (up: number, down: number) => {
    if (down === 0 && up === 0) return 50;
    if (down === 0) return 100;
    return 100 - 100 / (1 + up / down);
  };
  out[period] = value(gain, loss);
  for (let index = period + 1; index < closes.length; index += 1) {
    const diff = closes[index] - closes[index - 1];
    gain = (gain * (period - 1) + Math.max(diff, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-diff, 0)) / period;
    out[index] = value(gain, loss);
  }
  return out;
}

function trueRange(bars: Bar[], index: number) {
  const span = bars[index].high - bars[index].low;
  if (index === 0) return span;
  const previous = bars[index - 1].close;
  return Math.max(span, Math.abs(bars[index].high - previous), Math.abs(bars[index].low - previous));
}

export function atr(bars: Bar[], period: number): Array<number | null> {
  const out: Array<number | null> = bars.map(() => null);
  if (period < 1 || bars.length < period) return out;
  let seed = 0;
  for (let index = 0; index < period; index += 1) seed += trueRange(bars, index);
  let previous = seed / period;
  out[period - 1] = previous;
  for (let index = period; index < bars.length; index += 1) {
    previous = (previous * (period - 1) + trueRange(bars, index)) / period;
    out[index] = previous;
  }
  return out;
}

export function lastNumber(values: Array<number | null>): number | null {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const value = values[index];
    if (value != null && Number.isFinite(value)) return value;
  }
  return null;
}

export function distanceToHigh(highs: number[], close: number, window = 252): number | null {
  const span = Math.floor(window);
  if (span < 1 || highs.length < span || !(close > 0)) return null;
  const start = highs.length - span;
  let max = -Infinity;
  for (let index = start; index < highs.length; index += 1) max = Math.max(max, highs[index]);
  if (!(max > 0)) return null;
  return ((max - close) / max) * 100;
}

export function brokePriorHigh(highs: number[], closes: number[], window: number): boolean | null {
  const length = Math.floor(window);
  const index = closes.length - 1;
  if (highs.length !== closes.length || index < length || length < 1) return null;
  let max = -Infinity;
  for (let prev = index - length; prev < index; prev += 1) max = Math.max(max, highs[prev]);
  return closes[index] > max;
}

export function relativeVolume(bars: Bar[], lookback = 20): number | null {
  if (bars.length < 2) return null;
  const last = bars[bars.length - 1];
  if (last.volume == null || !(last.volume > 0)) return null;
  let sum = 0;
  let count = 0;
  const start = Math.max(0, bars.length - 1 - lookback);
  for (let index = start; index < bars.length - 1; index += 1) {
    const volume = bars[index].volume;
    if (volume != null && volume > 0) {
      sum += volume;
      count += 1;
    }
  }
  if (!count) return null;
  return last.volume / (sum / count);
}

export function dayChange(bars: Bar[]): number | null {
  if (bars.length < 2) return null;
  const prev = bars[bars.length - 2].close;
  const close = bars[bars.length - 1].close;
  if (!(prev > 0) || !Number.isFinite(close)) return null;
  return ((close - prev) / prev) * 100;
}

/**
 * Göreceli güç, RSI değildir.
 * RS(n) = (Hisse_t / Hisse_t-n) / (BIST100_t / BIST100_t-n) - 1
 * Sonuç yüzde olarak döner. Pozitif değer, hissenin aynı dönemde BIST 100'den daha güçlü olduğunu gösterir.
 */
export function relativeStrength(stockCloses: number[], indexCloses: number[], period: number): number | null {
  if (period < 1) return null;
  if (stockCloses.length <= period || indexCloses.length <= period) return null;
  const stockNow = stockCloses[stockCloses.length - 1];
  const stockThen = stockCloses[stockCloses.length - 1 - period];
  const indexNow = indexCloses[indexCloses.length - 1];
  const indexThen = indexCloses[indexCloses.length - 1 - period];
  if (!(stockThen > 0) || !(indexThen > 0) || !(indexNow > 0) || !Number.isFinite(stockNow)) return null;
  return ((stockNow / stockThen) / (indexNow / indexThen) - 1) * 100;
}

export const RS_FORMULA = "RS(n) = (Hisse_t / Hisse_t-n) / (BIST100_t / BIST100_t-n) - 1";
