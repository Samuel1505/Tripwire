use anchor_lang::prelude::*;

use crate::{constants::*, errors::PerpError, events::MarketPaused, state::Market};

#[derive(Accounts)]
pub struct SetPaused<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut, seeds = [MARKET_SEED, &[market.market_id]], bump = market.bump,
        has_one = authority @ PerpError::Unauthorized
    )]
    pub market: Account<'info, Market>,
}

/// Blocks `open_position` only; `close_position` and `liquidate` stay enabled.
pub fn handle_set_paused(ctx: Context<SetPaused>, paused: bool) -> Result<()> {
    ctx.accounts.market.paused = paused;
    emit!(MarketPaused {
        market: ctx.accounts.market.key(),
        paused
    });
    Ok(())
}
