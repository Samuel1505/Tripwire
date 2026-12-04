use anchor_lang::prelude::*;

#[event]
pub struct MarketInitialized {
    pub market: Pubkey,
    pub authority: Pubkey,
    pub market_id: u8,
    pub collateral_mint: Pubkey,
    pub pyth_feed_id: [u8; 32],
}

#[event]
pub struct MarketPaused {
    pub market: Pubkey,
    pub paused: bool,
}

#[event]
pub struct PositionOpened {
    pub market: Pubkey,
    pub trader: Pubkey,
    pub is_long: bool,
    pub margin: u64,
    pub size: u64,
    pub leverage: u8,
    pub entry_price_e6: u64,
    pub liq_price_e6: u64,
    pub slot: u64,
}

#[event]
pub struct PositionClosed {
    pub market: Pubkey,
    pub trader: Pubkey,
    pub exit_price_e6: u64,
    pub pnl: i128,
    pub payout: u64,
    pub slot: u64,
}

#[event]
pub struct Liquidated {
    pub market: Pubkey,
    pub trader: Pubkey,
    pub liquidator: Pubkey,
    pub price_e6: u64,
    pub fee: u64,
    pub to_insurance: u64,
    /// Loss beyond the posted margin (0 when the position still had margin left).
    pub bad_debt: u64,
    /// Part of `bad_debt` made good from the insurance fund.
    pub covered_by_insurance: u64,
    pub slot: u64,
}
