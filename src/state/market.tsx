import { useEffect, useMemo, useState, type ReactNode } from "react";
import { buildRow } from "../calc/screen";
import { loadMarket } from "../data/client";
import { DIRECTORY } from "../data/directory";
import type { MarketBundle } from "../data/types";

import { MarketContext } from "./market-context";

export function MarketProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bundle, setBundle] = useState<MarketBundle | null>(null);

  useEffect(() => {
    let alive = true;
    loadMarket()
      .then((data) => {
        if (!alive) return;
        setBundle(data);
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (!alive) return;
        setError(reason instanceof Error ? reason.message : "Veri alınamadı");
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const rows = useMemo(() => {
    if (!bundle) {
      return DIRECTORY.map((item) => buildRow(item.ticker, item.name, undefined, undefined, null, undefined));
    }
    const quotes = new Map(bundle.quotes.map((quote) => [quote.ticker, quote]));
    return DIRECTORY.map((item) =>
      buildRow(item.ticker, item.name, quotes.get(item.ticker), bundle.bars[item.ticker], bundle.indexBars, bundle.fundamentals[item.ticker]),
    );
  }, [bundle]);

  const value = useMemo(() => ({ loading, error, bundle, rows }), [loading, error, bundle, rows]);
  return <MarketContext.Provider value={value}>{children}</MarketContext.Provider>;
}

