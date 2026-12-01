import { readFile } from "node:fs/promises";

const files = {stock:"wealth-ranking", crypto:"wealth-crypto-ranking"};
const loaded = new Map();
const pending = new Map();

export async function publishedRanking(kind) {
  const previous = loaded.get(kind);
  if (previous && Date.now() - previous.checkedAt < 60000) return previous.snapshot;
  if (!pending.has(kind)) pending.set(kind, readRanking(kind,previous));
  try { return await pending.get(kind); }
  finally { pending.delete(kind); }
}

async function readRanking(kind, previous) {
  const file = files[kind] + ".json";
  let snapshot = previous?.snapshot ?? JSON.parse(await readFile(new URL("../../wealth-data/" + file,import.meta.url),"utf8"));
  try {
    const epoch = Math.floor(Date.now()/60000);
    const response = await fetch("https://raw.githubusercontent.com/bngjly/gmlabs-ai/main/wealth-data/" + file + "?minute=" + epoch,
      {signal:AbortSignal.timeout(4000)});
    if (!response.ok) throw Error("Snapshot unavailable");
    const updated = await response.json();
    if (!Array.isArray(updated.ranked) || !updated.ranked.length || !Number.isFinite(updated.savedAt)) {
      throw Error("Invalid ranking snapshot");
    }
    if (updated.savedAt >= snapshot.savedAt) snapshot = updated;
  } catch { /* Keep the latest verified snapshot. */ }
  loaded.set(kind,{snapshot,checkedAt:Date.now()});
  return snapshot;
}
