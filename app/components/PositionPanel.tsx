"use client";
import { useState } from "react";
import type { PositionAcct } from "@/lib/chain";
import { EXPLORER } from "@/lib/config";
import { isHealthy, unrealizedPnl } from "@/lib/math";
import { price as fmtPrice, usdc, pct } from "@/lib/format";
import { closePosition, humanError, type TxCtx } from "@/lib/tx";
import Panel, { Row } from "./Panel";

type Notify = (k: "ok" | "err" | "info", text: string, href?: string) => unknown;
export default function PositionPanel(p: { ctx: TxCtx | null; connected: boolean; position: PositionAcct | null; loading: boolean; error: string | null; priceE6: bigint | null; mmBps: number; notify: Notify }) {
  return (
    <Panel title="Your position">
      {!p.connected ? <p className="text-[#ece7da]/55">Connect a wallet to see your position.</p>
        : p.loading ? <p className="text-[#ece7da]/55">Loading…</p>
        : !p.position ? <p className="text-[#ece7da]/55">{p.error ? `Position unavailable: ${p.error}` : "No open position in this market. Open one on the right."}</p>
        : <Body {...p} position={p.position} />}
    </Panel>
  );
}

function Body(p: { ctx: TxCtx | null; position: PositionAcct; priceE6: bigint | null; mmBps: number; notify: Notify }) {
  const [busy, setBusy] = useState(false);
  const pos = p.position;
  if (p.priceE6 === null) return <p className="text-[#ece7da]/55">Waiting for the price feed…</p>;
  const pnl = unrealizedPnl(pos.size, pos.entryPrice, p.priceE6, pos.isLong);
  const healthy = isHealthy(pos.margin, pos.size, pos.entryPrice, p.priceE6, pos.isLong, BigInt(p.mmBps));
  // 100% = price still at entry, 0% = price on the liquidation line
  const gap = pos.isLong ? pos.entryPrice - pos.liqPrice : pos.liqPrice - pos.entryPrice;
  const toLine = pos.isLong ? p.priceE6 - pos.liqPrice : pos.liqPrice - p.priceE6;
  const health = gap > 0n ? Math.max(0, Math.min(100, Number((toLine * 10_000n) / gap) / 100)) : 0;

  async function close() {
    if (!p.ctx) return;
    setBusy(true); p.notify("info", "Confirm the close in your wallet…");
    try { const sig = await closePosition(p.ctx); p.notify("ok", "Position closed and margin returned.", EXPLORER(`tx/${sig}`)); }
    catch (e) { console.error(e); p.notify("err", humanError(e)); } finally { setBusy(false); }
  }

  return (
    <div>
      <p className="font-[family-name:var(--font-display)] text-4xl">{pos.isLong ? "Long" : "Short"} <span className="text-accent italic">{pos.leverage}x</span> <span className="text-[#ece7da]/50">· {usdc(pos.size)}</span></p>
      <dl className="mt-5">
        <Row k="Margin" v={usdc(pos.margin)} />
        <Row k="Entry" v={fmtPrice(pos.entryPrice, 2)} />
        <Row k="Mark (live)" v={fmtPrice(p.priceE6, 2)} />
        <Row k="Your tripwire" v={fmtPrice(pos.liqPrice, 2)} accent />
        <Row k="PnL (live)" v={<span className={pnl < 0n ? "text-accent" : "text-[#9dbf8e]"}>{pnl >= 0n ? "+" : ""}{usdc(pnl)}</span>} />
      </dl>
      <div className="mt-6" role="meter" aria-valuenow={Math.round(health)} aria-valuemin={0} aria-valuemax={100} aria-label="Distance to liquidation">
        <div className="eyebrow mb-2 flex justify-between text-[#ece7da]/50"><span>Entry</span><span>Tripwire</span></div>
        <div className="relative h-2 overflow-hidden rounded-full bg-[#ece7da]/10">
          <div className="h-full rounded-full transition-all duration-700 ease-out" style={{ width: `${health}%`, background: health > 35 ? "#9dbf8e" : "#ff4f1f" }} />
        </div>
        <p className="mt-2 text-xs text-[#ece7da]/55">{healthy ? `${pct(health, 0)} of the way from the line back to your entry.` : "At or past the line: this position can be liquidated right now."}</p>
      </div>
      <button onClick={close} disabled={busy || !p.ctx} className="btn btn-ghost mt-6 w-full" data-magnet>{busy ? "Closing…" : "Close position"}</button>
    </div>
  );
}
