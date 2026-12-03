# 04 — Porting Map (Solidity → Rust/Anchor)

Reference repo (read-only): `~/Desktop/dev/PerpHinge`. **Re-implement; do not copy-paste or transliterate files.**
Re-writing from the spec keeps the "built during the hackathon" claim clean.

## File-level map

| Old file | Role | New home | Notes |
|---|---|---|---|
| `src/libraries/PerpMath.sol` | PnL, maintenance check, fees, constants | `programs/tripwire/src/math.rs` | Constants identical; see `06` |
| `src/libraries/FundingMath.sol` | funding rate math | `math.rs` (stretch) | v1: skip funding or simple skew |
| `src/libraries/TWAPOracle.sol` | pool TWAP mark | **dropped** | mark = oracle |
| `src/interfaces/IPyth.sol` | Pyth interface | `oracle.rs` using `pyth-solana-receiver-sdk` | Different model (pull accounts) |
| `src/interfaces/IPerpHinge.sol` | structs `Position`, `PoolPerp` | `state.rs` (`Position`, `Market`) | |
| `src/PerpHingeHook.sol` `openPosition` | open | `instructions/open_position.rs` | |
| `... closePosition` | close | `instructions/close_position.rs` | |
| `... liquidate` | permissionless liquidate (fee to liquidator) | `instructions/liquidate.rs` | |
| `... autoLiquidate` | callback-gated liquidation | **merged into `liquidate`** | No callback proxy; permissionless + re-check |
| `... enablePool` | admin config | `instructions/initialize_market.rs` | |
| `... isLiquidatable`, `getPositionPnL` | views | `math.rs` + client-side compute | Also exposed via TS SDK helper |
| `src/PerpHingeReactive.sol` | tracker + trigger | `liquidator/` (TS) | See `08` |
| `src/PerpHingeCallback.sol` | auth callback | **dropped** | Not needed |
| `src/demo/DemoPriceFeed.sol` | owner-set price | **optional** `mock_oracle` for local tests only | On devnet use real Pyth |
| `script/trail.py`, `latency.py` | live trails + stats | `liquidator/scripts/trail.ts`, `latency.py` | Same CSV idea |

## Concept map

| Ethereum/Uniswap concept | Solana concept |
|---|---|
| Contract storage mapping `positions[poolId][trader]` | PDA `Position` per (market, trader) |
| `msg.sender` | `Signer<'info>` account |
| `onlyOwner` | `has_one = authority` constraint on `Market` |
| `nonReentrant` | Not needed in the same way; avoid CPI to untrusted programs; update state **before** token CPIs |
| ERC20 `transferFrom` | SPL Token CPI (`token::transfer`) with signer seeds for the Vault |
| Events (`emit`) | Anchor `emit!` events (log-based) **and** account state; liquidator should rely on account state, not logs |
| Revert custom errors | `#[error_code]` enum |
| Block timestamp | `Clock::get()?.unix_timestamp` / slot |
| Pyth `getPriceNoOlderThan` | `PriceUpdateV2::get_price_no_older_than(&clock, max_age, &feed_id)` **VERIFY signature** |
| Gas limit on callback | Compute-unit limit + priority fee (set in liquidator tx) |

## Constants to carry over (from `PerpMath.sol` / RSC)

| Constant | Value | Rust type |
|---|---|---|
| `MAX_LEVERAGE` | 10 | `u8` |
| `MAINTENANCE_MARGIN_BPS` | 500 (5%) | `u16` |
| `LIQUIDATION_FEE_BPS` | 250 (2.5% of notional, to liquidator) | `u16` |
| `MAX_OPEN_INTEREST_USD` | 1,000,000 × 1e6 (6-dec USDC) → on devnet use a smaller cap, e.g. 100,000 | `u64` |
| `PRICE_SAFETY_BUFFER_BPS` | 50 (0.5%) | liquidator config, **not** on-chain |
| Price freshness | 300 s on old hook → **tighten to 30–60 s** (Pyth Solana is fast) | `u64` seconds, configurable per market |
| Margin token decimals | 6 | |

## Behavioural parity checklist

Tests in the new repo must reproduce these behaviours from the old tests (`test/` in the old repo — read for scenarios):
- [ ] Healthy position cannot be liquidated (`NotLiquidatable`).
- [ ] Stale price rejected.
- [ ] Long liquidates when price falls ~`1/L − 5%`; short when it rises.
- [ ] OI cap enforced.
- [ ] One position per trader; opening twice fails.
- [ ] Closing with profit/loss pays correctly.
- [ ] Liquidation fee goes to liquidator; remainder to insurance.

## Known semantic differences to document

1. **No pool-derived mark price** → no mark/index premium → no organic funding. v1 funding = none (or simple skew). Document it.
2. **Trigger is off-chain** and untrusted; authority is the on-chain re-check (same principle as before, different mechanism).
3. **Price update model**: Pyth pull requires the price account in the tx; the liquidator must supply it.
