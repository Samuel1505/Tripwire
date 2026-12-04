# CLAUDE.md — Solana Pivot of PerpHinge (entry file for Claude Code)

> Read this file first, every session. Then open the doc in `docs/` that matches the task (index below).
> Project name: **Tripwire** (formerly PerpHinge; the Solana pivot). Tagline: *Know your tripwire.* See `19_DIFFERENTIATORS.md` for positioning.

## 1. Mission

Pivot PerpHinge (a Uniswap v4 perp hook on Unichain Sepolia with a Reactive Network liquidation trigger) into a
**Solana-native leveraged perpetuals product** and ship it for the Solana
**"Perps and Prediction Markets"** hackathon.

- **Submission deadline: Tuesday 8 December 2026, 4:00pm ET.** Edits allowed until then.
- Judging question: *"Could this be a real product that people will actually use?"*
  Judges look for: a real user + problem, a **working end-to-end demo**, a **reason it belongs on Solana**, and quality of execution.
- Judges score **only what is built during the hackathon**. Everything we submit must be new code, written fresh in a **new repo**.
  Anything reused from the old project (math, constants, ideas) must be re-implemented in Rust and disclosed in the README.

## 2. What we are building (one paragraph)

An Anchor program implementing a single-market (SOL-USD) isolated-margin perpetual: users deposit USDC margin, open long/short
positions up to 10x priced by **Pyth**, and positions that fall below maintenance margin are liquidated by a **permissionless
`liquidate` instruction that re-checks the live Pyth price on-chain**. An **event-driven liquidator** (off-chain, Rust or TS)
streams price/position updates and submits liquidations the moment a position crosses its band, with **measured latency**.
A **web UI** lets a real person connect a wallet, open/close a position, and watch liquidations live.

## 3. Hard rules (do not break)

1. **No fake data presented as real.** If something is a demo/devnet stand-in, label it in UI, README and submission. (The old project did this well; keep that standard.)
2. **The program is the authority.** The off-chain liquidator is only a trigger. `liquidate` must re-read Pyth and revert if the position is healthy.
3. **Integer math only** on-chain. No floats. Use `i128`/`u128` for intermediates, checked arithmetic everywhere (`checked_*`), never `unwrap()` on user-influenced paths.
4. **Never commit secrets**: keypairs (`*.json` in `~/.config/solana`), `.env`, RPC API keys. Use a throwaway devnet keypair. Add to `.gitignore` before the first commit.
5. **Devnet first. Mainnet only if the checklist in `18_MAINNET_PATH.md` is fully satisfied** (and even then with hard caps). Never put real funds in an unaudited program beyond a tiny capped demo.
6. **Keep scope narrow.** One market, one collateral (USDC), isolated margin, one position per trader. See `15_RISKS_AND_CUTS.md` before adding anything.
7. **Disclose open-source/reused components** (Anchor, SPL, Pyth SDK, any copied snippet) in `NOTICE.md`.
8. **Report faithfully.** If a test fails or a step was skipped, say so. Do not claim latency or results we did not measure.
9. Ask before any outward-facing or hard-to-reverse action (publishing, mainnet deploy, spending real funds, force-push).

## 4. Tech stack (decisions already made)

| Layer | Choice | Notes |
|---|---|---|
| Program | **Rust + Anchor** (pin versions in `17_REPO_LAYOUT_SETUP.md`) | Single program `tripwire` |
| Oracle | **Pyth** (pull oracle, `PriceUpdateV2` account) | `pyth-solana-receiver-sdk`; staleness check mandatory |
| Collateral | **USDC** (devnet mint or our own test mint, 6 decimals) | Label clearly if test mint |
| Liquidator | **TypeScript (`@coral-xyz/anchor` + `@solana/web3.js`) first**; Rust only if time | Websocket `accountSubscribe` baseline; Yellowstone gRPC is optional upgrade |
| Frontend | **Next.js + Tailwind + `@solana/wallet-adapter`** | Phantom/Solflare; devnet |
| Tests | `anchor test` (Mocha/TS) + Rust unit tests for math (`cargo test`) | See `10_TESTING_PLAN.md` |
| Network | **Devnet** for the demo | RPC: public devnet or free-tier Helius/Triton |

## 5. Repo (create fresh, do NOT work inside the old PerpHinge repo)

Create `~/Desktop/dev/Tripwire` (see `17_REPO_LAYOUT_SETUP.md` for the exact layout and setup commands).
The old repo `~/Desktop/dev/PerpHinge` is **read-only reference** for the math and constants (see `04_PORTING_MAP.md`).

## 6. Doc index — what to read for which task

| Task | Read |
|---|---|
| Understand the why / pitch | `01_PIVOT_OVERVIEW.md`, `19_DIFFERENTIATORS.md` |
| Hackathon rules, judging, deliverables | `02_HACKATHON_REQUIREMENTS.md`, `13_SUBMISSION_CHECKLIST.md` |
| System design | `03_ARCHITECTURE.md` |
| Port from Solidity | `04_PORTING_MAP.md`, `06_MARGIN_MATH.md` |
| Write the Anchor program | `05_PROGRAM_SPEC.md`, `06_MARGIN_MATH.md`, `07_ORACLE_PYTH.md`, `16_SECURITY.md` |
| Liquidator bot | `08_LIQUIDATOR_WATCHER.md` |
| UI | `09_FRONTEND_SPEC.md` |
| Tests | `10_TESTING_PLAN.md` |
| Deploy | `11_DEVNET_DEPLOYMENT.md`, `18_MAINNET_PATH.md` |
| Demo video / README | `12_DEMO_AND_VIDEO.md` |
| Schedule | `14_FIVE_DAY_PLAN.md` |
| What to cut when late | `15_RISKS_AND_CUTS.md` |
| Toolchain / folders | `17_REPO_LAYOUT_SETUP.md` |

## 7. Working conventions

- **Order of work:** math (pure Rust, tested) → program accounts + `open/close` → `liquidate` + Pyth → devnet deploy → liquidator → UI → demo/README. Never start UI before `liquidate` works on devnet.
- **Commit small and often** with clear messages; commit timestamps are evidence that the work happened during the hackathon.
- **Definition of done for each instruction:** unit test + integration test + happy path run on devnet + documented in `05_PROGRAM_SPEC.md` if the interface changed.
- **Evidence:** record every live devnet run (tx signatures, slots, timestamps) into `evidence/*.csv`, as the old project did. Latency numbers in the README must be reproducible from those CSVs.
- Prefer editing existing files over creating new ones; keep functions small; comment *why*, not *what*.
- When unsure about an Anchor/Pyth API detail, check the current docs (versions drift) rather than guessing; items marked **VERIFY** in these docs must be checked before use.

## 8. Commands (fill in exact versions after setup)

```sh
anchor build                    # compile program
anchor test                     # local validator + TS tests
cargo test -p tripwire        # math unit tests (no validator)
anchor deploy --provider.cluster devnet
solana airdrop 2 --url devnet   # fund the throwaway deployer
npm run liquidator              # start the event-driven liquidator (see 08)
npm run dev --prefix app        # frontend
```

## 9. Current status (update this section as you go)

- [x] Fresh repo created and `.gitignore` in place
- [x] Math crate ported + unit tests green (`cargo test -p tripwire`: 29 pass; vectors in `tests/vectors.json`)
- [x] Pyth VERIFY items resolved (docs/07)
- [x] `anchor build` passes on the scaffold (Anchor 1.2.2, platform-tools v1.57, Rust 1.89.0 pinned; verified 2026-12-03)
- [x] Program: `initialize_market`, `fund_house/fund_insurance`, `set_paused`, `open_position`, `close_position` (32 integration tests + 33 unit tests green locally; devnet run pending)
- [x] Program: `liquidate` with Pyth re-check (44 integration tests green locally; real-Pyth path verified on a local validator with the cloned devnet feed)
- [x] Demo-oracle build (`--features demo-oracle`, separate program id `HUUnSG7f...`); default build has no demo code
- [x] Devnet deployed + IDL published (main `4KRx8xUT...`; demo-oracle `HUUnSG7f...`, its IDL upload failed, build locally; see `evidence/deployment.md`)
- [x] Liquidator running, N≥20 measured trails in `evidence/` (3 runs x 20 on the DEMO ORACLE market, 60/60 liquidated; table in `evidence/latency_summary.md`; real-Pyth liquidation not yet observed because the real price has not crossed a line)
- [x] UI working end-to-end on devnet (2026-12-04: landing + /trade share one theme. Real Phantom wallet click-through on the DEMO ORACLE market: connect, open long, set demo price, liquidation by the live liquidator (reaction 1073 ms, CU 13798), liquidated banner, liquidation feed, close all worked. Fixed a feed bug (event fields are snake_case). Also verified in the real wallet: rejected popup message, second-open pre-check, Short open + liquidation. Faucet route verified locally (fresh wallet got 1000 test USDC + 0.02 SOL; 2nd request throttled). Deployed to Vercel (https://tripwire-perps.vercel.app): pages 200, faucet works on the deployed site. NOT yet tested: real wallet click-through on the deployed URL, real-Pyth market in the UI; liquidator still runs only on the dev laptop)
- [ ] Demo video + README + submission form
