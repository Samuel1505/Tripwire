use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::{
    constants::*,
    errors::{map_math, PerpError},
    events::Liquidated,
    math, oracle,
    state::{Market, Position},
};

/// Permissionless. The caller supplies a price account, but the program re-reads and re-validates it: the
/// off-chain liquidator is only a trigger, `liquidate` reverts unless the position is unhealthy at the live price.
#[derive(Accounts)]
pub struct Liquidate<'info> {
    #[account(mut)]
    pub liquidator: Signer<'info>,
    #[account(
        mut, seeds = [MARKET_SEED, &[market.market_id]], bump = market.bump,
        has_one = vault @ PerpError::InvalidVault
    )]
    pub market: Account<'info, Market>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    /// Position rent goes to the liquidator (a small extra incentive).
    #[account(
        mut, close = liquidator,
        seeds = [POSITION_SEED, market.key().as_ref(), position.trader.as_ref()], bump = position.bump,
        has_one = market
    )]
    pub position: Account<'info, Position>,
    #[account(
        mut,
        constraint = liquidator_token.mint == market.collateral_mint @ PerpError::InvalidMint,
        constraint = liquidator_token.owner == liquidator.key() @ PerpError::Unauthorized
    )]
    pub liquidator_token: Account<'info, TokenAccount>,
    pub price_update: Account<'info, crate::oracle::PriceAccount>,
    pub token_program: Program<'info, Token>,
}

/// Allowed while paused.
pub fn handle_liquidate(ctx: Context<Liquidate>) -> Result<()> {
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
    // Authoritative health test. Healthy => revert; the whole tx unwinds so there is no state change.
    require!(
        !math::is_above_maintenance(
            position.margin,
            pnl,
            position.size,
            market.maintenance_margin_bps as u128
        )
        .map_err(map_math)?,
        PerpError::NotLiquidatable
    );

    let split = math::settle_liquidation(
        position.margin,
        pnl,
        position.size,
        market.liquidation_fee_bps as u128,
    )
    .map_err(map_math)?;
    let eff = math::effective_margin(position.margin, pnl).map_err(map_math)?;
    let remaining: u64 = if eff > 0 {
        u64::try_from(eff).map_err(|_| error!(PerpError::MathOverflow))?
    } else {
        0
    };

    // Accounting (vault' = vault - fee; position margin leaves the sum):
    //  * house keeps what the trader lost out of the margin: margin - remaining
    //  * remaining margin after the liquidator's fee goes to the insurance fund
    //  * bad debt = loss beyond the posted margin. Nothing physical exists to collect it, so the house's
    //    mark-to-market shortfall is made whole from the insurance fund, as far as it reaches.
    let covered = split.bad_debt.min(market.insurance_fund);
    market.house_liquidity = market
        .house_liquidity
        .checked_add(
            position
                .margin
                .checked_sub(remaining)
                .ok_or(PerpError::MathOverflow)?,
        )
        .and_then(|v| v.checked_add(covered))
        .ok_or(PerpError::MathOverflow)?;
    market.insurance_fund = market
        .insurance_fund
        .checked_sub(covered)
        .and_then(|v| v.checked_add(split.to_insurance))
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

    if split.fee > 0 {
        let seeds: &[&[u8]] = &[MARKET_SEED, &[market.market_id], &[market.bump]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.liquidator_token.to_account_info(),
                    authority: market.to_account_info(),
                },
                &[seeds],
            ),
            split.fee,
        )?;
    }

    emit!(Liquidated {
        market: market.key(),
        trader: position.trader,
        liquidator: ctx.accounts.liquidator.key(),
        price_e6,
        fee: split.fee,
        to_insurance: split.to_insurance,
        bad_debt: split.bad_debt,
        covered_by_insurance: covered,
        slot: clock.slot,
    });
    Ok(())
}
