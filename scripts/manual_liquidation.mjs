// Day-2 exit check on the DEMO ORACLE market (IDL=target/idl/tripwire_demo.json): open at 150, drop the controlled price
// below the 10x long line (142.50), then liquidate by hand and verify the accounting.
import { setup, anchor, spl, Keypair, SystemProgram, LAMPORTS_PER_SOL, USDC, marketPda, vaultPda, positionPda, pda, sendAndRecord } from "./lib.mjs";
import assert from "node:assert/strict";

const { cluster, payer, connection, program } = setup();
const market = marketPda(program.programId, 0), vault = vaultPda(program.programId, market);
const demoPrice = pda(program.programId, [Buffer.from("demo_price")]);
const file = `manual_liquidation_${cluster}.csv`;
const e6 = (usd) => new anchor.BN(Math.round(usd * 1e6));
const setPrice = (usd) => program.methods.setDemoPrice(e6(usd), e6(0.05)).accountsPartial({ authority: payer.publicKey, demoPrice });

const mint = (await program.account.market.fetch(market)).collateralMint;
const trader = Keypair.generate();
await anchor.web3.sendAndConfirmTransaction(connection, new anchor.web3.Transaction().add(
  SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: trader.publicKey, lamports: 0.05 * LAMPORTS_PER_SOL })), [payer]);
const tAta = (await spl.getOrCreateAssociatedTokenAccount(connection, payer, mint, trader.publicKey)).address;
const lAta = (await spl.getOrCreateAssociatedTokenAccount(connection, payer, mint, payer.publicKey)).address; // payer is the liquidator
await spl.mintTo(connection, payer, mint, tAta, payer, 100 * USDC);
const bal = async (a) => Number((await spl.getAccount(connection, a)).amount);

await sendAndRecord("set_demo_price(150)", cluster, file, setPrice(150));
const position = positionPda(program.programId, market, trader.publicKey);
const common = { market, vault, priceUpdate: demoPrice, tokenProgram: spl.TOKEN_PROGRAM_ID };
await sendAndRecord("open long 100USDC x10", cluster, file, program.methods.openPosition(true, new anchor.BN(100 * USDC), 10)
  .accountsPartial({ ...common, trader: trader.publicKey, position, traderToken: tAta, systemProgram: SystemProgram.programId }).signers([trader]));
const pos = await program.account.position.fetch(position);
console.log(`  entry=${pos.entryPriceE6 / 1e6} liq=${pos.liqPriceE6 / 1e6}`);

const liquidate = () => program.methods.liquidate().accountsPartial({ ...common, liquidator: payer.publicKey, position, liquidatorToken: lAta });
// healthy at the entry price: the program must refuse
let refused = false;
try { await liquidate().rpc(); } catch (e) { refused = String(e).includes("NotLiquidatable"); }
assert.ok(refused, "healthy position must revert with NotLiquidatable");
console.log("  healthy => NotLiquidatable (as required)");

await sendAndRecord("set_demo_price(142.49)", cluster, file, setPrice(142.49));
const m0 = await program.account.market.fetch(market);
const fee0 = await bal(lAta), vault0 = await bal(vault);
await sendAndRecord("liquidate", cluster, file, liquidate());
const m1 = await program.account.market.fetch(market);
assert.equal(await connection.getAccountInfo(position), null, "position closed");
assert.equal((await bal(lAta)) - fee0, 25 * USDC, "liquidator fee = 2.5% of 1000 USDC");
assert.equal(vault0 - (await bal(vault)), 25 * USDC, "only the fee leaves the vault");
assert.equal(m1.insuranceFund.toNumber() - m0.insuranceFund.toNumber(), 49_933_333 - 25 * USDC, "remainder to insurance");

const positions = (await program.account.position.all()).filter((p) => p.account.market.equals(market));
const sum = positions.reduce((a, p) => a + p.account.margin.toNumber(), 0);
assert.equal(await bal(vault), sum + m1.houseLiquidity.toNumber() + m1.insuranceFund.toNumber(), "invariant");
await sendAndRecord("set_demo_price(150) reset", cluster, file, setPrice(150));
console.log("PASS: open -> refused while healthy -> price drop -> liquidated -> accounting + invariant");
