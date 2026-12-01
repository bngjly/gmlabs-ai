import { resolve } from "node:path";
import { createRankingStore } from "./ranking.mjs";
import { calculateCryptoRanking } from "./crypto-pools.mjs";

process.env.WEALTH_RANGE_CACHE_DIR ??= resolve("wealth-data/pools");
const stock = createRankingStore(resolve("wealth-data/wealth-ranking.json"));
const crypto = createRankingStore(resolve("wealth-data/wealth-crypto-ranking.json"));
let succeeded = 0;
for (const [name, refresh] of [["stock", () => stock.refresh()], ["crypto", () => crypto.refresh(async previous => {
  const next = await calculateCryptoRanking(previous);
  if (!Object.values(next.ranges).some(range => range.end * 1000 > (previous?.savedAt ?? 0) - 3600000)) {
    throw Error("No recent crypto histories");
  }
  return next;
})]]) {
  try { await refresh(); succeeded++; }
  catch (error) { console.warn(name, error.message); }
}
if (!succeeded) process.exitCode = 1;
