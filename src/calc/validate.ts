import type { Bar } from "./indicators";

export type QuoteInput = {
  ticker: string;
  price: number | null;
  changeDay: number | null;
  volume: number | null;
  asOf: string | null;
};

export function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function validateQuote(quote: QuoteInput): string[] {
  const errors: string[] = [];
  if (!/^[A-Z]{3,6}$/.test(quote.ticker)) errors.push("geçersiz sembol");
  if (quote.price != null && !(quote.price > 0)) errors.push("fiyat pozitif olmalı");
  if (quote.volume != null && quote.volume < 0) errors.push("hacim negatif olamaz");
  if (quote.asOf != null && !Number.isFinite(Date.parse(quote.asOf))) errors.push("geçersiz zaman");
  return errors;
}

export function validateBars(bars: Bar[]): string[] {
  const errors: string[] = [];
  let previous = 0;
  for (const bar of bars) {
    const time = Date.parse(bar.time);
    if (!Number.isFinite(time)) errors.push("geçersiz mum zamanı");
    else if (time < previous) errors.push("mumlar zaman sırasına göre değil");
    previous = Number.isFinite(time) ? time : previous;
    if (![bar.open, bar.high, bar.low, bar.close].every((value) => Number.isFinite(value) && value > 0)) {
      errors.push("mum fiyatı geçersiz");
    }
    if (bar.high < bar.low) errors.push("yüksek, düşükten küçük");
    if (bar.high < bar.close || bar.high < bar.open) errors.push("yüksek, açılış veya kapanışın altında");
    if (bar.low > bar.close || bar.low > bar.open) errors.push("düşük, açılış veya kapanışın üstünde");
    if (bar.volume != null && bar.volume < 0) errors.push("hacim negatif");
  }
  return errors;
}

/** Eksik temel veri sıfır sayılmaz. */
export function missingIsNotZero(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return value;
}
