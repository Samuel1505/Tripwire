// Decode a price account into price_e6 for the liquidator's decision. The PROGRAM re-reads and re-validates the
// price on-chain (staleness, confidence, feed id, owner), so a wrong guess here costs at most a reverted tx.
import { floorDiv } from "./math.mts";

export const PYTH_RECEIVER = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";

export type DecodedPrice = { priceE6: bigint; conf: bigint; exponent: number; publishTime: number; kind: "pyth" | "demo" };

function normalize(price: bigint, exponent: number): bigint {
  const shift = exponent + 6;
  return shift >= 0 ? price * 10n ** BigInt(shift) : floorDiv(price, 10n ** BigInt(-shift));
}

/** `owner` = base58 owner of the price account; `programId` = our program (owns the DemoPrice account in the demo build). */
export function decodePrice(data: Buffer, owner: string, programId: string): DecodedPrice | null {
  if (owner === PYTH_RECEIVER) {
    // PriceUpdateV2: 8 disc | 32 write_authority | VerificationLevel (Partial=0 + u8, Full=1) | feed_id 32 | price i64 | conf u64 | expo i32 | publish_time i64
    const off = 40 + (data[40] === 1 ? 1 : 2) + 32;
    if (data.length < off + 28) return null;
    const price = data.readBigInt64LE(off), conf = data.readBigUInt64LE(off + 8);
    const exponent = data.readInt32LE(off + 16), publishTime = Number(data.readBigInt64LE(off + 20));
    return { priceE6: normalize(price, exponent), conf, exponent, publishTime, kind: "pyth" };
  }
  if (owner === programId) {
    // DemoPrice: 8 disc | authority 32 | feed_id 32 | price i64 | conf u64 | exponent i32 | publish_time i64
    const off = 72;
    if (data.length < off + 28) return null;
    const price = data.readBigInt64LE(off), conf = data.readBigUInt64LE(off + 8);
    const exponent = data.readInt32LE(off + 16), publishTime = Number(data.readBigInt64LE(off + 20));
    return { priceE6: normalize(price, exponent), conf, exponent, publishTime, kind: "demo" };
  }
  return null;
}
