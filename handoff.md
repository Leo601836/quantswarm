# QuantSwarm 项目 Handoff 文档

## 项目概述

**项目名称**: QuantSwarm — 多智能体交易认知研究站
**版本**: v9
**最后更新**: 2026-06-28
**主要文件**: `quantswarm_demo.html` (主应用), `agents.js` (11个核心Agent + 内容验收Agent)
**服务器**: `server.js` (Node.js HTTP服务器)
**数据目录**: `market_data/` (本地JSON数据库, 293 MB)

---

## 功能模块

### 1. 认知转译台
- 自然语言输入交易认知，6个独立Agent协作流水线转化为结构化量化策略
- **分类Agent** → 识别策略风格（趋势跟踪/震荡/均值回归/动量/反转）
- **提取Agent** → 提取参数（止损/止盈/仓位/时间周期/技术指标），含详细参数解读报告
- **转译Agent** → 将主观描述映射为可计算公式，含完整量化规则体系
- **审查Agent** → 评估策略完整性、检测逻辑缺口，含多维度评分
- **整合Agent** → 汇总生成完整策略文档
- **市场分析Agent** → 评估当前市场环境与策略适配度
- Agent 4/5 并行执行（Promise.all），有Agent详细分析报告面板（可折叠展开）
- 支持有API Key时LLM深度分析 + 无API Key时本地启发式分析

### 2. 情绪节点雷达
- 多市场（A股/美股/加密货币/外汇/大宗商品）情绪指数长期走势图
- 基于RSI、涨跌幅、波动率的综合情绪模型
- 个股情绪扫描与对比
- 五市场颜色区分（不同颜色代表不同市场）

### 3. 策略孵化器
- AI自动选股 + 手动选股双模式
- 4个独立Agent协作：
  - **选股Agent** → 根据策略和市场分析挑选股票池
  - **时间段选股Agent** → 6维评分系统（近期收益/趋势强度/波动适配/RSI动量/成交量活跃度/标的独特性）+ 确定性伪随机评分
  - **交易执行Agent** → 完整回测引擎（ATR自适应止损、最高价追踪止损、全仓/多仓位管理）
  - **验收Agent** → 7项检查（数据完整性/策略完整性/回测有效性/风险限制/胜率/策略一致性/时间段选股/全仓多仓逻辑）
- K线图表（自绘Canvas，缩放/拖拽/买卖标记/发光效果）
- 权益曲线 + 基准对比（沪深300/纳斯达克/标普500/道琼斯/BTC，归一化百分比）
- 每个标的的迷你K线图卡片（点击可查看详情）
- 时间段选股决策记录（含评分、候选列表、选择原因，全部可展示，支持展开/折叠）
- 全仓模式下同一时间只持有一只，多仓位模式允许多只

### 4. 跨市场验证室
- 单策略/全策略验证模式
- 5大市场全覆盖（A股/美股/加密货币/外汇/大宗商品）
- 每个市场独立回测 + 卡片化结果展示（收益率/胜率/交易次数）
- 策略按名称去重，避免重复输出

### 5. 交易工具表达实验室
- **StrategyExpressionAgent** → 策略风格智能转换（主观↔量化、机构↔个人、自动识别）
- 输入风格自动检测（主观/量化/机构/K线/波浪）
- 关键要素提取（时间周期/市场/入场信号/止损/止盈/仓位/指标）
- 多语言代码生成：Python (Backtrader) / MQL5 (MetaTrader) / Pine Script v5 (TradingView) / HTML Dashboard
- 置信度评估 + 代码块语言标签展示

### 6. 模拟策略守护台
- **策略健康度仪表盘**：展示所有策略的完整性（入场/出场/风控/指标/市场五维绿/红点）、置信度、类型、目标市场、创建时间、完整度百分比
- **风险预警面板**：风险等级（低/中/高/极高）+ 5个关键指标卡片（总收益率/最大回撤/胜率/交易次数/夏普比率）+ 预警事项列表
- **验收结果面板**：AcceptanceAgent总分 + 通过/未通过标签 + 7项检查明细（passed ✓/warning ⚠/failed ✗）
- **内容验收面板**：ContentAcceptanceAgent 一键自检全站（9项：六大模块/11Agent/免责声明/回测假设边界/风险提示/新手引导/措辞中性化/图表引擎/行情数据），输出评分与逐项明细
- 切换到守护台标签时自动刷新数据

### 7. 风险合规 / 新手引导 / 内容验收（v9 新增，回应评审反馈）
**背景**：评审建议「突出风险提示与回测假设边界，避免用户把策略输出误解成投资建议」。本轮据此迭代：
- **P0 全局免责**：底部常驻免责条 `#disclaimerBar` + 首次进入声明弹窗 `#disclaimerModal`（localStorage `qs_disclaimer_ack` 记忆）
- **P0 回测假设与边界卡片** `#backtestAssumptions`：回测结果区常驻，披露同根收盘价成交 / 未计手续费·滑点 / 全仓单标 / 样本内 / 幸存者偏差 / 历史≠未来
- **P1 风险浮出**：原埋在折叠报告内的局限性提到结果区常驻可见
- **P2 措辞中性化**：推荐标的→回测候选标的、买卖点→回测买卖信号；StrategyIntegrator / MarketAnalysis 报告末尾统一附免责行
- **新手引导**：7 步交互式 Tour（`#tourOverlay` + `startTour/tourNext/tourPrev/endTour`），首屏自动 + 🎓 `#qsHelpFab` 重启；localStorage `qs_tour_done`
- **内容验收 Agent**：`ContentAcceptanceAgent(doc,state)` DOM 级 9 项自检，守护台「运行内容验收」按钮 + `#contentAcceptPanel`，实测 100 分通过

---

## Agent 系统架构

| # | Agent | 职责 | 所属模块 |
|---|-------|------|---------|
| 1 | StrategyClassifierAgent | 策略风格分类 | 认知转译 |
| 2 | ParameterExtractorAgent | 参数提取 | 认知转译 |
| 3 | RuleTranslatorAgent | 规则转译 | 认知转译 |
| 4 | StrategyCriticAgent | 策略审查 | 认知转译 |
| 5 | StrategyIntegratorAgent | 策略整合 | 认知转译 |
| 6 | MarketAnalysisAgent | 市场环境分析 | 认知转译 |
| 7 | StockSelectionAgent | 动态选股 | 策略孵化 |
| 8 | TimeframeSelectionAgent | 时间段选股优化 | 策略孵化 |
| 9 | TradingExecutionAgent | 交易执行（回测引擎） | 策略孵化 |
| 10 | AcceptanceAgent | 验收检查 | 策略孵化 |
| 11 | StrategyExpressionAgent | 风格转换+代码生成 | 交易工具表达 |
| 12 | ContentAcceptanceAgent | 全站内容/合规/完整性自检（DOM 级 9 项检查） | 守护台（自检） |

所有Agent支持LLM模式和本地启发式双模式，通过 `_safeCallLLM` 统一调用（15秒超时）。

---

## 技术架构

### 前端
- 单文件HTML应用 + 独立 `agents.js` Agent系统
- Tailwind CSS (CDN) + 自定义CSS变量体系（深色科技风主题）
- Chart.js (CDN) 用于权益曲线
- Canvas自绘K线图（缩放/拖拽/买卖标记）
- Google Fonts (Noto Sans SC + JetBrains Mono)

### 服务器
- `server.js` — Node.js原生HTTP服务器（无外部依赖）
  - 静态文件服务
  - POST /api/save-data（数据持久化）
  - 路径遍历防护 + 文件写入安全校验
  - CORS完善 + no-cache设置
- `start.bat` / `start.ps1` — 一键启动（端口检测、自动打开浏览器）

### 数据层
- **本地JSON数据库**: `market_data/` 目录（293 MB）
  - `us-stock.json` — 20个美股标的
  - `crypto.json` — 8个加密货币（UNI-USD已永久移除）
  - `a-stock.json` — 10个A股标的
  - `forex.json` — 8个外汇对
  - `commodity.json` — 8个商品期货
  - `market_meta.json` — 全市场标的元数据（30KB，页面初始化加载）
  - `market_sentiment_light.json` — 预计算情绪数据
- **数据格式**: OHLCV
- **时间范围**: 2020-06-01 至 2026-06-25
- **数据获取优先级**: 本地MarketDB → /api/yahoo-proxy(VPN隧道) → CORS代理 → Sina(仅A股)
- **VPN代理**: 127.0.0.1:7890 (HTTP CONNECT隧道)
- **页面加载**: 先加载meta(30KB) → 回测时按需加载对应市场数据

### LLM集成
- **提供商**: 智谱AI(GLM-4-Flash免费) / OpenRouter / OpenAI / Anthropic
- **API Key**: Base64+偏移混淆加密存储
- **无API Key**: 所有Agent均支持本地启发式分析，功能完整可用

---

## 关键技术特性
- MACD/EMA 迭代算法 O(n)
- 时间索引 O(1) 查找（symTimeIndex Map）
- Toast通知系统（最多5条同时）
- Canvas K线图自绘引擎（缩放/拖拽/买卖标记）
- 迷你K线图卡片（requestAnimationFrame延迟渲染确保布局完成）
- Agent详细报告面板（折叠展开）
- 风险合规设计（全局免责弹窗+底部常驻条 / 回测假设边界卡片 / 措辞中性化）
- 内容验收 Agent（DOM 级 9 项合规与完整性自检）
- 新手引导（7 步交互式 Tour）

---

## 文件结构

```
Competition/
├── quantswarm_demo.html      # 主应用（HTML+CSS+JS）
├── agents.js                 # 11个核心Agent + 内容验收Agent
├── server.js                 # Node.js HTTP服务器
├── start.bat                 # Windows一键启动
├── start.ps1                 # PowerShell启动（端口检测+自动开浏览器）
├── package.json              # 项目配置
├── README.md                 # 项目说明文档
├── handoff.md                # 本文件
├── market_data/              # 本地市场数据（293 MB）
│   ├── market_meta.json      # 全市场标的元数据
│   ├── market_sentiment_light.json  # 预计算情绪数据
│   ├── us-stock.json         # 美股
│   ├── crypto.json           # 加密货币
│   ├── a-stock.json          # A股
│   ├── forex.json            # 外汇
│   └── commodity.json        # 商品期货
├── scripts/
│   ├── update-market-data.js # 数据更新脚本（--full全量 / 增量）
│   └── build-sentiment-light.js  # 情绪数据计算脚本
└── acceptance_agent.py        # Python验收代理（备用）
```

---

## 使用说明

### 启动（推荐）
1. 双击 `start.bat` 或 `start.ps1`
2. 浏览器自动打开 `http://localhost:8080/quantswarm_demo.html`
3. 页面加载meta数据（~30KB），回测时按需加载市场数据

### 完整流程
1. **认知转译台** → 输入交易认知 → 6个Agent协作分析 → 生成策略
2. **策略孵化器** → 选择策略 → AI自动选股 → 回测 → 查看K线图+权益曲线+验收结果
3. **跨市场验证室** → 验证策略在5大市场的表现
4. **交易工具表达实验室** → 转换策略风格 / 生成多语言代码
5. **模拟策略守护台** → 查看策略健康度、风险预警、验收结果

### API配置（可选）
在设置面板填入API Key即可启用LLM深度分析，无API Key时全部功能正常可用。

---

## 已知问题与修复历史

| 问题 | 原因 | 修复方案 |
|------|------|----------|
| Yahoo Finance国内不可用 | 被墙 | VPN HTTP CONNECT隧道代理 |
| Alpha Vantage限速 | 免费版25次/天 | 完全移除，改用Yahoo+Sina |
| A股数据文件过大(156MB) | 10个标的6年日频 | 按需加载，不一次性加载 |
| MACD/EMA递归O(n²) | 递归调用 | 改为迭代算法O(n) |
| innerHTML覆盖DOM元素 | 错误使用innerHTML | 独立#backtestError容器 |
| Toast无限累积 | 无数量限制 | 最多5条同时 |
| 跨市场验证重复输出 | 多个同名策略 | 按名称去重保留最新 |
| 时间段选股评分相同 | symbolScoreMap为空 | 传递评分对象而非字符串数组 |
| COMP-USD数据获取失败 | 本地+网络均不可用 | fetchRealData返回null，调用方跳过 |
| 迷你K线图不显示 | getBoundingClientRect返回0 | requestAnimationFrame延迟+Math.max兜底 |
| K线图首次不显示 | 同上 | Math.max(rect.width, 300)兜底 |
| K线图布局靠左 | left margin仅10px | 改为55px与右侧对称 |
| 守护台空壳 | 未实现功能 | 补全三区块（健康度/风险/验收） |
| const重复声明 | 编辑引入重复变量 | 移除重复声明 |
| 数据完整性验收失败 | 未跑认知转译时marketAnalysis为空 | AcceptanceAgent细化检查描述 |
| 内容验收"风险提示"误判失败 | 回测区初始display:none，body.innerText漏检隐藏文案 | 改用元素textContent检测（含隐藏） |
