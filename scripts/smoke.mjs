// Smoke test: fresh trader -> open -> (optional liquidate attempt) -> close -> assert balances + accounting invariant.
// Env: see lib.mjs + MARKET_ID (0)  PRICE_ACCOUNT (oracle account; default devnet SOL/USD shard 0)  SIDE=long|short  MARGIN_USDC (100)  LEVERAGE (5)
import { setup, anchor, spl, Keypair, SystemProgram, LAMPORTS_PER_SOL, USDC, DEVNET_SOL_USD_SHARD0, marketPda, vaultPda, positionPda, sendAndRecord } from "./lib.mjs";
import assert from "node:assert/strict";

const { cluster, payer, connection, program } = setup();
const id = Number(process.env.MARKET_ID ?? 0);
const market = marketPda(program.programId, id), vault = vaultPda(program.programId, market);
const price = new anchor.web3.PublicKey(process.env.PRICE_ACCOUNT ?? DEVNET_SOL_USD_SHARD0);
const isLong = (process.env.SIDE ?? "long") === "long";
const margin = Number(process.env.MARGIN_USDC ?? 100), lev = Number(process.env.LEVERAGE ?? 5);
const file = `smoke_${cluster}.csv`;

const m0 = await program.account.market.fetch(market);
const mint = m0.collateralMint;
const trader = Keypair.generate();
// fund the trader: SOL for fees + rent from the payer, test USDC from the payer (who is the mint authority on our TEST mint)
await anchor.web3.sendAndConfirmTransaction(connection, new anchor.web3.Transaction().add(
  SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: trader.publicKey, lamports: 0.05 * LAMPORTS_PER_SOL })), [payer]);
const tAta = (await spl.getOrCreateAssociatedTokenAccount(connection, payer, mint, trader.publicKey)).address;
await spl.mintTo(connection, payer, mint, tAta, payer, margin * USDC);

const bal = async (a) => Number((await spl.getAccount(connection, a)).amount);
const position = positionPda(program.programId, market, trader.publicKey);
const common = { market, vault, priceUpdate: price, tokenProgram: spl.TOKEN_PROGRAM_ID };

console.log(`cluster=${cluster} market=${market.toBase58()} oracle=${price.toBase58()} trader=${trader.publicKey.toBase58()}`);
const open = program.methods.openPosition(isLong, new anchor.BN(margin * USDC), lev)
  .accountsPartial({ ...common, trader: trader.publicKey, position, traderToken: tAta, systemProgram: SystemProgram.programId }).signers([trader]);
await sendAndRecord(`open ${isLong ? "long" : "short"} ${margin}USDC x${lev}`, cluster, file, open);
const pos = await program.account.position.fetch(position);
console.log(`  entry=${pos.entryPriceE6.toNumber() / 1e6} liq=${pos.liqPriceE6.toNumber() / 1e6} size=${pos.size.toNumber() / USDC}`);
assert.equal(await bal(tAta), 0, "margin left the wallet");

const close = program.methods.closePosition()
  .accountsPartial({ ...common, trader: trader.publicKey, position, traderToken: tAta }).signers([trader]);
await sendAndRecord("close", cluster, file, close);
assert.equal(await connection.getAccountInfo(position), null, "position closed");
const back = await bal(tAta);
console.log(`  returned ${back / USDC} USDC of ${margin}`);

// accounting invariant over all open positions of this market
const positions = (await program.account.position.all()).filter((p) => p.account.market.equals(market));
const m1 = await program.account.market.fetch(market);
const sum = positions.reduce((a, p) => a + p.account.margin.toNumber(), 0);
assert.equal(await bal(vault), sum + m1.houseLiquidity.toNumber() + m1.insuranceFund.toNumber(), "vault == margins + house + insurance");
console.log("PASS: open -> close -> invariant holds");
