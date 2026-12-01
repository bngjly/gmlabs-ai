import { stockPools, rangeApr, cachedRange } from "../lib/wealth/stock-research.mjs";
import { readV3 } from "../lib/wealth/v3.mjs";
import { prepareLp } from "../lib/wealth/lp-wallet.mjs";
import { publishedRanking } from "../lib/wealth/published.mjs";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({error:"仅支持 GET"});
  const q = new URL(req.url, "https://www.gmlabs.ai").searchParams;
  try {
    switch (q.get("operation")) {
      case "wallet-config": {
        const projectId = process.env.WALLETCONNECT_PROJECT_ID?.trim();
        return res.json({projectId:/^[\da-f]{32}$/i.test(projectId ?? "") ? projectId : null});
      }
      case "stock-pools":
        return res.json(await stockPools((q.get("q") ?? "").slice(0,60)));
      case "wealth-ranking":
      case "crypto-ranking": {
        const {ranked,total,savedAt} = await publishedRanking(q.get("operation") === "crypto-ranking" ? "crypto" : "stock");
        return res.json({snapshot:{ranked,total,savedAt}});
      }
      case "range-cache":
      case "crypto-range": {
        const id = q.get("id")?.toLowerCase() ?? "";
        if (!/^0x[\da-f]{40}$/.test(id)) return res.json({snapshot:null});
        const kind = q.get("operation") === "crypto-range" ? "crypto" : "stock";
        const local = kind === "stock" ? await cachedRange(id) : null;
        return res.json({snapshot:local ?? (await publishedRanking(kind)).ranges?.[id] ?? null});
      }
      case "range-apr":
        return res.json(await rangeApr(q.get("id"), Number(q.get("lower")), Number(q.get("upper")), Number(q.get("capital") ?? 10000)));
      case "v3":
        return res.json(await readV3(q.get("address") ?? "", q.get("network") ?? "ethereum"));
      case "prepare-lp":
        return res.json(await prepareLp(q));
      default:
        return res.status(404).json({error:"未知操作"});
    }
  } catch (error) {
    console.warn("[wealth]", error.shortMessage ?? error.code ?? error.message);
    const message = /^([\p{Script=Han}]|Ethereum 池状态|GeckoTerminal 行情|Ondo 股票代币清单)/u.test(error.message)
      ? error.message : "暂时无法读取数据，请稍后重试。";
    return res.status(502).json({error:message});
  }
}
