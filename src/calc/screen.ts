import { dayChange, distanceToHigh, brokePriorHigh, lastNumber, relativeStrength, relativeVolume, rsi, type Bar } from "./indicators";
import { ratioAllowed, type SectorProfile } from "./sectors";
import { missingIsNotZero } from "./validate";
import type { DataState, FundamentalSnapshot, Quote } from "../data/types";
import { foldSearch } from "../lib/search";

export type ScreenRow = {
  ticker: string;
  name: string;
  price: number | null;
  changeDay: number | null;
  volume: number | null;
  relativeVolume: number | null;
  rsi: number | null;
  week52Distance: number | null;
  breakout20: boolean | null;
  rs63: number | null;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  profile: SectorProfile;
  state: DataState;
};

export type ScreenFilters = {
  search: string;
  priceMin: number | null;
  volumeMin: number | null;
  rsiMin: number | null;
  rsiMax: number | null;
  week52Max: number | null;
  relativeVolumeMin: number | null;
  rsMin: number | null;
  peMax: number | null;
  breakout: boolean;
};

export const EMPTY_FILTERS: ScreenFilters = {
  search: "",
  priceMin: null,
  volumeMin: null,
  rsiMin: null,
  rsiMax: null,
  week52Max: null,
  relativeVolumeMin: null,
  rsMin: null,
  peMax: null,
  breakout: false,
};

export function buildRow(
  ticker: string,
  name: string,
  quote: Quote | undefined,
  bars: Bar[] | undefined,
  indexBars: Bar[] | null,
  fundamental: FundamentalSnapshot | undefined,
): ScreenRow {
  const closes = bars?.map((bar) => bar.close) ?? [];
  const highs = bars?.map((bar) => bar.high) ?? [];
  const price = missingIsNotZero(quote?.price ?? (closes.length ? closes[closes.length - 1] : null));
  const profile = fundamental?.profile ?? "unknown";
  return {
    ticker,
    name,
    price: price != null && price > 0 ? price : null,
    changeDay: missingIsNotZero(quote?.changeDay ?? (bars ? dayChange(bars) : null)),
    volume: missingIsNotZero(quote?.volume ?? (bars?.length ? bars[bars.length - 1].volume : null)),
    relativeVolume: bars ? relativeVolume(bars) : null,
    rsi: closes.length ? lastNumber(rsi(closes, 14)) : null,
    week52Distance: price != null && highs.length ? distanceToHigh(highs, price, 252) : null,
    breakout20: bars ? brokePriorHigh(highs, closes, 20) : null,
    rs63: bars && indexBars ? relativeStrength(closes, indexBars.map((bar) => bar.close), 63) : null,
    pe: ratioAllowed(profile, "pe") ? missingIsNotZero(fundamental?.pe) : null,
    pb: ratioAllowed(profile, "pb") ? missingIsNotZero(fundamental?.pb) : null,
    roe: ratioAllowed(profile, "roe") ? missingIsNotZero(fundamental?.roe) : null,
    profile,
    state: quote?.state ?? (bars?.length ? "delayed" : "unavailable"),
  };
}

function passesMin(actual: number | null, min: number | null): boolean {
  if (min == null) return true;
  if (actual == null) return false;
  return actual >= min;
}

function passesMax(actual: number | null, max: number | null): boolean {
  if (max == null) return true;
  if (actual == null) return false;
  return actual <= max;
}

export function applyFilters(rows: ScreenRow[], filters: ScreenFilters): ScreenRow[] {
  const words = foldSearch(filters.search);
  return rows.filter((row) => {
    if (words) {
      const haystack = foldSearch(`${row.ticker} ${row.name}`);
      if (!haystack.includes(words)) return false;
    }
    if (!passesMin(row.price, filters.priceMin)) return false;
    if (!passesMin(row.volume, filters.volumeMin)) return false;
    if (!passesMin(row.rsi, filters.rsiMin)) return false;
    if (!passesMax(row.rsi, filters.rsiMax)) return false;
    if (!passesMax(row.week52Distance, filters.week52Max)) return false;
    if (!passesMin(row.relativeVolume, filters.relativeVolumeMin)) return false;
    if (!passesMin(row.rs63, filters.rsMin)) return false;
    if (filters.peMax != null) {
      if (!ratioAllowed(row.profile, "pe") || row.pe == null || row.pe > filters.peMax) return false;
    }
    if (filters.breakout && row.breakout20 !== true) return false;
    return true;
  });
}

export type ScanId = "goreceli-guc" | "hacimli-kirilim" | "52-haftalik-zirve";

export const SCANS: {
  id: ScanId;
  title: string;
  summary: string;
  formula: string;
  needs: string;
}[] = [
  {
    id: "goreceli-guc",
    title: "Göreceli güç",
    summary: "Son 63 işlem gününde BIST 100'e göre daha güçlü kapanan hisseler. Bu ölçü RSI değildir.",
    formula: "RS(63) = (Hisse_t / Hisse_t-63) / (BIST100_t / BIST100_t-63) - 1. Listede RS > 0 olanlar yer alır.",
    needs: "Hisse günlük kapanışları ve BIST 100 günlük kapanışları.",
  },
  {
    id: "hacimli-kirilim",
    title: "Hacimli kırılım",
    summary: "Son kapanışı önceki 20 günün en yükseğinin üstünde olan ve göreceli hacmi 1,5'in üstünde olan hisseler.",
    formula: "Kapanış_t > max(Yüksek_t-20 … Yüksek_t-1) ve Göreceli hacim = Hacim_t / ortalama(Hacim_t-20 … Hacim_t-1) > 1,5.",
    needs: "Günlük yüksek, kapanış ve hacim.",
  },
  {
    id: "52-haftalik-zirve",
    title: "52 haftalık zirve",
    summary: "Son kapanışı 52 haftalık zirveye yüzde 3 veya daha yakın olan hisseler.",
    formula: "Uzaklık % = (52h yüksek - kapanış) / 52h yüksek × 100. Listede uzaklık ≤ 3 olanlar yer alır.",
    needs: "En az bir yıllık günlük yüksek ve son kapanış.",
  },
];

export function runScan(id: ScanId, rows: ScreenRow[]): ScreenRow[] {
  if (id === "goreceli-guc") {
    return rows.filter((row) => row.rs63 != null && row.rs63 > 0).sort((a, b) => (b.rs63 ?? 0) - (a.rs63 ?? 0));
  }
  if (id === "hacimli-kirilim") {
    return rows
      .filter((row) => row.breakout20 === true && row.relativeVolume != null && row.relativeVolume > 1.5)
      .sort((a, b) => (b.relativeVolume ?? 0) - (a.relativeVolume ?? 0));
  }
  return rows
    .filter((row) => row.week52Distance != null && row.week52Distance <= 3)
    .sort((a, b) => (a.week52Distance ?? 99) - (b.week52Distance ?? 99));
}
