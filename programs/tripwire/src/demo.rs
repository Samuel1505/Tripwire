//! DEMO ORACLE: compiled only with `--features demo-oracle` and deployed as a *separate* program id.
//! Real SOL will not move 5% during a demo, so the demo market reads a price that ANY wallet may set, within bounds
//! (so a judge can trigger a liquidation from the UI with no server-held key).
//! Every check in `oracle::read_price_e6` (staleness, future-dating, confidence, feed id, positivity) still runs
//! against this account; only the account type differs. Label it "DEMO ORACLE: controlled price" everywhere.
use anchor_lang::prelude::*;
use pyth_solana_receiver_sdk::{error::GetPriceError, price_update::Price};

use crate::errors::PerpError;

pub const DEMO_PRICE_SEED: &[u8] = b"demo_price";
/// Demo prices use the same `price * 10^-8` representation as Pyth.
pub const DEMO_EXPONENT: i32 = -8;
/// On-chain bounds for the publicly settable demo price (USD * 1e6) and confidence (<= 5% of price).
pub const DEMO_MIN_PRICE_E6: u64 = 50_000_000;
pub const DEMO_MAX_PRICE_E6: u64 = 300_000_000;

#[account]
#[derive(InitSpace)]
pub struct DemoPrice {
    pub authority: Pubkey,
    pub feed_id: [u8; 32],
    pub price: i64,
    pub conf: u64,
    pub exponent: i32,
    pub publish_time: i64,
}

impl DemoPrice {
    /// Same contract as `PriceUpdateV2::get_price_no_older_than`, so `oracle.rs` is shared.
    pub fn get_price_no_older_than(
        &self,
        clock: &Clock,
        maximum_age: u64,
        feed_id: &[u8; 32],
    ) -> std::result::Result<Price, GetPriceError> {
        if self.feed_id != *feed_id {
            return Err(GetPriceError::MismatchedFeedId);
        }
        let max_age = i64::try_from(maximum_age).unwrap_or(i64::MAX);
        if self.publish_time.saturating_add(max_age) < clock.unix_timestamp {
            return Err(GetPriceError::PriceTooOld);
        }
        Ok(Price {
            price: self.price,
            conf: self.conf,
            exponent: self.exponent,
            publish_time: self.publish_time,
        })
    }
}

/// price_e6 (USD * 1e6) -> Pyth-style value at exponent -8.
pub fn e6_to_e8(v: u64) -> Option<i64> {
    i64::try_from((v as u128).checked_mul(100)?).ok()
}

#[derive(Accounts)]
pub struct InitDemoPrice<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(init, payer = authority, space = 8 + DemoPrice::INIT_SPACE, seeds = [DEMO_PRICE_SEED], bump)]
    pub demo_price: Account<'info, DemoPrice>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetDemoPrice<'info> {
    /// Any signer: this is a public demo oracle (test funds only), bounded by `DEMO_MIN/MAX_PRICE_E6`.
    pub authority: Signer<'info>,
    #[account(mut, seeds = [DEMO_PRICE_SEED], bump)]
    pub demo_price: Account<'info, DemoPrice>,
}

pub fn handle_init_demo_price(ctx: Context<InitDemoPrice>, feed_id: [u8; 32]) -> Result<()> {
    let d = &mut ctx.accounts.demo_price;
    d.authority = ctx.accounts.authority.key();
    d.feed_id = feed_id;
    d.price = 0;
    d.conf = 0;
    d.exponent = DEMO_EXPONENT;
    d.publish_time = 0;
    Ok(())
}

/// Stamps `publish_time` with the cluster clock, so staleness still means something.
pub fn handle_set_demo_price(
    ctx: Context<SetDemoPrice>,
    price_e6: u64,
    conf_e6: u64,
) -> Result<()> {
    require!(
        (DEMO_MIN_PRICE_E6..=DEMO_MAX_PRICE_E6).contains(&price_e6),
        PerpError::InvalidParams
    );
    require!(
        (conf_e6 as u128) * 20 <= price_e6 as u128,
        PerpError::InvalidParams
    ); // conf <= 5% of price
    let d = &mut ctx.accounts.demo_price;
    d.price = e6_to_e8(price_e6).ok_or(PerpError::MathOverflow)?;
    d.conf = u64::try_from(
        (conf_e6 as u128)
            .checked_mul(100)
            .ok_or(PerpError::MathOverflow)?,
    )
    .map_err(|_| error!(PerpError::MathOverflow))?;
    d.exponent = DEMO_EXPONENT;
    d.publish_time = Clock::get()?.unix_timestamp;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn clock(now: i64) -> Clock {
        Clock {
            unix_timestamp: now,
            ..Clock::default()
        }
    }
    fn dp(feed: [u8; 32], publish_time: i64) -> DemoPrice {
        DemoPrice {
            authority: Pubkey::default(),
            feed_id: feed,
            price: 15_000_000_000,
            conf: 1,
            exponent: -8,
            publish_time,
        }
    }

    #[test]
    fn same_semantics_as_pyth_read() {
        let f = [7u8; 32];
        assert!(dp(f, 1_000)
            .get_price_no_older_than(&clock(1_030), 30, &f)
            .is_ok()); // exactly at max age
        assert_eq!(
            dp(f, 1_000)
                .get_price_no_older_than(&clock(1_031), 30, &f)
                .unwrap_err(),
            GetPriceError::PriceTooOld
        );
        assert_eq!(
            dp(f, 1_000)
                .get_price_no_older_than(&clock(1_000), 30, &[8u8; 32])
                .unwrap_err(),
            GetPriceError::MismatchedFeedId
        );
    }

    #[test]
    fn demo_bounds_are_sane() {
        assert!(DEMO_MIN_PRICE_E6 < 142_490_000 && 150_000_000 < DEMO_MAX_PRICE_E6); // trail prices stay valid
        assert!(DEMO_MAX_PRICE_E6 as u128 * 100 <= i64::MAX as u128); // always representable at exponent -8
    }

    #[test]
    fn e6_to_e8_scaling() {
        assert_eq!(e6_to_e8(150_000_000), Some(15_000_000_000));
        assert_eq!(e6_to_e8(u64::MAX), None); // would overflow i64: rejected, not wrapped
    }
}
