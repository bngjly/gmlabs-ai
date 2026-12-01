import { replayGrid } from "./finance.mjs";
export async function mountReplay({ api, esc, money, pct, notify, chart }) {
  const $ = (s) => document.querySelector(s);
  $("#content").innerHTML =
    `<div class="banner">历史回放使用真实已收盘1小时价格，按相邻收盘价之间的连续路径假设成交。使用多头库存等价模型，不是合约保证金撮合回测；不保证未来收益，不模拟清算。</div><div class="columns"><div class="card"><h2>选择市场与参数</h2><form id="replayForm"><label>Hyperliquid市场<select name="coin" required><option value="">正在加载真实市场…</option></select></label><div class="form-grid" style="margin-top:18px">${[
      ["days", "历史天数（1—30）", 7],
      ["capital", "自有资金 USD", 10000],
      ["leverage", "资金杠杆", 1],
      ["lower", "价格下限", ""],
      ["upper", "价格上限", ""],
      ["grids", "格数", 20],
      ["feeBps", "每边交易费 bps", 4],
      ["slippageBps", "每边滑点 bps", 1],
      ["borrowApr", "借款年化 %", 0],
      ["fundingApr", "净支付资金费年化 %", 0],
      ["gas", "Gas / 管理费 USD", 0],
    ]
      .map(
        ([n, l, v]) =>
          `<label>${l}<input name="${n}" type="number" step="${["days", "grids"].includes(n) ? "1" : "any"}" value="${v}" min="${["days", "grids", "leverage"].includes(n) ? 1 : 0}" ${n === "leverage" ? 'max="5"' : n === "days" ? 'max="30"' : ""} required></label>`,
      )
      .join(
        "",
      )}</div><p class="note">初始时，起始价格以上的格子按起始价买入库存，以下格子保留现金。每格按其上界分配等额预算；未模拟交易所最小数量和精度。</p><button class="primary" style="width:100%">读取历史并回放</button></form></div><div id="replayResult" class="card"><h2>有数据依据的情景参考</h2><p>选择市场后，自行填写区间。不会自动替你设置策略。</p></div></div>`;
  const form = $("#replayForm");
  try {
    const [m, u] = await Promise.all([
      api("/api/markets"),
      api("/api/universe"),
    ]);
    if (!document.body.contains(form)) return;
    const semis = new Set(
      u.companies
        .filter((x) =>
          [
            "semiconductor",
            "memory_cyclical",
            "semi_equipment",
            "networking",
          ].includes(x.sector),
        )
        .map((x) => x.ticker),
    );
    const rows = m.markets.filter(
      (x) => x.type === "perp" && semis.has(x.name.split(":").at(-1)),
    );
    form.elements.coin.innerHTML =
      '<option value="">选择半导体市场</option>' +
      rows
        .map(
          (x) =>
            `<option value="${esc(x.name)}">${esc(x.name)} · 当前 ${money(x.price)}</option>`,
        )
        .join("");
    if (m.errors.length) notify("部分市场读取失败", true);
  } catch (e) {
    notify(e.message, true);
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const b = form.querySelector("button");
    b.disabled = true;
    try {
      const p = Object.fromEntries(
          [...new FormData(form)].map(([k, v]) => [
            k,
            k === "coin" ? v : Number(v),
          ]),
        ),
        data = await api(
          "/api/candles?coin=" + encodeURIComponent(p.coin) + "&days=" + p.days,
        );
      if (data.rows.length < 2) throw Error("返回历史不足");
      const prices = data.rows.map((x) => Number(x.c)),
        days = (data.rows.at(-1).T - data.rows[0].T) / 86400000,
        r = replayGrid({ ...p, days }, prices);
      if (!document.body.contains(form)) return;
      $("#replayResult").innerHTML =
        `<span class="tag green">${esc(p.coin)} · ${data.rows.length} 根已收盘K线</span><p>历史路径假设下的总收益率</p><div class="big-rate ${r.net >= 0 ? "positive" : "negative"}">${pct(r.returnRate)}</div><div>${money(r.net)} <small>含期末库存市值与假设融资成本</small></div>${chart(r.curve)}<div class="breakdown"><div>配对次数<b>${r.pairs}</b></div><div>已实现净价差<b>${money(r.realized)}</b></div><div>交易与滑点成本<b>${money(r.fees)}</b></div><div>收盘路径最大回撤<b>${pct(r.maxDrawdown)}</b></div></div><p class="note">${esc(new Date(data.rows[0].T).toISOString())} → ${esc(new Date(data.rows.at(-1).T).toISOString())}<br>实际覆盖 ${days.toFixed(2)} 天。${esc(r.assumption)}<br>曲线和回撤按交易后毛净资产计算，期末收益另扣融资与管理费。历史波动不等于未来成交频率。</p>`;
    } catch (e) {
      notify(e.message, true);
    } finally {
      b.disabled = false;
    }
  };
}
