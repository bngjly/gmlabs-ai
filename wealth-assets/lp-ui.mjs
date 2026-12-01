import { connectWallet, connectedAccount } from "./wallet.mjs";

export function mountLp(host, { api, pool, range, capital }) {
  host.replaceChildren();
  const funding = document.createElement("select");
  funding.setAttribute("aria-label", "建仓投入方式");
  funding.append(new Option("单投 USDC","single-usdc"),new Option("双资产投入","dual"));
  const connect = document.createElement("button");
  connect.textContent = "预览钱包建仓";
  connect.className = "primary";
  const output = document.createElement("div");
  output.setAttribute("aria-live", "polite");
  const controls = document.createElement("div");
  controls.className = "toolbar";
  controls.append(funding,connect);
  host.append(controls, output);
  funding.onchange = () => output.replaceChildren();
  let account, wallet;
  const request = (method, params) => wallet.request({method, params});
  async function verifyWallet() {
    if (await request("eth_chainId") !== "0x1") throw Error("请在钱包中 切换至 Ethereum 主网");
    const accounts = await request("eth_accounts");
    if (connectedAccount()?.toLowerCase() !== account.toLowerCase() ||
      !accounts.some(current => current.toLowerCase() === account.toLowerCase())) throw Error("钱包账户已变更，请重新连接");
  }
  async function prepare() {
    await verifyWallet();
    const query = new URLSearchParams({wallet:account,pool:pool.pool,stock:pool.token,
      tickLower:range.tickLower,tickUpper:range.tickUpper,capital,funding:funding.value});
    const plan = await api("/api/prepare-lp?" + query);
    if (!host.isConnected) return;
    output.replaceChildren();
    const summary = document.createElement("p");
    summary.textContent = `Ethereum · ${pool.symbol}/USDC · 池费率 ${pool.fee}% · ${plan.lower.toFixed(4)}–${plan.upper.toFixed(4)}`;
    output.append(summary);
    if (plan.single) {
      const single = plan.single;
      if (single.unavailable) {
        output.append(single.unavailable);
        return;
      }
      for (const line of [
        `投入 ${single.budget} USDC · 兑换 ${single.sell} USDC`,
        `预计换得 ${single.buy} ${pool.symbol} · 最低换得 ${single.minBuy} ${pool.symbol}`,
        `预计兑换均价 ${(Number(single.sell)/Number(single.buy)).toFixed(4)} USDC · 报价前池价 ${plan.spot.toFixed(4)} USDC`,
        `平台费 ${single.fee} USDC（兑换金额的 ${single.feeBps / 100}%）`,
        `最低入池 ${single.minUsdc} USDC + ${single.minStock} ${pool.symbol}`,
      ]) {
        const row = document.createElement("p");
        row.textContent = line;
        output.append(row);
      }
    } else {
      summary.textContent += plan.rows.map(r => ` · ${r.symbol === "USDC" ? "USDC" : pool.symbol} 需 ${r.amount}，余额 ${r.balance}`).join("");
      if (!plan.rows.every(r=>r.enough)) {
        output.append("钱包余额不足，建仓需持有上述两种资产。");
        return;
      }
    }
    const status = document.createElement("p");
    const action = document.createElement("button");
    const approval = plan.single?.approval ?? plan.approvals?.[0];
    const tx = approval ?? plan.single?.tx ?? plan.mint;
    if (!tx) return;
    action.textContent = approval ? "在钱包中授权 " + (approval.label === "USDC" ? "USDC" : pool.symbol) :
      plan.single ? "确认兑换并建仓" : "在钱包中确认建仓";
    const payload = {from:account,to:tx.to,data:tx.data};
    if (plan.single) {
      const gasLabel = document.createElement("p");
      gasLabel.textContent = approval ? "授权和建仓的 Gas 分别由钱包估算。" : "正在估算建仓 Gas…";
      output.append(gasLabel);
      if (!approval) {
        Promise.all([request("eth_estimateGas",[payload]),request("eth_gasPrice")]).then(([units,price]) => {
          gasLabel.textContent = `预估 Gas ${(Number(BigInt(units)*BigInt(price))/1e18).toPrecision(4)} ETH`;
        }).catch(() => { gasLabel.textContent = "当前无法估算 Gas，请刷新报价。"; });
      }
    }
    output.append(action,status);
    action.onclick = async () => {
      action.disabled = true;
      let hash;
      try {
        await verifyWallet();
        if (plan.single && !approval && Date.now() >= plan.single.deadline*1000) {
          throw Error("报价已过期，请重新预览建仓");
        }
        await request("eth_estimateGas",[payload]);
        await verifyWallet();
        if (!action.isConnected) return;
        hash = await request("eth_sendTransaction",[payload]);
        const link = document.createElement("a");
        link.href = "https://etherscan.io/tx/" + hash;
        link.textContent = "查看交易";
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        status.replaceChildren("已提交，等待上链。 ",link);
        for (let attempt = 0; attempt < 60 && host.isConnected; attempt++) {
          const receipt = await request("eth_getTransactionReceipt",[hash]);
          if (receipt) {
            if (receipt.status !== "0x1") throw Error("链上交易失败");
            if (approval) await prepare();
            else status.replaceChildren("LP 仓位已创建。 ",link);
            return;
          }
          await new Promise(resolve=>setTimeout(resolve,3000));
        }
        status.replaceChildren("交易仍待确认。 ",link);
      } catch (error) {
        status.textContent = hash ? `${error.message}。交易哈希 ${hash}` : error.message;
        if (!hash) action.disabled = false;
      }
    };
  }
  connect.onclick = async () => {
    connect.disabled = true;
    funding.disabled = true;
    try {
      ({wallet,account} = await connectWallet());
      if (await request("eth_chainId") !== "0x1") {
        await request("wallet_switchEthereumChain",[{chainId:"0x1"}]);
      }
      await prepare();
    } catch(error) { output.textContent = error.message; }
    finally { connect.disabled = false; funding.disabled = false; }
  };
}
