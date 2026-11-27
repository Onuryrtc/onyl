import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  numberToHex,
  type Address,
  type Hex,
} from "viem";
import { GIWA_CHAIN_ID, GIWA_CHAIN_NAME, GIWA_EXPLORER_URL, GIWA_RPC_URL } from "./giwa";
import { giwaChain } from "./giwa-chain";

type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
};

export const publicClient = createPublicClient({
  chain: giwaChain,
  transport: http(GIWA_RPC_URL, { timeout: 20_000 }),
});

function injected(): EthereumProvider | null {
  if (typeof window === "undefined") return null;
  const ethereum = (window as Window & { ethereum?: EthereumProvider }).ethereum;
  return ethereum ?? null;
}

type WalletContextValue = {
  address: Address | null;
  chainId: number | null;
  connecting: boolean;
  error: string | null;
  hasInjected: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  ensureChain: () => Promise<void>;
  send: (tx: { to: Address; data: Hex; value?: bigint }) => Promise<Hex>;
};

const WalletContext = createContext<WalletContextValue | null>(null);

async function readAccounts(provider: EthereumProvider) {
  const accounts = (await provider.request({ method: "eth_accounts" })) as string[];
  return accounts[0] ? (accounts[0] as Address) : null;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasInjected, setHasInjected] = useState(false);

  useEffect(() => {
    const provider = injected();
    setHasInjected(Boolean(provider));
    if (!provider) return;
    let cancelled = false;
    void (async () => {
      try {
        const [account, current] = await Promise.all([
          readAccounts(provider),
          provider.request({ method: "eth_chainId" }) as Promise<string>,
        ]);
        if (cancelled) return;
        setAddress(account);
        setChainId(Number(current));
      } catch {
        /* wallet may reject a silent read; the connect button handles it */
      }
    })();
    const onAccounts = (...args: unknown[]) => {
      const accounts = args[0] as string[];
      setAddress(accounts[0] ? (accounts[0] as Address) : null);
    };
    const onChain = (...args: unknown[]) => setChainId(Number(args[0]));
    provider.on?.("accountsChanged", onAccounts);
    provider.on?.("chainChanged", onChain);
    return () => {
      cancelled = true;
      provider.removeListener?.("accountsChanged", onAccounts);
      provider.removeListener?.("chainChanged", onChain);
    };
  }, []);

  const ensureChain = async () => {
    const provider = injected();
    if (!provider) throw new Error("No injected wallet on this browser.");
    const current = Number(await provider.request({ method: "eth_chainId" }));
    if (current === GIWA_CHAIN_ID) {
      setChainId(current);
      return;
    }
    const chainIdHex = numberToHex(GIWA_CHAIN_ID);
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: chainIdHex }],
      });
    } catch (caught) {
      const code = (caught as { code?: number }).code;
      if (code !== 4902) throw caught;
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: chainIdHex,
            chainName: GIWA_CHAIN_NAME,
            nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
            rpcUrls: [GIWA_RPC_URL],
            blockExplorerUrls: [GIWA_EXPLORER_URL],
          },
        ],
      });
    }
    setChainId(GIWA_CHAIN_ID);
  };

  const connect = async () => {
    const provider = injected();
    if (!provider) {
      setError("This browser has no injected wallet. Install one that can add GIWA Sepolia, then reconnect.");
      return;
    }
    setConnecting(true);
    setError(null);
    try {
      const accounts = (await provider.request({
        method: "eth_requestAccounts",
      })) as string[];
      const next = accounts[0] ? (accounts[0] as Address) : null;
      setAddress(next);
      if (!next) throw new Error("The wallet returned no account.");
      await ensureChain();
    } catch (caught) {
      const code = (caught as { code?: number }).code;
      setError(code === 4001 ? "Connection request was declined." : caught instanceof Error ? caught.message : "Could not connect.");
    } finally {
      setConnecting(false);
    }
  };

  const send = async (tx: { to: Address; data: Hex; value?: bigint }) => {
    const provider = injected();
    if (!provider || !address) throw new Error("Connect a wallet before signing.");
    await ensureChain();
    const wallet = createWalletClient({
      account: address,
      chain: giwaChain,
      transport: custom(provider),
    });
    return wallet.sendTransaction({
      account: address,
      chain: giwaChain,
      to: tx.to,
      data: tx.data,
      value: tx.value ?? 0n,
    });
  };

  const value: WalletContextValue = {
    address,
    chainId,
    connecting,
    error,
    hasInjected,
    connect,
    disconnect: () => setAddress(null),
    ensureChain,
    send,
  };

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const value = useContext(WalletContext);
  if (!value) throw new Error("WalletProvider is missing");
  return value;
}
