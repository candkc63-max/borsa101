import type { Bar } from "../calc/indicators";
import type { SectorProfile } from "../calc/sectors";

export type DataState = "ok" | "delayed" | "missing" | "unavailable";

export type ProviderMeta = {
  id: string;
  label: string;
  delayed: boolean;
  licensed: boolean;
  note: string;
};

export type Quote = {
  ticker: string;
  price: number | null;
  changeDay: number | null;
  volume: number | null;
  asOf: string | null;
  state: DataState;
};

export type FundamentalSnapshot = {
  ticker: string;
  profile: SectorProfile;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  asOf: string | null;
  state: DataState;
};

export type IndexBook = {
  source: string;
  asOf: string;
  verified: true;
  bist100: string[];
  bist50: string[];
};

export type MarketDataProvider = {
  meta: ProviderMeta;
  quotes(): Promise<Quote[]>;
  bars(ticker: string): Promise<Bar[] | null>;
  indexBars(index: "XU100"): Promise<Bar[] | null>;
};

export type FundamentalDataProvider = {
  meta: ProviderMeta;
  snapshot(ticker: string): Promise<FundamentalSnapshot | null>;
};

export type IndexConstituentProvider = {
  meta: ProviderMeta;
  book(): Promise<IndexBook | null>;
};

export type CorporateActionsProvider = {
  meta: ProviderMeta;
  actions(ticker: string): Promise<{ state: DataState; items: never[] }>;
};

export type NewsProvider = {
  meta: ProviderMeta;
  headlines(): Promise<{ state: DataState; items: never[] }>;
};

export type MarketBundle = {
  quotes: Quote[];
  bars: Record<string, Bar[]>;
  indexBars: Bar[] | null;
  fundamentals: Record<string, FundamentalSnapshot>;
  membership: IndexBook | null;
  providers: {
    market: ProviderMeta;
    fundamental: ProviderMeta;
    index: ProviderMeta;
    corporate: ProviderMeta;
    news: ProviderMeta;
  };
  fixture: boolean;
  asOf: string | null;
};
