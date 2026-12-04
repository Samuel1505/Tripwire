// Trail harness (DEMO ORACLE market): for each trail, open a 10x long at a controlled price, drop the controlled price
// below the liquidation line, and record WHEN the price tx was sent/landed and when the position disappeared.
// It never liquidates anything itself: a separately running liquidator (liquidator/src/index.mts) must do it.
// The liquidator's own timestamps go to evidence/liquidations.csv; latency.py joins the two on the position address.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { loadSecret } from "../src/config.mts";
import { appendRow } from "../src/csv.mts";

const require = createRequire(import.meta.url);
const anchor = require("@anchor-lang/core");
const web3 = require("@solana/web3.js");
const spl = require("@solana/spl-token");
const { Connection, Keypair, PublicKey, SystemProgram, Transaction } = web3;

const env = (k: string, d?: string) => { const v = process.env[k] ?? d; if (v === undefined) throw new Error(`missing env ${k}`); return v; };
const N = Number(env("N", "20")), LABEL = env("LABEL", "subscribe");
const ENTRY = Number(env("ENTRY_USD", "150")), DROP = Number(env("DROP_USD", "142.49"));
const SETTLE_MS = Number(env("SETTLE_MS", "1500"));
const FILE = env("TRAILS_CSV", "evidence/trails.csv"), TIMEOUT_MS = Number(env("TRAIL_TIMEOUT_MS", "45000"));
const COLS = ["label", "trail", "position", "trader", "price_send_ts_ms", "price_confirmed_ts_ms", "price_sig", "price_slot", "closed_seen_ts_ms", "outcome", "note"] as const;
const USDC = 1_000_000, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const payer = Keypair.fromSecretKey(loadSecret(env("KEYPAIR", "~/.config/solana/tripwire-deployer.json")));
const connection = new Connection(env("RPC_URL", "https://api.devnet.solana.com"), "confirmed");
const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(payer), { commitment: "confirmed" });
const program = new anchor.Program(JSON.parse(readFileSync(env("IDL", "target/idl/tripwire_demo.json"), "utf8")), provider);
const pid = program.programId;
const market = PublicKey.findProgramAddressSync([Buffer.from("market"), Buffer.from([0])], pid)[0];
const vault = PublicKey.findProgramAddressSync([Buffer.from("vault"), market.toBuffer()], pid)[0];
const demoPrice = PublicKey.findProgramAddressSync([Buffer.from("demo_price")], pid)[0];
const e6 = (usd: number) => new anchor.BN(Math.round(usd * 1e6));
const setPrice = (usd: number) => program.methods.setDemoPrice(e6(usd), e6(0.05)).accountsPartial({ authority: payer.publicKey, demoPrice });

async function sendTimed(builder: any) {
  const ix = await builder.instruction();
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer.publicKey, blockhash, lastValidBlockHeight }).add(ix);
  tx.sign(payer);
  const sendTs = Date.now();
  const sig = await connection.sendRawTransaction(tx.serialize(), { maxRetries: 3 });
  await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  const confirmedTs = Date.now();
  const t = await connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  return { sig, sendTs, confirmedTs, slot: t?.slot ?? "" };
}

const mint = (await program.account.market.fetch(market)).collateralMint;
console.log(`trails: label=${LABEL} settle=${SETTLE_MS}ms N=${N} program=${pid.toBase58()} entry=${ENTRY} drop=${DROP}`);

// pre-create traders (fees + test USDC) so setup time is not inside any trail
const traders: any[] = [];
for (let i = 0; i < N; i++) traders.push(Keypair.generate());
for (let i = 0; i < N; i += 6) {
  const tx = new Transaction();
  for (const t of traders.slice(i, i + 6)) tx.add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: t.publicKey, lamports: 0.012 * 1e9 }));
  await anchor.web3.sendAndConfirmTransaction(connection, tx, [payer]);
}
const atas: any[] = [];
for (const t of traders) {
  const a = (await spl.getOrCreateAssociatedTokenAccount(connection, payer, mint, t.publicKey)).address;
  await spl.mintTo(connection, payer, mint, a, payer, 100 * USDC);
  atas.push(a);
}
console.log("traders ready");

await sendTimed(setPrice(ENTRY));
for (let i = 0; i < N; i++) {
  const trader = traders[i];
  const position = PublicKey.findProgramAddressSync([Buffer.from("position"), market.toBuffer(), trader.publicKey.toBuffer()], pid)[0];
  const row: Record<string, unknown> = { label: LABEL, trail: i + 1, position: position.toBase58(), trader: trader.publicKey.toBase58() };
  try {
    await program.methods.openPosition(true, new anchor.BN(100 * USDC), 10).accountsPartial({
      trader: trader.publicKey, market, vault, position, traderToken: atas[i], priceUpdate: demoPrice,
      tokenProgram: spl.TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    }).signers([trader]).rpc();
    await sleep(SETTLE_MS); // time for the liquidator to learn about the position; public-devnet WS can be slow (docs/evidence), so it is configurable
    const p = await sendTimed(setPrice(DROP));
    Object.assign(row, { price_send_ts_ms: p.sendTs, price_confirmed_ts_ms: p.confirmedTs, price_sig: p.sig, price_slot: p.slot });
    const deadline = Date.now() + TIMEOUT_MS;
    let gone = false;
    while (Date.now() < deadline) {
      if ((await connection.getAccountInfo(position, "confirmed")) === null) { gone = true; break; }
      await sleep(250);
    }
    row.closed_seen_ts_ms = Date.now();
    row.outcome = gone ? "position_closed" : "timeout";
  } catch (e: any) {
    row.outcome = "harness_error"; row.note = String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 200);
  }
  appendRow(FILE, COLS, row);
  console.log(`trail ${i + 1}/${N}: ${row.outcome}${row.closed_seen_ts_ms && row.price_send_ts_ms ? ` (${Number(row.closed_seen_ts_ms) - Number(row.price_send_ts_ms)} ms from price send, harness-observed)` : ""}`);
  await sendTimed(setPrice(ENTRY)).catch(() => {}); // reset for the next trail
  await sleep(1000);
}
console.log("done");
