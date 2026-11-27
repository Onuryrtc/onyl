import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PulseChart } from "@/components/pulse-chart";
import { loadPulse } from "@/lib/ammora/actions";
import type { PulseResult } from "@/lib/ammora/types";
import { formatRaw } from "@/lib/format";
import { useMarkets } from "@/lib/markets";

export const Route = createFileRoute("/compare")({ component: ComparePage });

function useOnePulse(pool: string, span: "recent" | "wide") {
  const [pulse, setPulse] = useState<PulseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!pool) return;
    let cancel = false;
    setLoading(true);
    setPulse(null);
    setError(null);
    loadPulse({ data: { pool, span } })
      .then((value) => {
        if (!cancel) setPulse(value);
      })
      .catch((caught: unknown) => {
        if (!cancel) setError(caught instanceof Error ? caught.message : "Could not quote this pool.");
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [pool, span]);
  return { pulse, error, loading };
}

function ComparePage() {
  const markets = useMarkets();
  const rows = markets.data?.markets ?? [];
  const [left, setLeft] = useState("");
  const [right, setRight] = useState("");

  useEffect(() => {
    if (!rows.length) return;
    if (!left) setLeft(rows[0]!.pool);
    if (!right) setRight(rows[Math.min(1, rows.length - 1)]!.pool);
  }, [rows, left, right]);

  const a = useOnePulse(left, markets.span);
  const b = useOnePulse(right, markets.span);

  return (
    <div>
      <p className="font-mono text-xs tracking-[0.16em] text-aqua uppercase">Token compare</p>
      <h1 className="mt-1 font-serif text-4xl italic">Two live quotes, not a blended score</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Each side is an independent Ammora exact-input ladder. Price impact is measured against that pool's smallest quoted size.
        {markets.data && !markets.data.indexerUp
          ? " The Ammora indexer is not answering, so volume history is left blank."
          : " Volume history is not part of this comparison."}
      </p>
      {markets.loading ? <p className="mt-4 text-sm text-muted">Scanning pools…</p> : null}
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Column title="Left" pool={left} pools={rows} onChange={setLeft} state={a} />
        <Column title="Right" pool={right} pools={rows} onChange={setRight} state={b} />
      </div>
    </div>
  );
}

function Column({
  title,
  pool,
  pools,
  onChange,
  state,
}: {
  title: string;
  pool: string;
  pools: { pool: string; baseSymbol: string; quoteSymbol: string; model: string }[];
  onChange: (pool: string) => void;
  state: { pulse: PulseResult | null; error: string | null; loading: boolean };
}) {
  const market = state.pulse?.market;
  const curve = state.pulse?.curve;
  const largest = state.pulse?.ladder.at(-1);
  return (
    <section className="glass rounded-card p-4">
      <p className="text-xs text-muted">{title}</p>
      <select
        className="mt-2 h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg"
        value={pool}
        onChange={(event) => onChange(event.target.value)}
      >
        {pools.map((row) => (
          <option key={row.pool} value={row.pool}>
            {row.baseSymbol} / {row.quoteSymbol} · {row.model}
          </option>
        ))}
      </select>
      {state.loading ? <p className="mt-4 text-sm text-muted">Quoting…</p> : null}
      {state.error ? <p className="mt-4 text-sm text-aqua">{state.error}</p> : null}
      {market && state.pulse ? (
        <div className="mt-4 space-y-3">
          <h2 className="font-serif text-3xl italic">
            {market.baseSymbol}
            <span className="text-muted"> / {market.quoteSymbol}</span>
          </h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Fact label="Quote liquidity" value={`${formatRaw(curve?.quoteReserve ?? state.pulse.balances?.quoteBalance, market.quoteDecimals)} ${market.quoteSymbol}`} />
            <Fact label="Base liquidity" value={`${formatRaw(curve?.baseReserve ?? state.pulse.balances?.baseBalance, market.baseDecimals)} ${market.baseSymbol}`} />
            <Fact label="Fee" value={curve ? `${(curve.feeBps / 100).toFixed(2)}%` : "At swap time"} />
            <Fact label="Largest-size impact" value={largest?.impactBps === null || largest?.impactBps === undefined ? "—" : `${(largest.impactBps / 100).toFixed(2)}%`} />
          </dl>
          <PulseChart steps={state.pulse.ladder} />
          <p className="text-xs text-muted">Volume: not loaded. This column is the live quote ladder only.</p>
        </div>
      ) : null}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-bg/40 p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 font-mono text-sm">{value}</dd>
    </div>
  );
}
