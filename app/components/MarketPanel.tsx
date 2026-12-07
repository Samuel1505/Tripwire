"use client";
import { MarketCfg } from "@/lib/config";
import type { MarketAcct } from "@/lib/chain";
import type { DecodedPrice } from "@/lib/oracle";
import { price as fmtPrice, usdc } from "@/lib/format";
import Panel, { Row } from "./Panel";

export default function MarketPanel(p: { cfg: MarketCfg; market: MarketAcct | null; loading: boolean; marketError: string | null; price: DecodedPrice | null; priceLoading: boolean; priceError: string | null; now: number | null }) {
  const age = p.price && p.now !== null ? Math.max(0, p.now / 1000 - p.price.publishTime) : null;
  const limit = p.market ? Number(p.market.maxPriceAgeSecs) : null;
  const stale = age !== null && limit !== null && age > limit;
  return (
    <Panel title="SOL-USD · mark price" tag={<span className={stale ? "text-accent" : "text-[#9dbf8e]"}>{stale ? "● stale" : "● live"}</span>}>
      {p.priceLoading ? <p className="text-[#ece7da]/50">Loading price…</p>
        : !p.price ? <p className="text-accent">Price account could not be read.{p.priceError ? ` ${p.priceError}` : ""}</p>
        : (
          <>
            <div className="flex flex-wrap items-baseline gap-x-5">
              <span key={String(p.price.priceE6)} className="tick font-[family-name:var(--font-display)] text-[clamp(3.5rem,7vw,6rem)] leading-none tabular-nums">{fmtPrice(p.price.priceE6, 2)}</span>
              <span className="font-mono text-sm text-[#ece7da]/50">± {fmtPrice(p.price.confE6, 3)} conf</span>
            </div>
            <p className={`mt-3 text-sm ${stale ? "text-accent" : "text-[#ece7da]/55"}`}>
              updated {age === null ? "?" : age < 10 ? age.toFixed(1) : Math.round(age)}s ago{limit !== null && ` · program limit ${limit}s`}{stale && " · STALE: trades and closes would revert"}
            </p>
            <p className="mt-1 text-xs text-[#ece7da]/40">{p.cfg.demo ? "A controlled price anyone can set within $50–$300, so liquidations can be shown on demand. Not a market price." : "Pyth push feed on devnet. Updates about every 30 s."}</p>
          </>
        )}
      <dl className="mt-7">
        {p.loading || !p.market ? <dd className="text-[#ece7da]/50">{p.loading ? "Loading market…" : p.marketError ? `Market unavailable: ${p.marketError}` : "Market account not found."}</dd> : (
          <>
            <Row k="Open interest · long" v={usdc(p.market.longOi)} />
            <Row k="Open interest · short" v={usdc(p.market.shortOi)} />
            <Row k="OI cap" v={usdc(p.market.maxOi)} />
            <Row k="House liquidity" v={usdc(p.market.houseLiquidity)} />
            <Row k="Insurance fund" v={usdc(p.market.insuranceFund)} />
            <Row k="Max leverage · maintenance" v={`${p.market.maxLeverage}x · ${(p.market.maintenanceMarginBps / 100).toFixed(1)}%`} />
            {p.market.paused && <p className="mt-3 text-sm text-accent">Market is paused: opening is blocked.</p>}
          </>
        )}
      </dl>
    </Panel>
  );
}
