let current;
let active;
let pending;
let scanner;
let qrConfig;
let qrAvailable;
let qrChoice;
let busy = false;
const wallets = new Map();
const disconnectedKey = "gm-labs:wallet-disconnected";
const walletKey = "gm-labs:wallet-provider";
let disconnected = localStorage.getItem(disconnectedKey) === "1";
const button = document.querySelector("#walletConnect");
const status = document.querySelector("#walletStatus");
const validAccount = accounts => accounts?.find?.(address => /^0x[\da-f]{40}$/i.test(address));
export const connectedAccount = () => active;

const dialog = document.createElement("dialog");
dialog.className = "wallet-dialog";
dialog.setAttribute("aria-labelledby","wallet-dialog-title");
dialog.innerHTML = `<button class="wallet-close" aria-label="关闭钱包连接">×</button>
  <div class="wallet-brand"><img src="/logo.svg" alt="">GM Labs</div>
  <h2 id="wallet-dialog-title">连接钱包</h2>
  <div class="wallet-choices"></div>
  <details class="wallet-more" hidden><summary><span class="wallet-option-icon" aria-hidden="true">▣</span><span>更多连接方式</span><span class="wallet-more-chevron" aria-hidden="true">›</span></summary><div></div></details>
  <p class="wallet-message" role="status"></p>
  <button class="wallet-copy" hidden>复制当前网址</button>
  <div class="wallet-manage" hidden>
    <div>当前地址</div><code></code>
    <p>可在钱包中切换已授权的账户。</p>
    <button class="wallet-disconnect">断开连接</button>
  </div>`;
document.body.append(dialog);
const title = dialog.querySelector("h2");
const message = dialog.querySelector('[role="status"]');
const choices = dialog.querySelector(".wallet-choices");
const more = dialog.querySelector(".wallet-more");
const moreChoices = more.querySelector("div");
const manage = dialog.querySelector(".wallet-manage");
const copy = dialog.querySelector(".wallet-copy");

function updateAccount(accounts) {
  const next = disconnected ? undefined : validAccount(accounts);
  const changed = active !== next;
  active = next;
  button.textContent = active ? active.slice(0, 6) + "…" + active.slice(-4) : "连接钱包";
  button.setAttribute("aria-label", active ? "管理钱包" : "连接钱包");
  manage.querySelector("code").textContent = active ?? "";
  if (!active) {
    status.textContent = "";
    if (dialog.open && !manage.hidden) dialog.close();
  }
  if (changed) window.dispatchEvent(new CustomEvent("grid-wallet-changed", {detail: active}));
}

const observed = new WeakSet();
function adopt(wallet, accounts) {
  current = wallet;
  const provider = wallet.provider;
  if (!observed.has(provider)) {
    observed.add(provider);
    provider.on?.("accountsChanged", accounts => {
      if (current?.provider === provider) updateAccount(accounts);
    });
    provider.on?.("chainChanged", chain => {
      if (current?.provider === provider && active) {
        status.textContent = Number(chain) === 1 ? "" : "LP 建仓使用 Ethereum 主网";
      }
    });
    provider.on?.("disconnect", () => {
      if (current?.provider === provider) updateAccount([]);
    });
  }
  updateAccount(accounts);
}

function addProvider(provider, info) {
  if (typeof provider?.request !== "function") return;
  const rdns = info?.rdns?.toLowerCase();
  const isOkx = provider === window.okxwallet || provider === window.okxwallet?.ethereum ||
    provider.isOkxWallet || /^com\.okx\./.test(rdns ?? "");
  const key = isOkx ? "okx" : rdns === "io.metamask" || (!rdns && provider.isMetaMask) ? "metamask" : rdns;
  if (!key || (wallets.has(key) && !info)) return;
  wallets.set(key, {key, name:key === "okx" ? "OKX Wallet" : key === "metamask" ? "MetaMask" : info.name, provider});
}

function discover() {
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  addProvider(window.okxwallet?.ethereum ?? window.okxwallet);
  for (const provider of window.ethereum?.providers ?? [window.ethereum]) addProvider(provider);
}

function renderChoices() {
  choices.replaceChildren();
  moreChoices.replaceChildren();
  const metamask = wallets.get("metamask");
  const okx = wallets.get("okx");
  const main = walletChoice(metamask ?? {key:"metamask",name:"MetaMask"}, "首选",
    metamask ? "连接扩展" : "获取扩展 ↗", !metamask);
  main.autofocus = true;
  choices.append(main);
  if (okx) choices.append(walletChoice(okx,"浏览器扩展","连接"));
  qrChoice = walletChoice({key:"walletconnect",name:"WalletConnect"}, "手机钱包","");
  updateQrChoice();
  moreChoices.append(qrChoice);
  for (const wallet of wallets.values()) {
    if (wallet.key !== "metamask" && wallet.key !== "okx") {
      moreChoices.append(walletChoice(wallet,"浏览器扩展","连接"));
    }
  }
  more.hidden = !moreChoices.children.length;
  copy.hidden = wallets.size > 0;
}

function updateQrChoice() {
  qrChoice.disabled = qrAvailable !== true;
  qrChoice.lastElementChild.textContent =
    qrAvailable === undefined ? "检测中" : qrAvailable ? "扫码连接" : "暂不可用";
}

function walletChoice(wallet, detail, action, install = false) {
  const choice = document.createElement(install ? "a" : "button");
  choice.className = `wallet-option wallet-option-${["metamask","okx","walletconnect"].includes(wallet.key) ? wallet.key : "extension"}`;
  if (install) {
    choice.href = "https://metamask.com/download";
    choice.target = "_blank";
    choice.rel = "noopener noreferrer";
  } else {
    choice.type = "button";
    choice.onclick = () => selectWallet(wallet);
  }
  const label = document.createElement("span");
  label.className = "wallet-option-label";
  const icon = document.createElement(wallet.key === "metamask" ? "img" : "span");
  icon.className = "wallet-option-icon";
  icon.setAttribute("aria-hidden","true");
  if (wallet.key === "metamask") {
    icon.src = "/wealth-assets/metamask.png";
    icon.alt = "";
  } else {
    icon.textContent = wallet.key === "walletconnect" ? "QR" : wallet.name.slice(0,2);
  }
  const name = document.createElement("strong");
  name.textContent = wallet.name;
  const hint = document.createElement("small");
  hint.textContent = detail;
  label.append(name,hint);
  const cta = document.createElement("span");
  cta.className = "wallet-option-action";
  cta.textContent = action;
  choice.append(icon,label,cta);
  return choice;
}

function loadQrConfig() {
  qrConfig ??= fetch("/api/wealth?operation=wallet-config").then(async response => {
    if (!response.ok) throw Error("暂时无法读取 WalletConnect 配置。");
    return (await response.json()).projectId;
  }).catch(error => {
    qrConfig = undefined;
    throw error;
  });
  return qrConfig;
}

function scanWallet() {
  scanner ??= loadScanner().catch(error => {
    scanner = undefined;
    throw error;
  });
  return scanner;
}

async function loadScanner() {
  const projectId = await loadQrConfig();
  if (!projectId) throw Error("本站尚未配置 WalletConnect，扫码暂不可用。");
  const {EthereumProvider} = await import("./walletconnect-sdk.mjs");
  const provider = await EthereumProvider.init({
    projectId,
    chains:[1],
    showQrModal:true,
    metadata:{name:"GM Labs", description:"GM Labs 股票理财", url:location.origin, icons:[]},
  });
  return provider;
}

async function selectWallet(wallet) {
  const request = pending;
  if (!request || busy) return;
  busy = true;
  const remote = wallet.key === "walletconnect";
  message.textContent = remote ? "正在打开扫码窗口…" : `请在 ${wallet.name} 扩展中确认连接。`;
  let provider = wallet.provider;
  try {
    if (remote) provider = await scanWallet();
    if (request !== pending) return;
    if (remote && !provider.session) {
      request.scanning = true;
      dialog.close();
      await provider.connect();
    }
    const accounts = await provider.request({method:remote ? "eth_accounts" : "eth_requestAccounts"});
    if (request !== pending) {
      if (remote && provider.session) await provider.disconnect();
      return;
    }
    if (!validAccount(accounts)) throw Error("钱包未返回账户地址。");
    disconnected = false;
    localStorage.removeItem(disconnectedKey);
    localStorage.setItem(walletKey, wallet.key);
    adopt({...wallet, provider}, accounts);
    status.textContent = "";
    pending = undefined;
    dialog.close();
    request.resolve({wallet:provider,account:active});
  } catch (error) {
    if (request === pending) {
      request.scanning = false;
      message.textContent = error.code === 4001 ? "已取消，可重新选择钱包。" :
        error.code === -32002 ? "请打开钱包扩展处理待确认的请求。" : error.message;
      if (!dialog.open) dialog.showModal();
    }
  } finally { busy = false; }
}

async function restoreWallet() {
  if (disconnected || current || pending) return;
  const key = localStorage.getItem(walletKey) ?? "metamask";
  const wallet = key === "walletconnect"
    ? {key,name:"WalletConnect",provider:await scanWallet()} : wallets.get(key);
  if (!wallet) return;
  if (key === "walletconnect" && !wallet.provider.session) return;
  const accounts = await wallet.provider.request({method:"eth_accounts"});
  if (!current && !pending && !disconnected && validAccount(accounts)) adopt(wallet, accounts);
}
window.addEventListener("eip6963:announceProvider", event => {
  if (!event.detail?.info?.rdns) return;
  addProvider(event.detail.provider,event.detail.info);
  if (pending && !busy) renderChoices();
  restoreWallet().catch(()=>{});
});
function initialize() {
  discover();
  if (pending && !busy) renderChoices();
  restoreWallet().catch(()=>{});
}
window.addEventListener("ethereum#initialized",initialize,{once:true});
initialize();

export async function connectWallet() {
  if (active && !disconnected) {
    const wallet = current;
    const accounts = await wallet.provider.request({method:"eth_accounts"});
    if (current === wallet) {
      updateAccount(accounts);
      if (active) return {wallet:wallet.provider,account:active};
    }
  }
  if (pending) return pending.promise;
  let resolve, reject;
  const promise = new Promise((yes,no) => { resolve = yes; reject = no; });
  pending = {promise,resolve,reject};
  manage.hidden = true;
  choices.hidden = false;
  more.open = false;
  title.textContent = "连接钱包";
  message.textContent = "";
  discover();
  renderChoices();
  if (!dialog.open) dialog.showModal();
  const opened = pending;
  loadQrConfig().then(id => { qrAvailable = !!id; }, () => { qrAvailable = false; }).then(() => {
    if (pending === opened) updateQrChoice();
  });
  return promise;
}

export async function disconnectWallet() {
  const wallet = current;
  current = undefined;
  disconnected = true;
  localStorage.setItem(disconnectedKey,"1");
  updateAccount([]);
  if (dialog.open) dialog.close();
  try {
    if (wallet?.key === "walletconnect") await wallet.provider.disconnect();
    else await wallet?.provider.request({method:"wallet_revokePermissions",params:[{eth_accounts:{}}]});
  } catch { /* Local disconnect applies even when provider revocation is unsupported. */ }
}

dialog.onclose = () => {
  if (dialog.open || !pending || pending.scanning) return;
  const request = pending;
  pending = undefined;
  request.reject(Error("已取消钱包连接。"));
};
dialog.querySelector(".wallet-close").onclick = () => dialog.close();
dialog.querySelector(".wallet-disconnect").onclick = () => disconnectWallet();
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    message.textContent = "网址已复制。";
  } catch { message.textContent = location.href; }
};
button.onclick = () => {
  if (!active) { connectWallet().catch(()=>{}); return; }
  title.textContent = current.name;
  message.textContent = "";
  copy.hidden = true;
  choices.hidden = true;
  more.hidden = true;
  manage.hidden = false;
  if (!dialog.open) dialog.showModal();
};
