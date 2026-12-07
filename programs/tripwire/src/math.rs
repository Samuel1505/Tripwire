//! Pure integer margin math for the Tripwire perp (see `docs/06_MARGIN_MATH.md`).
//!
//! Rules this module enforces:
//! * No floats, no Anchor types, no panics on user-influenced inputs: every fallible step is `checked_*`
//!   and surfaces as [`MathError`] (the program maps it to `PerpError`).
//! * `i128`/`u128` intermediates; division is always the *last* step to limit rounding error.
//! * Every rounding decision goes **against the trader** (keeps the house solvent):
//!   - PnL uses floor division, so gains round down and losses round away from zero;
//!   - maintenance requirement and liquidation fee round up;
//!   - the informational liquidation price rounds toward the entry price (triggers slightly early).
//!
//! Units: margin/size/pnl/fees are USDC base units (1e6); prices are `price_e6` (USD × 1e6); rates are bps.

pub const BPS: u128 = 10_000;
pub const MAX_LEVERAGE: u8 = 10;
pub const MAINTENANCE_MARGIN_BPS: u128 = 500; // 5%
pub const LIQUIDATION_FEE_BPS: u128 = 250; // 2.5% of notional

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MathError {
    /// Arithmetic overflow / underflow / out-of-range conversion.
    Overflow,
    /// `entry_price_e6 == 0` (would divide by zero) or a zero price where a positive one is required.
    ZeroPrice,
    /// Leverage of 0, or one for which the maintenance margin already exceeds the initial margin.
    InvalidLeverage,
}

pub type MathResult<T> = Result<T, MathError>;

/// Ceiling division on `u128`. `d` must be non-zero (callers pass constants or checked values).
fn div_ceil_u128(n: u128, d: u128) -> MathResult<u128> {
    if d == 0 {
        return Err(MathError::Overflow);
    }
    // n + d - 1 can overflow only for absurd inputs; surface it as an error rather than wrapping.
    n.checked_add(d - 1)
        .map(|v| v / d)
        .ok_or(MathError::Overflow)
}

/// Notional size: `margin × leverage`.
pub fn notional(margin: u64, leverage: u8) -> MathResult<u64> {
    if leverage == 0 {
        return Err(MathError::InvalidLeverage);
    }
    margin
        .checked_mul(leverage as u64)
        .ok_or(MathError::Overflow)
}

/// Unrealized PnL in USDC base units.
///
/// `long : size × (price − entry) / entry`
/// `short: −size × (price − entry) / entry`
///
/// The numerator is computed in full and divided last, with **floor** division
/// (`div_euclid` by a positive divisor), i.e. gains round down and losses round away from zero.
pub fn unrealized_pnl(
    size: u64,
    entry_price_e6: u64,
    price_e6: u64,
    is_long: bool,
) -> MathResult<i128> {
    if entry_price_e6 == 0 {
        return Err(MathError::ZeroPrice);
    }
    let delta = (price_e6 as i128)
        .checked_sub(entry_price_e6 as i128)
        .ok_or(MathError::Overflow)?;
    let signed_delta = if is_long {
        delta
    } else {
        delta.checked_neg().ok_or(MathError::Overflow)?
    };
    let num = (size as i128)
        .checked_mul(signed_delta)
        .ok_or(MathError::Overflow)?;
    Ok(num.div_euclid(entry_price_e6 as i128))
}

/// Effective margin: `margin + pnl`. May be negative (bad debt).
pub fn effective_margin(margin: u64, pnl: i128) -> MathResult<i128> {
    (margin as i128).checked_add(pnl).ok_or(MathError::Overflow)
}

/// Maintenance requirement: `ceil(size × mm_bps / BPS)`.
pub fn maintenance_margin(size: u64, mm_bps: u128) -> MathResult<u128> {
    let num = (size as u128)
        .checked_mul(mm_bps)
        .ok_or(MathError::Overflow)?;
    div_ceil_u128(num, BPS)
}

/// Healthy iff `eff > 0 && eff >= maintenance`. Exactly at the boundary is healthy.
pub fn is_above_maintenance(margin: u64, pnl: i128, size: u64, mm_bps: u128) -> MathResult<bool> {
    let eff = effective_margin(margin, pnl)?;
    if eff <= 0 {
        return Ok(false);
    }
    let maint = maintenance_margin(size, mm_bps)?;
    // eff > 0 here, so the cast to u128 is lossless.
    Ok((eff as u128) >= maint)
}

/// Convenience: full health test straight from position parameters and a price.
pub fn is_healthy(
    margin: u64,
    size: u64,
    entry_price_e6: u64,
    price_e6: u64,
    is_long: bool,
    mm_bps: u128,
) -> MathResult<bool> {
    let pnl = unrealized_pnl(size, entry_price_e6, price_e6, is_long)?;
    is_above_maintenance(margin, pnl, size, mm_bps)
}

/// Informational liquidation price (UI + liquidator early trigger). The program's authority is the
/// health test above, not this closed form.
///
/// Derived exactly from the health test (`margin/size = 1/L`): a long is healthy iff
/// `price >= entry × (BPS·(L−1) + mm·L) / (BPS·L)`, a short iff `price <= entry × (BPS·(L+1) − mm·L) / (BPS·L)`.
/// For L ∈ {1, 2, 5, 10} this equals docs/06's `entry × (BPS ∓ (BPS/L − mm)) / BPS`; for other leverages it
/// avoids the truncation of `BPS / L` (e.g. 9x), which would otherwise shift the price by ~0.1%.
/// Rounds toward entry (long up, short down) so the liquidator triggers slightly early, never late.
pub fn liquidation_price(
    entry_price_e6: u64,
    leverage: u8,
    mm_bps: u128,
    is_long: bool,
) -> MathResult<u64> {
    if entry_price_e6 == 0 {
        return Err(MathError::ZeroPrice);
    }
    if leverage == 0 {
        return Err(MathError::InvalidLeverage);
    }
    let l = leverage as u128;
    let mm_l = mm_bps.checked_mul(l).ok_or(MathError::Overflow)?;
    // If maintenance >= initial margin (mm·L >= BPS) the position is liquidatable the moment it opens.
    if mm_l >= BPS {
        return Err(MathError::InvalidLeverage);
    }
    let denom = BPS.checked_mul(l).ok_or(MathError::Overflow)?;
    let entry = entry_price_e6 as u128;
    let liq = if is_long {
        let factor = BPS
            .checked_mul(l - 1)
            .and_then(|v| v.checked_add(mm_l))
            .ok_or(MathError::Overflow)?;
        div_ceil_u128(entry.checked_mul(factor).ok_or(MathError::Overflow)?, denom)?
    } else {
        let factor = BPS
            .checked_mul(l + 1)
            .and_then(|v| v.checked_sub(mm_l))
            .ok_or(MathError::Overflow)?;
        entry.checked_mul(factor).ok_or(MathError::Overflow)? / denom
    };
    u64::try_from(liq).map_err(|_| MathError::Overflow)
}

/// Liquidation fee: `min(ceil(size × fee_bps / BPS), max(eff, 0))`.
pub fn liquidation_fee(size: u64, fee_bps: u128, eff: i128) -> MathResult<u64> {
    let raw = div_ceil_u128(
        (size as u128)
            .checked_mul(fee_bps)
            .ok_or(MathError::Overflow)?,
        BPS,
    )?;
    let cap = if eff > 0 { eff as u128 } else { 0 };
    u64::try_from(raw.min(cap)).map_err(|_| MathError::Overflow)
}

/// Bad debt = `−eff` when the position is underwater, else 0.
pub fn bad_debt(eff: i128) -> MathResult<u64> {
    if eff >= 0 {
        return Ok(0);
    }
    let debt = eff.checked_neg().ok_or(MathError::Overflow)?;
    u64::try_from(debt).map_err(|_| MathError::Overflow)
}

/// Payout on a voluntary close: `max(margin + pnl, 0)` (PnL is implicitly clamped to ≥ −margin).
pub fn close_payout(margin: u64, pnl: i128) -> MathResult<u64> {
    let eff = effective_margin(margin, pnl)?;
    if eff <= 0 {
        return Ok(0);
    }
    u64::try_from(eff).map_err(|_| MathError::Overflow)
}

/// How a liquidated position's margin is split.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LiquidationSplit {
    /// Paid from the vault to the liquidator.
    pub fee: u64,
    /// Remaining margin credited to the insurance fund (`remaining − fee`).
    pub to_insurance: u64,
    /// Shortfall beyond the posted margin, absorbed by insurance first and then the house.
    pub bad_debt: u64,
}

/// Split a liquidated position's margin. `pnl` is the unrealized PnL at the liquidation price.
pub fn settle_liquidation(
    margin: u64,
    pnl: i128,
    size: u64,
    fee_bps: u128,
) -> MathResult<LiquidationSplit> {
    let eff = effective_margin(margin, pnl)?;
    let remaining = if eff > 0 {
        u64::try_from(eff).map_err(|_| MathError::Overflow)?
    } else {
        0
    };
    let fee = liquidation_fee(size, fee_bps, eff)?;
    let to_insurance = remaining.checked_sub(fee).ok_or(MathError::Overflow)?;
    Ok(LiquidationSplit {
        fee,
        to_insurance,
        bad_debt: bad_debt(eff)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const USDC: u64 = 1_000_000;
    const MM: u128 = MAINTENANCE_MARGIN_BPS;

    // ---------- worked example 1: long 10x, entry 150, margin 100 ----------

    #[test]
    fn ex1_notional_and_liq_price() {
        assert_eq!(notional(100 * USDC, 10), Ok(1000 * USDC));
        assert_eq!(
            liquidation_price(150_000_000, 10, MM, true),
            Ok(142_500_000)
        );
    }

    #[test]
    fn ex1_boundary_exactly_at_liq_is_healthy() {
        let size = 1000 * USDC;
        let pnl = unrealized_pnl(size, 150_000_000, 142_500_000, true).unwrap();
        assert_eq!(pnl, -50 * USDC as i128);
        let eff = effective_margin(100 * USDC, pnl).unwrap();
        assert_eq!(eff, 50 * USDC as i128);
        assert_eq!(maintenance_margin(size, MM), Ok(50 * USDC as u128));
        assert_eq!(is_above_maintenance(100 * USDC, pnl, size, MM), Ok(true)); // eff == maintenance
    }

    #[test]
    fn ex1_one_tick_below_liq_is_liquidatable() {
        // 142.49 is the doc's example; also pin the single-unit tick below the boundary.
        assert_eq!(
            is_healthy(100 * USDC, 1000 * USDC, 150_000_000, 142_490_000, true, MM),
            Ok(false)
        );
        assert_eq!(
            is_healthy(100 * USDC, 1000 * USDC, 150_000_000, 142_499_999, true, MM),
            Ok(false)
        );
        assert_eq!(
            is_healthy(100 * USDC, 1000 * USDC, 150_000_000, 142_500_000, true, MM),
            Ok(true)
        );
        assert_eq!(
            is_healthy(100 * USDC, 1000 * USDC, 150_000_000, 142_500_001, true, MM),
            Ok(true)
        );
    }

    // ---------- worked example 2: short 5x, entry 200, margin 100 ----------

    #[test]
    fn ex2_short_5x() {
        assert_eq!(notional(100 * USDC, 5), Ok(500 * USDC));
        assert_eq!(
            liquidation_price(200_000_000, 5, MM, false),
            Ok(230_000_000)
        );
        let pnl = unrealized_pnl(500 * USDC, 200_000_000, 230_000_000, false).unwrap();
        assert_eq!(pnl, -75 * USDC as i128);
        assert_eq!(effective_margin(100 * USDC, pnl), Ok(25 * USDC as i128));
        assert_eq!(maintenance_margin(500 * USDC, MM), Ok(25 * USDC as u128));
        assert_eq!(
            is_above_maintenance(100 * USDC, pnl, 500 * USDC, MM),
            Ok(true)
        ); // boundary: healthy
        assert_eq!(
            is_healthy(100 * USDC, 500 * USDC, 200_000_000, 230_000_001, false, MM),
            Ok(false)
        );
    }

    // ---------- worked example 3: bad debt ----------

    #[test]
    fn ex3_bad_debt() {
        let size = 1000 * USDC;
        let pnl = unrealized_pnl(size, 150_000_000, 130_000_000, true).unwrap();
        // exact value is -133_333_333.33; floor rounds against the trader.
        assert_eq!(pnl, -133_333_334);
        let eff = effective_margin(100 * USDC, pnl).unwrap();
        assert!(eff < 0);
        assert_eq!(is_above_maintenance(100 * USDC, pnl, size, MM), Ok(false));
        assert_eq!(liquidation_fee(size, LIQUIDATION_FEE_BPS, eff), Ok(0));
        // doc: bad debt 33.33 USDC
        assert_eq!(bad_debt(eff), Ok(33_333_334));
        let s = settle_liquidation(100 * USDC, pnl, size, LIQUIDATION_FEE_BPS).unwrap();
        assert_eq!(
            s,
            LiquidationSplit {
                fee: 0,
                to_insurance: 0,
                bad_debt: 33_333_334
            }
        );
    }

    // ---------- worked example 4: profit close ----------

    #[test]
    fn ex4_profit_close() {
        let size = notional(100 * USDC, 5).unwrap();
        let pnl = unrealized_pnl(size, 150_000_000, 165_000_000, true).unwrap();
        assert_eq!(pnl, 50 * USDC as i128);
        assert_eq!(close_payout(100 * USDC, pnl), Ok(150 * USDC));
    }

    // ---------- liquidation price table (docs/06) ----------

    #[test]
    fn liq_price_table() {
        let e = 150_000_000u64;
        assert_eq!(liquidation_price(e, 10, MM, true), Ok(142_500_000)); // -5%
        assert_eq!(liquidation_price(e, 5, MM, true), Ok(127_500_000)); // -15%
        assert_eq!(liquidation_price(e, 2, MM, true), Ok(82_500_000)); // -45%
        assert_eq!(liquidation_price(e, 10, MM, false), Ok(157_500_000)); // +5%
        assert_eq!(liquidation_price(e, 5, MM, false), Ok(172_500_000)); // +15%
        assert_eq!(liquidation_price(e, 2, MM, false), Ok(217_500_000)); // +45%
    }

    #[test]
    fn liq_price_leverage_1_is_95pct_away() {
        assert_eq!(liquidation_price(150_000_000, 1, MM, true), Ok(7_500_000)); // 5% of entry
        assert_eq!(
            liquidation_price(150_000_000, 1, MM, false),
            Ok(292_500_000)
        ); // 195%
    }

    #[test]
    fn liq_price_rounds_toward_entry() {
        // entry 1_000_001, L=10: exact long liq = 950_000.95 -> ceil 950_001; short = 1_050_001.05 -> floor 1_050_001
        assert_eq!(liquidation_price(1_000_001, 10, MM, true), Ok(950_001));
        assert_eq!(liquidation_price(1_000_001, 10, MM, false), Ok(1_050_001));
    }

    // ---------- fee / split ----------

    #[test]
    fn fee_is_capped_by_remaining_margin() {
        let size = 1000 * USDC;
        // uncapped fee = 2.5% * 1000 = 25 USDC
        assert_eq!(
            liquidation_fee(size, LIQUIDATION_FEE_BPS, 50 * USDC as i128),
            Ok(25 * USDC)
        );
        assert_eq!(
            liquidation_fee(size, LIQUIDATION_FEE_BPS, 10 * USDC as i128),
            Ok(10 * USDC)
        ); // capped
        assert_eq!(liquidation_fee(size, LIQUIDATION_FEE_BPS, 0), Ok(0));
        assert_eq!(liquidation_fee(size, LIQUIDATION_FEE_BPS, -1), Ok(0));
    }

    #[test]
    fn fee_rounds_up() {
        // size 1 base unit * 250bps = 0.025 -> ceil 1 (capped by eff)
        assert_eq!(liquidation_fee(1, LIQUIDATION_FEE_BPS, 5), Ok(1));
    }

    #[test]
    fn settle_liquidation_conserves_margin() {
        // long 10x entry 150, liquidated at 142.49: pnl floor ~ -50.0667, eff ~ 49.93
        let size = 1000 * USDC;
        let pnl = unrealized_pnl(size, 150_000_000, 142_490_000, true).unwrap();
        let s = settle_liquidation(100 * USDC, pnl, size, LIQUIDATION_FEE_BPS).unwrap();
        let eff = effective_margin(100 * USDC, pnl).unwrap();
        assert!(eff > 0 && s.bad_debt == 0);
        assert_eq!(s.fee as i128 + s.to_insurance as i128, eff); // fee + insurance == remaining margin
        assert_eq!(s.fee, 25 * USDC);
    }

    // ---------- rounding direction ----------

    #[test]
    fn pnl_rounds_against_trader() {
        // size 10, entry 3, price 4: long gain exact 3.33 -> floor 3 ; short loss exact -3.33 -> floor -4
        assert_eq!(unrealized_pnl(10, 3, 4, true), Ok(3));
        assert_eq!(unrealized_pnl(10, 3, 4, false), Ok(-4));
        // size 10, entry 3, price 2: long loss exact -3.33 -> -4 ; short gain exact 3.33 -> 3
        assert_eq!(unrealized_pnl(10, 3, 2, true), Ok(-4));
        assert_eq!(unrealized_pnl(10, 3, 2, false), Ok(3));
    }

    #[test]
    fn maintenance_rounds_up() {
        // 1 base unit * 5% = 0.05 -> 1
        assert_eq!(maintenance_margin(1, MM), Ok(1));
        assert_eq!(maintenance_margin(0, MM), Ok(0));
        assert_eq!(maintenance_margin(20, MM), Ok(1)); // exact
        assert_eq!(maintenance_margin(21, MM), Ok(2));
    }

    #[test]
    fn zero_pnl_at_entry() {
        assert_eq!(
            unrealized_pnl(1000 * USDC, 150_000_000, 150_000_000, true),
            Ok(0)
        );
        assert_eq!(
            unrealized_pnl(1000 * USDC, 150_000_000, 150_000_000, false),
            Ok(0)
        );
        assert_eq!(close_payout(100 * USDC, 0), Ok(100 * USDC));
    }

    // ---------- boundary / edge cases ----------

    #[test]
    fn entry_zero_is_an_error_not_a_panic() {
        assert_eq!(
            unrealized_pnl(1000, 0, 150_000_000, true),
            Err(MathError::ZeroPrice)
        );
        assert_eq!(unrealized_pnl(1000, 0, 0, false), Err(MathError::ZeroPrice));
        assert_eq!(
            liquidation_price(0, 10, MM, true),
            Err(MathError::ZeroPrice)
        );
        assert_eq!(is_healthy(1, 10, 0, 5, true, MM), Err(MathError::ZeroPrice));
    }

    #[test]
    fn leverage_bounds() {
        assert_eq!(notional(100, 0), Err(MathError::InvalidLeverage));
        assert_eq!(
            liquidation_price(1_000_000, 0, MM, true),
            Err(MathError::InvalidLeverage)
        );
        // 20x: initial margin 5% == maintenance 5% -> adverse 0 -> invalid
        assert_eq!(
            liquidation_price(1_000_000, 20, MM, true),
            Err(MathError::InvalidLeverage)
        );
        assert_eq!(
            liquidation_price(1_000_000, 50, MM, false),
            Err(MathError::InvalidLeverage)
        );
        assert!(liquidation_price(1_000_000, MAX_LEVERAGE, MM, true).is_ok());
    }

    #[test]
    fn overflow_is_an_error() {
        assert_eq!(notional(u64::MAX, 2), Err(MathError::Overflow));
        // u64::MAX size * (u64::MAX - 1) delta overflows i128 -> must error, not wrap
        assert_eq!(
            unrealized_pnl(u64::MAX, 1, u64::MAX, true),
            Err(MathError::Overflow)
        );
        assert_eq!(
            effective_margin(u64::MAX, i128::MAX),
            Err(MathError::Overflow)
        );
        assert_eq!(
            maintenance_margin(u64::MAX, u128::MAX),
            Err(MathError::Overflow)
        );
        assert_eq!(close_payout(u64::MAX, i128::MAX), Err(MathError::Overflow));
        assert_eq!(bad_debt(i128::MIN), Err(MathError::Overflow));
    }

    #[test]
    fn max_realistic_values_fit() {
        // 1e12 base units margin (1M USDC) at 10x, SOL $1000 -> $2000: must not overflow
        let size = notional(1_000_000 * USDC, 10).unwrap();
        let pnl = unrealized_pnl(size, 1_000_000_000, 2_000_000_000, true).unwrap();
        assert_eq!(pnl, size as i128); // +100%
        assert_eq!(close_payout(1_000_000 * USDC, pnl), Ok(11_000_000 * USDC));
    }

    #[test]
    fn close_payout_clamps_at_zero() {
        assert_eq!(close_payout(100 * USDC, -100 * USDC as i128), Ok(0));
        assert_eq!(close_payout(100 * USDC, -150 * USDC as i128), Ok(0));
        assert_eq!(close_payout(100 * USDC, -40 * USDC as i128), Ok(60 * USDC));
    }

    #[test]
    fn zero_or_negative_eff_is_never_healthy() {
        // size 0 => maintenance 0, but eff == 0 is still not healthy (eff > 0 required)
        assert_eq!(is_above_maintenance(100, -100, 0, MM), Ok(false));
        assert_eq!(is_above_maintenance(100, -101, 0, MM), Ok(false));
        assert_eq!(is_above_maintenance(100, -99, 0, MM), Ok(true));
    }

    // ---------- deterministic fuzz / property tests (no external RNG crate) ----------

    struct Rng(u64);
    impl Rng {
        fn next(&mut self) -> u64 {
            // xorshift64*
            self.0 ^= self.0 >> 12;
            self.0 ^= self.0 << 25;
            self.0 ^= self.0 >> 27;
            self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
        }
        fn range(&mut self, lo: u64, hi: u64) -> u64 {
            lo + self.next() % (hi - lo + 1)
        }
    }

    /// Independent, division-free restatement of the health test using exact rational cross-multiplication:
    /// eff*entry >= ceil-free maintenance*entry  with eff = margin + floor(num/entry).
    /// We recompute pnl via remainder arithmetic instead of `div_euclid` to cross-check it.
    fn reference_healthy(
        margin: u64,
        size: u64,
        entry: u64,
        price: u64,
        is_long: bool,
        mm: u128,
    ) -> bool {
        let delta = price as i128 - entry as i128;
        let d = if is_long { delta } else { -delta };
        let num = size as i128 * d;
        let e = entry as i128;
        let mut q = num / e; // truncates toward zero
        if num % e != 0 && num < 0 {
            q -= 1; // convert truncation to floor
        }
        let eff = margin as i128 + q;
        let maint = ((size as u128 * mm) + BPS - 1) / BPS;
        eff > 0 && (eff as u128) >= maint
    }

    #[test]
    fn health_matches_independent_reference() {
        let mut r = Rng(0x00C0_FFEE_1234_5678);
        for _ in 0..50_000 {
            let entry = r.range(1_000_000, 500_000_000);
            let price = r.range(1_000_000, 500_000_000);
            let margin = r.range(10 * USDC, 1_000_000 * USDC);
            let lev = r.range(1, 10) as u8;
            let is_long = r.next() % 2 == 0;
            let size = notional(margin, lev).unwrap();
            let got = is_healthy(margin, size, entry, price, is_long, MM).unwrap();
            assert_eq!(
                got,
                reference_healthy(margin, size, entry, price, is_long, MM),
                "{margin} {lev} {entry} {price} {is_long}"
            );
        }
    }

    /// Monotonicity: for a long, liquidatable at p => liquidatable at every p' < p.
    /// For a short, liquidatable at p => liquidatable at every p' > p.
    #[test]
    fn monotonicity_in_price() {
        let mut r = Rng(0xDEAD_BEEF_CAFE_F00D);
        for _ in 0..2_000 {
            let entry = r.range(1_000_000, 500_000_000);
            let margin = r.range(10 * USDC, 100_000 * USDC);
            let lev = r.range(1, 10) as u8;
            let size = notional(margin, lev).unwrap();
            for &is_long in &[true, false] {
                // sample an ordered ladder of prices, assert health never flips back as price moves adversely
                let mut prices: Vec<u64> =
                    (0..40).map(|_| r.range(1_000_000, 1_000_000_000)).collect();
                prices.sort_unstable();
                if !is_long {
                    prices.reverse(); // adverse direction for a short is upward; walk from high to low = favorable
                }
                // `prices` now runs from MOST adverse to LEAST adverse for the chosen side.
                // (long: ascending = least adverse last; short: descending = least adverse last)
                let mut seen_healthy = false;
                for &p in &prices {
                    let healthy = is_healthy(margin, size, entry, p, is_long, MM).unwrap();
                    if seen_healthy {
                        assert!(
                            healthy,
                            "health flipped back: long={is_long} entry={entry} p={p}"
                        );
                    }
                    seen_healthy |= healthy;
                }
            }
        }
    }

    /// Dense monotonicity sweep around a known boundary (guards off-by-one at the integer level).
    #[test]
    fn monotonicity_dense_around_boundary() {
        let (margin, entry, lev) = (100 * USDC, 150_000_000u64, 10u8);
        let size = notional(margin, lev).unwrap();
        let mut seen_healthy = false;
        for p in 142_000_000u64..=143_000_000 {
            let h = is_healthy(margin, size, entry, p, true, MM).unwrap();
            if seen_healthy {
                assert!(h, "long flipped back to liquidatable at {p}");
            }
            seen_healthy |= h;
        }
        assert!(seen_healthy);
        let mut seen_healthy = false;
        for p in (157_000_000u64..=158_000_000).rev() {
            let h = is_healthy(margin, size, entry, p, false, MM).unwrap();
            if seen_healthy {
                assert!(h, "short flipped back to liquidatable at {p}");
            }
            seen_healthy |= h;
        }
        assert!(seen_healthy);
    }

    /// The closed-form liquidation price and the integer health test agree to within the rounding of
    /// the two floor/ceil steps (<= 2 base units of effective margin, i.e. ceil(2*entry/size)+1 price units).
    #[test]
    fn liq_price_matches_health_boundary_within_rounding() {
        let mut r = Rng(0x1357_9BDF_2468_ACE0);
        for _ in 0..3_000 {
            let entry = r.range(1_000_000, 500_000_000);
            let margin = r.range(10 * USDC, 1_000_000 * USDC);
            let lev = r.range(1, 10) as u8;
            let size = notional(margin, lev).unwrap();
            let tol = (2u128 * entry as u128).div_ceil(size as u128) as u64 + 1;
            for &is_long in &[true, false] {
                let liq = liquidation_price(entry, lev, MM, is_long).unwrap();
                // locate the exact integer boundary by binary search (health is monotone in price).
                let (mut lo, mut hi): (u64, u64);
                if is_long {
                    // healthy at/above boundary. lo = unhealthy side, hi = healthy side
                    lo = 1u64;
                    hi = entry;
                    if is_healthy(margin, size, entry, lo, true, MM).unwrap() {
                        continue;
                    } // boundary below 1 unit
                    while hi - lo > 1 {
                        let mid = lo + (hi - lo) / 2;
                        if is_healthy(margin, size, entry, mid, true, MM).unwrap() {
                            hi = mid
                        } else {
                            lo = mid
                        }
                    }
                    let boundary = hi; // smallest healthy price
                    assert!(
                        boundary.abs_diff(liq) <= tol,
                        "long entry={entry} lev={lev} boundary={boundary} liq={liq} tol={tol}"
                    );
                } else {
                    // healthy at/below boundary. lo = healthy side, hi = unhealthy side
                    lo = entry;
                    hi = entry.saturating_mul(1000).min(u64::MAX / 2);
                    if is_healthy(margin, size, entry, hi, false, MM).unwrap() {
                        continue;
                    }
                    while hi - lo > 1 {
                        let mid = lo + (hi - lo) / 2;
                        if is_healthy(margin, size, entry, mid, false, MM).unwrap() {
                            lo = mid
                        } else {
                            hi = mid
                        }
                    }
                    let boundary = lo; // largest healthy price
                    assert!(
                        boundary.abs_diff(liq) <= tol,
                        "short entry={entry} lev={lev} boundary={boundary} liq={liq} tol={tol}"
                    );
                }
            }
        }
    }

    /// Every liquidation split conserves the posted margin: fee + to_insurance + (margin - remaining) ... i.e.
    /// fee + to_insurance == max(eff, 0) and bad_debt == max(-eff, 0).
    #[test]
    fn liquidation_split_conserves_value() {
        let mut r = Rng(0x0F0F_1234_ABCD_9876);
        for _ in 0..20_000 {
            let entry = r.range(1_000_000, 500_000_000);
            let price = r.range(1_000_000, 500_000_000);
            let margin = r.range(10 * USDC, 1_000_000 * USDC);
            let lev = r.range(1, 10) as u8;
            let is_long = r.next() % 2 == 0;
            let size = notional(margin, lev).unwrap();
            let pnl = unrealized_pnl(size, entry, price, is_long).unwrap();
            let eff = effective_margin(margin, pnl).unwrap();
            let s = settle_liquidation(margin, pnl, size, LIQUIDATION_FEE_BPS).unwrap();
            assert_eq!(s.fee as i128 + s.to_insurance as i128, eff.max(0));
            assert_eq!(s.bad_debt as i128, (-eff).max(0));
            assert!(s.fee as u128 <= size as u128 * LIQUIDATION_FEE_BPS / BPS + 1);
            // a position is never both profitable-at-close and bad-debt
            assert!(close_payout(margin, pnl).unwrap() as i128 == eff.max(0));
        }
    }

    /// PnL antisymmetry up to rounding: a long and a short on the same move differ by at most 1 unit in
    /// magnitude and both roundings favor the house (long_pnl + short_pnl <= 0).
    #[test]
    fn long_plus_short_pnl_never_positive() {
        let mut r = Rng(0x7777_AAAA_5555_3333);
        for _ in 0..20_000 {
            let entry = r.range(1_000_000, 500_000_000);
            let price = r.range(1_000_000, 500_000_000);
            let size = r.range(10 * USDC, 10_000_000 * USDC);
            let l = unrealized_pnl(size, entry, price, true).unwrap();
            let s = unrealized_pnl(size, entry, price, false).unwrap();
            assert!(l + s <= 0 && l + s >= -1, "l={l} s={s}");
        }
    }

    // ---------- test-vector export (shared with the TS integration tests) ----------

    fn vectors_path() -> std::path::PathBuf {
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/vectors.json")
    }

    fn build_vectors() -> serde_json::Value {
        use serde_json::json;
        let mut cases = Vec::new();

        // (name, margin, leverage, entry, price, is_long)
        let named: &[(&str, u64, u8, u64, u64, bool)] = &[
            (
                "ex1_long10x_at_liq_boundary",
                100 * USDC,
                10,
                150_000_000,
                142_500_000,
                true,
            ),
            (
                "ex1_long10x_one_below_boundary",
                100 * USDC,
                10,
                150_000_000,
                142_499_999,
                true,
            ),
            (
                "ex1_long10x_142.49",
                100 * USDC,
                10,
                150_000_000,
                142_490_000,
                true,
            ),
            (
                "ex2_short5x_at_liq_boundary",
                100 * USDC,
                5,
                200_000_000,
                230_000_000,
                false,
            ),
            (
                "ex2_short5x_one_above_boundary",
                100 * USDC,
                5,
                200_000_000,
                230_000_001,
                false,
            ),
            (
                "ex3_long10x_bad_debt",
                100 * USDC,
                10,
                150_000_000,
                130_000_000,
                true,
            ),
            (
                "ex4_long5x_profit_close",
                100 * USDC,
                5,
                150_000_000,
                165_000_000,
                true,
            ),
            ("flat_long2x", 100 * USDC, 2, 150_000_000, 150_000_000, true),
            (
                "flat_short10x",
                100 * USDC,
                10,
                150_000_000,
                150_000_000,
                false,
            ),
        ];
        let mut all: Vec<(String, u64, u8, u64, u64, bool)> = named
            .iter()
            .map(|(n, m, l, e, p, s)| (n.to_string(), *m, *l, *e, *p, *s))
            .collect();
        let mut r = Rng(0x5EED_5EED_5EED_5EED);
        for i in 0..40 {
            all.push((
                format!("rand_{i:02}"),
                r.range(10 * USDC, 100_000 * USDC),
                r.range(1, 10) as u8,
                r.range(20_000_000, 400_000_000),
                r.range(20_000_000, 400_000_000),
                r.next() % 2 == 0,
            ));
        }

        for (name, margin, lev, entry, price, is_long) in all {
            let size = notional(margin, lev).unwrap();
            let pnl = unrealized_pnl(size, entry, price, is_long).unwrap();
            let eff = effective_margin(margin, pnl).unwrap();
            let split = settle_liquidation(margin, pnl, size, LIQUIDATION_FEE_BPS).unwrap();
            cases.push(json!({
                "name": name,
                "input": { "margin": margin.to_string(), "leverage": lev, "entry_price_e6": entry.to_string(),
                           "price_e6": price.to_string(), "is_long": is_long },
                "expected": {
                    "size": size.to_string(),
                    "pnl": pnl.to_string(),
                    "effective_margin": eff.to_string(),
                    "maintenance_margin": maintenance_margin(size, MM).unwrap().to_string(),
                    "healthy": is_above_maintenance(margin, pnl, size, MM).unwrap(),
                    "liq_price_e6": liquidation_price(entry, lev, MM, is_long).unwrap().to_string(),
                    "close_payout": close_payout(margin, pnl).unwrap().to_string(),
                    "liq_fee": split.fee.to_string(),
                    "liq_to_insurance": split.to_insurance.to_string(),
                    "bad_debt": split.bad_debt.to_string(),
                }
            }));
        }
        json!({
            "_comment": "Generated by `EXPORT_VECTORS=1 cargo test -p tripwire export_vectors`. Amounts are decimal strings (u64/i128 safe for JS).",
            "constants": { "bps": BPS.to_string(), "max_leverage": MAX_LEVERAGE,
                           "maintenance_margin_bps": MM.to_string(), "liquidation_fee_bps": LIQUIDATION_FEE_BPS.to_string() },
            "cases": cases,
        })
    }

    /// Regenerate with `EXPORT_VECTORS=1 cargo test -p tripwire export_vectors`.
    #[test]
    fn export_vectors() {
        if std::env::var("EXPORT_VECTORS").is_ok() {
            let path = vectors_path();
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            let mut s = serde_json::to_string_pretty(&build_vectors()).unwrap();
            s.push('\n');
            std::fs::write(&path, s).unwrap();
        }
    }

    /// The committed vectors.json must match what the code produces today (so the TS tests can trust it).
    #[test]
    fn vectors_json_is_current() {
        let on_disk = std::fs::read_to_string(vectors_path())
            .expect("tests/vectors.json missing: run `EXPORT_VECTORS=1 cargo test -p tripwire export_vectors`");
        let on_disk: serde_json::Value = serde_json::from_str(&on_disk).unwrap();
        assert_eq!(
            on_disk,
            build_vectors(),
            "stale vectors.json: re-run export_vectors"
        );
    }
}
