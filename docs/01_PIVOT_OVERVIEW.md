# 01 — Pivot Overview

## Where we are

PerpHinge today:
- **Hook** (`PerpHingeHook.sol`, ~630 lines): a Uniswap v4 hook on Unichain Sepolia implementing long/short perps up to 10x, funding (mark = pool TWAP vs index = Pyth), insurance fund, $1M OI cap.
- **Reactive contract** (`PerpHingeReactive.sol`): on Reactive Lasna, tracks positions and triggers `autoLiquidate` via an authenticated callback when the price crosses a band (0.5% early buffer, bounded scan, rotating cursor).
- **Evidence:** 20/20 live trails, callback 2–3 Unichain blocks after the price event; demo feed + demo token.
- Built for the **Reactive Omni Buildathon** ("Every Second Counts" track).

## Why pivot

The Solana hackathon requires a product **on Solana**. Judging criterion #3 is "a reason it belongs on Solana". The existing
project cannot satisfy that. The core *idea* (event-driven liquidations, authority re-check on-chain, measured latency) does
transfer, so we keep the idea and rebuild the implementation natively.

## What stays (ideas, constants, discipline)

| Kept | Where it lives now | Where it goes |
|---|---|---|
| Max leverage 10x, maintenance margin 5%, liquidation fee 2.5%, OI cap | `PerpMath.sol` | Rust constants in the program |
| PnL / margin-health formulas | `PerpMath.sol` | `math.rs` (re-implemented, integer, tested) |
| Liquidation price formula `1/L − MM` | `PerpHingeReactive.sol` | `math.rs` + used by liquidator for early triggering |
| "Program re-checks, trigger is untrusted" | Hook `autoLiquidate` | `liquidate` instruction re-reads Pyth |
| 0.5% early-trigger buffer | RSC | Liquidator config |
| Bounded, fair scanning | RSC rotating cursor | Liquidator work queue (priority by distance-to-liquidation) |
| Evidence CSVs + reproducible latency table | `evidence/`, `latency.py` | Same approach, new CSVs |
| Honest README with limitations | README | Same standard |

## What goes away

| Dropped | Why |
|---|---|
| Uniswap v4 pool, hook callbacks, TWAP mark price | No Uniswap on Solana path; mark = oracle price in v1 |
| Reactive Network RSC / callback proxy / REACT reserve | Solana has no equivalent; trigger moves off-chain |
| Funding from mark-vs-index premium | Needs a market-derived mark. v1: skip or simple skew funding (stretch) |
| Solidity/Foundry toolchain | Replaced by Anchor/Rust |

## What is new (must be written during the hackathon)

1. Anchor program: market, vault, positions, open/close/liquidate, insurance fund.
2. Pyth integration on Solana (`PriceUpdateV2`, staleness + confidence checks).
3. Event-driven liquidator with latency measurement on Solana.
4. Web UI with wallet connect (the "real user" surface the old project lacked).
5. Devnet deployment, evidence trails, demo video, README.

## The new pitch (draft)

> **Liquidations you can watch happen in real time.** A SOL-USD perp where every position carries a visible, on-chain
> liquidation band, and an event-driven liquidator closes underwater positions within a measured number of slots of the
> price update — with the program itself re-verifying the Pyth price, so a bad trigger can never liquidate a healthy trader.

Be honest about the framing shift: on Solana keeper bots already exist and are fast. The old pitch "no keeper bot" does **not**
transfer. The new value is **transparency + measured latency + safety by on-chain re-check + a trader-facing product**.
See `19_DIFFERENTIATORS.md` for how to sharpen the wedge.

## Who is the user

- **Primary:** a retail Solana trader who wants simple SOL perps with clear risk (sees exactly where they get liquidated, and why).
- **Secondary:** a protocol/risk person who wants a reference for event-driven, verifiable liquidations (open source, measured).

State this explicitly in the README and demo; judges look for "a real user and problem".

## Success definition

By 8 Dec 4pm ET: a judge can open the live devnet UI, connect a wallet, get test USDC, open a leveraged SOL position, see its
liquidation price, and watch the liquidator close an underwater position — with every claim backed by tx signatures.
