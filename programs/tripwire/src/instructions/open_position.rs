use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::{
    constants::*,
    errors::{map_math, PerpError},
    events::PositionOpened,
    math, oracle,
    state::{Market, Position},
};

#[derive(Accounts)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(
        mut, seeds = [MARKET_SEED, &[market.market_id]], bump = market.bump,
        has_one = vault @ PerpError::InvalidVault
    )]
    pub market: Account<'info, Market>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    /// One position per trader per market: `init` fails if it already exists.
    #[account(
        init, payer = trader, space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), trader.key().as_ref()], bump
    )]
    pub position: Account<'info, Position>,
    #[account(
        mut,
        constraint = trader_token.mint == market.collateral_mint @ PerpError::InvalidMint,
        constraint = trader_token.owner == trader.key() @ PerpError::Unauthorized
    )]
    pub trader_token: Account<'info, TokenAccount>,
    /// Typed on purpose: Anchor enforces owner (Pyth receiver) + discriminator. Never an UncheckedAccount.
    pub price_update: Account<'info, crate::oracle::PriceAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_open_position(
    ctx: Context<OpenPosition>,
    is_long: bool,
    margin: u64,
    leverage: u8,
) -> Result<()> {
    let market = &mut ctx.accounts.market;
    require!(!market.paused, PerpError::MarketPaused);
    require!(
        leverage >= 1 && leverage <= market.max_leverage,
        PerpError::InvalidLeverage
    );
    require!(margin >= MIN_MARGIN, PerpError::MarginTooSmall);

    // One oracle read, one price for every computation below.
    let clock = Clock::get()?;
    let price_e6 = oracle::read_price_e6(
        &ctx.accounts.price_update,
        &market.pyth_feed_id,
        market.max_price_age_secs,
        market.max_conf_bps,
        &clock,
    )?;

    let size = math::notional(margin, leverage).map_err(map_math)?;

    let new_total_oi = market
        .long_oi
        .checked_add(market.short_oi)
        .and_then(|v| v.checked_add(size))
        .ok_or(PerpError::MathOverflow)?;
    require!(
        new_total_oi <= market.max_oi,
        PerpError::ExceedsOpenInterestCap
    );

    // The house must be able to cover a ~50% favourable move on this position (docs/05 solvency bound).
    let required_house = size
        .checked_mul(HOUSE_COVERAGE_K)
        .ok_or(PerpError::MathOverflow)?;
    require!(
        market.house_liquidity >= required_house,
        PerpError::InsufficientHouseLiquidity
    );

    let liq_price_e6 = math::liquidation_price(
        price_e6,
        leverage,
        market.maintenance_margin_bps as u128,
        is_long,
    )
    .map_err(map_math)?;

    // State first, then the token CPI.
    let position = &mut ctx.accounts.position;
    position.market = market.key();
    position.trader = ctx.accounts.trader.key();
    position.is_long = is_long;
    position.margin = margin;
    position.size = size;
    position.leverage = leverage;
    position.entry_price_e6 = price_e6;
    position.liq_price_e6 = liq_price_e6;
    position.opened_slot = clock.slot;
    position.opened_ts = clock.unix_timestamp;
    position.bump = ctx.bumps.position;

    if is_long {
        market.long_oi = market
            .long_oi
            .checked_add(size)
            .ok_or(PerpError::MathOverflow)?;
    } else {
        market.short_oi = market
            .short_oi
            .checked_add(size)
            .ok_or(PerpError::MathOverflow)?;
    }

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            Transfer {
                from: ctx.accounts.trader_token.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.trader.to_account_info(),
            },
        ),
        margin,
    )?;

    emit!(PositionOpened {
        market: market.key(),
        trader: position.trader,
        is_long,
        margin,
        size,
        leverage,
        entry_price_e6: price_e6,
        liq_price_e6,
        slot: clock.slot,
    });
    Ok(())
}
