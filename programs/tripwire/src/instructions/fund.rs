use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::{constants::*, errors::PerpError, state::Market};

#[derive(Accounts)]
pub struct Fund<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut, seeds = [MARKET_SEED, &[market.market_id]], bump = market.bump,
        has_one = authority @ PerpError::Unauthorized,
        has_one = vault @ PerpError::InvalidVault
    )]
    pub market: Account<'info, Market>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        mut,
        constraint = authority_token.mint == market.collateral_mint @ PerpError::InvalidMint,
        constraint = authority_token.owner == authority.key() @ PerpError::Unauthorized
    )]
    pub authority_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

fn transfer_in(ctx: &Context<Fund>, amount: u64) -> Result<()> {
    require!(amount > 0, PerpError::InvalidParams);
    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            Transfer {
                from: ctx.accounts.authority_token.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.authority.to_account_info(),
            },
        ),
        amount,
    )
}

pub fn handle_fund_house(ctx: Context<Fund>, amount: u64) -> Result<()> {
    let m = &mut ctx.accounts.market;
    m.house_liquidity = m
        .house_liquidity
        .checked_add(amount)
        .ok_or(PerpError::MathOverflow)?;
    transfer_in(&ctx, amount)
}

pub fn handle_fund_insurance(ctx: Context<Fund>, amount: u64) -> Result<()> {
    let m = &mut ctx.accounts.market;
    m.insurance_fund = m
        .insurance_fund
        .checked_add(amount)
        .ok_or(PerpError::MathOverflow)?;
    transfer_in(&ctx, amount)
}
