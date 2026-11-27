import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { GIWA_CHAIN_ID, GIWA_FAUCET_URL, shortId } from "@/lib/giwa";
import { MarketsProvider } from "@/lib/markets";
import { useWallet, WalletProvider } from "@/lib/wallet";

const NAV = [
  { to: "/", label: "Pools" },
  { to: "/swap", label: "Swap" },
  { to: "/compare", label: "Compare" },
  { to: "/positions", label: "Positions" },
] as const;

function WalletControl() {
  const wallet = useWallet();
  const onGiwa = wallet.chainId === GIWA_CHAIN_ID;
  if (!wallet.address) {
    return (
      <button
        type="button"
        onClick={() => void wallet.connect()}
        disabled={wallet.connecting}
        className="h-11 rounded-full bg-electric px-4 text-sm font-semibold text-bg disabled:opacity-60"
      >
        {wallet.connecting ? "Connecting…" : "Connect wallet"}
      </button>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {!onGiwa ? (
        <button
          type="button"
          onClick={() => void wallet.ensureChain().catch((caught: unknown) => console.error(caught))}
          className="h-11 rounded-full border border-aqua/50 px-3 text-sm text-aqua"
        >
          Switch to GIWA
        </button>
      ) : null}
      <button
        type="button"
        onClick={wallet.disconnect}
        className="h-11 rounded-full border border-line bg-navy px-4 font-mono text-sm text-fg"
      >
        {shortId(wallet.address)}
      </button>
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const wallet = useWallet();
  return (
    <div className="min-h-screen text-fg">
      <header className="sticky top-0 z-20 border-b border-line/80 bg-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link to="/" className="min-w-0">
            <span className="font-serif text-3xl leading-none tracking-tight italic text-fg">ONYL</span>
            <span className="mt-1 block font-mono text-[11px] tracking-[0.18em] text-aqua uppercase">
              Liquidity intelligence
            </span>
          </Link>
          <nav className="ml-auto hidden items-center gap-1 md:flex">
            {NAV.map((item) => {
              const active = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={
                    "rounded-full px-3 py-2 text-sm " +
                    (active ? "bg-panel text-fg" : "text-muted hover:text-fg")
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <WalletControl />
        </div>
      </header>
      {wallet.error ? (
        <p className="mx-auto max-w-6xl px-4 pt-3 text-sm text-aqua">{wallet.error}</p>
      ) : null}
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-28 md:pb-16">{children}</main>
      <footer className="mx-auto hidden max-w-6xl items-center justify-between gap-4 px-4 pb-8 text-xs text-muted md:flex">
        <p>GIWA Sepolia · Ammora SDK 0.3.9 · ONYL never holds keys or submits transactions itself.</p>
        <a className="inline-flex items-center gap-1 text-aqua" href={GIWA_FAUCET_URL} target="_blank" rel="noreferrer">
          Testnet faucet <ArrowUpRight className="size-3" />
        </a>
      </footer>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-bg/95 backdrop-blur-xl md:hidden">
        {NAV.map((item) => {
          const active = pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={"flex h-16 items-center justify-center text-sm " + (active ? "text-aqua" : "text-muted")}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <WalletProvider>
      <MarketsProvider>
        <Frame>{children}</Frame>
      </MarketsProvider>
    </WalletProvider>
  );
}
