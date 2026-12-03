# 15 — Risks, Cuts and Fallbacks

## Top risks (ranked)

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| 1 | Rust/Anchor learning curve eats 1–2 days | High if new to Anchor | High | Keep program tiny; use AI help; copy Anchor *patterns* from official docs, not other projects' code; time-box |
| 2 | Pyth integration friction on devnet (stale feed, SDK mismatches, tx size) | Medium | High | Time-box 3h; fallback ladder below |
| 3 | Devnet instability / RPC rate limits (airdrop, websocket drops) | Medium | Medium | Private free-tier RPC; reconnect logic; keep SOL buffer |
| 4 | "Another perp DEX" — judges unimpressed | Medium | High | Lean hard on the wedge (`19`): visible liquidation band, live feed, measured latency, permissionless keepers, comparison vs polling |
| 5 | House-liquidity model is unsound → someone calls it a toy | Medium | Medium | Be explicit; cap OI/skew; call it a demo design; roadmap to LP vault |
| 6 | "Built before hackathon" challenge | Low-Med | High | New repo, clean history, explicit lineage statement, no copied code |
| 7 | Demo dies during judging (liquidator off, devnet reset) | Medium | High | Hosted liquidator, redeploy script, video backup, evidence CSVs |
| 8 | Over-scoping (funding, multi-market, orderbook) | High | High | The cut list below; freeze at T-24h |
| 9 | Security bug in program (loss of test funds is fine; embarrassing exploit in review is not) | Medium | Medium | `16` checklist; invariant fuzz test; don't claim audited |

## Fallback ladder for the oracle

1. **Best:** real Pyth `PriceUpdateV2` (push feed account) on the real market + demo-oracle market for repeatable trails.
2. If real Pyth is flaky: pull + post update in the same tx via Hermes data.
3. If still stuck by Sunday: ship with a **clearly labeled controlled oracle** as the only market (as the old project did), keeping the Pyth read path implemented and unit-tested, and say so in README. Weaker, but honest and working.

## Fallback ladder for the liquidator

1. WS subscriptions + in-memory book (target)
2. Poll `getProgramAccounts` + price account every 500ms–1s (still "automatic", measure latency honestly)
3. A CLI `liquidate-all` run on demand (worst case; demo shows manual keeper)

## Cut list (in order — cut from the top first when behind)

1. Yellowstone gRPC, Jito tips (never in scope unless idle)
2. Funding rate (already off by default)
3. Polling-vs-event comparison run (nice evidence, not required)
4. Second market with real Pyth (keep only demo-oracle + a read-only real price display)
5. Liquidation feed via logs → poll closed-position history instead
6. Charts / sparkline
7. Faucet route → link to external faucet or CLI-only airdrop
8. UI polish beyond clarity

## Never cut

- On-chain `liquidate` with the Pyth/oracle re-check and `NotLiquidatable` revert
- Tests for the health boundary and the accounting invariant
- Live devnet deployment and ≥ 20 recorded trails (with failures kept)
- A usable wallet UI for open/close and seeing a liquidation
- Honest labels and limitations
- Video + README

## Scope guards ("I'm tempted to…")

| Temptation | Answer |
|---|---|
| Add prediction markets too | No. One wedge, executed well. |
| Add cross-margin / multiple positions | No. One isolated position per trader. |
| Build an order book or AMM | No. Oracle-priced vs house vault. |
| Rewrite liquidator in Rust | Only after everything else ships. |
| Add token/governance | No. |
| Mainnet deploy "to be real" | Only per `18` gates; default no. |

## Decision log (append as you decide)

| Date | Decision | Why |
|---|---|---|
| 2026-12-03 | Pivot to Solana, fresh repo, one SOL-USD market, oracle-priced vs house vault | See `01`, `03` |
