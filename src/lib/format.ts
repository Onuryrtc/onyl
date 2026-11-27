import { formatUnits, parseUnits } from "viem";

export function formatRaw(raw: string | bigint | null | undefined, decimals: number, max = 6) {
  if (raw === null || raw === undefined) return "—";
  try {
    const value = typeof raw === "bigint" ? raw : BigInt(raw);
    const text = formatUnits(value, decimals);
    const [whole, frac = ""] = text.split(".");
    if (whole.length > 6) return Number(whole).toLocaleString("en-US");
    const trimmed = frac.slice(0, max).replace(/0+$/, "");
    return trimmed ? `${whole}.${trimmed}` : whole;
  } catch {
    return "—";
  }
}

export function prettyAmount(value: string) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return value;
  if (numeric >= 1000) return numeric.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (numeric >= 1) return numeric.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return numeric.toLocaleString("en-US", { maximumSignificantDigits: 6 });
}

export function parseHuman(amount: string, decimals: number) {
  const trimmed = amount.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error("Enter a positive decimal amount.");
  }
  const [whole, frac = ""] = trimmed.split(".");
  if (frac.length > decimals) {
    throw new Error(`This token only has ${decimals} decimals.`);
  }
  if (whole.length > 24) throw new Error("Amount is too large.");
  const parsed = parseUnits(trimmed, decimals);
  if (parsed <= 0n) throw new Error("Amount must be greater than zero.");
  return parsed;
}

export function bpsLabel(bps: number | null | undefined) {
  if (bps === null || bps === undefined || Number.isNaN(bps)) return "—";
  const sign = bps > 0 ? "+" : "";
  return `${sign}${(bps / 100).toFixed(2)}%`;
}
