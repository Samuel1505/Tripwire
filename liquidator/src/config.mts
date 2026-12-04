import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const env = (k: string, d?: string): string => {
  const v = process.env[k] ?? d;
  if (v === undefined) throw new Error(`missing env ${k} (see liquidator/.env.example)`);
  return v;
};
export const expand = (p: string): string => p.replace(/^~/, homedir());
export const loadSecret = (p: string): Uint8Array => Uint8Array.from(JSON.parse(readFileSync(expand(p), "utf8")));

export type Config = ReturnType<typeof loadConfig>;
export function loadConfig() {
  const mode = env("MODE", "subscribe");
  if (mode !== "subscribe" && mode !== "poll") throw new Error("MODE must be subscribe|poll");
  return {
    rpcUrl: env("RPC_URL", "https://api.devnet.solana.com"),
    wsUrl: process.env.WS_URL, // optional; web3.js derives it from RPC_URL when unset
    idlPath: env("IDL", "target/idl/tripwire.json"),
    marketId: Number(env("MARKET_ID", "0")),
    priceAccount: env("PRICE_ACCOUNT"),
    keypairPath: env("LIQUIDATOR_KEYPAIR"),
    mode: mode as "subscribe" | "poll",
    pollMs: Number(env("POLL_MS", "2000")),
    bufferBps: BigInt(env("BUFFER_BPS", "0")), // >0 => trigger early and SIMULATE before sending (docs/08)
    maxInflight: Number(env("MAX_INFLIGHT", "5")),
    priorityFeeMicroLamports: Number(env("PRIORITY_FEE_MICROLAMPORTS", "1000")),
    cuLimit: Number(env("CU_LIMIT", "200000")),
    backoffMs: Number(env("BACKOFF_MS", "5000")),
    resyncMs: Number(env("RESYNC_MS", "8000")),
    demoRefreshMs: Number(env("DEMO_REFRESH_MS", "0")), // >0: DEMO ORACLE only, re-stamp the current demo price this often so demo trades never go stale
    csvPath: env("LIQUIDATIONS_CSV", "evidence/liquidations.csv"),
  };
}
