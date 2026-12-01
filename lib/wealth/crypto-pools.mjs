import { Contract, FetchRequest, JsonRpcProvider } from "ethers";
import { json } from "./stock-research.mjs";
import { evaluateRange, recommendRange, rangeRankStatus, rankWindowApr, selectRangeHistory } from "./public/finance.mjs";

const networks = {
  eth: {id:1, name:"Ethereum", protocol:"Uniswap v3", rpc:"https://ethereum-rpc.publicnode.com",
    factory:"0x1f98431c8ad98523631ae4a59f267346ea31f984", quote:"USDC", decimals:6,
    stable:"0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"},
  bsc: {id:56, name:"BNB Chain", protocol:"PancakeSwap v3", rpc:"https://bsc-rpc.publicnode.com",
    factory:"0x0bfbcf9fa4f9c56b0f40a671ad40e0805a091865", quote:"USDT", decimals:18,
    stable:"0x55d398326f99059ff775485246999027b3197955"},
  hyperevm: {id:999, name:"HyperEVM", protocol:"Project X v3", rpc:"https://rpc.hyperliquid.xyz/evm",
    factory:"0xff7b3e8c00e57ea31477c32a5b52a58eea47b072", quote:"USDC", decimals:6,
    stable:"0xb88339cb7199b77e23db6e890353e22632ba630f"},
};

// One representative, contract-verified pool per asset.
export const cryptoAssets = [
  ["BTC","WBTC","eth","0x2260fac5e5542a773aa44fbcfedf7c193bc2c599","0x99ac8ca7087fa4a2a1fb6357269965a2014abc35",8],
  ["ETH","WETH","eth","0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2","0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640",18],
  ["BNB","WBNB","bsc","0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c","0x172fcd41e0913e95784454622d1c3724f546f849",18],
  ["XRP","Binance-Peg XRP","bsc","0x1d2f0da169ceb9fc7b3144628db156f3f6c60dbe","0x71f5a8f7d448e59b1ede00a19fe59e05d125e742",18],
  ["SOL","Binance-Peg SOL","bsc","0x570a5d26f7765ecb712c0924e4de545b89fd43df","0x9f5a0ad81fe7fd5dfb84ee7a0cfb83967359bd90",18],
  ["TRX","Binance-Peg TRX","bsc","0x85eac5ac2f758618dfa09bdbe0cf174e7d574d5b","0x0b2f173e5ff232dd3e04e62d0902119a5fe0c753",6],
  ["HYPE","WHYPE","hyperevm","0x5555555555555555555555555555555555555555","0x6c9a33e3b592c0d65b3ba59355d5be0d38259285",18],
  ["ZEC","Binance-Peg ZEC","bsc","0x1ba42e5193dfa8b03d15dd1b86a3113bbbef8eeb","0x6fae7301f1b7c0ab83d69a855447491f2b585876",18],
  ["XMR"],
  ["DOGE","Binance-Peg DOGE","bsc","0xba2ae424d960c26247dd6c32edc70b295c744c43","0x89da4102853c6cf3f4e9979cbb1dc4a166f38e84",8],
].map(([symbol, wrapper, network, token, pool, decimals]) => ({symbol, wrapper, network, token, pool, decimals}));

async function poolState(asset, chain) {
  const request = new FetchRequest(chain.rpc);
  request.timeout = 8000;
  const provider = new JsonRpcProvider(request, chain.id, {staticNetwork:true});
  try {
    const pool = new Contract(asset.pool, [
      "function factory() view returns(address)", "function token0() view returns(address)",
      "function token1() view returns(address)", "function fee() view returns(uint24)",
      "function slot0() view returns(uint160,int24)", "function liquidity() view returns(uint128)",
      "function tickSpacing() view returns(int24)",
    ], provider);
    const registry = new Contract(chain.factory, ["function getPool(address,address,uint24) view returns(address)"], provider);
    const token = new Contract(asset.token, ["function decimals() view returns(uint8)"], provider);
    const stable = new Contract(chain.stable, ["function decimals() view returns(uint8)"], provider);
    const [factory, a, b, fee, slot, liquidity, spacing, decimals, stableDecimals] = await Promise.all([
      pool.factory(),pool.token0(),pool.token1(),pool.fee(),pool.slot0(),pool.liquidity(),pool.tickSpacing(),token.decimals(),stable.decimals(),
    ]);
    const reversed = a.toLowerCase() === chain.stable;
    if (factory.toLowerCase() !== chain.factory ||
        (reversed ? b : a).toLowerCase() !== asset.token ||
        (reversed ? a : b).toLowerCase() !== chain.stable ||
        (await registry.getPool(a,b,fee)).toLowerCase() !== asset.pool) throw Error("合约与已登记池不匹配");
    const scale = 10 ** (Number(decimals) - Number(stableDecimals));
    const ratio = (Number(slot[0]) / 2**96) ** 2;
    return {price:scale * (reversed ? 1/ratio : ratio), scale, fee:Number(fee)/1e6,
      spacing:Number(spacing), liquidity:Number(liquidity)/10**((Number(decimals)+Number(stableDecimals))/2), reversed};
  } finally { provider.destroy(); }
}

export async function calculateCryptoRanking(previous) {
  const cutoff = Math.floor(Date.now()/3600000)*3600;
  const ranges = {};
  const ranked = await Promise.all(cryptoAssets.map(async asset => {
    const chain = networks[asset.network];
    if (!chain) return {symbol:asset.symbol, rankStatus:"暂无已验证的池"};
    const metadata = {symbol:asset.symbol, wrapper:asset.wrapper, chain:chain.name, protocol:chain.protocol, quote:chain.quote, pool:asset.pool, crypto:true};
    const saved = previous?.ranges?.[asset.pool];
    const previousRow = previous?.ranked.find(item=>item.pool===asset.pool);
    if (saved?.end === cutoff && previousRow) {
      ranges[asset.pool] = saved;
      return previousRow;
    }
    let row = metadata;
    try {
      const url = `https://api.geckoterminal.com/api/v2/networks/${asset.network}/pools/${asset.pool}`;
      const tokenSide = ["HYPE","BNB"].includes(asset.symbol) ? "quote" : "base";
      const params = new URLSearchParams({limit:"720",currency:"usd",token:tokenSide,include_empty_intervals:"true"});
      const [state, hourly] = await Promise.all([
        poolState(asset,chain),
        json(url+"/ohlcv/hour?"+params).catch(()=>null),
      ]);
      row = {...metadata, fee:state.fee*100, price:state.price, volume:null};
      const first = hourly?.data?.attributes?.ohlcv_list?.[0];
      if (first && (first[4] < state.price*.5 || first[4] > state.price*2))
        throw Error("价格序列与已验证资产不匹配");
      const raw = hourly?.data?.attributes?.ohlcv_list ?? [];
      const actual = raw.filter(bar => bar.length >= 6 && bar.slice(0,6).every(Number.isFinite) &&
        bar.slice(1,5).every(price => price > 0) && bar[5] >= 0);
      const history = selectRangeHistory(previous?.ranges?.[asset.pool]?.model.bars ?? [], actual, cutoff);
      if (!history.bars.length) throw Error("没有小时成交历史");
      if (history.end === cutoff && history.bars.length >= 24) {
        row.volume = history.bars.slice(-24).reduce((total,bar)=>total+bar[5],0);
      }
      const model = {...state,...history};
      const capital = 10000;
      const result = {...evaluateRange(model,state.price*.9,state.price*1.1,capital),
        ...recommendRange(model,state.price,capital)};
      ranges[asset.pool] = {...result, model, capital, price:state.price, end:history.end,
        prices:history.bars.map(bar=>[bar[0],bar[4]]), savedAt:Date.now()};
      return {...row, recommended:result.recommended, rankStatus:rangeRankStatus(result),
        quietDayApr:rankWindowApr(result.windows[0]), quietWeekApr:rankWindowApr(result.windows[1])};
    } catch (error) {
      console.warn("[crypto ranking]", asset.symbol, error.shortMessage ?? error.message);
      if (saved && previousRow) {
        ranges[asset.pool] = saved;
        return {...previousRow, cached:true};
      }
      return {...row, pool:null, rankStatus:"暂未取得回测数据"};
    }
  }));
  const fee = row => row.recommended?.windows[1].feeApr ?? -Infinity;
  ranked.sort((a,b)=>fee(b)-fee(a));
  return {ranked, ranges, total:cryptoAssets.length, savedAt:Date.now(), catalogVersion:4};
}
