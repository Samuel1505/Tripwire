// Layer-2 integration tests (docs/10). Oracle = Pyth PriceUpdateV2-shaped fixtures owned by the real receiver
// program id (see scripts/gen_price_fixtures.mjs). Prices are TEST DATA. Run with `yarn test`.
import * as anchor from "@anchor-lang/core";
import { BN, Program } from "@anchor-lang/core";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import { createMint, getAccount, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { assert } from "chai";
import { readFileSync } from "fs";
import { Tripwire } from "../target/types/tripwire";

const fixtures = JSON.parse(readFileSync(__dirname + "/fixtures/index.json", "utf8"));
const USDC = 1_000_000;
const FEED_ID = Array.from(Buffer.from(fixtures.feed_id, "hex"));
const px = (name: string) => new PublicKey((fixtures.accounts as any)[name].address);

describe("tripwire", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.tripwire as Program<Tripwire>;
  const conn = provider.connection;
  const authority = (provider.wallet as anchor.Wallet).payer;

  let mint: PublicKey;
  let authorityToken: PublicKey;

  const marketPda = (id: number) =>
    PublicKey.findProgramAddressSync([Buffer.from("market"), Buffer.from([id])], program.programId)[0];
  const vaultPda = (market: PublicKey) =>
    PublicKey.findProgramAddressSync([Buffer.from("vault"), market.toBuffer()], program.programId)[0];
  const positionPda = (market: PublicKey, trader: PublicKey) =>
    PublicKey.findProgramAddressSync([Buffer.from("position"), market.toBuffer(), trader.toBuffer()], program.programId)[0];

  const baseParams = (id: number, over: Record<string, any> = {}) => ({
    marketId: id,
    pythFeedId: FEED_ID,
    maxLeverage: 10,
    maintenanceMarginBps: 500,
    liquidationFeeBps: 250,
    maxPriceAgeSecs: new BN(3600), // fixtures carry a fixed publish_time; operational value is 60 (docs/07)
    maxConfBps: 100,
    maxOi: new BN(1_000_000 * USDC),
    ...over,
  });

  async function initMarket(id: number, over: Record<string, any> = {}, m: PublicKey = mint) {
    const market = marketPda(id);
    await program.methods
      .initializeMarket(baseParams(id, over))
      .accountsPartial({
        authority: authority.publicKey,
        collateralMint: m,
        market,
        vault: vaultPda(market),
        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    return market;
  }

  async function fund(kind: "house" | "insurance", id: number, amount: number, signer: Keypair = authority, tokenAcct?: PublicKey) {
    const market = marketPda(id);
    const accounts = {
      authority: signer.publicKey,
      market,
      vault: vaultPda(market),
      authorityToken: tokenAcct ?? authorityToken,
      tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
    };
    const m = kind === "house" ? program.methods.fundHouse(new BN(amount)) : program.methods.fundInsurance(new BN(amount));
    const b = m.accountsPartial(accounts);
    return signer === authority ? b.rpc() : b.signers([signer]).rpc();
  }

  type Trader = { kp: Keypair; token: PublicKey };
  async function newTrader(usdc = 10_000): Promise<Trader> {
    const kp = Keypair.generate();
    const sig = await conn.requestAirdrop(kp.publicKey, 5 * LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig, "confirmed");
    const ata = await getOrCreateAssociatedTokenAccount(conn, authority, mint, kp.publicKey);
    if (usdc > 0) await mintTo(conn, authority, mint, ata.address, authority, usdc * USDC);
    return { kp, token: ata.address };
  }

  const open = (t: Trader, id: number, isLong: boolean, marginUsdc: number, lev: number, price: string, over: any = {}) => {
    const market = marketPda(id);
    return program.methods
      .openPosition(isLong, new BN(Math.round(marginUsdc * USDC)), lev)
      .accountsPartial({
        trader: t.kp.publicKey,
        market,
        vault: vaultPda(market),
        position: positionPda(market, t.kp.publicKey),
        traderToken: t.token,
        priceUpdate: px(price),
        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
        ...over,
      })
      .signers([t.kp])
      .rpc();
  };

  const close = (t: Trader, id: number, price: string, over: any = {}, signer: Keypair = t.kp) => {
    const market = marketPda(id);
    return program.methods
      .closePosition()
      .accountsPartial({
        trader: signer.publicKey,
        market,
        vault: vaultPda(market),
        position: positionPda(market, t.kp.publicKey),
        traderToken: t.token,
        priceUpdate: px(price),
        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
        ...over,
      })
      .signers([signer])
      .rpc();
  };

  const liquidate = (t: Trader, id: number, price: string, liq: Trader, over: any = {}) => {
    const market = marketPda(id);
    return program.methods
      .liquidate()
      .accountsPartial({
        liquidator: liq.kp.publicKey,
        market,
        vault: vaultPda(market),
        position: positionPda(market, t.kp.publicKey),
        liquidatorToken: liq.token,
        priceUpdate: px(price),
        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
        ...over,
      })
      .signers([liq.kp])
      .rpc();
  };

  const bal = async (a: PublicKey) => Number((await getAccount(conn, a)).amount);
  const num = (b: any) => Number(b.toString());

  /** Error assertion: matches Anchor error code name, or a substring of the message/logs. */
  async function expectErr(p: Promise<any>, needle: string) {
    try {
      await p;
    } catch (e: any) {
      const hay = [e?.error?.errorCode?.code, e?.message, ...(e?.logs ?? []), String(e)].filter(Boolean).join("\n");
      assert.include(hay, needle, `expected "${needle}" but got: ${hay.slice(0, 400)}`);
      return;
    }
    assert.fail(`expected failure containing "${needle}" but the call succeeded`);
  }

  /** vault == Σ position margins + house + insurance, for every market (docs/05 accounting invariant). */
  async function assertInvariant(ids: number[]) {
    const positions = await program.account.position.all();
    for (const id of ids) {
      const mk = marketPda(id);
      let m;
      try {
        m = await program.account.market.fetch(mk);
      } catch {
        continue; // market not created in this run
      }
      const sum = positions.filter((p) => p.account.market.equals(mk)).reduce((a, p) => a + num(p.account.margin), 0);
      const vault = await bal(vaultPda(mk));
      assert.equal(vault, sum + num(m.houseLiquidity) + num(m.insuranceFund), `invariant broken on market ${id}`);
      assert.equal(
        num(m.longOi) + num(m.shortOi),
        positions.filter((p) => p.account.market.equals(mk)).reduce((a, p) => a + num(p.account.size), 0),
        `OI out of sync on market ${id}`,
      );
    }
  }

  // markets: 0 main | 1 small OI cap | 2 thin house | 9 spare for param-validation failures
  before(async () => {
    const bal0 = await conn.getBalance(authority.publicKey);
    if (bal0 < 20 * LAMPORTS_PER_SOL) {
      await conn.confirmTransaction(await conn.requestAirdrop(authority.publicKey, 100 * LAMPORTS_PER_SOL), "confirmed");
    }
    mint = await createMint(conn, authority, authority.publicKey, null, 6); // labelled TEST mint, not real USDC
    authorityToken = (await getOrCreateAssociatedTokenAccount(conn, authority, mint, authority.publicKey)).address;
    await mintTo(conn, authority, mint, authorityToken, authority, 10_000_000 * USDC);
  });

  afterEach(async () => {
    await assertInvariant([0, 1, 2]);
  });

  // ---------------------------------------------------------------- initialize_market
  describe("initialize_market / fund / pause", () => {
    it("initializes market 0 with the requested params", async () => {
      const market = await initMarket(0);
      const m = await program.account.market.fetch(market);
      assert.isTrue(m.authority.equals(authority.publicKey));
      assert.equal(m.maxLeverage, 10);
      assert.equal(m.maintenanceMarginBps, 500);
      assert.equal(m.liquidationFeeBps, 250);
      assert.equal(num(m.maxPriceAgeSecs), 3600);
      assert.isTrue(m.vault.equals(vaultPda(market)));
      assert.isTrue(m.collateralMint.equals(mint));
      assert.deepEqual(Array.from(m.pythFeedId), FEED_ID);
      assert.equal(num(m.houseLiquidity), 0);
      assert.isFalse(m.paused);
      const v = await getAccount(conn, vaultPda(market));
      assert.isTrue(v.owner.equals(market), "market PDA must own the vault");
    });

    it("rejects out-of-range params", async () => {
      await expectErr(initMarket(9, { maxLeverage: 11 }), "InvalidParams");
      await expectErr(initMarket(9, { maxLeverage: 0 }), "InvalidParams");
      // maintenance * leverage must be < 10_000 bps: 1000 * 10 = 10_000 -> positions would open liquidatable
      await expectErr(initMarket(9, { maintenanceMarginBps: 1000 }), "InvalidParams");
      await expectErr(initMarket(9, { maintenanceMarginBps: 0 }), "InvalidParams");
      await expectErr(initMarket(9, { liquidationFeeBps: 2501 }), "InvalidParams");
      await expectErr(initMarket(9, { maxPriceAgeSecs: new BN(0) }), "InvalidParams");
      await expectErr(initMarket(9, { maxPriceAgeSecs: new BN(3601) }), "InvalidParams");
      await expectErr(initMarket(9, { maxConfBps: 10_001 }), "InvalidParams");
      await expectErr(initMarket(9, { maxOi: new BN(0) }), "InvalidParams");
    });

    it("rejects a collateral mint that is not 6 decimals", async () => {
      const bad = await createMint(conn, authority, authority.publicKey, null, 9);
      await expectErr(initMarket(9, {}, bad), "InvalidMint");
    });

    it("cannot initialize the same market id twice", async () => {
      await expectErr(initMarket(0), "already in use");
    });

    it("initializes the other test markets", async () => {
      await initMarket(1, { maxOi: new BN(1_000 * USDC) });
      await initMarket(2);
    });

    it("authority funds house + insurance; accounting follows the vault", async () => {
      await fund("house", 0, 100_000 * USDC);
      await fund("insurance", 0, 5_000 * USDC);
      await fund("house", 1, 100_000 * USDC);
      const m = await program.account.market.fetch(marketPda(0));
      assert.equal(num(m.houseLiquidity), 100_000 * USDC);
      assert.equal(num(m.insuranceFund), 5_000 * USDC);
      assert.equal(await bal(vaultPda(marketPda(0))), 105_000 * USDC);
    });

    it("only the authority can fund", async () => {
      const t = await newTrader(100);
      await expectErr(fund("house", 0, 10 * USDC, t.kp, t.token), "Unauthorized");
      await expectErr(fund("insurance", 0, 10 * USDC, t.kp, t.token), "Unauthorized");
    });

    it("rejects zero amount, wrong mint account and a foreign vault", async () => {
      await expectErr(fund("house", 0, 0), "InvalidParams");
      const otherMint = await createMint(conn, authority, authority.publicKey, null, 6);
      const other = await getOrCreateAssociatedTokenAccount(conn, authority, otherMint, authority.publicKey);
      await mintTo(conn, authority, otherMint, other.address, authority, 100 * USDC);
      await expectErr(fund("house", 0, 10 * USDC, authority, other.address), "InvalidMint");
      // market 0 with market 1's vault
      await expectErr(
        program.methods
          .fundHouse(new BN(USDC))
          .accountsPartial({
            authority: authority.publicKey,
            market: marketPda(0),
            vault: vaultPda(marketPda(1)),
            authorityToken,
            tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
          })
          .rpc(),
        "InvalidVault",
      );
    });

    it("only the authority can pause; pause blocks open but not close", async () => {
      const t = await newTrader(1_000);
      const stranger = await newTrader(0);
      await expectErr(
        program.methods.setPaused(true).accountsPartial({ authority: stranger.kp.publicKey, market: marketPda(0) }).signers([stranger.kp]).rpc(),
        "Unauthorized",
      );
      await open(t, 0, true, 100, 5, "sol_150"); // opened before the pause
      await program.methods.setPaused(true).accountsPartial({ authority: authority.publicKey, market: marketPda(0) }).rpc();
      try {
        const t2 = await newTrader(1_000);
        await expectErr(open(t2, 0, true, 100, 5, "sol_150"), "MarketPaused");
        await close(t, 0, "sol_150"); // close still works while paused
        assert.isNull(await conn.getAccountInfo(positionPda(marketPda(0), t.kp.publicKey)));
      } finally {
        await program.methods.setPaused(false).accountsPartial({ authority: authority.publicKey, market: marketPda(0) }).rpc();
      }
    });
  });

  // ---------------------------------------------------------------- open_position
  describe("open_position", () => {
    it("long 5x: position fields, vault +margin, OI updated", async () => {
      const t = await newTrader();
      const mk = marketPda(0);
      const before = await program.account.market.fetch(mk);
      const vaultBefore = await bal(vaultPda(mk));
      await open(t, 0, true, 100, 5, "sol_150");
      const p = await program.account.position.fetch(positionPda(mk, t.kp.publicKey));
      assert.isTrue(p.isLong);
      assert.equal(num(p.margin), 100 * USDC);
      assert.equal(num(p.size), 500 * USDC);
      assert.equal(p.leverage, 5);
      assert.equal(num(p.entryPriceE6), 150_000_000);
      assert.equal(num(p.liqPriceE6), 127_500_000); // -15%
      assert.isTrue(p.trader.equals(t.kp.publicKey));
      assert.equal(await bal(vaultPda(mk)), vaultBefore + 100 * USDC);
      assert.equal(await bal(t.token), 9_900 * USDC);
      const after = await program.account.market.fetch(mk);
      assert.equal(num(after.longOi) - num(before.longOi), 500 * USDC);
      assert.equal(num(after.shortOi), num(before.shortOi));
      assert.equal(num(after.houseLiquidity), num(before.houseLiquidity)); // margin sits in the position, not the house
      await close(t, 0, "sol_150");
    });

    it("short 10x: liq price +5%, short OI updated", async () => {
      const t = await newTrader();
      const mk = marketPda(0);
      await open(t, 0, false, 100, 10, "sol_150");
      const p = await program.account.position.fetch(positionPda(mk, t.kp.publicKey));
      assert.isFalse(p.isLong);
      assert.equal(num(p.size), 1000 * USDC);
      assert.equal(num(p.liqPriceE6), 157_500_000);
      assert.equal(num((await program.account.market.fetch(mk)).shortOi), 1000 * USDC);
      await close(t, 0, "sol_150");
    });

    it("rejects leverage 0 and above max", async () => {
      const t = await newTrader();
      await expectErr(open(t, 0, true, 100, 0, "sol_150"), "InvalidLeverage");
      await expectErr(open(t, 0, true, 100, 11, "sol_150"), "InvalidLeverage");
    });

    it("rejects margin below the 10 USDC minimum (and accepts exactly 10)", async () => {
      const t = await newTrader();
      await expectErr(open(t, 0, true, 9.999999, 2, "sol_150"), "MarginTooSmall");
      await open(t, 0, true, 10, 2, "sol_150");
      await close(t, 0, "sol_150");
    });

    it("rejects a second open by the same trader", async () => {
      const t = await newTrader();
      await open(t, 0, true, 50, 2, "sol_150");
      await expectErr(open(t, 0, false, 50, 2, "sol_150"), "already in use");
      await close(t, 0, "sol_150");
    });

    it("enforces the open-interest cap (market 1: 1,000 USDC)", async () => {
      const a = await newTrader();
      const b = await newTrader();
      await open(a, 1, true, 100, 10, "sol_150"); // 1000 = cap exactly
      await expectErr(open(b, 1, false, 10, 2, "sol_150"), "ExceedsOpenInterestCap"); // +20 would pass the cap
      await close(a, 1, "sol_150");
      await open(b, 1, false, 10, 2, "sol_150"); // room again after close
      await close(b, 1, "sol_150");
    });

    it("rejects when the house cannot cover the position (market 2, house empty)", async () => {
      const t = await newTrader();
      await expectErr(open(t, 2, true, 10, 1, "sol_150"), "InsufficientHouseLiquidity");
    });

    it("rejects stale, future-dated, wide-confidence, wrong-feed and partially-verified prices", async () => {
      const t = await newTrader();
      await expectErr(open(t, 0, true, 100, 5, "stale_150"), "StalePrice");
      await expectErr(open(t, 0, true, 100, 5, "future_150"), "StalePrice");
      await expectErr(open(t, 0, true, 100, 5, "wide_conf_150"), "PriceConfidenceTooWide");
      await expectErr(open(t, 0, true, 100, 5, "wrong_feed_150"), "InvalidPriceFeed");
      await expectErr(open(t, 0, true, 100, 5, "partial_150"), "InvalidPriceFeed");
    });

    it("rejects a non-Pyth account in the oracle slot (typed owner check)", async () => {
      const t = await newTrader();
      // the market account itself is owned by this program, not the Pyth receiver
      await expectErr(open(t, 0, true, 100, 5, "sol_150", { priceUpdate: marketPda(0) }), "AccountOwnedByWrongProgram");
      // a plain wallet is owned by the system program
      await expectErr(open(t, 0, true, 100, 5, "sol_150", { priceUpdate: authority.publicKey }), "AccountOwnedByWrongProgram");
    });

    it("rejects wrong vault, wrong mint account and wrong token program", async () => {
      const t = await newTrader();
      await expectErr(open(t, 0, true, 100, 5, "sol_150", { vault: vaultPda(marketPda(1)) }), "InvalidVault");
      const otherMint = await createMint(conn, authority, authority.publicKey, null, 6);
      const other = await getOrCreateAssociatedTokenAccount(conn, authority, otherMint, t.kp.publicKey);
      await expectErr(open(t, 0, true, 100, 5, "sol_150", { traderToken: other.address }), "InvalidMint");
      await expectErr(open(t, 0, true, 100, 5, "sol_150", { tokenProgram: SystemProgram.programId }), "InvalidProgramId");
    });

    it("fails (no state change) when the trader has too little USDC", async () => {
      const t = await newTrader(50);
      const mk = marketPda(0);
      const before = await program.account.market.fetch(mk);
      await expectErr(open(t, 0, true, 100, 5, "sol_150"), "insufficient funds");
      assert.isNull(await conn.getAccountInfo(positionPda(mk, t.kp.publicKey)));
      const after = await program.account.market.fetch(mk);
      assert.equal(num(after.longOi), num(before.longOi));
    });
  });

  // ---------------------------------------------------------------- close_position
  describe("close_position", () => {
    async function openClose(isLong: boolean, margin: number, lev: number, entry: string, exit: string, id = 0) {
      const t = await newTrader();
      const mk = marketPda(id);
      await open(t, id, isLong, margin, lev, entry);
      const h0 = num((await program.account.market.fetch(mk)).houseLiquidity);
      const vault0 = await bal(vaultPda(mk));
      const wallet0 = await bal(t.token);
      await close(t, id, exit);
      const m = await program.account.market.fetch(mk);
      const payout = (await bal(t.token)) - wallet0;
      assert.equal(await bal(vaultPda(mk)), vault0 - payout, "vault decreases by exactly the payout");
      assert.equal(num(m.houseLiquidity), h0 + margin * USDC - payout, "house takes loss / pays profit");
      assert.isNull(await conn.getAccountInfo(positionPda(mk, t.kp.publicKey)), "position account closed");
      return { payout, t };
    }

    it("long profit (docs/06 ex.4): 5x, 150 -> 165 pays 150 USDC", async () => {
      const { payout } = await openClose(true, 100, 5, "sol_150", "sol_165");
      assert.equal(payout, 150 * USDC);
    });

    it("long loss: 10x, 150 -> 140 floors the PnL against the trader", async () => {
      // pnl = 1000 * -10 / 150 = -66.666666.. -> -66_666_667 ; payout = 100_000_000 - 66_666_667
      const { payout } = await openClose(true, 100, 10, "sol_150", "sol_140");
      assert.equal(payout, 33_333_333);
    });

    it("long bad-debt-size loss: 10x, 150 -> 130 pays 0 (margin fully lost, no negative payout)", async () => {
      const { payout } = await openClose(true, 100, 10, "sol_150", "sol_130");
      assert.equal(payout, 0);
    });

    it("short profit: 5x, 150 -> 130", async () => {
      // short gains when price falls: pnl = 500 * 20 / 150 = 66.666666.. -> floor 66_666_666
      const { payout } = await openClose(false, 100, 5, "sol_150", "sol_130");
      assert.equal(payout, 100 * USDC + 66_666_666);
    });

    it("flat close returns the margin exactly", async () => {
      const { payout } = await openClose(true, 100, 3, "sol_150", "sol_150");
      assert.equal(payout, 100 * USDC);
    });

    it("rent for the position account returns to the trader", async () => {
      const t = await newTrader();
      await open(t, 0, true, 100, 2, "sol_150");
      const rentLamports = (await conn.getAccountInfo(positionPda(marketPda(0), t.kp.publicKey)))!.lamports;
      const before = await conn.getBalance(t.kp.publicKey);
      await close(t, 0, "sol_150");
      const after = await conn.getBalance(t.kp.publicKey);
      // fee is 5000 lamports per signature; the rent comes back
      assert.isAtLeast(after - before, rentLamports - 10_000);
    });

    it("cannot close another trader's position", async () => {
      const victim = await newTrader();
      const attacker = await newTrader();
      await open(victim, 0, true, 100, 5, "sol_165"); // would be at a loss at 150, attacker cannot force it
      // attacker signs, but points at the victim's position and token account
      await expectErr(close(victim, 0, "sol_150", {}, attacker.kp), "ConstraintSeeds");
      await expectErr(close(victim, 0, "sol_150", { trader: attacker.kp.publicKey, traderToken: attacker.token }, attacker.kp), "ConstraintSeeds");
      assert.isNotNull(await conn.getAccountInfo(positionPda(marketPda(0), victim.kp.publicKey)));
      await close(victim, 0, "sol_165");
    });

    it("rejects stale / wrong-feed / non-Pyth prices on close", async () => {
      const t = await newTrader();
      await open(t, 0, true, 100, 5, "sol_150");
      await expectErr(close(t, 0, "stale_150"), "StalePrice");
      await expectErr(close(t, 0, "wrong_feed_150"), "InvalidPriceFeed");
      await expectErr(close(t, 0, "sol_150", { priceUpdate: vaultPda(marketPda(0)) }), "AccountOwnedByWrongProgram");
      await close(t, 0, "sol_150");
    });

    it("closing twice fails (account is gone)", async () => {
      const t = await newTrader();
      await open(t, 0, true, 100, 5, "sol_150");
      await close(t, 0, "sol_150");
      await expectErr(close(t, 0, "sol_150"), "AccountNotInitialized");
    });

    it("a trader can reopen after closing", async () => {
      const t = await newTrader();
      await open(t, 0, true, 100, 5, "sol_150");
      await close(t, 0, "sol_150");
      await open(t, 0, false, 100, 5, "sol_150");
      await close(t, 0, "sol_150");
    });

    it("payout is capped at margin + house liquidity (market 2, thin house)", async () => {
      // house = 20 USDC. 1x long on 10 USDC (size 10 needs house >= 20). Price 100 -> 350 is +250%, wanted payout 35 USDC.
      await fund("house", 2, 20 * USDC);
      const t = await newTrader();
      await open(t, 2, true, 10, 1, "sol_100");
      const w0 = await bal(t.token);
      await close(t, 2, "sol_350");
      const payout = (await bal(t.token)) - w0;
      assert.equal(payout, 30 * USDC, "capped at margin (10) + house (20), not the 35 the PnL implies");
      const m = await program.account.market.fetch(marketPda(2));
      assert.equal(num(m.houseLiquidity), 0);
    });
  });

  // ---------------------------------------------------------------- liquidate
  describe("liquidate", () => {
    const snap = async (id: number, t: Trader) => {
      const mk = marketPda(id);
      const m = await program.account.market.fetch(mk);
      const pos = await conn.getAccountInfo(positionPda(mk, t.kp.publicKey));
      return {
        house: num(m.houseLiquidity), ins: num(m.insuranceFund), longOi: num(m.longOi), shortOi: num(m.shortOi),
        vault: await bal(vaultPda(mk)), posLamports: pos?.lamports ?? 0,
      };
    };

    it("healthy position => NotLiquidatable and NO state change", async () => {
      const t = await newTrader();
      const liq = await newTrader(0);
      await open(t, 0, true, 100, 10, "sol_150");
      const before = await snap(0, t);
      await expectErr(liquidate(t, 0, "sol_150", liq), "NotLiquidatable");
      await expectErr(liquidate(t, 0, "sol_165", liq), "NotLiquidatable"); // in profit
      assert.deepEqual(await snap(0, t), before);
      assert.equal(await bal(liq.token), 0);
      await close(t, 0, "sol_150");
    });

    it("boundary (docs/06 ex.1): long 10x at exactly 142.50 is healthy; 142.49 is liquidatable", async () => {
      const t = await newTrader();
      const liq = await newTrader(0);
      await open(t, 0, true, 100, 10, "sol_150");
      await expectErr(liquidate(t, 0, "sol_142_5", liq), "NotLiquidatable"); // eff == maintenance => healthy
      const before = await snap(0, t);
      await liquidate(t, 0, "sol_142_49", liq);
      const after = await snap(0, t);
      // pnl = floor(1000 * -7.51 / 150) = -50_066_667 ; eff = 49_933_333 ; fee = 25 USDC ; rest to insurance
      assert.equal(await bal(liq.token), 25 * USDC, "fee to the liquidator");
      assert.equal(after.ins - before.ins, 49_933_333 - 25 * USDC, "remainder to the insurance fund");
      assert.equal(after.house - before.house, 100 * USDC - 49_933_333, "house keeps the trader's loss");
      assert.equal(before.vault - after.vault, 25 * USDC, "only the fee leaves the vault");
      assert.equal(before.longOi - after.longOi, 1000 * USDC);
      assert.isNull(await conn.getAccountInfo(positionPda(marketPda(0), t.kp.publicKey)));
    });

    it("short 5x liquidates when price rises past the line (entry 200: 230 healthy, 231 not)", async () => {
      const t = await newTrader();
      const liq = await newTrader(0);
      await open(t, 0, false, 100, 5, "sol_200");
      await expectErr(liquidate(t, 0, "sol_230", liq), "NotLiquidatable");
      const before = await snap(0, t);
      await liquidate(t, 0, "sol_231", liq);
      const after = await snap(0, t);
      assert.equal(before.shortOi - after.shortOi, 500 * USDC);
      assert.equal(await bal(liq.token), 12_500_000, "fee = 2.5% of 500 USDC");
    });

    it("bad debt, insurance can cover it (market 0): house made whole from insurance", async () => {
      const t = await newTrader();
      const liq = await newTrader(0);
      await open(t, 0, true, 100, 10, "sol_150");
      const before = await snap(0, t);
      await liquidate(t, 0, "sol_130", liq);
      const after = await snap(0, t);
      // pnl = floor(1000 * -20/150) = -133_333_334 ; eff = -33_333_334 => fee 0, bad debt 33_333_334
      assert.equal(await bal(liq.token), 0, "no fee when nothing is left");
      assert.equal(before.ins - after.ins, 33_333_334, "insurance pays the shortfall");
      assert.equal(after.house - before.house, 100 * USDC + 33_333_334, "house: margin + insurance cover");
      assert.equal(before.vault, after.vault, "no tokens leave the vault");
    });

    it("bad debt beyond the insurance fund (market 1, insurance empty): uncovered, never goes negative", async () => {
      const t = await newTrader();
      const liq = await newTrader(0);
      await open(t, 1, true, 100, 10, "sol_150");
      const before = await snap(1, t);
      assert.equal(before.ins, 0);
      await liquidate(t, 1, "sol_120", liq);
      const after = await snap(1, t);
      assert.equal(after.ins, 0);
      assert.equal(after.house - before.house, 100 * USDC, "house only receives the margin that exists");
    });

    it("anyone can liquidate; the trader has no way to block it", async () => {
      const t = await newTrader();
      const random = await newTrader(0);
      await open(t, 0, true, 100, 10, "sol_150");
      await liquidate(t, 0, "sol_142_49", random); // third party, trader never signs
    });

    it("works while the market is paused", async () => {
      const t = await newTrader();
      const liq = await newTrader(0);
      await open(t, 0, true, 100, 10, "sol_150");
      await program.methods.setPaused(true).accountsPartial({ authority: authority.publicKey, market: marketPda(0) }).rpc();
      try {
        await liquidate(t, 0, "sol_142_49", liq);
      } finally {
        await program.methods.setPaused(false).accountsPartial({ authority: authority.publicKey, market: marketPda(0) }).rpc();
      }
    });

    it("rejects stale / unconfident / wrong-feed / non-Pyth prices", async () => {
      const t = await newTrader();
      const liq = await newTrader(0);
      await open(t, 0, true, 100, 10, "sol_150");
      await expectErr(liquidate(t, 0, "stale_150", liq), "StalePrice");
      await expectErr(liquidate(t, 0, "wide_conf_150", liq), "PriceConfidenceTooWide");
      await expectErr(liquidate(t, 0, "wrong_feed_150", liq), "InvalidPriceFeed");
      await expectErr(liquidate(t, 0, "sol_142_49", liq, { priceUpdate: marketPda(0) }), "AccountOwnedByWrongProgram");
      await close(t, 0, "sol_150");
    });

    it("second liquidation of the same position fails (account closed)", async () => {
      const t = await newTrader();
      const liq = await newTrader(0);
      await open(t, 0, true, 100, 10, "sol_150");
      await liquidate(t, 0, "sol_142_49", liq);
      await expectErr(liquidate(t, 0, "sol_142_49", liq), "AccountNotInitialized");
    });

    it("rent of the closed position goes to the liquidator", async () => {
      const t = await newTrader();
      const liq = await newTrader(0);
      await open(t, 0, true, 100, 10, "sol_150");
      const rent = (await conn.getAccountInfo(positionPda(marketPda(0), t.kp.publicKey)))!.lamports;
      const before = await conn.getBalance(liq.kp.publicKey);
      await liquidate(t, 0, "sol_142_49", liq);
      assert.isAtLeast((await conn.getBalance(liq.kp.publicKey)) - before, rent - 10_000);
    });

    it("rejects a wrong-mint liquidator token account and a foreign vault", async () => {
      const t = await newTrader();
      const liq = await newTrader(0);
      await open(t, 0, true, 100, 10, "sol_150");
      const otherMint = await createMint(conn, authority, authority.publicKey, null, 6);
      const other = await getOrCreateAssociatedTokenAccount(conn, authority, otherMint, liq.kp.publicKey);
      await expectErr(liquidate(t, 0, "sol_142_49", liq, { liquidatorToken: other.address }), "InvalidMint");
      await expectErr(liquidate(t, 0, "sol_142_49", liq, { vault: vaultPda(marketPda(1)) }), "InvalidVault");
      // a liquidator cannot redirect the fee to someone else's token account
      await expectErr(liquidate(t, 0, "sol_142_49", liq, { liquidatorToken: t.token }), "Unauthorized");
      await close(t, 0, "sol_150");
    });

    it("fee is capped by the remaining margin (10x long, 150 -> 136 leaves 6.67 USDC < the 25 USDC nominal fee)", async () => {
      const t = await newTrader();
      const liq = await newTrader(0);
      await open(t, 0, true, 100, 10, "sol_150");
      const before = await snap(0, t);
      await liquidate(t, 0, "sol_136", liq);
      const after = await snap(0, t);
      // pnl = floor(1000e6 * -14 / 150) = -93_333_334 ; eff = 6_666_666 ; fee = min(25e6, eff) = eff
      assert.equal(await bal(liq.token), 6_666_666);
      assert.equal(after.ins, before.ins, "nothing left for insurance, and no bad debt to cover");
      assert.equal(after.house - before.house, 100 * USDC - 6_666_666);
    });
  });

  // ---------------------------------------------------------------- randomized invariant sequence
  describe("accounting invariant under random open/close sequences", () => {
    it("holds after every one of 60 seeded random open/close/liquidate actions", async function () {
      this.timeout(600_000);
      let seed = 0xc0ffee;
      const rnd = () => {
        seed ^= seed << 13; seed >>>= 0;
        seed ^= seed >>> 17;
        seed ^= seed << 5; seed >>>= 0;
        return seed / 2 ** 32;
      };
      const prices = ["sol_100", "sol_130", "sol_140", "sol_150", "sol_165", "sol_170", "sol_200"];
      const traders = await Promise.all([0, 1, 2, 3, 4].map(() => newTrader(5_000)));
      const live = new Set<number>();
      for (let i = 0; i < 60; i++) {
        const ti = Math.floor(rnd() * traders.length);
        const price = prices[Math.floor(rnd() * prices.length)];
        if (live.has(ti)) {
          let liquidated = false;
          if (rnd() < 0.5) {
            try {
              await liquidate(traders[ti], 0, price, traders[(ti + 1) % traders.length]);
              liquidated = true;
            } catch (e: any) {
              assert.include(String(e) + (e?.logs ?? []).join("\n"), "NotLiquidatable");
            }
          }
          if (!liquidated) await close(traders[ti], 0, price);
          live.delete(ti);
        } else {
          const lev = 1 + Math.floor(rnd() * 10);
          const margin = 10 + Math.floor(rnd() * 200);
          await open(traders[ti], 0, rnd() < 0.5, margin, lev, price);
          live.add(ti);
        }
        await assertInvariant([0, 1, 2]);
      }
      for (const ti of live) await close(traders[ti], 0, "sol_150");
    });
  });
});
