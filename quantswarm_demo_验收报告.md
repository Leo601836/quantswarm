# QuantSwarm 量化交易研究站 -- 全面验收测试报告

**文件**: `d:\PhD\Trea AI\Competition\quantswarm_demo.html` (5221行)
**测试日期**: 2026-06-26
**测试范围**: 数据层、回测引擎、选股逻辑、映射表、情绪雷达、跨市场验证、UI/交互、潜在Bug

---

## 1. 数据层验收

### 1.1 MarketDB / MarketDBMeta / MarketDBFullyLoaded 初始化和延迟加载

**结论: ✅ 通过**

- `MarketDB`（行1316）、`MarketDBLoaded`（行1317）、`MarketDBMeta`（行1318）、`MarketDBFullyLoaded`（行1319）四个全局缓存对象定义清晰，职责分明：
  - `MarketDB`: 存储实际数据
  - `MarketDBLoaded`: 标记市场是否已加载（元数据或完整数据）
  - `MarketDBMeta`: 存储轻量元数据（标的列表+日期信息）
  - `MarketDBFullyLoaded`: 标记哪些市场已完整加载OHLCV数据

- `preloadAllMarketData()`（行1430）先加载 `market_meta.json` 轻量文件，只注入标的列表和空数组占位（行1447），避免一次性加载大JSON。元数据加载失败时回退到 `loadMarketMetaOnly()`（行1496），使用正则提取键名（行1506），避免解析完整JSON。

- `ensureMarketDataLoaded()`（行1522）在回测时按需加载完整市场数据，设置 `MarketDBFullyLoaded` 标志。逻辑正确。

### 1.2 findLocalData / findMarketForSymbol / getAvailableSymbols / ensureMarketDataLoaded

**结论: ✅ 通过**

- `findLocalData(symbol)`（行1685）：遍历所有市场，找到数据长度 > 0 的标的则返回。若数据为空数组且市场已完整加载，则返回 null（标的不存在）。若为空数组占位（延迟加载模式），返回 null。逻辑完整。
- `findMarketForSymbol(symbol)`（行1699）：遍历所有市场查找标的所在市场ID，使用 `hasOwnProperty` 检查，正确。
- `getAvailableSymbols(marketId)`（行1986）：过滤出有实际 OHLCV 数据的标的（`data.length > 0`），排除空数组占位。正确。
- `ensureMarketDataLoaded(marketId)`（行1522）：先检查 `MarketDBFullyLoaded`，未加载则 fetch 完整数据。路径尝试完整（./market_data/xxx.json、market_data/xxx.json、绝对路径）。

### 1.3 fetchRealData 的数据获取流程

**结论: ⚠️ 有风险**

- 数据获取优先级正确：本地数据库 -> 本地服务器代理 Yahoo Finance -> Yahoo Finance CORS 代理 -> 新浪财经。
- **风险点1（行1878）**: `const lastDate = filtered[filtered.length - 1].time || filtered[filtered.length - 1].date;` 假设数据对象有 `time` 字段，但本地数据库中数据可能只有 `date` 字段。有 fallback 到 `date`，但后续 `new Date(lastDate)` 对 `time` 格式（如 `"2024-01-01"`）可以正确解析，因此实际无大碍。
- **风险点2（行1929-1933）**: Yahoo 代理数据的时间戳处理：`const data = ts.map(...).filter(...).reverse()`。先 reverse 是因为 Yahoo 返回的时间戳是从旧到新，而后续回测需要从旧到新，这里先 reverse 后又用 filter，顺序正确。但如果 `ts` 为空数组则不会出错。
- **风险点3（行1964）**: 新浪财经的正则 `/^\d{6}\.(SS|SZ|ss|sz)?$/`，这是针对 A 股代码格式的。如果用户输入 `600519.SS` 能匹配；如果是纯 `600519` 则不匹配（缺少 `.`）。这不是 bug 但可能遗漏部分格式。

### 1.4 market_sentiment_light.json 的加载逻辑

**结论: ✅ 通过**

- `initSentimentRadarAsync()`（行4343）先检查 `_lightLoaded` 缓存标志避免重复加载。
- 先尝试加载轻量文件（行4356-4375），将数据注入 `MarketDB`（行4364-4369）。
- 若轻量文件加载失败，回退到逐个市场 `ensureMarketDataLoaded`（行4381-4386）。
- 加载完成后设置缓存标志并调用 `calculateAllSentimentData()`。

---

## 2. 回测引擎验收

### 2.1 单标的模式

**结论: ⚠️ 有风险**

- 入口在 `runBacktest()` 行2661。当 `symbolsToTest.length === 1` 时进入单标的模式（行2866）。
- **风险点（行2721）**: `data = await fetchRealData(symbol, start, end, timeframe)` -- 这里的 `symbol` 来自 `document.getElementById('backtestSymbol').value || 'AAPL'`（行2663），但后续在 AI 模式下 `symbolsToTest` 可能被完全替换为全市场选股结果（行2841 `symbolsToTest = topSymbols.map(s => s.symbol)`），此时 `symbolsToTest[0]` 可能不再是用户输入的 `symbol`。然而在行3003-3004有保护：`if (sym === symbol && data) { symData = data; }`，这意味着如果第一个选出的标的恰好等于 `symbol`，就复用已获取的 `data`，否则重新 fetch。在单标的模式下不会走到这里（因为 `symbolsToTest.length === 1` 的分支在多标的分支之前）。

### 2.2 多标的共享资金池模式

**结论: ✅ 通过**

- 多标的分支在行2997。预加载所有标的数据（行3000-3017），对获取失败的标的有 `error` 标记（行3012、3015）。
- 构建统一时间轴（行3046-3050）：合并所有标的的时间戳，排序后逐日遍历。
- 共享资金池模式在遍历期间正确维护 cash、position/positions 变量。

### 2.3 全仓模式 vs 仓位管理模式

**结论: ✅ 通过**

- **全仓模式** (`!risk.hasPositionMgmt`)：单标的用 `position`（数字，行2878）/ 多标的用 `position`（对象，行3054 `{symbol, shares, entryPrice, highestPrice}`）。逻辑清晰：
  - 多标的全仓模式（行3063-3121）：每次只持有一个标的（`position` 为单个对象或 null）。卖出后才允许买入新标的。
  - **关键保护（行3078）**: 卖出后 `position = null`，确保下一个时间步才能买入新标的。

- **仓位管理模式** (`risk.hasPositionMgmt`)：使用 `positions` 数组。单标的模式（行2877 `let positions = []`）/ 多标的模式（行3055 `let positions = []`）。每笔买入占用 cash 的一定比例（`risk.positionSize || 0.3`），支持同时持有多个标的。

### 2.4 止损止盈 ATR 动态追踪逻辑

**结论: ⚠️ 有风险**

- 止损止盈使用 **最高价追踪** 而非 ATR：
  - 行2955-2957（单标的全仓）: `trailingStop = highestPrice * (1 - risk.stopLoss)` / `takeProfitPrice = entryPrice * (1 + risk.takeProfit)`
  - 行2901-2903（单标的仓位管理）: 同上逻辑
  - 行3070-3072（多标的全仓）: 同上逻辑
  - 行3131-3133（多标的仓位管理）: 同上逻辑

- **问题**: 代码注释和 UI 描述为"ATR动态追踪"，但实际实现是"固定百分比 + 最高价回撤追踪"（Trailing Stop based on highest high），并非基于 ATR 指标的动态止损。`risk.stopLoss` 和 `risk.takeProfit` 是从策略文本中解析出的固定百分比（如5%、15%），并非根据 ATR 动态计算的值。
- **影响**: 功能语义与描述不完全一致，但逻辑本身无错误，最高价追踪是一种有效的止损策略。

### 2.5 Equity 曲线计算

**结论: ✅ 通过**

- 单标的：每根bar计算 `currentEquity = cash + position * bar.close`（行2889-2890），推入 equity 数组。正确。
- 多标的：使用最后已知价格处理跨市场交易日不匹配（行3181-3197），避免 equity 跳零。正确。
- 最终权益计算（行2972-2976 单标的 / 行3207-3217 多标的）：包含未平仓持仓的市值。

### 2.6 全仓模式是否可能同时持有两只标的

**结论: ✅ 不会**

- 单标的全仓模式（行2934-2968）：`position === 0` 时买入，`position > 0` 时只检查止损。全仓一次只能持有一个 position。
- 多标的全仓模式（行3063-3121）：`position` 是单个对象或 null。`!position` 时扫描买入（行3084），买入后 `position` 有值。下一个时间步先检查止损（行3066-3081），卖出后 `position = null`，然后才能再次买入。逻辑保证同一时间只有一个持仓。

---

## 3. 选股逻辑验收

### 3.1 AI 自动选股

**结论: ✅ 通过**

- AI 选股逻辑在行2733-2853：
  1. 确定目标市场（行2735-2742）：优先使用策略的 `markets` 字段，否则全市场。
  2. 从 `MarketDB` 读取所有标的（行2744-2757），包括空数组占位（延迟加载模式）。
  3. 去重（`seenSymbols` Set）。
  4. 评分排序（行2773-2826）：综合近期收益率（30%）、趋势强度（25%）、RSI动量（25%）、波动率（20%）。
  5. 策略条件硬过滤（行2812-2826）。
  6. 排序后取前50（行2840）。
  7. 更新 `AppState.confirmedSymbols`（行2844）。

### 3.2 策略条件硬过滤

**结论: ✅ 通过**

- 从策略文本解析方向性条件（行2763-2771），使用正则匹配上升/下降/RSI/波动率关键词。
- 硬过滤（行2813-2820）：上升趋势要求但处于下降趋势 -> 过滤；RSI要求超卖但RSI偏高 -> 过滤等。逻辑正确。
- 过滤后记录原因（`filterReasons`），但注意评分时 `symbolScores` 返回值中，延迟加载模式下的标的不含 `filterReasons` 字段（行2782 vs 行2825），不过后续只用 `filtered` 标志，不影响功能。

### 3.3 延迟加载模式下的评分处理

**结论: ⚠️ 有风险**

- 行2776-2782：当 `dbData` 为 null 或长度 < 30 时（延迟加载模式下数据未加载），使用元数据做简单评分：`score: count > 0 ? 0.1 : 0`。
- **风险**: 在延迟加载模式下，几乎所有标的的 `score` 都约为 0.1，无法通过收益率/趋势/动量/波动率等因子有效区分标的。排序结果基本随机，仅靠元数据中的 `count`（记录条数）有微小区分。
- **影响**: 选股质量在延迟加载模式下大幅下降，但不影响功能正常运行。评分后仍取前50进行回测，回测时会通过 `fetchRealData` 按需加载完整数据。

### 3.4 用户指定模式

**结论: ✅ 通过**

- 用户指定模式下（行2854-2858），`symbolsToTest = [symbol]`（初始值，行2730），直接使用输入框中的标的代码。
- `AppState.confirmedSymbols` 被设置为 `[symbol]`，更新UI显示。

### 3.5 选股结果与回测标的列表一致性

**结论: ✅ 通过**

- AI模式下：选股完成后 `symbolsToTest = topSymbols.map(s => s.symbol)`（行2841），`AppState.confirmedSymbols = symbolsToTest`（行2844）。后续回测使用 `symbolsToTest`。一致。
- 用户模式下：`symbolsToTest = [symbol]`（行2730 初始值，未被修改），`AppState.confirmedSymbols = symbolsToTest`（行2856）。一致。

---

## 4. 映射表验收

### 4.1 updatePeriodMappingFromTrades 函数

**结论: ✅ 通过**

- 函数在行2504-2659。从交易记录中按持仓阶段划分时间段：
  1. 买入开始新周期，卖出结束周期（行2522-2567）。
  2. 全仓模式下，买入不同标的时先结束上一个周期（行2524-2533）。
  3. 使用 `symbols`（当前持有）和 `allSymbols`（曾持有）两个 Set 区分。
  4. 未平仓周期用 equity 最后日期结束（行2570-2573）。

### 4.2 买入不同标的时是否正确拆分周期

**结论: ✅ 通过**

- 行2524-2533：全仓模式下，如果当前周期已有持仓且买入的是不同标的（`prevSymbol !== t.symbol`），先结束旧周期（设 endTime，push 到 periods），然后开始新周期。逻辑正确。

### 4.3 短周期合并（<5天）时是否检查标的相同

**结论: ✅ 通过**

- 行2581-2604：合并短周期时，检查 `prevSymbols` 和 `currSymbols` 是否完全一致（行2591 `sameSymbols`）。只有标的完全相同的短周期才合并（行2592-2596），不同标的的短周期保留为独立周期（行2597-2599）。

### 4.4 全仓模式下映射表每个周期是否只包含一只标的

**结论: ✅ 基本正确，有一个边缘情况**

- 由于全仓模式每次只能持有一只标的（前面已验证），且买入不同标的时会拆分周期，因此正常情况下每个周期只有一只标的。
- **边缘情况**: 如果用户指定模式下单标的回测，所有交易都不带 `symbol` 字段（单标的的 trades 没有 `symbol` 属性，行2908/2963），`t.symbol` 为 undefined。在 `updatePeriodMappingFromTrades` 中，行2554 `currentPeriod.trades.filter(st => st.type === 'sell' && st.symbol === t.symbol)` 中 `t.symbol` 为 undefined，对于单标的回测的 sell 交易，`st.symbol` 也为 undefined，所以 `st.symbol === t.symbol` 为 true。功能上不受影响，但映射表中标的显示为空。

### 4.5 渲染逻辑

**结论: ⚠️ 有风险**

- **表头与列数不匹配**: 原始 HTML 中的表头有3列（行375-377）："时间段"、"选股逻辑"、"推荐标的"。但 `updatePeriodMappingFromTrades` 在行2656动态替换表头为4列："持仓时间段"、"Agent 判断"、"实际持仓标的"、"阶段收益"。而渲染的每行有4个 `<td>`（行2644-2653），与替换后的4列表头匹配。
- **但**: 初始状态下表头是3列（行375-377），`colspan="3"` 的占位行与3列表头一致。回测后动态替换为4列，行数匹配。功能正确，只是用户在回测前看到3列、回测后变成4列，有一个小的视觉跳变。

---

## 5. 情绪雷达验收

### 5.1 initSentimentRadar / initSentimentRadarAsync 加载逻辑

**结论: ✅ 通过**

- `initSentimentRadar()`（行4339）是同步入口，调用 `initSentimentRadarAsync()`。
- 异步函数有缓存机制（`_lightLoaded` 标志，行4345），避免重复加载。
- 加载流程：轻量文件 -> 回退到逐市场完整加载。
- 加载完成后调用 `calculateAllSentimentData()`、`renderMarketSentimentChart()`、`updateSentimentStatusPanel()`、`renderStockSentimentChart()`。
- 切换到情绪tab时也会调用 `initSentimentRadar()`（行710），有缓存不会重复加载。

### 5.2 calculateAllSentimentData

**结论: ✅ 通过**

- 行4398-4443：对5个市场（A股/美股/加密/外汇/商品）各选一个代表性标的计算情绪时间序列。
- 使用30日滑动窗口计算 RSI、5日涨跌幅、年化波动率。
- 综合情绪公式：`score = 50 + (RSI-50)*0.5 + change5d*200 - vol*30`，范围裁剪到 [0, 100]。
- 默认显示最近90天（行4442）。

### 5.3 日期范围选择器

**结论: ✅ 通过**

- 左移/右移按钮（行4561-4587）以当前窗口的30%为步长移动。
- 重置按钮（行4589-4599）恢复到最近90天。
- 日期范围文本实时更新（行4507）。
- 个股情绪的日期范围通过 `onStockSentimentDateChange()`（行4679）触发重新渲染。

---

## 6. 跨市场验证验收

### 6.1 runCrossValidation 函数

**结论: ✅ 通过**

- 行3717-3897。支持验证所有策略或单个策略。
- 参数从UI读取：时间、资金、市场类型。
- 嵌套循环：策略 x 市场 x 标的（行3749-3871）。
- 每个标的独立回测（不共享资金池），计算收益率/夏普/最大回撤/胜率。
- 有 try-catch 保护（行3868），失败的标的有 error 标记。
- 结果以卡片形式展示（行3876-3893）。

### 6.2 每个市场10个标的的硬编码列表

**结论: ✅ 通过**

- 行3739-3745：每个市场固定10个标的。
  - crypto: BTC-USD, ETH-USD, XRP-USD 等10个主流加密货币
  - us-stock: AAPL, MSFT, NVDA 等10个大盘股
  - a-stock: 600519.SS(贵州茅台), 000858.SZ(五粮液) 等10个A股蓝筹
  - forex: EURUSD=X, GBPUSD=X 等10个主要货币对
  - commodity: GC=F, SI=F 等10个主要商品期货
- 标的选择合理、有代表性。

### 6.3 验证结果展示

**结论: ✅ 通过**

- 以市场为单位生成卡片（行3876-3892），每个卡片包含表格（标的、收益率、夏普、最大回撤、胜率）和平均收益率汇总。
- 标的失败时显示红色"失败"文字。
- 最终 toast 提示总览（行3896）。

---

## 7. UI/交互验收

### 7.1 策略数据库渲染和策略选择

**结论: ✅ 通过**

- `updateStrategyDB()`（行1244-1257）同时更新 `strategyList` 和 `strategyList2` 两个列表，保持同步。
- `refreshStrategyUI()`（行1259-1265）更新策略列表和下拉选择框（`crossStrategy` 和 `codeStrategyType`）。
- 策略卡片包含：名称、类型、置信度、创建时间、风险参数、指标标签、市场标签。布局清晰。
- 策略可删除（`deleteStrategy`）和启动回测（`startStrategySimulation`）。

### 7.2 Toast 提示

**结论: ⚠️ 有风险**

- Toast 实现（行713-724）：创建 DOM 元素，3秒后自动移除。无上限限制。
- **风险**: 大量快速操作时（如跨市场验证加载50个标的），每个标的都可能触发 toast，可能导致 toast 堆积过多，UI 混乱。
- **具体场景**: AI选股模式下，`fetchRealData` 在本地数据过期时对每个标的显示 warn toast（行1881），如果选中50个标的，可能出现大量 toast。

### 7.3 backtestResult vs backtestPlaceholder 显示切换

**结论: ✅ 通过**

- 初始状态：`backtestResult` display:none（行386），`backtestPlaceholder` 默认显示（行408-410）。
- 回测成功后切换：行3404 `placeholder.style.display = 'none'` + 行3405 `result.style.display = 'block'`。
- 回测异常时切换：行3698-3701 同样切换。
- 全部失败时也正确切换（行3022-3025）并显示失败详情。

### 7.4 回测结果面板指标渲染

**结论: ✅ 通过**

- 四个核心指标卡片：总收益率、夏普比率、最大回撤、胜率（行387-391）。
- 颜色编码：收益率为正显示绿色，为负显示红色（行3407）。
- 多标的模式额外显示每个标的的详细结果卡片（行3544-3581），包含迷你K线图和点击切换主K线图功能。

---

## 8. 潜在Bug和风险

### 8.1 JavaScript 运行时错误

**❌ Bug 1: calculateMACD 递归性能问题**

- **位置**: 行2163-2167
- **问题**: `calculateMACD` 使用递归调用自身计算 DEA：
  ```javascript
  return { dif, dea: dif * 0.2 + (index > 0 ? calculateMACD(data, index - 1).dea : dif) * 0.8, ... };
  ```
  每次调用 `calculateMACD(data, index)` 会递归调用 `calculateMACD(data, index-1)`，时间复杂度 O(n^2)。
- **影响**: 对于1000条数据的标的，MACD计算约需 500,000 次递归调用。在回测中每个时间步都可能调用 MACD，50个标的 x 1000个时间步 = 数亿次递归调用，**会导致浏览器卡死或栈溢出**。
- **严重性**: 高。这是回测中最严重的性能隐患。

**❌ Bug 2: calculateEMA 同样的递归问题**

- **位置**: 行2170-2173
- **问题**: `calculateEMA` 也是递归实现：
  ```javascript
  return data[index].close * multiplier + calculateEMA(data, period, index - 1) * (1 - multiplier);
  ```
  时间复杂度 O(n^2)。
- **影响**: 与 MACD 相同，但稍好一些因为 EMA 只被 MACD 间接调用。

**⚠️ 风险 1: 全部失败时 innerHTML 覆盖 backtestResult**

- **位置**: 行3029-3040
- **问题**: 当所有标的数据获取失败时，直接用 `result.innerHTML = ...` 设置错误信息。后续如果用户不刷新页面再次运行回测，行3405 `result.style.display = 'block'` 虽然能显示结果面板，但行3406-3410 的 `btTotalReturn.textContent` 等元素可能已被 `innerHTML` 覆盖而不再存在于DOM中，导致 `document.getElementById('btTotalReturn')` 返回 null。
- **严重性**: 中。会导致后续回测时报 JavaScript 错误（`Cannot set property 'textContent' of null`），但外层有 try-catch（行3695）可以捕获。

**⚠️ 风险 2: 回测结果 HTML 被 innerHTML 覆盖后指标 DOM 元素丢失**

- **位置**: 行3029 (`result.innerHTML = ...`) 与 行3404-3410 (`document.getElementById('btTotalReturn').textContent = ...`)
- **分析**: 如果第一次回测全部失败，`result.innerHTML` 被替换为错误详情HTML，原来的4个指标卡片（btTotalReturn, btSharpe 等）被移除。第二次回测成功时，行3404-3410试图操作这些已不存在的DOM元素，会抛出 TypeError。
- **严重性**: 中。被 try-catch 捕获但会影响用户体验。

### 8.2 数据加载失败时的降级处理

**结论: ⚠️ 基本完善，有小问题**

- 本地数据加载失败时显示提示栏（行1559-1562），提供重新加载、选择文件夹、选择文件、拖拽文件四种恢复方式。降级完善。
- 联网获取数据时有多数据源回退（本地代理 -> Yahoo CORS代理 -> 新浪财经）。完善。
- **小问题**: `handleManualDataDir`（行1576）和 `handleManualDataFiles`（行1610）手动加载后未设置 `MarketDBFullyLoaded`，只设置了 `MarketDBLoaded`。后续 `ensureMarketDataLoaded` 检查 `MarketDBFullyLoaded`，如果手动加载的是完整数据但未设此标志，可能重复加载。

### 8.3 大数据量下的性能问题

**结论: ❌ 有严重性能问题**

1. **MACD/EMA 递归** (行2163-2173): 如上所述，O(n^2) 复杂度。这是最严重的问题。
2. **多标的统一时间轴遍历** (行3062-3205): 使用 `sortedTimes` 数组逐日遍历，每个时间步内部用 `symData.find(b => b.time === time)` 线性搜索（行3068、3088、3111等），复杂度 O(T * S * D)，其中 T=交易日数, S=标的数, D=每个标的数据量。50个标的 x 1000天 = 50,000次 find 操作，每次 find 在约1000个元素中搜索。总计约 50M 次比较。虽然比 MACD 问题轻，但仍需优化。
3. **选股评分** (行2773-2826): 遍历所有标的计算评分，延迟加载模式下大部分标的的 `findLocalData` 返回 null，开销不大。但如果有完整数据，每个标的需计算30日MA、RSI等，总开销 O(N * 30)。

### 8.4 浏览器兼容性

**结论: ⚠️ 有风险**

- `AbortController`（行1748）：IE 不支持，但 IE 已基本淘汰。
- `Array.from()`、`Set`、`Map`、`Promise`、`async/await`、`?.` 可选链（行3425）、`??` 空值合并（行4512）：需要现代浏览器。Chrome 80+、Firefox 72+、Safari 13.1+ 支持。IE 完全不支持。
- `webkitdirectory` 属性（行163）：非标准属性，Chrome/Edge/Firefox 支持，Safari 支持有限。
- `btoa/atob`（行586-588）：广泛支持。

---

## 整体评估

| 维度 | 评级 | 说明 |
|------|------|------|
| 数据层 | ✅ 通过 | 四级加载机制（元数据/完整数据/本地代理/联网）设计合理，延迟加载和回退处理完善 |
| 回测引擎 | ⚠️ 有风险 | 逻辑正确（全仓/仓位管理/止损止盈），但MACD递归性能是致命问题；止损描述与实现不一致 |
| 选股逻辑 | ⚠️ 有风险 | 评分排序和过滤逻辑正确，但延迟加载模式下评分无法有效区分标的 |
| 映射表 | ✅ 通过 | 周期划分、短周期合并、标的拆分逻辑正确 |
| 情绪雷达 | ✅ 通过 | 加载缓存、情绪计算、日期控制均正确 |
| 跨市场验证 | ✅ 通过 | 标的选择合理，回测逻辑与主回测引擎一致，结果展示清晰 |
| UI/交互 | ⚠️ 有风险 | 策略库/面板切换正确，但Toast可能堆积；全部失败后DOM元素被覆盖导致后续回测报错 |
| 潜在Bug | ❌ 有Bug | MACD/EMA递归O(n^2)性能问题最严重；回测全部失败后DOM覆盖是功能性bug |

### 必须修复的问题

1. **[高优先级] MACD/EMA 递归改迭代**（行2163-2173）：将递归改为迭代（一次遍历计算所有 index 的 EMA 值并缓存），避免 O(n^2) 复杂度。这是影响回测可用性的最关键问题。
2. **[中优先级] 回测全部失败后 DOM 覆盖**（行3029-3040）：改为在 backtestResult 内部创建子容器来显示错误信息，而非直接替换 innerHTML，避免指标 DOM 元素丢失。

### 建议改进

3. 多标的模式中 `symData.find(b => b.time === time)` 改为预构建时间索引 Map，将 O(D) 查找降为 O(1)。
4. 止损描述统一：如果使用最高价回撤追踪，UI 描述应修改为"最高价回撤追踪"而非"ATR动态追踪"，或实际实现 ATR 计算。
5. Toast 加积压限制（最多同时显示5个）。
6. 手动加载数据后同步设置 `MarketDBFullyLoaded` 标志。
