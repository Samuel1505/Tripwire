use anchor_lang::prelude::*;

#[constant]
pub const MARKET_SEED: &[u8] = b"market";
#[constant]
pub const VAULT_SEED: &[u8] = b"vault";
#[constant]
pub const POSITION_SEED: &[u8] = b"position";

/// Dust floor: 10 USDC (6 decimals).
#[constant]
pub const MIN_MARGIN: u64 = 10_000_000;
/// A new position's notional may not exceed `house_liquidity / HOUSE_COVERAGE_K` (docs/05 "Solvency bound").
#[constant]
pub const HOUSE_COVERAGE_K: u64 = 2;
/// Collateral must have 6 decimals (USDC or our labelled test mint).
pub const COLLATERAL_DECIMALS: u8 = 6;
/// Sanity ceiling for `Market.max_price_age_secs`. Operational value is 60 (docs/07, feed updates ~every 32 s on devnet);
/// the ceiling is looser so integration tests can use fixed-time oracle fixtures.
pub const MAX_PRICE_AGE_CEILING_SECS: u64 = 3_600;
/// Reject oracle prices stamped more than this far in the future (the SDK's staleness check is one-sided).
pub const MAX_FUTURE_SKEW_SECS: i64 = 10;
