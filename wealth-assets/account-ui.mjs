export async function mountAccount({ api, esc, money, pct, notify, chart }) {
  const $ = (s) => document.querySelector(s);
  $("#content").innerHTML =
    `<div class="banner">观察账户与自有策略分别标记。此页读取公开数据，不跟单、不使用交易授权。数据每60秒刷新，离开此页即停止。</div><div class="card"><div class="section-head"><h2>Hyperliquid · 真实账户</h2><select id="target"><option value="">自行输入地址</option></select></div><form id="accountForm"><div class="form-grid"><label>主账户或子账户地址<input name="address" required pattern="0x[a-fA-F0-9]{40}" placeholder="0x…"></label><label>合约DEX<input name="dex" value="xyz" pattern="[a-zA-Z0-9_-]*"></label></div><div class="toolbar"><button class="primary">读取账户</button><select id="period"><option value="month">近月</option><option value="week">近周</option><option value="day">近24小时</option><option value="allTime">全部历史</option></select></div></form><div id="accountResult"></div></div><div class="card"><h2>v3 链上收益接入</h2><p>现有监控地址不代表一定持有 v3 仓位。尚未确认目标链和池，不能将 Robinhood 股票代币交易自动视为 Uniswap v3 LP。</p><a href="https://revert.finance/" target="_blank" rel="noopener">打开 Revert ↗</a></div>`;
  let result,
    disposed = false,
    timer;
  const form = $("#accountForm");
  const stop = () => {
    disposed = true;
    clearTimeout(timer);
  };
  const observer = new MutationObserver(() => {
    if (!document.body.contains(form)) {
      stop();
      observer.disconnect();
    }
  });
  observer.observe($("#content"), { childList: true });
  function draw() {
    if (disposed || !result) return;
    const r = result,
      perp = r.results.find((x) => x.kind === "perp"),
      portfolio = r.results.find((x) => x.kind === "portfolio");
    const period = $("#period").value,
      history = portfolio?.data?.find((x) => x[0] === period)?.[1],
      av = history?.accountValueHistory ?? [],
      pn = history?.pnlHistory ?? [],
      startPnl = pn.length ? Number(pn[0][1]) : null,
      endPnl = pn.length ? Number(pn.at(-1)[1]) : null,
      profit = startPnl !== null && endPnl !== null ? endPnl - startPnl : null,
      startEquity = av.length ? Number(av[0][1]) : null;
    const positions = perp?.data?.assetPositions ?? [];
    $("#accountResult").innerHTML =
      `<div class="source">${esc($("#target").selectedOptions[0]?.textContent)} · 更新 ${esc(new Date(r.time).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }))} · ${esc(r.scope)}</div><div class="metrics"><div class="metric"><small>所选DEX合约权益</small><div class="value">${money(Number(perp?.data?.marginSummary?.accountValue))}</div><small>${esc(r.dex || "主DEX")}，不与全账户权益相加</small></div><div class="metric"><small>交易所历史期末权益</small><div class="value">${money(av.length ? Number(av.at(-1)[1]) : null)}</div><small>portfolio所选周期口径</small></div><div class="metric"><small>周期损益变化</small><div class="value ${profit >= 0 ? "positive" : "negative"}">${money(profit)}</div><small>交易所pnlHistory首尾差</small></div><div class="metric"><small>实际收益率</small><div class="value">—</div><small>需完整现金流核对，避免小分母失真</small></div></div>${av.length ? chart(av.map((x) => Number(x[1]))) : "<p>交易所未返回该周期净值数据。</p>"}<p class="note">不将此观察地址的历史收益当成本产品网格收益。期间入出金会影响简单收益比率，未核对完整现金流前不展示年化。HIP-3仓位与portfolio统计范围可能不同，不能混用分母。</p><h3>当前仓位 · ${esc(r.dex || "主DEX")}</h3><div class="table-wrap"><table><thead><tr><th>标的</th><th>数量</th><th>入场价</th><th>未实现盈亏</th><th>清算价</th><th>杠杆</th></tr></thead><tbody>${positions.map(({ position: p }) => `<tr><td>${esc(p.coin)}</td><td>${esc(p.szi)}</td><td>${money(Number(p.entryPx))}</td><td>${money(Number(p.unrealizedPnl))}</td><td>${p.liquidationPx ? money(Number(p.liquidationPx)) : "—"}</td><td>${esc(p.leverage?.value)}x</td></tr>`).join("")}</tbody></table></div>${positions.length ? "" : "<p>该DEX当前没有持仓；不代表其他DEX或其他链无资产。</p>"}${r.results.map((x) => `<details><summary>${esc(x.kind)} · ${x.error ? "读取失败" : "原始数据"}</summary><pre>${esc(x.error ?? JSON.stringify(x.data, null, 2))}</pre></details>`).join("")}`;
  }
  async function load() {
    if (disposed) return;
    const address = form.elements.address.value,
      dex = form.elements.dex.value;
    if (!/^0x[\da-f]{40}$/i.test(address)) return;
    form.querySelector("button").disabled = true;
    try {
      result = await api(
        "/api/account?address=" +
          encodeURIComponent(address) +
          "&dex=" +
          encodeURIComponent(dex),
      );
      if (!disposed) draw();
    } catch (e) {
      if (!disposed) notify(e.message, true);
    } finally {
      if (!disposed) {
        form.querySelector("button").disabled = false;
        clearTimeout(timer);
        timer = setTimeout(load, 60000);
      }
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    load();
  };
  $("#period").onchange = draw;
  try {
    const t = await api("/api/targets");
    if (disposed) return;
    $("#target").innerHTML =
      '<option value="">自行输入地址</option>' +
      t.targets
        .map(
          (x) =>
            `<option value="${esc(x.address)}">观察 · ${esc(x.name)}</option>`,
        )
        .join("");
    $("#target").onchange = () => {
      form.elements.address.value = $("#target").value;
      load();
    };
    const ao =
      t.targets.find((x) => x.default) ||
      t.targets.find((x) => x.name === "aoyingziben");
    if (ao) {
      $("#target").value = ao.address;
      form.elements.address.value = ao.address;
      load();
    }
  } catch (e) {
    notify(e.message, true);
  }
}
