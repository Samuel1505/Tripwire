# 06 — Margin Math (integer, on-chain)

Derived from the old `PerpMath.sol` and `PerpHingeReactive.calculateLiquidationPrice`. Re-implement in `math.rs`.
Pure functions, no Anchor types, fully unit-tested with `cargo test`.

## Units

| Quantity | Unit |
|---|---|
| margin, size, pnl, fees | USDC base units (1e6) |
| price | `price_e6` (USD × 1e6), `u64` |
| rates | basis points (1e4) |
| intermediates | `i128` / `u128` |

## Constants
```rust
pub const BPS: u128 = 10_000;
pub const MAX_LEVERAGE: u8 = 10;
pub const MAINTENANCE_MARGIN_BPS: u128 = 500;   // 5%
pub const LIQUIDATION_FEE_BPS: u128 = 250;      // 2.5% of notional
```

## Formulas

**Notional:** `size = margin × leverage`

**Unrealized PnL**
```
pnl = size × (price_now − entry) / entry          (long)
pnl = −size × (price_now − entry) / entry          (short)
```
Use `i128`; divide last to limit rounding; round **toward zero** for the trader's favor? **Decision:** round PnL *against the
trader* (floor on gains, ceil on losses) to keep the house solvent. Document and test.

**Effective margin:** `eff = margin + pnl`

**Healthy iff** `eff > 0 && eff >= size × MAINTENANCE_MARGIN_BPS / BPS`

**Liquidation price (for UI + liquidator; program uses the health test above, not this)**
```
adverse_bps = BPS / leverage − MAINTENANCE_MARGIN_BPS         // e.g. L=10 → 1000 − 500 = 500 (5%)
long : liq = entry × (BPS − adverse_bps) / BPS
short: liq = entry × (BPS + adverse_bps) / BPS
```
Check: L=10 → ±5%; L=5 → 2000−500 = 1500 (15%); L=2 → 5000−500 = 4500 (45%) — matches the old README table.
For L=1: adverse = 9500 (95%), long liq ≈ 5% of entry. Fine.

Because the health test and this closed form can differ by rounding (and later by funding/fees), **the on-chain health test is
authoritative**; the stored `liq_price_e6` is informational and used by the liquidator for early triggering.

**Liquidation fee:** `fee = min(size × LIQUIDATION_FEE_BPS / BPS, max(eff, 0))`

## Worked examples (put these in unit tests)

1. **Long 10x, entry 150.000000** (`150_000_000`), margin 100 USDC → size 1000 USDC.
   - liq = 150 × 0.95 = **142.50** (`142_500_000`).
   - At 142.50: pnl = 1000 × (−7.5)/150 = −50 → eff = 50; maintenance = 1000×5% = 50 → **exactly at boundary: healthy** (`eff >= maintenance`). At 142.49 → liquidatable. (Pin this boundary in a test.)
2. **Short 5x, entry 200**, margin 100 → size 500. adverse 15% → liq = **230**. At 230: pnl = −500×30/200 = −75 → eff 25; maintenance 25 → boundary.
3. **Bad debt:** long 10x entry 150, price 130 → pnl = 1000×(−20)/150 = −133.33 → eff < 0 → fee 0, bad debt 33.33.
4. **Profit close:** long 5x, margin 100, entry 150 → price 165 (+10%) → pnl = +50 → payout 150.

## Edge cases / required tests

- `entry == 0` → error (never divide by zero).
- Overflow: max margin × 10 × price_delta fits `i128`; use `checked_mul`.
- Price scale mismatch (Pyth expo ≠ −8) handled in `oracle.rs`, not here.
- Fuzz: for random (entry, price, margin, leverage, side), assert `health ⇔ !liquidatable` consistent, and that liq price boundary matches the health test within 1 unit of rounding.
- Monotonicity: for a long, if liquidatable at price p then liquidatable at any p' < p.

## Funding (stretch, only if everything else is done)

Skew-based funding: `rate_bps_per_hour = k × (long_oi − short_oi) / (long_oi + short_oi)`, settled lazily on
`close/liquidate` using a `cumulative_funding_index` in `Market` and `entry_funding_index` in `Position`.
Adds an account field, a settle step, and test surface. **Default decision: skip in v1** and document (see `15`).
