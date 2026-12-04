use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub authority: Pubkey,
    pub market_id: u8,
    pub collateral_mint: Pubkey,
    pub vault: Pubkey,
    pub pyth_feed_id: [u8; 32],
    pub max_leverage: u8,
    pub maintenance_margin_bps: u16,
    pub liquidation_fee_bps: u16,
    pub max_price_age_secs: u64,
    pub max_conf_bps: u16,
    /// Cap on `long_oi + short_oi` (notional, USDC base units).
    pub max_oi: u64,
    pub long_oi: u64,
    pub short_oi: u64,
    /// Vault funds owned by the house (counterparty to every trader).
    pub house_liquidity: u64,
    /// Vault funds earmarked for bad debt.
    pub insurance_fund: u64,
    pub paused: bool,
    pub bump: u8,
    pub vault_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub market: Pubkey,
    pub trader: Pubkey,
    pub is_long: bool,
    /// USDC locked.
    pub margin: u64,
    /// Notional = margin * leverage.
    pub size: u64,
    pub leverage: u8,
    pub entry_price_e6: u64,
    /// Informational (UI + liquidator early trigger); `liquidate` recomputes health from the live price.
    pub liq_price_e6: u64,
    pub opened_slot: u64,
    pub opened_ts: i64,
    pub bump: u8,
}
