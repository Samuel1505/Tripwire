# Tripwire: Hackathon Evaluation, Protocol Review, and Winning Strategy

**Assessment date:** 7 December 2026
**Scope:** Repository source and documentation, available devnet evidence, publicly accessible app, current hackathon information, and official competitor documentation.
**Change policy:** This is an evaluation only. No project code, deployment, transaction, or external publication was changed or attempted. The only deliverable created is this report.

## 1. Executive Verdict

Tripwire is a thoughtful, unusually well-evidenced hackathon prototype. Its strongest work is not a novel perp market: it is the combination of a trader-facing liquidation threshold, an on-chain health re-check, an open-source event-driven keeper, and reproducible devnet trials. The Rust math and Anchor instruction design are much more deliberate than a typical demo.

But the product is **not currently a competitive standalone perp venue**. It has no external liquidity, order book, AMM, funding, partial liquidation, multiple markets, or market-based execution. It trades against a small house vault using a delayed devnet Pyth push account and test collateral. That makes the current implementation a useful prototype for liquidation transparency and keeper behavior—not a venue likely to attract leveraged traders away from established platforms.

The submission package has immediate, avoidable credibility risks:

1. The source repository is private according to GitHub repository search. The source link on the live site returned 404.
2. The README still says the video is “to be added.”
3. The liquidation keeper is reportedly running on a development laptop, not a hosted, monitored service.
4. The deployed app was not reported as having completed a fresh-wallet, end-to-end liquidation rehearsal on the deployed URL.
5. Verification in this environment was incomplete: Rust unit tests passed, but the Anchor integration suite could not start because `build-sbf` is unavailable; Node/npm/yarn are unavailable; and Rust lint/format checks do not pass cleanly.

**Current judging classification: Average overall, with above-average technical execution.** If the judge can reach the app and the keeper happens to be live, the demo is memorable. If the judge wants to inspect the code, reproduce the transaction, or sees the video placeholder, the strongest evidence is inaccessible or missing.

**Winning strategy:** Do not add a generic feature or expand the market. Make the existing proof easy to inspect and hard to dispute: public source, a polished live recording, a keeper that remains online, a clean deployed-wallet rehearsal, and precise claims that distinguish controlled-price trials from real Pyth behavior. The most promising longer-term product direction is user-authorized, capped liquidation protection—not another generic chart or perp feature—but it is too risky to rush before this deadline.

### Direct answers

- **Is the liquidation price itself novel?** No. It is a useful risk disclosure, but not a defensible innovation by itself; competitors already expose account health and liquidation-related risk information, and available docs are not enough to prove that any competitor hides an exact threshold.
- **Is permissionless liquidation novel?** No. It is a common design property of on-chain liquidation systems. Tripwire’s more distinctive demonstration is that the caller is untrusted and the program re-checks health.
- **Does the combination differentiate?** As an open, measurable *reference implementation*, yes, modestly. As a trader-facing perp venue, not yet enough to compel switching.
- **Would I shortlist the project today?** Probably not from the public submission package alone: source access and video are both missing, and hosted keeper availability is uncertain. If code becomes public and the live demo works, I would reconsider.
- **Would I call it a serious main-prize contender today?** No. It could become a credible contender after submission-critical gaps are closed, but feature additions are not the current bottleneck.
- **Single biggest reason it might lose:** Judges may see “another tiny, oracle-priced testnet perp” before they see the keeper-verification evidence—and the repo/video currently do not make that evidence independently accessible.

## 2. Repository and Implementation Audit

### What is actually implemented

The default Anchor program exposes market initialization, house/insurance funding, pause control, position open/close, and permissionless liquidation in [lib.rs](./programs/tripwire/src/lib.rs). Market and position state are in [state.rs](./programs/tripwire/src/state.rs). The program stores long/short OI and house/insurance accounting in a single market account.

The core math in [math.rs](./programs/tripwire/src/math.rs) uses integer arithmetic and checked operations. It computes a position’s notional as margin × integer leverage, derives PnL, maintenance margin, health, an informational liquidation price, the capped liquidation fee, and liquidation split. The liquidation instruction reads the configured oracle, recomputes health, rejects healthy positions, updates accounting, transfers the fee, and closes the position in [liquidate.rs](./programs/tripwire/src/instructions/liquidate.rs).

The real-Pyth build uses a typed `PriceUpdateV2` account and checks feed identity, age, future-dating, confidence, positivity, and normalization in [oracle.rs](./programs/tripwire/src/oracle.rs). A separate demo-oracle feature defines a different account layout and program ID in [demo.rs](./programs/tripwire/src/demo.rs). That demo program’s price is publicly settable within bounds. The distinction is important: the controlled-price market demonstrates an execution loop, not a trustworthy market price.

The liquidator bootstraps and periodically reconciles positions, subscribes to position and price account updates, computes health off-chain, simulates optional early triggers, sends liquidations, and records CSV evidence in [index.mts](./liquidator/src/index.mts). The program remains authoritative, so a stale or incorrect keeper decision should fail the on-chain check. The app has market selection, wallet and balance hooks, trade preview, open/close flows, demo controls, and a liquidation feed.

### Deployed versus local, and what was independently verified

- The README and [deployment record](./evidence/deployment.md) describe two devnet program IDs, the TEST collateral mint, a real-Pyth market, and a controlled-price market. The deployment record includes transaction signatures and binary hashes. These are project-provided records, not an independent source-code verification of the deployed binary.
- The live app homepage and `/trade` page were fetched and returned content. The trade page identifies devnet, test funds, the controlled demo oracle, and the unaudited status.
- A read-only devnet RPC request returned the real-Pyth market account, owned by the main program, at slot 530425653. Subsequent batched RPC checks for program and demo-market state were rate-limited with HTTP/RPC 429. I therefore did not independently verify the current program executable, upgrade authority, current market parameters, or current demo market state.
- Git history shows the first local project commit on 3 December 2026. This does not independently establish that the work falls inside the hackathon’s eligible window, nor verify provenance against the earlier project.
- GitHub repository search reports `Samuel1505/Tripwire` as private. Fetching the source link from the site returned 404. A private repo still lets a judge try the live app, but prevents public code review and source reproduction.

### Validation attempted for this report

| Check | Result | Interpretation |
|---|---|---|
| `cargo test -p tripwire` | **Pass: 33 tests** | Current default Rust unit tests passed. |
| `cargo test -p tripwire --features demo-oracle` | **Pass: 36 tests** | Current Rust unit tests, including demo-oracle tests, passed. |
| `cargo clippy -p tripwire -- -D warnings` | **Fail** | Clippy reports `unnecessary_map_or` in [oracle.rs](./programs/tripwire/src/oracle.rs) (`confidence_ok`). Small lint issue, not evidence of an exploit. |
| `cargo fmt --all -- --check` | **Fail** | Rustfmt reports formatting differences across multiple Rust files. No formatting changes were applied. |
| `anchor test --validator legacy` | **Blocked** | Anchor cannot find the `build-sbf` command. I could not reproduce the integration suite in this environment. |
| `anchor build` | **Blocked** | Same missing `build-sbf` toolchain dependency. |
| TypeScript tests / app production build | **Blocked** | `node`, `npm`, and `yarn` are not available in the shell PATH. The repo’s reported 44 integration tests and 51 TypeScript math tests are historical project claims, not rerun results here. |
| Live web pages | **Loaded** | Confirms current public page content, not successful wallet transactions or keeper uptime. |

These are environment-aware results. “Tests exist” and “tests were reported green earlier” are not equivalent to a fresh successful run. Do not write that this assessment independently reproduced the integration tests.

## 3. Current Product Strengths

1. **The security boundary is in the right place.** In [liquidate.rs](./programs/tripwire/src/instructions/liquidate.rs), the program recomputes PnL and maintenance health from its supplied typed oracle account and returns `NotLiquidatable` if health remains adequate. The keeper is not trusted to authorize liquidation.
2. **The core math has meaningful boundary coverage.** [math.rs](./programs/tripwire/src/math.rs) includes exact long/short examples, rounding, overflow, monotonicity, health-boundary, and generated-vector tests. The default Rust test suite passed here.
3. **Account checks are deliberate.** Position seeds bind a position to a market and trader; owner-only close uses signer/`has_one` checks; liquidation derives the position from its stored trader; token mints and owners are constrained. These are good Anchor patterns in the relevant instruction files.
4. **The team has measured a complete loop.** [latency_summary.md](./evidence/latency_summary.md) records 60/60 controlled-price liquidations across three modes, with p50 slot and wall-clock measurements plus compute units. This is stronger than an unmeasured “fast keeper” claim.
5. **The README distinguishes demo from live Pyth.** It says no real-Pyth liquidation has been observed, labels the demo oracle, and discloses test collateral and lack of audit in [README.md](./README.md). Preserve this honesty.
6. **The app expresses the wedge clearly.** The product’s “tripwire” metaphor connects trade preview, position monitoring, and an event-driven liquidation. The live pages load without needing to infer the UX from screenshots.
7. **The project resists hackathon scope drift.** It has not tried to bolt on prediction markets, copy trading, multiple collateral types, or an order book.

## 4. Critical Weaknesses

### Product and market fit

- **The current venue has no market liquidity.** A user trades against a project-funded house vault, not an order book, AMM, or external liquidity network. There is no spread, funding mechanism, or market-based price discovery. The price is an oracle mark and the position settles against the house.
- **The useful product is narrower than the pitch.** The code is a small reference for liquidation health checks and a visible test harness. It is not yet a plausible substitute for Drift, Jupiter Perps, or another established venue.
- **There is no lock-in or moat.** Liquidation thresholds and permissionless keepers are reproducible features. The more defensible angle is an open, verifiable risk/keeper primitive that other products can inspect or adopt.
- **A trader can see risk but has few ways to manage it.** A trader can open or close the entire position, but cannot add margin, reduce size partially, or install a protection rule. The current UX exposes the danger line, then offers only a full close.
- **The stated customer is split.** The UI is for a retail trader; the keeper and architecture could serve protocol engineers. The product has not shown which customer has the strongest unmet need or who would adopt/pay for it.

### Submission and demo reliability

- **Private source prevents verification.** The public app links to a repo that is not publicly accessible. This directly undermines the project’s best evidence: open code and reproducibility.
- **No video is linked.** The README placeholder contradicts the submission plan’s own conclusion that a recorded end-to-end demo is essential.
- **Keeper uptime is not a product guarantee.** The project status says the keeper runs from a developer laptop. A judge can open the demo page and still see no liquidation if that process, connection, wallet balance, or RPC is down.
- **Public devnet RPC is already a known failure mode.** The project’s own status and the RPC responses observed during this assessment report rate limiting. This can break page loads and transaction rehearsal.
- **Historical latency is narrower than the product promise.** The 60 trails are a controlled price transaction followed by a keeper reaction. They do not measure market crossing to liquidation on the real Pyth feed, include real-world feed-publication delay, or demonstrate robust multi-keeper service under congestion.

### Position and market-model limitations

- No funding rate exists. Sustained one-sided open interest has no balancing cost.
- The code only enforces aggregate `long_oi + short_oi <= max_oi`; it has no per-side skew cap. Some docs suggest a skew cap substitutes for funding, but [Market](./programs/tripwire/src/state.rs) stores only total/side OI and `open_position` checks only total OI.
- The house-coverage rule checks each new position against the same house balance (`size × K`), but does not reserve aggregate worst-case exposure. Multiple positions can each pass against the same funds.
- The position is all-or-nothing on close and liquidation. There is no partial liquidation or reduction to preserve a still-healthy remainder.
- The program can cap payout at available accounting liquidity, but that is a safeguard against underflow, not a complete insolvency-resolution design.

### Specific demo UX issue

The demo control’s “Drop 5%” preset moves a price from the current mark to exactly 95% of it. For a 10x long under the current 5% maintenance configuration, the exact threshold is still healthy by design (`eff >= maintenance`); a move *past* the line is needed. A judge following the intuitive “Drop 5%” button may therefore not see liquidation. The “Drop 10%” action is more likely to produce the intended demo. Rehearse the exact position/leverage/button sequence and explain that equality is healthy.

## 5. Technical and Security Audit

**This is a source review and threat analysis, not an audit or assurance opinion.** The code is devnet-only, unaudited, and no real funds should be used. Findings below distinguish source-level behavior from risks requiring more testing.

### Severity-ranked findings and design risks

| Severity | Finding | Evidence and impact |
|---|---|---|
| **Medium — confirmed initialization risk** | `initialize_market` allows any signer to create an uninitialized market PDA and become its authority. | [initialize_market.rs](./programs/tripwire/src/instructions/initialize_market.rs) requires a signer but does not bind that signer to a protocol-level deployer/admin. On a fresh deployment, an attacker could pre-create a predictable market ID with arbitrary params/mint/feed and deny or hijack the intended market namespace. This is a market-creation/DoS risk, not a demonstrated way to drain the already-created devnet market. |
| **Medium — confirmed outage risk** | A fresh oracle price is required for voluntary close as well as open/liquidate. | [close_position.rs](./programs/tripwire/src/instructions/close_position.rs) calls the same age-checked oracle reader. If the feed stops updating and passes the configured max age, a trader cannot close until freshness returns. This is a standard oracle-liveness tradeoff, but it can strand an open position in a production venue. |
| **Medium — confirmed economic limitation** | The per-position house coverage check does not reserve aggregate exposure or constrain side skew. | [open_position.rs](./programs/tripwire/src/instructions/open_position.rs) compares each new size with `house_liquidity × 1/K` and separately checks total OI. The same house balance can back multiple positions; there is no long/short skew cap. Extreme moves can exceed the intended house loss capacity. |
| **Medium — confirmed accounting-model limitation** | Cash-allocation invariant is not an equity/solvency invariant. | Tests verify `vault == open margins + house + insurance`; they do not prove the house is solvent against aggregate unrealized profits or that uncovered losses are reflected as a persistent liability. `Liquidated` emits `bad_debt`, but no market field accumulates residual bad debt. README discloses the simplified house model; avoid describing the cash invariant as proof of solvency. |
| **Low/Medium — confirmed throughput contention** | Every position action mutates the shared Market account. | Open, close, and liquidation update OI/accounting on one writable market PDA. Solana will serialize conflicting writes to that account, so a PDA per position does not give full concurrent processing for these instructions. This is acceptable for a demo but weakens the parallelism claim for a high-volume market. |
| **Low — confirmed documentation/code mismatch** | Documentation says OI/skew caps substitute for funding, but only aggregate OI is enforced. | [state.rs](./programs/tripwire/src/state.rs), [open_position.rs](./programs/tripwire/src/instructions/open_position.rs), and [16_SECURITY.md](./docs/16_SECURITY.md). Correct the documentation or implement a tested side-skew policy after the hackathon. |
| **Low — confirmed build hygiene issue** | Current clippy and rustfmt checks do not pass. | Clippy reports one `unnecessary_map_or` warning promoted to error in `oracle.rs`; `cargo fmt --check` finds differences across multiple files. These are not demonstrated security vulnerabilities, but they reduce confidence and make the stated quality gate incomplete. |
| **Informational** | The two program builds intentionally have different oracle owners and IDs. | The main build expects Pyth; demo build expects a program-owned `DemoPrice`. Keep these builds and deployed IDs distinct. The demo setter is intentionally public and bounded; the market is not a real price source. |

### Margin, PnL, and liquidation mechanics

- On-chain leverage is restricted to `1..=market.max_leverage`, with a global hard upper bound of 10 at initialization. Margin has a 10 USDC minimum.
- Position notional is margin times integer leverage. Unrealized PnL is based on size and the ratio of price change to entry. Checked integer operations and conservative rounding are used.
- Health is tested against effective margin and a rounded-up maintenance amount. The boundary test expects exactly-at-maintenance to be healthy; one unit beyond the line is liquidatable.
- Stored `liq_price_e6` is informational. The program’s health calculation is authoritative. The current simplified formula is consistent with the fixed initial margin/leverage model but does not price in a funding charge, because none exists.
- Liquidation is atomic at the transaction level. A writable position PDA and close-account behavior make a second successful liquidation of the same position fail after the first closes it. Two liquidators can race; only one should win, and the loser bears transaction costs.
- At normal boundary liquidation, the fee is 2.5% of notional, capped by remaining effective margin. For a position with no positive equity, the token fee is zero; the rent return is a small additional incentive. Whether this is sufficient under real compute fees and priority competition is unmeasured.
- The liquidation closes the entire position, not only enough size to restore health. This is simpler and tested, but harsher for traders than partial liquidation systems.
- `close_position` clamps negative payout at zero and limits positive payout to margin plus available house accounting funds. That prevents negative token transfers but does not create external liquidity or guarantee full profit payout.

### Oracle behavior

- The Pyth account is typed; Anchor owner/discriminator validation and the configured feed ID check are good controls.
- The program rejects old, too-far-future, non-positive, wide-confidence, mismatched-feed, and insufficiently verified data.
- The devnet push-feed cadence documented by the project is around 32–33 seconds. This means real-market risk can move between published account updates. The latency CSV starts from a controlled-price transaction, not the moment an external market price first crosses a line.
- A 60-second max age accommodates that feed cadence but permits a broad stale-price window; increasing freshness standards can make close/liquidation unavailable when feed publication pauses. This is an operational and product risk, not a defect in the confidence arithmetic.
- There is no independent TWAP/deviation circuit breaker in the program. Confidence and feed identity are valuable, but do not protect against every oracle-level outlier, delayed publish, or market/oracle divergence.

### Access control, CPI, accounting, and Solana execution

- Signer, PDA, market/vault, mint, token-program, and trader-token owner checks in the instruction contexts are generally well structured.
- Only the stored market authority can fund or pause. Pause blocks opens while close and liquidation remain available, subject to valid oracle availability.
- State updates occur before token CPI. Solana transaction rollback makes a failed transfer revert the state changes as well.
- I found no direct source evidence of an unauthorized vault withdrawal path. House/insurance fund instructions transfer funds in; normal close/liquidation transfers are constrained and PDA-signed.
- Market initialization is the notable access-control exception: “some signer” is enough to claim an unused market ID. An explicit trusted initializer or governance-controlled market registry would be required for a real deployment.
- Shared writable Market state is a throughput bottleneck. “PDA per position” helps enumeration and account-level identity, but the write lock on Market serializes risk updates for that market.
- The release must be independently reviewed, fuzzed, and run against a complete Solana toolchain before anyone considers real funds. No conclusion in this report should be read as a security certification.

### Test adequacy

The test source covers market setup, OI limits, token/oracle substitutions, stale and wide-confidence price rejection, close accounting, healthy-position rejection without state change, long/short liquidation, pause behavior, fee caps, insurance draw, and randomized cash-accounting sequences in [tripwire.test.ts](./tests/tripwire.test.ts). Rust math tests cover more than happy paths.

Gaps or limits:

- The advertised randomized sequence is 60 seeded actions, not a broad property/fuzz campaign across economic states.
- The invariant checks token cash allocation, not solvency under future PnL, concentration, or market gaps.
- Integration fixtures are Pyth-shaped accounts on a local validator; they test account-layout and program behavior but do not prove live Pyth update cadence or oracle resilience.
- No production-like concurrency, congestion, keeper race, dropped-WebSocket, failover, or sustained stale-feed test was independently run.
- No test suite can substitute for external code review, audit, dependency review, or deployment verification.

## 6. Frontend and UX Audit

### What works in the presentation

- The landing page gives a compact narrative and labels its calculator illustration as schematic.
- `/trade` separates real Pyth from demo oracle. The demo badge says the price is controlled and not a market price.
- Trade preview shows side, margin, leverage, size, entry, liquidation threshold, distance, and a maximum liquidation fee. The browser math shares the BigInt implementation with the liquidator and is documented as Rust-vector-validated.
- Position view shows entry, live mark, PnL, tripwire, and a distance gauge. The name “Distance to liquidation” is more accurate than “health” because the bar is a clamped, linear price-distance visualization, not the protocol’s account-health ratio.
- Wallet feedback uses toasts and transaction links; the demo panel makes the controlled-price action interactive.
- The page uses responsive layout breakpoints, but no mobile-device rehearsal was independently performed.

### What is confusing or missing

1. **The app does not provide liquidity or market-quality context.** Users see OI, house liquidity, and insurance balances, but not a clear per-position explanation of counterparty risk, what happens at a price gap, or whether the house can pay the displayed profit.
2. **The “exact price” promise needs careful wording.** The account stores a threshold derived from current parameters. Liquidation occurs only when an on-chain check with the supplied fresh oracle price fails maintenance; equality is healthy. It is not a guarantee of liquidation at the displayed cent or a market stop order.
3. **Demo controls are too easy to misinterpret.** Publicly setting a synthetic price demonstrates keeper mechanics. It does not demonstrate a valid external market feed or market integrity.
4. **Risk visualization is incomplete.** The linear distance bar is not a dollar loss curve, expected time-to-liquidation, or solvency forecast. It also cannot communicate feed publication delay. Keep its explicit distance label.
5. **No position adjustment.** Traders can close completely but cannot add collateral or reduce exposure. A risk product that reveals danger but does not help manage it feels incomplete.
6. **Errors can be hidden behind empty/loading states.** `useAccount` returns null after a failed account RPC read, and `useBalances` retains prior values on errors. That can mask rate limiting as “no account/no balance” rather than tell the user that RPC data is unavailable. For judge demo reliability, the app should make RPC failure/staleness visible.
7. **The live keeper status is not apparent.** A price-control success toast does not mean a keeper is currently online. The UI should not imply a guaranteed reaction unless liveness is observable.
8. **The pre-set 10x long demo sequence has a boundary trap.** “Drop 5%” reaches the healthy boundary for the simple configured case. Rehearsal should use a move past the threshold and confirm the exact values before recording.

### UX priorities

Before submission, prioritize a reliable walkthrough over visual polish: fresh browser, wallet on devnet, faucet, open position, show tripwire, use a move that crosses strictly beyond the threshold, show the live keeper transaction, and show the explorer receipt. Add explicit messages for stale oracle, unavailable RPC, and keeper offline if possible without destabilizing the app. Avoid styling the distance bar as a health percentage unless it is changed to actual protocol health.

## 7. Competitive Landscape

This comparison uses official documentation available on 7 December 2026. It is not a hands-on benchmark of competitors’ live frontends or a claim that documentation exhaustively describes every UI feature.

- **Drift documentation** was fetched at the historical `docs.drift.trade` URLs and currently redirects to `docs.velocity.exchange`. The available margin documentation describes account health, cross-margin collateral, initial/maintenance requirements, and more complex collateral haircuts; its liquidation documentation describes order cancellation, partial position transfers, throttle behavior, fees, and a bankruptcy waterfall.
- **Jupiter Perps documentation** describes position/custody accounts, multiple assets, locked amounts to bound potential profit, and borrow/interest snapshots. The docs are not enough to determine every current frontend feature or prove whether a specific liquidation price is or is not shown.
- **Zeta Markets is not a current live Solana perp comparator.** Its official docs say it ceased operations in May 2025 and point to Bullet, a separate Solana-associated trading network. Its historical product should not be presented as a live competitor.

| Evaluation | Tripwire | Competitor A: Drift / current docs redirect | Competitor B: Jupiter Perps |
|---|---|---|---|
| Liquidation transparency | Stores a per-position threshold and shows a price-distance gauge; chain health check is authoritative. | Official account-health docs expose a health number, maintenance collateral, and requirement breakdown. More complete account-level risk model. | Position account docs expose entry price, size, collateral, and realized PnL. The reviewed docs do not establish UI parity for exact threshold display; do not claim absence. |
| Risk monitoring | One position, one market, one collateral; live price and PnL; no stress scenarios or funding. | Cross-margin account health, asset weights/haircuts, initial versus maintenance views, order impact. | Position/custody accounting includes price, collateral, locked amount, interest snapshot, and pool assets; multi-asset/multi-market context. |
| Liquidation execution | External keeper subscribes to accounts and submits full-position close; contract rechecks one oracle price. | Permissionless liquidation docs describe cancellation/recheck, partial position transfer, throttle and a staged bankruptcy process. | Custody/position architecture is deeper than Tripwire; exact current keeper flow not established from the pages reviewed. |
| Margin management | Fixed initial margin, no add-margin, partial close, or automated protection. | Cross-margin deposits back positions; initial/maintenance distinctions and account-level controls. | Position collateral and borrow/interest structures; more mature pool-based settlement and risk parameters. |
| Trader protection | Visible line and on-chain healthy-position rejection; no partial liquidation or stop/protection order in current code. | Risk-health and partial liquidation behavior can preserve some exposure; still subject to protocol/oracle risks. | Locked pool funds bound potential profit; borrow costs/position collateral are represented in accounts. |
| Keeper incentives | 2.5% of notional capped by positive remaining equity; no token fee if already insolvent, plus position rent. | Docs describe liquidator discounts/fees and keeper bot behavior; more detailed fee and liquidation mechanics. | No reliable claim from the pages reviewed about exact third-party keeper incentives. |
| User experience | Stylish, narrow demo surface with a good hook; test token, one market, one position per trader. | Established cross-margin trading and portfolio health experience. | Established Jupiter ecosystem and broader pool/collateral architecture. |
| Differentiation | Open, measurable, educational liquidation mechanism; strong reference prototype, weak exchange differentiation. | More mature risk engine; Tripwire is simpler to inspect and has a particularly explicit keeper-evidence story. | Broader market and liquidity model; Tripwire is narrower and more focused on observable liquidation. |

**Sources**

- Drift/current redirected docs: [Account health](https://docs.drift.trade/protocol/trading/margin/account-health), [Margin](https://docs.drift.trade/protocol/trading/margin), [Liquidations](https://docs.drift.trade/protocol/trading/liquidations), [Liquidation and bankruptcy](https://docs.drift.trade/protocol/risk-and-safety/liquidation-and-bankruptcy).
- Jupiter: [Perps overview](https://developers.jup.ag/docs/perps), [Position account](https://developers.jup.ag/docs/perps/position-account), [Custody account](https://developers.jup.ag/docs/perps/custody-account).
- Zeta/Bullet: [Zeta docs and cessation notice](https://docs.zeta.markets/), [Bullet introduction](https://docs.bullet.xyz/).
- Solana transaction landing context: [Jito low-latency transaction send](https://docs.jito.wtf/lowlatencytxnsend/).

### What the comparison means

Tripwire should not claim it invented exact liquidation thresholds, permissionless liquidation, or health monitoring. Competitors already operate more capable margin systems, and available official materials show more elaborate risk controls than Tripwire. The credible differentiator is **inspectable liquidation correctness and evidence**, especially for builders/risk teams—not superior liquidity, capital efficiency, execution, or user protection.

## 8. Product Differentiation Analysis

### Useful is not the same as differentiated

Showing a liquidation threshold is valuable: it can reduce surprise and give traders an understandable reference. But the line is a derivative of entry, leverage, and maintenance parameters. A competitor can add it to a UI without changing its protocol. It is a feature, not a moat.

Permissionless liquidation is also a baseline property in many DeFi systems. The more specific contribution here is making the *authorization boundary legible*: the keeper can observe and submit, but cannot decide whether a position is unhealthy. The emitted price/fee/bad-debt data and replayable CSVs can make that claim demonstrable.

### Strongest story to own

> **Every liquidation should be explainable, independently triggerable, and verifiable on-chain.**

That is more credible than “retail perps with exact liquidation prices.” It maps to a protocol-tooling and risk-transparency user, while still allowing a trader demo. To be defensible, Tripwire would need to make each liquidation independently auditable and the keeper service reliable—not merely publish a latency average.

### Does it deserve to stand alone?

**Today: no, not as a perp exchange.** There is no liquidity advantage, no market execution advantage, and no reason for a trader with access to mature products to accept the test-market limitations. The counterparty model is explicitly a prototype.

**Potentially: yes as an open liquidation transparency/risk primitive.** A reusable Solana program/SDK and keeper kit that makes a liquidation decision reproducible from on-chain inputs could integrate with a larger venue. That path has a clearer reason to exist than trying to outcompete mature DEXs with one oracle-priced house market.

## 9. The Single Strongest Feature to Build

### Before this submission: liquidation receipts that independently explain a liquidation

The best addition that fits Tripwire’s identity and remaining time is a **verifiable liquidation receipt**, not another trading feature. Each feed item should let a judge or user inspect:

- the pre-liquidation position inputs (margin, size, side, entry);
- the actual price supplied to the liquidation instruction and its transaction/slot;
- configured maintenance and liquidation-fee parameters;
- independently recomputed PnL, effective margin, and maintenance requirement;
- why the position failed health at that price;
- the on-chain liquidation event, fee, insurance transfer, and transaction signature.

This is more than adding a chart: it turns “the program verifies” into an inspectable per-event proof. Existing `PositionOpened` and `Liquidated` events already contain useful fields, and the feed already parses events, so the first version can likely be off-chain/UI-only. Do not label it a cryptographic proof unless it actually verifies all inputs and event provenance.

1. **Problem:** Liquidation feeds commonly show that a position closed but do not necessarily explain the exact rule and inputs to a non-expert.
2. **User:** traders, protocol risk reviewers, auditors, and judges evaluating keeper correctness.
3. **Alternatives:** Mature protocols have richer account-health information and event data; this proposal is not based on a claim that they lack receipts. Tripwire can make its small, deterministic rule especially easy to replay.
4. **Fit:** It extends the existing event schema, Rust math, and transparency wedge without pretending to have deeper liquidity.
5. **Value:** It strengthens verifiability and gives an evaluator a concrete artifact for each liquidation.
6. **Technical interest:** Correctly joining open-position data, market parameters, liquidation tx/event, and math while handling missing history, closed PDAs, and RPC/indexer limits.
7. **Solana fit:** Accounts, transaction signatures, slots, and program events are directly inspectable and linkable.
8. **Judge response:** Potentially memorable as an evidence-first risk tool, if the receipt is accurate and demonstrated live.
9. **Flow:** Select a feed item → open its receipt → inspect transaction and inputs → recompute health → compare expected split to emitted values.
10. **Program changes:** Ideally none for a first implementation; if events lack a needed input, add an event field only after a program rebuild, deployment, and integration tests. Do not change deployed state layout casually.
11. **Frontend changes:** Receipt detail panel/route, transaction link, formula breakdown, loading/error handling, explicit demo-vs-Pyth tag.
12. **Infrastructure:** Existing RPC and event parsing may suffice for recent events; long-term history needs an indexer or persisted receipts.
13. **Risks:** Incorrect event joins, stale/reorged RPC reads, omitted config snapshots, and false “verified” labels. Fail closed: show unknown instead of an invented value.
14. **Deadline feasibility:** Moderate if a read-only receipt is built from existing event data and tested against known transactions; not guaranteed. Do not sacrifice repo access, video, or keeper reliability for it.

### Long-term highest-upside protection feature

After the hackathon, the most user-facing substantial capability is an **opt-in, capped, user-authorized auto-margin guard**. A trader would reserve additional collateral separately, set a threshold/limit, and allow any keeper to ask the program to transfer a bounded amount into the position only when fresh on-chain health checks say the position is entering a configured risk band.

This could make Tripwire’s “know your tripwire” promise actionable: not just “see the line,” but choose a bounded response before liquidation. It is not unique by itself, and competitors may offer automation; the differentiation would be an explicit user cap, independently verifiable trigger, open keeper, and receipt.

It would require a separately accounted reserve (not already counted as active margin), a protection policy/PDA, add-margin accounting, user cancellation/limits, price and health checks, keeper integrations, and UI controls. Main risks include unwanted collateral deployment, griefing/early activation, oracle gaps, stale feed, reserve accounting, and conveying a false guarantee. It should not be attempted before submission; it needs a dedicated threat model and integration/fuzz testing.

## 10. Alternative Feature Opportunities

1. **Manual add-margin and partial position reduction.** This addresses the current “see risk, close all” limitation and improves trader control. It needs a new margin-adjusted liquidation formula, position-state accounting, token transfer constraints, UI controls, and exhaustive tests. It is worthwhile after the hackathon, but common functionality rather than a strong standalone differentiator.
2. **Independent keeper health and failover view.** Show last successful price read, feed age, keeper heartbeat, last successful liquidation, RPC health, and a second independent keeper. This improves real demo reliability and substantiates permissionless operation. It is an operations feature; keep a clear non-authoritative status label.

### Not worth building before submission

- Prediction-market support or a pm-AMM bounty integration: unrelated scope and requires a real core integration/traction, not a mock.
- Funding rates, multi-collateral, cross-margin, LP shares, multiple markets, order book, social/copy trading.
- Mainnet deployment or claims of production readiness.
- Yellowstone/Jito integration as a feature headline before a stable public RPC/keeper demonstration. Use available RPC support if it improves reliability, but do not conflate infrastructure access with product differentiation.
- A generic price chart, cosmetic redesign, or more leverage. None addresses the current bottleneck.

## 11. Hackathon Judging Scorecard

Scores use the requested categories. A score of 10 means exceptional relative to a broad hackathon cohort, not merely “works.”

### Scenario A — current state

| Category | Score / 10 | Weighted points / 100 | Why |
|---|---:|---:|---|
| Problem significance and real-world usefulness (20%) | 5.5 | 11 | Liquidation transparency is real, but current product does not solve liquidity, execution, or capital-efficiency needs. No user adoption evidence. |
| Product differentiation and originality (20%) | 5.0 | 10 | The auditable keeper loop is a credible wedge; exact threshold and permissionless liquidation are not enough alone to distinguish a venue. |
| Technical execution (20%) | 7.0 | 14 | Careful integer math, typed oracle, account constraints, meaningful tests, evidence. Discounted for unverified integration rerun, lint/format failures, and simplistic economics. |
| End-to-end functionality (20%) | 6.0 | 12 | Live app loads and devnet flow is documented. Keeper is not hosted, fresh deployed-wallet liquidation was not confirmed, and only demo-oracle liquidations are measured. |
| Solana ecosystem relevance (10%) | 8.0 | 8 | Anchor accounts, Pyth account checks, PDAs, permissionless transactions, and devnet evidence are native. Shared mutable Market account limits concurrency. |
| Product experience and presentation (10%) | 4.0 | 4 | Strong visual concept and clear demo controls, but README video placeholder, private source, limited risk controls, and unclear keeper liveness. |
| **Total** |  | **59 / 100** | **Technically above average; submission package currently average.** |

### Scenario B — realistic improvement, not wishful scoring

Assume the repo becomes public after a secret/history review; a recorded video is published; the deployed URL is rehearsed successfully from a clean wallet; keeper uptime is monitored through judging; claims and known discrepancies are corrected; the receipt feature is implemented only if its tests pass. Do **not** assume an audit, mainnet launch, new liquidity model, or fully built auto-margin guard.

| Category | Score / 10 | Weighted points / 100 | Why |
|---|---:|---:|---|
| Problem significance and real-world usefulness (20%) | 6.0 | 12 | Better proof and reliability improve user trust, but do not change the venue’s market-quality constraints. |
| Product differentiation and originality (20%) | 6.5 | 13 | Event-specific receipts make the verifiability thesis much more tangible, though still not a moat against mature venues. |
| Technical execution (20%) | 7.5 | 15 | A correct, tested receipt plus transparent build status raises credibility; underlying economic simplifications remain. |
| End-to-end functionality (20%) | 8.0 | 16 | A rehearsed hosted keeper and video make the central loop independently accessible; demo oracle remains a labeled controlled market. |
| Solana ecosystem relevance (10%) | 8.0 | 8 | Same strong on-chain/oracle fit; no significant architecture change. |
| Product experience and presentation (10%) | 8.0 | 8 | Public repo, working video, clear statuses, and receipt presentation materially improve judge experience. |
| **Total** |  | **72 / 100** | **Competitive submission, not a presumptive winner.** |

The 13-point improvement is conditional on completion and re-test. If the repo remains private, video is absent, or keeper uptime is uncertain, do not use Scenario B’s score.

### Judge simulation

1. **Shortlist today?** Not from the public package as it stands. A public repo and a working recording could change that.
2. **Serious main-prize contender today?** No. The concept is narrower and technically cleaner than average, but the product is not competitive as a trading venue and presentation is incomplete.
3. **What prevents a win?** No independent source access, no video, no operationally robust keeper, no real-Pyth liquidation evidence, no external liquidity, and no established users.
4. **What would make it memorable?** A judge can open a receipt and see the exact on-chain price, position inputs, health calculation, and permissionless liquidator transaction—all live and reproducible.
5. **What might beat it?** A project with a similarly reliable demo and a clear real user, but with genuine liquidity/market access, a more complete risk-control workflow, user traction, or a more differentiated product.
6. **Single biggest loss reason:** Judges classify it as a demo of a feature rather than a product people would switch to.

**Competitiveness classification today: Average.** The *engineering quality* is above average; overall competitiveness is constrained by package completeness, market design, and source accessibility. After the P0 improvements, “Competitive” is supportable. “Strong contender” or “Potential winner” is not supportable without knowing the field and showing real user value.

## 12. Current Competitiveness Assessment

Tripwire has a clear hackathon wedge and real evidence, but it is not the first transparent perp, the first permissionless liquidation system, or a deeper risk engine than established Solana venues. The independent-on-chain-check claim is technically strong and appropriately scoped. The measured comparison against polling is a useful controlled experiment, not evidence that Tripwire outperforms Drift/Jupiter or protects real positions faster.

The event’s judging question is whether people would use it. A trader currently has no reason to switch from a mature venue for execution/liquidity; a protocol developer might inspect the source, but the repo is private. A judge might be interested in the architecture, but the video is missing. That is why the current overall result is average despite above-average engineering effort.

No probability estimate is given: the set and quality of competing submissions are unknown.

## 13. Improved Competitiveness Assessment

The credible “improved” case within the remaining time is operational and evidentiary, not a newly invented derivatives market:

- source repository public after secret scan and history review;
- recorded, honest demo with a single uninterrupted controlled-price liquidation segment;
- video includes explorer proof, test counts, limitation labels, and distinction between controlled-price and Pyth market;
- keeper runs through judging with a second recovery path or clear offline status;
- live site rehearsed with fresh wallet and enough test funds/keeper SOL;
- public RPC issue addressed with a reliable authorized endpoint if available;
- claims corrected: “liquidation threshold” rather than “exact guaranteed price,” “distance to line” rather than implied account health, and “price update sent to chain → confirmed” rather than external market crossing;
- ideally, a small tested liquidation receipt feature.

That would make Tripwire easier to verify and more memorable, but still not a production venue. It should move the classification to **Competitive**, not automatically to “Strong contender.” The longer-term auto-margin guard could improve trader value only after it has a safe implementation and real-user validation.

## 14. Prioritized Execution Roadmap

Submission deadline in the project docs is 8 December 2026 at 4:00pm ET. The following plan assumes limited remaining time; stop feature work early enough to rehearse and submit.

| Priority | Work | Why / judging impact | Complexity / dependencies | Main risks | Demonstration |
|---|---|---|---|---|---|
| **P0** | Make the GitHub repo public after secret/keypair history scan; verify README links from an incognito browser. | Restores the source-verification and reproducibility argument. High credibility impact. | Low operational effort; requires owner action and secret/history review. | Publishing secrets or private information; never bypass the scan. | Open repo URL unauthenticated; navigate to program, tests, evidence. |
| **P0** | Record and publish a 2–3 minute video. | The video is a submission deliverable and proves the real user flow. | Low-to-medium; needs keeper alive, funded demo wallet, quiet recording. | Recording a non-repeatable failed run; use actual transaction and label controlled price. | Wallet → open → tripwire → strictly cross line → keeper tx → feed/Explorer → limitation note. |
| **P0** | Keep the keeper online and add an operational fallback/status check. | Protects live demo from a sleeping laptop or RPC disconnect. | Medium ops; needs key safely stored outside repo, SOL, stable RPC, restart procedure. | Key exposure, public faucet drain, process silently dying. | Show last heartbeat / process state; run end-to-end once while recording. |
| **P0** | Rehearse deployed URL with a clean wallet and supported browser. | Page-load evidence is not end-to-end evidence. | Medium; requires devnet SOL/test USDC and hosted keeper. | Public endpoint rate limits; wallet setup; faucet throttling. | Fresh profile: connect, faucet, open, trigger, confirm, close if not liquidated. |
| **P0** | Correct overly broad statements and known documentation mismatches. | Judges notice “exact,” “health,” skew-cap, and solvency claims. | Low; ensure language matches code. | Accidentally weakening the clear pitch; use concise qualifiers. | README and video say controlled-price trials only, not a real-Pyth liquidation. |
| **P1** | Add liquidation receipt/explanation if it can be tested using existing events. | Turns the wedge into an inspectable artifact; improves differentiation. | Medium; event decode, math reuse, UI error states. | False verification from missing historical state; show “unavailable” instead of guessing. | Click a live liquidation and reconcile inputs/output with transaction. |
| **P1** | Add explicit keeper/feed/RPC status to app or video. | Makes reliability visible, not implied. | Low-to-medium, can be a read-only status check. | A stale heartbeat can mislead; include timestamps and “best effort” label. | Demonstrate online and show the offline/error state if feasible. |
| **P2** | Run independent keepers or a real RPC comparison and publish raw results. | Tests permissionless resilience and reduces single-operator dependence. | Medium/high; multiple wallets/hosts and controlled experiment. | Unequal RPC/host conditions; avoid claiming statistical superiority from tiny sample. | Show both keepers detecting/competing on same market; only one transaction succeeds. |
| **P2** | Build bounded add-margin / risk guard prototype. | Makes the visible tripwire actionable for traders. | High; new math, token movement, user authorization, tests, UI. | Unintended collateral lock, manipulation, stale price, under-tested accounting. | Only after a dedicated threat model and full integration suite. |
| **P3** | Replace house model with LP/counterparty design, aggregate risk caps, loss waterfall and funding. | Necessary before a serious independent venue. | Very high; economic design, governance, contracts, audits, liquidity. | Insolvency, adverse selection, regulatory/operational risk. | Simulation, independent review, capped testnet program; not a hackathon patch. |
| **P3** | Rework shared writable state and add sharded/account-scalable risk accounting. | Removes market-wide write contention for a growing venue. | Very high; account model and atomicity changes. | Inconsistent OI/accounting across shards. | Stress test with concurrent transactions and invariant checking. |
| **P3** | External audit, deployment verification, multisig, incident/monitoring runbooks. | Required before real funds; central to trust. | High, cannot be responsibly compressed into this deadline. | False confidence from checklist-only review. | Public audit/reproducible build and operational drill. |

### Time allocation recommendation

**Do not spend the remaining hours on a new protocol instruction.** Spend them on source access, secret/history review, video, keeper uptime, and clean-wallet rehearsal. If those finish early, add the read-only receipt only if there is enough time for test and verification. A fresh feature that cannot be rebuilt or tested is more likely to reduce trust than increase the score.

## 15. Recommended Product Positioning

### Position Tripwire honestly

- **Sharper positioning:** Open, verifiable liquidation tooling for Solana perps, demonstrated through a single-market devnet product.
- **One sentence:** *Tripwire makes a perp liquidation explainable: traders see the risk line, any keeper can submit, and the program independently checks the oracle and health before closing a position.*
- **Primary user today:** A Solana protocol engineer or risk reviewer who wants a transparent reference for permissionless, oracle-checked liquidations.
- **Demo user:** A retail trader who wants a clear preview of isolated-position risk. Do not imply this demo venue currently offers the liquidity and protections of a mature exchange.
- **Strongest problem to own:** Traders and protocol reviewers need to know why a liquidation happened and whether the trigger was valid—not merely that a keeper transaction landed.
- **Competitive advantage:** A small, inspectable health rule and a measured keeper loop with on-chain authority, backed by reproducible evidence.
- **Most important missing capability:** User-controlled risk action (for example, capped add-margin guard) after the liquidation line is visible; this is a roadmap item, not a deadline feature.

### Best end-to-end user journey

1. Open a landing page that states devnet/test collateral and the demo-oracle distinction immediately.
2. Connect a wallet and receive clearly labeled test funds.
3. Choose demo mode for a repeatable demonstration, or real Pyth for live-feed observation.
4. Preview size, maintenance requirement, liquidation threshold, worst-case loss, and oracle freshness.
5. Open an isolated position.
6. Monitor entry, current price, PnL, distance to liquidation, and keeper/price-feed availability.
7. If using the controlled demo market, strictly cross the threshold and observe the permissionless keeper transaction.
8. Inspect a liquidation receipt showing the on-chain inputs and recomputed health result.
9. Close/settle or view the liquidation fee and insurance allocation.
10. Learn what this prototype does not guarantee: market price, continuous oracle updates, external liquidity, audited safety, or production availability.

### Architecture for the strongest future version

- Anchor program remains the settlement authority, with enforced market registry/authority, robust oracle guards, per-position risk state, bounded user policy, and a complete persistent loss accounting model.
- Separate or shard high-write aggregate accounting to reduce a global writable market lock, while preserving atomic solvency checks.
- Pyth updates remain validated on-chain; consider a design that accounts for update cadence, stale-feed exit behavior, and divergence rather than only age/confidence.
- Open keeper SDK supports independent operators, retries, simulations, telemetry, and fee/race visibility without special authority.
- A read-only indexer produces durable liquidation receipts from program events and transaction metadata.
- Frontend separates **distance to threshold**, **actual maintenance health**, **oracle freshness**, and **keeper availability**. Any automation is opt-in and capped by user authorization.

### Keep outside the MVP

Cross-margin, multi-market, token/governance, prediction markets, copy trading, a general order book, mainnet real funds, high leverage, and untested keeper priority strategies. Build a single user-protection workflow and make its safety properties measurable before expanding scope.

## 16. Final Winning Strategy

Tripwire’s strongest chance is to make the judge ask: **“Can I verify this liquidation myself?”** That is a more specific and credible question than “Would I trade here instead of Jupiter or Drift?”

For this submission:

1. **Publish the source safely.** Secret scan the full history and repo, then make the repository public and validate it from a logged-out session.
2. **Make the demo deterministic.** Run the devnet keeper continuously, use a tested fresh wallet, choose an input that crosses strictly beyond maintenance, and have a manual backup path if the keeper is unavailable.
3. **Record the real loop.** Keep the controlled oracle visibly labeled; show the actual transaction, slot, and emitted liquidation. Do not splice in simulated market data or imply that the 60 demo trails were real-Pyth liquidations.
4. **Make evidence inspectable.** Link raw CSVs and explain that the reported clock begins at the controlled price transaction, not the external market crossing. If feasible, make one liquidation receipt reproducible.
5. **Avoid adding risk.** Do not ship auto-margin, funding, a mainnet deployment, or a rushed economic rewrite before deadline.
6. **Pitch the product that exists.** “A verifiable liquidation reference and demo perp” is less grand than “a real competing perp DEX,” but more credible and distinctive.

The engineering is good enough to earn attention. The current package makes the judge work too hard to see it. Remove those barriers, and Tripwire becomes a credible competitive submission. It still will not be the obvious main-track winner without stronger user demand or a real advantage over established trading venues—but a compelling, reproducible proof of liquidation correctness could make it one judges remember.
