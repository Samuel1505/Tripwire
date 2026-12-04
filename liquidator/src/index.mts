// Tripwire liquidator: untrusted, permissionless trigger. The program re-reads Pyth and reverts unless the position
// is unhealthy, so this process can be wrong or malicious without risking user funds (docs/08).
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { loadConfig, loadSecret } from "./config.mts";
import { isHealthy, MAINTENANCE_MARGIN_BPS } from "./math.mts";
import { decodePrice } from "./oracle.mts";
import { appendRow, LIQ_COLUMNS } from "./csv.mts";

const require = createRequire(import.meta.url);
const anchor = require("@anchor-lang/core");
const web3 = require("@solana/web3.js");
const spl = require("@solana/spl-token");
const { Connection, Keypair, PublicKey, Transaction, ComputeBudgetProgram } = web3;

type Pos = { key: string; address: any; trader: string; market: string; isLong: boolean; margin: bigint; size: bigint; entry: bigint; liq: bigint; leverage: number };

const cfg = loadConfig();
const idl = JSON.parse(readFileSync(cfg.idlPath, "utf8"));
const kp = Keypair.fromSecretKey(loadSecret(cfg.keypairPath));
const connection = new Connection(cfg.rpcUrl, { commitment: "confirmed", wsEndpoint: cfg.wsUrl });
const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(kp), { commitment: "confirmed" });
const program = new anchor.Program(idl, provider);
const programId: any = program.programId;
const market = PublicKey.findProgramAddressSync([Buffer.from("market"), Buffer.from([cfg.marketId])], programId)[0];
const vault = PublicKey.findProgramAddressSync([Buffer.from("vault"), market.toBuffer()], programId)[0];
const priceKey = new PublicKey(cfg.priceAccount);
const positionDisc = Buffer.from(idl.accounts.find((a: any) => a.name === "Position").discriminator);
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

const book = new Map<string, Pos>();
const inflight = new Set<string>();
const backoffUntil = new Map<string, number>();
let lastPrice: bigint | null = null;
let lastPublish = 0; // unix seconds of the latest price we saw
let mmBps = MAINTENANCE_MARGIN_BPS;
let liquidatorAta: any;
let blockhash: { blockhash: string; lastValidBlockHeight: number } | null = null;
let priceOwner = "";
let lastLoggedBook = -1;

const toPos = (address: any, a: any): Pos => ({
  key: address.toBase58(), address, trader: a.trader.toBase58(), market: a.market.toBase58(), isLong: a.isLong,
  margin: BigInt(a.margin.toString()), size: BigInt(a.size.toString()), entry: BigInt(a.entryPriceE6.toString()),
  liq: BigInt(a.liqPriceE6.toString()), leverage: a.leverage,
});

async function bootstrap() {
  const all = await program.account.position.all([{ memcmp: { offset: 8, bytes: market.toBase58() } }]);
  const seen = new Set<string>();
  for (const p of all) { const pos = toPos(p.publicKey, p.account); book.set(pos.key, pos); seen.add(pos.key); }
  for (const k of [...book.keys()]) if (!seen.has(k) && !inflight.has(k)) book.delete(k); // reconcile closed accounts
  if (book.size !== lastLoggedBook) { log(`book: ${book.size} position(s)`); lastLoggedBook = book.size; }
  if (lastPrice !== null && book.size > 0) evaluate(lastPrice, Date.now(), null, "resync");
}

/** Should we try to liquidate this position at `price`? buffer>0 widens the trigger; the program has the last word. */
function triggered(p: Pos, price: bigint): { go: boolean; needSim: boolean } {
  if (!isHealthy(p.margin, p.size, p.entry, price, p.isLong, mmBps)) return { go: true, needSim: false };
  if (cfg.bufferBps > 0n) {
    const near = p.isLong ? price <= (p.liq * (10_000n + cfg.bufferBps)) / 10_000n : price >= (p.liq * (10_000n - cfg.bufferBps)) / 10_000n;
    if (near) return { go: true, needSim: true };
  }
  return { go: false, needSim: false };
}

function evaluate(price: bigint, observedTs: number, observedSlot: number | null, trigger: string) {
  lastPrice = price;
  const now = Date.now();
  const cands = [...book.values()]
    .filter((p) => !inflight.has(p.key) && (backoffUntil.get(p.key) ?? 0) <= now)
    .map((p) => ({ p, t: triggered(p, price) }))
    .filter((c) => c.t.go);
  for (const c of cands.slice(0, Math.max(0, cfg.maxInflight - inflight.size))) {
    void liquidate(c.p, price, observedTs, observedSlot, c.t.needSim, trigger);
  }
}

async function refreshBlockhash() {
  blockhash = await connection.getLatestBlockhash("confirmed");
}

async function liquidate(p: Pos, price: bigint, observedTs: number, observedSlot: number | null, needSim: boolean, trigger: string) {
  inflight.add(p.key);
  const row: Record<string, unknown> = {
    position: p.key, trader: p.trader, market: p.market, mode: cfg.mode, price_e6_seen: price.toString(),
    observed_ts_ms: observedTs, observed_slot: observedSlot ?? "", trigger,
  };
  try {
    const ix = await program.methods.liquidate().accountsPartial({
      liquidator: kp.publicKey, market, vault, position: p.address, liquidatorToken: liquidatorAta,
      priceUpdate: priceKey, tokenProgram: spl.TOKEN_PROGRAM_ID,
    }).instruction();
    if (!blockhash) await refreshBlockhash();
    const bh = blockhash!;
    const tx = new Transaction({ feePayer: kp.publicKey, blockhash: bh.blockhash, lastValidBlockHeight: bh.lastValidBlockHeight });
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: cfg.cuLimit }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: cfg.priorityFeeMicroLamports }), ix);
    tx.sign(kp);
    if (needSim) {
      const sim = await connection.simulateTransaction(tx);
      if (sim.value.err) { backoffUntil.set(p.key, Date.now() + cfg.backoffMs); return; } // early trigger, not liquidatable yet: no tx sent
    }
    row.send_ts_ms = Date.now();
    const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
    row.signature = sig;
    const res = await connection.confirmTransaction({ signature: sig, ...bh }, "confirmed");
    row.confirmed_ts_ms = Date.now();
    // metadata lookups happen AFTER the timestamps are taken, off the measured path
    const t = await connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    row.landed_slot = t?.slot ?? ""; row.block_time = t?.blockTime ?? ""; row.cu_consumed = t?.meta?.computeUnitsConsumed ?? "";
    if (res.value.err) { row.outcome = "reverted"; row.error = JSON.stringify(res.value.err); backoffUntil.set(p.key, Date.now() + cfg.backoffMs); }
    else { row.outcome = "success"; book.delete(p.key); log(`LIQUIDATED ${p.key} trader=${p.trader} sig=${sig} slot=${row.landed_slot} reaction=${Number(row.confirmed_ts_ms) - observedTs}ms`); }
  } catch (e: any) {
    const text = String(e?.message ?? e) + (e?.logs ? "\n" + e.logs.join("\n") : "") + (e?.transactionLogs ? "\n" + e.transactionLogs.join("\n") : "");
    row.confirmed_ts_ms ||= Date.now();
    if (text.includes("AccountNotInitialized") || text.includes("could not find account")) { row.outcome = "lost_race"; book.delete(p.key); }
    else if (text.includes("NotLiquidatable")) { row.outcome = "not_liquidatable"; backoffUntil.set(p.key, Date.now() + cfg.backoffMs); }
    else if (text.includes("StalePrice")) { row.outcome = "stale_price"; backoffUntil.set(p.key, Date.now() + 1000); }
    else { row.outcome = "error"; backoffUntil.set(p.key, Date.now() + cfg.backoffMs); }
    row.error = text.replace(/\s+/g, " ").slice(0, 300);
    log(`liquidate ${p.key}: ${row.outcome}`);
    await refreshBlockhash().catch(() => {});
  } finally {
    appendRow(cfg.csvPath, LIQ_COLUMNS, row);
    inflight.delete(p.key);
  }
}

function onPriceAccount(info: any, slot: number | null) {
  const observedTs = Date.now();
  const d = decodePrice(Buffer.from(info.data), info.owner.toBase58(), programId.toBase58());
  if (!d) return log("price account could not be decoded");
  priceOwner = info.owner.toBase58();
  lastPublish = d.publishTime;
  evaluate(d.priceE6, observedTs, slot, "price");
}

async function main() {
  log(`mode=${cfg.mode} program=${programId.toBase58()} market=${market.toBase58()} price=${priceKey.toBase58()} liquidator=${kp.publicKey.toBase58()}`);
  const sol = await connection.getBalance(kp.publicKey);
  if (sol < 0.05 * 1e9) log(`WARNING: low SOL balance (${sol / 1e9}); fees may fail`);
  const m = await program.account.market.fetch(market);
  mmBps = BigInt(m.maintenanceMarginBps);
  liquidatorAta = (await spl.getOrCreateAssociatedTokenAccount(connection, kp, m.collateralMint, kp.publicKey)).address;
  await refreshBlockhash();
  setInterval(() => refreshBlockhash().catch(() => {}), 8_000);
  await bootstrap();
  setInterval(() => bootstrap().catch((e) => log("resync failed", String(e))), cfg.resyncMs);

  // positions: created/updated/closed (a closed account arrives with empty data)
  connection.onProgramAccountChange(programId, ({ accountId, accountInfo }: any, ctx: any) => {
    const key = accountId.toBase58();
    const data = Buffer.from(accountInfo.data);
    if (accountInfo.lamports === 0 || data.length === 0) { book.delete(key); return; }
    if (data.length < 8 || !data.subarray(0, 8).equals(positionDisc)) return;
    const a = program.coder.accounts.decode("position", data);
    if (a.market.toBase58() !== market.toBase58()) return;
    const known = book.has(key);
    book.set(key, toPos(accountId, a));
    if (!known) { log(`+ position ${key} (${a.isLong ? "long" : "short"} ${a.leverage}x, liq ${Number(a.liqPriceE6) / 1e6})`); if (lastPrice !== null) evaluate(lastPrice, Date.now(), ctx?.slot ?? null, "position"); }
  }, "confirmed");

  // DEMO ORACLE only: keep the controlled price fresh by re-stamping it at its CURRENT value (never changes the price, so a
  // price someone set from the UI is preserved). Off unless DEMO_REFRESH_MS is set and the IDL has set_demo_price.
  if (cfg.demoRefreshMs > 0) {
    if (!program.idl.instructions.some((i: any) => /^set_?demo_?price$/i.test(i.name))) throw new Error("DEMO_REFRESH_MS needs the demo-oracle IDL (IDL=target/idl/tripwire_demo.json)");
    const demoPrice = PublicKey.findProgramAddressSync([Buffer.from("demo_price")], programId)[0];
    setInterval(async () => {
      try {
        if (lastPrice === null || Date.now() / 1000 - lastPublish < cfg.demoRefreshMs / 1000 - 5) return; // only when it is about to go stale
        const sig = await program.methods.setDemoPrice(new anchor.BN(lastPrice.toString()), new anchor.BN(50_000)).accountsPartial({ authority: kp.publicKey, demoPrice }).rpc();
        log(`demo price re-stamped at ${Number(lastPrice) / 1e6}: ${sig}`);
      } catch (e) { log("demo re-stamp failed", String(e).slice(0, 160)); }
    }, 10_000);
    log(`demo price refresher on (re-stamps when older than ~${Math.round(cfg.demoRefreshMs / 1000) - 5}s)`);
  }

  const first = await connection.getAccountInfo(priceKey, "confirmed");
  if (!first) throw new Error("price account not found");
  onPriceAccount(first, null);

  if (cfg.mode === "subscribe") {
    connection.onAccountChange(priceKey, (info: any, ctx: any) => onPriceAccount(info, ctx?.slot ?? null), "confirmed");
    log("subscribed to price account (event-driven)");
  } else {
    setInterval(async () => {
      try { const r = await connection.getAccountInfoAndContext(priceKey, "confirmed"); if (r.value) onPriceAccount(r.value, r.context.slot); }
      catch (e) { log("poll failed", String(e)); }
    }, cfg.pollMs);
    log(`polling price account every ${cfg.pollMs} ms (naive baseline)`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
