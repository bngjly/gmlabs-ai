import { AbiCoder, Contract, FetchRequest, JsonRpcProvider } from "ethers";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { evaluateRange, recommendRange, selectRangeHistory } from "./public/finance.mjs";

const index = "https://api.geckoterminal.com/api/v2/networks/eth";
const blockscout = "https://eth.blockscout.com/api/v2/addresses/";
const swapTopic = "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
const coder = AbiCoder.defaultAbiCoder();
const usdc = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const factories = {
  communityv3: "0x00a38533c68327abe0cc265436e036066e2d6b38",
  uniswap_v3: "0x1f98431c8ad98523631ae4a59f267346ea31f984",
};
const listUrl = "https://raw.githubusercontent.com/ondoprotocol/ondo-global-markets-token-list/main/tokenlist.json";
const listMirror = "https://cdn.jsdelivr.net/gh/ondoprotocol/ondo-global-markets-token-list@main/tokenlist.json";
const memo = new Map();
let rankingSnapshot;
let nextIndexRequest = 0;
let indexCooldownUntil = 0;
const pending = new Map();
const runPython = promisify(execFile);
const requestScript = `
import requests, sys
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

with requests.Session() as session:
    retry = Retry(total=1, status_forcelist=(502, 503, 504), respect_retry_after_header=False)
    session.mount("https://", HTTPAdapter(max_retries=retry))
    response = session.get(sys.argv[1], timeout=(4, 7))
    if response.status_code == 429:
        sys.stderr.write(response.headers.get("Retry-After", ""))
        sys.exit(29)
    response.raise_for_status()
    sys.stdout.buffer.write(response.content)
`;

export async function json(url, ttl = 120000) {
  const old = memo.get(url);
  if (old && Date.now() - old.time < ttl) return old.value;
  if (!pending.has(url)) {
    pending.set(url, fetchJson(url).finally(() => pending.delete(url)));
  }
  return pending.get(url);
}
async function fetchJson(url) {
  const isMarketIndex = url.startsWith("https://api.geckoterminal.com/api/v2/networks/");
  const unavailable = () => Error("行情索引限流，请稍后重试。");
  if (isMarketIndex) {
    if (Date.now() < indexCooldownUntil) throw unavailable();
    const slot = Math.max(Date.now(),nextIndexRequest);
    const delay = slot-Date.now();
    if (delay > 28000) throw Error("行情请求较多，请稍后刷新。");
    nextIndexRequest = slot + 2200;
    if (delay > 0) await new Promise(resolve => setTimeout(resolve,delay));
    if (Date.now() < indexCooldownUntil) throw unavailable();
  }
  const source = url.startsWith(blockscout) ? "Ethereum 成交索引" :
    [listUrl, listMirror].includes(url) ? "Ondo 股票代币清单" : "行情索引";
  let value;
  try {
    if (process.env.VERCEL || process.env.WEALTH_USE_NATIVE_FETCH === "1") {
      const response = await fetch(url, {signal:AbortSignal.timeout(9000)});
      if (isMarketIndex && response.status === 429) {
        throw Object.assign(Error("HTTP 429"), {retryAfter:response.headers.get("Retry-After") ?? ""});
      }
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      value = await response.json();
    } else {
      const { stdout } = await runPython("python", ["-c", requestScript, url], {
      maxBuffer: 4 * 1024 * 1024,
      timeout: 18000,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    });
      value = JSON.parse(stdout);
    }
  } catch (error) {
    if (isMarketIndex && (error.code === 29 || error.retryAfter !== undefined)) {
      const now = Date.now();
      const retryAfter = String(error.retryAfter ?? error.stderr ?? "").trim();
      const delay = /^\d+$/.test(retryAfter) ? Number(retryAfter)*1000 : Date.parse(retryAfter)-now;
      if (now >= indexCooldownUntil) console.warn("[行情索引] HTTP 429，暂停请求并优先使用已有数据。");
      indexCooldownUntil = Math.max(indexCooldownUntil, now + Math.max(60000, Number.isFinite(delay) ? delay : 0));
      nextIndexRequest = indexCooldownUntil;
      throw unavailable();
    }
    const detail = String(error.stderr ?? "").trim().split(/\r?\n/).at(-1);
    console.warn(`[${source}] ${detail || error.code || error.message}`);
    throw Error(`${source}暂时无法读取，请稍后重试。`);
  }
  memo.set(url, { time: Date.now(), value });
  return value;
}
async function tokenList() {
  try {
    return await Promise.any([listUrl, listMirror].map(async url => {
      const list = await json(url, 3600000);
      if (!list.tokens?.length) throw Error("空清单");
      return list;
    }));
  } catch {
    throw Error("Ondo 股票代币清单暂时无法读取，请稍后重试。");
  }
}
const addressOf = (pool, key) => pool.relationships[key].data.id.split("_").at(-1);

async function discoverStockPools(stocks, indexed) {
  const provider = new JsonRpcProvider("https://ethereum-rpc.publicnode.com", 1, {staticNetwork:true});
  const registry = new Contract(factories.communityv3,
    ["function getPool(address,address,uint24) view returns(address)"], provider);
  const feeTiers = [3000, 6000, 10000, 15000, 20000, 30000];
  try {
    const attempts = await Promise.allSettled(stocks.flatMap(stock => feeTiers.map(async fee => {
      const pool = (await registry.getPool(stock.address, usdc, fee)).toLowerCase();
      if (/^0x0{40}$/.test(pool) || indexed.has(pool)) return null;
      const contract = new Contract(pool, [
        "function slot0() view returns(uint160,int24,uint16,uint16,uint16,uint8,bool)",
      ], provider);
      const [sqrt] = await contract.slot0();
      if (sqrt === 0n) return null;
      const ratio = (Number(sqrt)/2**96)**2;
      const price = 10**(stock.decimals-6) * (stock.address.toLowerCase() < usdc ? ratio : 1/ratio);
      return {id:pool, pool, symbol:stock.symbol, token:stock.address, quote:"USDC",
        fee:fee/10000, tvl:null, volume:null, fees:null, apr:null, dex:"communityv3", price};
    })));
    return {
      rows:attempts.flatMap(attempt => attempt.status === "fulfilled" && attempt.value ? [attempt.value] : []),
      partial:attempts.some(attempt => attempt.status === "rejected"),
    };
  } finally { provider.destroy(); }
}

export async function stockPools(query = "") {
  const term = query.trim().toUpperCase();
  const previous = term ? undefined : rankingSnapshot;
  const { tokens } = await tokenList().catch(error => {
    if (previous && Date.now() - previous.time < 15 * 60 * 1000) return {};
    throw error;
  });
  if (!tokens) return { ...previous, stale: true };
  const stocks = new Map(tokens.filter(t => t.chainId === 1 && /on$/i.test(t.symbol))
    .map(t => [t.address.toLowerCase(), t]));
  const exact = [...stocks.values()].filter(t => [t.symbol, t.symbol.slice(0,-2)]
    .some(symbol => symbol.toUpperCase() === term));
  const matches = !term ? [] : exact.length ? exact :
    [...stocks.values()].filter(t => t.symbol.toUpperCase().includes(term) || t.name.toUpperCase().includes(term)).slice(0,8);
  const sources = term
    ? matches.map(t => `${index}/tokens/${t.address.toLowerCase()}/pools`)
    : [1, 2, 3, 4, 5].map(page => `${index}/dexes/communityv3/pools?sort=h24_volume_usd_desc&page=${page}`);
  const results = await Promise.allSettled(sources.map(url => json(url)));
  const payloads = results.filter(result => result.status === "fulfilled").map(result => result.value);
  let partial = payloads.length !== sources.length;
  if (partial && previous && Date.now() - previous.time < 15 * 60 * 1000) {
    return { ...previous, stale: true };
  }
  if (!term && partial && !payloads.length) throw results[0].reason;
  const rows = [];
  for (const pool of payloads.flatMap(p => p.data)) {
    const dex = pool.relationships.dex.data.id;
    const base = addressOf(pool, "base_token");
    const quote = addressOf(pool, "quote_token");
    const stock = stocks.get(base === usdc ? quote : base);
    if (!factories[dex] || !stock || (base !== usdc && quote !== usdc)) continue;
    if (term && !stock.symbol.toUpperCase().includes(term) && !stock.name.toUpperCase().includes(term)) continue;
    const a = pool.attributes;
    const fee = Number(a.name.match(/([\d.]+)%\s*$/)?.[1]);
    const tvl = Number(a.reserve_in_usd);
    const rawVolume = a.volume_usd?.h24;
    const volume = rawVolume == null || rawVolume === "" ? null : Number(rawVolume);
    if (!Number.isFinite(fee) || !(term ? tvl > 0 : tvl >= 1000)) continue;
    const fees = Number.isFinite(volume) ? volume * fee / 100 : null;
    rows.push({ id: a.address, pool: a.address, symbol: stock.symbol, token: stock.address,
      quote: "USDC", fee, tvl, volume, fees, apr: fees === null ? null : fees / tvl * 365,
      dex, price: Number(base === usdc ? a.quote_token_price_usd : a.base_token_price_usd) });
  }
  if (matches.length) {
    const discovered = await discoverStockPools(matches, new Set(rows.map(row => row.pool.toLowerCase())));
    rows.push(...discovered.rows);
    partial ||= discovered.partial;
    if (partial && !rows.length && !payloads.length) throw results[0].reason;
  }
  const snapshot = {
    rows: [...new Map(rows.map(row => [row.pool, row])).values()].sort((a,b) => b.apr-a.apr),
    time: Date.now(), partial,
  };
  if (!term && !partial && snapshot.rows.length) rankingSnapshot = snapshot;
  return snapshot;
}

async function indexedSwapBars(pool, decimals, reversed, end) {
  const start = end - 720 * 3600;
  const swaps = [];
  let cursor = {};
  let previousPrice, lastSwapAt;
  const deadline = Date.now() + 10000;
  for (let page = 0; page < 15 && cursor && previousPrice === undefined; page++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const query = new URLSearchParams({...cursor, topic:swapTopic});
    let data;
    let timeout;
    try {
      data = await Promise.race([json(blockscout + pool + "/logs?" + query), new Promise((_, reject) => {
        timeout = setTimeout(() => reject(Error("成交索引响应超时")), remaining).unref();
      })]);
    }
    catch (error) { if (!swaps.length) throw error; break; }
    finally { clearTimeout(timeout); }
    if (!Array.isArray(data.items)) throw Error("成交索引响应无效");
    for (const log of data.items) {
      if (log.topics[0]?.toLowerCase() !== swapTopic) continue;
      const time = Date.parse(log.block_timestamp)/1000;
      if (!Number.isFinite(time)) throw Error("成交时间缺失");
      if (time >= end) continue;
      lastSwapAt ??= time;
      const [amount0, amount1, sqrt] = coder.decode(["int256","int256","uint160"], log.data);
      const ratio = (Number(sqrt)/2**96)**2;
      const price = 10**(decimals-6) * (reversed ? 1/ratio : ratio);
      const amount = Math.abs(Number(reversed ? amount0 : amount1))/1e6;
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(amount)) throw Error("成交数据无效");
      if (time < start) { previousPrice = price; break; }
      swaps.push({time, price, amount});
    }
    cursor = data.next_page_params;
  }
  const bars = [];
  swaps.reverse();
  let firstHour = start;
  let i = 0;
  if (previousPrice === undefined && swaps.length) {
    firstHour = Math.floor(swaps[0].time / 3600) * 3600 + 3600;
    while (i < swaps.length && swaps[i].time < firstHour) previousPrice = swaps[i++].price;
  }
  if (previousPrice === undefined) throw Error("未找到可用于回放的池成交价");
  for (let time = firstHour; time < end; time += 3600) {
    const open = previousPrice;
    let high = open, low = open, volume = 0;
    while (i < swaps.length && swaps[i].time < time + 3600) {
      const {price, amount} = swaps[i++];
      previousPrice = price;
      high = Math.max(high, price);
      low = Math.min(low, price);
      volume += amount;
    }
    bars.push([time, open, high, low, previousPrice, volume]);
  }
  return {bars, lastSwapAt};
}

export async function cachedRange(pool) {
  const directory = process.env.WEALTH_RANGE_CACHE_DIR;
  if (!directory || !/^0x[0-9a-f]{40}$/i.test(pool ?? "")) return null;
  try {
    const cached = JSON.parse(await readFile(join(directory, pool.toLowerCase()+".json"), "utf8"));
    return Date.now() - cached.savedAt < 48*3600000 && cached.model?.bars.length ? cached : null;
  } catch { return null; }
}

async function saveRange(result) {
  const directory = process.env.WEALTH_RANGE_CACHE_DIR;
  if (!directory || !result.model.bars.length) return;
  const file = join(directory, result.pool.toLowerCase()+".json");
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await mkdir(directory, {recursive:true});
    await writeFile(temporary, JSON.stringify({...result,savedAt:Date.now()}));
    await rename(temporary,file);
  } catch (error) {
    console.warn("[wealth range cache]", error.code);
  } finally { await rm(temporary,{force:true}).catch(()=>{}); }
}

export async function rangeApr(pool, lower, upper, capital = 10000) {
  if (!/^0x[0-9a-f]{40}$/i.test(pool ?? "") || !(lower > 0 && upper > lower && capital > 0)
    || ![lower,upper,capital].every(Number.isFinite)) throw Error("请输入有效池、价格区间和投入");
  const list = await tokenList();
  let stock;
  const request = new FetchRequest("https://ethereum-rpc.publicnode.com");
  request.timeout = 8000;
  const provider = new JsonRpcProvider(request, 1, { staticNetwork: true });
  let fee, liquidity, price, spacing, reversed;
  try {
    const contract = new Contract(pool, [
      "function factory() view returns(address)", "function fee() view returns(uint24)",
      "function token0() view returns(address)", "function token1() view returns(address)", "function liquidity() view returns(uint128)",
      "function tickSpacing() view returns(int24)",
      "function slot0() view returns(uint160,int24,uint16,uint16,uint16,uint8,bool)",
    ], provider);
    const [factory, rawFee, token0, token1, rawLiquidity, rawSpacing, slot] = await Promise.all([
      contract.factory(), contract.fee(), contract.token0(), contract.token1(), contract.liquidity(), contract.tickSpacing(), contract.slot0(),
    ]);
    const a = token0.toLowerCase(), b = token1.toLowerCase();
    stock = list.tokens.find(t => t.chainId === 1 && /on$/i.test(t.symbol) && t.address.toLowerCase() === (a === usdc ? b : a));
    if (!stock || !Object.values(factories).includes(factory.toLowerCase()) || (a !== usdc && b !== usdc))
      throw Error("仅支持已验证的 Ethereum Ondo / USDC v3 池");
    const registry = new Contract(factory, ["function getPool(address,address,uint24) view returns(address)"], provider);
    if ((await registry.getPool(token0,token1,rawFee)).toLowerCase() !== pool.toLowerCase())
      throw Error("链上工厂与池不匹配");
    reversed = a === usdc;
    const ratio = (Number(slot[0])/2**96)**2;
    price = reversed ? 10**(stock.decimals-6)/ratio : ratio*10**(stock.decimals-6);
    fee = Number(rawFee)/1e6;
    liquidity = Number(rawLiquidity) / 10**((stock.decimals+6)/2);
    spacing = Number(rawSpacing);
  } catch (error) {
    if (["仅支持已验证的 Ethereum Ondo / USDC v3 池","链上工厂与池不匹配"].includes(error.message)) throw error;
    console.warn("[Ethereum 池状态]", error.shortMessage ?? error.code ?? error.name);
    throw Error("Ethereum 池状态暂时无法读取，请稍后重试。");
  } finally { provider.destroy(); }
  const cutoff = Math.floor(Date.now()/3600000)*3600;
  let bars, historySource, lastSwapAt;
  const cached = await cachedRange(pool);
  const covers = (samples, hours) => samples?.length >= hours &&
    samples.slice(-hours).every((bar, i) => bar[0] === cutoff - (hours-i)*3600);
  try {
    const history = await json(`${index}/pools/${pool}/ohlcv/hour?limit=720&currency=token&token=${stock.address.toLowerCase()}&include_empty_intervals=true`);
    bars = history.data.attributes.ohlcv_list.filter(b => b[0] < cutoff &&
      b.slice(0, 6).length === 6 && b.slice(0, 6).every(Number.isFinite) &&
      b.slice(1, 5).every(price => price > 0) && b[5] >= 0).sort((a,b)=>a[0]-b[0]);
    historySource = "GeckoTerminal";
  } catch { /* Try the Ethereum swap index below. */ }
  const quiet = !bars?.slice(-168).some(bar => bar[5] > 0);
  if (!covers(bars,168) || quiet) {
    try {
      const indexed = await indexedSwapBars(pool, stock.decimals, reversed, cutoff);
      lastSwapAt = indexed.lastSwapAt;
      bars = selectRangeHistory(bars ?? [], indexed.bars, cutoff).bars;
      historySource = "Ethereum Swap";
    } catch (error) {
      if (!bars?.length && !cached && liquidity > 0) throw Error(`该池历史暂不可用：${error.message}`);
    }
  }
  const history = selectRangeHistory(cached?.model.bars ?? [], bars ?? [], cutoff);
  bars = history.bars;
  if (!bars.length && liquidity > 0) throw Error("索引没有已完成的小时数据");
  const end = history.end;
  const model = {bars, end, scale:10**(stock.decimals-6), spacing, fee, liquidity, reversed};
  const result = { symbol:stock.symbol,pool,price,fee,capital,reversed, end, historySource, prices: bars.map(b => [b[0], b[4]]),
    model, lastSwapAt:lastSwapAt ?? cached?.lastSwapAt, ...evaluateRange(model, lower, upper, capital), ...recommendRange(model, price, capital) };
  await saveRange(result);
  return result;
}
