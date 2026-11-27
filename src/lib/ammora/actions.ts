import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { MarketList, PulseResult, SwapPlan } from "./types";

const spanSchema = z.enum(["recent", "wide"]).default("recent");

const listSchema = z.object({
  span: spanSchema.optional(),
});

const pulseSchema = z.object({
  pool: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  span: spanSchema.optional(),
});

const planSchema = z.object({
  pool: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  tokenIn: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  amount: z.string().regex(/^\d+(\.\d+)?$/),
  payer: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  slippageBps: z.number().int().min(10).max(1000),
  span: spanSchema.optional(),
});

export const listMarkets = createServerFn({ method: "POST" })
  .validator((input: unknown) => listSchema.parse(input ?? {}))
  .handler(async ({ data }): Promise<MarketList> => {
    const { listMarketsOnChain } = await import("./markets.server");
    return listMarketsOnChain(data.span ?? "recent");
  });

export const loadPulse = createServerFn({ method: "POST" })
  .validator((input: unknown) => pulseSchema.parse(input))
  .handler(async ({ data }): Promise<PulseResult> => {
    const { readPulse } = await import("./markets.server");
    return readPulse(data.pool, data.span ?? "recent");
  });

export const planSwap = createServerFn({ method: "POST" })
  .validator((input: unknown) => planSchema.parse(input))
  .handler(async ({ data }): Promise<SwapPlan> => {
    const { planExactInput } = await import("./swap.server");
    return planExactInput(data);
  });
