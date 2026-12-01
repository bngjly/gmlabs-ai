import { connectWallet, connectedAccount } from "./wallet.mjs";
import { positionAprParams } from "./finance.mjs";

const addressPattern = /^0x[\da-f]{40}$/i;
const networks = [
  ["community", "Ethereum", "Community v3"],
  ["ethereum", "Ethereum", "Uniswap v3"],
  ["base", "Base", "Uniswap v3"],
];
let walletChanged;

export function mountV3({ api, esc, money }) {
  const content = document.querySelector("#content");
  const panel = document.createElement("section");
  panel.className = "card";
  content.replaceChildren(panel);
  panel.innerHTML = `<div class="section-head"><h2>链上 LP 仓位</h2><button id="bindWallet" class="primary">连接钱包</button></div>
    <div id="walletTools" hidden>
      <h3>关注钱包</h3>
      <div id="walletList" class="wallet-list"></div>
      <form id="addWallet" class="toolbar">
        <label>添加关注地址<input name="address" placeholder="输入钱包地址 0x…" pattern="0x[0-9a-fA-F]{40}" required></label>
        <label>标签（选填）<input name="label" maxlength="32" placeholder="例如：长期仓位"></label>
        <button class="primary">添加关注</button></form>
      <div class="toolbar"><label><input type="checkbox" id="activeOnly" style="width:auto"> 只看有流动性的仓位</label>
        <button id="refreshPositions">刷新当前钱包仓位</button></div>
    </div><div id="walletPositions" aria-live="polite">连接钱包 后查看钱包直接持有的仓位。</div>`;
  const $ = selector => panel.querySelector(selector);
  const walletList = $("#walletList");
  const result = $("#walletPositions");
  const form = $("#addWallet");
  let owner, selected, groups, revision = 0;
  const estimates = new Map();

  function watched() {
    try {
      const saved = JSON.parse(localStorage.getItem(`gm-labs-wallets:${owner}`) ?? "[]");
      if (!Array.isArray(saved)) return [];
      return saved.map(value => typeof value === "string" ? {address:value, label:""} : value)
        .filter(value => typeof value?.address === "string" && addressPattern.test(value.address))
        .map(({address,label}) => ({address:address.toLowerCase(), label:typeof label === "string" ? label.slice(0,32) : ""}))
        .filter(({address}) => address !== owner);
    } catch { return []; }
  }

  function drawWallets() {
    walletList.innerHTML = [{address:owner, label:"我的钱包"}, ...watched()].map(({address,label}) =>
      `<div class="wallet-choice">
        <button data-address="${address}" title="${address}" aria-pressed="${address === selected}"><strong>${esc(label || "关注钱包")}</strong><small>${address.slice(0,8)}…${address.slice(-6)}</small></button>
        ${address === owner ? "" : `<details><summary aria-label="钱包设置">⋯</summary><button data-edit="${address}">编辑标签</button><button data-remove="${address}">取消关注</button></details>`}
      </div>`).join("");
    walletList.querySelectorAll("[data-address]").forEach(button => button.onclick = () => {
      if (selected === button.dataset.address) return;
      selected = button.dataset.address;
      drawWallets();
      load();
    });
    walletList.querySelectorAll("[data-edit]").forEach(button => button.onclick = () => {
      const wallet = watched().find(({address}) => address === button.dataset.edit);
      form.elements.address.value = wallet.address;
      form.elements.label.value = wallet.label;
      button.closest("details").open = false;
      form.elements.label.focus();
    });
    walletList.querySelectorAll("[data-remove]").forEach(button => button.onclick = () => {
      const address = button.dataset.remove;
      localStorage.setItem(`gm-labs-wallets:${owner}`, JSON.stringify(watched().filter(wallet => wallet.address !== address)));
      const removedSelection = selected === address;
      if (removedSelection) selected = owner;
      drawWallets();
      if (removedSelection) load();
    });
  }

  const fmt = value => Number.isFinite(value) ? value.toLocaleString("en-US", {maximumSignificantDigits:7}) : "—";
  const pct = value => Number.isFinite(value) ? (value * 100).toFixed(2) + "%" : "—";
  function renderApr(p, chain, manager) {
    if (!positionAprParams(p, chain)) return "—";
    const estimate = estimates.get(manager + ":" + p.id);
    if (estimate === null) return "暂无数据";
    if (!estimate) return "读取中…";
    const [day, week] = estimate.windows;
    return `<strong>${pct(day?.feeApr)} / ${pct(week?.feeApr)}</strong>`;
  }
  function draw() {
    if (!groups) return;
    result.innerHTML = ["Ethereum","Base"].map(chain => {
      const deployments = groups.filter(group => group.chain === chain);
      const failed = deployments.filter(group => !group.data);
      const count = deployments.reduce((total, group) => total + (group.data?.count ?? 0), 0);
      const rows = deployments.flatMap(({data,label}) => (data?.positions ?? [])
        .filter(p => p.error || !$("#activeOnly").checked || p.liquidity !== "0")
        .map(p => ({p, label, manager:data.manager})));
      const explorer = chain === "Base" ? "basescan.org" : "etherscan.io";
      const warning = failed.length ? `<p class="negative">${failed.map(group=>group.label).join("、")}暂时无法读取，可刷新重试。</p>` : "";
      const heading = `<h3>${chain} · v3 仓位${count ? ` · ${rows.length} / ${count}` : ""}</h3>`;
      return `${heading}${warning}${rows.length ? `<div class="table-wrap"><table>
        <thead><tr><th>NFT / 交易对</th><th>现价 / 区间</th><th>状态 / 费率</th><th>区间手续费 APR<small>24 小时 / 7 天估算</small></th><th>池内资产</th><th>可领取资产</th><th>库存价值</th></tr></thead>
        <tbody>${rows.map(({p,label,manager}) => p.error ? `<tr><td>${label} · #${esc(p.id)}</td><td colspan="6" class="negative">仓位读取失败</td></tr>` :
          `<tr><td><strong>${esc(p.token0.symbol)} / ${esc(p.token1.symbol)}</strong><small>${label} · <a href="https://${explorer}/token/${esc(manager)}?a=${esc(p.id)}" target="_blank" rel="noopener">#${esc(p.id)} ↗</a></small></td>
          <td>${fmt(p.price)}<small>${fmt(p.lower)} — ${fmt(p.upper)}</small></td>
          <td>${p.liquidity === "0" ? "零流动性" : p.inRange ? "区间内" : "区间外"}<small>${p.fee}%</small></td>
          <td class="position-apr">${renderApr(p, chain, manager)}</td>
          <td>${fmt(p.amount0)} ${esc(p.token0.symbol)}<small>${fmt(p.amount1)} ${esc(p.token1.symbol)}</small></td>
          <td>${p.claim ? `${fmt(p.claim.amount0)} ${esc(p.token0.symbol)}<small>${fmt(p.claim.amount1)} ${esc(p.token1.symbol)}</small>` : "—"}</td>
          <td>${p.valueUsdc === null ? "—" : money(p.valueUsdc) + " USDC"}</td></tr>`).join("")}</tbody></table></div>` : failed.length ? "" : "<p>当前没有符合条件的仓位。</p>"}`;
    }).join("") + "<p class='note'>目前仅对支持回测的 Ethereum Ondo / USDC 池显示 APR。按 NFT 区间、当前库存价值及历史成交模拟手续费，实际领取额可能不同。可领取资产可能包含已移除的本金。</p>";
  }

  async function load() {
    if (!owner || !selected) return;
    const version = ++revision;
    const address = selected;
    groups = undefined;
    estimates.clear();
    result.textContent = "正在读取 Ethereum 和 Base 仓位…";
    const results = await Promise.all(networks.map(async ([network, chain, label]) => {
      try { return {chain, label, data: await api("/api/v3?" + new URLSearchParams({address, network}))}; }
      catch { return {chain, label}; }
    }));
    if (!panel.isConnected || version !== revision) return;
    groups = results;
    draw();
    const pending = results.flatMap(({chain,data}) => (data?.positions ?? []).flatMap(p => {
      const params = !p.error && positionAprParams(p, chain);
      return params ? [{key:data.manager + ":" + p.id, params}] : [];
    })).values();
    async function loadEstimates() {
      for (const {key,params} of pending) {
        if (!panel.isConnected || version !== revision) return;
        let estimate = null;
        try { estimate = await api("/api/range-apr?" + params); } catch { /* Keep APR unavailable. */ }
        if (!panel.isConnected || version !== revision) return;
        estimates.set(key, estimate);
        draw();
      }
    }
    await Promise.all(Array.from({length:3}, loadEstimates));
  }

  function bind(account) {
    revision++;
    groups = undefined;
    owner = account?.toLowerCase();
    $("#walletTools").hidden = !owner;
    $("#bindWallet").hidden = !!owner;
    $("#activeOnly").checked = false;
    if (owner) { selected = owner; form.reset(); drawWallets(); load(); }
    else result.textContent = "连接钱包 后查看钱包直接持有的仓位。";
  }

  $("#bindWallet").onclick = async () => {
    try { await connectWallet(); }
    catch (error) { if (panel.isConnected) result.textContent = error.message; }
  };
  $("#refreshPositions").onclick = load;
  $("#activeOnly").onchange = draw;
  form.onsubmit = event => {
    event.preventDefault();
    const address = event.target.elements.address.value.trim().toLowerCase();
    if (!owner || !addressPattern.test(address)) return;
    const wallets = new Map(watched().map(wallet => [wallet.address, wallet]));
    if (address !== owner) wallets.set(address, {address, label:form.elements.label.value.trim()});
    localStorage.setItem(`gm-labs-wallets:${owner}`, JSON.stringify([...wallets.values()]));
    const changed = selected !== address;
    selected = address;
    drawWallets();
    event.target.reset();
    if (changed) load();
  };
  if (walletChanged) window.removeEventListener("grid-wallet-changed", walletChanged);
  walletChanged = event => { if (panel.isConnected) bind(event.detail); };
  window.addEventListener("grid-wallet-changed", walletChanged);
  bind(connectedAccount());
}
