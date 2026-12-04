// TypeScript port of programs/tripwire/src/math.rs (docs/06). BigInt only, no floats. Validated against
// tests/vectors.json (exported from the Rust tests): `node --test liquidator/test/`.
// The program is the authority; this only decides WHEN to try a liquidation.
export const BPS = 10_000n;
export const MAINTENANCE_MARGIN_BPS = 500n;
export const LIQUIDATION_FEE_BPS = 250n;

/** floor division for any sign (BigInt `/` truncates toward zero). */
export const floorDiv = (a: bigint, b: bigint): bigint => {
  const q = a / b;
  return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q;
};
export const ceilDiv = (a: bigint, b: bigint): bigint => floorDiv(a + b - 1n, b);

/** size * (price - entry) / entry, floored (against the trader); sign flipped for shorts. */
export function unrealizedPnl(size: bigint, entry: bigint, price: bigint, isLong: boolean): bigint {
  if (entry === 0n) throw new Error("entry price is zero");
  const delta = isLong ? price - entry : entry - price;
  return floorDiv(size * delta, entry);
}

export const maintenanceMargin = (size: bigint, mmBps: bigint = MAINTENANCE_MARGIN_BPS): bigint => ceilDiv(size * mmBps, BPS);

/** Healthy iff eff > 0 && eff >= maintenance (exactly at the boundary is healthy). */
export function isHealthy(margin: bigint, size: bigint, entry: bigint, price: bigint, isLong: boolean, mmBps: bigint = MAINTENANCE_MARGIN_BPS): boolean {
  const eff = margin + unrealizedPnl(size, entry, price, isLong);
  return eff > 0n && eff >= maintenanceMargin(size, mmBps);
}

/** Exact closed form of the health boundary, rounded toward entry (matches math.rs `liquidation_price`). */
export function liquidationPrice(entry: bigint, leverage: bigint, mmBps: bigint, isLong: boolean): bigint {
  if (entry === 0n || leverage === 0n) throw new Error("bad inputs");
  const mmL = mmBps * leverage;
  if (mmL >= BPS) throw new Error("maintenance >= initial margin");
  const denom = BPS * leverage;
  return isLong
    ? ceilDiv(entry * (BPS * (leverage - 1n) + mmL), denom)
    : (entry * (BPS * (leverage + 1n) - mmL)) / denom;
}

export const closePayout = (margin: bigint, pnl: bigint): bigint => (margin + pnl > 0n ? margin + pnl : 0n);

export function liquidationFee(size: bigint, eff: bigint, feeBps: bigint = LIQUIDATION_FEE_BPS): bigint {
  const raw = ceilDiv(size * feeBps, BPS);
  const cap = eff > 0n ? eff : 0n;
  return raw < cap ? raw : cap;
}
