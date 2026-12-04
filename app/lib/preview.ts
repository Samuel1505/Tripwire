// Trade preview + disabled-reason logic: pure functions over the shared (vector-validated) math.
import { BPS, liquidationFee, liquidationPrice, maintenanceMargin, unrealizedPnl } from "./math";
import { HOUSE_COVERAGE_K, MIN_MARGIN_USDC } from "./config";
import type { MarketAcct } from "./chain";

export type Preview = {
  size: bigint; entry: bigint; liq: bigint; distancePct: number; maxFee: bigint; maintenance: bigint;
};

export function buildPreview(marginBase: bigint, leverage: number, entry: bigint, isLong: boolean, mmBps: number, feeBps: number): Preview | null {
  if (marginBase <= 0n || entry <= 0n || leverage < 1) return null;
  try {
    const size = marginBase * BigInt(leverage);
    const liq = liquidationPrice(entry, BigInt(leverage), BigInt(mmBps), isLong);
    const dist = Number((isLong ? entry - liq : liq - entry) * 1_000_000n / entry) / 10_000; // percent
    return { size, entry, liq, distancePct: dist, maxFee: liquidationFee(size, marginBase, BigInt(feeBps)), maintenance: maintenanceMargin(size, BigInt(mmBps)) };
  } catch { return null; }
}

/** First reason the Open button must be disabled, or null. Mirrors the program's checks in open_position. */
export function openDisabledReason(a: {
  connected: boolean; market: MarketAcct | null; priceE6: bigint | null; priceAgeSecs: number | null; marginBase: bigint; leverage: number;
  usdcBalance: bigint | null; hasPosition: boolean; sizeBase: bigint;
}): string | null {
  if (!a.connected) return "Connect a wallet to trade.";
  if (!a.market) return "Market account not loaded yet.";
  if (a.market.paused) return "Market is paused: new positions are blocked (closing still works).";
  if (a.priceE6 === null || a.priceAgeSecs === null) return "Waiting for the price feed.";
  if (a.priceAgeSecs > Number(a.market.maxPriceAgeSecs)) return `Price is stale (${Math.round(a.priceAgeSecs)}s old, limit ${a.market.maxPriceAgeSecs}s): the program would reject it.`;
  if (a.hasPosition) return "You already have a position in this market (one per trader). Close it first.";
  if (a.marginBase < BigInt(MIN_MARGIN_USDC) * 1_000_000n) return `Minimum margin is ${MIN_MARGIN_USDC} USDC.`;
  if (a.leverage < 1 || a.leverage > a.market.maxLeverage) return `Leverage must be 1-${a.market.maxLeverage}x.`;
  if (a.usdcBalance !== null && a.marginBase > a.usdcBalance) return "Not enough test USDC for this margin.";
  if (a.market.longOi + a.market.shortOi + a.sizeBase > a.market.maxOi) return "Exceeds the market's open-interest cap.";
  if (a.sizeBase * BigInt(HOUSE_COVERAGE_K) > a.market.houseLiquidity) return "The house cannot cover a position this large.";
  return null;
}

export { BPS, unrealizedPnl };
