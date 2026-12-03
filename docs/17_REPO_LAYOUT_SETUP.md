# 17 — Fresh Repo Layout and Toolchain Setup

## Why a new repo

Judges score what was built during the hackathon. A **new repository** with its first commit inside the window, all-new code,
removes any ambiguity. The old repo (`~/Desktop/dev/PerpHinge`) stays as read-only reference.

```sh
mkdir -p ~/Desktop/dev/Tripwire && cd ~/Desktop/dev/Tripwire
git init
# copy the docs set in (CLAUDE.md goes at the repo root; the rest under docs/)
cp ~/Desktop/docs/CLAUDE.md ./CLAUDE.md
mkdir -p docs && cp ~/Desktop/docs/[0-9]*.md docs/
```
Write `.gitignore` **before the first commit**:
```
target/
node_modules/
.env
.env.*
!.env.example
*-keypair.json
*.json.key
.anchor/
.next/
test-ledger/
# keep these OUT of git even if named differently:
# ~/.config/solana/*.json must never be copied into the repo
```

## Toolchain (record exact versions in README; pin them)

| Tool | Notes |
|---|---|
| Rust (stable) + `rustup` | `rustup update stable` |
| Solana CLI (Agave) | install from the official docs; `solana --version` **VERIFY current stable** |
| Anchor (via `avm`) | `avm install <ver> && avm use <ver>`; pick the version compatible with the Pyth receiver SDK **VERIFY** |
| Node 20+ and `yarn`/`npm` | for tests, liquidator, app |
| Vercel CLI | frontend deploy |
| (optional) `gitleaks`, `cargo-audit` | security checks |

Scaffold:
```sh
anchor init tripwire --javascript=false   # TS tests are the default; confirm flags for the pinned version
```

## Target layout

```
Tripwire/
├── CLAUDE.md                       # entry file for Claude Code (from the docs set)
├── README.md
├── NOTICE.md                       # third-party components
├── LICENSE
├── Anchor.toml
├── Cargo.toml                      # [profile.release] overflow-checks = true
├── docs/                           # these planning docs
├── programs/tripwire/
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs                  # declare_id!, #[program] entrypoints
│       ├── state.rs                # Market, Position
│       ├── errors.rs
│       ├── events.rs
│       ├── math.rs                 # pure integer math (+ unit tests)
│       ├── oracle.rs               # Pyth read + normalization
│       └── instructions/
│           ├── mod.rs
│           ├── initialize_market.rs
│           ├── fund.rs
│           ├── open_position.rs
│           ├── close_position.rs
│           ├── liquidate.rs
│           └── set_paused.rs
├── tests/                          # Anchor TS integration tests + vectors.json
├── liquidator/                     # TS bot (src/, scripts/trail.ts, latency.py, .env.example)
├── app/                            # Next.js frontend
├── scripts/                        # init_market.ts, smoke.ts, faucet helpers
└── evidence/                       # CSVs from live devnet runs, deployment.md
```

## `Cargo.toml` essentials

```toml
[profile.release]
overflow-checks = true
lto = "fat"
codegen-units = 1
[profile.release.build-override]
opt-level = 3
incremental = false
codegen-units = 1
```

## Environment files (examples only; real values never committed)

`liquidator/.env.example`, `app/.env.example`, `scripts/.env.example` — list every variable with a placeholder.

## First-hour checklist

- [ ] `anchor build` passes on the scaffold
- [ ] `cargo test` runs (add one trivial math test)
- [ ] Throwaway devnet keypair created and funded
- [ ] Repo pushed to GitHub (public or private-until-submission; make public before submitting)
- [ ] CLAUDE.md at repo root; confirm Claude Code picks it up (`/memory` or start a session in the repo)

## Working with Claude Code in the new repo

- Start each session: "Read CLAUDE.md and docs/05_PROGRAM_SPEC.md, then implement <instruction> with tests."
- Give one instruction/module per session task; ask for tests alongside.
- After each task: `anchor build && cargo test` before moving on; commit.
- Keep the "Current status" checklist in CLAUDE.md up to date so new sessions resume correctly.
