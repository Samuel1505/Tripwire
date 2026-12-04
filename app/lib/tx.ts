// Transaction builders + error mapping. Framework-agnostic (takes an Anchor Program) so the same code runs in the UI and in node tests.
import * as anchor from "@anchor-lang/core";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { marketPda, vaultPda, positionPda } from "./pda";
import type { MarketCfg } from "./config";

export type TxCtx = { program: anchor.Program; cfg: MarketCfg; trader: PublicKey; mint: PublicKey };
const COMMIT = { commitment: "confirmed" as const };

function accountsFor(c: TxCtx) {
  const programId = new PublicKey(c.cfg.programId);
  const market = marketPda(programId, c.cfg.marketId);
  const ata = getAssociatedTokenAddressSync(c.mint, c.trader);
  return { market, vault: vaultPda(programId, market), position: positionPda(programId, market, c.trader), ata, priceUpdate: new PublicKey(c.cfg.priceAccount) };
}
const ensureAta = (c: TxCtx, ata: PublicKey) => createAssociatedTokenAccountIdempotentInstruction(c.trader, ata, c.trader, c.mint);

export async function openPosition(c: TxCtx, isLong: boolean, marginBase: bigint, leverage: number): Promise<string> {
  const a = accountsFor(c);
  return (c.program.methods as any).openPosition(isLong, new anchor.BN(marginBase.toString()), leverage)
    .accountsPartial({ trader: c.trader, market: a.market, vault: a.vault, position: a.position, traderToken: a.ata, priceUpdate: a.priceUpdate, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId })
    .preInstructions([ensureAta(c, a.ata)]).rpc(COMMIT);
}

export async function closePosition(c: TxCtx): Promise<string> {
  const a = accountsFor(c);
  return (c.program.methods as any).closePosition()
    .accountsPartial({ trader: c.trader, market: a.market, vault: a.vault, position: a.position, traderToken: a.ata, priceUpdate: a.priceUpdate, tokenProgram: TOKEN_PROGRAM_ID })
    .preInstructions([ensureAta(c, a.ata)]).rpc(COMMIT);
}

/** DEMO ORACLE program only. Any signer may call it; the program bounds the price to $50-$300 and confidence to 5%. */
export async function setDemoPrice(c: TxCtx, priceUsd: number): Promise<string> {
  const e6 = (usd: number) => new anchor.BN(Math.round(usd * 1e6));
  return (c.program.methods as any).setDemoPrice(e6(priceUsd), e6(0.05))
    .accountsPartial({ authority: c.trader, demoPrice: new PublicKey(c.cfg.priceAccount) }).rpc(COMMIT);
}

const PROGRAM_ERRORS: Record<string, string> = {
  MarketPaused: "The market is paused, so new positions are blocked. Closing still works.",
  InvalidLeverage: "That leverage is outside the allowed range.",
  MarginTooSmall: "Margin is below the minimum for this market.",
  ExceedsOpenInterestCap: "That would push the market past its open-interest cap. Try a smaller position.",
  InsufficientHouseLiquidity: "The house can't cover a position that large right now. Try less margin or leverage.",
  StalePrice: "The oracle price is too old, so the program refused the trade. Wait for the next price update and try again.",
  PriceConfidenceTooWide: "The oracle's confidence band is too wide at the moment. Try again shortly.",
  InvalidPriceFeed: "The price account does not match this market's feed.",
  NotLiquidatable: "That position is healthy, so the program refused to liquidate it.",
  MathOverflow: "The numbers were too large to process safely.",
  Unauthorized: "This wallet isn't allowed to do that.",
  InvalidMint: "Wrong collateral token for this market.",
  InvalidVault: "Wrong vault account for this market.",
  InvalidParams: "A value was out of range (the demo price must be between $50 and $300).",
};
const BY_CODE: Record<number, string> = Object.fromEntries(Object.keys(PROGRAM_ERRORS).map((k, i) => [6000 + i, k]));

/** Turn anything a wallet, RPC or the program can throw into one sentence a person can act on. */
export function humanError(e: unknown): string {
  const err: any = e;
  const msg = String(err?.message ?? err ?? "");
  const logs: string = Array.isArray(err?.logs) ? err.logs.join("\n") : Array.isArray(err?.transactionLogs) ? err.transactionLogs.join("\n") : "";
  const name: string | undefined = err?.error?.errorCode?.code ?? /Error Code: (\w+)/.exec(logs + msg)?.[1];
  if (name && PROGRAM_ERRORS[name]) return PROGRAM_ERRORS[name];
  const hex = /custom program error: 0x([0-9a-f]+)/i.exec(logs + msg)?.[1];
  if (hex && BY_CODE[parseInt(hex, 16)]) return PROGRAM_ERRORS[BY_CODE[parseInt(hex, 16)]];
  if (/already in use|custom program error: 0x0\b/i.test(logs + msg)) return "You already have a position in this market (one per trader). Close it first.";
  if (/AccountNotInitialized|3012/.test(logs + msg)) return "You don't have an open position in this market.";
  if (/reject|denied|cancel/i.test(msg)) return "You cancelled the request in your wallet. Nothing was sent.";
  if (/insufficient (funds|lamports)|no record of a prior credit|0x1\b/i.test(msg + logs)) return "Your wallet doesn't have enough devnet SOL for fees (or the token balance is too low). Use the faucet and try again.";
  if (/blockhash|expired|timed out|timeout/i.test(msg)) return "The network was slow and the transaction expired. Nothing was charged; try again.";
  if (/429|rate limit|too many requests/i.test(msg)) return "The public RPC is rate-limiting this browser. Wait a few seconds and try again.";
  return `Transaction failed: ${msg.slice(0, 140) || "unknown error"}`;
}
