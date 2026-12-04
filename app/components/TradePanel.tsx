"use client";
import { useMemo, useState } from "react";
import type { MarketAcct } from "@/lib/chain";
import { MIN_MARGIN_USDC } from "@/lib/config";
import { buildPreview, openDisabledReason } from "@/lib/preview";
import { price as fmtPrice, usdc, pct } from "@/lib/format";

export default function TradePanel(p: {
  connected: boolean; market: MarketAcct | null; priceE6: bigint | null; priceAgeSecs: number | null; usdcBalance: bigint | null; hasPosition: boolean;
}) {
  const [isLong, setIsLong] = useState(true);
  const [marginStr, setMarginStr] = useState("100");
  const [leverage, setLeverage] = useState(5);
  const maxLev = p.market?.maxLeverage ?? 10;

  const marginBase = useMemo(() => {
    const n = Number(marginStr);
    return Number.isFinite(n) && n > 0 ? BigInt(Math.round(n * 1e6)) : 0n;
  }, [marginStr]);
  const preview = useMemo(
    () => (p.market && p.priceE6 ? buildPreview(marginBase, leverage, p.priceE6, isLong, p.market.maintenanceMarginBps, p.market.liquidationFeeBps) : null),
    [marginBase, leverage, isLong, p.market, p.priceE6],
  );
  const reason = openDisabledReason({
    connected: p.connected, market: p.market, priceE6: p.priceE6, priceAgeSecs: p.priceAgeSecs, marginBase, leverage,
    usdcBalance: p.usdcBalance, hasPosition: p.hasPosition, sizeBase: preview?.size ?? marginBase * BigInt(leverage),
  });

  return (
    <section className="rounded-lg border border-white/10 p-4" aria-label="Trade">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-white/60">Trade</h2>
      <div className="mb-3 grid grid-cols-2 gap-2" role="group" aria-label="Side">
        {([true, false] as const).map((l) => (
          <button key={String(l)} onClick={() => setIsLong(l)} aria-pressed={isLong === l}
            className={`rounded py-2 text-sm font-semibold ${isLong === l ? (l ? "bg-emerald-600" : "bg-red-600") : "bg-white/10 text-white/70"}`}>
            {l ? "Long ▲" : "Short ▼"}
          </button>
        ))}
      </div>
      <label className="block text-sm text-white/60" htmlFor="margin">Margin (test USDC)</label>
      <input id="margin" inputMode="decimal" value={marginStr} onChange={(e) => setMarginStr(e.target.value)}
        className="mb-3 w-full rounded border border-white/20 bg-black px-3 py-2 tabular-nums" />
      <label className="block text-sm text-white/60" htmlFor="lev">Leverage: <b className="text-white">{leverage}x</b></label>
      <input id="lev" type="range" min={1} max={maxLev} value={leverage} onChange={(e) => setLeverage(Number(e.target.value))} className="mb-3 w-full" />

      {preview ? (
        <dl className="mb-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-white/50">Position size</dt><dd className="text-right tabular-nums">{usdc(preview.size)}</dd>
          <dt className="text-white/50">Entry price (live)</dt><dd className="text-right tabular-nums">{fmtPrice(preview.entry, 2)}</dd>
          <dt className="text-white/50">Liquidation price</dt><dd className="text-right font-semibold tabular-nums text-amber-300">{fmtPrice(preview.liq, 2)}</dd>
          <dt className="text-white/50">Distance to liquidation</dt><dd className="text-right tabular-nums">{pct(preview.distancePct)}</dd>
          <dt className="text-white/50">Liquidation fee (at most)</dt><dd className="text-right tabular-nums">{usdc(preview.maxFee)}</dd>
          <dd className="col-span-2 mt-1 text-xs text-white/60">
            {leverage}x: a {pct(preview.distancePct, 1)} move against you {isLong ? "down to" : "up to"} {fmtPrice(preview.liq, 2)} liquidates you and you lose your whole margin.
          </dd>
        </dl>
      ) : (
        <p className="mb-3 text-sm text-white/50">Enter a margin to see the liquidation price.</p>
      )}

      <button disabled className="w-full cursor-not-allowed rounded bg-white/10 py-2 font-semibold text-white/50" title={reason ?? "Order submission is wired up on Day 4"}>
        Open position
      </button>
      <p className="mt-2 text-xs text-white/50" role="status">
        {reason ?? `Ready: all pre-checks pass (min margin ${MIN_MARGIN_USDC} USDC). Order submission arrives with the next build.`}
      </p>
    </section>
  );
}
