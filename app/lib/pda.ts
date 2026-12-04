// Same seeds as programs/tripwire/src/constants.rs. Single source for the client.
import { PublicKey } from "@solana/web3.js";

const enc = (s: string) => new TextEncoder().encode(s);
export const marketPda = (programId: PublicKey, id: number) =>
  PublicKey.findProgramAddressSync([enc("market"), Uint8Array.of(id)], programId)[0];
export const vaultPda = (programId: PublicKey, market: PublicKey) =>
  PublicKey.findProgramAddressSync([enc("vault"), market.toBytes()], programId)[0];
export const positionPda = (programId: PublicKey, market: PublicKey, trader: PublicKey) =>
  PublicKey.findProgramAddressSync([enc("position"), market.toBytes(), trader.toBytes()], programId)[0];
