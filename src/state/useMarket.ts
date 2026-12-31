import { useContext } from "react";
import { MarketContext } from "./market-context";

export function useMarket() {
  return useContext(MarketContext);
}
