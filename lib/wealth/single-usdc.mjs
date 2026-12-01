import { Contract, formatUnits, isAddress, parseUnits } from "ethers";
import { positionAmounts } from "./v3.mjs";

const abi = [
  "function usdc() view returns (address)",
  "function managers(address) view returns (address)",
  "function feeBps() view returns (uint16)",
  "function feeRecipient() view returns (address)",
  "function quote(address pool,uint256 sell) returns (uint256 bought,uint160 sqrtPrice,int24 tick)",
  "function deposit((address pool,int24 lower,int24 upper,uint256 budget,uint256 sell,uint256 minBuy,uint256 minUsdc,uint256 minStock,uint256 deadline)) returns (uint256)",
];
const insufficient = "该池当前无法在滑点和区间限制内完成单投，请减小金额或调整区间。";
const slippageBps = 100;
const lessSlippage = amount => amount * BigInt(10000 - slippageBps) / 10000n;

export function singleUsdcFee(sell, bps) {
  if (sell < 0n || !Number.isInteger(bps) || bps < 0 || bps > 1000) throw Error("平台费参数无效");
  return sell * BigInt(bps) / 10000n;
}

export function splitUsdc(budget, sell, bps) {
  const fee = singleUsdcFee(sell, bps);
  if (sell <= 0n || sell + fee >= budget) throw Error("换币金额超出投入");
  return {fee, remaining:budget - sell - fee};
}

export async function prepareSingleUsdc({
  rpc, pool, factory, manager, user, tokens, contracts, details, usdc, tickLower, tickUpper, block, capital,
}) {
  const address = process.env.SINGLE_USDC_LP_CONTRACT;
  if (!isAddress(address) || /^0x0+$/i.test(address)) {
    return {unavailable:"单投 USDC 尚未接入 Ethereum 主网。"};
  }
  if (!/^\d+(?:\.\d{1,6})?$/.test(capital ?? "")) throw Error("USDC 投入最多支持 6 位小数");
  const reversed = tokens[0] === usdc;
  const inputIndex = reversed ? 0 : 1;
  const stockIndex = 1 - inputIndex;
  const decimals = details.map(row => Number(row[0]));
  if (decimals[inputIndex] !== 6) throw Error("USDC 精度核验失败");
  const budget = parseUnits(capital, 6);
  const balance = details[inputIndex][1];
  const base = {budget:formatUnits(budget, 6), balance:formatUnits(balance,6)};
  if (balance < budget) return {...base, unavailable:"USDC 余额不足。"};

  const adapter = new Contract(address,abi,rpc);
  const [adapterUsdc, adapterManager, bps, feeRecipient, allowance] = await Promise.all([
    adapter.usdc(), adapter.managers(factory), adapter.feeBps(), adapter.feeRecipient(),
    contracts[inputIndex].allowance(user,address),
  ]);
  if (adapterUsdc.toLowerCase() !== usdc || adapterManager.toLowerCase() !== manager.toLowerCase()) {
    throw Error("单投合约与当前池不匹配");
  }
  const feeBps = Number(bps);
  const stockDecimals = decimals[stockIndex];
  const blockTag = block.number;
  let low = 1n, high = budget * 10000n / (10000n + bps) - 1n;
  let best;
  for (let step = 0; step < 13 && low <= high; step++) {
    const sell = (low + high) / 2n;
    let quoted;
    try {
      quoted = await adapter.quote.staticCall(pool,sell,{blockTag});
    } catch (error) {
      // A partial swap or zero output cannot be used as a quote.
      if (error.code !== "CALL_EXCEPTION") throw error;
      high = sell - 1n;
      continue;
    }
    const [bought,sqrt,tick] = quoted;
    if (tick <= tickLower || tick >= tickUpper) {
      high = sell - 1n;
      continue;
    }
    const {fee,remaining} = splitUsdc(budget,sell,feeBps);
    const {amount0,amount1,price} = positionAmounts(10n**BigInt(Math.max(...decimals)),tickLower,tickUpper,sqrt,...decimals);
    const [unitUsdc,unitStock] = reversed ? [amount0,amount1] : [amount1,amount0];
    const stock = Number(formatUnits(bought,stockDecimals));
    const quote = Number(formatUnits(remaining,6));
    const scale = Math.min(quote/unitUsdc, stock/unitStock);
    const usedUsdc = unitUsdc * scale;
    const usedStock = unitStock * scale;
    const value = usedUsdc + usedStock * (reversed ? 1/price : price);
    if (Number.isFinite(value) && (!best || value > best.value)) {
      best = {value, sell, fee, bought, remaining, usedUsdc, usedStock};
    }
    if (stock / unitStock < quote / unitUsdc) low = sell + 1n;
    else high = sell - 1n;
  }
  if (!best) throw Error(insufficient);
  const {sell,fee,bought,usedUsdc,usedStock} = best;
  const minBuy = lessSlippage(bought);
  const minUsdc = lessSlippage(parseUnits(usedUsdc.toFixed(6),6));
  const minStock = lessSlippage(parseUnits(usedStock.toFixed(Math.min(stockDecimals,12)),stockDecimals));
  if (!minBuy || !minUsdc || !minStock) throw Error(insufficient);
  const deadline = block.timestamp + 300;
  const params = [pool,tickLower,tickUpper,budget,sell,minBuy,minUsdc,minStock,deadline];
  const tx = {to:address,data:adapter.interface.encodeFunctionData("deposit",[params])};
  const approval = allowance >= budget ? null : {to:usdc,
    data:contracts[inputIndex].interface.encodeFunctionData("approve",[address,budget]),label:"USDC"};
  // The wallet repeats eth_estimateGas immediately before sending.
  if (!approval) await adapter.deposit.staticCall(params,{from:user});
  return {...base, sell:formatUnits(sell,6), fee:formatUnits(fee,6),feeBps,feeRecipient,
    buy:formatUnits(bought,stockDecimals),minBuy:formatUnits(minBuy,stockDecimals),
    minUsdc:formatUnits(minUsdc,6),minStock:formatUnits(minStock,stockDecimals),
    deadline, approval, tx:approval ? null : tx};
}
