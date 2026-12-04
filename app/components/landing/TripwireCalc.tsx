"use client";
import { useState } from "react";
import { liquidationPrice, MAINTENANCE_MARGIN_BPS } from "@/lib/math";

// Uses the same integer math as the on-chain program (lib/math.ts is checked against Rust-exported vectors).
const ENTRY_E6 = 150_000_000n; // illustrative entry price: $150.00, not a live quote
export default function TripwireCalc() {
  const [lev, setLev] = useState(5);
  const [long, setLong] = useState(true);
  const liq = Number(liquidationPrice(ENTRY_E6, BigInt(lev), MAINTENANCE_MARGIN_BPS, long)) / 1e6;
  const dist = (Math.abs(liq - 150) / 150) * 100;
  return (
    <div className="glass p-6 sm:p-8">
      <div className="eyebrow flex justify-between text-[#ece7da]/50"><span>Tripwire calculator</span><span>entry $150.00 · illustrative</span></div>
      <div className="mt-6 flex gap-2">
        {[true, false].map((l) => (
          <button key={String(l)} onClick={() => setLong(l)} className={`eyebrow rounded-full border px-4 py-2 transition ${long === l ? "border-accent bg-accent text-black" : "border-[#ece7da]/15 text-[#ece7da]/60 hover:border-[#ece7da]/40"}`}>{l ? "Long" : "Short"}</button>
        ))}
      </div>
      <label className="mt-6 block">
        <div className="eyebrow flex justify-between text-[#ece7da]/50"><span>Leverage</span><span className="text-[#ece7da]">{lev}x</span></div>
        <input type="range" min={2} max={10} value={lev} onChange={(e) => setLev(Number(e.target.value))} className="mt-3 w-full accent-[#ff4f1f]" aria-label="Leverage" />
      </label>
      <div className="mt-8 border-t border-[#ece7da]/10 pt-6">
        <div className="eyebrow text-[#ece7da]/50">Your tripwire</div>
        <div className="mt-2 font-mono text-5xl text-accent tabular-nums sm:text-6xl">${liq.toFixed(2)}</div>
        <div className="mt-2 text-sm text-[#ece7da]/60">Price only has to move <span className="text-[#ece7da]">{dist.toFixed(2)}%</span> against a {lev}x {long ? "long" : "short"} to cross it. Maintenance margin {Number(MAINTENANCE_MARGIN_BPS) / 100}%.</div>
      </div>
    </div>
  );
}
