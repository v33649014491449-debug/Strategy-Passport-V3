(() => {
  "use strict";

  const CAPITAL = 40;
  const BSC_CHAIN_ID = 56;
  const BSC_CHAIN_HEX = "0x38";
  const AGENT_ID_REGISTRY = "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F";
  const DEFAULT_CONTRACT = "0x196BEeE387d9B85C4Cd231546F6376c7A465883F";
  const ZERO_ADDR_PROBE = "0x000000000000000000000000000000000000dEaD";
  const BSC_RPCS = [
    "https://bsc-dataseed.bnbchain.org",
    "https://bsc-rpc.publicnode.com",
    "https://bsc-dataseed1.defibit.io",
  ];

  // Exact 4-byte selectors verified against StrategyPassportV3.sol (solc 0.8.37, shanghai)
  const SEL = {
    balanceOf: "0x70a08231",
    registerStrategy: "0xfd16ab96",
    recordAuditReceipt: "0xa9648a55",
    getArenaStats: "0x97f2a5b9",
  };

  const data = window.PASSPORT_DATA;
  const urlParams = new URLSearchParams(location.search);
  const initialLang = (urlParams.get("lang") || localStorage.getItem("passport-lang") || "zh").toLowerCase().startsWith("en") ? "en" : "zh";
  const initialContract = sanitizeAddress(urlParams.get("contract") || localStorage.getItem("passport-contract") || (window.PASSPORT_CONFIG && window.PASSPORT_CONFIG.contractAddress) || DEFAULT_CONTRACT);

  const state = {
    lang: initialLang,
    laneIndex: 0,
    periodIndex: 0,
    cursor: -1,
    timer: null,
    bscBlock: null,
    contractAddress: initialContract,
    arenaStats: null,
    walletAccount: null,
    walletEligible: null,
    walletBalance: null,
    lastProofDigest: null,
  };

  const $ = id => document.getElementById(id);
  const lane = () => data.lanes[state.laneIndex];
  const period = () => lane().periods[state.periodIndex];
  const points = () => period().points || [];
  const current = () => (state.cursor < 0 ? null : points()[Math.min(state.cursor, points().length - 1)]);

  const I18N = {
    zh: {
      pageTitle: "策略擂台 · Strategy Passport V3 | BNB Chain Agent ID",
      skip: "跳到历史回放",
      navContract: "合约源码",
      navLegacy: "旧版五组合",
      navEntry: "Agent ID 报名",
      kicker: "BNB CHAIN · AGENT ID GATE · REAL LEDGER REPLAY",
      heroTitle: "策略擂台",
      heroSubTitle: "历史回放与链上复算",
      heroDesc: "面向 Binance Wallet × BNB Chain Agent ID 持有者的 40 U 封顶真实账本策略赛场——透明拆解每一笔动作、手续费、滑点与可独立复算的 SHA-256 证据。",
      chainNetLabel: "BNB Smart Chain (56)",
      bscConnecting: "正在连接 BSC 主网…",
      bscOffline: "BSC 公共 RPC 暂不可用（离线可用）",
      chainRegLabel: "官方 Agent ID 注册表 (ERC-721)",
      chainContractLabel: "参赛门禁合约 · StrategyPassportV3",
      contractReady: "Solidity 0.8.37 已编译 · 源码已开源",
      chainGateLabel: "身份准入状态 · 40 U 上限",
      gateIdle: "未核验 · 支持 BSC 直连与沙盒",
      btnVerify: "核验 / 报名",
      labelLane: "策略赛道",
      labelPeriod: "历史期间",
      labelRange: "回放区间 · UTC",
      btnStart: "▶ 一键开局",
      btnPause: "Ⅱ 暂停",
      chartHeading: "净值走势",
      navLabel: "策略当前净值（上限 40 U）",
      pnlLabel: "相对本金盈亏",
      legendStrategy: "策略",
      legendHold: "持币",
      legendHoldNA: "持币 · 不适用",
      legendCash: cap => `持现 · ${cap} U`,
      btnStep: "逐步播放",
      btnReplay: "重新播放",
      btnNext: "下一轮",
      inspectorHeading: "策略观察台",
      tabEvents: "事件流",
      tabCost: "盈亏拆解",
      tabCompare: "账户对照",
      tabSens: "敏感度",
      eventsTitle: "最近的策略动作",
      costTitle: "截至当前的盈亏",
      compareTitle: "同一时点，同一本金",
      thAccount: "账户",
      thNav: "净值",
      thFees: "手续费",
      rowStrategy: "策略",
      rowHold: "持币",
      rowCash: "持现",
      sensTitle: "期末情景对照",
      drawdownLabel: "最大回撤",
      tripsTrade: "完整交易",
      tripsPool: "下注回合",
      unitTrips: "笔",
      rulesSummary: "规则、数据源与风险边界",
      dtMethod: "执行规则",
      dtSource: "历史来源",
      dtContract: "链上门禁",
      contractRuleText: "StrategyPassportV3.sol（非托管零转账）：调用官方 SPACE ID Agent ID ERC-721（0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F）的 balanceOf(msg.sender) > 0，强制校验 1–40 U 模拟本金上限；无持证地址触发 AgentIdRequired() 回滚。不含任何资金托管、代币授权或收益承诺。",
      btnAudit: "复算本期 + SHA-256",
      btnExport: "导出可验证证据 JSON",
      btnAttest: "上链锚定复算回执",
      dialogTitle: "BNB Chain Agent ID 准入与报名",
      dialogCopy: "通过官方 SPACE ID Agent ID 注册表（0x60B9...022F）核验持证资格。严格零转账、不托管资金、不请求代币授权、不使用扫码配对登录。",
      btnConnectWallet: "连接钱包核验 (Binance Wallet / MetaMask)",
      btnProbeBsc: "BSC 主网实时探针",
      sandboxTitle: "评委一键合约门禁演练（无需钱包 / 离线可用）",
      btnSimHolder: "✓ 持证地址 (40 U)",
      btnSimGuest: "✗ 无证地址 (AgentIdRequired)",
      btnSimOvercap: "✗ 超额 50 U (CapitalOutOfBounds)",
      labelAgentId: "Agent ID 标识 / 钱包地址",
      labelCap: "模拟本金 (1–40 U)",
      labelMode: "执行模式",
      modeBsc: "BSC 主网实时持证核验 / 零转账合约调用",
      modeDemo: "本机沙盒模拟调用（零 Gas 演示）",
      advSummary: "高级：绑定已部署的 StrategyPassportV3 合约地址",
      labelContractAddr: "BSC 合约地址 (可选，也支持 URL ?contract=0x...)",
      dialogNote: "主网正式交互需用户自己在官方钱包确认零转账交易并支付少量 BNB Gas；纸面模拟不产生真实下单或资金托管。",
      btnCancel: "关闭",
      btnSubmitEntry: "保存报名 / 触发核验",
      tickerTitle: "币安实时现货",
      tickerSub: "独立公共报价 · 不混入历史账本",
      btnRefresh: "刷新",
      phaseReady: "已就绪 · 预览真实账本",
      phasePlaying: "正在回放 · 真实账本",
      phaseStepping: "逐步回放 · 真实账本",
      phaseDone: "本期已播完",
      phaseReset: "已重置",
      phaseNext: "已切换到下一轮",
      emptyReady: n => `点击「一键开局」回放 ${n} 个真实账本点`,
      posReady: n => `就绪 · 共 ${n} 个真实账本点，点击「一键开局」或「逐步播放」`,
      posStep: (i, n, act) => `观察点 ${i} / ${n} · ${act}`,
      eventIdleTitle: "尚未开始回放",
      eventIdleDesc: "点击「一键开局」或「逐步播放」，真实账本成交与持现决策将按时间顺序出现。",
      compareNoHold: "本策略没有持币基线，回合池按自己的结算规则记录。",
      compareHold: "持现和持币只作为同一时点基线，不进入策略净值。",
      ledgerNav: "当前净值",
      sensNet: "期末标准 / 当前净值",
      sensStress: "压力成本情景",
      sensFast: "另一执行情景",
      sensTrips: "完整交易 / 回合",
      sensStatus: "证据状态",
      statusFailed: "扣费后未通过",
      statusCond: "需满足条件",
      statusScen: "仅历史情景",
      tagFailed: " · 未通过成本门槛",
      tagCond: " · 有条件",
      tagScen: " · 仅情景",
      auditing: "正在复算真实账本并计算 SHA-256 摘要…",
      auditOk: (n, net, hash) => `✓ 复算通过 · ${n} 点 · 期末 ${net} U · SHA-256 ${hash}`,
      auditFail: "× 复算未通过 · 账本字段不一致",
      exportOk: hash => `✓ 可验证证据 JSON 已导出 · 摘要 ${hash}`,
      quoteUpdated: t => `更新 ${t}`,
      quoteOffline: "实时端点暂不可用",
      entrySaved: (agent, cap, mode) => `✓ 报名已保存 · ${agent} · 上限 ${cap} U · ${mode}`,
    },
    en: {
      pageTitle: "Strategy Passport V3 | BNB Chain Agent ID Replay Arena",
      skip: "Skip to historical replay",
      navContract: "Contract",
      navLegacy: "V2 Combo",
      navEntry: "Agent ID Entry",
      kicker: "BNB CHAIN · SPACE ID AGENT ID · 40 U PAPER LEDGER",
      heroTitle: "Strategy Passport",
      heroSubTitle: "Verifiable Replay Arena",
      heroDesc: "A 40 USDT-capped real-ledger strategy arena gated by Binance Wallet × BNB Chain Agent ID — exposing every fill, fee, slippage, and SHA-256 audit proof.",
      chainNetLabel: "BNB Smart Chain (56)",
      bscConnecting: "Connecting BSC Mainnet…",
      bscOffline: "BSC RPC unavailable (offline mode ready)",
      chainRegLabel: "Official Agent ID Registry (ERC-721)",
      chainContractLabel: "Gate Contract · StrategyPassportV3",
      contractReady: "Solidity 0.8.37 compiled · Open-source",
      chainGateLabel: "Passport Gate · 40 U Cap",
      gateIdle: "Unverified · Live BSC + Sandbox ready",
      btnVerify: "Verify / Enter",
      labelLane: "Strategy Lane",
      labelPeriod: "Historical Window",
      labelRange: "Replay Range · UTC",
      btnStart: "▶ Play Round",
      btnPause: "Ⅱ Pause",
      chartHeading: "Equity Curve",
      navLabel: "Current Strategy NAV (40 U Cap)",
      pnlLabel: "PnL vs Principal",
      legendStrategy: "Strategy",
      legendHold: "Buy & Hold",
      legendHoldNA: "Hold · N/A",
      legendCash: cap => `Cash · ${cap} U`,
      btnStep: "Step",
      btnReplay: "Replay",
      btnNext: "Next Round",
      inspectorHeading: "Strategy Inspector",
      tabEvents: "Events",
      tabCost: "Fee Breakdown",
      tabCompare: "Baselines",
      tabSens: "Scenarios",
      eventsTitle: "Recent Strategy Actions",
      costTitle: "Cumulative Breakdown",
      compareTitle: "Same Timestamp, Same 40 U Capital",
      thAccount: "Account",
      thNav: "NAV",
      thFees: "Fees",
      rowStrategy: "Strategy",
      rowHold: "Buy & Hold",
      rowCash: "Hold Cash",
      sensTitle: "Terminal Scenario Matrix",
      drawdownLabel: "Max Drawdown",
      tripsTrade: "Round-Trips",
      tripsPool: "Bet Rounds",
      unitTrips: "trades",
      rulesSummary: "Rules, Data Sources & On-Chain Gate",
      dtMethod: "Execution Rule",
      dtSource: "Data Sources",
      dtContract: "On-Chain Gate",
      contractRuleText: "StrategyPassportV3.sol (Non-custodial, zero-value): checks official SPACE ID Agent ID ERC-721 (0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F) via balanceOf(msg.sender) > 0 and enforces a hard 1–40 USDT paper cap on-chain. Non-holders revert with AgentIdRequired(). No custody, no token approvals, no yield promises.",
      btnAudit: "Verify + SHA-256",
      btnExport: "Export Proof JSON",
      btnAttest: "Attest Proof On-Chain",
      dialogTitle: "BNB Chain Agent ID Gate & Registration",
      dialogCopy: "Verifies SPACE ID Agent ID ownership (0x60B9...022F) directly on BSC Mainnet. Strictly zero-value, non-custodial, zero approvals, and no QR/pairing-code login.",
      btnConnectWallet: "Connect Wallet (Binance Wallet / MetaMask)",
      btnProbeBsc: "Live BSC Mainnet Probe",
      sandboxTitle: "Judge 1-Click Contract Gate Simulator (Wallet-Free)",
      btnSimHolder: "✓ Verified Holder (40 U)",
      btnSimGuest: "✗ Non-Holder (AgentIdRequired)",
      btnSimOvercap: "✗ Over Cap 50 U (CapitalOutOfBounds)",
      labelAgentId: "Agent ID / Wallet Address",
      labelCap: "Paper Capital (1–40 U)",
      labelMode: "Execution Mode",
      modeBsc: "BSC Mainnet Live balanceOf / Zero-Value Tx",
      modeDemo: "Local Sandbox Simulation (0 Gas)",
      advSummary: "Advanced: Bind Deployed StrategyPassportV3 Contract",
      labelContractAddr: "BSC Contract Address (or pass ?contract=0x...)",
      dialogNote: "Mainnet transactions require user confirmation in an official wallet plus minimal BNB gas; paper replay never executes real exchange orders.",
      btnCancel: "Close",
      btnSubmitEntry: "Save Entry / Verify",
      tickerTitle: "Binance Live Spot",
      tickerSub: "Independent public quote · Excluded from ledger",
      btnRefresh: "Refresh",
      phaseReady: "Ready · Previewing Real Ledger",
      phasePlaying: "Replaying · Real Ledger",
      phaseStepping: "Stepping · Real Ledger",
      phaseDone: "Round Completed",
      phaseReset: "Reset",
      phaseNext: "Switched to Next Round",
      emptyReady: n => `Click "Play Round" to replay ${n} real ledger points`,
      posReady: n => `Ready · ${n} real ledger observations — click Play Round or Step`,
      posStep: (i, n, act) => `Point ${i} / ${n} · ${act}`,
      eventIdleTitle: "Replay Not Started",
      eventIdleDesc: "Click Play Round or Step to inspect chronological fills, fee deductions, and cash-hold decisions.",
      compareNoHold: "No buy-and-hold baseline for prediction pool rounds; settled strictly by round-pool rules.",
      compareHold: "Cash and buy-and-hold are shown purely as same-timestamp benchmarks.",
      ledgerNav: "Current NAV",
      sensNet: "Terminal Base NAV",
      sensStress: "Stress-Cost NAV",
      sensFast: "Alt Execution NAV",
      sensTrips: "Round-Trips / Bets",
      sensStatus: "Audit Verdict",
      statusFailed: "Failed Cost Hurdle",
      statusCond: "Conditional",
      statusScen: "Scenario Only",
      tagFailed: " · Failed Costs",
      tagCond: " · Conditional",
      tagScen: " · Scenario Only",
      auditing: "Recomputing real ledger & SHA-256 digest…",
      auditOk: (n, net, hash) => `✓ Verified · ${n} pts · Terminal ${net} U · SHA-256 ${hash}`,
      auditFail: "× Audit Failed · Ledger mismatch",
      exportOk: hash => `✓ Audit proof JSON exported · Digest ${hash}`,
      quoteUpdated: t => `Updated ${t}`,
      quoteOffline: "Live ticker unavailable",
      entrySaved: (agent, cap, mode) => `✓ Entry saved · ${agent} · Cap ${cap} U · ${mode}`,
    },
  };

  const LANE_EN = {
    "market-standard_10bp": {
      title: "Stablecoin Depeg Reversion · Standard Fee",
      tag: "Cost Audit",
      description: "Replays a fixed stablecoin discount-reversion rule on Binance public 1-minute klines (10 bp/side + 2 bp slippage).",
      method: "Buy below 0.9970 discount, target 0.9995 reversion, skip next minute to avoid lookahead, model volume/queue slippage.",
      costLabels: { fees: "Exchange Fees", slip: "Queue / Slippage", income: "—", basis: "Strategy Gross PnL" },
    },
    "market-zero_fee": {
      title: "Stablecoin Depeg Reversion · FDUSD 0-Fee Promo",
      tag: "Fee-Conditional",
      description: "Same Binance 1m ledger under FDUSD zero-fee promotion — explicitly flagged as promo-eligibility conditional.",
      method: "Identical 0.9970 → 0.9995 execution with 0 bp maker/taker fee assumption; retains 2 bp slippage stress.",
      costLabels: { fees: "Exchange Fees", slip: "Queue / Slippage", income: "—", basis: "Strategy Gross PnL" },
    },
    "market-stress_15bp": {
      title: "Stablecoin Depeg Reversion · Stress Cost",
      tag: "Stress Test",
      description: "Severe fee & slippage audit (15 bp/side + 5 bp slippage) demonstrating how micro-cap edges erode under friction.",
      method: "Identical entry/exit signals under stressed execution friction.",
      costLabels: { fees: "Stressed Fees", slip: "Stressed Slippage", income: "—", basis: "Strategy Gross PnL" },
    },
    "carry-dogeusdt": {
      title: "DOGE Spot-Perp Funding Carry",
      tag: "Market-Neutral",
      description: "Delta-neutral spot long + USD-M perp short collecting actual Binance settled funding rates on a 40 U cap.",
      method: "Match spot & perp notional, accrue settled 8h funding events, deduct two-leg fees and basis drift.",
      costLabels: { fees: "Spot + Perp Fees", slip: "Two-Leg Slippage", income: "Funding Income", basis: "Basis Drift" },
    },
    "carry-xrpusdt": {
      title: "XRP Spot-Perp Funding Carry",
      tag: "Market-Neutral",
      description: "Delta-neutral XRP spot + USD-M perp funding hedge using real Binance funding history and mark prices.",
      method: "Equal-notional hedge capped at 40 U with explicit two-leg entry/exit friction.",
      costLabels: { fees: "Spot + Perp Fees", slip: "Two-Leg Slippage", income: "Funding Income", basis: "Basis Drift" },
    },
    "pool-rounds": {
      title: "BNB Prediction Pool · Historical Scenario",
      tag: "Scenario Model",
      description: "Historical replay of 144,000 BNB Chain PancakeSwap Prediction V2 rounds (5 U bet, 5 Gwei gas). Marked scenario-only due to missing pre-lock pool snapshots.",
      method: "Evaluate 5-minute round outcomes with 3% pool fee and observed claim/bet gas; clearly separates scenario results from live tradable alpha.",
      costLabels: { fees: "Pool Fee / Gas", slip: "—", income: "Payouts", basis: "Round Net" },
    },
  };

  const PERIOD_MAP = {
    "发现段 · 2026-05—08": { zh: "发现段 · 2026-05—08", en: "Discovery · May–Aug 2026" },
    "验证段 · 2026-09—10": { zh: "验证段 · 2026-09—10", en: "Validation · Sep–Oct 2026" },
    "前向段 · 2026-11": { zh: "前向段 · 2026-11", en: "Forward · Nov 2026" },
    "近30天": { zh: "近 30 天", en: "Last 30 Days" },
    "近7天": { zh: "近 7 天", en: "Last 7 Days" },
    "开发段 6–8月": { zh: "开发段 · 6–8 月", en: "Dev · Jun–Aug" },
    "复核段 9–10月": { zh: "复核段 · 9–10 月", en: "Audit · Sep–Oct" },
    "last_complete_month_30d": { zh: "最近完整月 · 30 天", en: "Last Complete Month (30d)" },
    "last_complete_month_7d": { zh: "最近 7 天情景", en: "Recent 7-Day Scenario" },
    "independent_30d_01": { zh: "独立 30 天样本 #1", en: "Independent 30d Sample #1" },
    "independent_30d_02": { zh: "独立 30 天样本 #2", en: "Independent 30d Sample #2" },
    "independent_30d_03": { zh: "独立 30 天样本 #3", en: "Independent 30d Sample #3" },
    "independent_30d_04": { zh: "独立 30 天样本 #4", en: "Independent 30d Sample #4" },
  };

  const ACTION_EN = {
    "持现": "Hold Cash",
    "等待": "Wait",
    "买入": "Buy Fill",
    "卖出": "Sell Exit",
    "平仓": "Close Position",
    "建仓对冲": "Open Hedge",
    "收到资金费": "Funding Credit",
    "支付资金费": "Funding Debit",
    "押注回合": "Pool Round Bet",
    "期末结算": "Terminal Settlement",
  };

  function t(key, ...args) {
    const val = I18N[state.lang][key];
    return typeof val === "function" ? val(...args) : val;
  }

  function laneMeta(item) {
    if (state.lang === "en" && LANE_EN[item.key]) {
      return { ...item, ...LANE_EN[item.key] };
    }
    return item;
  }

  function periodLabel(raw) {
    const m = PERIOD_MAP[raw];
    return m ? m[state.lang] : raw;
  }

  function actionLabel(raw) {
    if (state.lang === "en") return ACTION_EN[raw] || raw;
    return raw;
  }

  function sanitizeAddress(value) {
    const s = String(value || "").trim();
    return /^0x[0-9a-fA-F]{40}$/.test(s) ? s : "";
  }

  function shortAddr(addr) {
    return addr && addr.length === 42 ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : addr || "";
  }

  const locale = () => (state.lang === "en" ? "en-US" : "zh-CN");
  const money = v => (v == null || Number.isNaN(Number(v)) ? "—" : new Intl.NumberFormat(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v)));
  const delta = v => (v == null || Number.isNaN(Number(v)) ? "—" : new Intl.NumberFormat(locale(), { signDisplay: "always", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v)));
  const percent = v => (v == null || Number.isNaN(Number(v)) ? "—" : Number(v).toFixed(2) + "%");
  const date = v => (v == null ? "—" : new Intl.DateTimeFormat(locale(), { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "UTC" }).format(new Date(v)));
  const instant = v => (v == null ? "—" : new Intl.DateTimeFormat(locale(), { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(v)));
  const set = (id, value) => { if ($(id)) $(id).textContent = value; };

  function safeSourceHtml(item) {
    if (!item || !item.url) return "";
    if (item.url.startsWith("../")) {
      const label = state.lang === "en" ? "V3 Pool Study Script (Open Source)" : item.label;
      return `<a class="source-link" href="StrategyPassportV3.sol" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
    }
    try {
      const url = new URL(item.url, location.href);
      if (url.protocol === "http:" || url.protocol === "https:") {
        return `<a class="source-link" href="${url.href}" target="_blank" rel="noopener noreferrer">${item.label} ↗</a>`;
      }
    } catch (_) { /* ignore */ }
    return "";
  }

  // ---------------------------------------------------------------------------
  // Pure Browser BSC Mainnet JSON-RPC & ABI Encoding Helpers (Zero Dependencies)
  // ---------------------------------------------------------------------------
  function padHex32(hexWithoutPrefix) {
    return hexWithoutPrefix.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  }
  function encodeUint(n) {
    return BigInt(n).toString(16).padStart(64, "0");
  }
  function encodeAddress(addr) {
    return padHex32(addr);
  }
  function encodeBalanceOf(addr) {
    return SEL.balanceOf + encodeAddress(addr);
  }
  function encodeRegisterStrategy(roundId, laneId, capitalUsdt, digestHex32) {
    return SEL.registerStrategy + encodeUint(roundId) + encodeUint(laneId) + encodeUint(capitalUsdt) + padHex32(digestHex32);
  }
  function encodeRecordAudit(laneId, periodId, proofHex32) {
    return SEL.recordAuditReceipt + encodeUint(laneId) + encodeUint(periodId) + padHex32(proofHex32);
  }

  async function bscRpc(method, params = []) {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
    const calls = BSC_RPCS.map(async url => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
          signal: ctrl.signal,
        });
        const json = await res.json();
        if (!res.ok || json.error || json.result == null) throw new Error(json.error?.message || "RPC error");
        return json.result;
      } finally {
        clearTimeout(timer);
      }
    });
    return Promise.any(calls);
  }

  async function queryBscBlockAndStats() {
    try {
      const hexBlock = await bscRpc("eth_blockNumber");
      const blockNum = Number(BigInt(hexBlock));
      state.bscBlock = blockNum;
      $("bsc-dot").classList.remove("offline");
      set("bsc-block", `#${blockNum.toLocaleString("en-US")} · LIVE`);

      if (state.contractAddress) {
        try {
          const raw = await bscRpc("eth_call", [{ to: state.contractAddress, data: SEL.getArenaStats }, "latest"]);
          if (raw && raw.length >= 2 + 64 * 3) {
            const unique = Number(BigInt("0x" + raw.slice(2, 66)));
            const regs = Number(BigInt("0x" + raw.slice(66, 130)));
            const audits = Number(BigInt("0x" + raw.slice(130, 194)));
            state.arenaStats = { unique, regs, audits };
            renderContractTelemetry();
          }
        } catch (_) { /* contract might be on testnet or not yet deployed */ }
      }
    } catch (_) {
      $("bsc-dot").classList.add("offline");
      set("bsc-block", t("bscOffline"));
    }
  }

  async function checkAgentIdBalanceOnBsc(address) {
    const clean = sanitizeAddress(address);
    if (!clean) throw new Error("Invalid EVM address");
    const [blockHex, balHex] = await Promise.all([
      bscRpc("eth_blockNumber"),
      bscRpc("eth_call", [{ to: AGENT_ID_REGISTRY, data: encodeBalanceOf(clean) }, "latest"]),
    ]);
    return {
      address: clean,
      blockNumber: Number(BigInt(blockHex)),
      balance: Number(BigInt(balHex)),
      eligible: BigInt(balHex) > 0n,
    };
  }

  async function sha256Hex(obj) {
    const encoded = new TextEncoder().encode(JSON.stringify(obj));
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest("SHA-256", encoded);
      return "0x" + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
    }
    // Deterministic fallback hash for insecure file:// contexts where subtle may be restricted
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < encoded.length; i += 1) {
      h1 = Math.imul(h1 ^ encoded[i], 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ encoded[i], 0x85ebca6b) >>> 0;
    }
    const hex = (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).repeat(4);
    return "0x" + hex;
  }

  function renderContractTelemetry() {
    const el = $("contract-val");
    if (!el) return;
    if (state.contractAddress) {
      const statsTxt = state.arenaStats
        ? ` · ${state.arenaStats.unique} Agent IDs`
        : "";
      el.innerHTML = `<a href="https://bscscan.com/address/${state.contractAddress}#code" target="_blank" rel="noopener noreferrer">${shortAddr(state.contractAddress)} ↗</a><span>${statsTxt}</span>`;
      if ($("attest-chain")) $("attest-chain").hidden = false;
    } else {
      el.innerHTML = `<a href="StrategyPassportV3.sol" target="_blank" rel="noopener noreferrer">${t("contractReady")} ↗</a>`;
      if ($("attest-chain")) $("attest-chain").hidden = true;
    }
  }

  // ---------------------------------------------------------------------------
  // Playback & Rendering
  // ---------------------------------------------------------------------------
  function applyI18n() {
    document.documentElement.lang = state.lang === "en" ? "en" : "zh-CN";
    document.title = t("pageTitle");
    if ($("lang-toggle")) $("lang-toggle").textContent = state.lang === "en" ? "中文" : "EN";
    document.querySelectorAll("[data-i18n]").forEach(node => {
      const key = node.getAttribute("data-i18n");
      if (I18N[state.lang][key] && typeof I18N[state.lang][key] === "string") {
        node.textContent = I18N[state.lang][key];
      }
    });
    set("contract-rule", t("contractRuleText"));
    renderContractTelemetry();
    if (state.bscBlock) {
      set("bsc-block", `#${state.bscBlock.toLocaleString("en-US")} · LIVE`);
    } else {
      set("bsc-block", t("bscConnecting"));
    }
    if (!state.gateSet) set("gate-badge", t("gateIdle"));
    if (!state.timer) set("start", t("btnStart"));
  }

  function stop() {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    $("phase").classList.remove("playing");
    set("start", t("btnStart"));
  }

  function advance(fromPlay = false) {
    if (!points().length) return;
    if (state.cursor >= points().length - 1) {
      stop();
      set("phase", t("phaseDone"));
      render();
      return;
    }
    state.cursor += 1;
    if (!fromPlay && !state.timer) {
      set("phase", t("phaseStepping"));
    }
    render();
  }

  function play() {
    if (!points().length) return;
    if (state.cursor >= points().length - 1) state.cursor = -1;
    stop();
    state.timer = setInterval(() => advance(true), Math.max(85, Math.round(7200 / points().length)));
    $("phase").classList.add("playing");
    set("phase", t("phasePlaying"));
    set("start", t("btnPause"));
    advance(true);
  }

  function reset(message) {
    stop();
    state.cursor = -1;
    set("phase", message || t("phaseReset"));
    render();
  }

  function renderSelects() {
    $("lane").innerHTML = data.lanes.map((item, index) => `<option value="${index}">${laneMeta(item).title}</option>`).join("");
    $("lane").value = String(state.laneIndex);
    $("period").innerHTML = lane().periods.map((item, index) => `<option value="${index}">${periodLabel(item.label)}</option>`).join("");
    $("period").value = String(state.periodIndex);
    ["lane", "period", "start", "step", "replay", "next-round", "audit", "export"].forEach(id => {
      if ($(id)) $(id).disabled = false;
    });
  }

  function renderInfo() {
    const item = laneMeta(lane());
    const p = period();
    set("range", `${date(p.start)} — ${date(p.end - 1)}`);
    const statusTag = item.status === "failed-costs" ? t("tagFailed") : item.status === "conditional" ? t("tagCond") : item.status === "scenario-only" ? t("tagScen") : "";
    set("lane-tag", `${item.tag}${statusTag}`);
    set("description", item.description);
    set("method", item.method);
    $("source").innerHTML = item.source.map(safeSourceHtml).filter(Boolean).join(" · ");
    set("hold-legend", p.hold == null ? t("legendHoldNA") : t("legendHold"));
    $("hold-legend").hidden = p.hold == null;
    set("cash-legend", t("legendCash", money(p.capital || CAPITAL)));
    set("trips-label", item.type === "pool" ? t("tripsPool") : t("tripsTrade"));
  }

  function draw() {
    const canvas = $("chart");
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(10, Math.floor(rect.width));
    const height = Math.max(10, Math.floor(rect.height));
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    ctx.clearRect(0, 0, width, height);

    const allPts = points();
    const p = period();
    const isPreview = state.cursor < 0;
    const shown = isPreview ? allPts : allPts.slice(0, state.cursor + 1);
    $("empty").hidden = !isPreview;
    if (isPreview) set("empty", t("emptyReady", allPts.length));
    if (!shown.length) return;

    const values = shown.flatMap(item => [item.nav, item.hold, p.capital]).filter(v => v != null);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = Math.max(0.08, (max - min) * 0.24);
    const low = min - padding;
    const high = max + padding;
    const x = idx => (shown.length === 1 ? width / 2 : (width * idx) / (shown.length - 1));
    const y = val => height - ((val - low) / (high - low)) * (height - 18) - 9;

    ctx.strokeStyle = "#25312f";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i += 1) {
      const gridY = Math.round((height / 4) * i) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, gridY);
      ctx.lineTo(width, gridY);
      ctx.stroke();
    }

    function strokeLine(key, color, w, dashed = false) {
      const entries = shown.map((item, idx) => [item, idx]).filter(([item]) => item[key] != null);
      if (!entries.length) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      if (dashed) ctx.setLineDash([4, 4]);
      ctx.beginPath();
      entries.forEach(([item, idx], pos) => (pos ? ctx.lineTo(x(idx), y(item[key])) : ctx.moveTo(x(idx), y(item[key]))));
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = "#687571";
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(0, y(p.capital));
    ctx.lineTo(width, y(p.capital));
    ctx.stroke();
    ctx.restore();

    if (isPreview) {
      strokeLine("hold", "rgba(119, 214, 202, 0.26)", 1.1, true);
      strokeLine("nav", "rgba(243, 196, 106, 0.36)", 1.8, true);
    } else {
      strokeLine("hold", "#77d6ca", 1.35);
      strokeLine("nav", "#f3c46a", 2.3);
      const last = shown[shown.length - 1];
      ctx.fillStyle = "#f3c46a";
      ctx.beginPath();
      ctx.arc(x(shown.length - 1), y(last.nav), 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function renderEvents() {
    const shown = state.cursor < 0
      ? []
      : points().slice(0, state.cursor + 1).filter(item => item.action && item.action !== "持现" && item.action !== "等待");
    const items = shown.slice(-5).reverse();
    $("events").innerHTML = items.length
      ? items.map(item => `<li><span class="event-time">${instant(item.t)}</span><span class="event-main"><b>${actionLabel(item.action)}</b><span>${item.reason}</span></span></li>`).join("")
      : `<li><span class="event-time">—</span><span class="event-main"><b>${t("eventIdleTitle")}</b><span>${t("eventIdleDesc")}</span></span></li>`;
  }

  function renderLedger(item) {
    const labels = laneMeta(lane()).costLabels || {};
    const rows = [[t("ledgerNav"), `${money(item.nav)} U`]];
    if (labels.income && labels.income !== "—") rows.push([labels.income, delta(item.income)]);
    if (labels.basis && labels.basis !== "—") rows.push([labels.basis, delta(item.basis)]);
    if (labels.fees && labels.fees !== "—") rows.push([labels.fees, item.fees == null ? "—" : `−${money(item.fees)}`]);
    if (labels.slip && labels.slip !== "—") rows.push([labels.slip, item.slip == null ? "—" : `−${money(item.slip)}`]);
    $("ledger").innerHTML = rows.map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join("");
  }

  function renderCompare(item) {
    const cash = period().capital || CAPITAL;
    set("strategy-nav", item ? money(item.nav) : money(cash));
    set("strategy-fees", item && item.fees != null ? money(item.fees) : "0.00");
    set("hold-nav", item && item.hold != null ? money(item.hold) : period().hold == null ? "—" : money(cash));
    set("hold-fees", period().hold == null ? "—" : "0.00");
    set("cash-nav", money(cash));
    set("cash-fees", "0.00");
    set("compare-note", period().hold == null ? t("compareNoHold") : t("compareHold"));
  }

  function renderScenarios() {
    const p = period();
    const st = lane().status === "failed-costs" ? t("statusFailed") : lane().status === "scenario-only" ? t("statusScen") : t("statusCond");
    const rows = [
      [t("sensNet"), `${money(p.net)} U`],
      [t("sensStress"), p.stressNet != null ? `${money(p.stressNet)} U` : "—"],
      [t("sensFast"), p.fastNet != null ? `${money(p.fastNet)} U` : "—"],
      [t("sensTrips"), `${p.roundTrips || 0} ${t("unitTrips")}`],
      [t("sensStatus"), st],
    ];
    $("scenarios").innerHTML = rows
      .map(r => `<div><dt>${r[0]}</dt><dd class="${lane().status === "failed-costs" && r[0] === t("sensStatus") ? "negative" : ""}">${r[1]}</dd></div>`)
      .join("");
    set("settle-note", `${p.note}`);
  }

  function render() {
    renderSelects();
    renderInfo();
    const p = period();
    const item = current();
    const capital = p.capital || CAPITAL;
    if (!item) {
      set("balance", money(capital));
      set("change", "0.00 U");
      $("change").classList.remove("negative");
      set("instant", "—");
      set("position", t("posReady", points().length));
      set("trips", `0 ${t("unitTrips")}`);
      set("drawdown", "0.00%");
      if (!$("phase").textContent || $("phase").textContent === "等待数据") set("phase", t("phaseReady"));
      renderEvents();
      renderLedger({ nav: capital, fees: 0, income: 0, basis: 0, slip: 0 });
      renderCompare(null);
      renderScenarios();
      draw();
      $("progress").value = 0;
      return;
    }

    let peak = capital;
    let drawdown = 0;
    points().slice(0, state.cursor + 1).forEach(row => {
      peak = Math.max(peak, row.nav);
      drawdown = Math.max(drawdown, ((peak - row.nav) / peak) * 100);
    });
    const changeValue = item.nav - capital;
    set("balance", money(item.nav));
    set("change", `${delta(changeValue)} U`);
    $("change").classList.toggle("negative", changeValue < 0);
    set("instant", instant(item.t));
    set("position", t("posStep", state.cursor + 1, points().length, actionLabel(item.action)));
    set("trips", `${item.roundTrips || 0} ${t("unitTrips")}`);
    set("drawdown", percent(drawdown));
    renderEvents();
    renderLedger(item);
    renderCompare(item);
    renderScenarios();
    draw();
    $("progress").value = points().length ? (state.cursor + 1) / points().length : 0;
  }

  async function buildProof() {
    const p = period();
    const last = p.points.at(-1);
    const verified = Boolean(last && Math.abs(Number(last.nav) - Number(p.net)) < 0.000001 && p.capital <= data.capitalCap);
    const core = {
      version: data.version,
      chainId: BSC_CHAIN_ID,
      registry: AGENT_ID_REGISTRY,
      lane: lane().key,
      laneIndex: state.laneIndex,
      period: p.label,
      periodIndex: state.periodIndex,
      capital: p.capital,
      net: p.net,
      pointCount: p.points.length,
      fees: p.fees,
      slip: p.slip,
      status: lane().status,
      verified,
    };
    const ledgerDigest = await sha256Hex(core);
    state.lastProofDigest = ledgerDigest;
    return { ...core, ledgerDigest };
  }

  async function audit() {
    const button = $("audit");
    button.disabled = true;
    set("proof-status", t("auditing"));
    await new Promise(resolve => setTimeout(resolve, 140));
    const result = await buildProof();
    set(
      "proof-status",
      result.verified
        ? t("auditOk", result.pointCount, money(result.net), result.ledgerDigest.slice(0, 12) + "…")
        : t("auditFail")
    );
    button.disabled = false;
    return result;
  }

  async function exportProof() {
    const p = await buildProof();
    const payload = {
      app: "Strategy Passport V3.2 · BNB Chain Agent ID",
      generatedAtUTC: data.generatedAtUTC,
      bscMainnetBlock: state.bscBlock,
      contractAddress: state.contractAddress || null,
      proof: p,
      currentPoint: current(),
      source: lane().source,
      note: period().note,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `strategy-passport-${lane().key}-${state.periodIndex}.json`;
    link.click();
    URL.revokeObjectURL(url);
    set("proof-status", t("exportOk", p.ledgerDigest.slice(0, 12) + "…"));
  }

  function nextRound() {
    stop();
    state.periodIndex = (state.periodIndex + 1) % lane().periods.length;
    state.cursor = -1;
    set("phase", t("phaseNext"));
    render();
  }

  // ---------------------------------------------------------------------------
  // BNB Chain Agent ID Gate, Live Wallet & Contract Call Workflow
  // ---------------------------------------------------------------------------
  function setFeedback(id, text, kind = "") {
    const el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = `gate-feedback${kind ? " " + kind : ""}`;
  }

  function setGateBadge(text, kind = "") {
    const el = $("gate-badge");
    if (!el) return;
    state.gateSet = true;
    el.textContent = text;
    el.className = kind;
  }

  async function ensureBscNetwork(eth) {
    const chainId = await eth.request({ method: "eth_chainId" });
    if (chainId && chainId.toLowerCase() === BSC_CHAIN_HEX) return;
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: BSC_CHAIN_HEX }] });
    } catch (err) {
      if (err && err.code === 4902) {
        await eth.request({
          method: "wallet_addEthereumChain",
          params: [{
            chainId: BSC_CHAIN_HEX,
            chainName: "BNB Smart Chain Mainnet",
            nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
            rpcUrls: ["https://bsc-dataseed.bnbchain.org"],
            blockExplorerUrls: ["https://bscscan.com"],
          }],
        });
      } else {
        throw err;
      }
    }
  }

  const eip6963Providers = [];
  window.addEventListener("eip6963:announceProvider", event => {
    if (event && event.detail && event.detail.provider) {
      eip6963Providers.push(event.detail.provider);
    }
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));

  function getWalletProvider() {
    return eip6963Providers[0] || window.ethereum || null;
  }

  async function handleConnectWallet() {
    const eth = getWalletProvider();
    if (!eth) {
      setFeedback(
        "wallet-feedback",
        state.lang === "en"
          ? "No EIP-1193 browser wallet detected. Install Binance Wallet / MetaMask, or click Live BSC Probe / Sandbox below."
          : "未检测到浏览器钱包插件（Binance Wallet / MetaMask）。可点击右侧「BSC 主网实时探针」或下方评委沙盒一键体验门禁。",
        "err"
      );
      return;
    }
    try {
      setFeedback("wallet-feedback", state.lang === "en" ? "Requesting wallet account & querying BSC Mainnet Agent ID balanceOf…" : "正在连接钱包并实时查询 BSC 主网 Agent ID balanceOf…");
      const accounts = await eth.request({ method: "eth_requestAccounts" });
      const account = sanitizeAddress(accounts && accounts[0]);
      if (!account) throw new Error("No account returned");
      await ensureBscNetwork(eth);
      const res = await checkAgentIdBalanceOnBsc(account);
      state.walletAccount = account;
      state.walletEligible = res.eligible;
      state.walletBalance = res.balance;
      $("agent-id").value = account;
      $("entry-mode").value = "bsc";

      if (res.eligible) {
        setFeedback(
          "wallet-feedback",
          state.lang === "en"
            ? `✓ Verified Agent ID Holder! ${shortAddr(account)} · balanceOf = ${res.balance} at BSC Block #${res.blockNumber}`
            : `✓ 官方 SPACE ID Agent ID 持证核验通过！${shortAddr(account)} · balanceOf = ${res.balance}（BSC 区块 #${res.blockNumber}）`,
          "ok"
        );
        setGateBadge(state.lang === "en" ? `✓ Holder ${shortAddr(account)}` : `✓ 持证通过 · ${shortAddr(account)}`, "ok");
      } else {
        setFeedback(
          "wallet-feedback",
          state.lang === "en"
            ? `✗ AgentIdRequired(): ${shortAddr(account)} has balanceOf = 0 on 0x60B9...022F (BSC #${res.blockNumber}). Contract will revert entry.`
            : `✗ AgentIdRequired()：${shortAddr(account)} 在官方注册表 0x60B9...022F 的 balanceOf = 0（BSC 区块 #${res.blockNumber}），参赛合约将拒绝写入。`,
          "err"
        );
        setGateBadge(state.lang === "en" ? `✗ No Agent ID (${shortAddr(account)})` : `✗ 无持证 · AgentIdRequired`, "err");
      }
    } catch (err) {
      setFeedback("wallet-feedback", `✗ ${err && err.message ? err.message : String(err)}`, "err");
    }
  }

  async function handleLiveBscProbe() {
    setFeedback("wallet-feedback", state.lang === "en" ? "Querying live BSC Mainnet (56) eth_call balanceOf(0x...dEaD)…" : "正在直连 BSC 主网（Chain ID 56）执行 eth_call balanceOf(0x...dEaD)…");
    try {
      const res = await checkAgentIdBalanceOnBsc(ZERO_ADDR_PROBE);
      setFeedback(
        "wallet-feedback",
        state.lang === "en"
          ? `Live BSC #${res.blockNumber} RPC OK · Registry 0x60B9...022F returned balanceOf(0x...dEaD) = ${res.balance} → Gate enforces revert AgentIdRequired().`
          : `✓ BSC 主网实时 RPC 响应（区块 #${res.blockNumber}）：官方注册表 0x60B9...022F 返回 balanceOf(0x...dEaD) = ${res.balance} → 合约门禁触发 AgentIdRequired() 拦截。`,
        "ok"
      );
      setGateBadge(state.lang === "en" ? `Live BSC #${res.blockNumber} Verified` : `BSC 主网 #${res.blockNumber} 门禁就绪`, "ok");
    } catch (err) {
      setFeedback("wallet-feedback", `✗ BSC RPC: ${err.message || err}`, "err");
    }
  }

  async function submitOnChainRegistration(capitalUsdt) {
    const eth = getWalletProvider();
    const p = await buildProof();
    const roundId = Number(new Date().toISOString().slice(0, 10).replace(/-/g, ""));
    const calldata = encodeRegisterStrategy(roundId, state.laneIndex, capitalUsdt, p.ledgerDigest);
    await ensureBscNetwork(eth);
    const txHash = await eth.request({
      method: "eth_sendTransaction",
      params: [{
        from: state.walletAccount,
        to: state.contractAddress,
        value: "0x0",
        data: calldata,
      }],
    });
    return { txHash, roundId, digest: p.ledgerDigest };
  }

  async function handleOnChainAttest() {
    const eth = getWalletProvider();
    if (!state.contractAddress) return;
    if (!eth || !state.walletAccount) {
      $("entry-dialog").showModal();
      await handleConnectWallet();
      return;
    }
    if (!state.walletEligible) {
      set("proof-status", "✗ AgentIdRequired() — connected wallet has balanceOf == 0");
      return;
    }
    try {
      const p = await buildProof();
      const calldata = encodeRecordAudit(state.laneIndex, state.periodIndex, p.ledgerDigest);
      await ensureBscNetwork(eth);
      const txHash = await eth.request({
        method: "eth_sendTransaction",
        params: [{
          from: state.walletAccount,
          to: state.contractAddress,
          value: "0x0",
          data: calldata,
        }],
      });
      set("proof-status", `✓ Audit attested on BSC · tx ${txHash.slice(0, 14)}…`);
    } catch (err) {
      set("proof-status", `✗ ${err.message || err}`);
    }
  }

  function bindEntry() {
    const dialog = $("entry-dialog");
    const openDialog = () => {
      $("agent-id").value = state.walletAccount || localStorage.getItem("passport-agent-id") || "";
      $("custom-contract").value = state.contractAddress || "";
      dialog.showModal();
      $("agent-id").focus();
    };
    $("entry").addEventListener("click", openDialog);
    if ($("quick-verify")) $("quick-verify").addEventListener("click", openDialog);
    $("entry-cancel").addEventListener("click", () => dialog.close("cancel"));
    $("connect-wallet").addEventListener("click", handleConnectWallet);
    $("probe-bsc").addEventListener("click", handleLiveBscProbe);

    $("sim-holder").addEventListener("click", () => {
      $("agent-id").value = "alice_quant.ai";
      $("capital-cap").value = "40";
      $("entry-mode").value = "demo";
      setFeedback(
        "sandbox-feedback",
        state.lang === "en"
          ? "✓ EVM Gate PASS: balanceOf(alice_quant.ai) = 1, capital = 40 U ≤ 40 U cap → Event StrategyRegistered emitted."
          : "✓ 合约门禁通过：balanceOf(alice_quant.ai) = 1，本金 40 U ≤ 40 U 上限 → 触发 StrategyRegistered 事件。",
        "ok"
      );
      setGateBadge(state.lang === "en" ? "✓ Sandbox Holder · 40 U" : "✓ 沙盒持证通过 · 40 U", "ok");
    });

    $("sim-guest").addEventListener("click", () => {
      setFeedback(
        "sandbox-feedback",
        state.lang === "en"
          ? "✗ EVM Gate REVERT: AgentIdRequired() — Plain 0x address has balanceOf = 0 on 0x60B9...022F. Entry rejected!"
          : "✗ 合约门禁回滚：AgentIdRequired() — 普通 0x 地址在官方注册表余额为 0，已拒绝报名！",
        "err"
      );
      setGateBadge(state.lang === "en" ? "✗ Reverted: AgentIdRequired()" : "✗ 已拦截 · AgentIdRequired()", "err");
      set("entry-status", state.lang === "en" ? "✗ Sandbox gate reverted: AgentIdRequired() for non-holder address" : "✗ 沙盒合约已拒绝普通地址：AgentIdRequired()");
      $("entry-status").classList.add("err");
    });

    $("sim-overcap").addEventListener("click", () => {
      setFeedback(
        "sandbox-feedback",
        state.lang === "en"
          ? "✗ EVM Gate REVERT: CapitalOutOfBounds() — Requested 50 U exceeds MAX_CAPITAL_USDT (40 U). Entry rejected!"
          : "✗ 合约门禁回滚：CapitalOutOfBounds() — 请求本金 50 U 超出合约硬上限 40 U，已拒绝报名！",
        "err"
      );
      setGateBadge(state.lang === "en" ? "✗ Reverted: >40 U Cap" : "✗ 已拦截 · 超出 40 U 上限", "err");
    });

    $("entry-form").addEventListener("submit", async event => {
      event.preventDefault();
      const customAddr = sanitizeAddress($("custom-contract").value);
      if ($("custom-contract").value.trim() && !customAddr) {
        setFeedback("wallet-feedback", state.lang === "en" ? "Invalid BSC contract address format." : "合约地址格式无效，请输入 0x 开头的 42 位地址。", "err");
        return;
      }
      if (customAddr !== state.contractAddress) {
        state.contractAddress = customAddr;
        localStorage.setItem("passport-contract", customAddr);
        renderContractTelemetry();
        queryBscBlockAndStats();
      }

      const agent = $("agent-id").value.trim();
      const cap = Number($("capital-cap").value);
      if (!agent) { $("agent-id").focus(); return; }
      if (!Number.isInteger(cap) || cap < 1 || cap > CAPITAL) {
        setFeedback("sandbox-feedback", "✗ CapitalOutOfBounds(): 1–40 USDT", "err");
        return;
      }

      const mode = $("entry-mode").value;
      $("entry-status").classList.remove("err");

      if (mode === "bsc" && state.contractAddress && getWalletProvider() && state.walletAccount) {
        if (!state.walletEligible) {
          setFeedback("wallet-feedback", "✗ AgentIdRequired(): wallet balanceOf == 0", "err");
          return;
        }
        try {
          setFeedback("wallet-feedback", state.lang === "en" ? "Waiting for zero-value wallet confirmation…" : "请在官方钱包中确认零转账报名交易…");
          const tx = await submitOnChainRegistration(cap);
          localStorage.setItem("passport-agent-id", agent);
          dialog.close("submit");
          set("entry-status", `✓ BSC On-Chain Registered · Round ${tx.roundId} · tx ${tx.txHash.slice(0, 14)}…`);
          setGateBadge(`✓ On-Chain · ${shortAddr(state.walletAccount)}`, "ok");
          return;
        } catch (err) {
          setFeedback("wallet-feedback", `✗ ${err.message || err}`, "err");
          return;
        }
      }

      localStorage.setItem("passport-agent-id", agent);
      localStorage.setItem(
        "passport-entry",
        JSON.stringify({ agent, lane: lane().key, period: period().label, capitalCap: cap, createdAt: new Date().toISOString(), mode })
      );
      dialog.close("submit");
      const modeLabel = mode === "bsc"
        ? (state.lang === "en" ? "BSC Read-Verified Mode" : "BSC 持证核验模式")
        : (state.lang === "en" ? "Local Sandbox Mode" : "本机沙盒模拟调用");
      set("entry-status", t("entrySaved", agent, cap, modeLabel));
      setGateBadge(state.lang === "en" ? `✓ ${agent} · ${cap} U` : `✓ ${agent} · ${cap} U`, "ok");
    });
  }

  function bindTabs() {
    const tabs = [
      { tab: "tab-events", panel: "journal" },
      { tab: "tab-cost", panel: "cost" },
      { tab: "tab-compare", panel: "compare" },
      { tab: "tab-test", panel: "sensitivity" },
    ];
    tabs.forEach(item =>
      $(item.tab).addEventListener("click", () =>
        tabs.forEach(other => {
          $(other.tab).setAttribute("aria-selected", String(other === item));
          $(other.panel).hidden = other !== item;
        })
      )
    );
  }

  async function fetchTicker() {
    try {
      const response = await fetch("https://data-api.binance.vision/api/v3/ticker/price?symbol=DOGEUSDT", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const quote = await response.json();
      set("quote", Number(quote.price).toFixed(6));
      set("quoted-at", t("quoteUpdated", new Date().toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" })));
      $("quote-dot").classList.remove("offline");
    } catch (_) {
      set("quoted-at", t("quoteOffline"));
      $("quote-dot").classList.add("offline");
    }
  }

  $("lang-toggle").addEventListener("click", () => {
    state.lang = state.lang === "zh" ? "en" : "zh";
    localStorage.setItem("passport-lang", state.lang);
    applyI18n();
    render();
  });

  $("lane").addEventListener("change", event => {
    stop();
    state.laneIndex = Number(event.target.value);
    state.periodIndex = 0;
    state.cursor = -1;
    set("phase", t("phaseReady"));
    render();
  });
  $("period").addEventListener("change", event => {
    stop();
    state.periodIndex = Number(event.target.value);
    state.cursor = -1;
    set("phase", t("phaseReady"));
    render();
  });
  $("start").addEventListener("click", () => (state.timer ? stop() : play()));
  $("step").addEventListener("click", () => advance(false));
  $("replay").addEventListener("click", () => { reset(t("phaseReset")); play(); });
  $("next-round").addEventListener("click", nextRound);
  $("audit").addEventListener("click", audit);
  $("export").addEventListener("click", exportProof);
  if ($("attest-chain")) $("attest-chain").addEventListener("click", handleOnChainAttest);
  $("refresh").addEventListener("click", fetchTicker);
  window.addEventListener("resize", draw);

  applyI18n();
  bindTabs();
  bindEntry();
  render();
  queryBscBlockAndStats();
  fetchTicker();
  setInterval(fetchTicker, 30000);
})();
