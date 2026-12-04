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

## Third-party components

Versions are pinned in `Cargo.lock`, `yarn.lock` and `app/package-lock.json`. Licenses are as declared by each project; check the package metadata for the authoritative text.

| Component | Use | License |
|---|---|---|
| Anchor (`anchor-lang`, `anchor-spl`, `anchor-cli`, `@anchor-lang/core`) | program framework, TS client | Apache-2.0 |
| Solana / Agave CLI and SDK, `@solana/web3.js` | toolchain, transactions | Apache-2.0 / MIT |
| `pyth-solana-receiver-sdk` | typed read of Pyth `PriceUpdateV2` accounts | Apache-2.0 |
| Pyth Network | price data (devnet SOL/USD push feed) | data/service; see Pyth terms |
| SPL Token, `@solana/spl-token` | collateral transfers, token accounts | Apache-2.0 |
| `@solana/wallet-adapter-*` | wallet connection (Phantom, Solflare) | Apache-2.0 |
| Next.js, React | web app | MIT |
| Tailwind CSS | styling | MIT |
| **GSAP** (GreenSock) | scroll and entrance animations | GreenSock "Standard no-charge license" (https://gsap.com/standard-license), **not** an OSI open-source license; free to use, with restrictions on redistribution in tools that compete with GreenSock's own |
| Space/Geist/JetBrains Mono/Instrument Serif via `next/font/google` | typefaces | SIL Open Font License 1.1 |
| `serde`, `serde_json` (dev-dependency) | export math test vectors | MIT / Apache-2.0 |
| Mocha, Chai, TypeScript | tests, tooling | MIT / Apache-2.0 |

## Copied snippets

None. The visual design of the landing page was inspired by the look of another hackathon project's site (dark, scroll-driven, mono-caps labels);
no code, copy, images or assets were taken from it. The starfield, scroll scenes and layout are original to this repository, and the palette and typography were chosen independently.
