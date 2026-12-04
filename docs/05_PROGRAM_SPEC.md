# 05 — Program Spec (the build contract)

Program name: `tripwire`. Framework: Anchor (pin versions, see `17`). All amounts: USDC base units (6 decimals) unless noted.
Prices: normalized to **1e6 scale** (`price_e6`, i.e. SOL $150.123456 → `150_123_456`). See `06`, `07`.

## State

### `Market`
```rust
#[account]
pub struct Market {
    pub authority: Pubkey,         // admin (devnet: deployer)
    pub market_id: u8,             // 0 for SOL-USD
    pub collateral_mint: Pubkey,   // USDC (or test mint)
    pub vault: Pubkey,             // token account PDA
    pub pyth_feed_id: [u8; 32],    // SOL/USD feed id
    pub max_leverage: u8,          // 10
    pub maintenance_margin_bps: u16, // 500
    pub liquidation_fee_bps: u16,  // 250
    pub max_price_age_secs: u64,   // e.g. 30
    pub max_conf_bps: u16,         // e.g. 100 = 1% (reject if conf/price above this)
    pub max_oi: u64,               // cap on long_oi + short_oi (notional)
    pub long_oi: u64,
    pub short_oi: u64,
    pub house_liquidity: u64,      // accounting of vault funds owned by the house
    pub insurance_fund: u64,       // accounting of vault funds earmarked for bad debt
    pub paused: bool,
    pub bump: u8,
    pub vault_bump: u8,
}
```

### `Position`
```rust
#[account]
pub struct Position {
    pub market: Pubkey,
    pub trader: Pubkey,
    pub is_long: bool,
    pub margin: u64,        // USDC locked
    pub size: u64,          // notional USDC = margin * leverage
    pub leverage: u8,
    pub entry_price_e6: u64,
    pub liq_price_e6: u64,  // stored at open for UI + liquidator (program still recomputes health at liquidate time)
    pub opened_slot: u64,
    pub opened_ts: i64,
    pub bump: u8,
}
```
Account closing: `close = trader` (or `close = liquidator` rent goes to caller on liquidate; decide and document).

## Instructions

| # | Instruction | Signer | Purpose |
|---|---|---|---|
| 1 | `initialize_market(params)` | authority | create Market + Vault, set params |
| 2 | `fund_house(amount)` | authority | seed house liquidity (devnet) |
| 3 | `fund_insurance(amount)` | authority | seed insurance fund |
| 4 | `open_position(is_long, margin, leverage)` | trader | lock margin, record position at oracle price |
| 5 | `close_position()` | trader | realize PnL, pay out |
| 6 | `liquidate()` | **anyone** (liquidator) | re-check health on-chain; liquidate if unhealthy |
| 7 | `set_paused(bool)` | authority | emergency stop (blocks open only; close/liquidate stay enabled) |
| 8 | (devnet) `faucet` | trader | optional: mint test USDC if we own the mint; else separate script |

### 4. `open_position(is_long, margin, leverage)`
Checks, in order:
1. `!market.paused`
2. `1 <= leverage <= market.max_leverage`
3. `margin >= MIN_MARGIN` (e.g. 10 USDC) to avoid dust
4. Position PDA is fresh (`init` fails if exists → `PositionAlreadyOpen` semantics)
5. Read price via oracle module (staleness + confidence) → `price_e6`
6. `size = margin * leverage` (checked)
7. OI cap: `long_oi + short_oi + size <= max_oi`; optional per-side skew cap
8. House solvency: `house_liquidity >= max_payout_bound` (see Solvency below)
9. Transfer margin trader → Vault (CPI)
10. Write Position; compute and store `liq_price_e6`; update OI
11. `emit!(PositionOpened { .. })`

### 5. `close_position()`
1. Read price (fresh).
2. `pnl = unrealized_pnl(...)` (i128 → clamp to ≥ −margin)
3. `payout = margin + pnl` (min 0); no fee on voluntary close in v1 (or small fee; keep simple)
4. Update accounting: `house_liquidity += margin − payout` (house gains losses / pays profits), OI decremented
5. Transfer payout Vault → trader (PDA-signed CPI), **state updated before CPI**
6. Close Position account; emit `PositionClosed`

### 6. `liquidate()`  (the core of the product)
1. Read price (fresh, confidence-checked).
2. Recompute `pnl` and test `is_above_maintenance(margin, pnl, size, mm_bps)`.
3. If healthy → `Err(NotLiquidatable)` (**no state change**).
4. `fee = min(size * liquidation_fee_bps / 10_000, remaining_margin)`, where `remaining_margin = max(margin + pnl, 0)`.
5. `to_insurance = remaining_margin − fee`.
6. If `margin + pnl < 0` → bad debt `= −(margin + pnl)`: take from `insurance_fund` first, then reduce `house_liquidity`. (House already received the full margin as trader loss; see accounting test.)
7. Pay `fee` Vault → liquidator token account; credit `insurance_fund += to_insurance`; update OI.
8. Close Position account; emit `Liquidated { trader, liquidator, price, fee, bad_debt, slot }`.

Anyone can call it. The caller supplies: `market`, `position`, `vault`, `liquidator_token_account`, `price_update`, token program.

## Accounting invariant (test this)

At all times: `vault.amount == Σ(open position margins) + house_liquidity + insurance_fund`.
Every instruction must preserve it. Write a property/fuzz test for it (see `10`).

## Solvency bound (open check)

A profitable close pays out up to `margin + gain`. Gain is unbounded for longs in theory; bound it: reject opens where
`size > house_liquidity / K` (e.g. K=2) so the house can cover a ~50% favorable move, and enforce `max_oi`. Document that
v1 is under-collateralized in extreme moves (devnet demo). Close payout is `min(payout, margin + house_liquidity)` to avoid
underflow, and flagged in README limitations.

## Errors

```rust
#[error_code]
pub enum PerpError {
    MarketPaused, InvalidLeverage, MarginTooSmall, ExceedsOpenInterestCap,
    InsufficientHouseLiquidity, StalePrice, PriceConfidenceTooWide, InvalidPriceFeed,
    NotLiquidatable, MathOverflow, Unauthorized, InvalidMint, InvalidVault,
    InvalidParams,   // added Day 1: initialize_market params out of range, zero fund amount
}
```

## Events

`PositionOpened`, `PositionClosed`, `Liquidated`, `MarketInitialized`, `MarketPaused`.
(Events are for UI/analytics. The liquidator keys off **account state**, not logs, so a dropped log can't desync it.)

## Compute budget

`liquidate` should be well under 200k CU (one oracle read, a few u128 ops, one token CPI). Liquidator sets
`ComputeBudgetProgram.setComputeUnitLimit` (e.g. 120k–200k after measuring) and a priority fee for landing speed.

## Admin/upgrade

Devnet: deployer is authority and upgrade authority. Mainnet gate (see `18`): multisig authority, upgrade authority plan, caps.

## Implementation notes (Day 1, as built)

- **PDAs:** `market = ["market", market_id]`, `vault = ["vault", market]` (SPL token account, **authority = market PDA**),
  `position = ["position", market, trader]` (one per trader per market; `init` makes a second open fail).
- **`initialize_market(params)`** validates: `1 <= max_leverage <= 10`; `maintenance_margin_bps > 0` and
  `maintenance_margin_bps * max_leverage < 10_000` (else positions open liquidatable); `liquidation_fee_bps <= 2_500`;
  `1 <= max_price_age_secs <= 3_600`; `max_conf_bps <= 10_000`; `max_oi > 0`; collateral mint has 6 decimals. Operational
  `max_price_age_secs` is **60** (devnet feed updates every ~32 s, see `07`); the 3,600 ceiling is a sanity bound so tests can use
  fixed-time oracle fixtures.
- **Funding:** `fund_house` / `fund_insurance` share one accounts struct; authority only; amount > 0.
- **`open_position`** check order: paused, leverage, min margin (10 USDC), oracle read (staleness, future-dating > 10 s, confidence,
  feed id, `Full` verification), size, OI cap, house coverage (`size * 2 <= house_liquidity`, per position, **not** aggregate:
  documented limitation), then state writes, then the token CPI.
- **`close_position`** is allowed while paused. Payout = `max(margin + pnl, 0)` capped at `margin + house_liquidity`;
  `house_liquidity += margin - payout`; OI decremented; rent returns to the trader.
- **Oracle account** is always the typed `Account<PriceUpdateV2>` (owner + discriminator enforced by Anchor). Local tests use
  PriceUpdateV2-shaped fixture accounts owned by the real receiver program id (`scripts/gen_price_fixtures.mjs`); **no test-only
  oracle code exists in the program**, the same binary is tested and deployed.
- **Run tests:** `cargo test -p tripwire` (math + oracle normalization), `yarn test` (generates fixtures, `anchor test --validator legacy`;
  Anchor 1.x defaults to surfpool, which is not required here).

### `liquidate` as built (Day 2) and one deliberate deviation

- Accounts: `liquidator` (signer), `market`, `vault`, `position` (`close = liquidator`: rent goes to the caller), `liquidator_token`
  (must be owned by the signer: the fee cannot be redirected), `price_update`, `token_program`. Works while paused.
- Health uses `math::is_above_maintenance` at the freshly validated price; healthy => `NotLiquidatable` (tx reverts, nothing changes).
- Split: `fee = min(ceil(size*fee_bps/10_000), max(eff,0))` to the liquidator; `to_insurance = max(eff,0) - fee`; house keeps
  `margin - max(eff,0)`.
- **Deviation from step 6 above ("take bad debt from insurance first, then reduce `house_liquidity`"):** in this one-vault model no
  tokens exist to pay a loss beyond the posted margin, and reducing `house_liquidity` without moving tokens would break the
  accounting invariant. As built: `covered = min(bad_debt, insurance_fund)` moves from insurance to the house (the house's
  mark-to-market shortfall is made good); the rest of the bad debt is simply uncollected and is reported in the `Liquidated`
  event (`bad_debt`, `covered_by_insurance`). `house_liquidity` is never reduced by a liquidation. Invariant holds and is tested.
