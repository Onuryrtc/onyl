/** Public GIWA Sepolia parameters. Contract addresses come from the SDK on the server. */
export const GIWA_CHAIN_ID = 91342;
export const GIWA_RPC_URL = "https://sepolia-rpc.giwa.io";
export const GIWA_EXPLORER_URL = "https://sepolia-explorer.giwa.io";
export const GIWA_FAUCET_URL = "https://faucet.giwa.io";
export const GIWA_CHAIN_NAME = "GIWA Sepolia";

export function explorerAddress(address: string) {
  return `${GIWA_EXPLORER_URL}/address/${address}`;
}

export function explorerTx(hash: string) {
  return `${GIWA_EXPLORER_URL}/tx/${hash}`;
}

export function shortId(value: string, lead = 6, tail = 4) {
  if (value.length <= lead + tail + 1) return value;
  return `${value.slice(0, lead)}…${value.slice(-tail)}`;
}
