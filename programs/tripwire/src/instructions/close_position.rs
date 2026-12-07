use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::{
    constants::*,
    errors::{map_math, PerpError},
    events::PositionClosed,
    math, oracle,
    state::{Market, Position},
};

#[derive(Accounts)]
pub struct ClosePosition<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(
        mut, seeds = [MARKET_SEED, &[market.market_id]], bump = market.bump,
        has_one = vault @ PerpError::InvalidVault
    )]
    pub market: Account<'info, Market>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    /// Rent returns to the trader. Seeds bind the position to (market, trader) so nobody else can close it.
    #[account(
        mut, close = trader,
        seeds = [POSITION_SEED, market.key().as_ref(), trader.key().as_ref()], bump = position.bump,
        has_one = market, has_one = trader
    )]
    pub position: Account<'info, Position>,
    #[account(
        mut,
        constraint = trader_token.mint == market.collateral_mint @ PerpError::InvalidMint,
        constraint = trader_token.owner == trader.key() @ PerpError::Unauthorized
    )]
    pub trader_token: Account<'info, TokenAccount>,
    pub price_update: Account<'info, crate::oracle::PriceAccount>,
    pub token_program: Program<'info, Token>,
}

/// Allowed while paused (pause blocks opens only).
pub fn handle_close_position(ctx: Context<ClosePosition>) -> Result<()> {
    let market = &mut ctx.accounts.market;
    let position = &ctx.accounts.position;

    let clock = Clock::get()?;
    let price_e6 = oracle::read_price_e6(
        &ctx.accounts.price_update,
        &market.pyth_feed_id,
        market.max_price_age_secs,
        market.max_conf_bps,
        &clock,
    )?;

    let pnl = math::unrealized_pnl(
        position.size,
        position.entry_price_e6,
        price_e6,
        position.is_long,
    )
    .map_err(map_math)?;
    let wanted = math::close_payout(position.margin, pnl).map_err(map_math)?;

    // v1 is under-collateralized in extreme moves: never pay more than margin + house liquidity (docs/05).
    let max_payout = position
        .margin
        .checked_add(market.house_liquidity)
        .ok_or(PerpError::MathOverflow)?;
    let payout = wanted.min(max_payout);

    // House takes the trader's loss / pays the trader's profit. vault' = vault - payout keeps the invariant.
    market.house_liquidity = market
        .house_liquidity
        .checked_add(position.margin)
        .and_then(|v| v.checked_sub(payout))
        .ok_or(PerpError::MathOverflow)?;
    if position.is_long {
        market.long_oi = market
            .long_oi
            .checked_sub(position.size)
            .ok_or(PerpError::MathOverflow)?;
    } else {
        market.short_oi = market
            .short_oi
            .checked_sub(position.size)
            .ok_or(PerpError::MathOverflow)?;
    }

    // State is final before the CPI; the vault PDA authority is the market PDA.
    if payout > 0 {
        let seeds: &[&[u8]] = &[MARKET_SEED, &[market.market_id], &[market.bump]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.trader_token.to_account_info(),
                    authority: market.to_account_info(),
                },
                &[seeds],
            ),
            payout,
        )?;
    }

    emit!(PositionClosed {
        market: market.key(),
        trader: position.trader,
        exit_price_e6: price_e6,
        pnl,
        payout,
        slot: clock.slot,
    });
    Ok(())
}
