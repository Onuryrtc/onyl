import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { PulseChart } from "@/components/pulse-chart";
import { loadPulse } from "@/lib/ammora/actions";
import type { MarketSummary, PoolModel, PulseResult } from "@/lib/ammora/types";
import { formatRaw, prettyAmount } from "@/lib/format";
import { explorerAddress, shortId } from "@/lib/giwa";
import { useMarkets } from "@/lib/markets";
import { useTerminal } from "@/lib/terminal";

export const Route = createFileRoute("/")({ component: PoolsPage });

const FILTERS: { id: "all" | PoolModel; label: string }[] = [
  { id: "all", label: "All" },
  { id: "dbc", label: "Curves" },
  { id: "concentrated", label: "Concentrated" },
  { id: "compounding", label: "Compounding" },
  { id: "almm", label: "ALMM" },
];

function modelLabel(model: PoolModel) {
  if (model === "dbc") return "Launch curve";
  if (model === "concentrated") return "Concentrated";
  if (model === "compounding") return "Compounding";
  return "ALMM";
}

function PoolsPage() {
  const markets = useMarkets();
  const pool = useTerminal((state) => state.pool);
  const setPool = useTerminal((state) => state.setPool);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [pulse, setPulse] = useState<PulseResult | null>(null);
  const [pulseError, setPulseError] = useState<string | null>(null);
  const [pulseLoading, setPulseLoading] = useState(false);

  const visible = useMemo(() => {
    const rows = markets.data?.markets ?? [];
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter !== "all" && row.model !== filter) return false;
      if (!q) return true;
      return (
        row.baseSymbol.toLowerCase().includes(q) ||
        row.quoteSymbol.toLowerCase().includes(q) ||
        row.pool.toLowerCase().includes(q) ||
        row.baseName.toLowerCase().includes(q)
      );
    });
  }, [markets.data, query, filter]);

  useEffect(() => {
    if (!markets.data?.markets.length) return;
    if (pool && markets.data.markets.some((row) => row.pool === pool)) return;
    setPool(markets.data.markets[0]!.pool);
  }, [markets.data, pool, setPool]);

  useEffect(() => {
    if (!pool) return;
    let cancel = false;
    setPulse(null);
    setPulseLoading(true);
    setPulseError(null);
    loadPulse({ data: { pool, span: markets.span } })
      .then((value) => {
        if (!cancel) setPulse(value);
      })
      .catch((caught: unknown) => {
        if (!cancel) setPulseError(caught instanceof Error ? caught.message : "Quote failed.");
      })
      .finally(() => {
        if (!cancel) setPulseLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [pool, markets.span]);

  const selected = markets.data?.markets.find((row) => row.pool === pool) ?? null;

  return (
    <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
      <section className="glass rounded-card p-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-4xl italic leading-none">Pool explorer</h1>
            <p className="mt-2 text-sm text-muted">
              Factory logs on GIWA Sepolia. No invented markets.
            </p>
          </div>
        </div>
        <label className="mt-4 block">
          <span className="sr-only">Search pools</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Symbol or pool address"
            className="h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm text-fg outline-none placeholder:text-muted"
          />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={
                "h-9 rounded-full px-3 text-sm " +
                (filter === item.id ? "bg-electric text-bg" : "border border-line text-muted")
              }
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-muted">
          <span className="font-mono">
            {markets.data ? `head ${markets.data.head}` : "reading chain"}
          </span>
          <button
            type="button"
            className="text-aqua"
            onClick={() => markets.setSpan(markets.span === "recent" ? "wide" : "recent")}
          >
            {markets.span === "recent" ? "Widen scan" : "Recent window"}
          </button>
        </div>
        {markets.loading ? <p className="mt-6 text-sm text-muted">Scanning reviewed factories…</p> : null}
        {markets.error ? <p className="mt-6 text-sm text-aqua">{markets.error}</p> : null}
        <ul className="mt-3 max-h-[32rem] space-y-2 overflow-auto pr-1">
          {visible.map((row) => (
            <li key={row.pool}>
              <button
                type="button"
                onClick={() => setPool(row.pool)}
                className={
                  "w-full rounded-2xl border px-3 py-3 text-left " +
                  (row.pool === pool ? "border-aqua bg-panel" : "border-line bg-bg/40")
                }
              >
                <PoolRow row={row} />
              </button>
            </li>
          ))}
        </ul>
        {!markets.loading && visible.length === 0 ? (
          <p className="mt-6 text-sm text-muted">No pools match this filter in the loaded window.</p>
        ) : null}
      </section>

      <section className="glass rounded-card p-5">
        {!selected ? (
          <p className="text-sm text-muted">Select a pool once the scan finishes.</p>
        ) : (
          <PulsePanel
            market={selected}
            pulse={pulse}
            loading={pulseLoading}
            error={pulseError}
            indexerUp={markets.data?.indexerUp ?? false}
            onTrade={() => setPool(selected.pool)}
          />
        )}
      </section>
    </div>
  );
}

function PoolRow({ row }: { row: MarketSummary }) {
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium">
          {row.baseSymbol}
          <span className="text-muted"> / {row.quoteSymbol}</span>
        </span>
        <span className="rounded-full border border-line px-2 py-1 font-mono text-[11px] text-aqua">
          {modelLabel(row.model)}
        </span>
      </div>
      <p className="mt-1 font-mono text-xs text-muted">{shortId(row.pool, 8, 6)}</p>
    </>
  );
}

function PulsePanel({
  market,
  pulse,
  loading,
  error,
  indexerUp,
  onTrade,
}: {
  market: MarketSummary;
  pulse: PulseResult | null;
  loading: boolean;
  error: string | null;
  indexerUp: boolean;
  onTrade: () => void;
}) {
  const curve = pulse?.curve;
  const balances = pulse?.balances;
  const baseReserve = curve?.baseReserve ?? balances?.baseBalance;
  const quoteReserve = curve?.quoteReserve ?? balances?.quoteBalance;
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs tracking-[0.16em] text-aqua uppercase">Liquidity pulse</p>
          <h2 className="mt-1 font-serif text-4xl italic">
            {market.baseSymbol}
            <span className="text-muted"> / {market.quoteSymbol}</span>
          </h2>
          <p className="mt-1 text-sm text-muted">{market.baseName}</p>
        </div>
        <Link
          to="/swap"
          onClick={onTrade}
          className="inline-flex h-11 items-center rounded-full bg-electric px-4 text-sm font-semibold text-bg"
        >
          Trade this pool
        </Link>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Stat
          label={curve ? "Base reserve" : "Base held by pool"}
          value={formatRaw(baseReserve, market.baseDecimals)}
          unit={market.baseSymbol}
        />
        <Stat
          label={curve ? "Quote reserve" : "Quote held by pool"}
          value={formatRaw(quoteReserve, market.quoteDecimals)}
          unit={market.quoteSymbol}
        />
        <Stat
          label="Fee"
          value={curve ? `${(curve.feeBps / 100).toFixed(2)}%` : "Quoted at swap"}
          unit={curve ? curve.statusLabel : modelLabel(market.model)}
        />
      </div>
      {curve ? (
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs text-muted">
            <span>Quote reserve vs migration threshold</span>
            <span className="font-mono">
              {curve.migrationProgressBps === null ? "—" : `${(curve.migrationProgressBps / 100).toFixed(1)}%`}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-bg">
            <div
              className="h-full bg-aqua"
              style={{ width: `${Math.min(100, (curve.migrationProgressBps ?? 0) / 100)}%` }}
            />
          </div>
          {curve.canonicalPool ? (
            <a className="mt-2 inline-block text-xs text-aqua" href={explorerAddress(curve.canonicalPool)} target="_blank" rel="noreferrer">
              Canonical pool {shortId(curve.canonicalPool)}
            </a>
          ) : null}
        </div>
      ) : null}
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-medium">Buy-side impact</h3>
          <span className="font-mono text-xs text-muted">
            {pulse ? `block ${pulse.asOfBlock}` : loading ? "quoting" : ""}
          </span>
        </div>
        {loading ? <p className="text-sm text-muted">Asking the SDK for four exact-input sizes…</p> : null}
        {error ? <p className="text-sm text-aqua">{error}</p> : null}
        {pulse ? <PulseChart steps={pulse.ladder} /> : null}
        {pulse?.ladder.length ? (
          <ul className="mt-2 space-y-1 font-mono text-xs text-muted">
            {pulse.ladder.map((step) => (
              <li key={step.amountIn}>
                {step.amountIn} {market.quoteSymbol} → {prettyAmount(step.amountOut)} {market.baseSymbol}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted">
        {indexerUp
          ? "The Ammora indexer answered. This view still uses live quotes rather than candles."
          : "The Ammora market indexer did not answer, so historical candles and volume are omitted. Depth above is quoted live from GIWA."}
        {pulse ? ` ${pulse.ladderNote}` : ""}
      </p>
      <a className="mt-3 inline-block text-xs text-aqua" href={explorerAddress(market.pool)} target="_blank" rel="noreferrer">
        View pool {shortId(market.pool)}
      </a>
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="rounded-2xl border border-line bg-bg/50 px-3 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-mono text-lg text-fg">{value}</p>
      <p className="text-xs text-aqua">{unit}</p>
    </div>
  );
}
