import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { listMarkets } from "./ammora/actions";
import type { MarketList } from "./ammora/types";

type MarketsContextValue = {
  span: "recent" | "wide";
  setSpan: (span: "recent" | "wide") => void;
  data: MarketList | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
};

const MarketsContext = createContext<MarketsContextValue | null>(null);

export function MarketsProvider({ children }: { children: ReactNode }) {
  const [span, setSpan] = useState<"recent" | "wide">("recent");
  const [data, setData] = useState<MarketList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    listMarkets({ data: { span } })
      .then((value) => {
        if (cancel) return;
        setData(value);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (cancel) return;
        setError(caught instanceof Error ? caught.message : "GIWA could not be read.");
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [span, tick]);

  return (
    <MarketsContext.Provider
      value={{
        span,
        setSpan,
        data,
        loading,
        error,
        reload: () => setTick((value) => value + 1),
      }}
    >
      {children}
    </MarketsContext.Provider>
  );
}

export function useMarkets() {
  const value = useContext(MarketsContext);
  if (!value) throw new Error("MarketsProvider is missing");
  return value;
}
