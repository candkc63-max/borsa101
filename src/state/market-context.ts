import { createContext } from "react";
import type { ScreenRow } from "../calc/screen";
import type { MarketBundle } from "../data/types";

export type MarketState = {
  loading: boolean;
  error: string | null;
  bundle: MarketBundle | null;
  rows: ScreenRow[];
};

export const MarketContext = createContext<MarketState>({ loading: true, error: null, bundle: null, rows: [] });
