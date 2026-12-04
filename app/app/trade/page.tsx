"use client";
import { useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import Header from "@/components/Header";
import MarketPanel from "@/components/MarketPanel";
import TradePanel from "@/components/TradePanel";
import PositionPanel from "@/components/PositionPanel";
import { MARKETS, EXPLORER, GITHUB_URL } from "@/lib/config";
import { useBalances, useMarketAccounts, useNow, usePosition } from "@/lib/chain";
import { short } from "@/lib/format";

export default function Home() {
  const [key, setKey] = useState<"real" | "demo">("real");
  const cfg = MARKETS.find((m) => m.key === key)!;
  const { publicKey } = useWallet();
  const { programId, market, marketAcct, price } = useMarketAccounts(cfg);
  const position = usePosition(cfg, publicKey);
  const balances = useBalances(publicKey, marketAcct.value?.collateralMint ?? null);
  const now = useNow();
  const ageSecs = useMemo(() => (price.value && now !== null ? Math.max(0, now / 1000 - price.value.publishTime) : null), [price.value, now]);

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col">
      <Header cfg={cfg} onSelect={setKey} sol={balances.sol} usdcBal={balances.usdc} />
      <main className="grid flex-1 gap-4 p-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <MarketPanel cfg={cfg} market={marketAcct.value} loading={marketAcct.loading} price={price.value} priceLoading={price.loading} now={now} />
          <TradePanel
            connected={!!publicKey} market={marketAcct.value} priceE6={price.value?.priceE6 ?? null} priceAgeSecs={ageSecs}
            usdcBalance={balances.usdc} hasPosition={!!position.value}
          />
        </div>
        <div className="flex flex-col gap-4">
          <PositionPanel connected={!!publicKey} position={position.value} loading={position.loading} priceE6={price.value?.priceE6 ?? null} mmBps={marketAcct.value?.maintenanceMarginBps ?? 500} />
        </div>
      </main>
      <footer className="border-t border-white/10 p-4 text-xs text-white/50">
        Program <a className="underline" href={EXPLORER(`address/${cfg.programId}`)} target="_blank" rel="noreferrer">{short(cfg.programId)}</a>
        {" · "}Market <a className="underline" href={EXPLORER(`address/${market.toBase58()}`)} target="_blank" rel="noreferrer">{short(market.toBase58())}</a>
        {GITHUB_URL && <>{" · "}<a className="underline" href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub</a></>}
        {" · "}Devnet test funds only. Collateral is a test mint, not real USDC. Unaudited.
        <span className="hidden">{programId.toBase58()}</span>
      </footer>
    </div>
  );
}
