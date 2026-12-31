import type { Bar } from "../src/calc/indicators.ts";
import { DIRECTORY } from "../src/data/directory.ts";
import type {
  CorporateActionsProvider,
  FundamentalDataProvider,
  FundamentalSnapshot,
  IndexConstituentProvider,
  MarketDataProvider,
  NewsProvider,
  ProviderMeta,
  Quote,
} from "../src/data/types.ts";

const UNAVAILABLE_NOTE =
  "Lisanslı piyasa verisi bağlı değil. Borsa İstanbul dağıtımı sözleşme ister. Ücretsiz kaynakların yeniden dağıtım hakkı doğrulanmadan veri çekilmez.";

function unavailableMeta(id: string, label: string): ProviderMeta {
  return { id, label, delayed: true, licensed: false, note: UNAVAILABLE_NOTE };
}

export const unavailableMarket: MarketDataProvider = {
  meta: unavailableMeta("market-unavailable", "Piyasa verisi yok"),
  async quotes() {
    return DIRECTORY.map((item) => ({
      ticker: item.ticker,
      price: null,
      changeDay: null,
      volume: null,
      asOf: null,
      state: "unavailable" as const,
    }));
  },
  async bars() {
    return null;
  },
  async indexBars() {
    return null;
  },
};

export const unavailableFundamental: FundamentalDataProvider = {
  meta: unavailableMeta("fundamental-unavailable", "Temel veri yok"),
  async snapshot() {
    return null;
  },
};

export const unavailableIndex: IndexConstituentProvider = {
  meta: {
    id: "index-unavailable",
    label: "Endeks üyeliği yok",
    delayed: true,
    licensed: false,
    note: "BIST 100 ve BIST 50 listesi doğrulanmış kaynak olmadan yayımlanmaz.",
  },
  async book() {
    return null;
  },
};

export const unavailableCorporate: CorporateActionsProvider = {
  meta: unavailableMeta("corporate-unavailable", "Sermaye işlemleri yok"),
  async actions() {
    return { state: "unavailable", items: [] };
  },
};

export const unavailableNews: NewsProvider = {
  meta: unavailableMeta("news-unavailable", "Haber yok"),
  async headlines() {
    return { state: "unavailable", items: [] };
  },
};

function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function fixtureBars(seedKey: string, days: number, end: Date): Bar[] {
  let state = hash(seedKey) || 1;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
  const bars: Bar[] = [];
  let close = 40 + (hash(seedKey) % 200);
  const cursor = new Date(end);
  cursor.setUTCHours(15, 0, 0, 0);
  while (bars.length < days) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) {
      const drift = (next() - 0.48) * 0.03;
      const open = close;
      close = Math.max(1, close * (1 + drift));
      const high = Math.max(open, close) * (1 + next() * 0.01);
      const low = Math.min(open, close) * (1 - next() * 0.01);
      bars.push({
        time: cursor.toISOString(),
        open,
        high,
        low,
        close,
        volume: Math.round(500_000 + next() * 4_000_000),
      });
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return bars.reverse();
}

const FIXTURE_NOTE = "Geliştirme örneği. Bu sayılar piyasa verisi değildir ve üretimde gösterilmez.";

export function fixtureEnabled(): boolean {
  return process.env.BORSA101_DEV_FIXTURE === "1" && process.env.NODE_ENV === "development";
}

export function createFixtureMarket(now = new Date()): MarketDataProvider {
  const index = fixtureBars("XU100-fixture", 280, now);
  const byTicker = new Map(DIRECTORY.map((item) => [item.ticker, fixtureBars(`${item.ticker}-fixture`, 280, now)]));
  return {
    meta: { id: "market-fixture", label: "Geliştirme örneği", delayed: true, licensed: false, note: FIXTURE_NOTE },
    async quotes() {
      return DIRECTORY.map((item) => {
        const bars = byTicker.get(item.ticker) ?? [];
        const last = bars[bars.length - 1];
        const prev = bars[bars.length - 2];
        const quote: Quote = {
          ticker: item.ticker,
          price: last?.close ?? null,
          changeDay: last && prev ? ((last.close - prev.close) / prev.close) * 100 : null,
          volume: last?.volume ?? null,
          asOf: last?.time ?? null,
          state: "delayed",
        };
        return quote;
      });
    },
    async bars(ticker) {
      return byTicker.get(ticker.toUpperCase()) ?? null;
    },
    async indexBars() {
      return index;
    },
  };
}

export function createFixtureFundamental(now = new Date()): FundamentalDataProvider {
  return {
    meta: { id: "fundamental-fixture", label: "Geliştirme örneği", delayed: true, licensed: false, note: FIXTURE_NOTE },
    async snapshot(ticker) {
      const key = ticker.toUpperCase();
      if (!DIRECTORY.some((item) => item.ticker === key)) return null;
      const bank = ["GARAN", "AKBNK", "YKBNK", "ISCTR", "VAKBN"].includes(key);
      const insurer = ["ANHYT", "TURSG"].includes(key);
      const profile = bank ? "bank" : insurer ? "insurer" : "industrial";
      const seed = hash(key);
      const snapshot: FundamentalSnapshot = {
        ticker: key,
        profile,
        pe: profile === "industrial" ? 4 + (seed % 180) / 10 : null,
        pb: 0.6 + (seed % 40) / 10,
        roe: 8 + (seed % 250) / 10,
        asOf: now.toISOString(),
        state: "delayed",
      };
      return snapshot;
    },
  };
}

export function selectProviders() {
  if (fixtureEnabled()) {
    return {
      market: createFixtureMarket(),
      fundamental: createFixtureFundamental(),
      index: unavailableIndex,
      corporate: unavailableCorporate,
      news: unavailableNews,
      fixture: true,
    };
  }
  return {
    market: unavailableMarket,
    fundamental: unavailableFundamental,
    index: unavailableIndex,
    corporate: unavailableCorporate,
    news: unavailableNews,
    fixture: false,
  };
}
