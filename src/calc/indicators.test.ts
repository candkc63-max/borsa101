import { describe, expect, it } from "vitest";
import { brokePriorHigh, distanceToHigh, ema, relativeStrength, rsi, RS_FORMULA } from "./indicators";
import { missingIsNotZero, validateBars, validateQuote } from "./validate";
import { ratioAllowed } from "./sectors";
import { applyFilters, buildRow, runScan, EMPTY_FILTERS } from "./screen";
import type { Bar } from "./indicators";
import { parseLocaleNumber } from "../lib/format";
import { foldSearch } from "../lib/search";

function series(closes: number[]): Bar[] {
  return closes.map((close, index) => ({
    time: new Date(Date.UTC(2024, 0, 1 + index)).toISOString(),
    open: close,
    high: close,
    low: close,
    close,
    volume: 1000 + index,
  }));
}

describe("indicators", () => {
  it("seeds EMA with the simple average", () => {
    const values = ema([1, 2, 3, 4, 5], 3);
    expect(values[0]).toBeNull();
    expect(values[1]).toBeNull();
    expect(values[2]).toBe(2);
    expect(values[3]).toBeCloseTo(3, 8);
  });

  it("returns RSI 100 when there is no loss", () => {
    const closes = Array.from({ length: 20 }, (_, index) => 10 + index);
    const values = rsi(closes, 14);
    expect(values[14]).toBe(100);
  });

  it("returns RSI 50 for a flat series", () => {
    const values = rsi(Array.from({ length: 20 }, () => 10), 14);
    expect(values[14]).toBe(50);
  });

  it("measures distance to the 52-week high", () => {
    expect(distanceToHigh([10, 12, 11], 9, 3)).toBeCloseTo(25, 8);
  });

  it("does not treat a short history as a 52-week high", () => {
    expect(distanceToHigh([10, 12, 11], 9, 252)).toBeNull();
  });

  it("detects a close above the prior window high", () => {
    expect(brokePriorHigh([10, 11, 12, 11], [10, 11, 12, 13], 3)).toBe(true);
    expect(brokePriorHigh([10, 11, 12, 13], [10, 11, 12, 12], 3)).toBe(false);
  });

  it("computes relative strength against the index, not RSI", () => {
    const stock = [100, 110];
    const index = [100, 105];
    expect(relativeStrength(stock, index, 1)).toBeCloseTo((1.1 / 1.05 - 1) * 100, 8);
    expect(RS_FORMULA).toContain("BIST100");
    expect(relativeStrength([100], [100, 101], 1)).toBeNull();
  });
});

describe("validation", () => {
  it("does not treat missing fundamentals as zero", () => {
    expect(missingIsNotZero(null)).toBeNull();
    expect(missingIsNotZero(undefined)).toBeNull();
    expect(missingIsNotZero(0)).toBe(0);
  });

  it("rejects inverted bars and non-positive prices", () => {
    expect(validateQuote({ ticker: "THYAO", price: -1, changeDay: null, volume: null, asOf: null })).toContain("fiyat pozitif olmalı");
    const bad = series([10, 11]);
    bad[1].high = 1;
    bad[1].low = 12;
    expect(validateBars(bad).length).toBeGreaterThan(0);
  });

  it("keeps bank ratios separate from industrial PE", () => {
    expect(ratioAllowed("bank", "pe")).toBe(false);
    expect(ratioAllowed("bank", "pb")).toBe(true);
    expect(ratioAllowed("insurer", "evEbitda")).toBe(false);
    expect(ratioAllowed("industrial", "pe")).toBe(true);
    expect(ratioAllowed("unknown", "pe")).toBe(false);
  });
});

describe("screen", () => {
  it("drops rows with missing values instead of treating them as zero", () => {
    const row = buildRow("THYAO", "Türk Hava Yolları", undefined, undefined, null, undefined);
    expect(row.price).toBeNull();
    expect(applyFilters([row], { ...EMPTY_FILTERS, priceMin: 1 })).toHaveLength(0);
  });

  it("does not apply an industrial PE filter to a bank", () => {
    const bars = series(Array.from({ length: 30 }, (_, index) => 10 + index * 0.1));
    const row = buildRow(
      "GARAN",
      "Garanti BBVA",
      { ticker: "GARAN", price: 12, changeDay: 1, volume: 1000, asOf: bars[bars.length - 1].time, state: "delayed" },
      bars,
      null,
      { ticker: "GARAN", profile: "bank", pe: 4, pb: 1.1, roe: 20, asOf: null, state: "delayed" },
    );
    expect(row.pe).toBeNull();
    expect(applyFilters([row], { ...EMPTY_FILTERS, peMax: 10 })).toHaveLength(0);
  });

  it("matches tickers that contain I when the query is lowercase ASCII", () => {
    const row = buildRow("ISCTR", "İş Bankası C", undefined, undefined, null, undefined);
    expect(foldSearch("ISCTR")).toBe("isctr");
    expect(applyFilters([row], { ...EMPTY_FILTERS, search: "isctr" })).toHaveLength(1);
    expect(applyFilters([row], { ...EMPTY_FILTERS, search: "bimas" })).toHaveLength(0);
  });

  it("reads Turkish thousands and decimal separators", () => {
    expect(parseLocaleNumber("1.234,50")).toBeCloseTo(1234.5, 8);
    expect(parseLocaleNumber("12,5")).toBeCloseTo(12.5, 8);
    expect(parseLocaleNumber("1.234")).toBe(1234);
  });

  it("runs the relative strength scan only when the index series exists", () => {
    const stock = series(Array.from({ length: 80 }, (_, index) => 100 + index));
    const index = series(Array.from({ length: 80 }, (_, index) => 100 + index * 0.2));
    const withIndex = buildRow("AAA", "Örnek", undefined, stock, index, undefined);
    const without = buildRow("BBB", "Örnek", undefined, stock, null, undefined);
    expect(runScan("goreceli-guc", [withIndex])).toHaveLength(1);
    expect(runScan("goreceli-guc", [without])).toHaveLength(0);
  });
});
