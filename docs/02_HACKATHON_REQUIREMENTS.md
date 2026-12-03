# 02 — Hackathon Requirements

Source: https://hackathons.solana.com/hackathons/perps-and-prediction-markets

## Facts

- **Name:** Perps and Prediction Markets. One week to build. **$50K** main track pool (Solana Foundation). Sponsor bounties are judged/paid separately.
- **Submissions close:** Tuesday 8 December, **4:00pm ET** (that is 21:00 UTC on 8 Dec; convert to your local time and set an alarm — **aim to submit 6+ hours early**).
- **Judging:** through 15 December; winners announced on the site, contacted through the site for payout.
- Resources: Solana Playground (browser IDE + AI assistant), launch video on the page.

## What to build (our slot)

Category: **Perpetuals → margin and risk engines, liquidations and keepers.**
Pick one wedge and make it excellent. Our wedge: **transparent, event-driven, verifiable liquidations** (see `19`).

## Judging (one question)

> Could this be a real product that people will actually use?

| Criterion | What judges look for | What we show |
|---|---|---|
| Real user and problem | Who is this for and what hurts | Retail trader: opaque liquidations; quick, safe SOL perps |
| Working end-to-end demo | Not slides; it works | Live devnet UI + tx signatures + recorded video |
| Reason it belongs on Solana | Uses Solana's strengths | Sub-second slots, Pyth pull oracle, cheap txs enable per-update liquidation; Anchor PDAs per position |
| Quality of execution | Polish, tests, docs | Tests, evidence CSVs, clean README, clear UI |

## Eligibility and rules to respect

- Individuals or teams; **one submission per team**.
- Work submitted must be **built during the hackathon**. New projects and new features on existing projects are both fine,
  but if extending an existing project you must **state what you added during the hackathon**.
- **Our approach:** a *new repo*, all Rust/TS written fresh. We disclose that the **idea and parameters** originate from the
  earlier PerpHinge project (Reactive Omni Buildathon), and that **no code was copied** (re-implemented in Rust). Say this plainly in the README and the submit form.
- Open-source components are allowed if disclosed (Anchor, SPL Token, Pyth SDK, wallet-adapter, etc. → `NOTICE.md`).

## Submission requirements

- Register, then **Submit Project** before the deadline.
- Include **at least one link**: GitHub, live demo, or video. **We will provide all three.**
- Invite teammates from the submit form (if any).
- Edits are allowed until the deadline.

## Open questions to resolve today

- [ ] Does the hackathon page list sponsor bounties we can also target (e.g. Pyth, a wallet, an RPC provider)? Read each bounty brief; adding a bounty can raise payout odds with little extra work (e.g. a Pyth-focused bounty).
- [ ] Is the hackathon start date such that our **new repo's first commit falls inside the window**? Check the page; keep first commit date after the start.
- [ ] Is there a required submission format (video length cap, description length)? Check the form before the final day.
- [ ] Registration done? (Do this now; it is quick and easy to forget.)

## How we maximize the score

1. **Demo > features.** A narrow product that works live beats a broad one that doesn't.
2. **Show the loop on screen**: price tick → liquidation band crossed → liquidation tx → UI updates. Include slot/latency numbers.
3. **Real user surface**: wallet UI, not just scripts.
4. **Honesty**: label devnet/test-USDC; list limitations. This builds judge trust.
5. **Clarity of "what's new"**: a table in the README mapping every deliverable to commits made during the window.
