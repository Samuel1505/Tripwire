# 18 — "Live on Solana": Devnet Now, Mainnet Only Behind Gates

## What "live" means for this hackathon

The submission needs a **working end-to-end demo**. A **devnet deployment with a hosted UI and a running liquidator** satisfies
that, and it is the right target for the deadline. Deploying an **unaudited margin-trading program holding real money to
mainnet** within five days would be irresponsible and offers judges no extra credit; it can also create real liability.
So:

- **Default: devnet.** Clearly labeled.
- **Mainnet: optional, only if every gate below is satisfied, and only after the submission is safely in.**

## Stages

| Stage | Network | Funds | Gate to enter |
|---|---|---|---|
| 0 | Local validator | none | tests green |
| 1 | **Devnet** (submission target) | test tokens | smoke test + invariant test green |
| 2 | Mainnet-beta, **capped beta** | tiny, capped (e.g. total deposits ≤ $100–500, team-owned) | all gates below |
| 3 | Public mainnet | real users | **external audit** + LP design + legal review (out of scope for the hackathon) |

## Gates for Stage 2 (all must be true)

**Code**
- [ ] ≥ 90% of instructions covered by integration tests; invariant fuzz test passes across many seeds
- [ ] Independent review by someone other than the author (at minimum a peer review; ideally a paid audit/auditor-light review)
- [ ] `cargo audit` clean; dependencies pinned; reproducible build (`anchor build --verifiable`) and **verified build** published for the program
- [ ] Confidence/staleness params tightened for mainnet (e.g. age ≤ 15–30 s, conf ≤ 0.5–1%)

**Economics**
- [ ] House-vault model replaced or hard-capped: per-user and global deposit caps, OI cap tiny, skew cap
- [ ] Funding or another skew-balancing mechanism decided
- [ ] Insurance fund policy defined; behavior on insolvency documented
- [ ] Fees reviewed

**Operations**
- [ ] Authority = multisig (e.g. Squads); upgrade authority = multisig; timelock/plan documented
- [ ] Pause procedure tested (`set_paused` blocks opens only)
- [ ] Monitoring/alerts: vault balance vs accounting, liquidator liveness, oracle staleness, SOL balance
- [ ] Funded, redundant liquidator(s) with priority-fee strategy (Jito tips optional)
- [ ] Runbook for incident response

**Legal/compliance (do not skip)**
- [ ] Perpetual futures offering to the public can be regulated as derivatives in many jurisdictions. Get proper advice before enabling real-user access, geofencing included. A capped team-only test avoids most of this; a public launch does not.
- [ ] Terms/disclaimers, no marketing as "safe" or "audited"

**Hackathon-specific**
- [ ] Submission already saved with devnet links. Don't switch the demo to mainnet mid-judging; if adding a mainnet beta, add it as a *separate* clearly labeled link and keep devnet as the primary demo.

## Mainnet deploy procedure (if/when gates pass)

1. Fresh mainnet keypair for upgrade authority → immediately transfer to multisig after deploy.
2. Build verifiable: `anchor build --verifiable`; record hash.
3. Fund deployer with enough SOL for rent + buffer; deploy with priority fees.
4. `solana-verify` / OtterSec verified-build submission **VERIFY current process**.
5. Initialize market with **tiny caps**; fund house/insurance with a small amount only.
6. Run liquidator with a dedicated funded key; monitor.
7. Smoke test with minimal amounts; keep a kill switch (`set_paused`).
8. Announce as **"experimental capped beta, unaudited"**.

## Post-hackathon roadmap (to a real product)

1. Replace house vault with an **LP vault** (shares, utilization-based fees) or integrate with an existing liquidity layer.
2. Funding rate + skew-based pricing; multiple markets (BTC, ETH).
3. Partial liquidations and a liquidation penalty curve.
4. Cross-margin option.
5. Keeper network incentives + Jito integration; public liquidation analytics dashboard.
6. Audit(s), bug bounty, multisig/timelock governance.
7. Consider prediction-market side-markets reusing the same oracle/settlement engine.
