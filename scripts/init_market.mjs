// Initialize a market, fund house + insurance. Env: see lib.mjs, plus
//   MARKET_ID (default 0)  MINT (existing collateral mint; if unset a labelled TEST mint is created)
//   MAX_AGE (max_price_age_secs, default 60)  HOUSE_USDC (default 50000)  INSURANCE_USDC (default 5000)  MAX_OI_USDC (default 100000)
import { setup, anchor, spl, SystemProgram, USDC, SOL_USD_FEED_ID, marketPda, vaultPda, evidence } from "./lib.mjs";

const { cluster, payer, connection, program } = setup();
const id = Number(process.env.MARKET_ID ?? 0);
const market = marketPda(program.programId, id);
const vault = vaultPda(program.programId, market);
console.log(`cluster=${cluster} program=${program.programId.toBase58()} authority=${payer.publicKey.toBase58()}`);

let mint = process.env.MINT ? new anchor.web3.PublicKey(process.env.MINT) : null;
if (!mint) {
  mint = await spl.createMint(connection, payer, payer.publicKey, null, 6);
  console.log(`created TEST collateral mint (6 decimals, NOT real USDC): ${mint.toBase58()}`);
}
const ata = (await spl.getOrCreateAssociatedTokenAccount(connection, payer, mint, payer.publicKey)).address;
const houseUsdc = Number(process.env.HOUSE_USDC ?? 50_000), insUsdc = Number(process.env.INSURANCE_USDC ?? 5_000);
if (process.env.MINT === undefined) await spl.mintTo(connection, payer, mint, ata, payer, (houseUsdc + insUsdc + 1_000_000) * USDC);

if (!(await connection.getAccountInfo(market))) {
  const sig = await program.methods
    .initializeMarket({
      marketId: id,
      pythFeedId: Array.from(Buffer.from(process.env.FEED_ID ?? SOL_USD_FEED_ID, "hex")),
      maxLeverage: 10, maintenanceMarginBps: 500, liquidationFeeBps: 250,
      maxPriceAgeSecs: new anchor.BN(process.env.MAX_AGE ?? 60), maxConfBps: 100,
      maxOi: new anchor.BN(Number(process.env.MAX_OI_USDC ?? 100_000) * USDC),
    })
    .accountsPartial({ authority: payer.publicKey, collateralMint: mint, market, vault, tokenProgram: spl.TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId })
    .rpc();
  evidence(`init_${cluster}.csv`, { ts_iso: new Date().toISOString(), cluster, step: `initialize_market(${id})`, signature: sig, note: `mint=${mint.toBase58()}` });
  console.log(`initialize_market: ${sig}`);
} else console.log("market already exists, skipping initialize");

const accts = { authority: payer.publicKey, market, vault, authorityToken: ata, tokenProgram: spl.TOKEN_PROGRAM_ID };
const m = await program.account.market.fetch(market);
if (m.houseLiquidity.toNumber() === 0) console.log("fund_house:", await program.methods.fundHouse(new anchor.BN(houseUsdc * USDC)).accountsPartial(accts).rpc());
if (m.insuranceFund.toNumber() === 0) console.log("fund_insurance:", await program.methods.fundInsurance(new anchor.BN(insUsdc * USDC)).accountsPartial(accts).rpc());
console.log(JSON.stringify({ PROGRAM_ID: program.programId.toBase58(), MARKET: market.toBase58(), VAULT: vault.toBase58(), MINT: mint.toBase58() }, null, 2));
