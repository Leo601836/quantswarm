# QuantSwarm — Multi-Agent Quantitative Strategy Platform

QuantSwarm is a research and learning platform that turns discretionary trading ideas into structured, backtestable strategy rules. It combines a browser-based dashboard, a Node.js local server, historical market data, and a set of cooperating AI agents. The application also includes onboarding, risk disclosures, transparent backtest assumptions, and a content-acceptance review.

> **Risk disclosure:** QuantSwarm is a quantitative research and educational tool, not an investment adviser. Strategies, candidate selections, generated code, and backtest results are not investment advice or a promise of future performance. Markets involve risk; users are responsible for their own decisions.

## Features

### 1. Idea-to-strategy workbench
A six-agent workflow helps structure a natural-language trading idea:
- Classify style: trend following, range trading, mean reversion, momentum, or reversal.
- Extract stop loss, take profit, position size, timeframe, and indicator parameters.
- Translate descriptions into computable rules, review logic gaps, and integrate a structured strategy document.
- Analyze market conditions and strategy fit.

### 2. Market sentiment radar
- Sentiment views for A-shares, US equities, crypto, FX, and commodities.
- Composite indicators based on RSI, price changes, and volatility.
- Instrument-level sentiment scanning and comparison.

### 3. Strategy incubator and backtesting
- AI-assisted or manual instrument selection.
- ATR-adaptive stops, trailing stops based on highs, and full or multi-position management.
- Four-agent workflow for instrument selection, timeframe selection, trade execution, and acceptance checks.
- Candlestick charts, trade markers, equity curves, and benchmark comparisons.
- Timeframe-selection records with scores, candidates, and rationale.
- Assumptions and limitations displayed with backtest results.

Documented simplifications include same-bar closing-price execution, no fees or slippage, single-instrument full-position cases, in-sample results, and survivorship bias. Treat results as exploratory until these assumptions are independently addressed.

### 4. Cross-market validation
Run a strategy or strategy set across A-shares, US equities, crypto, FX, and commodities. Each market is tested separately, with return, win-rate, and trade-count summaries.

### 5. Strategy expression and code generation
Convert between discretionary and quantitative or institutional and individual styles. Generate examples in Python (Backtrader), MQL5, Pine Script v5, and HTML dashboard formats. The module also extracts key elements and reports a confidence estimate.

### 6. Strategy monitoring and acceptance
- Completeness checks across entries, exits, risk controls, indicators, and target markets.
- Recent-backtest risk summaries: return, maximum drawdown, win rate, trade count, Sharpe ratio, and risk alerts.
- AcceptanceAgent checks for data, strategy logic, backtest validity, risk limits, consistency, timeframe selection, and position management.
- ContentAcceptanceAgent checks nine categories covering modules, agents, disclosures, backtest boundaries, risk language, onboarding, neutral wording, charting, and market data.

### Onboarding
A seven-step interactive tour introduces the idea workbench, strategy incubator, sentiment radar, cross-market validation, code expression, monitoring desk, and settings. Use the graduation-cap button to restart it.

## Architecture
```text
quantswarm_demo.html    Main application (single-file HTML, CSS, and JavaScript)
agents.js               Agent workflows; LLM and local heuristic modes
server.js               Node.js HTTP server and data persistence endpoint
market_data/            Local OHLCV data in JSON files
scripts/                Market-data update and sentiment scripts
```

## Data sources
- Yahoo Finance, accessed through the configured local VPN proxy where required.
- Sina Finance for direct A-share data access.
- Local JSON OHLCV files. Repository documentation describes about 293 MB covering five markets and six years; exact coverage depends on files in the checked-out revision.

Availability and freshness depend on provider, instrument, and network. Historical data and backtests do not imply live or executable trading support.

## Quick start
### Requirements
- Node.js 18 or later.
- A modern browser such as Chrome, Edge, or Firefox.

### Start the server
On Windows, double-click `start.bat` or `start.ps1`, or run:
```bash
node server.js
```
Then open [http://localhost:8080/](http://localhost:8080/). The root route serves `quantswarm_demo.html`. Set the port with `PORT` or a command-line argument:
```bash
node server.js 8080
```

### Use the application
1. Local heuristic mode does not require an API key. LLM-assisted analysis is optional and can be configured in Settings.
2. Market metadata loads first; market-specific history loads as needed.
3. Update market data with `node scripts/update-market-data.js --full`.
4. Open the strategy monitoring desk to run the content acceptance review.

The server supports `POST /api/save-data` to persist submitted JSON files under `market_data/`. Review and secure the server before exposing it to an untrusted network.

## Key implementation notes
- Custom candlestick chart with zoom, pan, and trade markers.
- Iterative MACD/EMA calculations and O(1) time-index lookups.
- Toast notifications and local JSON persistence.
- Optional Yahoo Finance proxy support.
- Risk disclosures, backtest-boundary explanations, neutral terminology, and content review.
- Seven-step interactive onboarding.

---

# QuantSwarm - 多智能体协作量化策略平台

QuantSwarm 是一个量化研究与学习平台，帮助用户将主观交易想法整理为结构化、可回测的策略规则。项目由浏览器看板、Node.js 本地服务、历史行情数据及多个协作 Agent 组成，并提供新手引导、风险提示、回测假设披露和内容验收功能。

> **风险声明：** QuantSwarm 是量化研究工具，不是投资顾问。策略、候选标的、生成代码及回测结果均不构成投资建议，也不代表未来表现。市场有风险，用户须对自身决策负责。

## 功能

### 1. 认知转译台
通过六个 Agent 协作，将自然语言交易想法整理为策略：识别策略风格、提取止损止盈等参数、转译可计算规则、审查逻辑缺口、整合策略文档，并分析市场环境与策略适配度。

### 2. 情绪节点雷达
- 展示 A 股、美股、加密货币、外汇和大宗商品等市场的情绪情况。
- 根据 RSI、涨跌幅和波动率等指标计算综合情绪。
- 支持单个标的情绪扫描与对比。

### 3. 策略孵化器与回测
- 支持 AI 辅助选股和手动选股。
- 支持 ATR 自适应止损、基于最高价的追踪止损，以及全仓或多仓位管理。
- 四个 Agent 协同完成选股、时间段选股、交易执行和验收。
- 提供 K 线图、交易标记、权益曲线及基准对比。
- 记录时间段选股决策，包括评分、候选列表和选择原因。
- 回测结果旁显示假设与边界说明。

文档列出的回测简化包括同根收盘价成交、不计手续费和滑点、全仓单标情形、样本内结果及幸存者偏差。解决这些假设前，回测结果应作为探索性参考。

### 4. 跨市场验证室
支持在 A 股、美股、加密货币、外汇和大宗商品上分别验证单个策略或策略集合，并按市场展示收益率、胜率和交易次数。

### 5. 交易工具表达实验室
支持主观与量化、机构与个人风格之间的转换，并生成 Python（Backtrader）、MQL5、Pine Script v5 和 HTML 看板示例。模块还会提取关键要素并给出置信度估计。

### 6. 策略守护与验收
- 从入场、出场、风控、指标和目标市场等维度检查策略完整性。
- 展示近期回测的收益率、最大回撤、胜率、交易次数、夏普比率及风险提示。
- AcceptanceAgent 检查数据、策略逻辑、回测有效性、风险限制、一致性、时间段选择和仓位管理。
- ContentAcceptanceAgent 对模块、Agent、免责声明、回测边界、风险措辞、新手引导、中性表达、图表和行情数据等九类内容进行自检。

### 新手引导
七步交互式 Tour 介绍认知转译、策略孵化、情绪雷达、跨市场验证、代码表达、守护台和设置。点击右下角学士帽图标可重新开始引导。

## 技术架构
```text
quantswarm_demo.html    主应用（单文件 HTML、CSS 和 JavaScript）
agents.js               Agent 流程，支持 LLM 与本地启发式模式
server.js               Node.js HTTP 服务及数据持久化接口
market_data/            本地 JSON 格式 OHLCV 数据
scripts/                行情更新与情绪计算脚本
```

## 数据来源
- Yahoo Finance：需要时通过本机配置的 VPN 代理访问。
- 新浪财经：用于直连获取 A 股数据。
- 本地 JSON OHLCV 文件。仓库文档描述的数据集约 293 MB，覆盖五个市场和六年历史；实际覆盖以当前版本的数据文件为准。

行情可用性和时效取决于数据提供方、标的及网络连接。历史数据和回测不代表支持实时或可执行交易。

## 快速开始
### 环境要求
- Node.js 18 或更高版本。
- Chrome、Edge 或 Firefox 等现代浏览器。

### 启动服务
Windows 用户可双击 `start.bat` 或 `start.ps1`，也可运行：
```bash
node server.js
```
然后访问 [http://localhost:8080/](http://localhost:8080/)。根路径会打开 `quantswarm_demo.html`。可通过 `PORT` 环境变量或命令行参数设置端口：
```bash
node server.js 8080
```

### 使用项目
1. 本地启发式模式无需 API Key；如需 LLM 辅助分析，可在设置中配置。
2. 应用先读取市场元数据，再按需加载市场历史数据。
3. 使用 `node scripts/update-market-data.js --full` 更新行情。
4. 在策略守护台中运行内容验收。

服务提供 `POST /api/save-data` 接口，将提交的 JSON 文件保存到 `market_data/`。向非可信网络开放服务前，请先检查并加固服务。

## 技术特点
- 自绘 K 线图，支持缩放、拖动和交易标记。
- MACD/EMA 迭代计算及 O(1) 时间索引查找。
- Toast 通知与本地 JSON 数据持久化。
- 可选 Yahoo Finance 代理支持。
- 内置风险声明、回测边界说明、中性措辞和内容验收。
- 七步交互式新手引导。
