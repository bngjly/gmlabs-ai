import { mountLp } from "./lp-ui.mjs";
import { evaluateRange, recommendRange, rangeRankStatus, stockRankFields } from "./finance.mjs";

const stockWeekApr = pool => (pool.recommended ?? pool.testRange)?.windows[1]?.feeApr ?? pool.quietWeekApr;

export function mountPools({ api, esc }) {
  const root = document.querySelector("#content");
  const usd = n => Number.isFinite(n) ? n.toLocaleString("en-US", {style:"currency", currency:"USD", maximumFractionDigits:2}) : "—";
  const pct = n => Number.isFinite(n) ? (n*100).toFixed(2)+"%" : "—";
  root.innerHTML = `<div id="research" class="card">
    <div class="rank-toolbar">
      <div><h2 id="rankingHeading">股票池排行榜</h2><p id="rankSummary">按链上成交回测的 7 天区间手续费 APR 排序</p></div>
      <div class="rank-actions">
        <button type="button" data-pool-mode="stock" aria-pressed="true">股票池</button>
        <button type="button" data-pool-mode="crypto" aria-pressed="false">主流币池</button>
        <button type="button" id="refreshRanking">刷新</button>
        <details class="rank-search"><summary>搜索标的</summary>
          <form id="stockSearch"><label>股票代币<input name="q" placeholder="NVDA、MU、TSLA" required></label><button class="primary">搜索</button></form>
        </details>
        <button type="button" id="resetRanking" hidden>返回排行</button>
      </div>
    </div>
    <p id="rankProgress" class="rank-status" aria-live="polite"></p>
    <div id="stockList"></div>
</div>`;
  const form = root.querySelector("#stockSearch");
  const list = root.querySelector("#stockList");
  const progress = root.querySelector("#rankProgress");
  const search = root.querySelector(".rank-search");
  const heading = root.querySelector("#rankingHeading");
  const summary = root.querySelector("#rankSummary");
  const reset = root.querySelector("#resetRanking");
  let currentQuery = "";
  let mode = "stock";
  let selected;
  let request = 0;
  let latestRanking;
  const rangeData = new Map();
  let poll;
  const snapshotTime = time => new Date(time).toLocaleString("zh-CN", {timeZone:"Asia/Shanghai"});
  function drawRanking(entry) {
    latestRanking = entry;
    if (selected) return;
    const {health} = entry;
    const ranked = mode === "stock" ? entry.ranked.filter(pool => Number.isFinite(stockWeekApr(pool))) : entry.ranked;
    if (mode === "stock" && !currentQuery) {
      summary.textContent = `${new Set(ranked.map(pool=>pool.symbol)).size} 只股票 · ${ranked.length} 个池 · 可搜索榜外标的`;
    } else if (mode === "crypto") {
      summary.textContent = "十个非稳定币标的 · 按 7 天区间手续费 APR 排序";
    }
    if (mode === "stock" && !ranked.length) {
      list.textContent = !currentQuery || entry.savedAt ? "暂无可展示的 7 天区间 APR。" : "";
      return;
    }
    list.innerHTML = `${health ? `<p class="rank-status">${esc(health)}</p>` : ""}
        <div class="table-wrap"><table>
        <thead><tr><th>排名</th><th>标的 / 费率</th><th>7 天区间 APR</th><th>24 小时区间 APR</th><th>推荐区间</th><th>7 天区间覆盖</th><th>24 小时链上成交额</th><th></th></tr></thead>
        <tbody>${ranked.map((pool,i)=>{
          const r = pool.recommended?.windows[1].feeApr > 0 ? pool.recommended : null;
          const evaluated = pool.recommended ?? pool.testRange;
          const status = pool.recommended && !r ? "区间手续费为 0" : pool.rankStatus;
          return `<tr><td>${r ? i+1 : "—"}</td><td><strong>${esc(pool.symbol)}${pool.quote ? " / "+esc(pool.quote) : ""}</strong><span class="pool-fee">${Number.isFinite(pool.fee) ? pool.fee+"%" : ""}${pool.wrapper ? ` · ${esc(pool.wrapper)} · ${esc(pool.chain)} · ${esc(pool.protocol)}` : ""}${pool.cached ? " · 上期回测" : ""}</span></td>
            <td class="rank-apr">${pct(evaluated?.windows[1].feeApr ?? pool.quietWeekApr)}</td><td>${pct(evaluated?.windows[0].feeApr ?? pool.quietDayApr)}</td>
            <td>${evaluated ? `${evaluated.lower.toFixed(4)} – ${evaluated.upper.toFixed(4)}${r ? "" : "<small>测试区间</small>"}` : !pool.crypto && /历史|数据/.test(status ?? "") ? "—" : status}</td>
            <td>${pct(evaluated?.windows[1].coverage)}</td><td>${usd(pool.volume)}</td>
            <td>${pool.pool ? `<button data-row="${i}" aria-expanded="false">分析区间</button>` : ""}</td></tr>`;
        }).join("")}</tbody></table></div>`;
    list.querySelectorAll("[data-row]").forEach(button => button.onclick = () => analyze(ranked[Number(button.dataset.row)], button));
  }
  async function load(q) {
    clearTimeout(poll);
    const revision = ++request;
    const previous = currentQuery === q && latestRanking?.savedAt ? latestRanking : undefined;
    const keepRows = !!previous;
    if (currentQuery !== q) { list.replaceChildren(); selected = undefined; latestRanking = undefined; }
    currentQuery = q;
    heading.textContent = q ? `搜索结果 · ${q}` : mode === "crypto" ? "主流币池排行榜" : "股票池排行榜";
    if (!previous) summary.textContent = "按链上成交回测的 7 天区间手续费 APR 排序";
    reset.hidden = !q;
    if (!q) {
      if (!previous) progress.textContent = "正在读取已发布榜单…";
      try {
        const {snapshot} = await api(mode === "crypto" ? "/api/crypto-ranking" : "/api/wealth-ranking");
        if (revision !== request || !list.isConnected) return;
        if (snapshot) {
          if (snapshot.savedAt !== previous?.savedAt) drawRanking(snapshot);
          progress.textContent = "";
        } else {
          progress.textContent = "首期榜单尚未发布，后台将在计算完成后自动更新。";
        }
      } catch {
        if (revision === request) progress.textContent = previous
          ? "暂时无法读取最新一期，继续显示上次榜单。"
          : "暂时无法读取已发布榜单。";
      } finally {
        if (revision === request && list.isConnected) {
          poll = setTimeout(() => { if (list.isConnected) load(""); }, 60000);
        }
      }
      return;
    }
    progress.textContent = "正在查询标的…";
    try {
      const {rows, partial} = await api("/api/stock-pools?q="+encodeURIComponent(q));
      if (revision !== request) return;
      const health = partial ? "部分池未加载，当前排行仅包含已取得数据的池。" : "";
      if (!rows.length) { progress.textContent = health || "没有匹配的有流动性池"; return; }
      const ranked = rows.map(pool => ({...pool, rankStatus:"等待计算"}));
      const pending = rows.entries();
      let completed = 0;
      const fee7d = pool => pool.recommended?.windows[1].feeApr ?? -Infinity;
      const sorted = () => [...ranked].sort((a,b)=>fee7d(b)-fee7d(a));
      if (!keepRows) drawRanking({ranked:sorted(), health});
      async function evaluatePools() {
        for (const [i, pool] of pending) {
          if (revision !== request || !list.isConnected) return;
          try {
            const params = new URLSearchParams({id:pool.pool, lower:pool.price*.9, upper:pool.price*1.1});
            const result = await api("/api/range-apr?" + params);
            ranked[i] = {...pool, ...stockRankFields(result)};
          } catch {
            ranked[i] = {...pool, rankStatus:"历史暂不可用"};
          }
          if (revision !== request || !list.isConnected) return;
          progress.textContent = `更新 7 天区间收益… ${++completed}/${rows.length}`;
          if (!keepRows) drawRanking({ranked:sorted(), health});
        }
      }
      await Promise.all(Array.from({length: Math.min(6,rows.length)}, evaluatePools));
      if (revision !== request || !list.isConnected) return;
      const rankCount = ranked.filter(pool => Number.isFinite(stockWeekApr(pool))).length;
      if (keepRows && !rankCount && ranked.some(pool=>pool.rankStatus === "历史暂不可用")) {
        progress.textContent = "历史行情更新失败，继续显示上次加载的排行。";
        return;
      }
      const savedAt = Date.now();
      const entry = {ranked:sorted(), health, savedAt};
      progress.textContent = "";
      drawRanking(entry);
    } catch {
      if (revision === request) progress.textContent = keepRows ? "标的更新失败，继续显示上次结果。" : "暂时无法查询标的，请稍后重试。";
    }
  }
  function analyze(pool, trigger, force = false) {
    const quote = esc(pool.quote ?? "USDC");
    const initialRange = pool.recommended ?? pool.testRange;
    const wasOpen = selected === trigger;
    list.querySelector(".range-row")?.remove();
    selected?.setAttribute("aria-expanded","false");
    selected = undefined;
    if (wasOpen && !force) {
      if (latestRanking) {
        drawRanking(latestRanking);
      }
      return;
    }
    selected = trigger;
    trigger.setAttribute("aria-expanded","true");
    const row = trigger.closest("tr");
    const detail = row.parentElement.insertRow(row.sectionRowIndex + 1);
    detail.className = "range-row";
    const cell = detail.insertCell();
    cell.colSpan = 8;
    const panel = document.createElement("section");
    panel.className = "range-panel";
    cell.append(panel);
    panel.innerHTML = `<h2>${esc(pool.symbol)} · ${pool.fee}% · 区间分析</h2>
      <div class="range-layout"><div><label>池费率<select name="tier"><option>读取中…</option></select></label><form class="form-grid"><label>价格下限 ${quote}<input name="lower" type="number" step="any" required value="${(initialRange?.lower ?? pool.price*.9).toFixed(4)}"></label>
      <label>价格上限 ${quote}<input name="upper" type="number" step="any" required value="${(initialRange?.upper ?? pool.price*1.1).toFixed(4)}"></label>
      <label>投入 ${quote}<input name="capital" type="number" step="any" min="1" required value="10000"></label>
      <button class="primary">更新区间与推荐</button></form>
      <div class="range-buttons">${[1,2,3,5,10,20].map(n=>`<button data-width="${n}">±${n}%</button>`).join("")}</div>
      <p class="range-preview" aria-live="polite"></p>
      ${pool.crypto ? '<p class="note">回测按美元计价，报价稳定币按 1 美元折算。</p>' : ""}
      <div class="lp-action"></div></div><div>
      <div class="range-buttons">${[[24,"24 小时"],[168,"7 天"],[720,"30 天"]].map(([n,t])=>`<button data-hours="${n}">${t}</button>`).join("")}</div>
      <div class="chart-price"></div><canvas width="640" height="320" role="img" aria-label="历史池价格与设定区间，可上下拖动区间边界"></canvas>
      <div class="price-sliders"><label>拖动价格下限<input type="range" name="lowerSlider" step="any" disabled></label><label>拖动价格上限<input type="range" name="upperSlider" step="any" disabled></label></div>
      <div class="range-caption"></div></div></div><div id="rangeOutput" aria-live="polite"></div>`;
    const inputs = panel.querySelector("form");
    const output = panel.querySelector("#rangeOutput");
    const lp = panel.querySelector(".lp-action");
    const preview = panel.querySelector(".range-preview");
    const tiers = panel.querySelector("[name=tier]");
    tiers.replaceChildren(new Option(pool.crypto ? `${pool.fee}% · ${pool.protocol} · ${pool.chain}` : pool.fee+"%"));
    tiers.disabled = !!pool.crypto;
    let activePool = pool;
    let marketPrice = pool.price;
    let result, hours = 168, revision = 0, axis, dragAxis;
    function draw() {
      panel.querySelectorAll("[data-hours]").forEach(b=>b.setAttribute("aria-pressed",Number(b.dataset.hours)===hours));
      const canvas = panel.querySelector("canvas");
      const caption = panel.querySelector(".range-caption");
      const lo = Number(inputs.elements.lower.value), hi = Number(inputs.elements.upper.value);
      const windowStart = result?.end-hours*3600;
      const bars = result?.model?.bars.filter(([ts]) => ts >= windowStart);
      const noTrades = bars?.length === hours &&
        bars.every((bar, i) => bar[0] === windowStart + i*3600 && bar[5] === 0);
      const series = result?.prices.filter(([ts]) => ts >= windowStart);
      const ctx = canvas.getContext("2d");
      const w=canvas.width, h=canvas.height;
      ctx.clearRect(0,0,w,h);
      const canDraw = lo > 0 && hi > lo && series?.length > 0;
      panel.querySelectorAll(".price-sliders input").forEach(slider => { slider.disabled = !canDraw; });
      if (!canDraw) {
        axis = undefined;
        panel.querySelector(".chart-price").textContent = "";
        caption.textContent = !(lo>0 && hi>lo) ? "请输入有效的价格区间。" : result ? "所选时段无历史价格数据" : "等待该池的历史价格";
        return;
      }
      const values = series.map(([,price])=>price);
      const low=Math.min(lo,...values), high=Math.max(hi,...values);
      const padding=Math.max((high-low)*.25,marketPrice*.05);
      const min=dragAxis?.min ?? Math.max(0,low-padding), max=dragAxis?.max ?? high+padding;
      axis={min,max,top:18,bottom:h-34};
      for (const [name,value] of [["lowerSlider",lo],["upperSlider",hi]]) {
        const slider=panel.querySelector(`[name=${name}]`);
        if (!slider.matches(":active")) { slider.min=min; slider.max=max; slider.value=value; }
      }
      const left=76, right=w-12, top=18, bottom=h-34;
      const y = price => top+(max-price)/(max-min)*(bottom-top);
      const start=Math.max(windowStart, series[0][0]);
      const duration=result.end-start;
      const x = ts => left+(ts-start)/duration*(right-left);
      ctx.fillStyle="#242951";
      ctx.fillRect(left,y(hi),right-left,y(lo)-y(hi));
      ctx.setLineDash([5,4]);
      for (const price of [lo,hi]) {
        ctx.strokeStyle="#a5a7ff";
        ctx.beginPath();ctx.moveTo(left,y(price));ctx.lineTo(right,y(price));ctx.stroke();
      }
      ctx.setLineDash([]);
      panel.querySelector(".chart-price").textContent=`当前池价 $${marketPrice.toFixed(4)} · 区间 $${lo.toFixed(2)} — $${hi.toFixed(2)}`;
      ctx.font="14px system-ui";
      ctx.textAlign="right";
      for (let i=0;i<=4;i++) {
        const price=max-(max-min)*i/4;
        ctx.fillStyle="#a8b5d1";
        ctx.fillText(price.toLocaleString("en-US",{maximumSignificantDigits:6}),left-8,y(price)+4);
        ctx.fillStyle="#303a55";
        ctx.fillRect(left,y(price),right-left,1);
      }
      ctx.strokeStyle="#66e2b5";
      ctx.lineWidth=2.5;
      if (noTrades) ctx.setLineDash([5,4]);
      ctx.beginPath();
      series.forEach(([ts,p],i)=>i?ctx.lineTo(x(ts),y(p)):ctx.moveTo(x(ts),y(p)));
      if (noTrades) ctx.lineTo(right,y(values.at(-1)));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle="#a8b5d1";
      const format = new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",...(hours===24?{hour:"2-digit",minute:"2-digit"}:{month:"numeric",day:"numeric"})});
      for (let i=0;i<=4;i++) {
        const ts=start+duration*i/4;
        ctx.textAlign=i===4?"right":i===0?"left":"center";
        ctx.fillText(format.format(ts*1000),x(ts),h-10);
      }
      caption.textContent = noTrades
        ? `所选时段无 Swap 成交，虚线沿用最后成交价${result.lastSwapAt ? ` · 最近成交 ${snapshotTime(result.lastSwapAt*1000)}（北京时间）` : ""}`
        : `池内成交价 · ${series.length < hours ? `可显示 ${series.length} 小时 · ` : ""}色带 ${lo.toFixed(4)}–${hi.toFixed(4)} ${quote}`;
    }
    function changeRange(name,value) {
      const lo=Number(inputs.elements.lower.value), hi=Number(inputs.elements.upper.value);
      if (!(value>0) || (name==="lower" ? value>=hi : value<=lo)) return;
      inputs.elements[name].value=value.toFixed(4);
      recalculate();
    }
    for (const name of ["lower","upper"]) {
      panel.querySelector(`[name=${name}Slider]`).oninput=e=>changeRange(name,Number(e.target.value));
    }
    const chart=panel.querySelector("canvas");
    let dragging;
    chart.onpointerdown=e=>{
      if (!axis) return;
      const bounds=chart.getBoundingClientRect();
      const y=(e.clientY-bounds.top)*chart.height/bounds.height;
      const price=axis.max-(y-axis.top)/(axis.bottom-axis.top)*(axis.max-axis.min);
      dragging=Math.abs(price-Number(inputs.elements.lower.value))<Math.abs(price-Number(inputs.elements.upper.value))?"lower":"upper";
      dragAxis={...axis};
      chart.setPointerCapture(e.pointerId);
      changeRange(dragging,price);
    };
    chart.onpointermove=e=>{
      if (!dragging || !axis) return;
      const bounds=chart.getBoundingClientRect();
      const y=(e.clientY-bounds.top)*chart.height/bounds.height;
      changeRange(dragging,axis.max-(y-axis.top)/(axis.bottom-axis.top)*(axis.max-axis.min));
    };
    chart.onpointerup=chart.onpointercancel=()=>{dragging=undefined;dragAxis=undefined;draw();};
    panel.querySelectorAll("[data-hours]").forEach(b=>b.onclick=()=>{hours=Number(b.dataset.hours);draw();});
    inputs.oninput=()=>recalculate();
    panel.querySelectorAll("[data-width]").forEach(b=>b.onclick=()=>{
      const width=Number(b.dataset.width)/100;
      inputs.elements.lower.value=(marketPrice*(1-width)).toFixed(4);
      inputs.elements.upper.value=(marketPrice*(1+width)).toFixed(4);
      recalculate();
    });
    if (!pool.crypto) api("/api/stock-pools?q="+encodeURIComponent(pool.symbol)).then(({rows})=>{
      const options=[...new Map([pool,...rows.filter(r=>r.symbol===pool.symbol)].map(r=>[r.pool,r])).values()].sort((a,b)=>a.fee-b.fee);
      tiers.replaceChildren(...options.map(r=>new Option(`${r.fee}% · ${r.dex === "communityv3" ? "Community v3" : "Uniswap v3"}`,r.pool)));
      tiers.value=pool.pool;
      tiers.onchange=()=>{
        activePool=options.find(r=>r.pool===tiers.value);
        panel.querySelector("h2").textContent = `${activePool.symbol} · ${activePool.fee}% · 区间分析`;
        marketPrice=activePool.price;
        result=undefined;
        loadRange();
      };
    }).catch(()=>{tiers.options[0].textContent=pool.fee+"% · 其他费率读取失败";});
    function recalculate() {
      draw();
      lp.replaceChildren();
      preview.textContent = "";
      if (!inputs.checkValidity() || !(Number(inputs.elements.lower.value) < Number(inputs.elements.upper.value))) {
        output.textContent = "请输入有效的价格区间和投入金额。";
        return;
      }
      if (!result?.model) {
        output.textContent = "正在读取历史成交…";
        return;
      }
      const capital = Number(inputs.elements.capital.value);
      const r = {...result, capital,
        ...evaluateRange(result.model, Number(inputs.elements.lower.value), Number(inputs.elements.upper.value), capital),
        ...recommendRange(result.model, result.price, capital)};
      render(r);
    }
    const loadRange = async (force = false) => {
      const currentPool = activePool;
      const version = ++revision;
      let cached = rangeData.get(currentPool.pool);
      result = cached;
      marketPrice = cached?.price ?? currentPool.price;
      recalculate();
      const button = inputs.querySelector("button");
      button.disabled = false;
      if (cached && !force && Date.now() - cached.savedAt < 10*60000) return;
      if (!cached && currentPool.recommended &&
          inputs.elements.lower.value === currentPool.recommended.lower.toFixed(4) &&
          inputs.elements.upper.value === currentPool.recommended.upper.toFixed(4) &&
          Number(inputs.elements.capital.value) === 10000) {
        const [day, week] = currentPool.recommended.windows;
        preview.textContent = `榜单参考手续费 APR · 24 小时 ${pct(day.feeApr)} / 7 天 ${pct(week.feeApr)}`;
      }
      if (force && !inputs.reportValidity()) return;
      button.disabled = true;
      try {
        if (currentPool.crypto) {
          const {snapshot} = await api("/api/crypto-range?" + new URLSearchParams({id:currentPool.pool}));
          if (version !== revision || !panel.isConnected) return;
          if (!snapshot?.model) throw Error("暂时无法读取区间计算数据。");
          result = snapshot;
          marketPrice = snapshot.price;
          rangeData.set(currentPool.pool, snapshot);
          recalculate();
          return;
        }
        if (!cached && !force) {
          const response = await api("/api/range-cache?" + new URLSearchParams({id:currentPool.pool})).catch(()=>null);
          if (version !== revision || !panel.isConnected) return;
          cached = response?.snapshot;
          if (cached?.model) {
            result = cached;
            marketPrice = cached.price;
            rangeData.set(currentPool.pool, cached);
            recalculate();
            if (Date.now() - cached.savedAt < 10*60000) return;
          }
        }
        const params = new URLSearchParams({id:currentPool.pool, lower:marketPrice*.9, upper:marketPrice*1.1});
        const r = await api("/api/range-apr?"+params);
        if (version !== revision || !panel.isConnected) return;
        if (!r.model) throw Error("暂时无法读取区间计算数据。");
        r.savedAt ??= Date.now();
        rangeData.set(currentPool.pool, r);
        result = r;
        marketPrice = r.price;
        recalculate();
      } catch(error) {
        if (version === revision && panel.isConnected) {
          const message = /GeckoTerminal|Blockscout/i.test(error.message) ? "该池历史数据暂不可用，请稍后重试。" : error.message;
          if (result) preview.textContent = "数据更新失败，继续显示上次测算。";
          else {
            output.textContent = message;
            panel.querySelector(".range-caption").textContent = "暂未取得历史价格，可重新更新区间。";
          }
        }
      }
      finally { if (version === revision) button.disabled = false; }
    };
    function render(r) {
        const recommended = r.recommended;
        const usingRecommendation = recommended &&
          inputs.elements.lower.value === recommended.lower.toFixed(4) &&
          inputs.elements.upper.value === recommended.upper.toFixed(4);
        if (!activePool.crypto) mountLp(lp,{api,pool:activePool,range:usingRecommendation ? recommended : r,capital:r.capital});
        const reasons = {"no-trades":"无成交", "no-range-fees":"区间内无计费成交"};
        const table = windows => {
          const rows = windows.filter(w => Number.isFinite(w.feeApr)).map(w=>`<tr><td>${w.hours===24?"24 小时":w.hours/24+" 天"}</td><td>${pct(w.coverage)}</td><td>${pct(w.feeApr)}${reasons[w.status] ? `<small>${reasons[w.status]}</small>` : ""}</td><td class="rank-apr">${pct(w.totalApr)}</td></tr>`).join("");
          return rows ? `<table><thead><tr><th>回放窗口</th><th>整小时在区间内</th><th>手续费模型 APR</th><th>综合模型 APR</th></tr></thead><tbody>${rows}</tbody></table>` : "";
        };
        const status = rangeRankStatus(r);
        output.innerHTML = `<p>有效区间 ${r.lower.toFixed(4)}–${r.upper.toFixed(4)} ${quote}</p>
          ${table(r.windows)}
          ${recommended ? `<h3>推荐区间</h3><p><strong>${recommended.lower.toFixed(4)}–${recommended.upper.toFixed(4)} ${quote}</strong></p>${!activePool.crypto && !usingRecommendation ? '<button type="button" data-use-recommendation>应用推荐区间</button>' : ""}${table(recommended.windows)}` : /历史|数据/.test(status) ? "" : `<p>${status}。</p>`}
          <p>推荐测试现价上下 5%、10%、15%、20%、30%、40%。24 小时和 7 天均需完整数据，区间内覆盖各至少 80%，且 7 天手续费 APR 大于 0。综合 APR 含库存涨跌及模拟手续费。模型仅计整小时价格均在区间内的成交量，以当前活跃流动性估计份额。</p>`;
        const applyRecommendation = output.querySelector("[data-use-recommendation]");
        if (applyRecommendation) applyRecommendation.onclick = () => {
          inputs.elements.lower.value = recommended.lower.toFixed(4);
          inputs.elements.upper.value = recommended.upper.toFixed(4);
          recalculate();
        };
    }
    inputs.onsubmit = event => { event.preventDefault(); loadRange(true); };
    row.scrollIntoView({block:"nearest"});
    draw();
    loadRange();
  }
  form.onsubmit = event => {
    event.preventDefault();
    const query = form.elements.q.value.trim();
    if (!query) return;
    search.open = false;
    load(query);
  };
  root.querySelector("#refreshRanking").onclick = () => load(currentQuery);
  const tabs = root.querySelectorAll("[data-pool-mode]");
  tabs.forEach(tab => tab.onclick = () => {
    if (mode === tab.dataset.poolMode) return;
    mode = tab.dataset.poolMode;
    tabs.forEach(button => button.setAttribute("aria-pressed", button === tab));
    search.hidden = mode === "crypto";
    search.open = false;
    selected = undefined;
    latestRanking = undefined;
    list.replaceChildren();
    load("");
  });
  reset.onclick = () => { form.reset(); search.open = false; load(""); };
  load("");
}
