# 08 — Event-Driven Liquidator

Replaces the Reactive contract. Off-chain, untrusted, permissionless; the program re-checks everything.
Language: TypeScript first (shares the Anchor IDL with the UI/tests). Folder: `liquidator/`.

## Responsibilities

1. **Bootstrap:** `program.account.position.all()` (filtered by market) → in-memory book.
2. **Stay in sync:** `connection.onProgramAccountChange(programId, cb, 'confirmed', filters)`; add on create/update, remove when account is closed (lamports = 0 / null data).
3. **Wake on price:** `onAccountChange(priceFeed, …)` → decode price → evaluate book.
4. **Decide:** for each position compute distance to liquidation using the **same math** as `06` (port `math.rs` logic to TS, validated against Rust test vectors — export vectors as JSON from Rust tests and assert equal in TS).
5. **Act:** for positions past `liq_price × (1 ± buffer)` build `liquidate` tx and send.
6. **Record:** write timings to `evidence/liquidations.csv`.

## Early-trigger buffer (from the old RSC)

The old RSC fired 0.5% before the threshold so callback travel time didn't add exposure. Same idea, but note the difference:
on Solana an early `liquidate` **reverts with `NotLiquidatable`** if the price isn't actually past the line. That costs a tx fee
and shows as a failed tx. Options:
- `buffer = 0` for the demo (cleanest evidence, no failed txs). **Default.**
- `buffer > 0` + **simulate first** (`connection.simulateTransaction`) and only send if simulation succeeds. Adds ~1 RPC round trip but avoids failed txs. Optional.

## Work scheduling (replaces "bounded scan + rotating cursor")

The book is in memory, so scanning thousands of positions is cheap. Bounds still matter for sending:
- Sort by `distance_to_liq` ascending; send at most `MAX_INFLIGHT` (e.g. 5) liquidations per price tick.
- Track in-flight signatures; skip positions with a pending tx; retry with backoff on failure (blockhash expired, etc.).
- Never loop forever on a position that keeps reverting `NotLiquidatable`: back off for N seconds.

## Transaction construction

- `ComputeBudgetProgram.setComputeUnitLimit` (measure; start ~200k) + `setComputeUnitPrice` (priority fee; configurable).
- Fetch a fresh blockhash per attempt (`confirmed`); send with `skipPreflight: false` in demo (clear errors), `maxRetries` small.
- Accounts: `market`, `position`, `vault`, liquidator USDC ATA (create if missing, once at startup), Pyth price account, token program.
- Liquidator wallet: throwaway devnet keypair from `LIQUIDATOR_KEYPAIR` env (**never commit**).

## Latency measurement (reproducible, honest)

For each trail record:

| Field | Meaning |
|---|---|
| `price_tx_sig`, `price_slot` | the price update that crossed the line (for a controlled demo: see below) |
| `observed_ts`, `observed_slot` | when the liquidator saw it |
| `send_ts` | when the liquidator submitted the tx |
| `liq_sig`, `liq_slot`, `liq_block_time` | landed liquidation |
| `confirmed_ts` | when RPC reported `confirmed` |
| `outcome` | success / reverted + error |

Report: `slots(price → liquidation)`, wall-clock `observed → confirmed`, p50/p95/max over N≥20, and **say that wall-clock
includes RPC latency and the harness**. Do not claim a speed-up over other keepers unless we actually run a comparison
(stretch: run a naive 1s/5s polling liquidator on the same positions and report the delta — that comparison is the strongest possible evidence).

### Controlled demo problem

Real SOL price won't cross a 10x band during a demo. Options (pick one, label it clearly):
1. **High-leverage + tiny band:** open 10x; liq at −5% is still rare. Not reliable.
2. **Test-oracle mode on devnet:** deploy a *separate demo market* whose feed is an owner-controlled `PriceUpdateV2`-shaped
   account (like the old `DemoPriceFeed`). Label the market **"DEMO ORACLE — controlled price"** in UI + README. Use it to produce the N=20 trails.
3. **Replay/real mode:** run the liquidator on a **real market** (real Pyth) alongside, and show real liquidations of small test positions whenever volatility allows.
Best submission: **both**: a demo-oracle market for repeatable trails and the real-Pyth market for "this works on real prices".
(This needs a second `Market` account with a different `pyth_feed_id`/oracle account; the program stays unchanged. The oracle-owner check
must still pass: for the demo market, the "oracle" account must be owned by the program id the program expects — **VERIFY design**; simplest is a
`test-oracle` cargo feature that is enabled only for the demo-market build, and clearly labeled. Decide on Day 2.)

## Config (`liquidator/.env`, never committed)

```
RPC_URL=https://api.devnet.solana.com
WS_URL=wss://api.devnet.solana.com
PROGRAM_ID=...
MARKET=...
PRICE_FEED=...
LIQUIDATOR_KEYPAIR=/abs/path/throwaway.json
BUFFER_BPS=0
MAX_INFLIGHT=5
PRIORITY_FEE_MICROLAMPORTS=1000
```

## Upgrade path (only if time remains)

- **Yellowstone gRPC (Geyser)** for lower-latency account streams (needs a provider key: Helius/Triton/etc.). Keep the websocket path as the default so judges can run it with no keys.
- **Jito bundle / tip** for landing priority on mainnet.
- A **liquidation feed** endpoint (SSE) so the UI shows liquidations in real time without polling RPC.

## Failure modes to handle (and demo-hardening)

| Failure | Handling |
|---|---|
| WS disconnect | auto-reconnect + re-bootstrap the book |
| Duplicate liquidation (someone else won) | tx fails (account closed); remove from book, log as "lost race" |
| RPC rate limits on public devnet | use a free-tier private RPC; backoff |
| Price account stale | skip tick; log |
| Insufficient SOL for fees | alert at startup, airdrop on devnet |
