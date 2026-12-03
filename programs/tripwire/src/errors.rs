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
}
