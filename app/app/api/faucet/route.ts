// Test-funds faucet. Server-side only: holds a DEDICATED, minimally funded faucet keypair (env FAUCET_KEYPAIR, a JSON byte array).
// It never holds the deployer / mint-authority key; test USDC is transferred from a pre-minted balance on the faucet's own token account.
import { NextResponse } from "next/server";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import * as anchor from "@anchor-lang/core";
import { MARKETS, RPC_URL } from "@/lib/config";
import { marketPda } from "@/lib/pda";
import realIdl from "@/lib/idl/tripwire.json";

const USDC_GRANT = 1_000n * 1_000_000n; // 1,000 test USDC
const SOL_GRANT = 20_000_000; // 0.02 SOL
const lastByIp = new Map<string, number>(); // best-effort per-instance throttle; the balance checks below are the real cap
const COOLDOWN_MS = 60_000;

export async function POST(req: Request) {
  const secret = process.env.FAUCET_KEYPAIR;
  if (!secret) return NextResponse.json({ error: "The faucet is not configured on this deployment." }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (Date.now() - (lastByIp.get(ip) ?? 0) < COOLDOWN_MS) return NextResponse.json({ error: "Easy: one request per minute." }, { status: 429 });
  let wallet: PublicKey;
  try { wallet = new PublicKey((await req.json()).wallet); } catch { return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 }); }

  const connection = new Connection(RPC_URL, "confirmed");
  const faucet = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
  const real = MARKETS[0];
  const marketInfo = await connection.getAccountInfo(marketPda(new PublicKey(real.programId), real.marketId));
  if (!marketInfo) return NextResponse.json({ error: "Market not found on devnet." }, { status: 502 });
  const m: any = new anchor.BorshAccountsCoder(realIdl as anchor.Idl).decode("Market", marketInfo.data as any);
  const mint = new PublicKey(m.collateral_mint);

  const toAta = getAssociatedTokenAddressSync(mint, wallet), fromAta = getAssociatedTokenAddressSync(mint, faucet.publicKey);
  const [sol, tokenBal] = await Promise.all([
    connection.getBalance(wallet, "confirmed"),
    connection.getTokenAccountBalance(toAta, "confirmed").then((r) => BigInt(r.value.amount)).catch(() => 0n),
  ]);
  const needUsdc = tokenBal < USDC_GRANT / 2n, needSol = sol < SOL_GRANT / 2;
  if (!needUsdc && !needSol) return NextResponse.json({ error: "You already have enough test funds." }, { status: 429 });

  const tx = new Transaction();
  if (needSol) tx.add(SystemProgram.transfer({ fromPubkey: faucet.publicKey, toPubkey: wallet, lamports: SOL_GRANT }));
  if (needUsdc) tx.add(createAssociatedTokenAccountIdempotentInstruction(faucet.publicKey, toAta, wallet, mint), createTransferInstruction(fromAta, toAta, faucet.publicKey, USDC_GRANT));
  try {
    const signature = await sendAndConfirmTransaction(connection, tx, [faucet], { commitment: "confirmed" });
    lastByIp.set(ip, Date.now());
    return NextResponse.json({ signature, sol: needSol ? SOL_GRANT / 1e9 : 0, usdc: needUsdc ? Number(USDC_GRANT / 1_000_000n) : 0 });
  } catch (e: any) {
    console.error("faucet send failed", e?.message);
    return NextResponse.json({ error: "The faucet is empty or the network is busy. Try again later." }, { status: 502 });
  }
}
