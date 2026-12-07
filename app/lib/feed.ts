"use client";
// Liquidation feed: backfill recent program txs, then stream new logs. Events are parsed from the tx logs with the program's own IDL.
import { useEffect, useMemo, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import * as anchor from "@anchor-lang/core";
import { MarketCfg } from "./config";
import { connection, idlFor } from "./chain";
import { marketPda } from "./pda";

export type PositionOpenedEvent = {
  trader: string; isLong: boolean; margin: bigint; size: bigint; leverage: number; entryPriceE6: bigint; liqPriceE6: bigint;
};
export type LiqEvent = {
  sig: string; trader: string; liquidator: string; priceE6: bigint; fee: bigint; toInsurance: bigint;
  badDebt: bigint; coveredByInsurance: bigint; slot: number; time: number | null; position?: PositionOpenedEvent;
};

// Anchor's event decoder returns the IDL's snake_case field names (price_e6, bad_debt), unlike account decoding.
const pick = (d: any, snake: string, camel: string) => d[snake] ?? d[camel];
const toEvent = (sig: string, data: any, slot: number, time: number | null): LiqEvent => ({
  sig, trader: data.trader.toBase58(), liquidator: data.liquidator.toBase58(),
  priceE6: BigInt(pick(data, "price_e6", "priceE6").toString()),
  fee: BigInt(data.fee.toString()), toInsurance: BigInt(pick(data, "to_insurance", "toInsurance").toString()),
  badDebt: BigInt(pick(data, "bad_debt", "badDebt").toString()),
  coveredByInsurance: BigInt(pick(data, "covered_by_insurance", "coveredByInsurance").toString()),
  slot, time,
});

const toOpenedEvent = (data: any): PositionOpenedEvent => ({
  trader: data.trader.toBase58(),
  isLong: data.is_long ?? data.isLong,
  margin: BigInt(pick(data, "margin", "margin").toString()),
  size: BigInt(pick(data, "size", "size").toString()),
  leverage: Number(pick(data, "leverage", "leverage").toString()),
  entryPriceE6: BigInt(pick(data, "entry_price_e6", "entryPriceE6").toString()),
  liqPriceE6: BigInt(pick(data, "liq_price_e6", "liqPriceE6").toString()),
});

export function useLiquidations(cfg: MarketCfg, limit = 12) {
  const [events, setEvents] = useState<LiqEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const programId = useMemo(() => new PublicKey(cfg.programId), [cfg.programId]);
  const parser = useMemo(() => new anchor.EventParser(programId, new anchor.BorshCoder(idlFor(cfg))), [cfg.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true, sub: number | null = null;
    setEvents([]); setLoading(true); setError(null);
    const market = marketPda(programId, cfg.marketId);
    const parse = (logs: string[]) => { const found: any[] = []; for (const ev of parser.parseLogs(logs)) found.push({ name: ev.name.toLower(), data: ev.data }); return found; };
    (async () => {
      try {
        // backfill: signatures touching the market account, newest first; only successful txs carry events
        const sigs = (await connection.getSignaturesForAddress(market, { limit: 40 }, "confirmed")).filter((s) => !s.err);
        const found: LiqEvent[] = [];
        const opened: Array<{ event: PositionOpenedEvent; slot: number }> = [];
        for (let i = 0; i < sigs.length && found.length < limit; i += 10) {
          const txs = await connection.getTransactions(sigs.slice(i, i + 10).map((s) => s.signature), { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
          txs.forEach((tx, j) => {
            if (!tx?.meta?.logMessages) return;
            for (const ev of parse(tx.meta.logMessages)) {
              if (ev.name === "liquidated") found.push(toEvent(sigs[i + j].signature, ev.data, tx.slot, tx.blockTime ?? null));
              if (ev.name === "positionopened") opened.push({ event: toOpenedEvent(ev.data), slot: tx.slot });
            }
          });
        }
        found.forEach((liq) => {
          const candidates = opened.filter((o) => o.event.trader === liq.trader && o.slot <= liq.slot);
          liq.position = candidates.sort((a, b) => b.slot - a.slot)[0]?.event;
        });
        if (live) { setEvents(found.slice(0, limit)); setError(null); }
      } catch (e) {
        console.error("liquidation backfill failed", e);
        if (live) setError("Recent liquidations could not be read from the public RPC. The on-chain feed may be available in Explorer.");
      }
      if (live) setLoading(false);
    })();
    const openedByTrader = new Map<string, PositionOpenedEvent>();
    sub = connection.onLogs(programId, (l, ctx) => {
      if (l.err) return;
      const parsed = parse(l.logs);
      for (const ev of parsed) if (ev.name === "positionopened") openedByTrader.set(ev.data.trader.toBase58(), toOpenedEvent(ev.data));
      const fresh = parsed.filter((ev) => ev.name === "liquidated").map((ev) => {
        const liq = toEvent(l.signature, ev.data, ctx.slot, Math.floor(Date.now() / 1000));
        liq.position = openedByTrader.get(liq.trader);
        return liq;
      });
      if (fresh.length && live) setEvents((prev) => [...fresh, ...prev.filter((p) => !fresh.some((f) => f.sig === p.sig))].slice(0, limit));
    }, "confirmed");
    return () => { live = false; if (sub !== null) connection.removeOnLogsListener(sub); };
  }, [cfg.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { events, loading, error };
}
