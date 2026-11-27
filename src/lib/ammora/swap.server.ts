import { getAddress, type Address } from "viem";
import {
  AmmoraSwapClient,
  giwaSepoliaAutoRouteDeploymentCatalog,
  giwaSepoliaAutoRoutePoolProfiles,
  type AmmoraSwapModel,
} from "@ammora-protocol/sdk";
import { getPublicClient } from "./chain.server";
import { findMarket } from "./markets.server";
import { parseHuman } from "../format";
import type { PoolModel, SwapPlan } from "./types";

let swapClientPromise: Promise<AmmoraSwapClient> | null = null;

async function getSwapClient() {
  if (!swapClientPromise) {
    const pending = AmmoraSwapClient.create(getPublicClient(), {
      factoryProfiles: giwaSepoliaAutoRoutePoolProfiles,
      deploymentCatalog: giwaSepoliaAutoRouteDeploymentCatalog,
      quoteTtlMs: 30_000,
      deadlineSeconds: 600,
    });
    swapClientPromise = pending;
    pending.catch(() => {
      swapClientPromise = null;
    });
  }
  return swapClientPromise;
}

function asModel(model: PoolModel): AmmoraSwapModel {
  return model;
}

export async function planExactInput(input: {
  pool: string;
  tokenIn: string;
  amount: string;
  payer: string;
  slippageBps: number;
  span?: "recent" | "wide";
}): Promise<SwapPlan> {
  const { market } = await findMarket(input.pool, input.span ?? "recent");
  const tokenIn = getAddress(input.tokenIn);
  const payer = getAddress(input.payer);
  const pool = getAddress(market.pool);
  const base = getAddress(market.baseToken);
  const quoteToken = getAddress(market.quoteToken);
  if (tokenIn.toLowerCase() !== base.toLowerCase() && tokenIn.toLowerCase() !== quoteToken.toLowerCase()) {
    throw new Error("tokenIn is not this pool's base or quote token.");
  }
  const sellingBase = tokenIn.toLowerCase() === base.toLowerCase();
  const decimals = sellingBase ? market.baseDecimals : market.quoteDecimals;
  const tokenOut = sellingBase ? quoteToken : base;
  const amountIn = parseHuman(input.amount, decimals);
  if (market.model === "dbc") {
    const { curveStatus } = await import("./markets.server");
    const curve = await curveStatus(pool);
    if (curve.status === 3) {
      throw new Error("This curve has migrated. Trade the canonical pool instead of the launch curve.");
    }
    if (curve.status === 2) {
      throw new Error("This curve is ready to migrate and is not quoting ordinary swaps.");
    }
  }
  const swap = await getSwapClient();
  const prepared = await swap.prepareExactIn({
    model: asModel(market.model),
    pool,
    tokenIn,
    inputAsset: "erc20",
    amountIn,
    payer,
    recipient: payer,
    slippageBps: input.slippageBps,
    executionMode: "direct-wallet",
    allowPartialFill: false,
  });
  const quote = prepared.quote;
  const remainder = quote.remainderAmountIn > 0n;
  const empty = quote.expectedAmountOut <= 0n;
  const executable = !remainder && !empty;
  const reason = empty
    ? "The SDK quoted zero output. Nothing was submitted."
    : remainder
      ? "The curve cannot fill this entire amount. ONYL will not submit a partial order. Lower the size, or migrate the curve in a separate transaction after it reaches Ready to migrate."
      : null;
  return {
    executable,
    reason,
    model: market.model,
    pool,
    tokenIn,
    tokenOut,
    amountInRaw: amountIn.toString(),
    expectedAmountOutRaw: quote.expectedAmountOut.toString(),
    minimumAmountOutRaw: quote.minimumAmountOut.toString(),
    feeAmountRaw: quote.feeAmount === null ? null : quote.feeAmount.toString(),
    priceImpactBps: quote.priceImpactBps === null ? null : quote.priceImpactBps.toString(),
    remainderAmountInRaw: quote.remainderAmountIn.toString(),
    expiresAtMs: quote.expiresAtMs,
    quoteBlockNumber: quote.quoteBlockNumber.toString(),
    transaction: {
      to: prepared.transaction.to,
      data: prepared.transaction.data,
      value: (prepared.transaction.value ?? 0n).toString(),
    },
    approvals: prepared.approvalRequirements.map((approval) => ({
      token: approval.token,
      spender: approval.spender,
      amount: approval.amount.toString(),
      resetToZero: Boolean(approval.resetToZero),
    })),
  };
}

export function isAddress(value: string): value is Address {
  try {
    getAddress(value);
    return true;
  } catch {
    return false;
  }
}
