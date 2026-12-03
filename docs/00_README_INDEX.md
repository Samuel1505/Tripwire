# Pivot Docs Index

Plan to pivot **PerpHinge** (Unichain + Reactive Network) to a **Solana** perpetuals product for the
Solana "Perps and Prediction Markets" hackathon (deadline **Tue 8 Dec 2026, 4:00pm ET**).

Start with `CLAUDE.md` (the entry file for Claude Code), then read in this order:

| # | File | Purpose |
|---|---|---|
| — | `CLAUDE.md` | Entry file: mission, rules, stack, conventions, status |
| 01 | `01_PIVOT_OVERVIEW.md` | Why pivot, what changes, what stays, positioning |
| 02 | `02_HACKATHON_REQUIREMENTS.md` | Rules, judging criteria, eligibility, how we score |
| 03 | `03_ARCHITECTURE.md` | Components, accounts, data flow, diagrams |
| 04 | `04_PORTING_MAP.md` | Solidity → Rust/Anchor mapping, file by file |
| 05 | `05_PROGRAM_SPEC.md` | Accounts, instructions, errors, events (the build contract) |
| 06 | `06_MARGIN_MATH.md` | PnL, maintenance, liquidation price, fees, with worked examples |
| 07 | `07_ORACLE_PYTH.md` | Pyth on Solana: pulling, posting, staleness, confidence |
| 08 | `08_LIQUIDATOR_WATCHER.md` | Event-driven liquidator and latency measurement |
| 09 | `09_FRONTEND_SPEC.md` | Wallet UI, screens, states |
| 10 | `10_TESTING_PLAN.md` | Unit, integration, devnet trails |
| 11 | `11_DEVNET_DEPLOYMENT.md` | Build, deploy, initialize, verify, operate |
| 12 | `12_DEMO_AND_VIDEO.md` | Demo script, video, README outline |
| 13 | `13_SUBMISSION_CHECKLIST.md` | Everything needed to submit |
| 14 | `14_FIVE_DAY_PLAN.md` | Day-by-day schedule to the deadline |
| 15 | `15_RISKS_AND_CUTS.md` | Risks, scope cuts, fallback ladder |
| 16 | `16_SECURITY.md` | Threat model and program checks |
| 17 | `17_REPO_LAYOUT_SETUP.md` | Fresh repo layout and toolchain setup |
| 18 | `18_MAINNET_PATH.md` | What "live on Solana" means; devnet vs mainnet gates |
| 19 | `19_DIFFERENTIATORS.md` | The wedge: why this beats "yet another perp" |

Items marked **VERIFY** are version- or API-sensitive facts to confirm against current docs before relying on them.
