// Browser-safe decoder (DataView, no Buffer) for the two price account layouts. Display + preview only:
// the program re-validates the price on-chain (docs/07). Mirrors liquidator/src/oracle.mts.
import { floorDiv } from "./math";

export const PYTH_RECEIVER = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";
export type DecodedPrice = { priceE6: bigint; confE6: bigint; exponent: number; publishTime: number };

const norm = (v: bigint, exponent: number) => {
  const s = exponent + 6;
  return s >= 0 ? v * 10n ** BigInt(s) : floorDiv(v, 10n ** BigInt(-s));
};

export function decodePrice(data: Uint8Array, owner: string, demoProgramId: string): DecodedPrice | null {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let off: number;
  if (owner === PYTH_RECEIVER) off = 40 + (data[40] === 1 ? 1 : 2) + 32; // PriceUpdateV2 (Full = 1 byte, Partial = 2)
  else if (owner === demoProgramId) off = 72; // DemoPrice: 8 disc + authority 32 + feed_id 32
  else return null;
  if (data.length < off + 28) return null;
  const price = dv.getBigInt64(off, true), conf = dv.getBigUint64(off + 8, true);
  const exponent = dv.getInt32(off + 16, true), publishTime = Number(dv.getBigInt64(off + 20, true));
  return { priceE6: norm(price, exponent), confE6: norm(conf, exponent), exponent, publishTime };
}
