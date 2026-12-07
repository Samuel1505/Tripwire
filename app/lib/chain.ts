"use client";
import { useEffect, useMemo, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import * as anchor from "@anchor-lang/core";
import { MarketCfg, RPC_URL } from "./config";
import { marketPda, vaultPda, positionPda } from "./pda";
import { decodePrice, DecodedPrice } from "./oracle";
import realIdl from "./idl/tripwire.json";
import demoIdl from "./idl/tripwire_demo.json";

export const connection = new Connection(RPC_URL, "confirmed");
export const idlFor = (cfg: MarketCfg) => (cfg.demo ? demoIdl : realIdl) as anchor.Idl;

export type MarketAcct = {
  authority: PublicKey; collateralMint: PublicKey; vault: PublicKey; maxLeverage: number; maintenanceMarginBps: number;
  liquidationFeeBps: number; maxPriceAgeSecs: bigint; maxConfBps: number; maxOi: bigint; longOi: bigint; shortOi: bigint;
  houseLiquidity: bigint; insuranceFund: bigint; paused: boolean;
};
export type PositionAcct = {
  trader: PublicKey; isLong: boolean; margin: bigint; size: bigint; leverage: number; entryPrice: bigint; liqPrice: bigint; openedSlot: bigint;
};

const big = (x: any) => BigInt(x.toString());
/** The raw Borsh coder returns the IDL's snake_case names (Program.account.* camel-cases them for you). */
const camel = (o: any) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase()), v]));

/** Fetch + live-subscribe one account and decode it. `decode` may return null (e.g. account missing/closed). */
function useAccount<T>(key: PublicKey | null, decode: (data: Uint8Array, owner: string) => T | null): { value: T | null; loading: boolean; slot: number | null; error: string | null } {
  const [state, setState] = useState<{ value: T | null; loading: boolean; slot: number | null; error: string | null }>({ value: null, loading: true, slot: null, error: null });
  useEffect(() => {
    if (!key) { setState({ value: null, loading: false, slot: null, error: null }); return; }
    let live = true, sub: number | null = null;
    setState({ value: null, loading: true, slot: null, error: null });
    const apply = (info: { data: Uint8Array; owner: PublicKey; lamports: number } | null, slot: number | null) => {
      if (!live) return;
      let value: T | null = null;
      try { value = info && info.lamports > 0 && info.data.length > 0 ? decode(info.data, info.owner.toBase58()) : null; }
      catch (e) { console.error(`decode failed for ${key.toBase58()}:`, e); }
      setState({ value, loading: false, slot, error: value ? null : "Account could not be decoded or was not found." });
    };
    connection.getAccountInfoAndContext(key, "confirmed").then((r) => apply(r.value, r.context.slot)).catch((e) => live && setState({ value: null, loading: false, slot: null, error: e instanceof Error ? e.message : "RPC request failed." }));
    sub = connection.onAccountChange(key, (info, ctx) => apply(info, ctx.slot), "confirmed");
    return () => { live = false; if (sub !== null) connection.removeAccountChangeListener(sub); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key?.toBase58()]);
  return state;
}

export function useMarketAccounts(cfg: MarketCfg) {
  const programId = useMemo(() => new PublicKey(cfg.programId), [cfg.programId]);
  const market = useMemo(() => marketPda(programId, cfg.marketId), [programId, cfg.marketId]);
  const vault = useMemo(() => vaultPda(programId, market), [programId, market]);
  const coder = useMemo(() => new anchor.BorshAccountsCoder(idlFor(cfg)), [cfg.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = useAccount<MarketAcct>(market, (data) => {
    const a: any = camel(coder.decode("Market", data as any) as any);
    return {
      authority: a.authority, collateralMint: a.collateralMint, vault: a.vault, maxLeverage: a.maxLeverage,
      maintenanceMarginBps: a.maintenanceMarginBps, liquidationFeeBps: a.liquidationFeeBps, maxPriceAgeSecs: big(a.maxPriceAgeSecs),
      maxConfBps: a.maxConfBps, maxOi: big(a.maxOi), longOi: big(a.longOi), shortOi: big(a.shortOi),
      houseLiquidity: big(a.houseLiquidity), insuranceFund: big(a.insuranceFund), paused: a.paused,
    };
  });
  const priceKey = useMemo(() => new PublicKey(cfg.priceAccount), [cfg.priceAccount]);
  const p = useAccount<DecodedPrice>(priceKey, (data, owner) => decodePrice(data, owner, cfg.programId));
  return { programId, market, vault, marketAcct: m, price: p };
}

export function usePosition(cfg: MarketCfg, trader: PublicKey | null) {
  const programId = useMemo(() => new PublicKey(cfg.programId), [cfg.programId]);
  const key = useMemo(() => (trader ? positionPda(programId, marketPda(programId, cfg.marketId), trader) : null), [programId, cfg.marketId, trader?.toBase58()]); // eslint-disable-line react-hooks/exhaustive-deps
  const coder = useMemo(() => new anchor.BorshAccountsCoder(idlFor(cfg)), [cfg.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return useAccount<PositionAcct>(key, (data) => {
    const a: any = camel(coder.decode("Position", data as any) as any);
    return { trader: a.trader, isLong: a.isLong, margin: big(a.margin), size: big(a.size), leverage: a.leverage, entryPrice: big(a.entryPriceE6), liqPrice: big(a.liqPriceE6), openedSlot: big(a.openedSlot) };
  });
}

/** SOL balance (lamports) and collateral token balance (base units) for a wallet, refreshed on a timer. */
export function useBalances(owner: PublicKey | null, mint: PublicKey | null) {
  const [b, setB] = useState<{ sol: number | null; usdc: bigint | null; loading: boolean; error: string | null }>({ sol: null, usdc: null, loading: false, error: null });
  useEffect(() => {
    if (!owner) { setB({ sol: null, usdc: null, loading: false, error: null }); return; }
    let live = true;
    const load = async () => {
      if (live) setB((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const sol = await connection.getBalance(owner, "confirmed");
        let usdcBal: bigint = 0n;
        if (mint) {
          const t = await connection.getParsedTokenAccountsByOwner(owner, { mint }, "confirmed");
          usdcBal = t.value.reduce((s, a) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount), 0n);
        }
        if (live) setB({ sol, usdc: usdcBal, loading: false, error: null });
      } catch (e) {
        if (live) setB((prev) => ({
          ...prev,
          loading: false,
          error: e instanceof Error ? `Balance refresh failed: ${e.message.slice(0, 120)}` : "Balance refresh failed.",
        }));
      }
    };
    void load();
    const id = setInterval(load, 8000);
    return () => { live = false; clearInterval(id); };
  }, [owner?.toBase58(), mint?.toBase58()]); // eslint-disable-line react-hooks/exhaustive-deps
  return b;
}

/** Wall clock in ms, or null until mounted (reading the time during prerender is not allowed, and a fake 0 would show a wrong age). */
export function useNow(ms = 250): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
