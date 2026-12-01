import { mountV3 } from "./v3-ui.mjs";
import { mountPools } from "./pool-ui.mjs";
import { mountAccount } from "./account-ui.mjs";
import { mountReplay } from "./replay-ui.mjs";
import {
  gridEstimate,
  lpEstimate,
  performance,
  replayGrid,
} from "./finance.mjs";
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const money = (n) =>
    Number.isFinite(n)
      ? n.toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
          maximumFractionDigits: 2,
        })
      : "—",
  pct = (n) => (Number.isFinite(n) ? (n * 100).toFixed(2) + "%" : "—");
let page = "pools",
  mode = "grid",
  universe = null,
  markets = null,
  estimate = null,
  lastParams = null;
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
let strategies = read("gm-grid-strategies", []),
  ledger = read("gm-grid-ledger", []);
const persist = () => {
  localStorage.setItem("gm-grid-strategies", JSON.stringify(strategies));
  localStorage.setItem("gm-grid-ledger", JSON.stringify(ledger));
};
const navs = [
  ["overview", "◫", "收益总览"],
  ["lab", "⌁", "收益实验室"],
  ["replay", "↝", "历史收益回放"],
  ["strategies", "▦", "我的策略"],
  ["universe", "◈", "候选资产"],
  ["account", "◎", "只读账户"],
  ["pools", "◈", "股票池收益排行"],
  ["v3", "◇", "链上仓位"],
  ["ledger", "≡", "收益账本"],
];
const metric = (label, value, note, cls = "") =>
  `<div class="metric"><small>${label}</small><div class="value ${cls}">${value}</div><small>${note}</small></div>`;
async function api(url) {
  const request = new URL(url, location.origin);
  request.searchParams.set("operation", request.pathname.slice(5));
  const r = await fetch("/api/wealth?" + request.searchParams);
  const j = await r.json();
  if (!r.ok) throw Error(j.error || "读取失败");
  return j;
}
function notify(message, error = false) {
  $("#notice").innerHTML = message
    ? `<div class="banner ${error ? "error" : ""}">${esc(message)}</div>`
    : "";
}
function navigate(p) {
  page = p;
  notify("");
  render();
}
function render() {
  $("#title").textContent = navs.find((x) => x[0] === page)[2];
  $("#nav").innerHTML = navs
    .filter(([id]) => ["pools", "v3"].includes(id))
    .map(
      ([p, i, t]) =>
        `<button data-page="${p}" class="${page === p ? "active" : ""}">${i}　${t}</button>`,
    )
    .join("");
  $("#nav").onclick = (e) => {
    const b = e.target.closest("[data-page]");
    if (b) navigate(b.dataset.page);
  };
  ({
    overview,
    lab,
    replay: replayPage,
    strategies: strategyPage,
    universe: universePage,
    account,
    v3: v3Page,
    pools: () => mountPools({ api, esc }),
    ledger: ledgerPage,
  })[page]();
}
function overview() {
  let r;
  try {
    r = performance(ledger);
  } catch {}
  const equity = r?.rows.at(-1).equity;
  $("#content").innerHTML =
    `<div class="banner">收益先看净值，再看交易。预估与实际分开记录；当前 ${strategies.length} 个策略档案，尚未接入自动执行。</div><div class="metrics">${metric("账户净资产", money(equity), "账本净值，已扣债务")}${metric("实际累计收益", money(r?.profit), "已剔除期间入金 / 出金", r?.profit >= 0 ? "positive" : "")}${metric("时间加权收益率", pct(r?.twr), "按现金流期末发生核算")}${metric("实际年化收益率", pct(r?.annualized), r && r.days < 30 ? "运行不足30天，暂不外推" : "按实际净值复利折算")}</div><div class="card"><div class="section-head"><h2>净值表现</h2><span class="tag">ACTUAL PERFORMANCE</span></div>${r ? chart(r.rows.map((x) => x.equity)) : empty("还没有真实收益记录", "接入账户可以查看余额与订单；在收益账本记录期初净资产和现金流后，才能计算可核对的实际收益。", "录入收益账本", "ledger")}<div class="legend">— 净资产曲线（含入出金）　·　上方收益率已调整现金流</div></div><div class="columns"><div class="card"><h2>创建前 · 看懂预估</h2><p>网格价差、双边费用、资金费与借款成本。v3 同时显示资产价格变化和手续费假设。</p><button class="primary" data-go="lab">打开收益实验室 ↗</button></div><div class="card"><h2>运行后 · 核对实收</h2><p>网格盈利不等于账户盈利。净资产回报包含持仓波动，账本导出后可自行审计。</p><button data-go="account">查看只读账户 ↗</button></div></div>`;
  bindGo();
}
function empty(title, body, button, target) {
  return `<div class="empty"><div class="icon">◌</div><h2>${title}</h2><p>${body}</p>${button ? `<button class="primary" data-go="${target}">${button}</button>` : ""}</div>`;
}
function bindGo() {
  document
    .querySelectorAll("[data-go]")
    .forEach((b) => (b.onclick = () => navigate(b.dataset.go)));
}
function chart(values) {
  if (!values.length) return "";
  const min = Math.min(...values) * 0.97,
    max = Math.max(...values) * 1.03 || 1,
    points = values
      .map(
        (v, i) =>
          `${30 + (i * 940) / Math.max(1, values.length - 1)},${180 - ((v - min) / (max - min || 1)) * 150}`,
      )
      .join(" ");
  return `<svg class="chart" viewBox="0 0 1000 210" role="img" aria-label="净资产曲线"><defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0a9773" stop-opacity=".16"/><stop offset="1" stop-color="#0a9773" stop-opacity="0"/></linearGradient></defs>${[30, 80, 130, 180].map((y) => `<path d="M30 ${y}H970" stroke="#e4ede7" stroke-dasharray="4 5"/>`).join("")}<polygon points="30,190 ${points} 970,190" fill="url(#fill)"/><polyline points="${points}" fill="none" stroke="#07836b" stroke-width="3"/></svg>`;
}
const field = (name, label, value, step = "any") =>
  `<label>${label}<input name="${name}" type="number" step="${step}" value="${value}" required min="${["capital", "price", "endPrice", "lower", "upper"].includes(name) ? "0.000001" : name === "leverage" || name === "grids" || name === "days" ? "1" : "0"}" ${name === "leverage" ? 'max="5"' : ""}></label>`;
function lab() {
  const p = lastParams || {};
  $("#content").innerHTML =
    `<div class="tabs"><button id="gridMode" class="${mode === "grid" ? "active" : ""}">Hyperliquid 网格</button><button id="lpMode" class="${mode === "lp" ? "active" : ""}">Uniswap v3 区间 LP</button></div><div class="columns"><div class="card"><div class="section-head"><h2>你的参数，你来决定</h2><span class="tag">${mode === "grid" ? "GRID" : "CONCENTRATED LP"}</span></div><form id="estimateForm"><div class="form-grid">${field("capital", "自有资金 USD", p.capital ?? 10000)}${field("leverage", "资金杠杆（默认1倍）", p.leverage ?? 1, ".1")}${field("lower", "区间下限", p.lower ?? 80)}${field("upper", "区间上限", p.upper ?? 120)}${field("days", "测算天数", p.days ?? 30, "1")}${field("borrowApr", "借款年利率 %", p.borrowApr ?? 0)}${mode === "grid" ? field("grids", "网格数量", p.grids ?? 20, "1") + field("pairs", "期间完整买卖对数（假设）", p.pairs ?? 30, "1") + field("feeBps", "每边交易费 bps", p.feeBps ?? 4) + field("slippageBps", "每边滑点 bps", p.slippageBps ?? 1) + field("fundingApr", "净支付资金费年化 %（假设）", p.fundingApr ?? 0) : field("price", "初始资产价格 USD", p.price ?? 100) + field("endPrice", "期末资产价格 USD", p.endPrice ?? 100) + field("feeApr", "部署资产手续费 APR %（假设）", p.feeApr ?? 0)}${field("gas", "期间 Gas / 管理费 USD", p.gas ?? 0)}</div><p class="note">${mode === "grid" ? "不自动猜测成交次数。此处按固定基础资产数量、最下方一格测算价差；不含持仓浮盈亏，不能当作总收益。" : "模型假设报价币为1 USD，手续费APR为你输入的整个期间平均有效值，须自行考虑出区间停收手续费；不包含奖励或清算模拟。"}</p><button class="primary" style="width:100%">计算收益情景 →</button></form></div><div><div class="card" id="estimateResult">${empty("把收益拆开来看", "修改左侧参数后计算。这里不会展示没有依据的“预期年化”。")}</div><div class="card subtle"><h3>口径透明</h3><p class="note">1 bps = 0.01%。杠杆扩大部署资金，同时产生债务或保证金要求。测算不验证清算安全性。<br>所填默认数字仅用于演示计算方法，不是标的报价、投资建议或平台实际费率。</p></div></div></div>`;
  $("#gridMode").onclick = () => {
    mode = "grid";
    lastParams = null;
    lab();
  };
  $("#lpMode").onclick = () => {
    mode = "lp";
    lastParams = null;
    lab();
  };
  $("#estimateForm").onsubmit = (e) => {
    e.preventDefault();
    try {
      lastParams = Object.fromEntries(
        [...new FormData(e.target)].map(([k, v]) => [k, Number(v)]),
      );
      estimate =
        mode === "grid" ? gridEstimate(lastParams) : lpEstimate(lastParams);
      showEstimate();
      notify("");
    } catch (e) {
      notify(e.message, true);
    }
  };
}
function showEstimate() {
  const r = estimate,
    p = lastParams;
  const scenarios =
    mode === "grid"
      ? [0.5, 1, 1.5].map((x) => ({
          label: `${Math.round(p.pairs * x)} 对`,
          r: gridEstimate({ ...p, pairs: Math.round(p.pairs * x) }),
        }))
      : [0.8, 1, 1.2].map((x) => ({
          label: `期末价格 ${Number(p.endPrice * x).toFixed(2)}`,
          r: lpEstimate({ ...p, endPrice: p.endPrice * x }),
        }));
  $("#estimateResult").innerHTML =
    `<span class="tag green">${p.days} 天 · 用户假设情景</span><p>${mode === "grid" ? "净价差现金收益率（不含持仓涨跌）" : "情景总收益率（含持仓涨跌）"}</p><div class="big-rate ${r.returnRate >= 0 ? "positive" : "negative"}">${pct(r.returnRate)}</div><div class="money">${money(r.net)} <small>相对于自有资金 ${money(p.capital)}</small></div><div class="breakdown">${mode === "grid" ? `<div>每格宽度<b>${r.width.toFixed(4)}</b></div><div>单对净价差<b>${money(r.pairNet)}</b></div><div>融资与资金费<b>−${money(r.financing)}</b></div><div>部署名义资金<b>${money(r.deployed)}</b></div>` : `<div>手续费假设收入<b>${money(r.fees)}</b></div><div>借款利息<b>−${money(r.interest)}</b></div><div>期末净资产<b>${money(r.equity)}</b></div><div>相对初始组合持有<b>${money(r.excess)}</b></div>`}</div><h3 style="margin-top:28px">敏感性对比</h3><table><thead><tr><th>情景</th><th>净收益</th><th>收益率</th></tr></thead><tbody>${scenarios.map((s) => `<tr><td>${s.label}</td><td>${money(s.r.net)}</td><td>${pct(s.r.returnRate)}</td></tr>`).join("")}</tbody></table><p class="note">无概率权重，不是统计置信区间。${mode === "grid" ? "价差收入可以为正，但持仓下跌可能使账户总收益为负。" : "期末价格不能确定价格路径；这里不推算调仓、清算与真实手续费。"}</p><button id="saveEstimate">保存此配置</button>`;
  $("#saveEstimate").onclick = openModal;
}
function strategyPage() {
  $("#content").innerHTML =
    `<div class="banner">策略档案保存参数与测算结果。当前未接入签名交易和后台执行引擎，所有档案均为“待执行”，不会显示为运行中。</div><div class="card"><div class="section-head"><h2>策略档案 <small>${strategies.length}</small></h2><button id="createStrategy" class="primary">＋ 新建</button></div>${strategies.length ? `<div class="table-wrap"><table><thead><tr><th>策略 / 标的</th><th>平台</th><th>区间</th><th>资金 / 杠杆</th><th>情景收益率</th><th>状态</th><th></th></tr></thead><tbody>${strategies.map((s) => `<tr><td><strong>${esc(s.name)}</strong><small>${esc(s.ticker)}</small></td><td>${s.mode === "grid" ? "Hyperliquid" : "Uniswap v3"}</td><td>${s.params.lower} — ${s.params.upper}</td><td>${money(s.params.capital)}<small>${s.params.leverage}x</small></td><td>${pct(s.estimate.returnRate)}<small>${s.params.days} 天假设，非实际收益</small></td><td><span class="tag">待执行</span></td><td><button data-detail="${s.id}">详情</button> <button data-delete="${s.id}" class="danger">删除</button></td></tr>`).join("")}</tbody></table></div>` : empty("从一个清楚的收益预估开始", "先设置你的价格区间和资金，再保存策略配置。", "创建策略", "lab")}</div>`;
  bindGo();
  $("#createStrategy").onclick = () => navigate("lab");
  document.querySelectorAll("[data-delete]").forEach(
    (b) =>
      (b.onclick = () => {
        if (confirm("删除此策略档案？")) {
          strategies = strategies.filter((s) => s.id !== b.dataset.delete);
          persist();
          strategyPage();
        }
      }),
  );
  document.querySelectorAll("[data-detail]").forEach(
    (b) =>
      (b.onclick = () => {
        const s = strategies.find((x) => x.id === b.dataset.detail);
        mode = s.mode;
        lastParams = s.params;
        estimate = s.estimate;
        navigate("lab");
        showEstimate();
      }),
  );
}
function openModal() {
  if (!estimate) {
    navigate("lab");
    return;
  }
  $("#modal").showModal();
}
$("#cancel").onclick = () => $("#modal").close();
$("#strategyForm").onsubmit = (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  strategies.push({
    id: crypto.randomUUID(),
    name: f.get("name"),
    ticker: f.get("ticker").toUpperCase(),
    mode,
    params: { ...lastParams },
    estimate: { ...estimate },
    created: new Date().toISOString(),
  });
  persist();
  $("#modal").close();
  e.target.reset();
  navigate("strategies");
};
$("#new").hidden = true;
async function universePage() {
  $("#content").innerHTML =
    `<div class="card"><div class="section-head"><h2>你的研究池 → 可交易市场</h2><button id="refreshUniverse">刷新数据</button></div><input id="search" placeholder="搜索代码 / 公司名"><div class="toolbar"><select id="pool"><option value="semi">gmlabs.ai 半导体</option><option value="all">全部评分公司</option><option value="gm_rater">gm_rater 关注清单</option><option value="mega_hunter_final">mega_hunter 关注清单</option></select><button id="refreshMarkets">读取 Hyperliquid 实时市场</button></div><p class="source" id="source">正在同步 gmlabs.ai 与本地关注清单…</p><div id="assetRows"></div></div>`;
  $("#search").oninput = assetRows;
  $("#pool").onchange = assetRows;
  $("#refreshUniverse").onclick = async () => {
    universe = null;
    await loadUniverse();
  };
  $("#refreshMarkets").onclick = async () => {
    try {
      $("#refreshMarkets").disabled = true;
      markets = await api("/api/markets");
      assetRows();
      notify(
        markets.errors.length
          ? "部分DEX读取失败，结果不完整"
          : "实时市场已读取；同名映射仅供发现，需核对具体资产权利与合约。",
        !!markets.errors.length,
      );
    } catch (e) {
      notify(e.message, true);
    } finally {
      if ($("#refreshMarkets")) $("#refreshMarkets").disabled = false;
    }
  };
  await loadUniverse();
}
async function loadUniverse() {
  try {
    universe = await api("/api/universe");
    if (page === "universe") assetRows();
  } catch (e) {
    notify(e.message, true);
  }
}
function assetRows() {
  if (!universe || !$("#assetRows")) return;
  const pool = $("#pool").value,
    q = $("#search").value.toUpperCase(),
    watch = universe.watches.find((w) => w.source === pool);
  let rows = watch
    ? watch.rows
    : universe.companies.filter(
        (c) =>
          pool === "all" ||
          [
            "semiconductor",
            "memory_cyclical",
            "semi_equipment",
            "networking",
          ].includes(c.sector),
      );
  rows = rows.filter((c) =>
    (c.ticker + " " + c.name).toUpperCase().includes(q),
  );
  $("#source").textContent =
    `${universe.source} · ${rows.length} 项 · 评分日期逐项显示；评分价格不作为实时行情。关注文件的来源尚需你核对。`;
  $("#assetRows").innerHTML =
    `<div class="table-wrap"><table><thead><tr><th>公司</th><th>来源评分 / 日期</th><th>Hyperliquid 市场 / 实时报价</th><th>v3</th><th></th></tr></thead><tbody>${rows
      .map((c) => {
        const matches =
          markets?.markets.filter(
            (m) =>
              (m.type === "spot" ? m.base : m.name.split(":").at(-1)) ===
              c.ticker,
          ) || [];
        return `<tr><td><strong>${esc(c.ticker)}</strong><small>${esc(c.name)}</small></td><td>${esc(c.grade ?? "关注")} ${esc(c.score ?? "")}<small>${esc(c.evaluated_at ?? c.date ?? "日期未知")}</small></td><td>${markets ? (matches.length ? matches.map((m) => `${esc(m.name)} · ${m.type === "perp" ? "合约" : "现货"} ${money(m.price)}${m.maxLeverage ? " / 上限" + m.maxLeverage + "x" : ""}`).join("<br>") : "本次返回市场中无精确代码匹配") : "尚未读取实时市场"}</td><td><span class="tag">待核实链与池</span></td><td><button data-asset="${esc(c.ticker)}">测算</button></td></tr>`;
      })
      .join("")}</tbody></table></div>`;
  document.querySelectorAll("[data-asset]").forEach(
    (b) =>
      (b.onclick = () => {
        const t = b.dataset.asset;
        navigate("lab");
        notify(`${t}：请自行设置区间；未自动采用历史评分价格。`);
        $("#strategyForm [name=ticker]").value = t;
      }),
  );
}
function v3Page() {
  mountV3({ api, esc, money, pct, notify });
}
function account() {
  mountAccount({ api, esc, money, pct, notify, chart });
}
function replayPage() {
  mountReplay({ api, esc, money, pct, notify, chart });
}
function ledgerPage() {
  $("#content").innerHTML =
    `<div class="banner">记录整个组合的期末净资产（资产减债务和应计利息）。现金流：入金为正、出金为负，按区间末发生；第一条为基准。跨平台内部转账不算组合入出金。</div><div class="card"><h2>添加净资产记录</h2><form id="ledgerForm"><div class="form-grid"><label>记录日期<input type="date" name="date" required value="${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" })}"></label>${field("equity", "组合净资产 USD", "")}<label>本区间外部净入金 USD<input type="number" name="flow" step="any" value="0" required></label><label>备注<input name="note" maxlength="100" placeholder="期末快照 / 入金 / 出金"></label></div><div class="toolbar"><button class="primary">保存记录</button><button type="button" id="exportLedger">导出 JSON</button><button type="button" id="importLedger">导入 JSON</button><input hidden type="file" id="file" accept=".json,application/json"></div></form><div class="table-wrap"><table><thead><tr><th>日期</th><th>净资产</th><th>外部现金流</th><th>备注</th><th></th></tr></thead><tbody>${[
      ...ledger,
    ]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(
        (r) =>
          `<tr><td>${esc(r.date)}</td><td>${money(r.equity)}</td><td>${money(r.flow)}</td><td>${esc(r.note)}</td><td><button data-row="${esc(r.date)}">删除</button></td></tr>`,
      )
      .join(
        "",
      )}</tbody></table></div><p class="note">记录保存在当前浏览器本地，建议定期导出。实际净值未经钱包自动对账时，属于用户录入数据，不显示为链上已验证。</p></div>`;
  $("#ledgerForm").onsubmit = (e) => {
    e.preventDefault();
    try {
      const f = new FormData(e.target),
        r = {
          date: f.get("date"),
          equity: Number(f.get("equity")),
          flow: Number(f.get("flow")),
          note: f.get("note"),
        };
      const next = [...ledger.filter((x) => x.date !== r.date), r];
      if (next.length > 1) performance(next);
      ledger = next;
      persist();
      ledgerPage();
      notify("已保存用户录入记录；尚未自动对账。");
    } catch (e) {
      notify(e.message, true);
    }
  };
  document.querySelectorAll("[data-row]").forEach(
    (b) =>
      (b.onclick = () => {
        ledger = ledger.filter((r) => r.date !== b.dataset.row);
        persist();
        ledgerPage();
      }),
  );
  $("#exportLedger").onclick = () => {
    const u = URL.createObjectURL(
      new Blob([JSON.stringify({ schema: 1, ledger, strategies }, null, 2)], {
        type: "application/json",
      }),
    );
    const a = document.createElement("a");
    a.href = u;
    a.download = "grid-studio-backup.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  $("#importLedger").onclick = () => $("#file").click();
  $("#file").onchange = async (e) => {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      const rows = Array.isArray(data) ? data : data.ledger;
      if (!Array.isArray(rows)) throw Error("缺少ledger数组");
      for (const r of rows)
        if (
          typeof r.date !== "string" ||
          !Number.isFinite(Date.parse(r.date)) ||
          !Number.isFinite(r.equity) ||
          r.equity < 0 ||
          !Number.isFinite(r.flow)
        )
          throw Error("账本格式无效");
      if (rows.length > 1) performance(rows);
      if (!confirm("以导入文件替换当前账本？")) return;
      ledger = rows;
      persist();
      ledgerPage();
      notify("账本导入成功；策略档案不会被导入覆盖。");
    } catch (e) {
      notify(e.message, true);
    }
  };
}
$("#clock").textContent = new Date().toLocaleDateString("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "long",
  day: "numeric",
});
render();
