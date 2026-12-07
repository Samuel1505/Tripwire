# Tripwire — Hackathon Release Report

**Report date:** 7 December 2026

## Summary

This pass implemented the deadline-feasible P0 reliability work and the verifiable liquidation receipt without changing Anchor account layouts, program IDs, or deployed program behavior. Rust formatting and lint failures were resolved. The frontend now distinguishes loading, RPC/account failures, and balance failures, and the demo oracle has an explicit action that moves strictly beyond a position's tripwire.

This pass did not publish the repository, deploy code, start or stop a keeper, record a video, or attempt mainnet.

## Changes implemented

### Rust formatting and lint

- Ran `cargo fmt --all` across the Rust workspace.
- Replaced the Clippy `unnecessary_map_or` expression in `confidence_ok` with `is_some_and`.
- No smart-contract account or instruction behavior was changed.

### Frontend RPC and loading reliability

- Market, oracle, and position account subscriptions now expose decode/RPC error states instead of presenting an unknown account as merely empty.
- Balance polling reports loading and public-RPC failure states while preserving a previously known value only until a refresh result is clear.
- Liquidation feed backfill now reports RPC/event parsing failure instead of silently becoming “no liquidations.”
- Feed status distinguishes a confirmed recent liquidation from a true keeper heartbeat: there is no hosted heartbeat and no claim of guaranteed availability.

### Demo boundary fix

- Added a **Cross tripwire** demo button that uses the open position's stored liquidation price and moves exactly 0.01 USD beyond it:
  - long: tripwire minus $0.01;
  - short: tripwire plus $0.01.
- Renamed the 5% preset to identify that it is a boundary/possibly healthy move for a 10x long. It is not presented as guaranteed to liquidate.
- The demo text and preset remain explicit that the demo price is controlled and not a market price.

### Verifiable liquidation receipt

- `LiquidationReceipt` opens from every feed item.
- It joins a successful `Liquidated` event with the most recent preceding `PositionOpened` event in the recent RPC history.
- It displays:
  - side, margin, size, leverage;
  - entry and triggering prices;
  - stored tripwire;
  - maintenance-margin requirement;
  - recomputed PnL and effective margin;
  - why the position was below maintenance or why original inputs are unknown;
  - liquidation fee, insurance allocation, bad debt, and insurance coverage;
  - actual transaction signature, slot, block time, and liquidator;
  - controlled-demo-oracle or Pyth label;
  - Solana Explorer link.
- Missing opened-position history is rendered as `Unknown`; the UI does not fabricate it or claim a cryptographic proof.

### Documentation discrepancy corrections

- Replaced the README's `_to be added_` video placeholder with an explicit status that the video has not yet been recorded in this pass.
- Existing README and UI language continues to distinguish the controlled demo oracle from Pyth.
- The no-real-funds, test-mint, devnet, and unaudited warnings remain visible.

## Files modified

- `README.md`
- `app/app/trade/page.tsx`
- `app/components/DemoPanel.tsx`
- `app/components/FeedPanel.tsx`
- `app/components/FundsPanel.tsx`
- `app/components/MarketPanel.tsx`
- `app/components/PositionPanel.tsx`
- `app/components/LiquidationReceipt.tsx` (new)
- `app/components/landing/Landing.tsx`
- `app/lib/chain.ts`
- `app/lib/feed.ts`
- `programs/tripwire/src/oracle.rs`

`cargo fmt --all` also reformatted existing Rust files, including the math and instruction sources, with no intended account or instruction semantic changes.

## Security considerations

- No Anchor account layout or IDL changed.
- No deployed program was rebuilt, redeployed, or upgraded.
- No private key, keypair, credential, or secret was found in a tracked file or added to the repository.
- `.env` and `.env.*` remain ignored by Git, and keypair/PEM patterns remain ignored.
- The receipt uses only public event and account/RPC data. It does not claim cryptographic verification of missing history.
- The Pyth and demo oracle distinctions remain explicit.
- The program remains the liquidation authority; the frontend never sends a keeper transaction or treats a UI health estimate as proof.
- The keeper status is observational only. It is based on recent confirmed `Liquidated` events, not a heartbeat or a service guarantee.

## Test results

| Check | Result |
|---|---|
| `cargo fmt --all -- --check` | Pass |
| `cargo clippy -p tripwire -- -D warnings` | Pass |
| `cargo test -p tripwire` | Pass: 33 tests |
| `cargo test -p tripwire --features demo-oracle` | Pass: 36 tests |
| Secret scan for tracked keypair/env/PEM files | Pass: no tracked secret-like files found |
| Anchor integration suite | Not rerun; `build-sbf`/Anchor Solana tooling was not available or reliable in this environment |
| Node/Next.js build and lint | Not runnable in this shell: `node` and `npm` are not on `PATH` |
| Live devnet wallet rehearsal | Not performed in this pass; requires an interactive wallet and keeper availability |
| Mainnet deployment | Not performed; out of scope |

## Outstanding issues

- The repository was not made public; that is a hard manual owner action.
- The final demo video is not recorded or published.
- The keeper is not hosted or heartbeat-monitored through judging.
- Public RPC rate limiting can still affect the browser feed and balances.
- The real-Pyth market remains without observed real-Pyth liquidation evidence.
- The receipt can only join events retained in the recent RPC signature/history window. Longer history requires an indexer or persisted event database.
- The frontend build could not be validated locally because Node/npm were unavailable.
- Live deployed-wallet receipt behavior was not verified in this pass.

## Manual steps required

1. **Publish repository safely**
   - Review `git log`, tracked files, and GitHub repository settings before making the repo public.
   - Rotate any RPC credential or wallet secret if it may have existed outside `.env.example`.
   - Confirm no keypair or secret appears in the public app environment.

2. **Restore or provision Node tooling**
   - Install Node/npm or use the project environment.
   - Run:

```sh
cd app
npm ci
npm run lint
npm run build
npm run dev
```

3. **Host or keep the liquidator available**
   - Fund a throwaway devnet liquidator wallet with SOL.
   - Run with a reliable RPC and websocket endpoint.
   - Keep it running for the complete rehearsal and judging window.

4. **Record the final demo**
   - Use the demo-oracle market only.
   - Fresh wallet, test funds, open position, cross tripwire, liquidation, feed, receipt, Explorer.

5. **Deploy frontend changes**
   - This pass only changed source files; it did not change or redeploy Vercel.

## Exact final demonstration rehearsal

1. Open the deployed `/trade` page in Devnet.
2. Connect a fresh Phantom or Solflare wallet.
3. Verify the page identifies the market as **Demo oracle: controlled price**, not Pyth.
4. Use **Get test funds** and confirm test USDC/SOL arrived.
5. Open a 10x long with at least 10 test USDC margin.
6. Confirm the `Your tripwire` row is visible and that it differs from 100% account health.
7. Click **Cross tripwire**. It should set the demo price one cent strictly beyond the long tripwire.
8. Wait for the permissionless liquidator to confirm a transaction. Do not describe the UI feed alone as proof.
9. Open the feed item's **Receipt**.
10. Verify the receipt's entry, margin, size, side, leverage, trigger price, maintenance requirement, recomputed PnL, fee, and oracle label against the position and Liquidated event.
11. Open the actual transaction in Solana Explorer and confirm success and the `Liquidated` event.
12. Repeat for a short once if time permits.

For a safe rehearsal, record the tx signature, slot, trigger price, and timestamp in `evidence/` if they are new live results.

## Remaining submission blockers

- Public repository access.
- Linked, playable demo video.
- Stable keeper availability and public-RPC resilience.
- Successfully recorded end-to-end flow on the deployed URL after this source change.
- Optional: link to live deployed source commit/hash for reproducibility.

## Claims that must remain honest

- Demo-oracle positions use a controlled price, not real SOL-USD market pricing.
- The 60 liquidation latency measurements apply to the controlled demo oracle.
- No real-Pyth liquidation is claimed unless it is observed and recorded.
- “Recent success” means a recent successful on-chain event was observed; it is not a live heartbeat or guarantee.
- The receipt is event-derived and locally recomputed; it is not a cryptographic audit of all account history.
