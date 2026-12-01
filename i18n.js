// gmlabs.ai 双语字典
// 公司 role 描述刻意不翻译（ticker 已英文 + AI 分析按钮可获英文报告）
window.I18N = {
  zh: {
    // ====== Nav ======
    'nav.brand': 'ChainGraph',
    'nav.home': '首页',
    'nav.graph': '图谱',
    'nav.market': '选股',
    'nav.wealth': '股票理财',
    'nav.kol': 'KOL 观点',
    'nav.profile': '研究笔记',
    'nav.beta': 'Beta · 早鸟内测',
    'nav.signup': '加入早鸟名单',
    'nav.lang': 'EN',  // 切换到英文

    // ====== Home Hero ======
    'home.hero.title': '全球 AI 产业链的<br>「维基百科」',
    'home.hero.sub': '11 层结构，350+ 家公司，社区共建。从 NVDA 到 HBM，从 CoWoS 到液冷快接头，一图看懂 AI 产业链全貌。',
    'home.hero.cta.graph': '🌐 进入图谱',
    'home.hero.cta.ai': '🤖 AI 一键分析',
    'home.search.ph': '股票代码 / 中文名 / 技术名词，如 MU / HBM / 液冷...',
    'home.search.btn': '搜索 →',
    'home.search.hint': '按 Enter 或点搜索按钮跳转到图谱并定位',

    // ====== Stats Cards ======
    'home.stat.companies': '已收录公司',
    'home.stat.companies.trend': '11 层 + Serenity 概念',
    'home.stat.layers': '产业链层级',
    'home.stat.layers.trend': '~75 子赛道',
    'home.stat.graded': '已评分公司',
    'home.stat.graded.trend': '六维客观评分',
    'home.stat.top': 'S/A 级标的',
    'home.stat.top.trend': 'AI 卖铲赢家',
    'home.toptags.title': '🏆 评分 S/A 级标的 · 从 250 公司中由六维客观模型甄选',

    // ====== Three Scenarios ======
    'home.scenes.h2': '三个核心场景',
    'home.scenes.lead': '从看懂产业链，到挖掘标的，到社区共建——一个工具搞定',
    'home.scene1.h3': '看清产业链',
    'home.scene1.p': '11 层从算力到机器人完整拆解，每一格都有龙头/竞争/中国国产替代标的，鼠标悬停查看详情。',
    'home.scene2.h3': 'AI 深度分析',
    'home.scene2.p': '粘贴股票代码 → 一份基于产业链位置的深度报告：SWOT、DCF、催化剂时间表、对标对手。',
    'home.scene3.h3': '共建图谱',
    'home.scene3.p': 'GitHub 式 PR 工作流：你提交新节点，社区投票，管理员合并。贡献度累积成声誉积分。',

    // ====== Pricing ======
    'home.pricing.h2': '定价',
    'home.pricing.lead': '核心收费的是 <strong style="color:#4fc3f7">AI 深度分析</strong>。图谱浏览 + 客观评分永久免费。',
    'home.price.free.name': 'FREE · 永久',
    'home.price.free.unit': '/永久',
    'home.price.free.f1': '完整产业链图谱浏览',
    'home.price.free.f2': '250+ 公司客观评分（每日刷新）',
    'home.price.free.f3': '本地自选 + 笔记（浏览器存储）',
    'home.price.free.f4': '<strong>AI 深度分析 5 次/月</strong>（共享试用额度）',
    'home.price.free.cta': '加入早鸟名单',
    'home.price.pro.badge': '主力',
    'home.price.pro.name': 'PRO · 包月',
    'home.price.pro.unit': '/月',
    'home.price.pro.f1': '所有 Free 功能',
    'home.price.pro.f2': '<strong>AI 深度分析 500 次/月</strong>',
    'home.price.pro.f3': '自选云端同步（多设备）',
    'home.price.pro.f4': '新功能优先体验权',
    'home.price.pro.f5': '<span style="color:#6b7785">早鸟期可享终身 5 折</span>',
    'home.price.pro.cta': '加入早鸟名单',
    'home.price.api.name': 'API · 按量',
    'home.price.api.unit': '起充',
    'home.price.api.f1': 'Pro 额度用完后无限叠加',
    'home.price.api.f2': '按 token 实际成本 1.5x 计费',
    'home.price.api.f3': '程序化 API 接口（待开通）',
    'home.price.api.f4': '面向量化 / 机构 / 重度用户',
    'home.price.api.cta': '加入早鸟名单',
    'home.pricing.foot': '💡 当前所有 AI 分析功能 <strong style="color:#fbbf24">早鸟期完全免费试用</strong>，正式收费需等注册系统上线',

    // ====== Footer ======
    'footer.tagline': '© 2026 ChainGraph · gmlabs.ai · 由 Claude + 社区共建',
    'footer.about': '关于',
    'footer.terms': '条款',
    'footer.privacy': '隐私',

    // ====== Profile / Notebook ======
    'profile.title': '研究笔记本',
    'profile.local': '本地模式',
    'profile.role': '你的自选 + 图谱编辑记录目前存在浏览器本地。注册系统上线后可云端同步、跨设备共享。',
    'profile.stat.watch': '我的自选',
    'profile.stat.companies': '图谱公司总数',
    'profile.stat.graded': '已评分',
    'profile.export.csv': '📥 导出自选 (CSV)',
    'profile.export.json': '📥 导出自选 (JSON)',
    'profile.import': '📤 导入自选',
    'profile.export.hint': '💡 担心丢失？随时导出备份到云盘/邮件',
    'profile.howto.title': '💡 怎么把公司加到自选？',
    'profile.howto.steps': '1. 切到「图谱」Tab<br>2. 找到目标公司（用顶部搜索框或点击层级 chip 快速跳转）<br>3. 点公司卡片右上角的 ☆ 自选 按钮<br>4. 回到这里刷新页面就能看到',
    'profile.perks.title': '🚀 早鸟权益预告',
    'profile.perks.body': '正式注册系统上线时，第一批早鸟会获得：<br>✓ 自选云端同步（跨设备）<br>✓ AI 深度分析 500 次/月免费配额<br>✓ Pro 订阅终身 5 折<br>✓ 编辑权重 ×2（贡献度积分翻倍）',
    'profile.perks.cta': '加入早鸟名单',

    // ====== Common Buttons / Misc ======
    'common.loading': '载入中...',
  },
  en: {
    // ====== Nav ======
    'nav.brand': 'ChainGraph',
    'nav.home': 'Home',
    'nav.graph': 'Graph',
    'nav.market': 'Screener',
    'nav.wealth': 'Stock Yield',
    'nav.kol': 'KOL Opinions',
    'nav.profile': 'Notebook',
    'nav.beta': 'Beta · Early Access',
    'nav.signup': 'Join Early Access',
    'nav.lang': '中',  // Switch back to Chinese

    // ====== Home Hero ======
    'home.hero.title': 'The "Wikipedia" of<br>Global AI Supply Chain',
    'home.hero.sub': '11 layers, 350+ companies, community-built. From NVDA to HBM, CoWoS to liquid cooling — see how AI taxes every link of the chain.',
    'home.hero.cta.graph': '🌐 Open Graph',
    'home.hero.cta.ai': '🤖 AI Analysis',
    'home.search.ph': 'Ticker / Name / Tech term, e.g. MU / HBM / liquid cooling...',
    'home.search.btn': 'Search →',
    'home.search.hint': 'Press Enter or click Search to jump into the graph and locate it',

    // ====== Stats Cards ======
    'home.stat.companies': 'Companies',
    'home.stat.companies.trend': '11 layers + Serenity picks',
    'home.stat.layers': 'Chain layers',
    'home.stat.layers.trend': '~75 sub-sectors',
    'home.stat.graded': 'Graded',
    'home.stat.graded.trend': '6-dim objective scoring',
    'home.stat.top': 'S/A tier picks',
    'home.stat.top.trend': 'AI shovel winners',
    'home.toptags.title': '🏆 S/A graded picks · auto-curated from 250 companies by our 6-dim model',

    // ====== Three Scenarios ======
    'home.scenes.h2': 'Three Core Use Cases',
    'home.scenes.lead': 'From mapping the chain, to finding picks, to community contribution — one tool does it all.',
    'home.scene1.h3': 'See the Whole Chain',
    'home.scene1.p': '11 layers from compute to robotics, fully decomposed. Each cell has leaders / challengers / China substitutes. Hover for details.',
    'home.scene2.h3': 'AI Deep Analysis',
    'home.scene2.p': 'Paste a ticker → get a structured report based on its supply-chain position: SWOT, DCF, catalyst calendar, peer benchmarks.',
    'home.scene3.h3': 'Build Together',
    'home.scene3.p': 'GitHub-style PR workflow: you submit new nodes, community votes, admin merges. Contributions accumulate as reputation points.',

    // ====== Pricing ======
    'home.pricing.h2': 'Pricing',
    'home.pricing.lead': 'We charge for <strong style="color:#4fc3f7">AI deep analysis</strong>. Graph browsing + objective grading are free forever.',
    'home.price.free.name': 'FREE · Forever',
    'home.price.free.unit': '/forever',
    'home.price.free.f1': 'Full supply-chain graph browsing',
    'home.price.free.f2': '250+ companies graded (daily refresh)',
    'home.price.free.f3': 'Local watchlist + notes (browser storage)',
    'home.price.free.f4': '<strong>AI deep analysis 5/month</strong> (shared trial quota)',
    'home.price.free.cta': 'Join Early Access',
    'home.price.pro.badge': 'Most popular',
    'home.price.pro.name': 'PRO · Monthly',
    'home.price.pro.unit': '/month',
    'home.price.pro.f1': 'Everything in Free',
    'home.price.pro.f2': '<strong>AI deep analysis 500/month</strong>',
    'home.price.pro.f3': 'Cloud-synced watchlist (multi-device)',
    'home.price.pro.f4': 'Early access to new features',
    'home.price.pro.f5': '<span style="color:#6b7785">Early-bird: lifetime 50% off</span>',
    'home.price.pro.cta': 'Join Early Access',
    'home.price.api.name': 'API · Usage',
    'home.price.api.unit': 'min top-up',
    'home.price.api.f1': 'Unlimited beyond Pro quota',
    'home.price.api.f2': 'Priced at 1.5× actual token cost',
    'home.price.api.f3': 'Programmatic API endpoint (coming)',
    'home.price.api.f4': 'For quants / institutions / heavy users',
    'home.price.api.cta': 'Join Early Access',
    'home.pricing.foot': '💡 All AI analysis is <strong style="color:#fbbf24">100% free during Early Access</strong>. Paid tiers launch with the account system.',

    // ====== Footer ======
    'footer.tagline': '© 2026 ChainGraph · gmlabs.ai · Built by Claude + community',
    'footer.about': 'About',
    'footer.terms': 'Terms',
    'footer.privacy': 'Privacy',

    // ====== Profile / Notebook ======
    'profile.title': 'Research Notebook',
    'profile.local': 'Local mode',
    'profile.role': 'Your watchlist + edits live in your browser for now. Cloud sync and cross-device sharing come with the account system.',
    'profile.stat.watch': 'My watchlist',
    'profile.stat.companies': 'Total in graph',
    'profile.stat.graded': 'Graded',
    'profile.export.csv': '📥 Export (CSV)',
    'profile.export.json': '📥 Export (JSON)',
    'profile.import': '📤 Import',
    'profile.export.hint': '💡 Worried about losing data? Export anytime to cloud drive / email.',
    'profile.howto.title': '💡 How to add a company to your watchlist?',
    'profile.howto.steps': '1. Switch to the Graph tab<br>2. Find the target company (use the top search box or click a layer chip)<br>3. Click the ☆ star button at top-right of the company card<br>4. Come back here and refresh',
    'profile.perks.title': '🚀 Early-bird perks',
    'profile.perks.body': 'When the account system launches, the first wave of early-bird users gets:<br>✓ Cloud-synced watchlist (cross-device)<br>✓ 500 free AI analyses / month<br>✓ Lifetime 50% off Pro subscription<br>✓ 2× edit weight (reputation points doubled)',
    'profile.perks.cta': 'Join Early Access',

    // ====== Common Buttons / Misc ======
    'common.loading': 'Loading...',
  },
};

// 当前语言（持久化）
window.CURRENT_LANG = localStorage.getItem('lang') || 'zh';

window.t = function(key) {
  return (window.I18N[window.CURRENT_LANG] && window.I18N[window.CURRENT_LANG][key])
      || window.I18N.zh[key]
      || key;
};

window.applyI18n = function() {
  document.documentElement.lang = window.CURRENT_LANG === 'zh' ? 'zh-CN' : 'en';
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    const attr = el.getAttribute('data-i18n-attr');  // 可选：'placeholder', 'title' 等
    if (attr) el.setAttribute(attr, window.t(key));
    else el.innerHTML = window.t(key);
  });
};

window.setLang = function(lang) {
  window.CURRENT_LANG = lang;
  localStorage.setItem('lang', lang);
  window.applyI18n();
  // 触发动态内容重渲染
  if (typeof renderHomeStats === 'function') renderHomeStats();
  if (typeof renderProfile === 'function') renderProfile();
};
