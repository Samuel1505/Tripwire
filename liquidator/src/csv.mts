import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export const LIQ_COLUMNS = [
  "position", "trader", "market", "mode", "price_e6_seen", "observed_ts_ms", "observed_slot", "trigger",
  "send_ts_ms", "signature", "landed_slot", "block_time", "confirmed_ts_ms", "cu_consumed", "outcome", "error",
] as const;

export function appendRow(path: string, columns: readonly string[], row: Record<string, unknown>) {
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path)) appendFileSync(path, columns.join(",") + "\n");
  appendFileSync(path, columns.map((c) => JSON.stringify(row[c] ?? "")).join(",") + "\n");
}
