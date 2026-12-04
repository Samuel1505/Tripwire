# 07 — Oracle: Pyth on Solana

Why: the old project could not use live Pyth (stale testnet feed, Hermes auth). On Solana Pyth is a first-class citizen, so
**live prices on devnet are the single biggest upgrade over the old demo** — no demo feed needed.

## Model (pull oracle)

- Prices are published off-chain to **Hermes** (HTTP/WebSocket). To use one on-chain you post a **`PriceUpdateV2`** account
  (verified via the Pyth Solana Receiver program) in the same transaction (or just before) as your instruction, then your
  program reads it.
- Also, Pyth runs **sponsored push feeds** that keep common feeds (e.g. SOL/USD) updated at fixed account addresses
  (verified 2026-12-03: see the table below).

Two integration options:

| Option | How | Pros | Cons |
|---|---|---|---|
| A. **Pull + post in-tx** | Client fetches update from Hermes, builds receiver ixs to post `PriceUpdateV2`, then calls our ix | Freshest price; the liquidation tx carries its own proof | More client code; larger txs |
| B. **Read push-feed account** | Program reads the sponsored feed account | Simplest; matches "watch account for changes" liquidator design | Update cadence not under our control; verify devnet freshness |

**Decision:** build `oracle.rs` to accept a `PriceUpdateV2` account (works for both A and B since push feeds are
`PriceUpdateV2`-shaped: verified, same owner and layout). Start with B on devnet for speed of development; add A if freshness is a problem.

## Program-side read (sketch; API verified against `pyth-solana-receiver-sdk` 2.0.0 source, see table below)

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

SOL/USD feed id (hex): `0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d`: verified 2026-12-03 (see the table below).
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

## Verified on 2026-12-03 (resolved VERIFY items)

Checked against live devnet RPC, the Hermes API, and the published crate source, not from memory.

| Item | Result |
|---|---|
| **SOL/USD feed id** | `0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d` (`Crypto.SOL/USD`, confirmed via `hermes.pyth.network/v2/price_feeds`). Same id on devnet and mainnet. |
| **Devnet SOL/USD feed account** | **`7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`** = PDA of the Pyth push oracle `pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT` with seeds `[shard_id: u16 LE = 0, feed_id]`. On devnet: owner `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ` (receiver program), 134 bytes, `verification_level = Full`, feed id matches. Other shards also exist (1: `6bWEn5B8eJCRAek5acd3R7d4Sx3e7JWvt84srqqfYgt`, ~3 min old; 2: `BvsVtB5ykG1wUY9EMvgqkzBQQX67jhMCPzRPhGh7FYDb`, **stale by ~2.4 years, never use**). Use shard 0. |
| **Update cadence (devnet shard 0)** | Measured ~60 s: 3 distinct `publish_time`s with deltas **33 s, 32 s**. So updates land about every 32-33 s. |
| **Consequence for `max_price_age_secs`** | The 30 s default in `05`/`07` would reject valid prices roughly every other window. Use **60** (the cap in Safety rule 1). Cadence is not under our control, so this is a limit on how fast the liquidator can see price moves (option B). |
| **Receiver/push program ids** | Default build of the SDK: receiver `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`, push oracle `pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT`. The `pro-compatible` cargo feature switches to different ids; do not enable it. |
| **SDK version vs Anchor** | `pyth-solana-receiver-sdk 2.0.0` (published 2026-06-15) depends on `anchor-lang ^1.0.2` -> pair it with **Anchor 1.2.2** (pinned). `1.1.0` needs anchor-lang `^0.32.1`, `1.0.0` needs `^0.31.1`: do not mix. |
| **`get_price_no_older_than`** | `pub fn get_price_no_older_than(&self, clock: &Clock, maximum_age: u64, feed_id: &FeedId) -> Result<Price, GetPriceError>` where `FeedId = [u8; 32]`, `Price { price: i64, conf: u64, exponent: i32, publish_time: i64 }`. Requires `VerificationLevel::Full`. Returns `GetPriceError` (not an Anchor error): map it with `map_err`. Helper: `get_feed_id_from_hex(&str) -> Result<FeedId, GetPriceError>` (accepts a `0x` prefix). |
| **Staleness check is one-sided** | The SDK only checks `publish_time + maximum_age >= clock.unix_timestamp`. A `publish_time` in the *future* passes. Add our own guard in `oracle.rs` (reject `publish_time > now + small_skew`). |
| **Hermes availability** | `GET /v2/price_feeds` works unauthenticated (200). `GET /v2/updates/price/latest` returns **401** on both `hermes.pyth.network` and `hermes-beta.pyth.network`. Option A (fetch and post a price update in the same tx) needs an API key / provider, so **option B (read the shard-0 push feed) is the decision**. Same 401 problem the old EVM project hit. |
| **Price at check time** | Feed read ~66.04 USD (conf ~0.031) with ~20 s age; the price level is whatever the feed says at the time, and the demo must show live values, not assumed ones. |

Reproduce: derive the PDA with `PublicKey.findProgramAddressSync([u16le(shard), feedId], pushOracle)`, then `getAccountInfo` on devnet. Layout of the 134-byte account: 8 discriminator, 32 `write_authority`, 1 `verification_level` (`Full`; `Partial` takes 2 bytes), 32 `feed_id`, 8 `price`, 8 `conf`, 4 `exponent`, 8 `publish_time`, then `prev_publish_time`, `ema_price`, `ema_conf`, `posted_slot`.

## Open verification list

- [x] Devnet SOL/USD push feed account address + typical update interval (see table above)
- [x] `pyth-solana-receiver-sdk` version compatible with the pinned Anchor version (2.0.0 with Anchor 1.2.2)
- [x] Hermes public endpoint availability / rate limits (updates endpoint is 401; use push feed)
- [x] `get_price_no_older_than` exact signature
- [x] Confirm `Account<PriceUpdateV2>` deserializes the real shard-0 account inside our instructions: done 2026-12-04 on a local validator that cloned the live devnet account (`--clone 7UVimff...`): `open_position` + `close_position`, long and short, entry 67.987748 USD, invariant held. A devnet-cluster run is still pending the deploy (needs devnet SOL).
