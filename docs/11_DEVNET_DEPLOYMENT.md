# 11 — Devnet Deployment Runbook

Everything to take the program from local to a live devnet product. Commands are templates; fill versions/IDs as you go.

## 0. Prerequisites

```sh
solana --version ; anchor --version ; node --version ; rustc --version   # record in README
solana config set --url devnet
solana-keygen new --outfile ~/.config/solana/perphinge-deployer.json --no-bip39-passphrase   # THROWAWAY, devnet only
solana config set --keypair ~/.config/solana/perphinge-deployer.json
solana airdrop 2          # repeat; devnet faucet is rate-limited → use https://faucet.solana.com if it fails
solana balance
```
A program deploy needs roughly 2–5 SOL of rent depending on binary size; check with `solana program show` / build size.
Never reuse a keypair that holds real funds. Add `*.json` keypairs and `.env` to `.gitignore` first.

## 1. Build and local test

```sh
anchor build
anchor keys list              # program id from target/deploy/tripwire-keypair.json
# put the id in: programs/tripwire/src/lib.rs declare_id!(...) and Anchor.toml [programs.devnet]
anchor build                  # rebuild after changing declare_id
anchor test                   # must be green before deploying
```
**Back up `target/deploy/tripwire-keypair.json`** (outside the repo). Losing it means you cannot redeploy to the same program id.

## 2. Deploy

```sh
anchor deploy --provider.cluster devnet
solana program show <PROGRAM_ID> --url devnet
```
Upload the IDL so explorers/clients can decode (`anchor idl init -f target/idl/tripwire.json <PROGRAM_ID> --provider.cluster devnet`). **VERIFY** the command for the pinned Anchor version.

Record: program id, deploy tx signature, slot, upgrade authority → `evidence/deployment.md`.

## 3. Collateral mint

Choose one and say which in the UI/README:
- **A. Our own test mint** (6 decimals): create with `spl-token create-token --decimals 6`; mint a large supply to a faucet wallet. Full control, easy faucet. Label "test USDC".
- **B. Circle devnet USDC** (mint **VERIFY**: devnet USDC mint address) — more "real", users get it from Circle's faucet; we can't mint.
Default: **A** for demo reliability, optionally B later.

## 4. Initialize markets

Script `scripts/init_market.ts`:
1. `initialize_market` (market_id 0, real Pyth SOL/USD feed id, params from `05`).
2. `fund_house` (e.g. 50,000 test USDC) and `fund_insurance` (e.g. 5,000).
3. (If using a demo-oracle market) `initialize_market` again with market_id 1 and the demo oracle. Label it.
4. Print addresses (Market, Vault) → `.env` files for liquidator and app.

Suggested devnet params: `max_leverage=10`, `mm=500`, `fee=250`, `max_price_age_secs=30`, `max_conf_bps=100`, `max_oi=100_000 USDC`.

## 5. Smoke test on devnet (before building more)

```sh
ts-node scripts/smoke.ts    # faucet → open → close → assert balances and invariant
```
If this fails, fix before touching liquidator/UI.

## 6. Run the liquidator

```sh
cd liquidator && npm i && cp .env.example .env   # fill values
npm run liquidator
```
Run it under `tmux`/`screen` or a small VPS/Fly/Railway free tier for the judging window **if you want the live demo to
keep liquidating while judges try it** (judging runs to 15 Dec). A laptop that sleeps = a dead demo. Plan hosting on Day 4.

## 7. Deploy the frontend

```sh
cd app && vercel --prod        # env: NEXT_PUBLIC_RPC_URL, NEXT_PUBLIC_PROGRAM_ID, NEXT_PUBLIC_MARKET
```
Test from a different device/network.

## 8. Operate during judging (through 15 Dec)

- [ ] Check daily: deployer SOL balance, liquidator alive, house liquidity not drained, devnet not reset (devnet can be wiped rarely; have a redeploy script + the saved program keypair).
- [ ] Keep upgrade authority: you may need a hotfix. Do **not** make the program immutable until after judging.
- [ ] Don't change on-chain behavior after submission without noting it; judges may re-run your evidence.
- [ ] Keep a "redeploy from scratch" script: build → deploy → init → fund → restart liquidator → update env/Vercel (should take < 15 minutes).

## 9. Verifiability

Devnet programs can't be verified via the mainnet verified-builds registry. Instead: tag the repo (`devnet-v1`), publish the
IDL, and in the README give `solana program dump` + `sha256sum` instructions so a reviewer can compare the deployed binary
with `anchor build --verifiable` output (**VERIFY** workflow). Mirrors the `deployed-v1` tag practice from the old project.

## Troubleshooting quick list

| Symptom | Likely cause |
|---|---|
| airdrop fails | rate limit → web faucet, or wait |
| deploy "insufficient funds" | need more SOL for program rent/buffer |
| `AccountNotInitialized` | wrong PDA seeds client vs program |
| tx too large with oracle post | use push feed (option B in `07`) or versioned tx + lookup table |
| `StalePrice` always | feed not updating on devnet → switch option, check feed account |
| ConstraintTokenOwner | wrong ATA/authority passed |
