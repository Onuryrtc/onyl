import { defineChain } from "viem";
import { GIWA_CHAIN_ID, GIWA_CHAIN_NAME, GIWA_EXPLORER_URL, GIWA_RPC_URL } from "./giwa";

export const giwaChain = defineChain({
  id: GIWA_CHAIN_ID,
  name: GIWA_CHAIN_NAME,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [GIWA_RPC_URL] } },
  blockExplorers: { default: { name: "GIWA Sepolia", url: GIWA_EXPLORER_URL } },
});
