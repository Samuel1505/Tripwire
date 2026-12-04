// Generates Pyth `PriceUpdateV2`-shaped account fixtures for `anchor test` (local validator has no Pyth).
// The accounts are owned by the real Pyth receiver program id, so the program's typed
// `Account<PriceUpdateV2>` owner + discriminator checks run for real. Prices are TEST DATA, not market data.
// Usage: node scripts/gen_price_fixtures.mjs            (writes tests/fixtures/*.json)
//        node scripts/gen_price_fixtures.mjs --toml     (prints the [[test.validator.account]] blocks for Anchor.toml)
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { Keypair, PublicKey } from "@solana/web3.js";

const RECEIVER = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";
const SOL_FEED = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
const OTHER_FEED = "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43"; // BTC/USD id: a different asset
const SPACE = 134;

export const now = Math.floor(Date.now() / 1000);

// name -> { price (USD), conf (USD), publish_time, feed, partial }
const fx = {};
for (const p of [100, 120, 130, 136, 140, 142.49, 142.5, 150, 165, 170, 200, 230, 231, 350]) {
  fx[`sol_${String(p).replace(".", "_")}`] = { price: p, conf: 0.05, publish_time: now };
}
fx.stale_150 = { price: 150, conf: 0.05, publish_time: now - 7200 };
fx.future_150 = { price: 150, conf: 0.05, publish_time: now + 3600 };
fx.wide_conf_150 = { price: 150, conf: 7.5, publish_time: now }; // 5% > the 1% test limit
fx.wrong_feed_150 = { price: 150, conf: 0.05, publish_time: now, feed: OTHER_FEED };
fx.partial_150 = { price: 150, conf: 0.05, publish_time: now, partial: true };

// Deterministic addresses so Anchor.toml can list them statically (no private key is ever used).
export const addressOf = (name) => Keypair.fromSeed(createHash("sha256").update(`tripwire-fixture:${name}`).digest()).publicKey;

function build(f) {
  const buf = Buffer.alloc(SPACE);
  let o = 0;
  createHash("sha256").update("account:PriceUpdateV2").digest().subarray(0, 8).copy(buf, o); o += 8;
  o += 32; // write_authority (zero)
  if (f.partial) { buf[o++] = 0; buf[o++] = 3; } else { buf[o++] = 1; } // VerificationLevel::{Partial{n}=0, Full=1}
  Buffer.from(f.feed ?? SOL_FEED, "hex").copy(buf, o); o += 32;
  buf.writeBigInt64LE(BigInt(Math.round(f.price * 1e8)), o); o += 8; // price, expo -8
  buf.writeBigUInt64LE(BigInt(Math.round(f.conf * 1e8)), o); o += 8;
  buf.writeInt32LE(-8, o); o += 4;
  buf.writeBigInt64LE(BigInt(f.publish_time), o); o += 8;
  buf.writeBigInt64LE(BigInt(f.publish_time - 1), o); o += 8; // prev_publish_time
  buf.writeBigInt64LE(BigInt(Math.round(f.price * 1e8)), o); o += 8; // ema_price
  buf.writeBigUInt64LE(BigInt(Math.round(f.conf * 1e8)), o); o += 8; // ema_conf
  buf.writeBigUInt64LE(1n, o); // posted_slot
  return buf;
}

if (process.argv.includes("--toml")) {
  for (const name of Object.keys(fx)) {
    console.log(`[[test.validator.account]]\naddress = "${addressOf(name).toBase58()}"\nfilename = "tests/fixtures/${name}.json"\n`);
  }
} else {
  mkdirSync("tests/fixtures", { recursive: true });
  const index = {};
  for (const [name, f] of Object.entries(fx)) {
    const data = build(f);
    writeFileSync(
      `tests/fixtures/${name}.json`,
      JSON.stringify({
        pubkey: addressOf(name).toBase58(),
        account: { lamports: 10_000_000, data: [data.toString("base64"), "base64"], owner: new PublicKey(RECEIVER).toBase58(), executable: false, rentEpoch: 0, space: SPACE },
      }),
    );
    index[name] = { address: addressOf(name).toBase58(), ...f };
  }
  writeFileSync("tests/fixtures/index.json", JSON.stringify({ generated_at: now, feed_id: SOL_FEED, accounts: index }, null, 2));
  console.log(`wrote ${Object.keys(fx).length} fixtures (publish_time=${now})`);
}
