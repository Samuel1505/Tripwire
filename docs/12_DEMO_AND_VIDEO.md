# 12 — Demo, Video and README

The judges' first contact is the video and the README. Both must show a **working end-to-end loop**, not slides.
(The old repo has a Remotion project in `~/Desktop/dev/PerpHinge/demo-video/` and `docs/DEMO_SCRIPT.md`; reuse the *tooling*, but
record the **live app** this time. The old video replayed recorded data; judges here score "working demo", so prefer a real screen recording.)

## Video (target 2:30–3:00, hard cap 4:00; check the form for limits)

| Time | Content |
|---|---|
| 0:00–0:20 | Problem: liquidations on perps are opaque and slow to react; traders don't see where/why they die. One sentence on who it's for. |
| 0:20–0:45 | Product in one screen: connect wallet, SOL/USD live from Pyth, open a 10x long, **liquidation price + health bar appear**. |
| 0:45–1:30 | **The loop live:** price crosses the band (demo-oracle market, labeled) → liquidator logs the event → `liquidate` tx → UI banner + feed entry. Show the Explorer tx. Show on-screen the slots/latency. |
| 1:30–1:55 | Safety: try to liquidate a healthy position → reverts `NotLiquidatable` (show the error). "The program re-checks Pyth; the bot is untrusted." |
| 1:55–2:20 | Why Solana: 400ms slots, Pyth pull oracle verified atomically in the tx, PDA per position, permissionless keepers (anyone can run the liquidator). |
| 2:20–2:45 | Evidence: N=20 trails, p50/p95 latency table, tests, devnet addresses. Honest limits (devnet, test USDC, demo-oracle market, unaudited). |
| 2:45–3:00 | Repo + live URL + what's next. |

Recording tips: 1080p, browser zoom 110–125%, hide bookmarks/notifications, record narration separately (or use the Fish Audio / HyperFrames tools only
for polish, never to fake the app), cut dead air while waiting for confirmation, keep one continuous take for the liquidation moment so it can't look staged.
**Label anything that is a controlled/demo price on screen.** Upload to YouTube (unlisted is fine) and Loom/Drive as backup.

## Live demo checklist (for judges who click the link)

- [ ] URL works on a clean browser, no setup, devnet badge visible
- [ ] "Get test USDC" works first try
- [ ] A **pre-seeded** liquidatable-soon position exists? (optional) — or a one-click "Trigger demo price drop" button on the demo-oracle market so a judge can *cause* a liquidation themselves. **This is the single best judge-experience feature.** Gate it to the labeled demo market only.
- [ ] Liquidator is running 24/7 (hosted) through 15 Dec

## README outline (new repo)

1. Title, one-line pitch, badges (devnet, tests passing)
2. **What was built during the hackathon** table (every component → "new"), plus a "Lineage" note: idea and parameters originate from the earlier PerpHinge (Reactive Omni Buildathon); no code reused; Rust re-implementation.
3. Problem and user
4. Solution and the loop (mermaid sequence diagram; see old README for style)
5. Why Solana
6. Architecture (diagram from `03`)
7. How it works: program, oracle, liquidator, UI
8. Live deployment table: program id, market, vault, mint, explorer links (devnet)
9. Evidence: live trails table with tx signatures; latency table (N, min/p50/p95/max); how to reproduce
10. Safety properties ↔ tests table (as in old README)
11. Run it yourself (prereqs, build, test, deploy, run liquidator, run app)
12. Demo components & honesty box (test USDC, demo-oracle market, house liquidity model)
13. Limitations (no funding, single market, under-collateralized house in extreme moves, unaudited, devnet)
14. Roadmap
15. Team, license, NOTICE (open-source components)

## Submission description (short, for the form; ~150 words)

Draft in `13_SUBMISSION_CHECKLIST.md`. Must include: who it's for, the working loop, live links, **what's new vs the earlier
PerpHinge**, and one honest limitation.

## Screenshots/GIFs

2–3 images in README: trade panel with liq price, health bar, liquidation feed. One 8-second GIF of the liquidation moment.
