# Tripwire — know your tripwire

**Isolated-margin SOL-USD perpetuals on Solana where every position shows its informational liquidation threshold, and anyone can run the liquidator.**
Built with Anchor, priced by Pyth, on **devnet with a test token** (no real funds). Hackathon entry: Solana "Perps and Prediction Markets".

| | |
|---|---|
| Live app | https://tripwire-perps.vercel.app (devnet; connect a wallet set to Devnet, then use "Get test funds") |
| Video | Not yet recorded in this implementation pass; final recording instructions are in `TRIPWIRE_HACKATHON_RELEASE_REPORT.md` |
| Network | Solana **devnet** only. Collateral is a **test mint**, not real USDC. The program is **unaudited**. |
| Main program (real Pyth) | `4KRx8xUTZNBnbtR5KFn8hm36XBHBeYpLqvjSwiUjtcoA` |
| Demo-oracle program | `HUUnSG7f7LQXiUthuYP3r25E3jvyLHRczR7mNciAoY5s` |

## The problem and the user

Leveraged traders are liquidated by systems they cannot see: the price that kills a position is rarely shown up front, and the party
that triggers it is a black box. Tripwire is for a trader who wants leverage with the line drawn in advance, and for a keeper who wants
to earn the liquidation fee without being trusted.

## The loop

```mermaid
sequenceDiagram
  participant T as Trader (UI)
  participant P as Tripwire program
  participant O as Pyth price account
  participant L as Liquidator (untrusted)
  T->>P: open_position(side, margin, leverage)
  P->>O: read price (freshness + confidence checked)
  P-->>T: position, with its liquidation price stored
  Note over O,L: price moves, the price account changes
  O-->>L: account update over WebSocket
  L->>P: liquidate(position)
  P->>O: re-read price on-chain
  alt position below maintenance margin
    P-->>L: fee to liquidator, remainder to insurance, position closed
  else position is healthy
    P-->>L: revert NotLiquidatable (no state change)
  end
```

**The program is the authority.** The liquidator only submits a transaction. `liquidate` re-reads the oracle itself and reverts if the
position is healthy, so a buggy or malicious bot cannot hurt a trader. This is covered by tests (table below).

## What was built during the hackathon

Everything in this repository was written during the hackathon window (first commit 2026-12-03; see `git log`).

| Component | Where | What |
|---|---|---|
| Anchor program | `programs/tripwire` | `initialize_market`, `fund_house`, `fund_insurance`, `set_paused`, `open_position`, `close_position`, `liquidate` |
| Margin math | `programs/tripwire/src/math.rs` | Integer-only (i128/u128, checked ops), rounding against the trader |
| Oracle handling | `programs/tripwire/src/oracle.rs` | Pyth `PriceUpdateV2`: owner/feed id/verification level, staleness, future-date and confidence guards |
| Liquidator | `liquidator/` | TypeScript, event-driven (WebSocket `accountSubscribe`), polling baseline mode, CSV timing evidence |
| Web app | `app/` | Next.js: landing page and `/trade` (wallet connect, open/close, live health, liquidation feed, demo-oracle controls, test-funds faucet route) |
| Tests | `tests/`, `programs/**/tests`, `liquidator/test` | see "Tests" |
| Evidence | `evidence/` | every live devnet run with transaction signatures, slots, timestamps |

### Lineage and disclosure

Tripwire is a pivot of an earlier project of mine, **PerpHinge** (a Uniswap v4 perp hook on Unichain Sepolia with a Reactive Network
liquidation trigger). **No source code was copied.** The idea, the leverage/maintenance-margin model and the "event-driven trigger,
contract re-verifies" architecture carried over; the math was re-implemented in Rust from a written spec, and everything else is new.
Third-party components are listed in [NOTICE.md](NOTICE.md).

## Why Solana

- **A liquidation is one small instruction** (about 15.8k compute units, measured), so running a keeper is cheap and open to anyone.
- **The oracle is an account the program reads itself.** `liquidate` checks Pyth freshness and confidence on-chain in the same transaction.
- **One PDA per position** makes the book trivially enumerable (`getProgramAccounts` with a market filter) and subscribable.
- **Permissionless by construction:** any signer can liquidate; the program decides.

## Measured liquidation latency

60 liquidation trails on devnet, 3 runs of 20 (event-driven with 1.5 s and 10 s settle times, plus a 2 s polling baseline). All 60 ended in a
successful liquidation. Full table with min/p50/p95/max and slot counts: [`evidence/latency_summary.md`](evidence/latency_summary.md). Raw rows with
transaction signatures: `evidence/trails.csv` and `evidence/liquidations.csv`. Reproduce with `python3 liquidator/latency.py`.

| Liquidator mode | price move → liquidator saw it (p50) | price move → liquidation confirmed (p50) | slots (p50) |
|---|---|---|---|
| Event-driven (WebSocket), 10 s settle | 1.1 s | 2.4 s | 5 |
| Polling every 2 s (baseline) | 2.3 s | 3.4 s | 10 |

**How to read this honestly:**
- These runs used the **DEMO-ORACLE market**, because real SOL will not move 5% on demand. **No liquidation on the real-Pyth market has been observed yet**; the real-Pyth path is verified by tests and by a local validator running a cloned devnet feed, and open/close on devnet against the live feed (`evidence/smoke_devnet.csv`).
- The liquidator and the test harness ran on one machine over a **public devnet RPC**. Numbers include RPC and WebSocket delivery and will differ elsewhere.
- Once the liquidator has seen the price, the time to confirmation (about 1.0–1.4 s p50) is similar in both modes. The event-driven advantage is in **detection**, not in confirmation.

## Live deployment (devnet)

Full record with transaction signatures and binary hashes: [`evidence/deployment.md`](evidence/deployment.md).

| Item | Address |
|---|---|
| Collateral mint (**TEST**, 6 decimals) | `GREGMHR1DzhLD7T1fik6nEW2AQvuWWG64ioMYXyY7AGU` |
| Real-Pyth market | `8hCLvzsuWkVy6c5bfXt6BscWFGaPGJJmCXgVKCLcmQsS` (Pyth SOL/USD push feed `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`) |
| Demo-oracle market | `7pYHyS9WZxHEbK2xaifXocmGXXhnYmraXVCNvjZRwt6Z` (controlled price account `438uTgSSAXMjzH5Bz4ivytwkwXwsmnJaEErLw7nR9D6A`) |

## Safety properties and the tests that cover them

| Property | Test |
|---|---|
| A healthy position cannot be liquidated, and nothing changes when it is attempted | `healthy position => NotLiquidatable and NO state change` |
| The boundary is exact: long 10x at 142.50 is healthy, 142.49 is liquidatable | `boundary (docs/06 ex.1)` |
| Liquidation works for shorts, while paused, and the trader cannot block it | `short 5x liquidates…`, `works while the market is paused`, `anyone can liquidate…` |
| Stale, future-dated, wide-confidence, wrong-feed, partially verified or non-Pyth prices are rejected on open, close **and** liquidate | `rejects stale / … prices` (each instruction), `rejects a non-Pyth account in the oracle slot` |
| Fee never exceeds remaining margin; payouts never go negative or exceed vault backing | `fee is capped by the remaining margin`, `long bad-debt-size loss…`, `payout is capped at margin + house liquidity` |
| Bad debt is handled without underflow, with and without insurance | `bad debt, insurance can cover it`, `bad debt beyond the insurance fund` |
| Accounting invariant: vault == Σ margins + house + insurance, after every action | `holds after every one of 60 seeded random open/close/liquidate actions` |
| No double close or double liquidation; wrong vault/mint/token program rejected | `closing twice fails`, `second liquidation… fails`, `rejects wrong vault, wrong mint…` |
| Only the authority can fund or pause | `only the authority can fund`, `only the authority can pause…` |

### Tests

- **Rust unit tests** (`cargo test -p tripwire`): 33 pass on the default build, 36 with `--features demo-oracle`. Includes the worked examples and boundary cases from the math spec and monotonicity/fuzz checks; vectors exported to `tests/vectors.json`.
- **Integration tests** (`anchor test --validator legacy`): 44 pass locally against a local validator using Pyth-layout fixture accounts owned by the receiver program id (no test-only oracle code in the program).
- **TypeScript math** (`npm run liquidator:test`): 51 pass; the TS port is checked against the Rust-exported vectors, and `npm run check:app-math` asserts the app uses byte-identical math.
- Last full run of the integration suite was before the 2026-12-04 demo-oracle upgrade; that upgrade touched only the `demo-oracle` build (the default binary hash is unchanged).

## Demo-oracle market (read this)

A real SOL price will not cross a liquidation line on cue, so a second program build (`--features demo-oracle`, **a separate program id**) reads a **controlled price account** instead of Pyth.
It keeps every other check (staleness, confidence, feed id). Anyone can set that price from the UI within **$50–$300** (confidence ≤ 5%), which lets you open a position, push the price through your tripwire and watch a liquidation. It is labelled "controlled price, not a market price" everywhere it appears.
The default program build contains **no** demo code (verified from the IDL and the binary strings).

## Run it yourself

Prerequisites: Rust 1.89.0 (pinned in `rust-toolchain.toml`), Solana CLI 4.4.x, Anchor 1.2.2, Node 24.

```sh
anchor build                                   # main program
cargo test -p tripwire                         # math + oracle unit tests
anchor test --validator legacy                 # integration tests
anchor idl build -o target/idl/tripwire_demo.json -- --features demo-oracle   # demo IDL (needed locally)

# liquidator (use a THROWAWAY keypair; never commit keys)
cp liquidator/.env.example liquidator/.env && $EDITOR liquidator/.env
set -a; . liquidator/.env; set +a; npm run liquidator

# app
cp app/.env.example app/.env.local             # set NEXT_PUBLIC_RPC_URL to a dedicated devnet RPC for reliability
npm run dev --prefix app                       # http://localhost:3000
```

Ops scripts (`scripts/`): `init_market`, `smoke`, `demo_price`, `manual_liquidation`. Environment variables are documented at the top of each file.

## Limitations

- **Devnet and a test token only.** Unaudited. Do not put real funds anywhere near it.
- **One market, one collateral, isolated margin, one position per trader.** No funding rate, no partial close, no limit orders.
- **House-liquidity model.** The house takes the other side of every position; a position is only accepted if house liquidity covers it with a safety factor (K = 2). In an extreme gap move the house can still end up under-collateralized; the insurance fund absorbs bad debt first and uncovered bad debt is recorded, never silently ignored. `house_liquidity` is not reduced by liquidations (documented deviation in `docs/05_PROGRAM_SPEC.md`).
- **Real-Pyth liquidation not yet observed live** (see latency section).
- The demo-oracle program's IDL could not be published on-chain (the upload failed twice); build it locally with the command above.
- Public devnet RPC is rate-limited; a dedicated RPC URL is needed for a reliable live demo.

## Roadmap

Observe and record a real-Pyth liquidation; Yellowstone gRPC streaming for the liquidator; funding rate; more markets; an independent audit before any mainnet use (see `docs/18_MAINNET_PATH.md`).

## License

MIT, see [LICENSE](LICENSE). Third-party components: [NOTICE.md](NOTICE.md).
