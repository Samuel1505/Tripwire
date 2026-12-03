# 09 — Frontend Spec

Goal: the **real-user surface** the old project lacked. A judge must go from zero to a liquidation without reading docs.
Stack: Next.js (App Router) + TypeScript + Tailwind + `@solana/wallet-adapter` + `@coral-xyz/anchor` with the generated IDL. Folder: `app/`.

## Screens (single page is enough)

### 1. Header
- Network badge: **DEVNET** (always visible; red/amber for demo-oracle market: "DEMO ORACLE – controlled price").
- Wallet connect button; SOL + test-USDC balance.
- Market selector (only if two markets: real-Pyth and demo-oracle).

### 2. Market panel
- Live SOL/USD price (from Pyth account subscription), confidence, last update age ("0.4s ago"), staleness warning if > max age.
- Open interest long/short, house liquidity, insurance fund.

### 3. Trade panel
- Side toggle (Long/Short), margin input (USDC), leverage slider 1–10x.
- **Live preview before sending:** notional, entry price, **liquidation price**, distance to liquidation (%), fee, "you lose all margin if price reaches X".
- Buttons: `Get test USDC` (devnet faucet), `Open position`.
- Disabled states with reasons (no wallet, insufficient USDC, exceeds OI cap, market paused).

### 4. Position panel (if the wallet has a position)
- Side, size, margin, entry, current price, **PnL (live)**, **health bar** (green→red) showing distance to liquidation band.
- Liquidation price marker on a mini price line.
- `Close position` button.
- If liquidated: banner with the liquidation tx link (Solana Explorer, devnet), fee paid, remaining margin.

### 5. Liquidation feed ("the hinge")
- Live list of recent `Liquidated` events (from program logs via `connection.onLogs` + parsing with Anchor `EventParser`, or from an indexed endpoint):
  trader (shortened), price, slot, tx link, **"slots after price update"** where known.
- This is the visual proof of the product's wedge. Make it prominent.

### 6. Footer
- Program id, market address (link to explorer), link to GitHub, "Devnet test funds only. Unaudited."

## State and data

- Accounts via `program.account.market.fetch`, subscribe with `connection.onAccountChange` for Market, Position (PDA derived from wallet), and the price feed.
- Compute PnL/liq price client-side with the **same math** (shared test vectors from `06`).
- Derive PDAs with the same seeds as the program (single `pda.ts` module).
- Transactions: build with Anchor; show a toast with the signature + explorer link; wait for `confirmed`; refetch.
- Error mapping: map `PerpError` codes to human text (NotLiquidatable, StalePrice, ExceedsOpenInterestCap...).

## UX rules

- Never show a number without units. USDC with 2 decimals, prices 2–4 decimals.
- Be explicit about risk: "10x: a 5% move against you liquidates you."
- Show *why* a button is disabled.
- Mobile-responsive minimum (judges may open on a phone); the trade + position panels stack.
- Loading and empty states for every panel. No dead UI.
- Dark theme default, high contrast, color not the only state indicator (health bar also has text).

## Devnet faucet

- If we own the test mint: `Get test USDC` calls a small script/API route that mints (rate-limited per wallet) — **keep the mint authority key out of the repo; use a serverless route with an env secret, or simpler: pre-mint a large supply and have the route transfer from a faucet wallet.**
- Simplest fallback: link to the official devnet USDC faucet (Circle) if using the real devnet USDC mint. Decide in Day 2; whichever is used, say so in the UI.

## Hosting

- Deploy to Vercel (free). Env: `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_PROGRAM_ID`, `NEXT_PUBLIC_MARKET`. **No secrets in `NEXT_PUBLIC_*`.**
- Test in a clean browser profile with a fresh Phantom account on devnet before submitting.

## Out of scope (v1)

Charts with history (a simple sparkline from recent price updates is enough), order types, multiple markets beyond the 2 above, social, mobile app.
