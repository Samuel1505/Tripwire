//! Pyth read + normalization (docs/07). The oracle account is always the typed `Account<PriceUpdateV2>`
//! (owner + discriminator enforced by Anchor); this module adds staleness, future-dating, confidence,
//! feed-identity and positivity checks and returns the price in 1e6 scale.
use crate::{constants::MAX_FUTURE_SKEW_SECS, errors::PerpError, math::BPS};
use anchor_lang::prelude::*;
use pyth_solana_receiver_sdk::error::GetPriceError;

/// The oracle account type every instruction takes. Default build: the Pyth `PriceUpdateV2` (owner + discriminator
/// enforced by Anchor). `demo-oracle` build (separate, labelled program id): an authority-controlled `DemoPrice`.
#[cfg(not(feature = "demo-oracle"))]
pub type PriceAccount = pyth_solana_receiver_sdk::price_update::PriceUpdateV2;
#[cfg(feature = "demo-oracle")]
pub type PriceAccount = crate::demo::DemoPrice;

/// Convert a Pyth `price * 10^exponent` to `price_e6` (USD * 1e6), rounding down.
/// Returns `None` for non-positive prices, overflow, or a result of zero.
pub fn normalize_to_e6(price: i64, exponent: i32) -> Option<u64> {
    if price <= 0 {
        return None;
    }
    let shift = exponent.checked_add(6)?;
    let p = price as u128;
    let v = if shift >= 0 {
        p.checked_mul(10u128.checked_pow(u32::try_from(shift).ok()?)?)?
    } else {
        p / 10u128.checked_pow(u32::try_from(shift.checked_neg()?).ok()?)?
    };
    u64::try_from(v).ok().filter(|v| *v > 0)
}

/// `conf / price <= max_conf_bps / BPS`, in integers.
pub fn confidence_ok(price: i64, conf: u64, max_conf_bps: u16) -> bool {
    if price <= 0 {
        return false;
    }
    (conf as u128)
        .checked_mul(BPS)
        .zip((price as u128).checked_mul(max_conf_bps as u128))
        .is_some_and(|(l, r)| l <= r)
}

/// Read one price for use in a whole instruction (never read twice, docs/07 rule 6).
pub fn read_price_e6(
    price_update: &PriceAccount,
    feed_id: &[u8; 32],
    max_age_secs: u64,
    max_conf_bps: u16,
    clock: &Clock,
) -> Result<u64> {
    let p = price_update
        .get_price_no_older_than(clock, max_age_secs, feed_id)
        .map_err(|e| match e {
            GetPriceError::PriceTooOld => error!(PerpError::StalePrice),
            _ => error!(PerpError::InvalidPriceFeed), // mismatched feed id, insufficient verification, ...
        })?;
    // The SDK only rejects old prices; also reject ones stamped in the future.
    require!(
        p.publish_time <= clock.unix_timestamp.saturating_add(MAX_FUTURE_SKEW_SECS),
        PerpError::StalePrice
    );
    require!(p.price > 0, PerpError::InvalidPriceFeed);
    require!(
        confidence_ok(p.price, p.conf, max_conf_bps),
        PerpError::PriceConfidenceTooWide
    );
    normalize_to_e6(p.price, p.exponent).ok_or_else(|| error!(PerpError::InvalidPriceFeed))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_common_exponents() {
        assert_eq!(normalize_to_e6(15_012_345_678, -8), Some(150_123_456)); // SOL $150.12345678
        assert_eq!(normalize_to_e6(15_012_345, -5), Some(150_123_450));
        assert_eq!(normalize_to_e6(150, 0), Some(150_000_000));
        assert_eq!(normalize_to_e6(150_123_456, -6), Some(150_123_456));
        assert_eq!(normalize_to_e6(3, 2), Some(300_000_000));
    }

    #[test]
    fn rounds_down() {
        assert_eq!(normalize_to_e6(199, -8), Some(1)); // 1.99 in 1e6 scale -> 1
        assert_eq!(normalize_to_e6(1_999, -8), Some(19));
        assert_eq!(normalize_to_e6(100_000_099, -8), Some(1_000_000));
    }

    #[test]
    fn rejects_bad_values() {
        assert_eq!(normalize_to_e6(0, -8), None);
        assert_eq!(normalize_to_e6(-5, -8), None);
        assert_eq!(normalize_to_e6(1, -40), None); // divisor overflow -> None, never a panic
        assert_eq!(normalize_to_e6(i64::MAX, 30), None); // multiplication overflow
        assert_eq!(normalize_to_e6(i64::MAX, i32::MAX), None);
        assert_eq!(normalize_to_e6(1, i32::MIN), None);
    }

    #[test]
    fn confidence_boundaries() {
        // 1% of 100.00000000 = 1.0 -> conf 1e8 exactly at the limit is accepted, one more is not
        assert!(confidence_ok(10_000_000_000, 100_000_000, 100));
        assert!(!confidence_ok(10_000_000_000, 100_000_001, 100));
        assert!(!confidence_ok(0, 0, 100));
        assert!(!confidence_ok(-1, 0, 100));
        assert!(confidence_ok(1, 0, 0));
    }
}
