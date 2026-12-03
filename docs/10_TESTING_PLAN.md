# 10 — Testing Plan

Three layers. Each layer catches a different class of bug; do not skip the middle one.

## Layer 1 — Pure Rust unit tests (`cargo test`) — fast, no validator

Target: `math.rs`, oracle normalization helper (pure part).

- [ ] `unrealized_pnl` long/short, zero delta, large values (no overflow)
- [ ] Rounding direction pinned (against trader)
- [ ] `is_healthy` boundary: exactly at maintenance = healthy; one unit below = liquidatable (worked example 1 and 2 in `06`)
- [ ] `liquidation_price` for L = 1,2,5,10 long & short matches the table
- [ ] Liquidation fee capped by remaining margin; bad debt calc
- [ ] Monotonicity property (proptest or loop-based)
- [ ] Pyth normalization: expo −8, −5, 0 → 1e6 scale
- [ ] Export test vectors to `tests/vectors.json` consumed by TS tests (liquidator + UI) so all three implementations agree

## Layer 2 — Anchor integration tests (`anchor test`, local validator)

Use a test-only oracle (see `07`). Cover every instruction and its failure modes:

**initialize_market**
- [ ] happy path; wrong authority fails to fund; params validated (leverage ≤ 10, bps sane)

**open_position**
- [ ] long & short happy path; Position fields correct; vault balance up by margin; OI updated
- [ ] leverage 0 / 11 rejected
- [ ] margin below minimum rejected
- [ ] second open by same trader rejected
- [ ] OI cap exceeded rejected
- [ ] stale price rejected; wide confidence rejected; wrong feed id rejected
- [ ] paused market rejected

**close_position**
- [ ] profit, loss, flat; payout and accounting correct; account closed, rent returned
- [ ] cannot close another trader's position (seed/signer constraint)
- [ ] works while market paused

**liquidate**
- [ ] healthy → `NotLiquidatable`, **no state change** (assert accounts unchanged)
- [ ] long liquidates when price drops past line; short when rises
- [ ] boundary: exactly at maintenance → not liquidatable
- [ ] fee to liquidator, remainder to insurance; bad-debt path draws insurance then house
- [ ] anyone can call; trader cannot be blocked
- [ ] stale/unconfident price → revert
- [ ] double-liquidate second call fails (account closed)
- [ ] works while paused

**Accounting invariant**
- [ ] After every instruction: `vault == Σ margins + house + insurance` (helper `assertInvariant()` called in `afterEach`)
- [ ] Randomized sequence test (e.g. 200 random actions with a seeded RNG) never breaks the invariant

**Security**
- [ ] Wrong token program / wrong vault / wrong mint rejected
- [ ] Oracle account substituted with a non-Pyth account rejected (typed `Account` owner check)
- [ ] Signer checks: only authority can fund/pause

## Layer 3 — Devnet live trails (evidence for judges)

- [ ] `trail.ts` runs: faucet USDC → open position → trigger band cross → wait for liquidation → record CSV row
- [ ] N ≥ 20 trails on the demo-oracle market; summary via `latency.py` (min/p50/p95/max)
- [ ] Several real-Pyth market runs: open small positions, run the liquidator, show behavior on real data (even if no liquidation occurs, show the liquidator's evaluation log + a manually-closed position)
- [ ] Keep failures in the CSV (the old repo kept failed attempts; judges respect it)

## Layer 4 — Frontend smoke (manual, scripted checklist)

- [ ] Fresh browser profile + new Phantom wallet (devnet): connect → faucet → open → see liq price → close
- [ ] Open → liquidator closes it → banner + feed entry appear
- [ ] Disabled-state messages correct (no balance, over cap)
- [ ] Mobile viewport check

## CI (nice to have, 20 minutes)

GitHub Actions: `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, `anchor build`. Anchor tests in CI are slow to set
up; run them locally and note it.

## Definition of "tests are done enough" for submission

All Layer 1 and Layer 2 `liquidate`/`open`/`close` items green, invariant test green, ≥ 20 devnet trails recorded, frontend smoke passed once on a clean profile.
