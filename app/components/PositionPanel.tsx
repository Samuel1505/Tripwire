"use client";
import type { PositionAcct } from "@/lib/chain";
import { isHealthy, unrealizedPnl } from "@/lib/math";
import { price as fmtPrice, usdc, pct } from "@/lib/format";

/** Read-only for now (close + liquidation banner arrive with the transaction build). */
export default function PositionPanel(p: { connected: boolean; position: PositionAcct | null; loading: boolean; priceE6: bigint | null; mmBps: number }) {
  return (
    <section className="rounded-lg border border-white/10 p-4" aria-label="Position">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-white/60">Your position</h2>
      {!p.connected ? <p className="text-white/50">Connect a wallet to see your position.</p>
        : p.loading ? <p className="text-white/50">Loading…</p>
        : !p.position ? <p className="text-white/50">No open position in this market.</p>
        : <Body {...p} position={p.position} />}
    </section>
  );
}

function Body(p: { position: PositionAcct; priceE6: bigint | null; mmBps: number }) {
  const pos = p.position;
  if (p.priceE6 === null) return <p className="text-white/50">Waiting for the price feed…</p>;
  const pnl = unrealizedPnl(pos.size, pos.entryPrice, p.priceE6, pos.isLong);
  const healthy = isHealthy(pos.margin, pos.size, pos.entryPrice, p.priceE6, pos.isLong, BigInt(p.mmBps));
  // distance from the current price to the liquidation price as a share of the entry-to-liq gap: 100% = safe at entry, 0% = at the line
  const gap = pos.isLong ? pos.entryPrice - pos.liqPrice : pos.liqPrice - pos.entryPrice;
  const toLine = pos.isLong ? p.priceE6 - pos.liqPrice : pos.liqPrice - p.priceE6;
  const health = gap > 0n ? Math.max(0, Math.min(100, Number((toLine * 10_000n) / gap) / 100)) : 0;
  return (
    <div>
      <p className="mb-2 text-lg font-semibold">{pos.isLong ? "Long ▲" : "Short ▼"} {pos.leverage}x · {usdc(pos.size)}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-white/50">Margin</dt><dd className="text-right tabular-nums">{usdc(pos.margin)}</dd>
        <dt className="text-white/50">Entry</dt><dd className="text-right tabular-nums">{fmtPrice(pos.entryPrice, 2)}</dd>
        <dt className="text-white/50">Mark (live)</dt><dd className="text-right tabular-nums">{fmtPrice(p.priceE6, 2)}</dd>
        <dt className="text-white/50">Liquidation price</dt><dd className="text-right tabular-nums text-amber-300">{fmtPrice(pos.liqPrice, 2)}</dd>
        <dt className="text-white/50">PnL (live)</dt><dd className={`text-right tabular-nums ${pnl >= 0n ? "text-emerald-400" : "text-red-400"}`}>{pnl >= 0n ? "+" : ""}{usdc(pnl)}</dd>
      </dl>
      <div className="mt-3" role="meter" aria-valuenow={Math.round(health)} aria-valuemin={0} aria-valuemax={100} aria-label="Distance to liquidation">
        <div className="h-3 w-full overflow-hidden rounded bg-white/10">
          <div className="h-full" style={{ width: `${health}%`, background: `hsl(${Math.round(health * 1.2)} 70% 45%)` }} />
        </div>
        <p className="mt-1 text-xs text-white/60">
          {healthy ? `Health ${pct(health, 0)} of the way from the liquidation line back to your entry.` : "At or past the liquidation line: this position can be liquidated now."}
        </p>
      </div>
    </div>
  );
}
