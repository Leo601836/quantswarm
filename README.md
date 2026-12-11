# QuantSwarm - Multi-Agent Quantitative Strategy Platform

> An end-to-end quantitative strategy platform powered by 11 independent AI agents. It turns discretionary trading ideas into executable, backtestable, and verifiable quantitative strategies. Includes risk disclosures, transparent backtest assumptions, onboarding, and content acceptance checks.
>
> ⚠️ **Important: This platform is for quantitative research and learning only. Strategies, instrument selections, and backtest results are not investment advice. Markets involve risk; users are responsible for their own decisions.**

## Core Features

### 1. Idea-to-Strategy Workbench
A six-agent workflow converts natural-language trading ideas into structured quantitative strategies:
- **Classification Agent** identifies strategy styles (trend following / range-bound / mean reversion / momentum / reversal).
- **Parameter Extraction Agent** extracts parameters (stop loss / take profit / position size / timeframe / technical indicators).
- **Translation Agent** maps subjective descriptions to computable formulas.
- **Critique Agent** evaluates completeness and detects logic gaps.
- **Integration Agent** produces a complete strategy document.
- **Market Analysis Agent** assesses the current market environment and strategy fit.

### 2. Market Sentiment Radar
- Sentiment trends across multiple markets (A-shares / US equities / crypto / FX / commodities).
- Composite sentiment model based on RSI, price changes, and volatility.
- Instrument-level sentiment scanning and comparison.

### 3. Strategy Incubator
- AI-assisted and manual instrument selection.
- Backtesting engine with ATR-adaptive stops, high-based trailing stops, and full or multiple-position management.
- Four collaborating agents: instrument selection → timeframe selection → trade execution → acceptance.
- Candlestick charts (custom-rendered, zoomable, pannable, with trade markers), equity curves, and benchmark comparisons (CSI 300 / Nasdaq / S&P 500 / Dow Jones / BTC).
- Timeframe-selection decision records with scores, candidate lists, and rationale.
- **Transparent backtest assumptions and boundaries:** results disclose simplifications (same-bar closing-price execution / no fees or slippage / full-position single-instrument cases / in-sample testing / survivorship bias) and state that historical performance does not guarantee future results or constitute investment advice.

### 4. Cross-Market Validation Lab
- Single-strategy or all-strategies validation modes.
- Five markets: A-shares / US equities / crypto / FX / commodities.
- Independent backtests by market, with card-based results (return / win rate / trade count).

### 5. Trading Tool Expression Lab
- Intelligent strategy-style conversion (discretionary ↔ quantitative, institutional ↔ individual, with automatic detection).
- Code generation in Python (Backtrader) / MQL5 (MetaTrader) / Pine Script v5 (TradingView) / HTML Dashboard.
- Automatic input-style detection, key-element extraction, and confidence estimation.

### 6. Simulated Strategy Monitoring Desk
- **Strategy health dashboard:** checks entries / exits / risk controls / indicators / markets, and displays confidence, type, and target market.
- **Risk alert panel:** based on recent backtests, displays risk level (low / medium / high / very high), total return, maximum drawdown, win rate, trade count, Sharpe ratio, and alerts.
- **Acceptance results panel:** shows the latest AcceptanceAgent score and pass/fail status, with detailed checks (data completeness / strategy completeness / backtest validity / risk limits / strategy consistency / timeframe selection / full and multiple-position logic).
- **Content acceptance panel:** runs ContentAcceptanceAgent checks across nine compliance and completeness categories (six modules / 11 agents / disclaimer / backtest assumptions / risk warnings / onboarding / neutral wording / chart engine / market data), with scores and itemized results.

## Risk, Compliance, and Disclaimer (Important)

QuantSwarm is a **quantitative research tool, not an investment adviser**. To reduce the chance that strategies or backtest outputs are mistaken for investment advice, the platform includes multiple safeguards:

- **Global disclaimer:** a persistent footer and first-visit notice state that the platform is for quantitative research and learning only, is not investment advice, and users bear their own risk.
- **Transparent backtest assumptions:** each result includes an assumptions card describing simplifications (same-bar closing-price execution, no fees or slippage, full-position single-instrument cases, survivorship bias, and in-sample testing), along with a reminder that past performance does not guarantee future results.
- **Neutral wording:** terms distinguish “backtest candidates” from recommendations and “backtest buy/sell signals” from trading instructions. Agent reports include a disclaimer.
- **Content Acceptance Agent:** the monitoring desk can check these safeguards and overall content completeness.

## Getting Started Tour

A **seven-step interactive tour** starts on first visit (idea translation → strategy incubation → sentiment radar → cross-market validation → tool expression → monitoring desk → settings). Each step opens its module and explains how to use it. Click the 🎓 button at the lower right to restart the tour.

## Technical Architecture

```text
quantswarm_demo.html    Main application (single-file HTML + CSS + JS)
agents.js               11 core agents + Content Acceptance Agent (LLM and local modes)
server.js               Node.js HTTP server (static files + Yahoo Finance VPN proxy)
market_data/            Local market data (OHLCV JSON)
scripts/                Data update and sentiment calculation scripts
```

### Agent System Architecture

| Agent | Responsibility | Module |
|-------|----------------|--------|
| StrategyClassifierAgent | Strategy-style classification | Idea-to-Strategy |
| ParameterExtractorAgent | Parameter extraction | Idea-to-Strategy |
| RuleTranslatorAgent | Rule translation | Idea-to-Strategy |
| StrategyCriticAgent | Strategy review | Idea-to-Strategy |
| StrategyIntegratorAgent | Strategy integration | Idea-to-Strategy |
| MarketAnalysisAgent | Market environment analysis | Idea-to-Strategy |
| StockSelectionAgent | Dynamic instrument selection | Strategy Incubator |
| TimeframeSelectionAgent | Timeframe-selection optimization | Strategy Incubator |
| TradingExecutionAgent | Trade execution (backtest engine) | Strategy Incubator |
| AcceptanceAgent | Acceptance checks | Strategy Incubator |
| StrategyExpressionAgent | Style conversion + code generation | Trading Tool Expression |
| ContentAcceptanceAgent | Site-wide content / compliance / completeness checks | Monitoring Desk |

### Data Sources
- **Yahoo Finance** (through VPN proxy at 127.0.0.1:7890)
- **Sina Finance** (direct A-share access)
- **Local JSON** (293 MB, five markets, six years of historical data)

## Quick Start

### Requirements
- Node.js >= 18
- A modern browser (Chrome / Edge / Firefox)

### Start the Server

**Option 1: Double-click**
```
Double-click start.bat or start.ps1
```

**Option 2: Command line**
```bash
node server.js
# Open http://localhost:8080/quantswarm_demo.html
```

### Using the Application
1. **No API key required:** all features support local heuristic analysis without network access.
2. **With an API key:** LLM-assisted analysis is available; enter the key in Settings.
3. **Data loading:** metadata (~30 KB) loads first; market data is loaded on demand for backtests.
4. **Update data:** run `node scripts/update-market-data.js --full` for a full update.
5. **First visit:** review the risk and backtest-boundary notice, then select “Start” to begin the tour. Use 🎓 to replay it.
6. **Content acceptance:** in the strategy monitoring desk, select “Run Content Acceptance” to check compliance and completeness.

## Key Technical Features
- Custom candlestick chart engine (zoom, pan, trade markers, glow effects).
- Iterative MACD/EMA algorithms with O(n) complexity.
- O(1) time-index lookup using the `symTimeIndex` Map.
- Toast notification system (up to five simultaneously).
- Data persistence API (`POST /api/save-data`).
- VPN proxy tunnel for Yahoo Finance.
- Risk safeguards (global disclaimer + transparent backtest assumptions + neutral wording).
- Content Acceptance Agent (nine site-wide compliance and completeness checks).
- Seven-step interactive tour (automatic on first visit, restartable with 🎓).

---
# QuantSwarm - 多智能体协作量化策略平台

> 基于 11 个独立 AI Agent 协作的量化策略全链路平台，将主观交易认知转化为可执行、可回测、可验证的量化策略。内置**风险合规免责、回测假设边界透明化、新手引导与内容验收自检**。
>
> ⚠️ **重要声明：本平台仅供量化研究与学习，所有策略 / 选股 / 回测结果不构成任何投资建议；市场有风险，据此交易风险自负。**

## 核心功能

### 1. 认知转译台
将自然语言描述的交易认知，通过 6 个独立 Agent 协作流水线转化为结构化量化策略：
- **分类 Agent** → 识别策略风格（趋势跟踪/震荡/均值回归/动量/反转）
- **提取 Agent** → 提取参数（止损/止盈/仓位/时间周期/技术指标）
- **转译 Agent** → 将主观描述映射为可计算公式
- **审查 Agent** → 评估策略完整性、检测逻辑缺口
- **整合 Agent** → 汇总生成完整策略文档
- **市场分析 Agent** → 评估当前市场环境与策略适配度

### 2. 情绪节点雷达
- 多市场（A股/美股/加密货币/外汇/大宗商品）情绪指数实时走势
- 基于RSI、涨跌幅、波动率的综合情绪模型
- 个股情绪扫描与对比

### 3. 策略孵化器
- AI 自动选股 + 手动选股双模式
- 完整回测引擎（ATR 自适应止损、最高价追踪止损、全仓/多仓位管理）
- 4 个独立 Agent 协作：选股 Agent → 时间段选股 Agent → 交易执行 Agent → 验收 Agent
- K 线图表（自绘、缩放、拖拽、买卖标记）+ 权益曲线 + 基准对比（沪深300/纳斯达克/标普500/道琼斯/BTC）
- 时间段选股决策记录（含评分、候选列表、选择原因）
- **回测假设与边界透明化**：结果区常驻披露理想化简化（同根收盘价成交 / 未计手续费·滑点 / 全仓单标 / 样本内 / 幸存者偏差）与「历史业绩不代表未来，不构成投资建议」

### 4. 跨市场验证室
- 单策略 / 全策略验证模式
- 5 大市场全覆盖（A股/美股/加密货币/外汇/大宗商品）
- 每个市场独立回测 + 卡片化结果展示（收益率/胜率/交易次数）

### 5. 交易工具表达实验室
- 策略风格智能转换（主观↔量化、机构↔个人、自动识别）
- 多语言代码生成：Python (Backtrader) / MQL5 (MetaTrader) / Pine Script v5 (TradingView) / HTML Dashboard
- 输入风格自动检测 + 关键要素提取 + 置信度评估

### 6. 模拟策略守护台
- **策略健康度仪表盘**：展示所有已创建策略的完整性（入场/出场/风控/指标/市场五维检查）、置信度、类型、目标市场
- **风险预警面板**：基于最近回测结果，显示风险等级（低/中/高/极高）、总收益率、最大回撤、胜率、交易次数、夏普比率，并提供预警事项
- **验收结果面板**：展示 AcceptanceAgent 最近一次验收总分、通过/未通过状态、各项检查明细（数据完整性/策略完整性/回测有效性/风险限制/策略一致性/时间段选股/全仓多仓逻辑）
- **内容验收面板**：一键运行 ContentAcceptanceAgent，对全站做 9 项合规与完整性自检（六大模块 / 11 Agent / 免责声明 / 回测假设边界 / 风险提示 / 新手引导 / 措辞中性化 / 图表引擎 / 行情数据），输出评分与逐项明细

## 风险合规与免责（重要）

QuantSwarm 是**量化研究工具，非投资顾问**。为避免用户将策略 / 回测输出误解为投资建议，平台内置多层风险合规设计：

- **全局免责**：底部常驻免责条 + 首次进入的重要声明弹窗，明确「仅供量化研究与学习，不构成任何投资建议，风险自负」。
- **回测假设与边界透明化**：每次回测结果正下方常驻「假设与边界」卡片，如实披露理想化简化（同根收盘价成交、未计手续费/滑点、全仓单标、幸存者偏差、样本内回测）及「历史业绩不代表未来」。
- **措辞中性化**：「推荐标的 → 回测候选标的」「买入/卖出点 → 回测买入/卖出信号」，Agent 报告统一附免责行。
- **内容验收 Agent**：守护台一键自检上述合规项与全站完整性，输出评分与逐项明细。

## 新手引导

首次进入自动开启 **7 步交互式引导**（认知转译 → 策略孵化 → 情绪雷达 → 跨市场 → 工具表达 → 守护台 → 设置），每步自动切到对应模块并讲解用法；右下角 🎓 按钮可随时重启。

## 技术架构

```
quantswarm_demo.html    -- 主应用（单文件 HTML + CSS + JS）
agents.js               -- 11 个核心 Agent + 内容验收 Agent（支持 LLM + 本地双模式）
server.js               -- Node.js HTTP 服务器（静态文件 + Yahoo Finance VPN 代理）
market_data/            -- 本地市场数据（OHLCV JSON）
scripts/                -- 数据更新脚本 + 情绪计算脚本
```

### Agent 系统架构

| Agent | 职责 | 所属模块 |
|-------|------|---------|
| StrategyClassifierAgent | 策略风格分类 | 认知转译 |
| ParameterExtractorAgent | 参数提取 | 认知转译 |
| RuleTranslatorAgent | 规则转译 | 认知转译 |
| StrategyCriticAgent | 策略审查 | 认知转译 |
| StrategyIntegratorAgent | 策略整合 | 认知转译 |
| MarketAnalysisAgent | 市场环境分析 | 认知转译 |
| StockSelectionAgent | 动态选股 | 策略孵化 |
| TimeframeSelectionAgent | 时间段选股优化 | 策略孵化 |
| TradingExecutionAgent | 交易执行（回测引擎） | 策略孵化 |
| AcceptanceAgent | 验收检查 | 策略孵化 |
| StrategyExpressionAgent | 风格转换 + 代码生成 | 交易工具表达 |
| ContentAcceptanceAgent | 全站内容 / 合规 / 完整性自检 | 守护台（自检） |

### 数据源
- **Yahoo Finance**（通过 VPN 代理 127.0.0.1:7890）
- **Sina Finance**（A股直连）
- **本地 JSON**（293 MB，5 大市场，6 年历史数据）

## 快速开始

### 环境要求
- Node.js >= 18
- 现代浏览器（Chrome / Edge / Firefox）

### 启动方式

**方式一：双击启动**
```
双击 start.bat 或 start.ps1
```

**方式二：命令行启动**
```bash
node server.js
# 访问 http://localhost:8080/quantswarm_demo.html
```

### 功能使用
1. **无需 API Key**：所有功能均支持本地启发式分析（无需联网）
2. **有 API Key 时**：支持 LLM 深度分析，在设置面板填入 API Key 即可
3. **数据加载**：首次加载 meta 数据（~30 KB），回测时按需加载对应市场数据
4. **数据更新**：`node scripts/update-market-data.js --full` 全量更新
5. **首次进入**：弹出重要声明（须知风险与回测边界），点「开始体验」自动开启新手引导；右下角 🎓 可随时重看引导
6. **内容验收**：在「模拟策略守护台」点「运行内容验收」，对全站做合规与完整性自检

## 关键技术特性
- K 线图自绘引擎（缩放、拖拽、买卖标记、发光效果）
- MACD/EMA 迭代算法 O(n)
- 时间索引 O(1) 查找（symTimeIndex Map）
- Toast 通知系统（最多 5 条同时）
- 数据持久化 API（POST /api/save-data）
- VPN 代理隧道（Yahoo Finance）
- 风险合规设计（全局免责 + 回测假设边界透明化 + 措辞中性化）
- 内容验收 Agent（全站 9 项合规与完整性自检）
- 新手引导（7 步交互式 Tour，首屏自动 + 🎓 随时重启）

