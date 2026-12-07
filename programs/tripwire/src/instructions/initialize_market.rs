use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{constants::*, errors::PerpError, events::MarketInitialized, math, state::Market};

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct InitializeMarketParams {
    pub market_id: u8,
    pub pyth_feed_id: [u8; 32],
    pub max_leverage: u8,
    pub maintenance_margin_bps: u16,
    pub liquidation_fee_bps: u16,
    pub max_price_age_secs: u64,
    pub max_conf_bps: u16,
    pub max_oi: u64,
}

#[derive(Accounts)]
#[instruction(params: InitializeMarketParams)]
pub struct InitializeMarket<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(constraint = collateral_mint.decimals == COLLATERAL_DECIMALS @ PerpError::InvalidMint)]
    pub collateral_mint: Account<'info, Mint>,
    #[account(
        init, payer = authority, space = 8 + Market::INIT_SPACE,
        seeds = [MARKET_SEED, &[params.market_id]], bump
    )]
    pub market: Account<'info, Market>,
    /// Vault token account; the market PDA is its authority so only this program can move funds out.
    #[account(
        init, payer = authority,
        seeds = [VAULT_SEED, market.key().as_ref()], bump,
        token::mint = collateral_mint, token::authority = market
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize_market(
    ctx: Context<InitializeMarket>,
    params: InitializeMarketParams,
) -> Result<()> {
    require!(
        params.max_leverage >= 1 && params.max_leverage <= math::MAX_LEVERAGE,
        PerpError::InvalidParams
    );
    // Maintenance must be strictly below initial margin at max leverage, or positions would open liquidatable.
    require!(
        params.maintenance_margin_bps > 0
            && (params.maintenance_margin_bps as u128) * (params.max_leverage as u128) < math::BPS,
        PerpError::InvalidParams
    );
    require!(
        params.liquidation_fee_bps as u128 <= math::BPS / 4,
        PerpError::InvalidParams
    ); // <= 25% of notional
    require!(
        params.max_price_age_secs >= 1 && params.max_price_age_secs <= MAX_PRICE_AGE_CEILING_SECS,
        PerpError::InvalidParams
    );
    require!(
        params.max_conf_bps as u128 <= math::BPS,
        PerpError::InvalidParams
    );
    require!(params.max_oi > 0, PerpError::InvalidParams);

    let market = &mut ctx.accounts.market;
    market.authority = ctx.accounts.authority.key();
    market.market_id = params.market_id;
    market.collateral_mint = ctx.accounts.collateral_mint.key();
    market.vault = ctx.accounts.vault.key();
    market.pyth_feed_id = params.pyth_feed_id;
    market.max_leverage = params.max_leverage;
    market.maintenance_margin_bps = params.maintenance_margin_bps;
    market.liquidation_fee_bps = params.liquidation_fee_bps;
    market.max_price_age_secs = params.max_price_age_secs;
    market.max_conf_bps = params.max_conf_bps;
    market.max_oi = params.max_oi;
    market.long_oi = 0;
    market.short_oi = 0;
    market.house_liquidity = 0;
    market.insurance_fund = 0;
    market.paused = false;
    market.bump = ctx.bumps.market;
    market.vault_bump = ctx.bumps.vault;

    emit!(MarketInitialized {
        market: market.key(),
        authority: market.authority,
        market_id: market.market_id,
        collateral_mint: market.collateral_mint,
        pyth_feed_id: market.pyth_feed_id,
    });
    Ok(())
}
