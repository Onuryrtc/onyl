export type PoolModel = "dbc" | "concentrated" | "compounding" | "almm";

export type MarketSummary = {
  pool: string;
  model: PoolModel;
  factoryId: string;
  baseToken: string;
  quoteToken: string;
  baseSymbol: string;
  quoteSymbol: string;
  baseName: string;
  baseDecimals: number;
  quoteDecimals: number;
  creationBlock: string;
  creationTx: string;
};

export type LadderStep = {
  amountIn: string;
  amountOut: string;
  priceQuotePerBase: string;
  impactBps: number | null;
};

export type CurveSnapshot = {
  status: number;
  statusLabel: "Trading" | "Ready to migrate" | "Migrated" | "Unknown";
  feeBps: number;
  baseReserve: string;
  quoteReserve: string;
  migrationQuoteThreshold: string;
  migrationProgressBps: number | null;
  canonicalPool: string | null;
  asOfBlock: string;
};

export type PoolBalances = {
  baseBalance: string;
  quoteBalance: string;
  asOfBlock: string;
};

export type MarketList = {
  chainId: number;
  head: string;
  spanBlocks: string;
  fromBlock: string;
  indexerUp: boolean;
  wrappedNative: string;
  markets: MarketSummary[];
};

export type PulseResult = {
  market: MarketSummary;
  curve: CurveSnapshot | null;
  balances: PoolBalances | null;
  ladder: LadderStep[];
  ladderNote: string;
  asOfBlock: string;
};

export type SwapPlan = {
  executable: boolean;
  reason: string | null;
  model: PoolModel;
  pool: string;
  tokenIn: string;
  tokenOut: string;
  amountInRaw: string;
  expectedAmountOutRaw: string;
  minimumAmountOutRaw: string;
  feeAmountRaw: string | null;
  priceImpactBps: string | null;
  remainderAmountInRaw: string;
  expiresAtMs: number;
  quoteBlockNumber: string;
  transaction: { to: string; data: string; value: string };
  approvals: { token: string; spender: string; amount: string; resetToZero: boolean }[];
};

export type QuotePreview = {
  tokenOut: string;
  expectedAmountOutRaw: string;
  minimumAmountOutRaw: string;
  feeAmountRaw: string | null;
  priceImpactBps: string | null;
  remainderAmountInRaw: string;
  expiresAtMs: number;
  quoteBlockNumber: string;
  executable: boolean;
  reason: string | null;
};
