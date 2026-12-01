export function positionAprParams(p, chain) {
  if (chain !== "Ethereum" || p.liquidity === "0" || !(p.valueUsdc > 0)) return null;
  const reversed = p.token0.address.toLowerCase() === "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
  return new URLSearchParams({id:p.pool, lower:reversed ? 1/p.upper : p.lower,
    upper:reversed ? 1/p.lower : p.upper, capital:p.valueUsdc});
}

const num = (v, n, min = 0) => {
  if (!Number.isFinite(v) || v < min) throw Error(`${n}无效`);
  return v;
};
export function replayGrid(p, prices) {
  common(p);
  for (const k of [
    "grids",
    "feeBps",
    "slippageBps",
    "borrowApr",
    "fundingApr",
    "gas",
  ])
    num(p[k], k, k === "grids" ? 1 : 0);
  if (!Number.isInteger(p.grids) || p.grids > 1000)
    throw Error("格数须为1—1000整数");
  if (!Array.isArray(prices) || prices.length < 2)
    throw Error("至少需要两个价格");
  prices.forEach((x) => num(x, "历史价格", 0.000001));
  const cost = (p.feeBps + p.slippageBps) / 10000,
    width = (p.upper - p.lower) / p.grids,
    deployed = p.capital * p.leverage,
    debt = deployed - p.capital;
  let cash = deployed,
    fees = 0,
    pairs = 0,
    realized = 0;
  const cells = Array.from({ length: p.grids }, (_, i) => {
    const lo = p.lower + i * width,
      hi = lo + width,
      qty = deployed / p.grids / hi,
      held = lo >= prices[0];
    if (held) {
      cash -= qty * prices[0] * (1 + cost);
      fees += qty * prices[0] * cost;
    }
    return { lo, hi, qty, held, entry: prices[0] };
  });
  let peak = p.capital,
    maxDrawdown = 0;
  const curve = [p.capital];
  for (let i = 1; i < prices.length; i++) {
    const prev = prices[i - 1],
      price = prices[i];
    for (const c of cells) {
      if (!c.held && prev > c.lo && price <= c.lo) {
        c.held = true;
        c.entry = c.lo;
        cash -= c.qty * c.lo * (1 + cost);
        fees += c.qty * c.lo * cost;
      } else if (c.held && prev < c.hi && price >= c.hi) {
        c.held = false;
        cash += c.qty * c.hi * (1 - cost);
        fees += c.qty * c.hi * cost;
        realized += c.qty * (c.hi - c.entry) - c.qty * (c.hi + c.entry) * cost;
        pairs++;
      }
    }
    const equity =
      cash + cells.reduce((s, c) => s + (c.held ? c.qty * price : 0), 0) - debt;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, (peak - equity) / peak);
    curve.push(equity);
  }
  const financing =
    (((debt * p.borrowApr + deployed * p.fundingApr) / 100) * p.days) / 365;
  const net = curve.at(-1) - financing - p.gas - p.capital;
  return {
    net,
    returnRate: net / p.capital,
    realized,
    pairs,
    fees,
    financing,
    maxDrawdown,
    curve,
    cash,
    inventory: cells.reduce((s, c) => s + (c.held ? c.qty : 0), 0),
    assumption:
      "仅收盘价路径的理想成交回放；不模拟排队、盘口、清算或小时内路径；融资为输入假设。",
  };
}
function common(p) {
  for (const k of ["capital", "leverage", "days"])
    num(p[k], k, k === "leverage" ? 1 : 0.000001);
  if (p.leverage > 5) throw Error("本产品测算杠杆上限5倍");
  num(p.lower, "下限", 0.000001);
  num(p.upper, "上限", 0.000001);
  if (p.upper <= p.lower) throw Error("上限必须大于下限");
}
export function gridEstimate(p) {
  common(p);
  num(p.grids, "格数", 1);
  if (!Number.isInteger(p.grids)) throw Error("格数必须为整数");
  for (const k of [
    "feeBps",
    "slippageBps",
    "pairs",
    "borrowApr",
    "fundingApr",
    "gas",
  ])
    num(p[k], k);
  const width = (p.upper - p.lower) / p.grids,
    deployed = p.capital * p.leverage,
    unit = deployed / p.grids / ((p.lower + p.upper) / 2),
    cost = (p.feeBps + p.slippageBps) / 10000;
  const pairNet = unit * (width - (2 * p.lower + width) * cost);
  const financing =
    (((p.capital * (p.leverage - 1) * p.borrowApr + deployed * p.fundingApr) /
      100) *
      p.days) /
    365;
  return {
    width,
    unit,
    pairNet,
    financing,
    net: pairNet * p.pairs - financing - p.gas,
    deployed,
    returnRate: (pairNet * p.pairs - financing - p.gas) / p.capital,
    grid: p.grids,
    assumption:
      "单格按最下方价格区间计算，固定基础资产数量；未包含持仓涨跌，非总收益预测",
  };
}
export function lpEstimate(p) {
  common(p);
  for (const k of ["price", "endPrice"]) num(p[k], k, 0.000001);
  for (const k of ["feeApr", "borrowApr", "gas"]) num(p[k], k);
  const a = Math.sqrt(p.lower),
    b = Math.sqrt(p.upper);
  const amounts = (price) => {
    const s = Math.sqrt(Math.max(p.lower, Math.min(p.upper, price)));
    return { base: (b - s) / (s * b), quote: s - a };
  };
  const initial = amounts(p.price),
    liquidity =
      (p.capital * p.leverage) / (initial.base * p.price + initial.quote),
    end = amounts(p.endPrice),
    base = end.base * liquidity,
    quote = end.quote * liquidity,
    debt = p.capital * (p.leverage - 1),
    interest = (((debt * p.borrowApr) / 100) * p.days) / 365,
    fees = (((p.capital * p.leverage * p.feeApr) / 100) * p.days) / 365,
    equity = base * p.endPrice + quote + fees - debt - interest - p.gas,
    hold = (initial.base * p.endPrice + initial.quote) * liquidity - debt;
  return {
    base,
    quote,
    fees,
    interest,
    debt,
    equity,
    net: equity - p.capital,
    returnRate: equity / p.capital - 1,
    excess: equity - hold,
    inRange: p.endPrice >= p.lower && p.endPrice <= p.upper,
  };
}
export function performance(rows) {
  if (!Array.isArray(rows) || rows.length < 2)
    throw Error("至少需要两条净资产记录");
  const sorted = [...rows].sort(
    (a, b) => Date.parse(a.date) - Date.parse(b.date),
  );
  let growth = 1;
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    num(r.equity, "净资产");
    if (!Number.isFinite(r.flow) || !Number.isFinite(Date.parse(r.date)))
      throw Error("日期或现金流无效");
    if (i) {
      if (Date.parse(r.date) <= Date.parse(sorted[i - 1].date))
        throw Error("记录日期必须唯一");
      if (sorted[i - 1].equity <= 0) throw Error("上一期净资产必须大于0");
      const factor = (r.equity - r.flow) / sorted[i - 1].equity;
      if (factor < 0) throw Error("现金流与净资产不一致");
      growth *= factor;
    }
  }
  const days =
      (Date.parse(sorted.at(-1).date) - Date.parse(sorted[0].date)) / 86400000,
    profit =
      sorted.at(-1).equity -
      sorted[0].equity -
      sorted.slice(1).reduce((s, r) => s + r.flow, 0);
  return {
    profit,
    twr: growth - 1,
    annualized: days >= 30 ? growth ** (365 / days) - 1 : null,
    days,
    rows: sorted,
  };
}

export function evaluateRange({bars, end, scale, spacing, fee, liquidity, reversed}, lo, hi, capital) {
  const tickFactor = Math.log(1.0001) * spacing;
  const lowerStep = Math.log(lo/scale)/tickFactor;
  const upperStep = Math.log(hi/scale)/tickFactor;
  const effectiveLower = scale * Math.exp(Math.floor(lowerStep + 1e-8)*tickFactor);
  const effectiveUpper = scale * Math.exp(Math.ceil(upperStep - 1e-8)*tickFactor);
  const windows = [24,168,720].map(hours => {
    const sample = bars.filter(b => b[0] >= end-hours*3600);
    if (sample.length !== hours || sample.some((b,i) => b[0] !== end-(hours-i)*3600))
      return {hours, covered:sample.length, status:liquidity > 0 ? "incomplete" : "inactive"};
    const start = sample[0][1], finish = sample.at(-1)[4];
    const a = Math.sqrt(effectiveLower), b = Math.sqrt(effectiveUpper);
    const s = Math.sqrt(Math.max(effectiveLower, Math.min(effectiveUpper, start)));
    const virtual = capital / (start*(b-s)/(s*b)+s-a);
    const inside = sample.filter(row => row[3] >= effectiveLower && row[2] <= effectiveUpper);
    const coverage = inside.length / hours;
    if (!(liquidity > 0)) return {hours, covered:hours, coverage, status:"inactive"};
    const volume = sample.reduce((sum, row) => sum + row[5], 0);
    const feeIncome = inside.reduce((sum,row)=>sum+row[5]*fee*virtual/(virtual+liquidity),0);
    const inventory = lpEstimate({capital,leverage:1,price:start,endPrice:finish,lower:effectiveLower,
      upper:effectiveUpper,feeApr:0,borrowApr:0,days:hours/24,gas:0}).net;
    return { hours, covered:hours, coverage, fees:feeIncome,
      status:volume === 0 ? "no-trades" : feeIncome === 0 ? "no-range-fees" : "ok",
      feeApr:feeIncome/capital*8760/hours, total:inventory+feeIncome,
      totalApr:(inventory+feeIncome)/capital*8760/hours };
  });
  const lowerTick = Math.round(Math.log(effectiveLower / scale) / Math.log(1.0001));
  const upperTick = Math.round(Math.log(effectiveUpper / scale) / Math.log(1.0001));
  return {lower:effectiveLower,upper:effectiveUpper,windows,
    tickLower: reversed ? -upperTick : lowerTick,
    tickUpper: reversed ? -lowerTick : upperTick};
}

export function recommendRange(model, price, capital) {
  const candidates = [.05, .1, .15, .2, .3, .4].map(width =>
    evaluateRange(model, price * (1 - width), price * (1 + width), capital));
  const eligible = candidates.filter(candidate => candidate.windows[1].feeApr > 0 &&
    candidate.windows.slice(0, 2).every(window => window.coverage >= .8));
  eligible.sort((a,b) => b.windows[1].feeApr - a.windows[1].feeApr || b.windows[1].coverage - a.windows[1].coverage);
  return {candidates, recommended:eligible[0] ?? null};
}

export function rangeRankStatus(result) {
  const [day, week] = result.windows;
  if (week.status === "inactive") return "现价无活跃流动性";
  if (week.status === "no-trades") return "近 7 天无成交";
  if ([day, week].some(window => window.status === "incomplete")) return "历史覆盖不足";
  return "无区间达到推荐条件";
}

export function rankWindowApr(window) {
  return window?.status === "no-trades" ? window.feeApr : undefined;
}

export function stockRankFields(result) {
  return {
    recommended:result.recommended,
    rankStatus:rangeRankStatus(result),
    testRange:!result.recommended && result.windows.some(window => Number.isFinite(window.feeApr))
      ? {lower:result.lower, upper:result.upper, windows:result.windows} : undefined,
  };
}

export function selectRangeHistory(older, recent, cutoff) {
  const byHour = new Map([...older, ...recent].filter(bar => bar[0] < cutoff).map(bar => [bar[0], bar]));
  const ordered = [...byHour.values()].sort((a, b) => a[0] - b[0]);
  let start = 0, best = [], bestScore = -1;
  for (let i = 1; i <= ordered.length; i++) {
    if (ordered[i]?.[0] === ordered[i-1][0] + 3600) continue;
    const length = i - start;
    const end = ordered[i-1][0] + 3600;
    const score = (length >= 168 ? 2 : length >= 24 ? 1 : 0);
    if ((cutoff - end <= 48*3600 || i === ordered.length) && score >= bestScore) {
      best = ordered.slice(Math.max(start, i-720), i);
      bestScore = score;
    }
    start = i;
  }
  return {bars:best, end:best.length ? best.at(-1)[0] + 3600 : cutoff};
}
