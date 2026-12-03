# 07 — Oracle: Pyth on Solana

Why: the old project could not use live Pyth (stale testnet feed, Hermes auth). On Solana Pyth is a first-class citizen, so
**live prices on devnet are the single biggest upgrade over the old demo** — no demo feed needed.

## Model (pull oracle)

- Prices are published off-chain to **Hermes** (HTTP/WebSocket). To use one on-chain you post a **`PriceUpdateV2`** account
  (verified via the Pyth Solana Receiver program) in the same transaction (or just before) as your instruction, then your
  program reads it.
- Also, Pyth runs **sponsored push feeds** that keep common feeds (e.g. SOL/USD) updated at fixed account addresses
  (**VERIFY** current addresses/availability on devnet and the update cadence).

Two integration options:

| Option | How | Pros | Cons |
|---|---|---|---|
| A. **Pull + post in-tx** | Client fetches update from Hermes, builds receiver ixs to post `PriceUpdateV2`, then calls our ix | Freshest price; the liquidation tx carries its own proof | More client code; larger txs |
| B. **Read push-feed account** | Program reads the sponsored feed account | Simplest; matches "watch account for changes" liquidator design | Update cadence not under our control; verify devnet freshness |

**Decision:** build `oracle.rs` to accept a `PriceUpdateV2` account (works for both A and B since push feeds are
`PriceUpdateV2`-shaped — **VERIFY**). Start with B on devnet for speed of development; add A if freshness is a problem.

## Program-side read (sketch; **VERIFY exact API for the pinned `pyth-solana-receiver-sdk` version**)

```rust
use pyth_solana_receiver_sdk::price_update::{PriceUpdateV2, get_feed_id_from_hex};

pub fn read_price_e6(
    price_update: &Account<PriceUpdateV2>,
    feed_id: &[u8; 32],
    max_age_secs: u64,
    max_conf_bps: u16,
) -> Result<u64> {
    let clock = Clock::get()?;
    let p = price_update.get_price_no_older_than(&clock, max_age_secs, feed_id)
        .map_err(|_| error!(PerpError::StalePrice))?;
    // p.price: i64, p.conf: u64, p.exponent: i32
    require!(p.price > 0, PerpError::InvalidPriceFeed);
    // confidence: conf/price <= max_conf_bps
    require!((p.conf as u128) * 10_000 <= (p.price as u128) * (max_conf_bps as u128),
             PerpError::PriceConfidenceTooWide);
    // normalize to 1e6: price * 10^(exponent) * 1e6
    let e = p.exponent + 6;   // typically -8 + 6 = -2  → divide by 100
    let v = if e >= 0 { (p.price as u128).checked_mul(10u128.pow(e as u32)) }
            else { Some((p.price as u128) / 10u128.pow((-e) as u32)) }
            .ok_or(error!(PerpError::MathOverflow))?;
    Ok(v as u64)
}
```

## Feed id

SOL/USD feed id (hex): **VERIFY** at https://pyth.network/developers/price-feed-ids — I recall
`0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d` for SOL/USD; do not trust memory, confirm.
Store the feed id in `Market` and **assert the update's feed id equals it** (prevents passing a different asset's price).

## Safety rules (non-negotiable)

1. **Staleness:** `max_price_age_secs` ≤ 60 (start 30). Stale → revert.
2. **Confidence:** reject when `conf/price` above `max_conf_bps` (start 100 = 1%). Wide confidence = unreliable.
3. **Feed identity:** feed id must match `Market.pyth_feed_id`.
4. **Account ownership:** the price account must be owned by the Pyth receiver program (Anchor's `Account<PriceUpdateV2>` enforces owner/discriminator — keep that typed, never use `UncheckedAccount` for the oracle).
5. **Positive price only.**
6. Use the same price in a single instruction for all computations (no second read).
7. Liquidator must not be able to choose *which* valid price: it can only supply a valid fresh one; that's fine because any
   valid fresh Pyth price is "truth". (Be aware of price-update ordering within the staleness window; mitigate with a short
   max age. Document as a known limitation.)

## Liquidator side

- Watch the feed account: `connection.onAccountChange(feedPubkey, cb, 'confirmed')` and decode with the Pyth SDK
  (`@pythnetwork/pyth-solana-receiver`) **VERIFY** package/version.
- Also optionally stream from Hermes SSE/WebSocket for earlier sight of price moves than on-chain posting (advanced; if used,
  the liquidation tx must post that update itself so the program sees it).

## Local testing

- `anchor test` local validator has no Pyth. Options: (1) clone the Pyth receiver program + a price account from devnet with
  `[[test.validator.clone]]` in `Anchor.toml`; (2) a **test-only** `mock_oracle` program/account writing a `PriceUpdateV2`-shaped
  account (gate behind a `cfg(feature = "test-oracle")`; **never ship it enabled on devnet**). Pick (2) for deterministic
  tests of boundaries, then run devnet trails against real Pyth.

## Open verification list

- [ ] Devnet SOL/USD push feed account address + typical update interval
- [ ] `pyth-solana-receiver-sdk` version compatible with the pinned Anchor version
- [ ] Hermes public endpoint availability / rate limits (old project hit 401 on the EVM Hermes; check for Solana use)
- [ ] `get_price_no_older_than` exact signature
