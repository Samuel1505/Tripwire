"use client";
import { MarketCfg } from "@/lib/config";
import type { MarketAcct } from "@/lib/chain";
import type { DecodedPrice } from "@/lib/oracle";
import { price as fmtPrice, usdc } from "@/lib/format";

export default function MarketPanel(p: { cfg: MarketCfg; market: MarketAcct | null; loading: boolean; price: DecodedPrice | null; priceLoading: boolean; now: number | null }) {
  const age = p.price && p.now !== null ? Math.max(0, p.now / 1000 - p.price.publishTime) : null;
  const limit = p.market ? Number(p.market.maxPriceAgeSecs) : null;
  const stale = age !== null && limit !== null && age > limit;
  return (
    <section className="rounded-lg border border-white/10 p-4" aria-label="Market">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-white/60">Market · SOL-USD</h2>
      {p.priceLoading ? (
        <p className="text-white/50">Loading price…</p>
      ) : !p.price ? (
        <p className="text-red-400">Price account could not be read.</p>
      ) : (
        <div>
          <div className="flex items-baseline gap-3">
            <span className="text-4xl font-bold tabular-nums">{fmtPrice(p.price.priceE6, 2)}</span>
            <span className="text-sm text-white/60">± {fmtPrice(p.price.confE6, 3)} conf</span>
          </div>
          <p className={`mt-1 text-sm ${stale ? "text-red-400" : "text-white/60"}`}>
            updated {age === null ? "?" : age < 10 ? age.toFixed(1) : Math.round(age)}s ago
            {limit !== null && ` (program limit ${limit}s)`}{stale && " · STALE: trades and closes would revert"}
          </p>
          <p className="mt-1 text-xs text-white/40">
            {p.cfg.demo ? "Controlled price set by the market authority for repeatable demos: not a market price." : "Pyth push feed (devnet). Updates about every 30 s."}
          </p>
        </div>
      )}
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {p.loading || !p.market ? (
          <dd className="col-span-2 text-white/50">{p.loading ? "Loading market…" : "Market account not found."}</dd>
        ) : (
          <>
            <dt className="text-white/50">Open interest (long)</dt><dd className="text-right tabular-nums">{usdc(p.market.longOi)}</dd>
            <dt className="text-white/50">Open interest (short)</dt><dd className="text-right tabular-nums">{usdc(p.market.shortOi)}</dd>
            <dt className="text-white/50">OI cap</dt><dd className="text-right tabular-nums">{usdc(p.market.maxOi)}</dd>
            <dt className="text-white/50">House liquidity</dt><dd className="text-right tabular-nums">{usdc(p.market.houseLiquidity)}</dd>
            <dt className="text-white/50">Insurance fund</dt><dd className="text-right tabular-nums">{usdc(p.market.insuranceFund)}</dd>
            <dt className="text-white/50">Max leverage · maintenance</dt><dd className="text-right">{p.market.maxLeverage}x · {(p.market.maintenanceMarginBps / 100).toFixed(1)}%</dd>
            {p.market.paused && <dd className="col-span-2 font-semibold text-amber-400">Market is paused: opening is blocked.</dd>}
          </>
        )}
      </dl>
    </section>
  );
}
