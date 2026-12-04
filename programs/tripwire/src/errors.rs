use crate::math::MathError;
use anchor_lang::prelude::*;

#[error_code]
pub enum PerpError {
    MarketPaused,
    InvalidLeverage,
    MarginTooSmall,
    ExceedsOpenInterestCap,
    InsufficientHouseLiquidity,
    StalePrice,
    PriceConfidenceTooWide,
    InvalidPriceFeed,
    NotLiquidatable,
    MathOverflow,
    Unauthorized,
    InvalidMint,
    InvalidVault,
    /// `initialize_market` parameters out of range.
    InvalidParams,
}

/// Map pure-math errors onto program errors.
pub fn map_math(e: MathError) -> Error {
    match e {
        MathError::Overflow => error!(PerpError::MathOverflow),
        MathError::ZeroPrice => error!(PerpError::InvalidPriceFeed),
        MathError::InvalidLeverage => error!(PerpError::InvalidLeverage),
    }
}
