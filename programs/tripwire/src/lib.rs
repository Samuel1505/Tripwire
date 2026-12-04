//! Tripwire: single-market (SOL-USD) isolated-margin perpetual on Solana (docs/05_PROGRAM_SPEC.md).
//! Day 2: adds permissionless `liquidate`.
pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod math;
pub mod oracle;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("4KRx8xUTZNBnbtR5KFn8hm36XBHBeYpLqvjSwiUjtcoA");

#[program]
pub mod tripwire {
    use super::*;

    pub fn initialize_market(ctx: Context<InitializeMarket>, params: InitializeMarketParams) -> Result<()> {
        instructions::initialize_market::handle_initialize_market(ctx, params)
    }

    pub fn fund_house(ctx: Context<Fund>, amount: u64) -> Result<()> {
        instructions::fund::handle_fund_house(ctx, amount)
    }

    pub fn fund_insurance(ctx: Context<Fund>, amount: u64) -> Result<()> {
        instructions::fund::handle_fund_insurance(ctx, amount)
    }

    pub fn set_paused(ctx: Context<SetPaused>, paused: bool) -> Result<()> {
        instructions::set_paused::handle_set_paused(ctx, paused)
    }

    pub fn open_position(ctx: Context<OpenPosition>, is_long: bool, margin: u64, leverage: u8) -> Result<()> {
        instructions::open_position::handle_open_position(ctx, is_long, margin, leverage)
    }

    pub fn close_position(ctx: Context<ClosePosition>) -> Result<()> {
        instructions::close_position::handle_close_position(ctx)
    }

    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        instructions::liquidate::handle_liquidate(ctx)
    }
}
