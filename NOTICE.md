# NOTICE — third-party components and provenance

Tripwire is a Solana-native perpetuals program built during the Solana "Perps and Prediction Markets" hackathon.
All code in this repository was written fresh in this repo during the hackathon window.

## Ideas carried over from an earlier project (disclosure)

Tripwire is a pivot of an earlier project, **PerpHinge** (a Uniswap v4 perp hook on Unichain Sepolia with a Reactive Network
liquidation trigger). **No source code was copied.** The following *concepts* were carried over and re-implemented from
scratch in Rust against the written spec in `docs/06_MARGIN_MATH.md`:

- isolated-margin leverage model and the maintenance-margin / liquidation-price formulas
- the "permissionless, event-driven liquidator re-checked by the program" architecture
- the evidence-CSV approach to reporting measured latency

## Open-source dependencies (to be completed as they are added)

| Component | Use | License |
|---|---|---|
| Anchor (`anchor-lang`, `anchor-spl`, `anchor-cli`) | Solana program framework | Apache-2.0 |
| Solana / Agave CLI & SDK | toolchain, SDK types | Apache-2.0 |
| `pyth-solana-receiver-sdk` | read Pyth `PriceUpdateV2` accounts | Apache-2.0 |
| SPL Token | collateral transfers | Apache-2.0 |
| `serde`, `serde_json` (dev-dependency) | export math test vectors | MIT / Apache-2.0 |

Copied snippets: none so far. Any copied snippet must be listed here with its source and license.
