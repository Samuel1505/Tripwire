# 13 — Submission Checklist

Deadline: **Tue 8 Dec 2026, 4:00pm ET.** Submit by **Mon 7 Dec night** at the latest; use Tuesday for edits only.

## Account steps
- [ ] Register on https://hackathons.solana.com/hackathons/perps-and-prediction-markets
- [ ] Open **Submit Project** and view the form fields now (so there are no surprises)
- [ ] Teammates invited (if any)
- [ ] Read every sponsor bounty brief; list ones we can satisfy cheaply (Pyth? RPC provider? wallet?)

## Links (at least one required; provide all)
- [ ] GitHub repo (public, README complete, license, `NOTICE.md`, no secrets in history — run `git log -p | grep -i "private\|secret"` and a secret scanner such as gitleaks)
- [ ] Live demo URL (Vercel) — tested on a clean browser
- [ ] Video URL (YouTube unlisted + backup)
- [ ] Program id + explorer link (devnet)

## Description fields (draft; edit the numbers to measured reality — never leave placeholders)

**Tagline:** Transparent, event-driven perp liquidations on Solana — the program re-verifies Pyth, so the bot can never be wrong.

**Description (~150 words):**
> Tripwire is a SOL-USD leveraged perpetual (up to 10x, isolated USDC margin) built on Anchor and priced by Pyth.
> Every position shows its liquidation price and a live health bar, and an event-driven, open-source liquidator closes
> underwater positions within a measured **[N] slots / [X] s (p50) of the price update**. Liquidation is permissionless and
> re-reads Pyth on-chain, so a faulty trigger can never liquidate a healthy trader — anyone can run a keeper and earn the fee.
> Devnet, tested end-to-end: **[N] recorded live trails** (tx signatures in the repo), [N] unit/integration tests.
> **What's new:** the entire Solana implementation was written during the hackathon. The idea and parameters come from my
> earlier PerpHinge project (Uniswap v4 hook + Reactive Network on Unichain Sepolia); no code was reused. Limitations: devnet,
> test USDC, a labeled controlled-price demo market for repeatable trails, house-liquidity model, unaudited.

## "What did you add during the hackathon?" (explicit answer)
- [ ] Everything in the repo; first commit date `<date>`; link the earlier project repo and state clearly it is a different chain/stack and unrelated code.

## Technical artifacts
- [ ] `evidence/` CSVs with tx signatures, slots, timestamps; `latency.py` reproduces the table
- [ ] IDL published; repo tag `devnet-v1` marks the deployed source
- [ ] Tests green (`cargo test`, `anchor test`) — paste counts into README
- [ ] `NOTICE.md`: Anchor, SPL, Pyth SDK, wallet-adapter, Next.js, any snippets (with licenses)

## Quality gates (be strict)
- [ ] Fresh-clone test: clone repo to a new folder, follow README, `anchor build && anchor test` succeeds
- [ ] Live demo from a different network/device works end-to-end (faucet → open → liquidate → close)
- [ ] Liquidator hosted and running; note how to check it
- [ ] No claims in README/video that evidence doesn't support (latency, "faster than X", "audited", "production")
- [ ] Devnet/test-USDC/demo-oracle labels visible in UI, README and video
- [ ] No keys/RPC API keys in repo, `.env.example` only

## Final 24 hours
- [ ] Freeze features at T-24h; only fixes
- [ ] Re-verify all links in an incognito window
- [ ] Re-check liquidator + deployer SOL balance + house liquidity
- [ ] Save a local copy of everything (repo zip, video file, screenshots, program keypair backup)
- [ ] Submit, then re-open the submission and confirm it saved

## After submission (judging through 15 Dec)
- [ ] Keep the demo alive and the liquidator running; monitor daily
- [ ] Don't push breaking changes to the deployed program; fix-only, and note in README changelog
- [ ] Watch the site for winner announcement / payout contact
