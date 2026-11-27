import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { erc20Abi, formatEther, getAddress } from "viem";
import { formatRaw } from "@/lib/format";
import { explorerTx, shortId } from "@/lib/giwa";
import { readFills, type LocalFill } from "@/lib/history";
import { useMarkets } from "@/lib/markets";
import { publicClient, useWallet } from "@/lib/wallet";

export const Route = createFileRoute("/positions")({ component: PositionsPage });

type Holding = {
  token: string;
  symbol: string;
  decimals: number;
  raw: string;
};

type FillView = LocalFill & { status: "pending" | "success" | "reverted" | "unknown" };

function PositionsPage() {
  const wallet = useWallet();
  const markets = useMarkets();
  const [eth, setEth] = useState<string | null>(null);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [fills, setFills] = useState<FillView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!wallet.address) return;
    const owner = wallet.address;
    let cancel = false;
    setLoading(true);
    setError(null);
    const tokens = new Map<string, { symbol: string; decimals: number }>();
    for (const market of markets.data?.markets ?? []) {
      tokens.set(market.baseToken.toLowerCase(), { symbol: market.baseSymbol, decimals: market.baseDecimals });
      tokens.set(market.quoteToken.toLowerCase(), { symbol: market.quoteSymbol, decimals: market.quoteDecimals });
    }
    void (async () => {
      try {
        const native = await publicClient.getBalance({ address: owner });
        const rows = await Promise.all(
          [...tokens.entries()].map(async ([token, meta]) => {
            const raw = await publicClient.readContract({
              address: getAddress(token),
              abi: erc20Abi,
              functionName: "balanceOf",
              args: [owner],
            });
            return { token, symbol: meta.symbol, decimals: meta.decimals, raw: raw.toString() };
          }),
        );
        const local = readFills();
        const withStatus = await Promise.all(
          local.map(async (fill) => {
            try {
              const receipt = await publicClient.getTransactionReceipt({ hash: fill.hash as `0x${string}` });
              return { ...fill, status: receipt.status === "success" ? "success" : "reverted" } as FillView;
            } catch {
              return { ...fill, status: "pending" } as FillView;
            }
          }),
        );
        if (cancel) return;
        setEth(formatEther(native));
        setHoldings(rows.sort((a, b) => (BigInt(a.raw) < BigInt(b.raw) ? 1 : -1)));
        setFills(withStatus);
      } catch (caught) {
        if (!cancel) setError(caught instanceof Error ? caught.message : "Could not read balances.");
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [wallet.address, markets.data]);

  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="glass rounded-card p-5">
        <p className="font-mono text-xs tracking-[0.16em] text-aqua uppercase">My positions</p>
        <h1 className="mt-1 font-serif text-4xl italic">Wallet balances</h1>
        <p className="mt-2 text-sm text-muted">
          ETH and the tokens in the scanned pools are read with balanceOf. ALMM NFT positions are not listed: the Ammora indexer that serves them did not answer, and ONYL will not invent a position.
        </p>
        {!wallet.address ? (
          <button type="button" onClick={() => void wallet.connect()} className="mt-5 h-11 rounded-full bg-electric px-4 text-sm font-semibold text-bg">
            Connect wallet
          </button>
        ) : null}
        {loading ? <p className="mt-4 text-sm text-muted">Reading balances…</p> : null}
        {error ? <p className="mt-4 text-sm text-aqua">{error}</p> : null}
        {wallet.address ? (
          <ul className="mt-4 divide-y divide-line">
            <li className="flex items-center justify-between py-3">
              <span>ETH</span>
              <span className="font-mono">{eth ?? "—"}</span>
            </li>
            {holdings.map((holding) => (
              <li key={holding.token} className="flex items-center justify-between gap-3 py-3">
                <span>
                  {holding.symbol}
                  <span className="mt-1 block font-mono text-xs text-muted">{shortId(holding.token)}</span>
                </span>
                <span className={"font-mono " + (holding.raw === "0" ? "text-muted" : "text-fg")}>
                  {formatRaw(holding.raw, holding.decimals)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      <section className="glass rounded-card p-5">
        <h2 className="text-sm font-medium">Swaps signed in ONYL</h2>
        <p className="mt-2 text-sm text-muted">
          Only transactions this browser submitted through ONYL. Receipt status is re-read from GIWA. This is not a full wallet history.
        </p>
        {fills.length === 0 ? <p className="mt-4 text-sm text-muted">No local fills yet.</p> : null}
        <ul className="mt-3 space-y-3">
          {fills.map((fill) => (
            <li key={fill.hash} className="rounded-2xl border border-line px-3 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">
                  {fill.amountIn} {fill.symbolIn} → {fill.expectedOut} {fill.symbolOut}
                </span>
                <span className="font-mono text-xs text-aqua">{fill.status}</span>
              </div>
              <a className="mt-1 inline-block font-mono text-xs text-muted" href={explorerTx(fill.hash)} target="_blank" rel="noreferrer">
                {shortId(fill.hash)}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
