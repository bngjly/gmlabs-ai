import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { cachedRange, rangeApr, stockPools } from "./stock-research.mjs";
import { evaluateRange, recommendRange, stockRankFields } from "./public/finance.mjs";

export const rankingInterval = 60 * 60 * 1000;
export const stockCatalogVersion = 2;

export async function prepareRankingRanges(rows, existing = {}) {
  const ranges = {...existing};
  const queue = rows.values();
  async function evaluate() {
    for (const pool of queue) {
      const id = pool.pool.toLowerCase();
      if (ranges[id]) continue;
      try {
        const result = await cachedRange(id) ?? await rangeApr(id, pool.price * .9, pool.price * 1.1);
        if (result.model.bars.length) ranges[id] = {...result, savedAt:result.savedAt ?? Date.now()};
      } catch (error) {
        console.warn("[wealth ranking history]", id, error.message);
      }
    }
  }
  await Promise.all(Array.from({length:Math.min(4, rows.length)}, evaluate));
  return ranges;
}

export function createRankingStore(file) {
  let pending;
  async function read() {
    try { return JSON.parse(await readFile(file, "utf8")); }
    catch (error) { if (error.code === "ENOENT") return null; throw error; }
  }
  async function publish(entry) {
    await mkdir(dirname(file), {recursive:true});
    const temporary = file + "." + randomUUID() + ".tmp";
    try {
      await writeFile(temporary, JSON.stringify(entry));
      await rename(temporary, file);
    } finally {
      await rm(temporary, {force:true});
    }
  }
  function refresh(calculate = calculateRanking) {
    pending ??= read().then(calculate).then(publish).finally(() => { pending = undefined; });
    return pending;
  }
  return {read, publish, refresh};
}

export function repairStockRanking(previous) {
  return calculateRanking(previous, true);
}

async function calculateRanking(previous, repairing = false) {
  const {rows:catalog, partial, stale} = repairing ? {rows:previous.ranked, partial:previous.partial} : await stockPools();
  if (stale || !catalog.length) throw Error("池目录暂未更新");
  const rows = partial
    ? [...new Map([...(previous?.ranked ?? []), ...catalog].map(pool=>[pool.pool,pool])).values()]
    : catalog;
  const ranked = new Array(rows.length);
  const ranges = {};
  const queue = rows.entries();
  const cutoff = Math.floor(Date.now()/3600000)*3600;
  const resolvingPartial = repairing || (previous?.partial && Date.now()-previous.savedAt < 10*60000);
  async function evaluate() {
    for (const [i, pool] of queue) {
      try {
        const id = pool.pool.toLowerCase();
        const priorRow = previous?.ranked.find(row=>row.pool===id);
        const priorRange = previous?.ranges?.[id];
        if (resolvingPartial && priorRow?.recommended && priorRange) {
          ranges[id] = priorRange;
          ranked[i] = {...pool,recommended:priorRow.recommended,cached:priorRow.cached,
            quietDayApr:priorRow.quietDayApr,quietWeekApr:priorRow.quietWeekApr};
          continue;
        }
        let cached = false;
        const saved = await cachedRange(id);
        const reuse = () => ({...saved, ...evaluateRange(saved.model,saved.price*.9,saved.price*1.1,10000),
          ...recommendRange(saved.model,saved.price,10000)});
        const result = saved?.end === cutoff && saved.model.bars.length >= 168 ? reuse() :
          await rangeApr(id, pool.price * .9, pool.price * 1.1).catch(error => {
            if (!saved) throw error;
            cached = true;
            return reuse();
          });
        if (result.model.bars.length) ranges[id] = {...result, savedAt:result.savedAt ?? Date.now()};
        ranked[i] = {...pool, cached, ...stockRankFields(result)};
      } catch (error) {
        console.warn("[wealth ranking]", pool.pool, error.message);
        const last = previous?.ranked.find(row=>row.pool===pool.pool);
        const lastRange = previous?.ranges?.[pool.pool.toLowerCase()];
        if (last?.recommended && lastRange) {
          ranges[pool.pool.toLowerCase()] = lastRange;
          ranked[i] = {...pool,recommended:last.recommended,cached:true};
        } else ranked[i] = {...pool, recommended:null, rankStatus:"历史暂不可用"};
      }
    }
  }
  await Promise.all(Array.from({length:Math.min(4, rows.length)}, evaluate));
  if (!ranked.some(pool => pool.recommended || ["无区间达到推荐条件","近 7 天无成交"].includes(pool.rankStatus)))
    throw Error("没有池取得完整的回测数据");
  const fee = pool => pool.recommended?.windows[1].feeApr ?? -Infinity;
  ranked.sort((a, b) => fee(b) - fee(a));
  return {ranked, total:rows.length, savedAt:Date.now(), ranges, catalogVersion:stockCatalogVersion, partial,
    aprVersion:2};
}
