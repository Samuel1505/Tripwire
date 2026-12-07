"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { gsap } from "gsap";
import SiteHeader from "@/components/SiteHeader";
import MarketPanel from "@/components/MarketPanel";
import TradePanel from "@/components/TradePanel";
import PositionPanel from "@/components/PositionPanel";
import DemoPanel from "@/components/DemoPanel";
import FeedPanel from "@/components/FeedPanel";
import FundsPanel from "@/components/FundsPanel";
import ToastHost, { useToasts } from "@/components/Toasts";
import { MARKETS, EXPLORER, GITHUB_URL } from "@/lib/config";
import { useBalances, useMarketAccounts, useNow, usePosition } from "@/lib/chain";
import { useTxCtx } from "@/lib/useTxCtx";
import { useLiquidations } from "@/lib/feed";
import { price as fmtPrice, short } from "@/lib/format";

export default function Trade() {
  const [key, setKey] = useState<"real" | "demo">("demo"); // demo first: it is the market where a liquidation can be triggered on demand
  const cfg = MARKETS.find((m) => m.key === key)!;
  const { publicKey } = useWallet();
  const { market, marketAcct, price } = useMarketAccounts(cfg);
  const position = usePosition(cfg, publicKey);
  const mint = marketAcct.value?.collateralMint ?? null;
  const balances = useBalances(publicKey, mint);
  const ctx = useTxCtx(cfg, mint);
  const now = useNow();
  const { toasts, push, dismiss } = useToasts();
  const ageSecs = useMemo(() => (price.value && now !== null ? Math.max(0, now / 1000 - price.value.publishTime) : null), [price.value, now]);
  const root = useRef<HTMLDivElement>(null);

  // entrance: panels rise in, staggered (skipped for reduced motion)
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctxg = gsap.context(() => { gsap.from("[data-panel]", { opacity: 0, y: 36, duration: 0.8, ease: "power3.out", stagger: 0.08, delay: 0.1 }); gsap.from(".trade-title > span", { yPercent: 110, duration: 1, ease: "power4.out", stagger: 0.1 }); }, root);
    return () => ctxg.revert();
  }, []);

  // banner when the connected wallet's own position is liquidated while this page is open
  const { events } = useLiquidations(cfg, 6);
  const [since, setSince] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => setSince(Math.floor(Date.now() / 1000) - 5), []);
  const mine = publicKey && since !== null ? events.find((e) => e.trader === publicKey.toBase58() && (e.time ?? 0) >= since && e.sig !== dismissed) : undefined;

  return (
    <div ref={root} className="relative min-h-screen overflow-x-clip text-[#ece7da]">
      <SiteHeader />
      <main className="mx-auto max-w-[88rem] px-6 pb-24 pt-28">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="eyebrow text-[#ece7da]/50"><span className="text-accent">Trade</span>  ·  devnet  ·  test funds only</div>
            <h1 className="trade-title mt-4 text-[clamp(2.6rem,6vw,5rem)] leading-none"><span className="mask-line"><span>SOL-USD <i className="text-accent">perpetual</i></span></span></h1>
          </div>
          <div role="tablist" aria-label="Market" className="flex rounded-full border border-[#ece7da]/15 p-1">
            {MARKETS.map((m) => (
              <button key={m.key} role="tab" aria-selected={key === m.key} onClick={() => setKey(m.key)} className={`eyebrow rounded-full px-5 py-2.5 transition ${key === m.key ? "bg-[#ece7da] text-black" : "text-[#ece7da]/60 hover:text-[#ece7da]"}`}>{m.demo ? "Demo oracle" : "Live Pyth"}</button>
            ))}
          </div>
        </div>
        <p className={`mt-5 inline-block rounded-full border px-4 py-2 text-xs ${cfg.demo ? "border-accent/50 text-accent" : "border-[#9dbf8e]/40 text-[#9dbf8e]"}`}>{cfg.badge} · unaudited</p>

        {mine && (
          <div role="alert" className="feed-in mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-accent bg-accent/10 px-6 py-4">
            <p><b className="text-accent">Your position was liquidated</b> at {fmtPrice(mine.priceE6, 2)}. Fee {Number(mine.fee) / 1e6} USDC. <a className="underline" href={EXPLORER(`tx/${mine.sig}`)} target="_blank" rel="noreferrer">See the transaction ↗</a></p>
            <button className="eyebrow text-[#ece7da]/60 hover:text-[#ece7da]" onClick={() => setDismissed(mine.sig)}>Dismiss</button>
          </div>
        )}

        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <div className="flex flex-col gap-6 lg:col-span-7">
            <MarketPanel cfg={cfg} market={marketAcct.value} loading={marketAcct.loading} marketError={marketAcct.error} price={price.value} priceLoading={price.loading} priceError={price.error} now={now} />
            <PositionPanel ctx={ctx} connected={!!publicKey} position={position.value} loading={position.loading} error={position.error} priceE6={price.value?.priceE6 ?? null} mmBps={marketAcct.value?.maintenanceMarginBps ?? 500} notify={push} />
            <FeedPanel cfg={cfg} now={now} mmBps={marketAcct.value?.maintenanceMarginBps ?? 500} />
          </div>
          <div className="flex flex-col gap-6 lg:col-span-5">
            <TradePanel ctx={ctx} connected={!!publicKey} market={marketAcct.value} priceE6={price.value?.priceE6 ?? null} priceAgeSecs={ageSecs} usdcBalance={balances.usdc} hasPosition={!!position.value} notify={push} />
            {cfg.demo && <DemoPanel ctx={ctx} priceE6={price.value?.priceE6 ?? null} position={position.value} notify={push} />}
            <FundsPanel wallet={publicKey?.toBase58() ?? null} sol={balances.sol} usdcBal={balances.usdc} balanceLoading={balances.loading} balanceError={balances.error} notify={push} />
          </div>
        </div>

        <footer className="mt-16 border-t border-[#ece7da]/10 pt-6 text-xs leading-relaxed text-[#ece7da]/45">
          Program <a className="underline" href={EXPLORER(`address/${cfg.programId}`)} target="_blank" rel="noreferrer">{short(cfg.programId)}</a>
          {" · "}Market <a className="underline" href={EXPLORER(`address/${market.toBase58()}`)} target="_blank" rel="noreferrer">{short(market.toBase58())}</a>
          {GITHUB_URL && <>{" · "}<a className="underline" href={GITHUB_URL} target="_blank" rel="noreferrer">Source</a></>}
          {" · "}Devnet test funds only. Collateral is a test mint, not real USDC. The program is unaudited.
        </footer>
      </main>
      <ToastHost toasts={toasts} dismiss={dismiss} />
    </div>
  );
}
