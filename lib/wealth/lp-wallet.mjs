import { Contract, JsonRpcProvider, isAddress, parseUnits, formatUnits } from "ethers";
import { positionAmounts } from "./v3.mjs";
import { prepareSingleUsdc } from "./single-usdc.mjs";

const managers = {
  "0x00a38533c68327abe0cc265436e036066e2d6b38": "0xdd2bf86efef5c67f16ca43fd2db63be63729987a",
  "0x1f98431c8ad98523631ae4a59f267346ea31f984": "0xC36442b4a4522E871399CD717aBDD847Ab11FE88",
};
const usdc = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";

export async function prepareLp(query) {
  const pool = query.get("pool"), user = query.get("wallet");
  const stock = query.get("stock")?.toLowerCase();
  const tickLower = Number(query.get("tickLower")), tickUpper = Number(query.get("tickUpper"));
  const capital = Number(query.get("capital"));
  if (![pool, user, stock].every(isAddress) || !Number.isFinite(capital) || capital < 1 || capital > 1e9 ||
      ![tickLower,tickUpper].every(Number.isInteger) || tickLower >= tickUpper ||
      tickLower < -887272 || tickUpper > 887272) throw Error("建仓参数无效");
  const rpc = new JsonRpcProvider("https://ethereum-rpc.publicnode.com", 1, { staticNetwork: true });
  try {
    const market = new Contract(pool, [
      "function factory() view returns(address)", "function token0() view returns(address)",
      "function token1() view returns(address)", "function fee() view returns(uint24)",
      "function tickSpacing() view returns(int24)",
      "function slot0() view returns(uint160,int24,uint16,uint16,uint16,uint8,bool)",
    ], rpc);
    const [factory, token0, token1, fee, spacing, slot, block] = await Promise.all([
      market.factory(), market.token0(), market.token1(), market.fee(),
      market.tickSpacing(), market.slot0(), rpc.getBlock("latest"),
    ]);
    const manager = managers[factory.toLowerCase()];
    const tokens = [token0.toLowerCase(), token1.toLowerCase()];
    if (!manager || !tokens.includes(stock) || !tokens.includes(usdc) ||
        BigInt(tickLower)%spacing || BigInt(tickUpper)%spacing) throw Error("池或区间未通过合约核验");
    const registry = new Contract(factory, ["function getPool(address,address,uint24) view returns(address)"], rpc);
    const positionManager = new Contract(manager, [
      "function factory() view returns(address)",
      "function mint((address,address,uint24,int24,int24,uint256,uint256,uint256,uint256,address,uint256)) payable returns(uint256,uint128,uint256,uint256)",
    ], rpc);
    const [registered, managerFactory] = await Promise.all([
      registry.getPool(token0,token1,fee), positionManager.factory(),
    ]);
    if (registered.toLowerCase() !== pool.toLowerCase() || managerFactory !== factory) throw Error("仓位管理合约不匹配");
    if (slot[1] <= tickLower || slot[1] >= tickUpper) throw Error("现价已超出建仓区间，请重新分析");
    const contracts = tokens.map(token => new Contract(token, [
      "function decimals() view returns(uint8)", "function balanceOf(address) view returns(uint256)",
      "function allowance(address,address) view returns(uint256)", "function approve(address,uint256) returns(bool)",
    ], rpc));
    const details = await Promise.all(contracts.map(async c => Promise.all([
      c.decimals(), c.balanceOf(user), c.allowance(user,manager),
    ])));
    const [d0,d1] = details.map(row => Number(row[0]));
    const unit = positionAmounts(10n**BigInt(Math.max(d0,d1)), tickLower,tickUpper,slot[0],d0,d1);
    const reversed = tokens[0] === usdc;
    const range = {lower:reversed?1/unit.upper:unit.lower,upper:reversed?1/unit.lower:unit.upper};
    if (query.get("funding") === "single-usdc") {
      const single = await prepareSingleUsdc({rpc,pool,factory,manager,user,tokens,contracts,details,usdc,
        tickLower,tickUpper,block,capital:query.get("capital")});
      return {...range,spot:reversed?1/unit.price:unit.price,single};
    }
    const value = reversed ? unit.amount0 + unit.amount1/unit.price : unit.amount0*unit.price + unit.amount1;
    const amounts = [unit.amount0,unit.amount1].map((amount,i) => parseUnits((amount*capital/value).toFixed(Math.min(12,Number(details[i][0]))),Number(details[i][0])));
    if (amounts.some(amount => amount < 100n)) throw Error("投入过小或价格过于接近区间边界");
    const rows = amounts.map((amount,i) => ({
      symbol: tokens[i] === usdc ? "USDC" : "股票代币",
      amount: formatUnits(amount,details[i][0]),
      balance: formatUnits(details[i][1],details[i][0]),
      enough: details[i][1] >= amount,
    }));
    const approvals = contracts.flatMap((contract,i) =>
      details[i][2] >= amounts[i] ? [] : [{
        to:tokens[i], data:contract.interface.encodeFunctionData("approve",[manager,amounts[i]]), label:rows[i].symbol,
      }]);
    let mint = null;
    if (rows.every(r=>r.enough) && !approvals.length) {
      const params = [token0,token1,fee,tickLower,tickUpper,...amounts,
        ...amounts.map(a=>a*99n/100n),user,block.timestamp+300];
      await positionManager.mint.staticCall(params,{from:user});
      mint = {to:manager,data:positionManager.interface.encodeFunctionData("mint",[params])};
    }
    return {rows,approvals:rows.every(r=>r.enough)?approvals:[],mint,manager,...range};
  } finally { rpc.destroy(); }
}
