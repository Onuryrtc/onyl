import { createPublicClient, http, type PublicClient } from "viem";
import { GIWA_RPC_URL } from "../giwa";
import { giwaChain } from "../giwa-chain";

let client: PublicClient | null = null;

export function getPublicClient(): PublicClient {
  if (!client) {
    client = createPublicClient({
      chain: giwaChain,
      transport: http(GIWA_RPC_URL, { timeout: 20_000, retryCount: 1 }),
    });
  }
  return client;
}