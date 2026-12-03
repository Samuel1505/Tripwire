# 03 — Architecture

## Components

```
┌───────────────┐   wallet tx    ┌──────────────────────────────┐
│  Web UI       │───────────────▶│  Anchor program `tripwire`  │
│  (Next.js)    │◀── account     │  Market · Vault · Position    │
└───────────────┘    subscribe   │  open / close / liquidate     │
        ▲                        └──────────────▲───────────────┘
        │ reads positions                      │ reads price
        │                                      │
┌───────┴───────────┐   liquidate tx   ┌───────┴────────────┐
│  Liquidator       │─────────────────▶│  Pyth PriceUpdateV2 │
│  (watcher, TS)    │◀─ account/price  │  (SOL/USD)          │
│  tracks positions │   updates (ws)   └────────────────────┘
└───────────────────┘
```

### 1. On-chain program (`tripwire`)
Holds all money and all rules. Single market in v1 (SOL-USD). Authority for every state change; it never trusts the liquidator.

### 2. Oracle (Pyth)
Pull-oracle: a `PriceUpdateV2` account holds a verified price. For `open/close/liquidate`, the transaction includes a fresh
price-update account (posted in the same tx or just before, via Hermes data) **or** reads the sponsored push feed account
(**VERIFY** which is more reliable on devnet; see `07`). The program enforces max age and max confidence.

### 3. Liquidator (off-chain)
Replaces the Reactive contract. Does three things:
1. Loads all open `Position` accounts (`getProgramAccounts` with filter) and keeps them in memory; subscribes to program account changes (`onProgramAccountChange`) to add/remove positions.
2. Subscribes to the price account (`onAccountChange`, or Yellowstone gRPC if available) so it wakes on each price update.
3. For positions past their band (with early buffer), builds and sends `liquidate`, retries on failure, records timing to `evidence/`.

It holds **no special authority**: `liquidate` is permissionless, so anyone (including judges) can run their own liquidator.
The liquidator earns the on-chain liquidation fee, which is the real incentive model.

### 4. Frontend
Reads market + position accounts, shows the liquidation price/band, health bar, and a live liquidation feed. Sends `deposit`,
`open_position`, `close_position` through the wallet adapter. Test-USDC faucet button on devnet.

## Account model (PDAs)

| Account | Seeds | Holds |
|---|---|---|
| `Market` | `["market", market_id]` | config: oracle feed id, params, OI, insurance balance, authority, bump |
| `Vault` (token account) | `["vault", market]` | all USDC (trader margin + house liquidity + insurance), authority = Market PDA |
| `Position` | `["position", market, trader]` | trader, side, margin, size (notional), entry price, opened slot, bump |

One position per trader per market (matches the original hook). Closing/liquidating **closes the account** and returns rent.

## Money flow

- **Open:** trader USDC → Vault (margin). Position records notional = margin × leverage.
- **Close (profit):** payout = margin + pnl − fees, paid from Vault; profit is backed by the **house liquidity** portion of the Vault.
- **Close (loss):** loss stays in Vault (adds to house liquidity).
- **Liquidation:** remaining margin is split: liquidator fee (2.5% of notional, capped by remaining margin), remainder to insurance fund. If margin is insufficient to cover losses (bad debt), the insurance fund absorbs it; if the fund is empty, debt is socialized as a loss to house liquidity (v1 simplification, documented).

## Counterparty model (v1 simplification)

No order book, no AMM. Traders trade against a **house liquidity vault** priced at the oracle (like the original hook where
the contract held a counterparty balance). Risk: house can lose money if traders are net right. Mitigations: OI cap, per-side
skew cap, admin-seeded devnet liquidity, clear labeling. This is a **hackathon demo design**, not a production LP design
(state this in README limitations; see `15` and `18`).

## Time and ordering

Slots are ~400ms. We measure "origin → liquidation" as `slot(liquidate tx) − slot(price update tx)` and wall-clock
`confirmed − observed`. Do not claim better than slot granularity. See `08`.

## Why this belongs on Solana (use in README)

- ~400 ms slots and cheap transactions make per-price-update liquidation economically viable.
- Pyth pull oracle is native to Solana; the program re-verifies prices atomically within the liquidation transaction.
- PDA-per-position gives O(1) lookup, rent-refunded cleanup and parallel execution across traders.
- Permissionless liquidation + open-source liquidator = anyone can run a keeper, composable with Jito/priority fees.
