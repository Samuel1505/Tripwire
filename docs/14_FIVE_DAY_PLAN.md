# 14 — Five-Day Plan

Today is **Thu 3 Dec**. Deadline **Tue 8 Dec 4pm ET**. That is Thu (rest of day), Fri, Sat, Sun, Mon, Tue (morning only) ≈ 5 working days.
Plan to submit **Mon night**; Tuesday morning is buffer.

Rule: **each day ends with something that works on devnet.** If a day slips, use `15_RISKS_AND_CUTS.md`, don't extend scope.

## Day 0 — Thu 3 Dec (remaining hours): Setup + math

- [ ] Register for the hackathon; read the submit form and bounties
- [ ] Install/verify toolchain (`17`); create **new repo** `Tripwire`, `.gitignore`, license, NOTICE stub, copy these docs into `docs/`
- [ ] Anchor workspace scaffold; `math.rs` with unit tests (`06` worked examples) — **commit**
- [ ] Verify the Pyth open items (`07` checklist): devnet feed address/freshness, SDK version
**Exit:** `cargo test` green; `anchor build` compiles an empty program.

## Day 1 — Fri 4 Dec: Core program

- [ ] State (`Market`, `Position`), `initialize_market`, `fund_house`, `fund_insurance`
- [ ] `oracle.rs` with test-oracle for local tests + real Pyth read path
- [ ] `open_position`, `close_position` + integration tests (local)
- [ ] Accounting invariant helper in tests
**Exit:** open/close pass locally; invariant holds.

## Day 2 — Sat 5 Dec: Liquidate + devnet

- [ ] `liquidate` with fee/insurance/bad-debt + full test list (`10`)
- [ ] Decide the demo-oracle approach (`08` "Controlled demo problem") and implement the demo market
- [ ] Deploy to **devnet**; init market(s); smoke script (open → close) green on devnet
- [ ] Decide collateral mint (own test mint vs Circle) and build the faucet path
**Exit:** a position can be opened on devnet and liquidated **manually** via script.

## Day 3 — Sun 6 Dec: Liquidator + evidence

- [ ] Liquidator: bootstrap, program-account subscription, price subscription, send + retry, CSV logging
- [ ] `trail.ts` and `latency.py`; run **N ≥ 20** trails; keep failures
- [ ] Start the Next.js app skeleton: wallet connect, market panel, trade panel reading live accounts
**Exit:** automated liquidations on devnet with latency table.

## Day 4 — Mon 7 Dec: UI + hosting + docs  (SUBMIT TONIGHT)

- [ ] UI complete: position panel, health bar, liquidation feed, error mapping, "Trigger demo price drop" on demo market
- [ ] Deploy UI to Vercel; host liquidator on an always-on box
- [ ] README full rewrite (`12` outline), NOTICE, evidence tables
- [ ] Record video (live screen + narration); upload
- [ ] Fresh-clone test + clean-browser test (`13`)
- [ ] **Submit** with all links
**Exit:** submission confirmed saved.

## Day 5 — Tue 8 Dec (until 4pm ET): Buffer only

- [ ] Fix anything found in the live demo; edit the submission if needed
- [ ] Re-verify links, liquidator, balances
- [ ] **No new features**

## Time-box guardrails

| Block | Max time | If exceeded |
|---|---|---|
| Pyth integration working on devnet | 3 h | Fall back to pushed feed account read, or test-oracle-only with honest labeling (see `15`) |
| Liquidator MVP | 4 h | Polling every 1s on the price account instead of subscriptions |
| UI | 8 h total | Single page, no charts, plain tables |
| Video | 3 h | One take, minimal editing |

## Daily ritual (10 min)

1. Update "Current status" checklist in `CLAUDE.md`.
2. Commit + push.
3. Write down the next day's first task.
