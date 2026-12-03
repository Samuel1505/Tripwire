//! Tripwire: single-market (SOL-USD) isolated-margin perpetual on Solana.
//! Day 0: only the pure integer math module exists; instructions land on Day 1+ (see docs/05_PROGRAM_SPEC.md).
pub mod errors;
pub mod instructions;
pub mod math;

use anchor_lang::prelude::*;

declare_id!("4KRx8xUTZNBnbtR5KFn8hm36XBHBeYpLqvjSwiUjtcoA");

#[program]
pub mod tripwire {
    use super::*;

    /// Temporary no-op so the scaffold builds and exports an IDL. Removed when `initialize_market` lands (Day 1).
    pub fn ping(_ctx: Context<Ping>) -> Result<()> {
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Ping {}
