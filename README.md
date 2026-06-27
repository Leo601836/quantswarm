# QuantSwarm - 多智能体协作量化策略平台

> 基于 11 个独立 AI Agent 协作的量化策略全链路平台，将主观交易认知转化为可执行、可回测、可验证的量化策略。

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

## 技术架构

```
quantswarm_demo.html    -- 主应用（单文件 HTML + CSS + JS）
agents.js               -- 11 个独立 Agent（支持 LLM + 本地双模式）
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

## 关键技术特性
- K 线图自绘引擎（缩放、拖拽、买卖标记、发光效果）
- MACD/EMA 迭代算法 O(n)
- 时间索引 O(1) 查找（symTimeIndex Map）
- Toast 通知系统（最多 5 条同时）
- 数据持久化 API（POST /api/save-data）
- VPN 代理隧道（Yahoo Finance）
