"use client";
import { useLiquidations } from "@/lib/feed";
import { EXPLORER, MarketCfg } from "@/lib/config";
import { price as fmtPrice, short, usdc } from "@/lib/format";
import Panel from "./Panel";

const ago = (t: number | null, now: number | null) => (t === null || now === null ? "" : (() => { const s = Math.max(0, Math.round(now / 1000 - t)); return s < 90 ? `${s}s ago` : s < 5400 ? `${Math.round(s / 60)}m ago` : s < 129600 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`; })());

export default function FeedPanel({ cfg, now }: { cfg: MarketCfg; now: number | null }) {
  const { events, loading } = useLiquidations(cfg);
  return (
    <Panel title="Liquidation feed" tag={<span className="text-[#9dbf8e]">● streaming</span>}>
      {loading ? <p className="text-[#ece7da]/55">Reading recent transactions…</p>
        : events.length === 0 ? <p className="text-[#ece7da]/55">No liquidations in this market&apos;s recent history yet.</p>
        : (
          <ul>
            {events.map((e) => (
              <li key={e.sig} className="feed-in flex items-baseline justify-between gap-4 border-t border-[#ece7da]/10 py-3 first:border-t-0">
                <span className="font-mono text-sm"><span className="text-accent">liquidated</span> {short(e.trader)}</span>
                <span className="font-mono text-xs text-[#ece7da]/55">@ {fmtPrice(e.priceE6, 2)} · fee {usdc(e.fee)}{e.badDebt > 0n ? " · bad debt" : ""}</span>
                <a className="eyebrow text-[#ece7da]/45 hover:text-[#ece7da]" href={EXPLORER(`tx/${e.sig}`)} target="_blank" rel="noreferrer">{ago(e.time, now) || "tx"} ↗</a>
              </li>
            ))}
          </ul>
        )}
      <p className="mt-4 text-xs text-[#ece7da]/40">Parsed from on-chain <span className="font-mono">Liquidated</span> events of this market&apos;s program. Anyone can be the liquidator.</p>
    </Panel>
  );
}
