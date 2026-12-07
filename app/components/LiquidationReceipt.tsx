"use client";
import { useState } from "react";
import type { LiqEvent } from "@/lib/feed";
import type { MarketCfg } from "@/lib/config";
import { EXPLORER } from "@/lib/config";
import { maintenanceMargin, unrealizedPnl } from "@/lib/math";
import { price as fmtPrice, short, usdc } from "@/lib/format";

export default function LiquidationReceipt({ cfg, event, mmBps }: { cfg: MarketCfg; event: LiqEvent; mmBps: number }) {
  const [open, setOpen] = useState(false);
  const pos = event.position;
  const pnl = pos ? unrealizedPnl(pos.size, pos.entryPriceE6, event.priceE6, pos.isLong) : null;
  const maint = pos ? maintenanceMargin(pos.size, BigInt(mmBps)) : null;
  const effective = pos && pnl !== null ? pos.margin + pnl : null;
  const reason = effective !== null && maint !== null
    ? effective <= 0n
      ? `Effective margin was ${usdc(effective)}, so the position had no positive margin left.`
      : effective < maint
        ? `Effective margin ${usdc(effective)} was below the ${usdc(maint)} maintenance requirement.`
        : `The on-chain trigger must be recomputed with the transaction's inputs; event data alone did not establish a below-maintenance margin.`
    : "The original opened-position event was not found in the recent transaction history.";

  return (
    <>
      <button onClick={() => setOpen(true)} className="eyebrow text-[#ece7da]/55 underline decoration-[#ece7da]/20 underline-offset-4 hover:text-[#ece7da]">
        Receipt
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label="Liquidation receipt" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <article className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#ece7da]/15 bg-[#151515] p-6 text-[#ece7da]">
            <div className="flex items-start justify-between gap-4">
              <div><p className="eyebrow text-accent">Verifiable liquidation receipt</p><h2 className="mt-2 font-[family-name:var(--font-display)] text-3xl">On-chain closure</h2></div>
              <button className="eyebrow text-[#ece7da]/55" onClick={() => setOpen(false)}>Close ×</button>
            </div>
            <p className="mt-4 rounded-lg border border-[#ece7da]/10 px-4 py-3 text-sm text-[#ece7da]/65">
              Oracle: <b>{cfg.demo ? "Controlled demo oracle" : "Pyth"}</b>. {cfg.demo ? "The trigger price was publicly set and is not a market price." : "The triggering price came from the configured Pyth account."}
            </p>
            <dl className="mt-5 grid gap-x-6 sm:grid-cols-2">
              <div className="border-t border-[#ece7da]/10 py-3"><dt className="text-xs text-[#ece7da]/45">Side / leverage</dt><dd className="mt-1 font-mono">{pos ? `${pos.isLong ? "Long" : "Short"} · ${pos.leverage}x` : "Unknown"}</dd></div>
              <div className="border-t border-[#ece7da]/10 py-3"><dt className="text-xs text-[#ece7da]/45">Entry / trigger price</dt><dd className="mt-1 font-mono">{pos ? fmtPrice(pos.entryPriceE6, 2) : "Unknown"} / {fmtPrice(event.priceE6, 2)}</dd></div>
              <div className="border-t border-[#ece7da]/10 py-3"><dt className="text-xs text-[#ece7da]/45">Margin / position size</dt><dd className="mt-1 font-mono">{pos ? usdc(pos.margin) : "Unknown"} / {pos ? usdc(pos.size) : "Unknown"}</dd></div>
              <div className="border-t border-[#ece7da]/10 py-3"><dt className="text-xs text-[#ece7da]/45">Stored / trigger tripwire</dt><dd className="mt-1 font-mono">{pos ? fmtPrice(pos.liqPriceE6, 2) : "Unknown"} / {fmtPrice(event.priceE6, 2)}</dd></div>
              <div className="border-t border-[#ece7da]/10 py-3"><dt className="text-xs text-[#ece7da]/45">Maintenance requirement</dt><dd className="mt-1 font-mono">{maint !== null ? usdc(maint) : "Unknown"}{pos ? ` (${(mmBps / 100).toFixed(1)}%)` : ""}</dd></div>
              <div className="border-t border-[#ece7da]/10 py-3"><dt className="text-xs text-[#ece7da]/45">Recomputed PnL / effective margin</dt><dd className="mt-1 font-mono">{pnl !== null ? usdc(pnl) : "Unknown"} / {effective !== null ? usdc(effective) : "Unknown"}</dd></div>
            </dl>
            <div className="mt-4 rounded-lg border border-accent/30 bg-accent/5 p-4">
              <p className="eyebrow text-accent">Why liquidatable</p><p className="mt-2 text-sm leading-relaxed">{reason}</p>
            </div>
            <dl className="mt-4 grid gap-x-6 sm:grid-cols-2">
              <div className="border-t border-[#ece7da]/10 py-3"><dt className="text-xs text-[#ece7da]/45">Liquidation fee</dt><dd className="mt-1 font-mono">{usdc(event.fee)}</dd></div>
              <div className="border-t border-[#ece7da]/10 py-3"><dt className="text-xs text-[#ece7da]/45">To insurance / bad debt / covered</dt><dd className="mt-1 font-mono">{usdc(event.toInsurance)} / {usdc(event.badDebt)} / {usdc(event.coveredByInsurance)}</dd></div>
            </dl>
            <div className="mt-5 border-t border-[#ece7da]/10 pt-5 text-sm">
              <p className="text-[#ece7da]/50">Actual on-chain transaction</p>
              <p className="mt-1 break-all font-mono text-xs">{event.sig}</p>
              <p className="mt-2 text-xs text-[#ece7da]/45">Slot {event.slot}{event.time !== null ? ` · block time ${new Date(event.time * 1000).toISOString()}` : ""} · liquidator {short(event.liquidator)}</p>
              <a className="btn btn-primary mt-4 inline-block" href={EXPLORER(`tx/${event.sig}`)} target="_blank" rel="noreferrer">Open transaction in Solana Explorer ↗</a>
            </div>
            <p className="mt-5 text-xs leading-relaxed text-[#ece7da]/40">The receipt joins the successful Liquidated event with a recent PositionOpened event and locally recomputes PnL using the same integer formula. Missing history is shown as unknown; this is not a claim that every field was independently re-fetched cryptographically.</p>
          </article>
        </div>
      )}
    </>
  );
}
