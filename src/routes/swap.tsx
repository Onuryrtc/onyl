import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { encodeFunctionData, erc20Abi, getAddress, parseEther, type Address, type Hex } from "viem";
import { planSwap } from "@/lib/ammora/actions";
import type { SwapPlan } from "@/lib/ammora/types";
import { bpsLabel, formatRaw } from "@/lib/format";
import { explorerTx, GIWA_CHAIN_ID, shortId } from "@/lib/giwa";
import { rememberFill } from "@/lib/history";
import { useMarkets } from "@/lib/markets";
import { useTerminal } from "@/lib/terminal";
import { publicClient, useWallet } from "@/lib/wallet";

export const Route = createFileRoute("/swap")({ component: SwapPage });

const depositAbi = [
  {
    type: "function",
    name: "deposit",
    stateMutability: "payable",
    inputs: [],
    outputs: [],
  },
] as const;

function SwapPage() {
  const wallet = useWallet();
  const markets = useMarkets();
  const pool = useTerminal((state) => state.pool);
  const setPool = useTerminal((state) => state.setPool);
  const rows = markets.data?.markets ?? [];
  const market = rows.find((row) => row.pool === pool) ?? rows[0] ?? null;
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amount, setAmount] = useState("0.001");
  const [slippage, setSlippage] = useState(100);
  const [plan, setPlan] = useState<SwapPlan | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [wrapAmount, setWrapAmount] = useState("0.01");

  useEffect(() => {
    if (!pool && market) setPool(market.pool);
  }, [market, pool, setPool]);

  useEffect(() => {
    setPlan(null);
    setHash(null);
    setError(null);
  }, [market?.pool, side, amount, slippage]);

  const tokenIn = market ? (side === "buy" ? market.quoteToken : market.baseToken) : null;
  const symbolIn = market ? (side === "buy" ? market.quoteSymbol : market.baseSymbol) : "";
  const symbolOut = market ? (side === "buy" ? market.baseSymbol : market.quoteSymbol) : "";
  const decimalsOut = market ? (side === "buy" ? market.baseDecimals : market.quoteDecimals) : 18;

  const prepare = async () => {
    if (!market || !tokenIn || !wallet.address) {
      setError(wallet.address ? "Pick a pool first." : "Connect a wallet. The quote is bound to the payer.");
      return;
    }
    setBusy("Quoting on GIWA…");
    setError(null);
    setHash(null);
    try {
      const next = await planSwap({
        data: {
          pool: market.pool,
          tokenIn,
          amount,
          payer: wallet.address,
          slippageBps: slippage,
          span: markets.span,
        },
      });
      setPlan(next);
    } catch (caught) {
      setPlan(null);
      setError(caught instanceof Error ? caught.message : "The SDK could not quote this swap.");
    } finally {
      setBusy(null);
    }
  };

  const sign = async () => {
    if (!plan || !market || !wallet.address) return;
    if (!plan.executable) return;
    if (Date.now() > plan.expiresAtMs) {
      setError("This quote expired. Prepare it again. ONYL will not reuse stale calldata.");
      setPlan(null);
      return;
    }
    setError(null);
    try {
      for (const approval of plan.approvals) {
        const token = getAddress(approval.token);
        const spender = getAddress(approval.spender);
        const needed = BigInt(approval.amount);
        const current = await publicClient.readContract({
          address: token,
          abi: erc20Abi,
          functionName: "allowance",
          args: [wallet.address, spender],
        });
        if (current >= needed) continue;
        if (approval.resetToZero && current > 0n) {
          setBusy("Resetting allowance to zero…");
          const resetHash = await wallet.send({
            to: token,
            data: encodeFunctionData({
              abi: erc20Abi,
              functionName: "approve",
              args: [spender, 0n],
            }),
          });
          await publicClient.waitForTransactionReceipt({ hash: resetHash });
        }
        setBusy(`Approving ${symbolIn}…`);
        const approveHash = await wallet.send({
          to: token,
          data: encodeFunctionData({
            abi: erc20Abi,
            functionName: "approve",
            args: [spender, needed],
          }),
        });
        await publicClient.waitForTransactionReceipt({ hash: approveHash });
      }
      setBusy("Waiting for the wallet signature…");
      const txHash = await wallet.send({
        to: getAddress(plan.transaction.to),
        data: plan.transaction.data as Hex,
        value: BigInt(plan.transaction.value),
      });
      setBusy("Waiting for the receipt…");
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      if (receipt.status !== "success") {
        throw new Error("The transaction was included but reverted. No fill was recorded as successful.");
      }
      rememberFill({
        hash: txHash,
        pool: market.pool,
        symbolIn,
        symbolOut,
        amountIn: amount,
        expectedOut: formatRaw(plan.expectedAmountOutRaw, decimalsOut),
        at: Date.now(),
      });
      setHash(txHash);
      setPlan(null);
    } catch (caught) {
      const code = (caught as { code?: number }).code;
      setError(code === 4001 ? "Signature declined. Nothing else was sent." : caught instanceof Error ? caught.message : "Swap failed.");
    } finally {
      setBusy(null);
    }
  };

  const wrap = async () => {
    const wrapped = markets.data?.wrappedNative;
    if (!wrapped || !wallet.address) {
      setError("Connect a wallet after markets load. Wrap uses the SDK catalog's wrapped native.");
      return;
    }
    setBusy("Simulating WETH deposit…");
    setError(null);
    try {
      const value = parseEther(wrapAmount);
      const data = encodeFunctionData({ abi: depositAbi, functionName: "deposit" });
      await publicClient.call({
        account: wallet.address,
        to: getAddress(wrapped),
        data,
        value,
      });
      setBusy("Sign the wrap…");
      const txHash = await wallet.send({ to: getAddress(wrapped) as Address, data, value });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      setHash(txHash);
    } catch (caught) {
      const code = (caught as { code?: number }).code;
      setError(
        code === 4001
          ? "Wrap signature declined."
          : caught instanceof Error
            ? caught.message
            : "Wrap simulation failed. ETH was not sent.",
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="glass rounded-card p-5">
        <p className="font-mono text-xs tracking-[0.16em] text-aqua uppercase">Smart swap</p>
        <h1 className="mt-1 font-serif text-4xl italic">Exact input, wallet signed</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">
          Quotes and calldata come from AmmoraSwapClient. ONYL does not invent a price and does not send the transaction.
        </p>
        <label className="mt-5 block text-sm text-muted">
          Pool
          <select
            className="mt-1 h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg"
            value={market?.pool ?? ""}
            onChange={(event) => setPool(event.target.value)}
          >
            {rows.map((row) => (
              <option key={row.pool} value={row.pool}>
                {row.baseSymbol} / {row.quoteSymbol} · {row.model}
              </option>
            ))}
          </select>
        </label>
        {markets.loading ? <p className="mt-3 text-sm text-muted">Loading pools from GIWA…</p> : null}
        {markets.error ? <p className="mt-3 text-sm text-aqua">{markets.error}</p> : null}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSide("buy")}
            className={"h-11 rounded-full text-sm " + (side === "buy" ? "bg-electric text-bg" : "border border-line text-muted")}
          >
            Buy {market?.baseSymbol ?? "base"}
          </button>
          <button
            type="button"
            onClick={() => setSide("sell")}
            className={"h-11 rounded-full text-sm " + (side === "sell" ? "bg-electric text-bg" : "border border-line text-muted")}
          >
            Sell {market?.baseSymbol ?? "base"}
          </button>
        </div>
        <label className="mt-4 block text-sm text-muted">
          You pay ({symbolIn || "token"})
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            className="mt-1 h-12 w-full rounded-xl border border-line bg-bg px-3 font-mono text-lg text-fg outline-none"
          />
        </label>
        <label className="mt-4 block text-sm text-muted">
          Slippage {bpsLabel(slippage)}
          <input
            type="range"
            min={10}
            max={1000}
            step={10}
            value={slippage}
            onChange={(event) => setSlippage(Number(event.target.value))}
            className="mt-2 w-full accent-aqua"
          />
        </label>
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void prepare()}
            disabled={Boolean(busy) || !market}
            className="h-11 rounded-full bg-aqua px-4 text-sm font-semibold text-bg disabled:opacity-50"
          >
            Prepare quote
          </button>
          <button
            type="button"
            onClick={() => void sign()}
            disabled={!plan?.executable || Boolean(busy)}
            className="h-11 rounded-full bg-electric px-4 text-sm font-semibold text-bg disabled:opacity-50"
          >
            Sign swap
          </button>
        </div>
        {busy ? <p className="mt-3 text-sm text-muted">{busy}</p> : null}
        {error ? <p className="mt-3 text-sm text-aqua">{error}</p> : null}
        {wallet.chainId && wallet.chainId !== GIWA_CHAIN_ID ? (
          <p className="mt-3 text-sm text-aqua">Wallet is not on GIWA Sepolia. Switch before signing.</p>
        ) : null}
        {hash ? (
          <a className="mt-3 inline-block text-sm text-aqua" href={explorerTx(hash)} target="_blank" rel="noreferrer">
            Receipt {shortId(hash)}
          </a>
        ) : null}
      </section>

      <div className="space-y-5">
        <section className="glass rounded-card p-5">
          <h2 className="text-sm font-medium">Review</h2>
          {!plan ? (
            <p className="mt-3 text-sm text-muted">A prepared quote shows the minimum output, fee, spender, and expiry before any signature.</p>
          ) : (
            <dl className="mt-3 space-y-2 font-mono text-sm">
              <Row k="You receive about" v={`${formatRaw(plan.expectedAmountOutRaw, decimalsOut)} ${symbolOut}`} />
              <Row k="Minimum out" v={`${formatRaw(plan.minimumAmountOutRaw, decimalsOut)} ${symbolOut}`} />
              <Row k="Fee (raw)" v={plan.feeAmountRaw ?? "not reported"} />
              <Row k="SDK price impact" v={plan.priceImpactBps ? bpsLabel(Number(plan.priceImpactBps)) : "not reported"} />
              <Row k="Quote block" v={plan.quoteBlockNumber} />
              <Row k="Expires" v={new Date(plan.expiresAtMs).toLocaleTimeString()} />
              <Row k="Call target" v={shortId(plan.transaction.to)} />
              <Row k="Approvals" v={plan.approvals.length ? plan.approvals.map((item) => shortId(item.spender)).join(", ") : "none"} />
            </dl>
          )}
          {plan && !plan.executable ? <p className="mt-3 text-sm text-aqua">{plan.reason}</p> : null}
        </section>
        <section className="glass rounded-card p-5">
          <h2 className="text-sm font-medium">Wrap ETH</h2>
          <p className="mt-2 text-sm text-muted">
            Curve swaps spend WETH, the wrapped native from the Ammora catalog. This deposit is the canonical WETH contract, simulated before it is offered. It is not an Ammora swap.
          </p>
          <div className="mt-3 flex gap-2">
            <input
              value={wrapAmount}
              onChange={(event) => setWrapAmount(event.target.value)}
              className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 font-mono text-fg"
            />
            <button type="button" onClick={() => void wrap()} disabled={Boolean(busy)} className="h-11 rounded-full border border-line px-4 text-sm">
              Wrap
            </button>
          </div>
          {markets.data?.wrappedNative ? (
            <p className="mt-2 font-mono text-xs text-muted">WETH {shortId(markets.data.wrappedNative)}</p>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right text-fg">{v}</dd>
    </div>
  );
}
