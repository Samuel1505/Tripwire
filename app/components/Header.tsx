"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { MARKETS, MarketCfg } from "@/lib/config";
import { usdc } from "@/lib/format";

// the wallet button renders differently on server and client; load it client-side only
const WalletMultiButton = dynamic(async () => (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton, { ssr: false });

export default function Header(props: { cfg: MarketCfg; onSelect: (k: MarketCfg["key"]) => void; sol: number | null; usdcBal: bigint | null }) {
  const { cfg } = props;
  return (
    <header className="border-b border-white/10">
      <div className={`px-4 py-1.5 text-center text-xs font-semibold tracking-wide ${cfg.demo ? "bg-amber-500 text-black" : "bg-emerald-700 text-white"}`}>
        {cfg.badge} · test funds only · unaudited
      </div>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
        <h1 className="text-xl font-bold"><Link href="/">Tripwire</Link> <span className="font-normal text-white/50">· know your tripwire</span></h1>
        <select
          aria-label="Market"
          className="rounded border border-white/20 bg-black px-2 py-1 text-sm"
          value={cfg.key}
          onChange={(e) => props.onSelect(e.target.value as MarketCfg["key"])}
        >
          {MARKETS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
        <div className="ml-auto flex items-center gap-4 text-sm text-white/80">
          {props.sol !== null && <span>{(props.sol / 1e9).toFixed(3)} SOL</span>}
          {props.usdcBal !== null && <span>{usdc(props.usdcBal)} <span className="text-white/40">(test mint)</span></span>}
          <WalletMultiButton />
        </div>
      </div>
    </header>
  );
}
