// Shared helpers for the ops scripts (init_market.mjs, smoke.mjs). Config comes from env, never from committed files:
//   RPC_URL (default http://127.0.0.1:8899), KEYPAIR (path to a THROWAWAY keypair), IDL (default target/idl/tripwire.json)
import { createRequire } from "node:module";
import { readFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { Keypair, PublicKey, Connection, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
const require = createRequire(import.meta.url);
const anchor = require("@anchor-lang/core");
const spl = require("@solana/spl-token");
export { anchor, spl, Keypair, PublicKey, SystemProgram, LAMPORTS_PER_SOL };

export const USDC = 1_000_000;
export const SOL_USD_FEED_ID = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
export const DEVNET_SOL_USD_SHARD0 = "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE"; // docs/07, verified 2026-12-03

export const loadKeypair = (p) =>
  Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(p.replace(/^~/, homedir()), "utf8"))));

export function setup() {
  const rpc = process.env.RPC_URL ?? "http://127.0.0.1:8899";
  const payer = loadKeypair(process.env.KEYPAIR ?? "~/.config/solana/tripwire-deployer.json");
  const connection = new Connection(rpc, "confirmed");
  const wallet = new anchor.Wallet(payer);
  const provider = new anchor.AnchorProvider(connection, wallet, { commitment: "confirmed" });
  anchor.setProvider(provider);
  const idl = JSON.parse(readFileSync(process.env.IDL ?? "target/idl/tripwire.json", "utf8"));
  const program = new anchor.Program(idl, provider);
  const cluster = rpc.includes("devnet") ? "devnet" : rpc.includes("127.0.0.1") || rpc.includes("localhost") ? "localnet" : "other";
  return { rpc, cluster, payer, connection, provider, program, idl };
}

export const pda = (programId, seeds) => PublicKey.findProgramAddressSync(seeds, programId)[0];
export const marketPda = (programId, id) => pda(programId, [Buffer.from("market"), Buffer.from([id])]);
export const vaultPda = (programId, market) => pda(programId, [Buffer.from("vault"), market.toBuffer()]);
export const positionPda = (programId, market, trader) =>
  pda(programId, [Buffer.from("position"), market.toBuffer(), trader.toBuffer()]);

/** Append one evidence row (docs: every live run is recorded in evidence/*.csv). */
export function evidence(file, row) {
  mkdirSync("evidence", { recursive: true });
  const path = `evidence/${file}`;
  const cols = ["ts_iso", "cluster", "step", "signature", "slot", "note"];
  if (!existsSync(path)) appendFileSync(path, cols.join(",") + "\n");
  appendFileSync(path, cols.map((c) => JSON.stringify(row[c] ?? "")).join(",") + "\n");
}

export async function sendAndRecord(label, cluster, file, builder, note = "") {
  const sig = await builder.rpc();
  const tx = await anchor.getProvider().connection.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
  const slot = tx?.slot ?? "";
  evidence(file, { ts_iso: new Date().toISOString(), cluster, step: label, signature: sig, slot, note });
  console.log(`  ${label}: ${sig}${slot ? ` (slot ${slot})` : ""}`);
  return sig;
}
