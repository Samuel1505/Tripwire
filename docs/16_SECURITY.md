# 16 — Security: Threat Model and Checklist

Hackathon context: devnet test funds, but judges read code. A clean security story is part of "quality of execution".
Do **not** claim audited. Say "reviewed with the checklist below; unaudited".

## Assets and trust

| Asset | Who can affect it |
|---|---|
| Vault funds (margin, house, insurance) | only program logic via PDA signer |
| Position accounts | owner (open/close); anyone (liquidate when unhealthy) |
| Market params | `authority` only |
| Price | Pyth (trusted oracle), validated by program |
| Liquidator | **untrusted**; permissionless |

## Threats and required controls

| Threat | Control |
|---|---|
| Fake oracle account passed in | Use typed `Account<PriceUpdateV2>`; assert feed id == `market.pyth_feed_id`; owner check by Anchor |
| Stale/low-quality price used to liquidate or open | `max_price_age_secs`; `max_conf_bps`; positive price |
| Liquidate a healthy trader | On-chain health test using fresh oracle; revert `NotLiquidatable`; tested incl. boundary |
| Trader avoids liquidation by DoS | `liquidate` needs no trader signature; no dependence on trader accounts being writable beyond the Position PDA |
| Close another user's position | Position PDA derived from `[b"position", market, trader]` + `trader: Signer`; `has_one = trader` |
| Wrong vault / mint / token program | Constraints: `vault.key() == market.vault`, `mint == market.collateral_mint`, `token_program: Program<Token>` |
| Rounding drains vault over many ops | Round against the trader; invariant fuzz test |
| Integer overflow/underflow | `checked_*`, `u128/i128` intermediates, `overflow-checks = true` in release profile (`Cargo.toml [profile.release]`) |
| Reentrancy via CPI | Only CPI to SPL Token; update state **before** transfers (checks-effects-interactions) |
| House insolvency (profit payout > funds) | OI cap, skew cap, `min(payout, available)`; document under-collateralization; devnet only |
| Bad-debt accounting error | Bad-debt tests; invariant `vault == Σmargins + house + insurance` |
| Admin key compromise | Devnet: throwaway. Mainnet gate: multisig (`18`) |
| Front-running a liquidation | Permissionless race is the intended model; fee incentivizes keepers; note MEV/priority-fee dynamics as a known property |
| Price-update ordering games within staleness window | Short max age; document; mainnet would need tighter + conf checks |
| Account closing / revival attacks | Anchor `close =` (zeroes discriminator, drains lamports); don't allow re-init within same tx confusion; PDAs unique |
| Pause abuse | Pause only blocks `open`; `close` and `liquidate` always work, so pausing can't trap users or block liquidations |
| Faucet abuse (UI) | Rate limit per wallet/IP; faucet wallet holds only test tokens |
| Secrets leakage | `.gitignore` keypairs/.env; secret scan before publishing; no RPC keys in `NEXT_PUBLIC_*` |

## Anchor-specific checklist (review every instruction before commit)

- [ ] Every account has the right type (`Account`, `Signer`, `Program`) — no needless `UncheckedAccount` (if used, comment `/// CHECK:` with the reason)
- [ ] Every PDA uses `seeds` + `bump` constraints; bumps stored and reused (canonical bump)
- [ ] `has_one` / `address` / `constraint` on all cross-references
- [ ] `init` vs `init_if_needed`: **avoid `init_if_needed`**
- [ ] Token accounts: check `mint`, `owner/authority`
- [ ] PDA signer seeds used for Vault transfers (Market PDA is vault authority)
- [ ] No `unwrap()`/`expect()` on user-influenced values; errors are typed
- [ ] Events emitted after state changes
- [ ] `declare_id!` matches deployed key; upgrade authority known
- [ ] Compute budget measured for `liquidate`

## Review process before submission

1. Self-review each instruction against the checklist (30 min).
2. `cargo clippy -- -D warnings`, `cargo audit` (dependency advisories).
3. Run the randomized invariant test with several seeds.
4. Run a secret scan on the repo (`gitleaks detect`).
5. Optionally ask Claude Code to run `/security-review` on the branch and fix real findings.
6. Record the result honestly in README "Safety properties" table and limitations.

## Known limitations to disclose

- Unaudited; devnet only
- House-vault counterparty model may be insolvent under extreme one-sided moves
- Oracle risk = Pyth risk; staleness window allows slightly old prices
- No funding rate in v1 → no market mechanism to balance long/short skew (OI/skew caps substitute)
- Permissionless liquidation → racing/priority-fee dynamics not modeled
