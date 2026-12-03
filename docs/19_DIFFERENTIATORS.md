# 19 — Differentiators: Picking the Wedge

The hackathon says: *"Pick one wedge and make it excellent."* A generic "Solana perp DEX" will not stand out against Drift,
Jupiter Perps, Flash etc. Our edge must be narrow, demonstrable in 90 seconds, and honest.

## The wedge (recommended)

> **Verifiable, event-driven liquidations — visible to the trader and measurable by everyone.**

Three concrete claims, each backed by something on screen:

1. **Visible risk:** every position shows its liquidation price and a live health bar (UI) and stores `liq_price` on-chain.
   *Proof:* UI screenshot + account data on Explorer.
2. **Safe by construction:** `liquidate` is permissionless and **re-verifies Pyth on-chain**; a wrong/malicious trigger reverts and can't hurt a healthy trader.
   *Proof:* the `NotLiquidatable` revert demo + tests.
3. **Measured speed:** an open-source event-driven liquidator with a published latency distribution (slots and ms, N ≥ 20), reproducible from CSVs.
   *Proof:* evidence table + `latency.py`.

## The strongest add-on (if time allows): polling vs event-driven comparison

Run two liquidators on the same positions: a naive 1 s / 5 s polling keeper vs ours. Report delta in slots and the
**exposure window** (price move between line-cross and liquidation). The old project explicitly lacked this comparison
("no comparison against a slower system was measured"). On Solana we can do it cheaply, and it turns "faster" from a claim into data.
Do it only after the core loop is shipped.

## Candidate extra wedges (pick at most one add-on)

| Idea | Value | Cost | Verdict |
|---|---|---|---|
| **Liquidation dashboard** (public feed of liquidations + latency stats) | Strong "risk dashboard / infrastructure" category fit; low cost | Low | **Do (it is the feed already in the UI)** |
| Partial liquidations | Better trader outcomes | Medium (math+tests) | Maybe, post-core |
| Skew-based funding | Real perp mechanism | Medium | Cut by default |
| Prediction market | Different product | High | No |
| Copy-trading / social | Consumer category | High | No |
| "Trigger demo price drop" button on demo market | Judge can cause a liquidation themselves | Low | **Do** — best demo UX |
| Telegram/Discord alert when your position nears liquidation | Real-user value, tiny effort | Low | Nice-to-have |

## Real user and problem statements (use verbatim in README/video, adjust to taste)

- **User:** an on-chain retail trader who uses 3–10x leverage on SOL.
- **Problem:** liquidation is a black box — you don't know exactly where it triggers, how fast the engine reacts, or whether the
  trigger was legitimate. Slow keepers also leave protocols exposed to bad debt.
- **Solution:** a perp where the danger zone is explicit, the liquidation is provably legitimate (on-chain Pyth re-check), and
  response time is measured and public.

## Why Solana (judges ask)

Short slots + cheap tx + native Pyth + PDA-per-position + permissionless keepers. See `03`. Avoid generic "fast and cheap" alone:
tie each to a specific feature of this design.

## What NOT to claim

- Not "faster than Drift/Jupiter/anyone" (unmeasured).
- Not "no keepers needed" (we run a keeper; the point is it's permissionless, open-source and measured).
- Not "secure/audited/production-ready".
- Not "mainnet live" unless it is, with caps.

## Name

**Tripwire** (decided 3 Dec 2026). Formerly PerpHinge. Rationale: the liquidation band is a line the price crosses, and the
liquidator fires the moment it does. Tagline: *"Know your tripwire."*

- Use "Tripwire (formerly PerpHinge)" in the README header and say in the lineage note that the old project was a different chain and stack.
- Before publishing, check for clashes: GitHub, X handle, domains (`.xyz`/`.app`), Solana projects on Solscan. "Tripwire" is an established name in the security industry, so avoid implying any link to it.
- Program and crate name: `tripwire`. Repo: `~/Desktop/dev/Tripwire`.
