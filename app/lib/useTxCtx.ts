"use client";
import { useMemo } from "react";
import { useAnchorWallet } from "@solana/wallet-adapter-react";
import type { PublicKey } from "@solana/web3.js";
import * as anchor from "@anchor-lang/core";
import { MarketCfg } from "./config";
import { connection, idlFor } from "./chain";
import type { TxCtx } from "./tx";

/** Anchor program bound to the connected wallet, or null until a wallet and the collateral mint are known. */
export function useTxCtx(cfg: MarketCfg, mint: PublicKey | null): TxCtx | null {
  const wallet = useAnchorWallet();
  return useMemo(() => {
    if (!wallet || !mint) return null;
    const provider = new anchor.AnchorProvider(connection, wallet, { commitment: "confirmed" });
    return { program: new anchor.Program(idlFor(cfg), provider), cfg, trader: wallet.publicKey, mint };
  }, [wallet, mint?.toBase58(), cfg.key]); // eslint-disable-line react-hooks/exhaustive-deps
}
