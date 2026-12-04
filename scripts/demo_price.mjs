// DEMO ORACLE build only (IDL=target/idl/tripwire_demo.json): create the controlled price account and/or set its price.
// Env: PRICE_USD (e.g. 150 or 142.49), CONF_USD (default 0.05), FEED_ID (default SOL/USD id)
import { setup, anchor, SystemProgram, SOL_USD_FEED_ID, pda, evidence } from "./lib.mjs";

const { cluster, payer, connection, program } = setup();
const demoPrice = pda(program.programId, [Buffer.from("demo_price")]);
if (!(await connection.getAccountInfo(demoPrice))) {
  const sig = await program.methods.initDemoPrice(Array.from(Buffer.from(process.env.FEED_ID ?? SOL_USD_FEED_ID, "hex")))
    .accountsPartial({ authority: payer.publicKey, demoPrice, systemProgram: SystemProgram.programId }).rpc();
  console.log("init_demo_price:", sig);
}
if (process.env.PRICE_USD) {
  const e6 = (usd) => new anchor.BN(Math.round(Number(usd) * 1e6));
  const sig = await program.methods.setDemoPrice(e6(process.env.PRICE_USD), e6(process.env.CONF_USD ?? 0.05))
    .accountsPartial({ authority: payer.publicKey, demoPrice }).rpc();
  evidence(`demo_price_${cluster}.csv`, { ts_iso: new Date().toISOString(), cluster, step: `set_demo_price(${process.env.PRICE_USD})`, signature: sig });
  console.log(`set_demo_price(${process.env.PRICE_USD}):`, sig);
}
console.log("DEMO_PRICE_ACCOUNT=" + demoPrice.toBase58());
