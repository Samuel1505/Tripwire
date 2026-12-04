# Devnet deployment record

Recorded 2026-12-04 (devnet). Everything here is on **devnet** with a **throwaway** deployer; collateral is a **TEST mint, not real USDC**.

| Item | Value |
|---|---|
| Deployer / upgrade authority | `HLMUFpx2jbJgSqmWsG8vz4uJBLKw7hazRessdPbN2Xjk` (throwaway, keypair outside the repo) |
| Main program (real Pyth) | `4KRx8xUTZNBnbtR5KFn8hm36XBHBeYpLqvjSwiUjtcoA` |
| Main deploy tx / slot | `5yU3c4Y8HS8LW8EHcqtn3toxZGJrnzUJRxA1FE1rzsif2ZeXMLGEegGTdxaT2MPUxy4NbqijaA7d4qjWDPdjwoRM` / 529356065 |
| Main binary sha256 | `10c94faee744fdb067953f9000c82bfd5d9222cc45d66cf021f7bf17ba5feb64` (270,256 bytes; contains no demo-oracle code) |
| Main IDL | published (`anchor idl init`) |
| **DEMO ORACLE** program | `HUUnSG7f7LQXiUthuYP3r25E3jvyLHRczR7mNciAoY5s` (built with `--features demo-oracle`; the controlled price can be set by any signer within $50–$300, see the upgrade note at the bottom) |
| Demo deploy tx / slot | `3NMx4Udwn39xi2kWWuRNvB5NLRqLBB7yZkmNUSAu1ZQL3woAE6Ahsf5bXN39u5AFLakWM5BNt3kXh521iMBN9qzN` / 529356191 |
| Demo binary sha256 | `50fdce9fa2fdb34497f13a3c21261b120f7553458d0d7af05ecc7604195d08ec` (283,960 bytes) |
| Demo IDL | **not published on-chain** (`anchor idl init` failed twice with a generic plan error); build it locally: `anchor idl build -o target/idl/tripwire_demo.json -- --features demo-oracle` |
| Collateral mint (TEST, 6 decimals) | `GREGMHR1DzhLD7T1fik6nEW2AQvuWWG64ioMYXyY7AGU` |
| Main market (id 0, real Pyth SOL/USD shard 0 `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`) | market `8hCLvzsuWkVy6c5bfXt6BscWFGaPGJJmCXgVKCLcmQsS`, vault `3uxqciaLNpZcELr6vnavRV1JUDXfeR9BXozktzgmcVzz`; `max_price_age_secs = 60`, house 50,000, insurance 5,000, max OI 100,000 (test USDC) |
| Demo market (id 0 on the demo program) | market `7pYHyS9WZxHEbK2xaifXocmGXXhnYmraXVCNvjZRwt6Z`, vault `APBqUGnkQ2GDrEdxE6GHURoG1erCU5Pa3FcrKSmGBypr`, controlled price account `438uTgSSAXMjzH5Bz4ivytwkwXwsmnJaEErLw7nR9D6A`; `max_price_age_secs = 120` |

## Live runs so far (see the CSVs in this folder for every signature and slot)

- `smoke_devnet.csv`: open + close on the **real Pyth** main market, long 5x and short 10x; both returned the full margin and the accounting invariant held.
  Prices read from the live feed at ~67.3 USD (entry 67.32812 and 67.418799). These are observed values, not assumptions.
- `smoke_devnet.csv` (demo program rows): open + close against the controlled price.
- `manual_liquidation_devnet.csv`: demo market, long 10x opened at a controlled 150, a `liquidate` attempt **refused while healthy**
  (`NotLiquidatable`), controlled price set to 142.49, `liquidate` succeeded: fee 25 USDC to the liquidator, 24.933333 USDC to insurance,
  position closed, vault == margins + house + insurance.

Latency figures: see `latency_summary.md` (60 trails, generated from `trails.csv` + `liquidations.csv` by `liquidator/latency.py`).

## Demo-oracle upgrade (2026-12-04)

`set_demo_price` is now callable by **any signer** (no authority key anywhere; the UI button works for judges), bounded on-chain:
price $50–$300, confidence ≤ 5% of price. Same oracle freshness/confidence checks still apply in `open/close/liquidate`.
Demo binary upgraded in place (same program id `HUUnSG7f7LQXiUthuYP3r25E3jvyLHRczR7mNciAoY5s`),
sha256 `2a82eff5a29f9d1c7a79e9a8664fe4a31973b7e1683b0dae7b348bd295bf3055`, upgrade tx `5M4pATrr8UTwgeFoMAjdSUw78W66DZiD6811q4dPnZP4ansGRhyNjppZ3mcCLiLCeSbwJQ2w9w2C8iKMoQQm1crV`.
Verified on devnet: a freshly generated, non-authority keypair set the price to $151 (`5MV7rWmi…`); $400 was rejected (InvalidParams).
The main (real-Pyth) program is unchanged (sha256 `10c94fae…eb64`).
