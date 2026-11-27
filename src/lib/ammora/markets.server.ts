import { erc20Abi, formatUnits, getAddress, zeroAddress, type Address } from "viem";
import {
  AmmoraSwapClient,
  AmmoraV4LaunchCurveClient,
  discoverAmmoraPools,
  giwaSepoliaAutoRoute,
  giwaSepoliaAutoRouteDeployment,
  giwaSepoliaAutoRouteDeploymentCatalog,
  giwaSepoliaAutoRoutePoolProfiles,
  type AmmoraSwapModel,
} from "@ammora-protocol/sdk";
import { getPublicClient } from "./chain.server";
import type {
  CurveSnapshot,
  LadderStep,
  MarketList,
  MarketSummary,
  PoolBalances,
  PoolModel,
  PulseResult,
} from "./types";

const DATA_API = "https://ammora-giwa-sepolia-data.fly.dev";
const RECENT_SPAN = 32_000n;
const WIDE_SPAN = 160_000n;

const erc20MetaAbi = [
  {
    type: "function",
    name: "symbol",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    type: "function",
    name: "name",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint8" }],
  },
] as const;

type TokenMeta = { symbol: string; name: string; decimals: number };

const tokenCache = new Map<string, TokenMeta>();
let listCache: { key: string; at: number; value: MarketList } | null = null;
let listInflight: { key: string; promise: Promise<MarketList> } | null = null;
let swapClientPromise: Promise<AmmoraSwapClient> | null = null;
const pulseCache = new Map<string, { at: number; value: PulseResult }>();

function isModel(value: string): value is PoolModel {
  return value === "dbc" || value === "concentrated" || value === "compounding" || value === "almm";
}

export function wrappedNativeAddress() {
  return getAddress(giwaSepoliaAutoRoute.wrappedNative);
}

async function probeIndexer() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const response = await fetch(`${DATA_API}/v1/chains`, { signal: ctrl.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function readToken(address: Address): Promise<TokenMeta> {
  const key = address.toLowerCase();
  const cached = tokenCache.get(key);
  if (cached) return cached;
  const client = getPublicClient();
  const wrapped = wrappedNativeAddress();
  if (address.toLowerCase() === wrapped.toLowerCase()) {
    const meta = { symbol: "WETH", name: "Wrapped Ether", decimals: 18 };
    tokenCache.set(key, meta);
    return meta;
  }
  try {
    const [symbol, name, decimals] = await Promise.all([
      client.readContract({ address, abi: erc20MetaAbi, functionName: "symbol" }),
      client.readContract({ address, abi: erc20MetaAbi, functionName: "name" }),
      client.readContract({ address, abi: erc20MetaAbi, functionName: "decimals" }),
    ]);
    const meta = {
      symbol: symbol || "TOKEN",
      name: name || symbol || "Token",
      decimals: Number(decimals),
    };
    tokenCache.set(key, meta);
    return meta;
  } catch {
    const meta = { symbol: `${address.slice(0, 6)}`, name: "Unnamed token", decimals: 18 };
    tokenCache.set(key, meta);
    return meta;
  }
}

async function mapLimited<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>) {
  const out: R[] = [];
  for (let index = 0; index < items.length; index += limit) {
    const chunk = items.slice(index, index + limit);
    out.push(...(await Promise.all(chunk.map(fn))));
  }
  return out;
}

export async function listMarketsOnChain(span: "recent" | "wide"): Promise<MarketList> {
  const key = span;
  if (listCache && listCache.key === key && Date.now() - listCache.at < 45_000) {
    return listCache.value;
  }
  if (listInflight?.key === key) return listInflight.promise;
  const promise = buildList(span)
    .then((value) => {
      listCache = { key, at: Date.now(), value };
      return value;
    })
    .finally(() => {
      if (listInflight?.promise === promise) listInflight = null;
    });
  listInflight = { key, promise };
  return promise;
}

async function buildList(span: "recent" | "wide"): Promise<MarketList> {
  const client = getPublicClient();
  const spanBlocks = span === "wide" ? WIDE_SPAN : RECENT_SPAN;
  const [head, indexerUp] = await Promise.all([client.getBlockNumber(), probeIndexer()]);
  const fromBlock = head > spanBlocks ? head - spanBlocks : 0n;
  const discovered = await discoverAmmoraPools({
    clients: [client],
    deployment: giwaSepoliaAutoRoute,
    fromBlock,
    toBlock: head,
    initialWindow: 8_000n,
    minimumWindow: 2_000n,
    maximumWindow: 20_000n,
  });
  const markets = await mapLimited(discovered, 4, async (pool): Promise<MarketSummary | null> => {
    if (!isModel(pool.model)) return null;
    const [base, quote] = await Promise.all([readToken(pool.baseToken), readToken(pool.quoteToken)]);
    return {
      pool: pool.pool,
      model: pool.model,
      factoryId: pool.factoryId,
      baseToken: pool.baseToken,
      quoteToken: pool.quoteToken,
      baseSymbol: base.symbol,
      quoteSymbol: quote.symbol,
      baseName: base.name,
      baseDecimals: base.decimals,
      quoteDecimals: quote.decimals,
      creationBlock: pool.creationBlock.toString(),
      creationTx: pool.creationTransaction,
    };
  });
  return {
    chainId: giwaSepoliaAutoRoute.chainId,
    head: head.toString(),
    spanBlocks: spanBlocks.toString(),
    fromBlock: fromBlock.toString(),
    indexerUp,
    wrappedNative: wrappedNativeAddress(),
    markets: markets
      .filter((item): item is MarketSummary => item !== null)
      .sort((a, b) => (BigInt(a.creationBlock) < BigInt(b.creationBlock) ? 1 : -1)),
  };
}

function curveLabel(status: number): CurveSnapshot["statusLabel"] {
  if (status === 1) return "Trading";
  if (status === 2) return "Ready to migrate";
  if (status === 3) return "Migrated";
  return "Unknown";
}

function launchCore() {
  const launch = giwaSepoliaAutoRouteDeployment.contracts.launch;
  return { launchFactory: launch.factory, feePolicy: launch.feePolicy };
}

async function readCurve(pool: Address): Promise<CurveSnapshot> {
  const sdk = new AmmoraV4LaunchCurveClient(getPublicClient(), pool, launchCore());
  const state = await sdk.getState();
  const threshold = state.migrationQuoteThreshold;
  let progress: number | null = null;
  if (threshold > 0n) {
    const bps = (state.quoteReserve * 10_000n) / threshold;
    progress = Number(bps > 10_000n ? 10_000n : bps);
  }
  const canonical =
    state.canonicalPool.toLowerCase() === zeroAddress.toLowerCase() ? null : state.canonicalPool;
  return {
    status: state.status,
    statusLabel: curveLabel(state.status),
    feeBps: state.currentFeeBps,
    baseReserve: state.baseReserve.toString(),
    quoteReserve: state.quoteReserve.toString(),
    migrationQuoteThreshold: threshold.toString(),
    migrationProgressBps: progress,
    canonicalPool: canonical,
    asOfBlock: state.asOfBlock.toString(),
  };
}

export async function curveStatus(poolAddress: string) {
  return readCurve(getAddress(poolAddress));
}

async function readBalances(market: MarketSummary): Promise<PoolBalances> {
  const client = getPublicClient();
  const pool = getAddress(market.pool);
  const block = await client.getBlockNumber();
  const [baseBalance, quoteBalance] = await Promise.all([
    client.readContract({
      address: getAddress(market.baseToken),
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [pool],
      blockNumber: block,
    }),
    client.readContract({
      address: getAddress(market.quoteToken),
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [pool],
      blockNumber: block,
    }),
  ]);
  return {
    baseBalance: baseBalance.toString(),
    quoteBalance: quoteBalance.toString(),
    asOfBlock: block.toString(),
  };
}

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

function ladderSizes(decimals: number) {
  const unit = 10n ** BigInt(decimals);
  const candidates = [unit / 5_000n, unit / 1_000n, unit / 200n, unit / 50n];
  return [...new Set(candidates.filter((size) => size > 0n))];
}

function ratio(raw: bigint, decimals: number) {
  return Number(formatUnits(raw, decimals));
}

async function quoteLadder(market: MarketSummary, payer: Address): Promise<LadderStep[]> {
  const swap = await getSwapClient();
  const sizes = ladderSizes(market.quoteDecimals);
  const quoted = await Promise.all(
    sizes.map(async (amountIn) => {
      try {
        const prepared = await swap.prepareExactIn({
          model: market.model as AmmoraSwapModel,
          pool: getAddress(market.pool),
          tokenIn: getAddress(market.quoteToken),
          inputAsset: "erc20",
          amountIn,
          payer,
          slippageBps: 100,
          executionMode: "direct-wallet",
          allowPartialFill: false,
        });
        const quote = prepared.quote;
        if (quote.expectedAmountOut <= 0n || quote.remainderAmountIn > 0n) return null;
        return { amountIn, amountOut: quote.expectedAmountOut };
      } catch {
        return null;
      }
    }),
  );
  const filled = quoted.filter((step): step is { amountIn: bigint; amountOut: bigint } => step !== null);
  if (filled.length === 0) return [];
  const first = filled[0]!;
  const spot =
    ratio(first.amountIn, market.quoteDecimals) / Math.max(ratio(first.amountOut, market.baseDecimals), Number.MIN_VALUE);
  return filled.map((step, index) => {
    const price =
      ratio(step.amountIn, market.quoteDecimals) /
      Math.max(ratio(step.amountOut, market.baseDecimals), Number.MIN_VALUE);
    const impact = index === 0 || !Number.isFinite(spot) || spot === 0 ? 0 : Math.round((price / spot - 1) * 10_000);
    return {
      amountIn: formatUnits(step.amountIn, market.quoteDecimals),
      amountOut: formatUnits(step.amountOut, market.baseDecimals),
      priceQuotePerBase: price.toPrecision(6),
      impactBps: Number.isFinite(impact) ? impact : null,
    };
  });
}

export async function readPulse(poolAddress: string, span: "recent" | "wide" = "recent"): Promise<PulseResult> {
  const pool = getAddress(poolAddress);
  const cacheKey = `${span}:${pool.toLowerCase()}`;
  const cached = pulseCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 20_000) return cached.value;
  const list = await listMarketsOnChain(span);
  const market = list.markets.find((item) => item.pool.toLowerCase() === pool.toLowerCase());
  if (!market) throw new Error("That pool is not in the current GIWA scan window.");
  const client = getPublicClient();
  const head = await client.getBlockNumber();
  const payer = getAddress("0x1111111111111111111111111111111111111111");
  const [curve, balances, ladder] = await Promise.all([
    market.model === "dbc" ? readCurve(pool).catch(() => null) : Promise.resolve(null),
    market.model === "dbc" ? Promise.resolve(null) : readBalances(market).catch(() => null),
    quoteLadder(market, payer).catch(() => []),
  ]);
  const value: PulseResult = {
    market,
    curve,
    balances,
    ladder,
    ladderNote:
      "Buy-side depth from live Ammora exact-input quotes. The first size is the reference price. Impact is how much more quote that size costs per base token versus the smallest fill. Not a candle and not USD volume.",
    asOfBlock: curve?.asOfBlock ?? balances?.asOfBlock ?? head.toString(),
  };
  pulseCache.set(cacheKey, { at: Date.now(), value });
  return value;
}

export async function findMarket(poolAddress: string, span: "recent" | "wide" = "recent") {
  const list = await listMarketsOnChain(span);
  const pool = getAddress(poolAddress);
  const market = list.markets.find((item) => item.pool.toLowerCase() === pool.toLowerCase());
  if (!market) throw new Error("Pool is outside the loaded scan window.");
  return { list, market };
}
