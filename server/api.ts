import type { IncomingMessage, ServerResponse } from "node:http";
import { DIRECTORY } from "../src/data/directory.ts";
import type { MarketBundle } from "../src/data/types.ts";
import { selectProviders } from "./providers.ts";

type CacheEntry = { expires: number; body: unknown };

const cache = new Map<string, CacheEntry>();
const TTL_MS = 15 * 60 * 1000;

function send(res: ServerResponse, status: number, body: unknown) {
  const json = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(json);
}

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.body as T;
  const body = await load();
  cache.set(key, { expires: Date.now() + TTL_MS, body });
  return body;
}

async function bundle(): Promise<MarketBundle> {
  const providers = selectProviders();
  const quotes = await providers.market.quotes();
  const bars: MarketBundle["bars"] = {};
  for (const item of DIRECTORY) {
    const series = await providers.market.bars(item.ticker);
    if (series) bars[item.ticker] = series;
  }
  const fundamentals: MarketBundle["fundamentals"] = {};
  for (const item of DIRECTORY) {
    const snapshot = await providers.fundamental.snapshot(item.ticker);
    if (snapshot) fundamentals[item.ticker] = snapshot;
  }
  const indexBars = await providers.market.indexBars("XU100");
  const membership = await providers.index.book();
  const asOf = quotes.find((quote) => quote.asOf)?.asOf ?? null;
  return {
    quotes,
    bars,
    indexBars,
    fundamentals,
    membership,
    providers: {
      market: providers.market.meta,
      fundamental: providers.fundamental.meta,
      index: providers.index.meta,
      corporate: providers.corporate.meta,
      news: providers.news.meta,
    },
    fixture: providers.fixture,
    asOf,
  };
}

export async function handleApi(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = req.url ?? "";
  if (!url.startsWith("/api/")) {
    next();
    return;
  }
  if (req.method !== "GET") {
    send(res, 405, { error: "Yalnızca GET" });
    return;
  }
  try {
    if (url.startsWith("/api/health")) {
      send(res, 200, { ok: true });
      return;
    }
    if (url.startsWith("/api/market")) {
      const body = await cached(`market:${process.env.BORSA101_DEV_FIXTURE ?? "0"}:${process.env.NODE_ENV ?? ""}`, bundle);
      send(res, 200, body);
      return;
    }
    send(res, 404, { error: "Bilinmeyen uç" });
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : "Veri alınamadı";
    send(res, 502, { error: message });
  }
}
