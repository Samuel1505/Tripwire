"use client";
import { useState } from "react";
import { EXPLORER } from "@/lib/config";
import { usdc } from "@/lib/format";
import Panel, { Row } from "./Panel";

type Notify = (k: "ok" | "err" | "info", text: string, href?: string) => unknown;
export default function FundsPanel(p: { wallet: string | null; sol: number | null; usdcBal: bigint | null; notify: Notify }) {
  const [busy, setBusy] = useState(false);
  async function ask() {
    if (!p.wallet) return;
    setBusy(true);
    try {
      const r = await fetch("/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: p.wallet }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Faucet request failed.");
      p.notify("ok", `Sent ${j.usdc ? `${j.usdc} test USDC` : ""}${j.usdc && j.sol ? " and " : ""}${j.sol ? `${j.sol} SOL` : ""}.`, EXPLORER(`tx/${j.signature}`));
    } catch (e: any) { p.notify("err", e.message); } finally { setBusy(false); }
  }
  return (
    <Panel title="Test funds" tag="devnet">
      <dl>
        <Row k="SOL (fees)" v={p.sol === null ? "—" : (p.sol / 1e9).toFixed(3)} />
        <Row k="Test USDC (margin)" v={p.usdcBal === null ? "—" : usdc(p.usdcBal)} />
      </dl>
      <button onClick={ask} disabled={!p.wallet || busy} className="btn btn-ghost mt-5 w-full" data-magnet>{busy ? "Sending…" : "Get test SOL + USDC"}</button>
      <p className="mt-3 text-xs leading-relaxed text-[#ece7da]/45">The collateral is a worthless test token on devnet, not real USDC. You can also use faucet.solana.com for SOL.</p>
    </Panel>
  );
}
