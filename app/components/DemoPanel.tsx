"use client";
import { useState } from "react";
import { EXPLORER } from "@/lib/config";
import { humanError, setDemoPrice, type TxCtx } from "@/lib/tx";
import Panel from "./Panel";

type Notify = (k: "ok" | "err" | "info", text: string, href?: string) => unknown;
/** Demo-oracle market only: move the controlled price (any wallet can; the program bounds it to $50-$300). */
export default function DemoPanel(p: { ctx: TxCtx | null; priceE6: bigint | null; notify: Notify }) {
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState("");
  const cur = p.priceE6 !== null ? Number(p.priceE6) / 1e6 : null;
  async function set(usd: number) {
    if (!p.ctx) return;
    setBusy(true); p.notify("info", `Setting the demo price to $${usd.toFixed(2)}…`);
    try { const sig = await setDemoPrice(p.ctx, usd); p.notify("ok", `Demo price is now $${usd.toFixed(2)}. A running liquidator will react within seconds.`, EXPLORER(`tx/${sig}`)); }
    catch (e) { console.error(e); p.notify("err", humanError(e)); } finally { setBusy(false); }
  }
  const presets: [string, number | null][] = [["Refresh $150", 150], ["Drop 5%", cur && cur * 0.95], ["Drop 10%", cur && cur * 0.9], ["Pump 10%", cur && cur * 1.1]];
  const custNum = Number(custom);
  return (
    <Panel title="Demo oracle controls" tag={<span className="text-accent">● demo only</span>}>
      <p className="text-sm leading-relaxed text-[#ece7da]/60">Real SOL won&apos;t move 10% on demand, so this market reads a price you can set. Open a position, drop the price past your tripwire, and watch the liquidator fire. Bounded on-chain to $50–$300.</p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        {presets.map(([label, v]) => <button key={label} disabled={busy || !p.ctx || !v} onClick={() => v && set(Math.min(300, Math.max(50, Math.round(v * 100) / 100)))} className="btn btn-ghost eyebrow !px-3 !py-3">{label}</button>)}
      </div>
      <div className="mt-3 flex gap-2">
        <input className="field" inputMode="decimal" placeholder="Custom price, e.g. 132.50" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Custom demo price in USD" />
        <button disabled={busy || !p.ctx || !(custNum >= 50 && custNum <= 300)} onClick={() => set(custNum)} className="btn btn-primary eyebrow !px-5">Set</button>
      </div>
      {!p.ctx && <p className="mt-3 text-xs text-[#ece7da]/45">Connect a wallet with a little devnet SOL to send price updates.</p>}
    </Panel>
  );
}
