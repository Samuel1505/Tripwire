// Never show a number without units: USDC with 2 decimals, prices with 2-4 decimals.
export const usdc = (base: bigint | number) => `${(Number(base) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC`;
export const price = (e6: bigint | number, dp = 2) => `$${(Number(e6) / 1e6).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
export const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`;
export const pct = (x: number, dp = 2) => `${x.toFixed(dp)}%`;
