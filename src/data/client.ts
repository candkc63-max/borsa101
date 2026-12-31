import type { MarketBundle } from "./types";

export async function loadMarket(): Promise<MarketBundle> {
  const response = await fetch("/api/market");
  if (!response.ok) {
    throw new Error("Piyasa verisi alınamadı");
  }
  return (await response.json()) as MarketBundle;
}
