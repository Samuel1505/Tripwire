"use client";
// Liquidation feed: backfill recent program txs, then stream new logs. Events are parsed from the tx logs with the program's own IDL.
import { useEffect, useMemo, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import * as anchor from "@anchor-lang/core";
import { MarketCfg } from "./config";
import { connection, idlFor } from "./chain";
import { marketPda } from "./pda";

export type LiqEvent = { sig: string; trader: string; liquidator: string; priceE6: bigint; fee: bigint; badDebt: bigint; slot: number; time: number | null };

// Anchor's event decoder returns the IDL's snake_case field names (price_e6, bad_debt), unlike account decoding.
const pick = (d: any, snake: string, camel: string) => d[snake] ?? d[camel];
const toEvent = (sig: string, data: any, slot: number, time: number | null): LiqEvent => ({
  sig, trader: data.trader.toBase58(), liquidator: data.liquidator.toBase58(),
  priceE6: BigInt(pick(data, "price_e6", "priceE6").toString()),
  fee: BigInt(data.fee.toString()), badDebt: BigInt(pick(data, "bad_debt", "badDebt").toString()), slot, time,
});

export function useLiquidations(cfg: MarketCfg, limit = 12) {
  const [events, setEvents] = useState<LiqEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const programId = useMemo(() => new PublicKey(cfg.programId), [cfg.programId]);
  const parser = useMemo(() => new anchor.EventParser(programId, new anchor.BorshCoder(idlFor(cfg))), [cfg.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true, sub: number | null = null;
    setEvents([]); setLoading(true);
    const market = marketPda(programId, cfg.marketId);
    const parse = (logs: string[]) => { const out: any[] = []; for (const ev of parser.parseLogs(logs)) if (ev.name.toLowerCase() === "liquidated") out.push(ev.data); return out; };
    (async () => {
      try {
        // backfill: signatures touching the market account, newest first; only successful txs carry events
        const sigs = (await connection.getSignaturesForAddress(market, { limit: 40 }, "confirmed")).filter((s) => !s.err);
        const found: LiqEvent[] = [];
        for (let i = 0; i < sigs.length && found.length < limit; i += 10) {
          const txs = await connection.getTransactions(sigs.slice(i, i + 10).map((s) => s.signature), { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
          txs.forEach((tx, j) => { if (tx?.meta?.logMessages) for (const d of parse(tx.meta.logMessages)) found.push(toEvent(sigs[i + j].signature, d, tx.slot, tx.blockTime ?? null)); });
        }
        if (live) setEvents(found.slice(0, limit));
      } catch (e) { console.error("liquidation backfill failed", e); }
      if (live) setLoading(false);
    })();
    sub = connection.onLogs(programId, (l, ctx) => {
      if (l.err) return;
      const fresh = parse(l.logs).map((d) => toEvent(l.signature, d, ctx.slot, Math.floor(Date.now() / 1000)));
      if (fresh.length && live) setEvents((prev) => [...fresh, ...prev.filter((p) => !fresh.some((f) => f.sig === p.sig))].slice(0, limit));
    }, "confirmed");
    return () => { live = false; if (sub !== null) connection.removeOnLogsListener(sub); };
  }, [cfg.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { events, loading };
}
