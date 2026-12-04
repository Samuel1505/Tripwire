// Public, non-secret configuration. Nothing here may be a secret: it ships to the browser.
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";
export const CLUSTER = "devnet" as const;
export const EXPLORER = (path: string) => `https://explorer.solana.com/${path}?cluster=${CLUSTER}`;
export const GITHUB_URL = process.env.NEXT_PUBLIC_GITHUB_URL ?? "";

export const MIN_MARGIN_USDC = 10;
export const HOUSE_COVERAGE_K = 2; // programs/tripwire/src/constants.rs

export type MarketCfg = {
  key: "real" | "demo";
  label: string;
  /** Shown in the header badge. The demo market MUST be labelled as a controlled price. */
  badge: string;
  demo: boolean;
  programId: string;
  marketId: number;
  priceAccount: string;
  /** Pyth receiver owns real price accounts; the demo program owns its own DemoPrice account. */
};

export const MARKETS: MarketCfg[] = [
  {
    key: "real",
    label: "SOL-USD · live Pyth",
    badge: "DEVNET · live Pyth price",
    demo: false,
    programId: "4KRx8xUTZNBnbtR5KFn8hm36XBHBeYpLqvjSwiUjtcoA",
    marketId: 0,
    priceAccount: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE", // Pyth sponsored push feed, shard 0 (docs/07)
  },
  {
    key: "demo",
    label: "SOL-USD · DEMO ORACLE",
    badge: "DEVNET · DEMO ORACLE: controlled price (not a market price)",
    demo: true,
    programId: "HUUnSG7f7LQXiUthuYP3r25E3jvyLHRczR7mNciAoY5s",
    marketId: 0,
    priceAccount: "438uTgSSAXMjzH5Bz4ivytwkwXwsmnJaEErLw7nR9D6A",
  },
];
