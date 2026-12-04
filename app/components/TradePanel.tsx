"use client";
import { useMemo, useState } from "react";
import type { MarketAcct } from "@/lib/chain";
import { EXPLORER, MIN_MARGIN_USDC } from "@/lib/config";
import { buildPreview, openDisabledReason } from "@/lib/preview";
import { price as fmtPrice, usdc, pct } from "@/lib/format";
import { humanError, openPosition, type TxCtx } from "@/lib/tx";
import Panel, { Row } from "./Panel";

type Notify = (k: "ok" | "err" | "info", text: string, href?: string) => unknown;
export default function TradePanel(p: {
  ctx: TxCtx | null; connected: boolean; market: MarketAcct | null; priceE6: bigint | null; priceAgeSecs: number | null; usdcBalance: bigint | null; hasPosition: boolean; notify: Notify;
}) {
  const [isLong, setIsLong] = useState(true);
  const [marginStr, setMarginStr] = useState("100");
  const [leverage, setLeverage] = useState(5);
  const [busy, setBusy] = useState(false);
  const maxLev = p.market?.maxLeverage ?? 10;
  const marginBase = useMemo(() => { const n = Number(marginStr); return Number.isFinite(n) && n > 0 ? BigInt(Math.round(n * 1e6)) : 0n; }, [marginStr]);
  const preview = useMemo(() => (p.market && p.priceE6 ? buildPreview(marginBase, leverage, p.priceE6, isLong, p.market.maintenanceMarginBps, p.market.liquidationFeeBps) : null), [marginBase, leverage, isLong, p.market, p.priceE6]);
  const reason = openDisabledReason({ connected: p.connected, market: p.market, priceE6: p.priceE6, priceAgeSecs: p.priceAgeSecs, marginBase, leverage, usdcBalance: p.usdcBalance, hasPosition: p.hasPosition, sizeBase: preview?.size ?? marginBase * BigInt(leverage) });

  async function submit() {
    if (!p.ctx || reason) return;
    setBusy(true); p.notify("info", "Confirm the transaction in your wallet…");
    try {
      const sig = await openPosition(p.ctx, isLong, marginBase, leverage);
      p.notify("ok", `Opened ${isLong ? "long" : "short"} ${leverage}x.`, EXPLORER(`tx/${sig}`));
    } catch (e) { console.error(e); p.notify("err", humanError(e)); } finally { setBusy(false); }
  }

  return (
    <Panel title="Open a position">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Side">
        {([true, false] as const).map((l) => (
          <button key={String(l)} onClick={() => setIsLong(l)} aria-pressed={isLong === l}
            className={`eyebrow rounded-xl border py-3 transition ${isLong === l ? "border-accent bg-accent text-black" : "border-[#ece7da]/15 text-[#ece7da]/60 hover:border-[#ece7da]/40"}`}>{l ? "Long ▲" : "Short ▼"}</button>
        ))}
      </div>
      <label className="eyebrow mt-6 block text-[#ece7da]/50" htmlFor="margin">Margin · test USDC</label>
      <input id="margin" inputMode="decimal" value={marginStr} onChange={(e) => setMarginStr(e.target.value)} className="field mt-2" />
      <label className="eyebrow mt-6 flex justify-between text-[#ece7da]/50" htmlFor="lev"><span>Leverage</span><span className="text-[#ece7da]">{leverage}x</span></label>
      <input id="lev" type="range" min={1} max={maxLev} value={leverage} onChange={(e) => setLeverage(Number(e.target.value))} className="mt-3 w-full accent-[#ff4f1f]" />

      <div className="mt-6 rounded-xl border border-[#ece7da]/10 px-4 py-2">
        {preview ? (
          <dl>
            <Row k="Position size" v={usdc(preview.size)} />
            <Row k="Entry (live)" v={fmtPrice(preview.entry, 2)} />
            <Row k="Your tripwire" v={fmtPrice(preview.liq, 2)} accent />
            <Row k="Distance to it" v={pct(preview.distancePct)} />
            <Row k="Liquidation fee (max)" v={usdc(preview.maxFee)} />
          </dl>
        ) : <p className="py-3 text-sm text-[#ece7da]/50">Enter a margin to see your tripwire.</p>}
      </div>
      {preview && <p className="mt-3 text-xs leading-relaxed text-[#ece7da]/50">A {pct(preview.distancePct, 1)} move against you, {isLong ? "down to" : "up to"} {fmtPrice(preview.liq, 2)}, liquidates the position and you lose your margin.</p>}

      <button onClick={submit} disabled={!!reason || busy} className="btn btn-primary mt-6 w-full text-lg" data-magnet>{busy ? "Sending…" : `Open ${isLong ? "long" : "short"}`}</button>
      <p className="mt-3 text-xs text-[#ece7da]/50" role="status">{reason ?? `All pre-checks pass (min margin ${MIN_MARGIN_USDC} USDC). The program re-checks everything on-chain.`}</p>
    </Panel>
  );
}
