import { JsonRpcProvider, Contract, formatUnits } from "ethers";
const networks = {
  community: {
    id: 1,
    rpc: "https://ethereum-rpc.publicnode.com",
    manager: "0xdd2bf86efef5c67f16ca43fd2db63be63729987a",
    factory: "0x00a38533c68327aBE0Cc265436e036066E2D6B38",
    usdc: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  },
  ethereum: {
    id: 1,
    rpc: "https://ethereum-rpc.publicnode.com",
    manager: "0xC36442b4a4522E871399CD717aBDD847Ab11FE88",
    factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984",
    usdc: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  },
  base: {
    id: 8453,
    rpc: "https://base-rpc.publicnode.com",
    manager: "0x03a520b32C04BF3bEEf7BEb72E919cf822Ed34f1",
    factory: "0x33128a8fC17869897dcE68Ed026d694621f6FDfD",
    usdc: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  },
};
const managerAbi = [
  "function balanceOf(address) view returns(uint256)",
  "function tokenOfOwnerByIndex(address,uint256) view returns(uint256)",
  "function positions(uint256) view returns(uint96 nonce,address operator,address token0,address token1,uint24 fee,int24 tickLower,int24 tickUpper,uint128 liquidity,uint256 feeGrowthInside0LastX128,uint256 feeGrowthInside1LastX128,uint128 tokensOwed0,uint128 tokensOwed1)",
  "function collect((uint256 tokenId,address recipient,uint128 amount0Max,uint128 amount1Max)) returns(uint256 amount0,uint256 amount1)",
];
export function positionAmounts(
  liquidity,
  tickLower,
  tickUpper,
  sqrtPriceX96,
  d0,
  d1,
) {
  const a = 1.0001 ** (tickLower / 2),
    b = 1.0001 ** (tickUpper / 2),
    s = Number(sqrtPriceX96) / 2 ** 96,
    clamp = Math.max(a, Math.min(b, s)),
    L = Number(liquidity);
  return {
    amount0: (L * (b - clamp)) / (clamp * b) / 10 ** d0,
    amount1: (L * (clamp - a)) / 10 ** d1,
    price: s * s * 10 ** (d0 - d1),
    lower: 1.0001 ** tickLower * 10 ** (d0 - d1),
    upper: 1.0001 ** tickUpper * 10 ** (d0 - d1),
    inRange: s >= a && s < b,
  };
}
const cache = new Map();
export async function readV3(address, network = "ethereum") {
  if (!/^0x[\da-f]{40}$/i.test(address)) throw Error("钱包地址无效");
  const n = networks[network];
  if (!Object.hasOwn(networks, network)) throw Error("该链上部署暂未支持");
  const key = address.toLowerCase() + network,
    old = cache.get(key);
  if (old && Date.now() - old.time < 60000) return old.data;
  const provider = new JsonRpcProvider(n.rpc, n.id, {
    staticNetwork: true,
    batchMaxCount: 20,
  });
  try {
    const block = await provider.getBlockNumber(),
      o = { blockTag: block },
      manager = new Contract(n.manager, managerAbi, provider),
      factory = new Contract(
        n.factory,
        ["function getPool(address,address,uint24) view returns(address)"],
        provider,
      ),
      count = Number(await manager.balanceOf(address, o));
    const metadata = new Map();
    const token = async (a) => {
      if (!metadata.has(a))
        metadata.set(
          a,
          (async () => {
            const c = new Contract(
              a,
              [
                "function symbol() view returns(string)",
                "function decimals() view returns(uint8)",
              ],
              provider,
            );
            const [symbol, decimals] = await Promise.all([
              c.symbol(o).catch(() => a.slice(0, 10)),
              c.decimals(o),
            ]);
            return { address: a, symbol, decimals: Number(decimals) };
          })(),
        );
      return metadata.get(a);
    };
    const positions = [];
    for (let i = 0; i < count; i += 4) {
      const ids = await Promise.all(
        Array.from({ length: Math.min(4,count-i) }, (_, offset) => manager.tokenOfOwnerByIndex(address, i+offset, o)),
      );
      positions.push(
        ...(await Promise.all(
          ids.map(async (id) => {
            try {
              const p = await manager.positions(id, o),
                [t0, t1, pool] = await Promise.all([
                  token(p.token0),
                  token(p.token1),
                  factory.getPool(p.token0, p.token1, p.fee, o),
                ]),
                pc = new Contract(
                  pool,
                  [
                    "function slot0() view returns(uint160 sqrtPriceX96,int24 tick,uint16,uint16,uint16,uint8,bool)",
                  ],
                  provider,
                ),
                slot = await pc.slot0(o),
                amounts = positionAmounts(
                  p.liquidity,
                  Number(p.tickLower),
                  Number(p.tickUpper),
                  slot.sqrtPriceX96,
                  t0.decimals,
                  t1.decimals,
                );
              let claim, claimError;
              try {
                const c = await manager.collect.staticCall(
                  {
                    tokenId: id,
                    recipient: address,
                    amount0Max: 2n ** 128n - 1n,
                    amount1Max: 2n ** 128n - 1n,
                  },
                  { ...o, from: address },
                );
                claim = {
                  amount0: Number(formatUnits(c.amount0, t0.decimals)),
                  amount1: Number(formatUnits(c.amount1, t1.decimals)),
                };
              } catch (e) {
                claimError = e.shortMessage || e.message;
              }
              let valueUsdc = null;
              if (t1.address.toLowerCase() === n.usdc)
                valueUsdc = amounts.amount0 * amounts.price + amounts.amount1;
              else if (t0.address.toLowerCase() === n.usdc)
                valueUsdc = amounts.amount0 + amounts.amount1 / amounts.price;
              return {
                id: String(id),
                pool,
                token0: t0,
                token1: t1,
                fee: Number(p.fee) / 10000,
                liquidity: String(p.liquidity),
                ...amounts,
                valueUsdc,
                claim,
                claimError,
              };
            } catch (e) {
              return { id: String(id), error: e.shortMessage || e.message };
            }
          }),
        )),
      );
    }
    const data = {
      network,
      address,
      manager: n.manager,
      block,
      time: new Date().toISOString(),
      count,
      positions,
      scope:
        "官方Position Manager下直接持有NFT；不覆盖托管/质押/借贷合约或派生钱包。价值按池内价格折算USDC，不含债务、外部钱包资产及历史已领取资产。可领取余额可能含已移除本金，不可直接等同手续费收益。",
    };
    cache.set(key, { time: Date.now(), data });
    return data;
  } finally {
    provider.destroy();
  }
}
