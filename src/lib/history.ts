export type LocalFill = {
  hash: string;
  pool: string;
  symbolIn: string;
  symbolOut: string;
  amountIn: string;
  expectedOut: string;
  at: number;
};

const KEY = "onyl.fills.v1";

export function readFills(): LocalFill[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalFill[];
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function rememberFill(fill: LocalFill) {
  const next = [fill, ...readFills().filter((item) => item.hash !== fill.hash)].slice(0, 20);
  window.localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
