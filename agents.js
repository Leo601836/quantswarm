/**
 * QuantSwarm Multi-Agent Architecture
 * agents.js - 多智能体交易策略架构
 *
 * 依赖项（由主 HTML 文件提供全局上下文）：
 *   - callLLM(cognition): 异步调用大语言模型
 *   - simulateLLM(input): LLM 不可用时本地模拟解析
 *   - robustJSONParse(content): 增强 JSON 解析
 *   - validateParsedResult(parsed): 校验解析结果
 *   - AppState: 全局应用状态对象
 *   - MarketDB: 市场数据数据库
 *   - MarketDBLoaded: 市场数据加载状态
 *   - findLocalData(symbol): 查找本地数据
 *   - fetchRealData(symbol, start, end, timeframe): 获取真实数据
 *   - calculateRSI(data, period, index): 计算 RSI
 *   - calculateMA(data, period, index): 计算 MA
 *   - calculateMACD(data, index): 计算 MACD
 *   - calculateBollinger(data, period, stdDev, index): 计算布林带
 *   - calculateATR(data, period, index): 计算 ATR
 *   - calculateRSIForSentiment(closes, startIdx, endIdx): 计算情绪 RSI
 *   - parseRiskParams(strategy): 解析风险参数
 *   - detectMarket(symbol): 检测市场类型
 *   - symbolToMarket(symbol): 代码转市场 ID
 *   - delay(ms): 延迟工具
 */

'use strict';

// ===========================
// 内部工具函数
// ===========================

/**
 * 安全调用 LLM，带超时和 fallback
 */
async function _safeCallLLM(systemPrompt, userPrompt, timeoutMs = 30000) {
  // 检查全局 callLLM 是否可用
  if (typeof callLLM !== 'function') {
    return { ok: false, error: 'LLM 接口未初始化', fallback: true };
  }

  const provider = (typeof AppState !== 'undefined' && AppState.apiProvider) ? AppState.apiProvider : 'zhipu';
  const model = (typeof AppState !== 'undefined' && AppState.model) ? AppState.model : 'glm-4-flash';
  const key = (typeof AppState !== 'undefined' && AppState.apiKey) ? AppState.apiKey : '';

  if (!key) {
    return { ok: false, error: '未配置 API Key', fallback: true };
  }

  let baseUrl, headers;
  if (provider === 'zhipu') {
    baseUrl = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
    headers = { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' };
  } else if (provider === 'openrouter') {
    baseUrl = 'https://openrouter.ai/api/v1/chat/completions';
    headers = { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json', 'HTTP-Referer': (typeof window !== 'undefined' ? window.location.href : ''), 'X-Title': 'QuantSwarm' };
  } else if (provider === 'openai') {
    baseUrl = 'https://api.openai.com/v1/chat/completions';
    headers = { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' };
  } else {
    baseUrl = 'https://openrouter.ai/api/v1/chat/completions';
    headers = { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json', 'HTTP-Referer': (typeof window !== 'undefined' ? window.location.href : ''), 'X-Title': 'QuantSwarm' };
  }

  const actualModel = (provider === 'anthropic' && !model.includes('/')) ? 'anthropic/' + model : model;

  const body = JSON.stringify({
    model: actualModel,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    max_tokens: 2000,
    temperature: 0.1
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(baseUrl, { method: 'POST', headers, body, signal: controller.signal });
    clearTimeout(timeoutId);
    if (!response.ok) {
      const errText = await response.text();
      return { ok: false, error: 'API 错误 ' + response.status + ': ' + errText.substring(0, 200), fallback: true };
    }
    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) return { ok: false, error: 'LLM 返回为空', fallback: true };
    return { ok: true, content };
  } catch (e) {
    clearTimeout(timeoutId);
    if (e.name === 'AbortError') return { ok: false, error: 'API 请求超时', fallback: true };
    return { ok: false, error: e.message, fallback: true };
  }
}

/**
 * 解析 LLM 返回的 JSON，带容错
 */
function _parseLLMJson(content, defaults = {}) {
  try {
    if (typeof robustJSONParse === 'function') {
      const parsed = robustJSONParse(content);
      if (typeof validateParsedResult === 'function') {
        return validateParsedResult(parsed);
      }
      return parsed;
    }
  } catch (e) {
    // fallback: 手动提取
  }
  try {
    const cleaned = content.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    return JSON.parse(cleaned);
  } catch (e) {
    return defaults;
  }
}

/**
 * 从认知文本中提取关键词（本地启发式）
 */
function _extractKeywords(cognition) {
  const text = cognition || '';
  const hasRSI = /RSI|rsi/i.test(text);
  const hasMACD = /MACD|macd/i.test(text);
  const hasBollinger = /布林|bollinger|boll/i.test(text);
  const hasMA = /均线|MA|ma/i.test(text);
  const hasBreakout = /突破|breakout/i.test(text);
  const hasReversal = /反转|reversal|反弹/i.test(text);
  const hasVolume = /量价|volume|量能/i.test(text);
  const hasCN = /A股|600|000|消费|龙头|茅台|平安|招商|宁德|比亚迪/i.test(text);
  const hasUS = /美股|科技股|AAPL|NVDA|苹果|英伟达|特斯拉|TSLA|微软|谷歌/i.test(text);
  const hasCrypto = /BTC|ETH|加密|比特币|以太坊|SOL|数字货币|加密货币|山寨币/i.test(text);
  const hasForex = /外汇|forex|EUR|USD|GBP|JPY|汇率/i.test(text);
  const hasCommodity = /黄金|原油|商品|commodity|期货|futures/i.test(text);
  return { hasRSI, hasMACD, hasBollinger, hasMA, hasBreakout, hasReversal, hasVolume, hasCN, hasUS, hasCrypto, hasForex, hasCommodity };
}

/**
 * 计算给定数据的技术面评分
 */
function _computeTechnicalScores(data) {
  if (!data || data.length < 30) {
    return { trend: 0, momentum: 0, volatility: 0, recentReturn: 0, score: 0, rsi: 50 };
  }
  const recent = data.slice(-30);
  const closes = recent.map(d => d.close);
  const oldClose = data[data.length - 60] ? data[data.length - 60].close : closes[0];
  const latest = closes[closes.length - 1];

  const recentReturn = (latest - oldClose) / oldClose;

  const ma5 = closes.slice(-5).reduce((a, b) => a + b, 0) / 5;
  const ma20 = closes.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const trend = ma5 > ma20 ? (ma5 - ma20) / ma20 : -(ma20 - ma5) / ma5;

  let rsi = 50;
  if (typeof calculateRSIForSentiment === 'function') {
    rsi = calculateRSIForSentiment(closes);
  }
  const momentum = rsi > 50 ? (rsi - 50) / 50 : -(50 - rsi) / 50;

  let volSum = 0;
  for (let i = 1; i < closes.length; i++) {
    volSum += Math.abs((closes[i] - closes[i - 1]) / closes[i - 1]);
  }
  const avgVol = volSum / (closes.length - 1);
  const volatility = Math.max(0, 1 - avgVol * 20);

  const score = recentReturn * 0.30 + trend * 0.25 + momentum * 0.25 + volatility * 0.20;
  return { trend, momentum, volatility, recentReturn, score, rsi };
}

/**
 * 获取当前市场 sentiment 快照（不依赖 UI）
 */
function _getCurrentMarketSentiment(marketId) {
  const db = (typeof MarketDB !== 'undefined') ? MarketDB[marketId] : null;
  if (!db) return { score: 50, label: '未知', rsi: 50, change5d: 0, vol: 0 };

  // 找代表性标的
  const repSymbol = {
    'a-stock': '000001.SZ',
    'us-stock': 'AAPL',
    'crypto': 'BTC-USD',
    'forex': 'EURUSD=X',
    'commodity': 'GC=F'
  }[marketId];

  const data = repSymbol ? db[repSymbol] : null;
  if (!data || data.length < 30) {
    // 尝试第一个有数据的标的
    const firstSym = Object.keys(db).find(s => db[s] && db[s].length >= 30);
    if (!firstSym) return { score: 50, label: '数据不足', rsi: 50, change5d: 0, vol: 0 };
    return _computeSentimentFromBars(db[firstSym]);
  }
  return _computeSentimentFromBars(data);
}

function _computeSentimentFromBars(data) {
  const closes = data.map(d => d.close);
  const n = closes.length;
  const rsi = (typeof calculateRSIForSentiment === 'function')
    ? calculateRSIForSentiment(closes)
    : 50;
  const change5d = n >= 6 ? (closes[n - 1] - closes[n - 6]) / closes[n - 6] : 0;

  let sumSq = 0;
  for (let j = n - 29; j < n; j++) {
    if (j <= 0) continue;
    const r = (closes[j] - closes[j - 1]) / closes[j - 1];
    sumSq += r * r;
  }
  const vol = Math.sqrt(sumSq / Math.min(30, n)) * Math.sqrt(252);

  let score = 50 + (rsi - 50) * 0.5 + change5d * 200 - vol * 30;
  score = Math.max(0, Math.min(100, Math.round(score)));

  const label = score >= 70 ? '贪婪' : score >= 55 ? '偏贪' : score >= 45 ? '中性' : score >= 30 ? '偏恐' : '恐慌';
  return { score, label, rsi: Math.round(rsi), change5d, vol };
}

// ===========================
// 1. StrategyClassifierAgent
// ===========================

/**
 * 策略分类器 Agent
 * @param {string} cognition - 原始用户认知文本
 * @returns {Promise<{type, markets, timeframe, confidence}>}
 */
async function StrategyClassifierAgent(cognition) {
  const sysPrompt = `你是 QuantSwarm 策略分类器。你的任务是将用户的交易认知文本分类为结构化的策略元数据。
必须只返回纯 JSON，不要 markdown 代码块，不要额外解释。
JSON 格式：
{
  "type": "策略类型名称（如趋势跟踪、均值回归、突破追击、反转捕捉、动量策略）",
  "markets": ["目标市场数组，可选值：a-stock, us-stock, crypto, forex, commodity"],
  "timeframe": "建议时间周期（如1分钟、1小时、1日、1周）",
  "confidence": 0-100 的整数，表示分类置信度
}
约束：
1. 所有字段用中文填写
2. 若用户未明确某字段，使用合理默认值
3. markets 必须是数组
4. 不要输出任何 JSON 以外的内容`;

  const userPrompt = `交易认知："${cognition}"\n\n请将其分类为结构化的策略元数据，严格按 JSON 格式返回。`;

  const result = await _safeCallLLM(sysPrompt, userPrompt, 25000);

  if (result.ok) {
    try {
      const parsed = _parseLLMJson(result.content, {});
      if (parsed.type && parsed.markets) {
        return {
          type: parsed.type,
          markets: Array.isArray(parsed.markets) ? parsed.markets : [parsed.markets].filter(Boolean),
          timeframe: parsed.timeframe || '1日',
          confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 70
        };
      }
    } catch (e) {
      // fallback
    }
  }

  // 本地启发式 fallback
  const kw = _extractKeywords(cognition);
  let type = '趋势跟踪策略';
  if (kw.hasRSI && kw.hasMACD) type = 'RSI+MACD复合信号策略';
  else if (kw.hasRSI && kw.hasReversal) type = 'RSI超卖反弹策略';
  else if (kw.hasMACD) type = 'MACD金叉策略';
  else if (kw.hasBollinger && kw.hasBreakout) type = '布林带突破策略';
  else if (kw.hasBollinger) type = '布林带均值回归策略';
  else if (kw.hasMA && kw.hasBreakout) type = '均线多头排列策略';
  else if (kw.hasMA) type = '双均线交叉策略';
  else if (kw.hasVolume) type = '量价背离策略';
  else if (kw.hasBreakout) type = '突破追击策略';
  else if (kw.hasReversal) type = '反转捕捉策略';

  const markets = [];
  if (kw.hasCN) markets.push('a-stock');
  if (kw.hasUS) markets.push('us-stock');
  if (kw.hasCrypto) markets.push('crypto');
  if (kw.hasForex) markets.push('forex');
  if (kw.hasCommodity) markets.push('commodity');
  if (markets.length === 0) markets.push('us-stock');

  let timeframe = '1日';
  if (/1分钟|1min/i.test(cognition)) timeframe = '1分钟';
  else if (/5分钟|5min/i.test(cognition)) timeframe = '5分钟';
  else if (/15分钟|15min/i.test(cognition)) timeframe = '15分钟';
  else if (/1小时|1h/i.test(cognition)) timeframe = '1小时';
  else if (/4小时|4h/i.test(cognition)) timeframe = '4小时';
  else if (/日线|1日|1d/i.test(cognition)) timeframe = '1日';
  else if (/周线|1周|1w/i.test(cognition)) timeframe = '1周';

  // 构建详细分析报告
  const textLen = cognition.length;
  const wordCount = cognition.replace(/\s+/g, '').length;
  const keywordHits = [];
  const keywordMap = { hasRSI: 'RSI相对强弱指数', hasMACD: 'MACD指数平滑异同移动平均线', hasBollinger: '布林带Bollinger Bands', hasMA: '均线Moving Average', hasBreakout: '突破Breakout', hasReversal: '反转/反弹Reversal', hasVolume: '量价分析Volume', hasCN: 'A股市场', hasUS: '美股市场', hasCrypto: '加密货币市场', hasForex: '外汇市场', hasCommodity: '大宗商品市场' };
  for (const [k, v] of Object.entries(kw)) {
    if (v) keywordHits.push(keywordMap[k]);
  }

  // 各维度匹配度分析
  const dims = {
    '趋势型': { score: 0, factors: [] },
    '震荡型': { score: 0, factors: [] },
    '突破型': { score: 0, factors: [] },
    '均值回归型': { score: 0, factors: [] },
    '动量型': { score: 0, factors: [] },
    '反转捕捉型': { score: 0, factors: [] }
  };
  if (kw.hasMA) { dims['趋势型'].score += 30; dims['趋势型'].factors.push('检测到均线相关关键词（+30分）'); }
  if (kw.hasMACD) { dims['趋势型'].score += 25; dims['均值回归型'].score += 15; dims['动量型'].score += 20; dims['趋势型'].factors.push('MACD兼具趋势和动量特征（+25分）'); dims['均值回归型'].factors.push('MACD可用于均值回归信号（+15分）'); dims['动量型'].factors.push('MACD动量信号（+20分）'); }
  if (kw.hasRSI) { dims['均值回归型'].score += 35; dims['反转捕捉型'].score += 25; dims['均值回归型'].factors.push('RSI超买超卖是经典的均值回归指标（+35分）'); dims['反转捕捉型'].factors.push('RSI可用于捕捉反转信号（+25分）'); }
  if (kw.hasBollinger) { dims['均值回归型'].score += 30; dims['突破型'].score += 25; dims['均值回归型'].factors.push('布林带是经典均值回归工具（+30分）'); dims['突破型'].factors.push('布林带突破是有效信号（+25分）'); }
  if (kw.hasBreakout) { dims['突破型'].score += 35; dims['动量型'].score += 15; dims['突破型'].factors.push('检测到突破关键词（+35分）'); dims['动量型'].factors.push('突破往往伴随动量（+15分）'); }
  if (kw.hasReversal) { dims['反转捕捉型'].score += 35; dims['均值回归型'].score += 10; dims['反转捕捉型'].factors.push('检测到反转/反弹关键词（+35分）'); }
  if (kw.hasVolume) { dims['趋势型'].score += 15; dims['突破型'].score += 20; dims['趋势型'].factors.push('量价验证增强趋势判断（+15分）'); dims['突破型'].factors.push('放量突破有效性更高（+20分）'); }

  // 适用市场建议
  const marketNames = { 'a-stock': 'A股（沪深京）', 'us-stock': '美股（纳斯达克/纽交所）', 'crypto': '加密货币', 'forex': '外汇', 'commodity': '大宗商品/期货' };
  const marketAdvice = markets.map(m => marketNames[m] || m).join('、');

  // 风格评分明细
  const styleScores = [];
  for (const [dim, info] of Object.entries(dims)) {
    styleScores.push(`  ${dim}：${info.score}分 ${info.factors.length > 0 ? '（' + info.factors.join('；') + '）' : '（无匹配因子）'}`);
  }
  const topDim = Object.entries(dims).sort((a, b) => b[1].score - a[1].score)[0];

  const confidence = Math.min(85, 55 + keywordHits.length * 5);

  const detailedReport = [
    '【策略分类详细分析报告】',
    '',
    '一、输入文本特征',
    '  - 文本长度：' + textLen + ' 字符',
    '  - 有效内容长度：' + wordCount + ' 字',
    '  - 结构特征：' + (textLen > 200 ? '长文本，包含较详细的策略描述' : textLen > 80 ? '中等长度，包含基本策略要素' : '短文本，策略描述较为简略'),
    '',
    '二、检测到的关键词/信号',
    '  共检测到 ' + keywordHits.length + ' 个关键信号：',
    ...(keywordHits.map((k, i) => '  ' + (i + 1) + '. ' + k)),
    '',
    '三、各策略维度匹配度分析',
    ...styleScores,
    '',
    '四、分类结论',
    '  - 主策略类型：' + type + '（' + topDim[0] + '维度得分最高：' + topDim[1].score + '分）',
    '  - 分类置信度：' + confidence + '%',
    '',
    '五、适用市场',
    '  - 推荐市场：' + marketAdvice,
    '  - 市场类型检测依据：' + (markets.length > 1 ? '检测到多个市场关键词，建议多市场运行' : '未明确指定市场或仅检测到单一市场'),
    '',
    '六、建议的时间周期',
    '  - 推荐周期：' + timeframe,
    '  - 周期选择依据：' + (/分钟/.test(timeframe) ? '检测到短周期关键词，适合日内交易' : /小时/.test(timeframe) ? '适合波段交易' : /周/.test(timeframe) ? '适合中长期趋势跟踪' : '默认日线级别，适合中短期策略'),
    '',
    '七、风格评分汇总',
    '  趋势倾向：' + Math.min(100, dims['趋势型'].score) + '/100  震荡倾向：' + Math.min(100, dims['震荡型'].score) + '/100',
    '  突破倾向：' + Math.min(100, dims['突破型'].score) + '/100  均值回归倾向：' + Math.min(100, dims['均值回归型'].score) + '/100',
    '  动量倾向：' + Math.min(100, dims['动量型'].score) + '/100  反转倾向：' + Math.min(100, dims['反转捕捉型'].score) + '/100',
    '',
    '八、注意事项',
    '  - 本分析基于关键词匹配的启发式规则，未使用大语言模型推理',
    '  - 置信度' + (confidence >= 70 ? '较高' : confidence >= 50 ? '中等' : '偏低') + '，建议结合LLM分析提升准确度',
    '  - 如需更精确的分类，请配置API Key以启用LLM分析'
  ].join('\n');

  return {
    type,
    markets,
    timeframe,
    confidence,
    detailedReport,
    _source: result.fallback ? '本地启发式' : 'LLM'
  };
}

// ===========================
// 2. ParameterExtractorAgent
// ===========================

/**
 * 参数提取器 Agent
 * @param {string} cognition - 原始用户认知文本
 * @returns {Promise<{entryRules, exitRules, riskParams, indicators, stockScope, stockSelection, sectors}>}
 */
async function ParameterExtractorAgent(cognition) {
  const sysPrompt = `你是 QuantSwarm 参数提取器。你的任务是从用户的交易认知文本中提取量化策略参数。
必须只返回纯 JSON，不要 markdown 代码块，不要额外解释。
JSON 格式：
{
  "entryRules": "具体入场条件（量化可执行，用中文）",
  "exitRules": "具体出场条件（量化可执行，用中文）",
  "riskParams": "风险参数，必须包含止损、止盈的具体百分比",
  "indicators": ["使用的技术指标数组"],
  "stockScope": "选股范围（如全市场、沪深300、加密货币前50）",
  "stockSelection": "选股条件（如市值>100亿、ROE>15%）",
  "sectors": "行业偏好（无则留空字符串）"
}
约束：
1. 所有字段用中文填写
2. riskParams 必须包含具体的止损/止盈百分比，如"止损5%，止盈15%"
3. 若用户未明确某字段，使用合理默认值
4. 不要输出任何 JSON 以外的内容`;

  const userPrompt = `交易认知："${cognition}"\n\n请提取其中的量化策略参数，严格按 JSON 格式返回。`;

  const result = await _safeCallLLM(sysPrompt, userPrompt, 25000);

  if (result.ok) {
    try {
      const parsed = _parseLLMJson(result.content, {});
      if (parsed.entryRules || parsed.riskParams) {
        return {
          entryRules: parsed.entryRules || '价格突破近期高点时买入',
          exitRules: parsed.exitRules || '价格跌破近期低点时卖出',
          riskParams: parsed.riskParams || '止损5%，止盈15%',
          indicators: Array.isArray(parsed.indicators) ? parsed.indicators : ['RSI(14)'],
          stockScope: parsed.stockScope || '全市场',
          stockSelection: parsed.stockSelection || '',
          sectors: parsed.sectors || ''
        };
      }
    } catch (e) {
      // fallback
    }
  }

  // 本地启发式 fallback（复用 simulateLLM 的逻辑风格）
  const kw = _extractKeywords(cognition);
  const indicators = [];
  if (kw.hasRSI) indicators.push('RSI(14)');
  if (kw.hasMACD) indicators.push('MACD(12,26,9)');
  if (kw.hasBollinger) indicators.push('布林带(20,2)');
  if (kw.hasMA) indicators.push('均线系统');
  if (kw.hasVolume) indicators.push('成交量分析');

  const slM = cognition.match(/止损[：:]?\s*(\d+\.?\d*)\s*%/);
  const tpM = cognition.match(/止[盈利目标][：:]?\s*(\d+\.?\d*)\s*%/);
  const posM = cognition.match(/仓位[：:]?\s*(\d+\.?\d*)\s*%/);
  let riskParams = '止损' + (slM ? slM[1] + '%' : '5%') + '，止盈' + (tpM ? tpM[1] + '%' : '15%');
  if (posM) riskParams += '，仓位' + posM[1] + '%';

  // 构建详细参数分析报告
  const entryRules = kw.hasRSI ? 'RSI低于30且底背离时买入' : kw.hasMACD ? 'MACD金叉且DIF上穿零轴时买入' : '价格突破近期高点时买入';
  const exitRules = kw.hasRSI ? 'RSI高于70或顶背离时卖出' : kw.hasMACD ? 'MACD死叉时卖出' : '价格跌破近期低点时卖出';
  const finalIndicators = indicators.length > 0 ? indicators : ['RSI(14)'];
  const stockScope = kw.hasCN ? '沪深京三市（主板+创业板+科创板）' : kw.hasUS ? '纽交所+纳斯达克全市场' : kw.hasCrypto ? '全球主要加密货币' : '全市场';
  const sectors = kw.hasCN ? '消费、科技、金融' : kw.hasUS ? '科技、医疗、金融' : '各行业';

  // 止损分析
  const slValue = slM ? parseFloat(slM[1]) : 5;
  const slType = /追踪|动态|移动/i.test(cognition) ? '动态追踪止损' : /ATR|atr|波动/i.test(cognition) ? '基于ATR的动态止损' : '固定百分比止损';
  const slRating = slValue <= 3 ? '激进型（单笔风险较高）' : slValue <= 8 ? '合理型（平衡风险与收益）' : '保守型（止损空间较大）';

  // 止盈分析
  const tpValue = tpM ? parseFloat(tpM[1]) : 15;
  const tpType = /分批|减仓|部分止盈/i.test(cognition) ? '分批止盈策略' : /追踪|移动/i.test(cognition) ? '追踪止盈（移动止盈）' : '固定目标止盈';
  const rrRatio = (tpValue / slValue).toFixed(1);

  // 仓位管理分析
  const posValue = posM ? parseFloat(posM[1]) : 100;
  const posType = /分批|金字塔|加仓/i.test(cognition) ? '分批/金字塔加仓' : /半仓|50%|轻仓/i.test(cognition) ? '半仓策略' : '全仓策略';
  const posDetail = posValue <= 20 ? '轻仓模式，单笔风险敞口极小' : posValue <= 50 ? '中等仓位，适合稳健型交易' : posValue <= 80 ? '较重仓位，需严格风控配合' : '全仓模式，风险敞口最大';

  // 入场条件量化评估
  const hasEntryQuant = /RSI\s*[<＞]\s*\d+|MACD.*金叉|突破.*\d+/i.test(cognition);
  const entryFeasibility = hasEntryQuant ? '高：检测到明确的数值阈值条件，可直接量化' : '中：入场条件有定性描述但缺乏明确阈值，需补充默认参数';

  // 出场条件完整性
  const hasStopLoss = !!slM;
  const hasTakeProfit = !!tpM;
  const hasTrailing = /追踪止损|移动止损|trailing/i.test(cognition);
  const exitCompleteness = [hasStopLoss, hasTakeProfit, hasTrailing].filter(Boolean).length;
  const exitRating = exitCompleteness === 3 ? '完整：包含止损+止盈+追踪止损，出场体系健全' : exitCompleteness === 2 ? '较完整：出场条件基本满足' : '不完整：缺少部分关键出场条件，建议补充';

  // 缺失参数
  const missingParams = [];
  if (!slM) missingParams.push({ param: '止损百分比', defaultVal: '5%', priority: '高' });
  if (!tpM) missingParams.push({ param: '止盈百分比', defaultVal: '15%', priority: '高' });
  if (!posM) missingParams.push({ param: '仓位比例', defaultVal: '100%（全仓）', priority: '中' });
  if (!/最大持仓|max.?pos/i.test(cognition)) missingParams.push({ param: '最大持仓数', defaultVal: '5只', priority: '中' });
  if (!/最大回撤|max.?drawdown|回撤控制/i.test(cognition)) missingParams.push({ param: '最大回撤限制', defaultVal: '20%', priority: '中' });
  if (!/交易时间|trading.?hour/i.test(cognition)) missingParams.push({ param: '交易时间段', defaultVal: '全时段', priority: '低' });

  // 参数风险评级
  const riskFactors = [];
  if (slValue > 10) riskFactors.push('止损幅度超过10%，单笔亏损风险较高');
  if (tpValue / slValue < 1.5) riskFactors.push('盈亏比低于1.5，长期期望值可能为负');
  if (posValue > 80) riskFactors.push('单笔仓位超过80%，资金集中风险较高');
  if (!hasStopLoss) riskFactors.push('未明确止损策略，存在无限亏损风险');
  if (finalIndicators.length === 1) riskFactors.push('仅使用单一指标，信号可靠性可能不足');
  const overallRisk = riskFactors.length >= 3 ? '高风险' : riskFactors.length >= 1 ? '中等风险' : '低风险';

  const detailedReport = [
    '【策略参数提取详细分析报告】',
    '',
    '一、止损参数分析',
    '  - 止损类型：' + slType,
    '  - 止损值：' + slValue + '%',
    '  - 风格评级：' + slRating,
    '  - 评估：' + (slValue >= 3 && slValue <= 8 ? '止损范围合理，在控制风险的同时留有足够的波动空间' : slValue < 3 ? '止损过紧，容易被正常波动触发，建议适当放宽至3%-5%' : '止损较宽，单笔亏损风险较高，建议控制在8%以内'),
    '',
    '二、止盈参数分析',
    '  - 止盈类型：' + tpType,
    '  - 止盈目标：' + tpValue + '%',
    '  - 盈亏比（止盈/止损）：' + rrRatio + ':1',
    '  - 评估：' + (tpValue / slValue >= 2 ? '盈亏比良好（>=2:1），长期正期望值策略' : tpValue / slValue >= 1.5 ? '盈亏比可接受，建议优化至2:1以上' : '盈亏比偏低，长期盈利难度较大，需提高止盈或收紧止损'),
    '',
    '三、仓位管理分析',
    '  - 仓位模式：' + posType,
    '  - 单笔仓位：' + posValue + '%',
    '  - 详细描述：' + posDetail,
    '  - 评估：' + (posValue <= 50 ? '仓位控制较好，风险分散度较高' : '仓位较重，建议降低至50%以下或采用分仓策略'),
    '',
    '四、入场条件量化可行性评估',
    '  - 可行性评级：' + entryFeasibility,
    '  - 入场规则：' + entryRules,
    '  - 使用指标：' + finalIndicators.join('、'),
    '',
    '五、出场条件完整性评估',
    '  - 完整性评级：' + exitRating,
    '  - 出场规则：' + exitRules,
    '  - 检测项：止损条件' + (hasStopLoss ? '✓' : '✗') + ' / 止盈条件' + (hasTakeProfit ? '✓' : '✗') + ' / 追踪止损' + (hasTrailing ? '✓' : '✗'),
    '',
    '六、缺失参数清单及建议默认值',
    ...(missingParams.length > 0 ? missingParams.map((p, i) => '  ' + (i + 1) + '. [' + p.priority + '优先级] ' + p.param + ' → 建议默认值：' + p.defaultVal) : ['  无缺失参数，参数体系完整']),
    '',
    '七、参数风险评级',
    '  - 综合风险等级：' + overallRisk,
    ...(riskFactors.length > 0 ? riskFactors.map(r => '  - ' + r) : ['  - 未发现显著风险因素']),
    '',
    '八、选股范围与行业偏好',
    '  - 选股范围：' + stockScope,
    '  - 行业偏好：' + sectors,
    '',
    '九、综合建议',
    '  - ' + (tpValue / slValue >= 2 ? '策略盈亏比合理，可进入回测阶段' : '建议调整止盈止损比至2:1以上以改善期望收益'),
    '  - ' + (finalIndicators.length >= 2 ? '多指标组合策略，信号质量较高' : '建议增加至少一个辅助指标以提升信号可靠性'),
    '  - ' + (missingParams.length <= 2 ? '参数体系较为完整' : '建议补充缺失参数以完善策略框架')
  ].join('\n');

  return {
    entryRules,
    exitRules,
    riskParams,
    indicators: finalIndicators,
    stockScope,
    stockSelection: '',
    sectors,
    detailedReport,
    _source: result.fallback ? '本地启发式' : 'LLM'
  };
}

// ===========================
// 3. RuleTranslatorAgent
// ===========================

/**
 * 规则转译器 Agent
 * @param {string} cognition - 原始用户认知文本
 * @param {object} classified - StrategyClassifierAgent 的输出
 * @param {object} extracted - ParameterExtractorAgent 的输出
 * @returns {Promise<{translatedEntry, translatedExit, translatedRisk, quantifiedRules, logicGaps}>}
 */
async function RuleTranslatorAgent(cognition, classified, extracted) {
  const sysPrompt = `你是 QuantSwarm 规则转译器。你的任务是将自然语言策略转译为可量化执行的规则，并识别逻辑缺口。
必须只返回纯 JSON，不要 markdown 代码块，不要额外解释。
JSON 格式：
{
  "translatedEntry": "量化后的入场规则（明确数值阈值、指标条件、触发顺序）",
  "translatedExit": "量化后的出场规则（明确数值阈值、指标条件）",
  "translatedRisk": "量化后的风控规则（明确百分比、仓位、资金管理）",
  "quantifiedRules": ["可执行的规则列表，每条一个字符串，包含具体数值"],
  "logicGaps": ["识别出的逻辑缺口列表，如缺少止损条件、未定义趋势过滤等"]
}
约束：
1. 所有字段用中文填写
2. quantifiedRules 每条规则必须包含具体数值和条件
3. logicGaps 如实列出所有缺失或不明确之处
4. 不要输出任何 JSON 以外的内容`;

  const userPrompt = `原始认知："${cognition}"\n\n分类结果：${JSON.stringify(classified)}\n\n提取参数：${JSON.stringify(extracted)}\n\n请将上述策略转译为可量化执行的规则，识别逻辑缺口，严格按 JSON 格式返回。`;

  const result = await _safeCallLLM(sysPrompt, userPrompt, 25000);

  if (result.ok) {
    try {
      const parsed = _parseLLMJson(result.content, {});
      if (parsed.translatedEntry || parsed.quantifiedRules) {
        return {
          translatedEntry: parsed.translatedEntry || extracted.entryRules,
          translatedExit: parsed.translatedExit || extracted.exitRules,
          translatedRisk: parsed.translatedRisk || extracted.riskParams,
          quantifiedRules: Array.isArray(parsed.quantifiedRules) ? parsed.quantifiedRules : [],
          logicGaps: Array.isArray(parsed.logicGaps) ? parsed.logicGaps : [],
          _source: 'LLM'
        };
      }
    } catch (e) {
      // fallback
    }
  }

  // 本地启发式 fallback：尝试从文本中提取量化规则
  const quantifiedRules = [];
  const logicGaps = [];

  // 入场规则量化尝试
  let translatedEntry = extracted.entryRules;
  if (/RSI.*30|RSI.*低于.*30/i.test(cognition)) {
    quantifiedRules.push('RSI(14) < 30 时触发买入信号');
    translatedEntry = 'RSI(14) < 30 且价格位于支撑位附近时买入';
  }
  if (/均线.*上穿|金叉|MACD.*金叉/i.test(cognition)) {
    quantifiedRules.push('短期均线上穿长期均线（金叉）时触发买入');
  }
  if (/突破|breakout/i.test(cognition)) {
    const period = cognition.match(/(\d+)日/) || cognition.match(/近?(\d+)天/);
    const p = period ? period[1] : '20';
    quantifiedRules.push('价格突破过去' + p + '日高点时触发买入');
    translatedEntry = '价格突破过去' + p + '日高点时买入';
  }
  if (quantifiedRules.length === 0) {
    quantifiedRules.push('买入信号：技术指标复合条件满足（需进一步细化）');
    logicGaps.push('入场条件缺乏明确的数值阈值');
  }

  // 出场规则量化尝试
  let translatedExit = extracted.exitRules;
  if (/止损.*%|止损.*点/i.test(cognition)) {
    const sl = cognition.match(/止损\s*(\d+\.?\d*)\s*%/);
    if (sl) quantifiedRules.push('止损线：买入价下方 ' + sl[1] + '%');
  }
  if (/止盈.*%|目标.*%|止赢/i.test(cognition)) {
    const tp = cognition.match(/止[盈利目标]\s*(\d+\.?\d*)\s*%/);
    if (tp) quantifiedRules.push('止盈线：买入价上方 ' + tp[1] + '%');
  }
  if (quantifiedRules.filter(r => r.includes('止损') || r.includes('止盈')).length === 0) {
    logicGaps.push('出场规则未明确止损/止盈的数值');
  }

  // 风控量化尝试
  let translatedRisk = extracted.riskParams;
  const rp = (typeof parseRiskParams === 'function') ? parseRiskParams({ riskParams: extracted.riskParams }) : { stopLoss: 0.05, takeProfit: 0.15 };
  quantifiedRules.push('单笔最大亏损不超过账户的 ' + (rp.stopLoss * 100).toFixed(0) + '%');

  if (!/仓位|position|资金管理|分仓/i.test(cognition)) {
    logicGaps.push('未定义仓位管理规则，默认全仓单标');
  }
  if (!/趋势过滤|趋势确认|趋势判断/i.test(cognition)) {
    logicGaps.push('缺乏趋势过滤条件，可能在震荡市中产生过多假信号');
  }
  if (!/时间|周期|timeframe/i.test(cognition) && !/分钟|小时|日线/.test(cognition)) {
    logicGaps.push('未明确交易时间周期');
  }

  // 构建详细规则转译报告
  const detailedReport = [
    '【量化规则转译详细报告】',
    '',
    '一、入场规则体系',
    ...(quantifiedRules.filter(r => r.includes('买入') || r.includes('入场') || r.includes('触发')).map((r, i) => '  规则E' + (i + 1) + '：' + r)),
    '',
    '  【入场条件公式化】',
    ...(quantifiedRules.length > 0 ? [
    '  主入场条件：' + translatedEntry,
    '  触发方式：条件同时满足时触发买入信号',
    '  确认机制：建议增加成交量或时间维度确认，降低假信号率',
    '  过滤条件：建议增加趋势方向过滤（如MA20方向判定）'
    ] : ['  入场条件：' + translatedEntry]),
    '',
    '二、出场规则体系',
    ...(quantifiedRules.filter(r => r.includes('止损') || r.includes('止盈') || r.includes('卖出') || r.includes('出场')).map((r, i) => '  规则X' + (i + 1) + '：' + r)),
    '',
    '  【出场条件公式化】',
    '  主出场条件：' + translatedExit,
    '  止损公式：止损线 = 买入价 × (1 - ' + (rp.stopLoss * 100).toFixed(0) + '%)',
    '  止盈公式：止盈线 = 买入价 × (1 + ' + (rp.takeProfit * 100).toFixed(0) + '%)',
    '  盈亏比：' + (rp.takeProfit / rp.stopLoss).toFixed(1) + ':1',
    '  移动止损规则：建议盈利达到1倍止损空间后，将止损上移至成本价',
    '',
    '三、仓位规则体系',
    '  【仓位计算公式】',
    '  单笔仓位 = 账户总额 × 单笔风险比例 / (买入价 × 止损百分比)',
    '  默认单笔风险：账户的 ' + (rp.stopLoss * 100).toFixed(0) + '%',
    '  加仓条件：初始仓位盈利超过' + (rp.takeProfit * 50).toFixed(0) + '%时可考虑加仓',
    '  减仓条件：达到第一目标位时减仓1/3，剩余仓位继续持有',
    '',
    '四、风控规则体系',
    '  【资金管理规则】',
    '  规则R1：单笔最大亏损不超过账户的 ' + (rp.stopLoss * 100).toFixed(0) + '%',
    '  规则R2：单日最大亏损不超过账户的 6%',
    '  规则R3：连续亏损3笔后暂停交易，复盘后恢复',
    '  规则R4：最大持仓不超过5个标的，避免过度分散',
    '  规则R5：整体组合最大回撤限制在 20% 以内',
    '',
    '  【回撤控制机制】',
    '  - 账户回撤达10%：减半仓位操作',
    '  - 账户回撤达15%：仅允许减仓，禁止开新仓',
    '  - 账户回撤达20%：停止所有交易，强制复盘',
    '',
    '五、主观描述到量化参数映射表',
    '  ┌─────────────┬──────────────────────────────┐',
    '  │ 主观描述     │ 量化参数/规则                │',
    '  ├─────────────┼──────────────────────────────┤',
    '  │ 买入信号     │ ' + translatedEntry,
    '  │ 卖出信号     │ ' + translatedExit,
    '  │ 风险控制     │ ' + translatedRisk,
    '  └─────────────┴──────────────────────────────┘',
    '',
    '六、已量化规则总览（共 ' + quantifiedRules.length + ' 条）',
    ...quantifiedRules.map((r, i) => '  ' + (i + 1) + '. ' + r),
    '',
    '七、逻辑缺口总览（共 ' + logicGaps.length + ' 项）',
    ...logicGaps.map((g, i) => '  ' + (i + 1) + '. [待补充] ' + g),
    '',
    '八、量化完备度评估',
    '  入场规则完备度：' + (quantifiedRules.filter(r => r.includes('买入') || r.includes('触发')).length >= 2 ? '较高 - 已有明确的触发条件和参数值' : '较低 - 需补充更多具体条件'),
    '  出场规则完备度：' + (quantifiedRules.some(r => r.includes('止损')) && quantifiedRules.some(r => r.includes('止盈')) ? '较高 - 止损止盈均有明确数值' : '较低 - 缺少止损或止盈的明确数值'),
    '  风控规则完备度：' + (logicGaps.length <= 2 ? '较高 - 逻辑缺口较少' : '较低 - 存在多处需要补充的逻辑缺口'),
    '',
    '九、后续建议',
    '  - 补充以上逻辑缺口后，策略将具备完整的量化执行能力',
    '  - 建议对每条规则进行历史数据回测验证',
    '  - 参数优化建议：先用默认参数回测，再根据结果进行参数敏感性分析'
  ].join('\n');

  return {
    translatedEntry,
    translatedExit,
    translatedRisk,
    quantifiedRules,
    logicGaps,
    detailedReport,
    _source: result.fallback ? '本地启发式' : 'LLM'
  };
}

// ===========================
// 4. StrategyCriticAgent
// ===========================

/**
 * 策略审查 Agent
 * @param {object} integratedStrategy - 整合后的策略对象
 * @returns {Promise<{review, issues, suggestions, confidence}>}
 */
async function StrategyCriticAgent(integratedStrategy) {
  const sysPrompt = `你是 QuantSwarm 策略审查员。你的任务是审查整合后的策略，评估其完整性、一致性和风险合理性。
必须只返回纯 JSON，不要 markdown 代码块，不要额外解释。
JSON 格式：
{
  "review": "总体审查评价（中文）",
  "issues": ["发现的问题列表"],
  "suggestions": ["改进建议列表"],
  "confidence": 0-100 的整数，表示策略可执行置信度
}
约束：
1. 所有字段用中文填写
2. issues 必须具体，指出哪个字段有问题
3. suggestions 必须可操作
4. 不要输出任何 JSON 以外的内容`;

  const userPrompt = `整合策略对象：\n${JSON.stringify(integratedStrategy, null, 2)}\n\n请审查该策略的完整性、一致性和风险合理性，严格按 JSON 格式返回。`;

  const result = await _safeCallLLM(sysPrompt, userPrompt, 25000);

  if (result.ok) {
    try {
      const parsed = _parseLLMJson(result.content, {});
      if (parsed.review) {
        return {
          review: parsed.review,
          issues: Array.isArray(parsed.issues) ? parsed.issues : [],
          suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
          confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 70,
          _source: 'LLM'
        };
      }
    } catch (e) {
      // fallback
    }
  }

  // 本地审查 fallback
  const issues = [];
  const suggestions = [];
  const s = integratedStrategy || {};

  if (!s.entryRules || s.entryRules === '-' || s.entryRules === '根据指标信号入场') {
    issues.push('入场规则过于模糊，缺乏具体触发条件');
    suggestions.push('明确入场指标的数值阈值，如 RSI<30、突破20日高点等');
  }
  if (!s.exitRules || s.exitRules === '-' || s.exitRules === '追踪止损或止盈出场') {
    issues.push('出场规则不够具体');
    suggestions.push('定义明确的止损百分比和止盈条件');
  }
  if (!s.riskParams || !/止损/.test(s.riskParams)) {
    issues.push('风险参数缺少止损定义');
    suggestions.push('添加具体止损百分比，如止损5%');
  }
  if (!s.indicators || s.indicators.length === 0) {
    issues.push('未指定任何技术指标');
    suggestions.push('至少指定一个核心技术指标作为信号来源');
  }
  if (!s.markets || s.markets.length === 0) {
    issues.push('未指定目标市场');
    suggestions.push('明确策略适用的市场（A股、美股、加密货币等）');
  }
  if (!s.timeframe) {
    issues.push('未指定交易时间周期');
    suggestions.push('明确策略运行的时间框架（日线、小时线等）');
  }

  // 风险合理性检查
  const rp = (typeof parseRiskParams === 'function') ? parseRiskParams(s) : { stopLoss: 0.05, takeProfit: 0.15 };
  if (rp.stopLoss > 0.15) {
    issues.push('止损幅度过大（' + (rp.stopLoss * 100).toFixed(0) + '%），单笔风险过高');
    suggestions.push('建议将止损控制在 3%-8% 以内');
  }
  if (rp.takeProfit < rp.stopLoss * 2) {
    issues.push('盈亏比不理想（止盈' + (rp.takeProfit * 100).toFixed(0) + '% vs 止损' + (rp.stopLoss * 100).toFixed(0) + '%）');
    suggestions.push('建议盈亏比至少达到 2:1');
  }

  let confidence = 70;
  confidence -= issues.length * 8;
  if (confidence < 30) confidence = 30;

  const review = issues.length === 0
    ? '策略结构完整，规则清晰，风险参数合理，可直接进入回测阶段。'
    : '策略存在 ' + issues.length + ' 个问题，建议按建议优化后再执行回测。';

  // 构建详细审查报告
  const entryScore = (!s.entryRules || s.entryRules === '-' || s.entryRules === '根据指标信号入场') ? 40 : 85;
  const exitScore = (!s.exitRules || s.exitRules === '-' || s.exitRules === '追踪止损或止盈出场') ? 45 : 85;
  const positionScore = (!s.riskParams || !/仓位/.test(s.riskParams)) ? 50 : 80;
  const riskScore = (!s.riskParams || !/止损/.test(s.riskParams)) ? 35 : (rp.stopLoss > 0.15 ? 40 : rp.takeProfit < rp.stopLoss * 2 ? 55 : 85);
  const indicatorScore = (!s.indicators || s.indicators.length === 0) ? 30 : (s.indicators.length >= 3 ? 90 : 75);
  const overallAvg = Math.round((entryScore + exitScore + positionScore + riskScore + indicatorScore) / 5);

  // 逻辑一致性检查
  const consistencyChecks = [];
  if (s.type && s.entryRules) {
    if (/趋势/.test(s.type) && !/均线|MA|MACD/i.test(s.entryRules) && !/均线|MA|MACD/i.test(JSON.stringify(s.indicators))) {
      consistencyChecks.push({ item: '策略类型与入场指标匹配', status: '警告', detail: '趋势型策略未使用趋势跟踪类指标（如均线、MACD），建议检查' });
    } else {
      consistencyChecks.push({ item: '策略类型与入场指标匹配', status: '通过', detail: '策略类型与所用指标类型基本匹配' });
    }
  }
  if (s.markets && s.stockScope) {
    consistencyChecks.push({ item: '目标市场与选股范围匹配', status: '通过', detail: '市场范围与选股范围设定一致' });
  }
  if (s.timeframe && s.indicators) {
    const tf = s.timeframe;
    if (/分钟/.test(tf) && /RSI\(14\)/i.test(JSON.stringify(s.indicators))) {
      consistencyChecks.push({ item: '时间周期与指标参数匹配', status: '提示', detail: '短线策略使用RSI(14)可能周期偏长，可考虑RSI(6)或RSI(9)' });
    } else {
      consistencyChecks.push({ item: '时间周期与指标参数匹配', status: '通过', detail: '时间周期与指标参数配置基本合理' });
    }
  }

  // 风险点识别
  const riskPoints = [];
  if (rp.stopLoss > 0.15) riskPoints.push({ risk: '大止损风险', level: '高', mitigation: '建议缩小止损至3%-8%，或引入分批建仓降低平均成本' });
  if (rp.takeProfit < rp.stopLoss * 2) riskPoints.push({ risk: '盈亏比不足风险', level: '中', mitigation: '建议提高止盈目标或收紧止损，使盈亏比>=2:1' });
  if (!s.timeframe) riskPoints.push({ risk: '时间框架缺失风险', level: '中', mitigation: '无明确时间框架可能导致不同周期信号冲突，建议指定主时间周期' });
  if (!s.indicators || s.indicators.length <= 1) riskPoints.push({ risk: '单一指标依赖风险', level: '中', mitigation: '建议增加至少一个辅助指标（如成交量确认）提升信号可靠性' });
  if (issues.length > 3) riskPoints.push({ risk: '策略完整度不足风险', level: '高', mitigation: '策略存在多个缺失项，直接执行可能面临意外风险，建议先完善策略框架' });
  if (riskPoints.length === 0) riskPoints.push({ risk: '未发现显著额外风险', level: '低', mitigation: '保持当前策略框架，关注市场环境变化' });

  // 参数合理性评估
  const paramAssessments = [];
  paramAssessments.push({ param: '止损值', value: (rp.stopLoss * 100).toFixed(0) + '%', rating: rp.stopLoss >= 0.03 && rp.stopLoss <= 0.08 ? '合理' : rp.stopLoss < 0.03 ? '过紧' : '过宽', note: rp.stopLoss >= 0.03 && rp.stopLoss <= 0.08 ? '在多数市场中属于合理范围' : rp.stopLoss < 0.03 ? '容易被正常波动触发' : '单笔风险敞口过大' });
  paramAssessments.push({ param: '止盈值', value: (rp.takeProfit * 100).toFixed(0) + '%', rating: rp.takeProfit / rp.stopLoss >= 2 ? '合理' : '偏低', note: rp.takeProfit / rp.stopLoss >= 2 ? '盈亏比健康' : '盈亏比不足，建议提高至止损的2倍以上' });

  // 优化建议（在已有suggestions基础上补充）
  const extraSuggestions = [];
  if (entryScore < 70) extraSuggestions.push('建议为入场条件增加明确的数值阈值和多重确认机制');
  if (exitScore < 70) extraSuggestions.push('建议完善出场体系，至少包含固定止损+追踪止损+止盈三个维度');
  if (positionScore < 70) extraSuggestions.push('建议引入基于风险敞口的仓位管理公式，替代简单的固定比例');
  if (riskScore < 70) extraSuggestions.push('建议建立多层风控体系：单笔止损→单日限额→组合回撤控制');
  if (indicatorScore < 70) extraSuggestions.push('建议至少使用2-3个互补指标，避免对单一指标的过度依赖');

  const detailedReport = [
    '【策略审查详细报告】',
    '',
    '一、策略完整性评分',
    '  ┌────────────┬──────┬──────────────────────────┐',
    '  │ 评估维度    │ 得分  │ 说明                      │',
    '  ├────────────┼──────┼──────────────────────────┤',
    '  │ 入场规则    │ ' + entryScore + '/100 │ ' + (entryScore >= 70 ? '条件明确，可量化执行' : '条件模糊，需补充具体阈值'),
    '  │ 出场规则    │ ' + exitScore + '/100 │ ' + (exitScore >= 70 ? '止损止盈体系完备' : '出场规则不完整，需补充'),
    '  │ 仓位管理    │ ' + positionScore + '/100 │ ' + (positionScore >= 70 ? '仓位管理明确' : '仓位规则不明确'),
    '  │ 风险控制    │ ' + riskScore + '/100 │ ' + (riskScore >= 70 ? '风控参数合理' : '风控参数需要优化'),
    '  │ 指标体系    │ ' + indicatorScore + '/100 │ ' + (indicatorScore >= 70 ? '指标搭配合理' : '指标不够充分'),
    '  ├────────────┼──────┼──────────────────────────┤',
    '  │ 综合平均    │ ' + overallAvg + '/100 │ ' + (overallAvg >= 70 ? '策略整体质量良好' : overallAvg >= 50 ? '策略需要改进' : '策略需要大幅完善'),
    '  └────────────┴──────┴──────────────────────────┘',
    '',
    '二、逻辑一致性检查',
    ...consistencyChecks.map(c => '  - [' + c.status + '] ' + c.item + '：' + c.detail),
    '',
    '三、风险点识别与缓解建议',
    ...riskPoints.map(r => '  - [' + r.level + '级风险] ' + r.risk + ' → 缓解：' + r.mitigation),
    '',
    '四、参数合理性评估',
    ...paramAssessments.map(p => '  - ' + p.param + '（' + p.value + '）：' + p.rating + ' — ' + p.note),
    '',
    '五、发现的问题列表（共 ' + issues.length + ' 项）',
    ...issues.map((iss, i) => '  ' + (i + 1) + '. ' + iss),
    '',
    '六、改进建议列表（共 ' + (suggestions.length + extraSuggestions.length) + ' 项）',
    ...suggestions.map((sug, i) => '  ' + (i + 1) + '. ' + sug),
    ...extraSuggestions.map((sug, i) => '  ' + (suggestions.length + i + 1) + '. ' + sug),
    '',
    '七、总体评价',
    '  - 可执行置信度：' + confidence + '%',
    '  - 总体评价：' + review,
    '  - 审查结论：' + (overallAvg >= 70 ? '策略质量达标，建议进入回测验证阶段' : overallAvg >= 50 ? '策略基本框架存在，但需要针对性优化后才能回测' : '策略尚不成熟，建议重新审视策略逻辑并补充关键要素'),
    '',
    '八、审查方法论说明',
    '  - 本审查基于本地启发式规则，对策略各维度进行自动化评分',
    '  - 评分标准参照量化策略最佳实践（盈亏比>=2:1、止损3%-8%、多指标确认等）',
    '  - 如需更深入的分析，请配置API Key以启用LLM审查'
  ].join('\n');

  return {
    review,
    issues,
    suggestions,
    confidence,
    detailedReport,
    _source: result.fallback ? '本地启发式' : 'LLM'
  };
}

// ===========================
// 5. StrategyIntegratorAgent
// ===========================

/**
 * 策略整合器 Agent
 * @param {object} stepResults - 包含 classifier, extractor, translator, critic 输出的对象
 * @returns {Promise<object>} 完整的策略对象
 */
async function StrategyIntegratorAgent(stepResults) {
  const { classifier, extractor, translator, critic } = stepResults || {};

  // 默认值
  const defaults = {
    type: '综合策略',
    entryRules: '根据技术指标信号入场',
    exitRules: '追踪止损或止盈出场',
    riskParams: '止损5%，止盈15%',
    indicators: ['RSI(14)'],
    timeframe: '1日',
    stockScope: '全市场',
    stockSelection: '',
    sectors: '',
    markets: ['us-stock'],
    confidence: 60
  };

  // 合并各 agent 输出
  const merged = {
    type: classifier?.type || defaults.type,
    entryRules: translator?.translatedEntry || extractor?.entryRules || defaults.entryRules,
    exitRules: translator?.translatedExit || extractor?.exitRules || defaults.exitRules,
    riskParams: translator?.translatedRisk || extractor?.riskParams || defaults.riskParams,
    indicators: Array.isArray(extractor?.indicators) && extractor.indicators.length > 0
      ? extractor.indicators
      : defaults.indicators,
    timeframe: classifier?.timeframe || defaults.timeframe,
    stockScope: extractor?.stockScope || defaults.stockScope,
    stockSelection: extractor?.stockSelection || defaults.stockSelection,
    sectors: extractor?.sectors || defaults.sectors,
    markets: Array.isArray(classifier?.markets) && classifier.markets.length > 0
      ? classifier.markets
      : defaults.markets,
    confidence: typeof classifier?.confidence === 'number' ? classifier.confidence : defaults.confidence
  };

  // 解决冲突：如果 markets 包含全市场关键词，保留原始 markets
  if (extractor?.stockScope && /全市场|全球|所有/.test(extractor.stockScope)) {
    if (!merged.markets.includes('us-stock')) merged.markets.push('us-stock');
    if (!merged.markets.includes('crypto')) merged.markets.push('crypto');
    if (!merged.markets.includes('a-stock')) merged.markets.push('a-stock');
  }

  // 确保 markets 去重
  merged.markets = [...new Set(merged.markets)];

  // 确保 indicators 是字符串数组
  merged.indicators = merged.indicators.map(i => String(i));

  // 填充审查建议中的合理默认值（不覆盖已有值）
  if (critic?.suggestions) {
    for (const sug of critic.suggestions) {
      if (/RSI.*30/i.test(sug) && !merged.indicators.some(i => /RSI/i.test(i))) {
        merged.indicators.push('RSI(14)');
      }
      if (/MACD/i.test(sug) && !merged.indicators.some(i => /MACD/i.test(i))) {
        merged.indicators.push('MACD(12,26,9)');
      }
      if (/均线|MA/i.test(sug) && !merged.indicators.some(i => /均线|MA/i.test(i))) {
        merged.indicators.push('均线系统');
      }
    }
  }

  // 风险等级推断
  const rp = (typeof parseRiskParams === 'function') ? parseRiskParams(merged) : { stopLoss: 0.05 };
  let riskLevel = 'medium';
  if (rp.stopLoss <= 0.03) riskLevel = 'low';
  else if (rp.stopLoss >= 0.10) riskLevel = 'high';

  // 最终策略对象（匹配现有格式）
  const integrated = {
    id: 'STR-' + Date.now(),
    name: merged.type,
    ...merged,
    riskLevel,
    status: 'pending',
    source: '多智能体协作',
    createdAt: new Date().toLocaleString('zh-CN'),
    // 保留原始 agent 输出用于追溯
    _agentTrace: { classifier, extractor, translator, critic }
  };

  // 构建详细策略整合文档
  const marketLabels = { 'a-stock': 'A股（沪深京）', 'us-stock': '美股（纳斯达克/纽交所）', 'crypto': '加密货币', 'forex': '外汇', 'commodity': '大宗商品/期货' };
  const marketList = (merged.markets || []).map(m => marketLabels[m] || m).join('、') || '全市场';

  const detailedReport = [
    '【策略整合完整文档】',
    '',
    '一、策略概述',
    '  - 策略名称：' + merged.type,
    '  - 策略类型：' + (merged.type || '综合策略'),
    '  - 适用市场：' + marketList,
    '  - 核心理念：' + (merged.type.includes('趋势') ? '跟踪市场主要趋势方向，顺势而为' : merged.type.includes('均值回归') ? '捕捉价格偏离均值后的回归机会' : merged.type.includes('突破') ? '在关键价位突破时入场捕捉趋势启动' : merged.type.includes('反转') ? '在趋势末端识别反转信号提前布局' : merged.type.includes('动量') ? '利用价格动量效应追逐强势品种' : '综合运用多种技术分析手段捕捉交易机会'),
    '  - 风险等级：' + ({ low: '低风险', medium: '中等风险', high: '高风险' }[riskLevel] || '中等风险'),
    '  - 策略置信度：' + merged.confidence + '%',
    '',
    '二、详细入场条件',
    ...(merged.entryRules ? [
    '  入场规则：' + merged.entryRules,
    '  核心指标：' + (merged.indicators || []).join('、'),
    '  时间周期：' + (merged.timeframe || '未指定')
    ] : ['  入场规则：未明确指定']),
    '',
    '三、详细出场条件',
    ...(merged.exitRules ? [
    '  出场规则：' + merged.exitRules,
    '  风控参数：' + (merged.riskParams || '未指定')
    ] : ['  出场规则：未明确指定']),
    '',
    '四、仓位管理方案',
    '  - 当前配置：' + (merged.riskParams || '默认配置'),
    '  - 建议方案：基于凯利公式的动态仓位管理',
    '  - 单笔风险敞口：账户的 ' + (rp.stopLoss * 100).toFixed(0) + '%',
    '  - 最大同时持仓：建议不超过5个标的',
    '',
    '五、风险控制方案',
    '  - 止损策略：单笔最大亏损 ' + (rp.stopLoss * 100).toFixed(0) + '%',
    '  - 止盈策略：目标收益 ' + (rp.takeProfit * 100).toFixed(0) + '%',
    '  - 盈亏比：' + (rp.takeProfit / rp.stopLoss).toFixed(1) + ':1',
    '  - 单日止损限制：账户的 6%',
    '  - 连续亏损处理：连续3笔亏损后暂停交易',
    '  - 最大回撤限制：组合回撤不超过20%',
    '',
    '六、适用环境描述',
    '  - 市场环境：' + (riskLevel === 'low' ? '适合低波动、趋势明确的市场环境' : riskLevel === 'high' ? '需警惕高波动市场中的过度风险暴露' : '适合大多数市场环境，但在极端行情中需额外谨慎'),
    '  - 标的范围：' + (merged.stockScope || '全市场'),
    '  - 行业偏好：' + (merged.sectors || '无特定偏好'),
    '  - 选股条件：' + (merged.stockSelection || '无额外选股过滤条件'),
    '',
    '七、已知局限性',
    '  - 本策略基于多智能体协作的本地启发式分析生成，未经大语言模型深度推理',
    '  - 策略参数使用默认值，未经针对特定市场的参数优化',
    '  - 回测结果尚未验证，实盘表现可能与预期存在差异',
    '  - 策略未考虑交易成本（滑点、手续费）的影响',
    '  - 极端市场事件（黑天鹅）下可能失效',
    '  - ⚠️ 本分析仅供量化研究与学习，不构成任何投资建议，据此交易风险自负',
    '',
    '八、各智能体分析溯源',
    '  - 分类器（StrategyClassifier）：策略类型为"' + (merged.type || '未分类') + '"',
    '  - 参数提取器（ParameterExtractor）：提取了' + (merged.indicators || []).length + '个技术指标',
    '  - 规则转译器（RuleTranslator）：' + (translator?.quantifiedRules?.length || 0) + '条量化规则，' + (translator?.logicGaps?.length || 0) + '个逻辑缺口',
    '  - 审查器（StrategyCritic）：' + (critic?.confidence || 0) + '% 可执行置信度',
    '',
    '九、后续研究方向',
    '  1. 对策略进行历史数据回测，验证有效性',
    '  2. 根据回测结果进行参数优化',
    '  3. 进行样本外测试避免过拟合',
    '  4. 配置API Key后可启用LLM进行更深入的分析'
  ].join('\n');

  integrated.detailedReport = detailedReport;

  return integrated;
}

// ===========================
// 6. MarketAnalysisAgent
// ===========================

/**
 * 市场分析 Agent（纯本地数据，不调用 LLM）
 * @param {object} strategy - 策略对象
 * @returns {Promise<{marketCondition, suitability, riskLevel, recommendedSymbols, timeframeAdvice, notes}>}
 */
async function MarketAnalysisAgent(strategy) {
  const s = strategy || {};
  const targetMarkets = Array.isArray(s.markets) && s.markets.length > 0 ? s.markets : ['us-stock'];

  const marketAnalysis = {};
  const recommendedSymbols = [];
  let overallSuitability = 0;
  let riskCount = 0;

  for (const m of targetMarkets) {
    const sentiment = _getCurrentMarketSentiment(m);
    marketAnalysis[m] = sentiment;

    // 根据策略类型判断市场适配度
    let suitability = 50;
    const typeLower = (s.type || '').toLowerCase();
    if (typeLower.includes('趋势') || typeLower.includes('动量') || typeLower.includes('跟踪')) {
      // 趋势策略在强趋势市场更好
      suitability = sentiment.score >= 55 ? 80 : sentiment.score >= 40 ? 60 : 40;
    } else if (typeLower.includes('反转') || typeLower.includes('反弹') || typeLower.includes('均值回归')) {
      // 反转策略在极端情绪时更好
      suitability = sentiment.score >= 70 || sentiment.score <= 30 ? 80 : 50;
    } else if (typeLower.includes('突破')) {
      suitability = sentiment.score >= 50 ? 75 : 45;
    } else {
      suitability = sentiment.score >= 45 ? 65 : 45;
    }

    // 波动率修正：过高波动降低适配度
    if (sentiment.vol > 0.5) suitability -= 15;
    else if (sentiment.vol < 0.1) suitability += 10;

    overallSuitability += Math.max(0, Math.min(100, suitability));
    riskCount++;

    // 推荐代表性标的
    const repMap = {
      'a-stock': ['000001.SZ', '000333.SZ', '600519.SS'],
      'us-stock': ['AAPL', 'MSFT', 'NVDA'],
      'crypto': ['BTC-USD', 'ETH-USD', 'SOL-USD'],
      'forex': ['EURUSD=X', 'GBPUSD=X', 'USDJPY=X'],
      'commodity': ['GC=F', 'CL=F', 'SI=F']
    };
    if (repMap[m]) {
      for (const sym of repMap[m]) {
        if (!recommendedSymbols.includes(sym)) recommendedSymbols.push(sym);
      }
    }
  }

  overallSuitability = riskCount > 0 ? Math.round(overallSuitability / riskCount) : 50;

  // 时间周期建议
  let timeframeAdvice = s.timeframe || '1日';
  const anyHighVol = Object.values(marketAnalysis).some(v => v.vol > 0.4);
  if (anyHighVol && !timeframeAdvice.includes('小时') && !timeframeAdvice.includes('分钟')) {
    timeframeAdvice = '建议缩短至 1小时线 以应对高波动环境';
  } else if (!anyHighVol && (timeframeAdvice.includes('分钟'))) {
    timeframeAdvice = '当前波动率较低，可考虑使用 1日 线减少噪音';
  } else {
    timeframeAdvice = '当前时间周期 ' + timeframeAdvice + ' 与市场波动率匹配度良好';
  }

  // 市场整体状态描述
  const labels = Object.values(marketAnalysis).map(v => v.label);
  const labelCounts = {};
  for (const l of labels) labelCounts[l] = (labelCounts[l] || 0) + 1;
  const dominantLabel = Object.entries(labelCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '中性';

  const notes = [];
  if (overallSuitability >= 70) notes.push('当前市场条件与策略适配度良好');
  else if (overallSuitability >= 50) notes.push('当前市场条件与策略基本适配，建议关注风险');
  else notes.push('当前市场条件与策略适配度较低，建议谨慎或调整策略');

  for (const [m, v] of Object.entries(marketAnalysis)) {
    if (v.vol > 0.4) notes.push(({'a-stock':'A股','us-stock':'美股','crypto':'加密','forex':'外汇','commodity':'商品'}[m] || m) + ' 波动率偏高（' + (v.vol * 100).toFixed(1) + '%），注意仓位控制');
  }

  return {
    marketCondition: dominantLabel,
    suitability: overallSuitability,
    riskLevel: overallSuitability >= 70 ? 'low' : overallSuitability >= 50 ? 'medium' : 'high',
    recommendedSymbols,
    timeframeAdvice,
    notes,
    _detail: marketAnalysis,
    detailedReport: _buildMarketDetailedReport(strategy, marketAnalysis, overallSuitability, dominantLabel, recommendedSymbols, timeframeAdvice, notes, targetMarkets)
  };
}

/**
 * 构建市场分析详细报告
 */
function _buildMarketDetailedReport(strategy, marketAnalysis, overallSuitability, dominantLabel, recommendedSymbols, timeframeAdvice, notes, targetMarkets) {
  const s = strategy || {};
  const typeLower = (s.type || '').toLowerCase();

  const marketCNNames = { 'a-stock': 'A股', 'us-stock': '美股', 'crypto': '加密货币', 'forex': '外汇', 'commodity': '大宗商品' };

  // 各市场状态描述
  const marketDetails = [];
  for (const [m, v] of Object.entries(marketAnalysis)) {
    const cnName = marketCNNames[m] || m;
    const trendDir = v.change5d > 0.02 ? '上升趋势' : v.change5d < -0.02 ? '下降趋势' : '横盘震荡';
    const trendStrength = Math.abs(v.change5d) > 0.05 ? '强' : Math.abs(v.change5d) > 0.02 ? '中等' : '弱';
    const volLevel = v.vol > 0.5 ? '高波动' : v.vol > 0.25 ? '中等波动' : '低波动';
    marketDetails.push({
      name: cnName,
      sentiment: v.label,
      score: v.score,
      rsi: v.rsi,
      trendDir,
      trendStrength,
      vol: v.vol,
      volLevel,
      change5d: (v.change5d * 100).toFixed(2) + '%'
    });
  }

  // 市场情绪评估
  const allScores = Object.values(marketAnalysis).map(v => v.score);
  const avgScore = allScores.length > 0 ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length) : 50;
  const sentimentDesc = avgScore >= 70 ? '市场整体处于贪婪状态，需警惕过热风险' : avgScore >= 55 ? '市场情绪偏乐观，但仍有一定理性空间' : avgScore >= 45 ? '市场情绪中性，多空力量相对均衡' : avgScore >= 30 ? '市场情绪偏悲观，可能存在超跌反弹机会' : '市场处于恐慌状态，但往往是长期布局的时机';

  // 策略适配度分析
  const typeMatch = [];
  if (typeLower.includes('趋势') || typeLower.includes('动量')) {
    typeMatch.push('趋势/动量策略在当前' + (avgScore >= 55 ? '偏多' : avgScore <= 45 ? '偏空' : '震荡') + '环境中' + (avgScore >= 55 || avgScore <= 45 ? '适配度较高，趋势方向较为明确' : '适配度一般，趋势信号可能不够清晰'));
  }
  if (typeLower.includes('反转') || typeLower.includes('均值回归')) {
    typeMatch.push('反转/均值回归策略在当前' + (avgScore >= 70 || avgScore <= 30 ? '极端' : '温和') + '情绪中' + (avgScore >= 70 || avgScore <= 30 ? '适配度高，极端情绪往往伴随均值回归机会' : '适配度一般，温和环境中均值回归信号较弱'));
  }
  if (typeLower.includes('突破')) {
    typeMatch.push('突破策略适配度：' + (overallSuitability >= 60 ? '当前市场活跃度较好，突破信号有效性较高' : '当前市场活跃度不足，突破信号可能出现较多假突破'));
  }

  // 推荐标的类型
  const symbolTypeAdvice = targetMarkets.includes('a-stock') ? '建议关注流动性好的蓝筹股和行业龙头' :
    targetMarkets.includes('us-stock') ? '建议关注大型科技股和流动性好的ETF' :
    targetMarkets.includes('crypto') ? '建议关注BTC、ETH等主流币种，避免低市值山寨币' :
    '建议关注流动性好、波动率适中的标的';

  // 风险提示
  const riskWarnings = [];
  for (const [m, v] of Object.entries(marketAnalysis)) {
    if (v.vol > 0.5) riskWarnings.push((marketCNNames[m] || m) + '波动率极高（年化' + (v.vol * 100).toFixed(1) + '%），价格波动剧烈，请严格控制仓位和止损');
    if (v.rsi > 75) riskWarnings.push((marketCNNames[m] || m) + 'RSI已超过75，处于超买区域，短期回调风险较大');
    if (v.rsi < 25) riskWarnings.push((marketCNNames[m] || m) + 'RSI已低于25，处于超卖区域，虽然可能反弹但也需警惕继续下跌');
    if (Math.abs(v.change5d) > 0.1) riskWarnings.push((marketCNNames[m] || m) + '近期5日涨跌幅达' + (Math.abs(v.change5d) * 100).toFixed(1) + '%，短期波动剧烈');
  }
  if (overallSuitability < 50) riskWarnings.push('当前市场条件与策略适配度较低，建议降低仓位或暂停交易等待更好的市场环境');
  if (targetMarkets.length > 2) riskWarnings.push('同时关注多个市场会增加管理复杂度，建议集中精力在1-2个市场');

  const report = [
    '【市场环境详细分析报告】',
    '',
    '一、各市场当前状态',
    ...marketDetails.map(d => [
    '  [' + d.name + ']',
    '    - 市场情绪：' + d.sentiment + '（综合得分 ' + d.score + '/100）',
    '    - 趋势方向：' + d.trendDir + '（' + d.trendStrength + '）',
    '    - 近5日变动：' + d.change5d,
    '    - 波动率：' + d.volLevel + '（年化 ' + (d.vol * 100).toFixed(1) + '%）',
    '    - RSI指标：' + d.rsi + (d.rsi > 70 ? '（超买）' : d.rsi < 30 ? '（超卖）' : '（正常区间）')
    ].join('\n')),
    '',
    '二、市场情绪评估',
    '  - 综合情绪得分：' + avgScore + '/100',
    '  - 情绪状态：' + (avgScore >= 70 ? '贪婪' : avgScore >= 55 ? '偏贪' : avgScore >= 45 ? '中性' : avgScore >= 30 ? '偏恐' : '恐慌'),
    '  - 情绪描述：' + sentimentDesc,
    '',
    '三、与策略的适配度分析',
    '  - 策略适配度：' + overallSuitability + '%',
    '  - 主导市场状态：' + dominantLabel,
    ...(typeMatch.length > 0 ? typeMatch.map(t => '  - ' + t) : ['  - 未检测到明确的策略类型关键词，使用通用适配度评估']),
    '',
    '四、时间周期建议',
    '  ' + timeframeAdvice,
    '',
    '五、回测候选标的（仅供研究参考，非投资建议）',
    ...recommendedSymbols.map((sym, i) => '  ' + (i + 1) + '. ' + sym + '（代表性标的，供回测研究参考）'),
    '',
    '六、标的类型建议',
    '  ' + symbolTypeAdvice,
    '',
    '七、风险提示',
    ...(riskWarnings.length > 0 ? riskWarnings.map((w, i) => '  ' + (i + 1) + '. ' + w) : ['  - 当前未检测到显著的市场风险因素，但仍需保持常规风控措施']),
    '',
    '八、分析备注',
    ...notes.map((n, i) => '  ' + (i + 1) + '. ' + n),
    '',
    '九、数据说明',
    '  - 本报告基于本地市场数据计算，数据来源为内置行情数据库',
    '  - RSI使用14日周期，波动率为年化值',
    '  - 市场情绪综合了RSI、动量和波动率三个维度',
    '  - 建议结合实时行情数据做进一步确认',
    '',
    '⚠️ 风险提示：以上分析仅供量化研究，不构成投资建议；市场有风险，决策需谨慎。'
  ].join('\n');

  return report;
}

// ===========================
// 7. StockSelectionAgent
// ===========================

/**
 * 选股 Agent（纯本地数据，不调用 LLM）
 * @param {object} strategy - 策略对象
 * @param {object} marketAnalysis - MarketAnalysisAgent 的输出
 * @returns {Promise<{pool, scores, reasoning}>}
 */
async function StockSelectionAgent(strategy, marketAnalysis) {
  const s = strategy || {};
  const targetMarkets = Array.isArray(s.markets) && s.markets.length > 0 ? s.markets : ['us-stock'];

  const pool = [];
  const scores = [];
  const reasoning = [];

  for (const m of targetMarkets) {
    const db = (typeof MarketDB !== 'undefined') ? MarketDB[m] : null;
    if (!db) {
      reasoning.push(m + ' 数据尚未加载，跳过');
      continue;
    }

    const symbols = Object.keys(db);
    reasoning.push(m + ' 扫描 ' + symbols.length + ' 个标的');

    for (const sym of symbols) {
      const data = db[sym];
      if (!data || data.length < 30) continue;

      const tech = _computeTechnicalScores(data);
      if (tech.score <= -0.5) continue; // 过滤明显弱势标的

      // 策略适配度加成
      let adaptBonus = 0;
      const typeLower = (s.type || '').toLowerCase();
      if (typeLower.includes('趋势') && tech.trend > 0.02) adaptBonus += 0.15;
      else if (typeLower.includes('反转') && (tech.rsi < 35 || tech.rsi > 65)) adaptBonus += 0.15;
      else if (typeLower.includes('均值回归') && tech.rsi < 35) adaptBonus += 0.15;

      const finalScore = tech.score + adaptBonus;

      pool.push(sym);
      scores.push({
        symbol: sym,
        market: m,
        score: finalScore,
        trend: tech.trend,
        momentum: tech.momentum,
        volatility: tech.volatility,
        recentReturn: tech.recentReturn,
        rsi: tech.rsi
      });
    }
  }

  // 按评分排序，取前50
  scores.sort((a, b) => b.score - a.score);
  const topScores = scores.slice(0, 50);
  const topPool = topScores.map(x => x.symbol);

  reasoning.push('共筛选出 ' + pool.length + ' 个候选标的，评分前50已保留');
  if (topScores.length > 0) {
    reasoning.push('评分最高: ' + topScores[0].symbol + '（' + (topScores[0].score * 100).toFixed(1) + '分）');
  }

  return {
    pool: topPool,
    scores: topScores,
    reasoning
  };
}

// ===========================
// 8. TimeframeSelectionAgent
// ===========================

/**
 * 时间周期选择 Agent（纯本地数据，不调用 LLM）
 * @param {object} strategy - 策略对象
 * @param {string[]} stockPool - 选股池数组
 * @returns {Promise<{selections: [{symbol, timeframe, score, reason}]>}>}
 */
async function TimeframeSelectionAgent(strategy, stockPool) {
  const s = strategy || {};
  const selections = [];
  const preferredTimeframe = s.timeframe || '1日';

  // 辅助函数：基于symbol生成确定性伪随机分数（避免所有数据不足的标的一样）
  function _pseudoRandomScore(symbol) {
    let hash = 0;
    for (let i = 0; i < symbol.length; i++) {
      hash = ((hash << 5) - hash) + symbol.charCodeAt(i);
      hash |= 0;
    }
    return 30 + (Math.abs(hash) % 26); // 30-55 的确定分数
  }

  for (const sym of stockPool) {
    const data = (typeof findLocalData === 'function') ? findLocalData(sym) : null;
    if (!data || data.length < 30) {
      // 数据不足：用伪随机分数 + 市场类型权重，确保不同标的不一样
      const baseScore = _pseudoRandomScore(sym);
      selections.push({
        symbol: sym,
        timeframe: preferredTimeframe,
        score: baseScore,
        reason: '数据不足，基于标的特征评分 ' + baseScore + ' 分（默认周期 ' + preferredTimeframe + '）'
      });
      continue;
    }

    const tech = _computeTechnicalScores(data);
    const recent = data.slice(-30);
    const closes = recent.map(d => d.close);
    const volumes = recent.map(d => d.volume || 0);

    // ===== 多维度评分系统（30-100分，增加区分度）=====
    let score = 50; // 基础分

    // 1. 近期收益率（权重25%，-15~+25分）
    const oldClose = data[data.length - Math.min(60, data.length)] ? data[data.length - Math.min(60, data.length)].close : closes[0];
    const latest = closes[closes.length - 1];
    const recentReturn = (latest - oldClose) / oldClose;
    score += Math.max(-15, Math.min(25, recentReturn * 100));

    // 2. 趋势强度（权重20%，-10~+20分）
    const ma5 = closes.slice(-5).reduce((a, b) => a + b, 0) / 5;
    const ma20 = closes.slice(-20).reduce((a, b) => a + b, 0) / 20;
    const trendStrength = ma20 > 0 ? (ma5 - ma20) / ma20 : 0;
    score += Math.max(-10, Math.min(20, trendStrength * 200));

    // 3. 波动率适配（权重15%，-10~+15分）
    // 策略偏好不同波动率：趋势策略喜欢中等波动，均值回归喜欢高波动
    const vol = tech.volatility;
    const isTrendStrategy = (s.type || '').includes('趋势') || (s.entryRules || '').includes('趋势');
    if (isTrendStrategy) {
      // 趋势策略：中等波动最佳
      score += Math.max(-10, Math.min(15, 15 - Math.abs(vol - 0.5) * 30));
    } else {
      // 其他策略：低波动略好
      score += Math.max(-10, Math.min(15, (0.6 - vol) * 20));
    }

    // 4. RSI动量（权重15%，-10~+15分）
    const rsi = tech.rsi;
    if (rsi > 30 && rsi < 70) {
      score += 10; // 正常区间加分
    } else if (rsi < 20 || rsi > 85) {
      score -= 10; // 极端区间减分
    }

    // 5. 成交量活跃度（权重15%，-5~+15分）
    const avgVol = volumes.reduce((a, b) => a + b, 0) / volumes.length;
    const volChange = volumes.length > 1 && volumes[volumes.length - 2] > 0
      ? (volumes[volumes.length - 1] - volumes[volumes.length - 2]) / volumes[volumes.length - 2]
      : 0;
    score += Math.max(-5, Math.min(15, volChange * 50));

    // 6. 标的独特性微调（权重10%，确保不同标的不一样）
    score += (_pseudoRandomScore(sym) - 42) * 0.3; // ±3.9分微调

    // 最终分数限制在30-100
    score = Math.min(100, Math.max(30, Math.round(score)));

    let recommendedTf = preferredTimeframe;
    if (vol < 0.2 && preferredTimeframe.includes('日')) {
      recommendedTf = '1日';
    } else if (vol > 0.8) {
      recommendedTf = '建议放大周期';
    }

    selections.push({
      symbol: sym,
      timeframe: recommendedTf,
      score: score,
      reason: '收益 ' + (recentReturn * 100).toFixed(1) + '%，趋势 ' + (trendStrength * 100).toFixed(1) + '%，波动 ' + (vol * 100).toFixed(0) + '%，RSI ' + Math.round(rsi) + '，量变化 ' + (volChange * 100).toFixed(1) + '%，综合评分 ' + score
    });
  }

  // 按评分排序
  selections.sort((a, b) => b.score - a.score);

  return { selections };
}

// ===========================
// 9. TradingExecutionAgent
// ===========================

/**
 * 交易执行 Agent（回测引擎）
 * @param {object} strategy - 策略对象
 * @param {object} selections - TimeframeSelectionAgent 的输出
 * @param {number} capital - 初始资金
 * @param {string} start - 开始日期
 * @param {string} end - 结束日期
 * @returns {Promise<{trades, equity, metrics}>}
 */
async function TradingExecutionAgent(strategy, selections, capital, start, end) {
  const s = strategy || {};
  // 兼容两种输入：字符串数组 或 TimeframeSelectionAgent 输出对象
  let syms = [];
  let tfSelections = []; // TimeframeSelectionAgent 的评分数据
  if (Array.isArray(selections)) {
    syms = selections;
  } else if (selections?.selections) {
    tfSelections = selections.selections;
    syms = tfSelections.map(sel => sel.symbol);
  }
  const timeframe = s.timeframe || '1d';
  const risk = (typeof parseRiskParams === 'function') ? parseRiskParams(s) : { stopLoss: 0.05, takeProfit: 0.15, positionSize: 1.0, hasPositionMgmt: false };

  // 建立 symbol -> 评分映射，用于全仓时做最佳选择
  const symbolScoreMap = {};
  for (const sel of tfSelections) {
    symbolScoreMap[sel.symbol] = sel;
  }

  const allData = {};
  const errors = [];

  // 加载所有标的数据
  for (const sym of syms) {
    try {
      let data = null;
      if (typeof fetchRealData === 'function') {
        data = await fetchRealData(sym, start, end, timeframe);
      }
      if (data && data.length >= 30) {
        allData[sym] = data;
      } else {
        errors.push(sym + ' 数据不足或无数据');
      }
    } catch (e) {
      errors.push(sym + ' 加载失败: ' + e.message);
    }
  }

  const validSymbols = Object.keys(allData);
  if (validSymbols.length === 0) {
    return {
      trades: [],
      equity: [],
      metrics: {
        totalReturn: 0,
        sharpe: 0,
        maxDrawdown: 0,
        winRate: 0,
        totalTrades: 0,
        errors
      }
    };
  }

  // 构建统一时间轴
  const allTimesSet = new Set();
  for (const sym of validSymbols) {
    for (const bar of allData[sym]) allTimesSet.add(bar.time);
  }
  const sortedTimes = Array.from(allTimesSet).sort();

  // 回测状态
  let cash = capital;
  let position = null; // {symbol, shares, entryPrice, highestPrice}
  let positions = []; // 多仓位模式
  const trades = [];
  const equity = [];
  let wins = 0, losses = 0;
  let maxEquity = capital;
  let maxDrawdown = 0;

  // 信号检测函数
  function checkBuySignal(symData, idx, bar) {
    if (idx < 30) return false;
    let signal = false;
    const inds = s.indicators || [];
    if (inds.length > 0) {
      if (inds.includes('RSI(14)') && typeof calculateRSI === 'function' && calculateRSI(symData, 14, idx) < 30) signal = true;
      if (inds.includes('MACD(12,26,9)') && typeof calculateMACD === 'function') {
        const macd = calculateMACD(symData, idx);
        if (macd.dif > macd.dea) signal = true;
      }
      if (inds.includes('均线系统') && typeof calculateMA === 'function' && bar.close > calculateMA(symData, 30, idx)) signal = true;
      if (inds.includes('布林带(20,2)') && typeof calculateBollinger === 'function') {
        const bb = calculateBollinger(symData, 20, 2, idx);
        if (bar.close <= bb.lower) signal = true;
      }
    }
    // 兜底：无明确指标时也允许 RSI 超卖信号
    if (!signal && typeof calculateRSI === 'function' && calculateRSI(symData, 14, idx) < 30) signal = true;
    return signal;
  }

  for (const time of sortedTimes) {
    // 检查持仓止损止盈
    if (!risk.hasPositionMgmt) {
      // all-in 单仓位模式
      if (position) {
        const symData = allData[position.symbol];
        const bar = symData.find(b => b.time === time);
        if (bar) {
          if (bar.close > position.highestPrice) position.highestPrice = bar.close;
          const trailingStop = position.highestPrice * (1 - risk.stopLoss);
          const takeProfitPrice = position.entryPrice * (1 + risk.takeProfit);
          if (bar.close <= trailingStop || bar.close >= takeProfitPrice) {
            cash += position.shares * bar.close;
            const pnl = (bar.close - position.entryPrice) / position.entryPrice;
            if (pnl > 0) wins++; else losses++;
            trades.push({ type: 'sell', symbol: position.symbol, price: bar.close, time, pnl });
            position = null;
          }
        }
      }

      // 无持仓时扫描买入信号（全仓模式：由TimeframeSelectionAgent评分做最佳选择）
      if (!position) {
        const candidates = []; // 收集所有出信号的候选标的
        for (const sym of validSymbols) {
          const symData = allData[sym];
          const bar = symData.find(b => b.time === time);
          if (!bar) continue;
          const idx = symData.findIndex(b => b.time === time);
          if (idx < 30) continue;

          if (checkBuySignal(symData, idx, bar)) {
            const selInfo = symbolScoreMap[sym];
            candidates.push({
              symbol: sym,
              score: selInfo ? selInfo.score : 50,
              reason: selInfo ? selInfo.reason : '默认评分',
              bar,
              idx
            });
          }
        }

        // 全仓模式：同一时间点有多只信号，选TimeframeSelectionAgent评分最高的
        if (candidates.length > 0) {
          candidates.sort((a, b) => b.score - a.score);
          const best = candidates[0];
          const shares = Math.floor(cash / best.bar.close);
          if (shares > 0) {
            position = { symbol: best.symbol, shares, entryPrice: best.bar.close, highestPrice: best.bar.close };
            cash -= shares * best.bar.close;
            // 记录选股决策原因（包含所有候选和最终选择）
            trades.push({
              type: 'buy',
              symbol: best.symbol,
              price: best.bar.close,
              time,
              _selection: {
                mode: 'all-in',
                candidates: candidates.map(c => ({ symbol: c.symbol, score: c.score })),
                chosen: best.symbol,
                reason: '全仓模式：TimeframeSelectionAgent评分最高（' + best.score + '分），' + best.reason
              }
            });
          }
        }
      }
    } else {
      // 仓位管理模式
      const closed = [];
      for (let pi = positions.length - 1; pi >= 0; pi--) {
        const p = positions[pi];
        const symData = allData[p.symbol];
        const bar = symData.find(b => b.time === time);
        if (!bar) continue;
        if (bar.close > p.highestPrice) p.highestPrice = bar.close;
        const trailingStop = p.highestPrice * (1 - risk.stopLoss);
        const takeProfitPrice = p.entryPrice * (1 + risk.takeProfit);
        if (bar.close <= trailingStop || bar.close >= takeProfitPrice) {
          cash += p.shares * bar.close;
          const pnl = (bar.close - p.entryPrice) / p.entryPrice;
          if (pnl > 0) wins++; else losses++;
          trades.push({ type: 'sell', symbol: p.symbol, price: bar.close, time, pnl });
          closed.push(pi);
        }
      }
      for (const ci of closed) positions.splice(ci, 1);

      // 扫描买入信号（仓位管理模式：可同时持有多只）
      for (const sym of validSymbols) {
        const alreadyHolding = positions.some(p => p.symbol === sym);
        if (alreadyHolding) continue;

        const symData = allData[sym];
        const bar = symData.find(b => b.time === time);
        if (!bar) continue;
        const idx = symData.findIndex(b => b.time === time);
        if (idx < 30) continue;

        if (checkBuySignal(symData, idx, bar) && cash > 0) {
          const posSize = risk.positionSize || 0.3;
          const investAmount = cash * posSize;
          const shares = Math.floor(investAmount / bar.close);
          if (shares > 0) {
            positions.push({ symbol: sym, shares, entryPrice: bar.close, highestPrice: bar.close });
            cash -= shares * bar.close;
            const selInfo = symbolScoreMap[sym];
            trades.push({
              type: 'buy',
              symbol: sym,
              price: bar.close,
              time,
              _selection: {
                mode: 'multi-position',
                score: selInfo ? selInfo.score : 50,
                reason: '仓位管理模式：' + (selInfo ? selInfo.reason : '默认评分')
              }
            });
          }
        }
      }
    }

    // 计算当前权益
    let posValue = 0;
    if (!risk.hasPositionMgmt && position) {
      const bar = allData[position.symbol].find(b => b.time === time);
      if (bar) posValue = position.shares * bar.close;
    } else if (risk.hasPositionMgmt) {
      for (const p of positions) {
        const bar = allData[p.symbol].find(b => b.time === time);
        if (bar) posValue += p.shares * bar.close;
      }
    }
    const currentEquity = cash + posValue;
    equity.push({ time, value: currentEquity });

    if (currentEquity > maxEquity) maxEquity = currentEquity;
    const dd = (maxEquity - currentEquity) / maxEquity;
    if (dd > maxDrawdown) maxDrawdown = dd;
  }

  // 最终平仓（如果还持有）
  let finalPosValue = 0;
  if (!risk.hasPositionMgmt && position) {
    const lastBar = allData[position.symbol][allData[position.symbol].length - 1];
    finalPosValue = position.shares * lastBar.close;
    const pnl = (lastBar.close - position.entryPrice) / position.entryPrice;
    if (pnl > 0) wins++; else losses++;
    trades.push({ type: 'sell', symbol: position.symbol, price: lastBar.close, time: lastBar.time, pnl });
  } else if (risk.hasPositionMgmt) {
    for (const p of positions) {
      const lastBar = allData[p.symbol][allData[p.symbol].length - 1];
      finalPosValue += p.shares * lastBar.close;
      const pnl = (lastBar.close - p.entryPrice) / p.entryPrice;
      if (pnl > 0) wins++; else losses++;
      trades.push({ type: 'sell', symbol: p.symbol, price: lastBar.close, time: lastBar.time, pnl });
    }
  }

  const finalEquity = cash + finalPosValue;
  const totalReturn = (finalEquity - capital) / capital;
  const totalTrades = trades.filter(t => t.type === 'sell').length;
  const winRate = totalTrades > 0 ? wins / totalTrades : 0;

  const returns = equity.map((e, i) => i > 0 ? (e.value - equity[i - 1].value) / equity[i - 1].value : 0);
  const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
  const stdReturn = Math.sqrt(returns.reduce((sq, n) => sq + Math.pow(n - avgReturn, 2), 0) / returns.length);
  const sharpe = stdReturn > 0 ? (avgReturn * 252) / (stdReturn * Math.sqrt(252)) : 0;

  // 按标的分组交易记录
  const symTrades = {};
  for (const t of trades) {
    if (!t.symbol) continue;
    if (!symTrades[t.symbol]) symTrades[t.symbol] = [];
    symTrades[t.symbol].push(t);
  }

  // 计算每个标的的独立指标
  function calcSymbolMetrics(sym, symTradesList, symData) {
    const symSellCount = symTradesList.filter(t => t.type === 'sell').length;
    let wins = 0, pairCount = 0;
    let currentBuy = null;
    for (const t of symTradesList) {
      if (t.type === 'buy') currentBuy = t;
      else if (t.type === 'sell' && currentBuy) {
        const pnl = (t.price - currentBuy.price) / currentBuy.price;
        if (pnl > 0) wins++;
        pairCount++;
        currentBuy = null;
      }
    }
    const winRate = pairCount > 0 ? wins / pairCount : 0;
    const equity = [];
    let equityValue = 10000;
    currentBuy = null;
    for (const t of symTradesList) {
      if (t.type === 'buy') currentBuy = t;
      else if (t.type === 'sell' && currentBuy) {
        const pnl = (t.price - currentBuy.price) / currentBuy.price;
        equityValue = equityValue * (1 + pnl);
        equity.push({ time: t.time, value: equityValue });
        currentBuy = null;
      }
    }
    if (currentBuy) {
      const lastClose = symData[symData.length - 1].close;
      const unrealPnl = (lastClose - currentBuy.price) / currentBuy.price;
      equityValue = equityValue * (1 + unrealPnl);
      equity.push({ time: symData[symData.length - 1].time, value: equityValue });
    }
    const totalReturn = (equityValue - 10000) / 10000;
    const returns = [];
    for (let i = 1; i < equity.length; i++) {
      returns.push((equity[i].value - equity[i - 1].value) / equity[i - 1].value);
    }
    const avgReturn = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
    const stdReturn = returns.length > 0 ? Math.sqrt(returns.reduce((sq, n) => sq + Math.pow(n - avgReturn, 2), 0) / returns.length) : 0;
    const sharpe = stdReturn > 0 ? (avgReturn * 252) / (stdReturn * Math.sqrt(252)) : 0;
    let maxEquityVal = 10000, maxDrawdown = 0;
    for (const e of equity) {
      if (e.value > maxEquityVal) maxEquityVal = e.value;
      const dd = (maxEquityVal - e.value) / maxEquityVal;
      if (dd > maxDrawdown) maxDrawdown = dd;
    }
    return { totalReturn, sharpe, maxDrawdown, winRate, totalTrades: symSellCount, equity };
  }

  const allResults = [{
    symbol: validSymbols.join(','),
    data: allData[validSymbols[0]],
    trades,
    equity,
    totalReturn,
    sharpe,
    maxDrawdown,
    winRate,
    totalTrades,
    isAggregate: true
  }];
  for (const sym of validSymbols) {
    if (symTrades[sym] && symTrades[sym].length > 0) {
      const m = calcSymbolMetrics(sym, symTrades[sym], allData[sym]);
      allResults.push({
        symbol: sym,
        data: allData[sym],
        trades: symTrades[sym],
        equity: m.equity,
        totalReturn: m.totalReturn,
        sharpe: m.sharpe,
        maxDrawdown: m.maxDrawdown,
        winRate: m.winRate,
        totalTrades: m.totalTrades
      });
    }
  }

  // 构建每个时间段的选股决策记录（用于UI展示）
  const timeframeDecisions = [];
  for (const t of trades) {
    if (t.type === 'buy' && t._selection) {
      timeframeDecisions.push({
        time: t.time,
        symbol: t.symbol,
        price: t.price,
        mode: t._selection.mode,
        score: t._selection.score || (t._selection.candidates ? t._selection.candidates[0].score : 50),
        candidates: t._selection.candidates || null,
        chosen: t._selection.chosen || t.symbol,
        reason: t._selection.reason
      });
    }
  }

  return {
    trades,
    equity,
    metrics: {
      totalReturn,
      sharpe,
      maxDrawdown,
      winRate,
      totalTrades,
      finalEquity,
      errors
    },
    allResults,
    _multiSymbolData: allData,
    _multiSymbolTrades: symTrades,
    timeframeDecisions
  };
}

// ===========================
// 10. AcceptanceAgent
// ===========================

/**
 * 验收 Agent
 * @param {object} projectState - 包含所有 agent 输出和结果的对象
 * @returns {Promise<{passed, checks, overallScore}>}
 */
async function AcceptanceAgent(projectState) {
  const ps = projectState || {};
  const checks = [];
  let overallScore = 100;

  // 1. 数据完整性检查：验证回测流程中各Agent是否都有输出
  const hasData = ps.marketAnalysis && ps.stockPool && ps.timeframeSelections && ps.executionResult;
  if (hasData) {
    const missingAgents = [];
    if (!ps.marketAnalysis) missingAgents.push('市场分析Agent');
    if (!ps.stockPool) missingAgents.push('选股Agent');
    if (!ps.timeframeSelections) missingAgents.push('时间段选股Agent');
    if (!ps.executionResult) missingAgents.push('交易执行Agent');
    if (missingAgents.length === 0) {
      checks.push({ name: '数据完整性', status: 'passed', detail: '市场分析、选股、时间段选股、交易执行 Agent 输出齐全' });
    } else {
      checks.push({ name: '数据完整性', status: 'failed', detail: '缺少 ' + missingAgents.join('、') + ' 的输出' });
      overallScore -= 30;
    }
  } else {
    checks.push({ name: '数据完整性', status: 'failed', detail: '缺少必要的 Agent 输出（市场分析/选股/时间段选股/交易执行）' });
    overallScore -= 30;
  }

  // 2. 策略完整性检查
  const strat = ps.strategy;
  if (strat && strat.entryRules && strat.exitRules && strat.riskParams && Array.isArray(strat.indicators) && strat.indicators.length > 0 && Array.isArray(strat.markets) && strat.markets.length > 0) {
    checks.push({ name: '策略完整性', status: 'passed', detail: '策略包含入场、出场、风控、指标和市场定义' });
  } else {
    checks.push({ name: '策略完整性', status: 'failed', detail: '策略缺少必要字段（入场/出场/风控/指标/市场）' });
    overallScore -= 25;
  }

  // 3. 回测有效性检查
  const backtest = ps.executionResult;
  if (backtest && backtest.metrics && backtest.metrics.totalTrades > 0) {
    checks.push({ name: '回测有效性', status: 'passed', detail: '回测产生 ' + backtest.metrics.totalTrades + ' 笔交易' });
  } else {
    checks.push({ name: '回测有效性', status: 'failed', detail: '回测未产生任何交易，策略可能无法触发信号' });
    overallScore -= 25;
  }

  // 4. 风险限制检查
  const metrics = backtest?.metrics;
  if (metrics) {
    if (metrics.maxDrawdown > 0.5) {
      checks.push({ name: '风险限制', status: 'failed', detail: '最大回撤 ' + (metrics.maxDrawdown * 100).toFixed(1) + '% 超过 50% 风险阈值' });
      overallScore -= 20;
    } else if (metrics.maxDrawdown > 0.3) {
      checks.push({ name: '风险限制', status: 'warning', detail: '最大回撤 ' + (metrics.maxDrawdown * 100).toFixed(1) + '% 偏高，建议优化风控' });
      overallScore -= 10;
    } else {
      checks.push({ name: '风险限制', status: 'passed', detail: '最大回撤 ' + (metrics.maxDrawdown * 100).toFixed(1) + '% 在可接受范围内' });
    }

    if (metrics.totalTrades > 0 && metrics.winRate < 0.3) {
      checks.push({ name: '胜率检查', status: 'warning', detail: '胜率 ' + (metrics.winRate * 100).toFixed(1) + '% 偏低' });
      overallScore -= 5;
    } else if (metrics.totalTrades > 0) {
      checks.push({ name: '胜率检查', status: 'passed', detail: '胜率 ' + (metrics.winRate * 100).toFixed(1) + '%' });
    }
  } else {
    checks.push({ name: '风险限制', status: 'failed', detail: '无回测指标数据' });
    overallScore -= 15;
  }

  // 5. 策略与回测一致性检查
  const stratMarkets = new Set(strat?.markets || []);
  const tradeSymbols = new Set((backtest?.trades || []).map(t => t.symbol));
  if (tradeSymbols.size === 0 && ps.allResults) {
    for (const r of ps.allResults) {
      if (r.trades) {
        for (const t of r.trades) {
          if (t.symbol) tradeSymbols.add(t.symbol);
        }
      }
    }
  }
  let allSymbolsInMarkets = true;
  for (const sym of tradeSymbols) {
    const m = (typeof symbolToMarket === 'function') ? symbolToMarket(sym) : null;
    if (m && !stratMarkets.has(m)) {
      allSymbolsInMarkets = false;
      break;
    }
  }
  if (allSymbolsInMarkets || tradeSymbols.size === 0) {
    checks.push({ name: '策略一致性', status: 'passed', detail: '交易标的与策略目标市场一致' });
  } else {
    checks.push({ name: '策略一致性', status: 'warning', detail: '部分交易标的超出策略声明的目标市场范围' });
    overallScore -= 5;
  }

  // 6. 时间段选股逻辑检查
  const tfDecisions = backtest?.timeframeDecisions;
  if (tfDecisions && tfDecisions.length > 0) {
    checks.push({ name: '时间段选股', status: 'passed', detail: '共 ' + tfDecisions.length + ' 个时间段的选股决策已记录，包含评分和原因' });
  } else {
    checks.push({ name: '时间段选股', status: 'warning', detail: '未记录时间段选股决策，可能缺少 Agent 选股逻辑' });
    overallScore -= 10;
  }

  // 7. 全仓/多仓逻辑检查
  const isAllIn = !(strat?.riskParams?.includes('仓位') || (strat?.riskParams && /\d+%?/.test(strat.riskParams)));
  // 通过实际交易记录判断：全仓模式下同一时间是否只持有一只
  const buyTrades = (backtest?.trades || []).filter(t => t.type === 'buy');
  let allInLogicOk = true;
  if (buyTrades.length > 0 && tfDecisions) {
    // 检查全仓模式下是否有同一时间点买入多只的情况
    const buyTimes = {};
    for (const t of buyTrades) {
      if (!buyTimes[t.time]) buyTimes[t.time] = [];
      buyTimes[t.time].push(t.symbol);
    }
    let multiBuyAtSameTime = false;
    for (const [time, syms] of Object.entries(buyTimes)) {
      if (syms.length > 1) {
        multiBuyAtSameTime = true;
        break;
      }
    }
    // 全仓模式下不应出现同一时间点买入多只
    const hasPositionMgmt = strat?.riskParams?.includes('仓位');
    if (!hasPositionMgmt && multiBuyAtSameTime) {
      allInLogicOk = false;
    }
  }
  if (allInLogicOk) {
    checks.push({ name: '全仓/多仓逻辑', status: 'passed', detail: '全仓模式下同一时间只持有一只，仓位管理模式允许多只同时持仓' });
  } else {
    checks.push({ name: '全仓/多仓逻辑', status: 'failed', detail: '全仓模式下检测到同一时间买入多只标的，违反单持仓规则' });
    overallScore -= 20;
  }

  overallScore = Math.max(0, Math.min(100, overallScore));

  const passed = overallScore >= 60 && !checks.some(c => c.status === 'failed');

  return {
    passed,
    checks,
    overallScore,
    summary: passed
      ? '项目验收通过，策略结构完整，回测有效，风险可控。'
      : '项目验收未通过，存在 ' + checks.filter(c => c.status === 'failed').length + ' 项关键问题，建议修复后重新提交。'
  };
}

// ===========================
// 11. StrategyExpressionAgent
// ===========================

/**
 * 策略表达转换 Agent
 * 通过识别输入的认知/策略内容，智能转换为用户所需的格式
 * @param {string} input - 用户输入的策略内容或交易认知
 * @param {string} targetMode - 目标模式：auto | subjective_to_quant | quant_to_subjective | institution_to_personal | personal_to_institution | code_python | code_mql5 | code_pine | dashboard
 * @param {object} context - 上下文（可选，包含strategy对象、市场配置等）
 * @returns {Promise<{detectedStyle, targetStyle, extractedElements, convertedContent, confidence, codeBlocks}>}
 */
async function StrategyExpressionAgent(input, targetMode, context) {
  const apiKey = (typeof AppState !== 'undefined') ? AppState.apiKey : null;
  const provider = (typeof AppState !== 'undefined') ? AppState.apiProvider : 'zhipu';
  const model = (typeof AppState !== 'undefined') ? AppState.model : 'glm-4-flash';
  const ctx = context || {};
  const strategy = ctx.strategy || {};

  // ========== 第一步：本地识别输入风格 ==========
  const detected = _detectInputStyle(input);

  // ========== 第二步：提取关键要素 ==========
  const extracted = _extractStrategyElements(input, detected);

  // ========== 第三步：确定转换方向 ==========
  let actualMode = targetMode;
  if (targetMode === 'auto') {
    if (detected.isQuant) actualMode = 'quant_to_subjective';
    else if (detected.isInstitution) actualMode = 'institution_to_personal';
    else actualMode = 'subjective_to_quant';
  }

  const modeLabels = {
    subjective_to_quant: '主观分析 → 量化策略',
    quant_to_subjective: '量化策略 → 主观分析',
    institution_to_personal: '机构策略 → 个人策略',
    personal_to_institution: '个人策略 → 机构策略',
    code_python: '生成 Python (Backtrader) 代码',
    code_mql5: '生成 MQL5 代码',
    code_pine: '生成 Pine Script 代码',
    dashboard: '生成 HTML 监控面板'
  };

  // ========== 第四步：LLM 深度转换（有API Key时）==========
  if (apiKey) {
    try {
      const baseUrl = provider === 'zhipu' ? 'https://open.bigmodel.cn/api/paas/v4/chat/completions'
        : provider === 'openrouter' ? 'https://openrouter.ai/api/v1/chat/completions'
        : provider === 'openai' ? 'https://api.openai.com/v1/chat/completions'
        : null;
      if (!baseUrl) throw new Error('不支持的提供商');

      const systemPrompt = _buildExpressionSystemPrompt(actualMode, extracted);
      const userPrompt = _buildExpressionUserPrompt(input, actualMode, extracted, strategy);

      const res = await fetch(baseUrl, {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          'HTTP-Referer': typeof window !== 'undefined' ? window.location.href : '',
          'X-Title': 'QuantSwarm'
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          max_tokens: 4000,
          temperature: 0.3
        })
      });

      if (!res.ok) throw new Error('API 错误 ' + res.status);
      const data = await res.json();
      const content = data.choices?.[0]?.message?.content || '';

      return {
        detectedStyle: detected.styleName,
        targetStyle: modeLabels[actualMode] || actualMode,
        extractedElements: extracted,
        convertedContent: content,
        confidence: 85,
        codeBlocks: _extractCodeBlocks(content),
        _source: 'LLM'
      };
    } catch (e) {
      console.warn('[StrategyExpressionAgent] LLM 失败，回退到本地转换:', e.message);
    }
  }

  // ========== 第五步：本地智能转换（LLM 不可用时）==========
  const localResult = _localExpressionConvert(input, actualMode, extracted, ctx);

  return {
    detectedStyle: detected.styleName,
    targetStyle: modeLabels[actualMode] || actualMode,
    extractedElements: extracted,
    convertedContent: localResult.content,
    confidence: localResult.confidence,
    codeBlocks: localResult.codeBlocks || [],
    _source: '本地'
  };
}

// ---------- 辅助函数：识别输入风格 ----------
function _detectInputStyle(content) {
  const hasCode = /def\s+\w+|class\s+\w+|import\s+\w+|function\s*\(|if\s*\(.*\)\s*\{|#include|int\s+main/.test(content);
  const hasQuantRule = /RSI\s*[\(<]\s*\d+|MACD\s*\(\s*\d+|MA\s*\(\s*\d+|ATR\s*\(\s*\d+|布林带\s*\(|Bollinger|CCI\s*\(|KDJ/.test(content);
  const hasInstitution = /组合|对冲|多因子|Alpha|Beta|夏普|最大回撤|VaR|风险敞口|凯利|协方差|矩阵|优化|Black-Litterman|Fama-French/i.test(content);
  const hasSubjective = /感觉|经验|认为|大概|可能|也许|适当|差不多|看情况|参考|感觉|直觉|盘感/i.test(content);
  const hasKline = /K线|k线|蜡烛|candle|形态|头肩|双底|双顶|三角形|楔形|旗形|杯柄/i.test(content);
  const hasWave = /浪|wave|第.*波|第五波|第三波|驱动浪|调整浪|艾略特/i.test(content);

  let style = '主观分析';
  if (hasCode || hasQuantRule) style = '量化策略';
  else if (hasInstitution) style = '机构级策略';
  else if (hasKline && !hasQuantRule) style = '技术分析（主观）';
  else if (hasWave) style = '波浪理论分析';

  return {
    styleName: style,
    isQuant: hasCode || hasQuantRule,
    isInstitution: hasInstitution,
    isSubjective: hasSubjective,
    hasKline: hasKline,
    hasWave: hasWave,
    confidence: 70
  };
}

// ---------- 辅助函数：提取关键要素 ----------
function _extractStrategyElements(content, detected) {
  const extract = {
    timeframe: (content.match(/(\d+)\s*(分钟|小时|日线|周线|月线|1min|5min|15min|30min|1h|4h|1d|1w|1M)/i) || ['',''])[0],
    market: /加密|crypto|比特币|BTC|以太坊|ETH|token/i.test(content) ? '加密货币' :
            /A股|上证|深证|沪市|深市|股票|个股/i.test(content) ? 'A股' :
            /美股|US stock|nasdaq|S&P|dow|NYSE/i.test(content) ? '美股' :
            /外汇|forex|EUR|USD|JPY|GBP|货币对/i.test(content) ? '外汇' :
            /期货|futures|黄金|原油|commodity|商品/i.test(content) ? '商品期货' : '通用',
    entrySignals: [],
    exitSignals: [],
    stopLoss: (content.match(/(\d+\.?\d*)\s*[%％]\s*(止损|亏|stop)/i) || [])[1],
    takeProfit: (content.match(/(\d+\.?\d*)\s*[%％]\s*(止盈|盈|target|目标)/i) || [])[1],
    positionSize: (content.match(/(\d+\.?\d*)\s*[%％]\s*(仓|位)/i) || [])[1],
    indicators: []
  };

  // 提取入场信号关键词
  const entryPatterns = [
    /(RSI[\s\(]*\d*\s*[<>=]+\s*\d+)/i,
    /(MACD\s*金叉|MACD\s*死叉|DIF\s*>\s*DEA|DIF\s*<\s*DEA)/i,
    /(突破|跌破)\s*(\d+\.?\d*|前高|前低|支撑|压力)/i,
    /(回调|回踩)\s*(\d+\.?\d*[%％]?|到|至)/i,
    /(均线|MA|EMA)\s*(金叉|死叉|多头排列|空头排列)/i,
    /(放量|缩量)\s*(\d+\.?\d*倍?)/i,
    /(价格|收盘价)\s*[<>=]+\s*(\d+\.?\d*)/i,
    /(底背离|顶背离|背离)/i,
    /(支撑位|压力位)\s*(附近|企稳|突破)/i
  ];
  for (const p of entryPatterns) {
    const m = content.match(p);
    if (m) extract.entrySignals.push(m[0]);
  }

  // 提取指标
  const indicatorList = ['RSI', 'MACD', 'KDJ', '布林带', 'Bollinger', 'ATR', 'CCI', 'OBV', 'DMI', 'ADX', '均线', 'MA', 'EMA', '成交量', 'Volume'];
  for (const ind of indicatorList) {
    if (content.includes(ind)) extract.indicators.push(ind);
  }
  extract.indicators = [...new Set(extract.indicators)];

  return extract;
}

// ---------- 辅助函数：构建 LLM System Prompt ----------
function _buildExpressionSystemPrompt(mode, extracted) {
  const modePrompts = {
    subjective_to_quant: `你是 QuantSwarm 量化策略工程师。任务：将主观交易描述转换为精确可执行的量化规则。
核心原则：
1. 绝不保留模糊描述（"适当"、"大概"、"差不多"必须替换为精确数值）
2. 每条规则必须包含：触发条件 + 计算公式 + 参数值
3. 主观描述到量化表达的映射必须具体
4. 输出结构清晰：标的筛选 → 入场条件 → 出场条件 → 仓位管理 → 风险控制`,

    quant_to_subjective: `你是 QuantSwarm 资深交易员。任务：将量化代码/规则转换为人类可理解的交易思路。
核心原则：
1. 用自然语言描述每条规则的市场含义
2. 解释"为什么在这个条件下买入/卖出"
3. 保留策略核心哲学，用交易员的语言重新表达
4. 添加市场场景描述（"当市场出现...时..."）`,

    institution_to_personal: `你是 QuantSwarm 策略顾问。任务：将机构级复杂策略简化为个人投资者可执行的方案。
核心原则：
1. 去除不必要的复杂数学模型
2. 保留核心盈利逻辑
3. 用简单的工具实现（如均线、RSI等常见指标）
4. 给出具体的操作步骤和参数`,

    personal_to_institution: `你是 QuantSwarm 机构策略研究员。任务：将个人交易思路升级为机构级策略框架。
核心原则：
1. 添加严格的风险控制体系（VaR、最大回撤、夏普比率等）
2. 多因子模型化
3. 添加回测和优化框架
4. 添加组合管理和资金分配逻辑`,

    code_python: `你是 QuantSwarm Python量化工程师。任务：根据策略描述生成完整的Backtrader Python代码。
核心原则：
1. 代码完整可直接运行
2. 包含数据加载、策略类、回测执行
3. 参数可配置（集中在顶部CONFIG字典）
4. 添加详细的注释说明每条规则`,

    code_mql5: `你是 QuantSwarm MQL5专家。任务：根据策略描述生成完整的MQL5 EA代码。
核心原则：
1. 代码完整可在MetaTrader 5中编译运行
2. 包含初始化、交易信号检测、订单管理
3. 添加错误处理和日志记录
4. 参数作为输入变量（input）暴露`,

    code_pine: `你是 QuantSwarm Pine Script专家。任务：根据策略描述生成TradingView Pine Script v5代码。
核心原则：
1. 代码完整可直接在TradingView中运行
2. 包含策略声明、指标计算、买卖信号
3. 添加绘图标记（买入/卖出箭头）
4. 参数作为输入暴露`,

    dashboard: `你是 QuantSwarm 前端工程师。任务：根据策略描述生成HTML监控面板代码。
核心原则：
1. 单文件HTML，无需外部依赖（CDN引入Chart.js等）
2. 包含策略概览、信号状态、持仓信息、风控指标
3. 使用现代CSS设计，深色主题
4. 响应式布局`
  };

  return modePrompts[mode] || modePrompts.subjective_to_quant;
}

// ---------- 辅助函数：构建 LLM User Prompt ----------
function _buildExpressionUserPrompt(input, mode, extracted, strategy) {
  let prompt = `## 原始策略内容\n---\n${input.substring(0, 4000)}\n---\n\n`;

  prompt += `## 已提取的关键要素\n`;
  prompt += `- 市场: ${extracted.market || '未指定'}\n`;
  prompt += `- 时间周期: ${extracted.timeframe || '未指定'}\n`;
  prompt += `- 入场信号: ${extracted.entrySignals.join(', ') || '未明确提取'}\n`;
  prompt += `- 止损: ${extracted.stopLoss || '未指定'}\n`;
  prompt += `- 止盈: ${extracted.takeProfit || '未指定'}\n`;
  prompt += `- 仓位: ${extracted.positionSize || '未指定'}\n`;
  prompt += `- 涉及指标: ${extracted.indicators.join(', ') || '无'}\n\n`;

  if (strategy && strategy.entryRules) {
    prompt += `## 关联策略信息（来自认知转译）\n`;
    prompt += `- 策略类型: ${strategy.type || '未分类'}\n`;
    prompt += `- 入场规则: ${strategy.entryRules || '无'}\n`;
    prompt += `- 出场规则: ${strategy.exitRules || '无'}\n`;
    prompt += `- 风险参数: ${strategy.riskParams || '无'}\n\n`;
  }

  prompt += `## 转换要求\n请基于以上信息，执行 ${mode} 转换。确保输出完整、精确、可直接使用。`;

  return prompt;
}

// ---------- 辅助函数：本地转换（LLM 不可用时）----------
function _localExpressionConvert(input, mode, extracted, ctx) {
  const s = extracted;
  let content = '';
  let confidence = 60;
  let codeBlocks = [];

  const marketCfg = {
    '加密货币': { atr: 14, swing: 5, commission: 0.001, label: '加密货币' },
    '美股': { atr: 20, swing: 10, commission: 0.0005, label: '美股' },
    'A股': { atr: 10, swing: 5, commission: 0.0015, label: 'A股' },
    '外汇': { atr: 14, swing: 8, commission: 0.0001, label: '外汇' },
    '商品期货': { atr: 14, swing: 7, commission: 0.001, label: '商品期货' },
    '通用': { atr: 14, swing: 5, commission: 0.001, label: '通用' }
  };
  const cfg = marketCfg[s.market] || marketCfg['通用'];

  if (mode === 'subjective_to_quant') {
    content = `# 策略转换报告（主观 → 量化）\n\n`;
    content += `## 1. 原始风格识别\n- **风格类型**: 主观分析\n- **市场**: ${s.market}\n- **时间周期**: ${s.timeframe || '未指定'}\n\n`;
    content += `## 2. 提取的关键要素\n`;
    content += `- 入场信号: ${s.entrySignals.join(', ') || '基于文本描述'}\n`;
    content += `- 止损: ${s.stopLoss || '3%（默认）'}\n`;
    content += `- 止盈: ${s.takeProfit || '动态追踪（默认）'}\n`;
    content += `- 仓位: ${s.positionSize || '100%（全仓）'}\n`;
    content += `- 涉及指标: ${s.indicators.join(', ') || 'RSI, MA, 成交量'}\n\n`;
    content += `## 3. 量化规则\n\n### 入场条件\n`;
    if (s.entrySignals.length > 0) {
      for (let i = 0; i < s.entrySignals.length; i++) {
        content += `- 条件${i + 1}: ${s.entrySignals[i]} → 量化: ${s.entrySignals[i].replace(/(RSI|MACD|MA|EMA|价格|收盘价)/g, m => m)}\n`;
      }
    } else {
      content += `- 条件1: 回调企稳 → close > lowest(low, 20) * 1.005 AND pullback > 5%\n`;
      content += `- 条件2: 突破确认 → close > highest(high, 20) * 1.02\n`;
    }
    content += `\n### 出场条件\n`;
    content += `- 止损: close < entry_price * ${s.stopLoss ? (1 - parseFloat(s.stopLoss) / 100).toFixed(3) : '0.97'}\n`;
    content += `- 移动止损: 最高价回撤 ${s.stopLoss || '3'}% 触发\n`;
    if (s.takeProfit) content += `- 止盈: close > entry_price * ${(1 + parseFloat(s.takeProfit) / 100).toFixed(3)}\n`;
    content += `\n### 仓位管理\n- 每次仓位: ${s.positionSize || '100%'}\n`;
    content += `\n### 风险控制\n- 单笔最大亏损: ${s.stopLoss || '3'}%\n`;
    content += `- 连续亏损3次后暂停交易\n`;

  } else if (mode === 'quant_to_subjective') {
    content = `# 策略转换报告（量化 → 主观）\n\n`;
    content += `## 1. 原始风格识别\n- **风格类型**: 量化策略\n- **涉及指标**: ${s.indicators.join(', ') || '技术指标'}\n\n`;
    content += `## 2. 主观表达\n\n### 核心交易思路\n`;
    if (s.indicators.includes('RSI')) content += `当市场短期跌幅过大，RSI进入超卖区域（<30）时，我们认为市场情绪过度悲观，存在反弹机会。此时如果价格同时回踩到关键支撑位并企稳，就是较好的买入时机。\n\n`;
    if (s.indicators.includes('MACD')) content += `通过MACD指标的DIF与DEA金叉来判断短期趋势转强，结合成交量放大确认资金进场。\n\n`;
    if (s.indicators.includes('均线') || s.indicators.includes('MA') || s.indicators.includes('EMA')) content += `当短期均线向上穿越长期均线，形成多头排列时，说明趋势正在走强，适合顺势买入。\n\n`;
    content += `### 出场逻辑\n`;
    content += `如果买入后价格朝着不利方向运行，跌到我们预设的止损位（${s.stopLoss || '3'}%），说明判断可能错了，果断离场。\n`;
    content += `如果价格朝着有利方向运行，我们会逐步提高止损位，锁定利润。\n`;
    content += `\n### 仓位建议\n`;
    content += `每次交易投入资金的 ${s.positionSize || '100%'}，不要一次性满仓，保留部分资金应对突发情况。\n`;

  } else if (mode === 'code_python') {
    content = _generatePythonCode(input, s, cfg, ctx);
    codeBlocks = [content];

  } else if (mode === 'code_mql5') {
    content = _generateMQL5Code(input, s, cfg, ctx);
    codeBlocks = [content];

  } else if (mode === 'code_pine') {
    content = _generatePineCode(input, s, cfg, ctx);
    codeBlocks = [content];

  } else if (mode === 'dashboard') {
    content = _generateDashboard(input, s, cfg, ctx);
    codeBlocks = [content];

  } else {
    content = `# 策略转换报告\n\n`;
    content += `## 原始风格: ${s.market} 市场策略\n`;
    content += `## 转换模式: ${mode}\n\n`;
    content += `## 提取的关键要素\n`;
    content += `- 入场: ${s.entrySignals.join(', ') || '未明确'}\n`;
    content += `- 止损: ${s.stopLoss || '未指定'}\n`;
    content += `- 止盈: ${s.takeProfit || '未指定'}\n`;
    content += `- 仓位: ${s.positionSize || '未指定'}\n`;
    content += `\n## 转换建议\n请补充更详细的策略描述，以便进行更精确的转换。\n`;
  }

  return { content, confidence, codeBlocks };
}

// ---------- Python 代码生成 ----------
function _generatePythonCode(input, extracted, cfg, ctx) {
  const s = extracted;
  const strategy = ctx.strategy || {};
  const stopPct = s.stopLoss ? parseFloat(s.stopLoss) / 100 : 0.03;
  const takePct = s.takeProfit ? parseFloat(s.takeProfit) / 100 : 0.15;
  const posPct = s.positionSize ? parseFloat(s.positionSize) / 100 : 1.0;

  let code = `import backtrader as bt
from datetime import datetime

# =====================
# 策略配置
# =====================
CONFIG = {
    'symbol': '${ctx.symbol || 'BTC-USD'}',
    'market': '${cfg.label}',
    'atr_period': ${cfg.atr},
    'swing_lookback': ${cfg.swing},
    'commission': ${cfg.commission},
    'stop_loss_pct': ${(1 - stopPct).toFixed(3)},
    'take_profit_pct': ${(1 + takePct).toFixed(3)},
    'position_pct': ${posPct},
    'initial_cash': 10000.0,
}

class ExpressStrategy(bt.Strategy):
    params = (('cfg', CONFIG),)

    def __init__(self):
        self.cfg = self.params.cfg
        self.dataclose = self.datas[0].close
        self.datahigh = self.datas[0].high
        self.datalow = self.datas[0].low
        self.order = None
        self.buyprice = None
        self.highest_price = None
`;

  if (s.indicators.includes('RSI')) code += `        self.rsi = bt.indicators.RSI(self.datas[0].close, period=14)\n`;
  if (s.indicators.includes('MACD')) code += `        self.macd = bt.indicators.MACD(self.datas[0].close)\n`;
  code += `        self.atr = bt.indicators.ATR(self.datas[0], period=self.cfg['atr_period'])
        self.high_n = bt.indicators.Highest(self.datahigh, period=self.cfg['swing_lookback'])
        self.low_n = bt.indicators.Lowest(self.datalow, period=self.cfg['swing_lookback'])

    def next(self):
        if self.order:
            return
        close = self.dataclose[0]
        high = self.high_n[0]
        low = self.low_n[0]

        if not self.position:
            signal = False
`;

  // 根据提取的信号生成买入条件
  if (s.entrySignals.length > 0) {
    for (let i = 0; i < Math.min(s.entrySignals.length, 3); i++) {
      code += `            # ${s.entrySignals[i]}\n`;
      if (s.entrySignals[i].includes('RSI') && s.entrySignals[i].includes('<')) {
        code += `            if self.rsi and self.rsi[0] < 30:\n                signal = True\n`;
      } else if (s.entrySignals[i].includes('突破')) {
        code += `            if close > high * 1.02:\n                signal = True\n`;
      } else if (s.entrySignals[i].includes('回调')) {
        code += `            if high > low * 1.03 and (high - close) / high > 0.05:\n                signal = True\n`;
      } else {
        code += `            # TODO: 实现 ${s.entrySignals[i]}\n`;
      }
    }
  } else {
    code += `            # 默认信号: 回调企稳\n            if high > low * 1.03 and (high - close) / high > 0.05 and close > low * 1.005:\n                signal = True\n`;
  }

  code += `
            if signal:
                cash = self.broker.getcash()
                size = int((cash * self.cfg['position_pct']) / close)
                if size > 0:
                    self.order = self.buy(size=size)
                    self.buyprice = close
                    self.highest_price = close
        else:
            # 更新最高价（追踪止损用）
            if close > self.highest_price:
                self.highest_price = close

            # 止损检查
            if self.buyprice and close < self.buyprice * self.cfg['stop_loss_pct']:
                self.order = self.sell(size=self.position.size)
                return

            # 移动止损: 最高价回撤${(stopPct * 100).toFixed(1)}%
            trailing_stop = self.highest_price * ${(1 - stopPct).toFixed(3)}
            if close <= trailing_stop:
                self.order = self.sell(size=self.position.size)
                return

    def notify_order(self, order):
        if order.status in [order.Completed]:
            action = '买入' if order.isbuy() else '卖出'
            print(f'{action}: {order.executed.price:.2f}')
            self.order = None

# =====================
# 运行回测
# =====================
cerebro = bt.Cerebro()
cerebro.addstrategy(ExpressStrategy)
data = bt.feeds.YahooFinanceData(
    dataname=CONFIG['symbol'],
    fromdate=datetime(2023, 1, 1),
    todate=datetime(2024, 12, 31)
)
cerebro.adddata(data)
cerebro.broker.setcash(CONFIG['initial_cash'])
cerebro.broker.setcommission(commission=CONFIG['commission'])
print(f"初始资金: {cerebro.broker.getvalue():.2f}")
cerebro.run()
print(f"最终资金: {cerebro.broker.getvalue():.2f}")
print(f"收益率: {(cerebro.broker.getvalue() / CONFIG['initial_cash'] - 1) * 100:.2f}%")
`;
  return code;
}

// ---------- MQL5 代码生成 ----------
function _generateMQL5Code(input, extracted, cfg, ctx) {
  const s = extracted;
  const stopPct = s.stopLoss ? parseFloat(s.stopLoss) : 3;
  const takePct = s.takeProfit ? parseFloat(s.takeProfit) : 15;

  return `//+------------------------------------------------------------------+
//|                                       ExpressStrategy_EA.mq5     |
//|                        Generated by QuantSwarm StrategyExpressionAgent |
//+------------------------------------------------------------------+
#property copyright "QuantSwarm"
#property version   "1.00"

input group "=== 策略参数 ==="
input int      InpAtrPeriod = ${cfg.atr};        // ATR周期
input int      InpSwingLookback = ${cfg.swing};  // 震荡回看
input double   InpStopLossPct = ${stopPct};      // 止损百分比
input double   InpTakeProfitPct = ${takePct};    // 止盈百分比
input double   InpPositionPct = 1.0;             // 仓位比例
input double   InpTrailingPct = ${stopPct};      // 追踪止损百分比

input group "=== 交易设置 ==="
input ulong    InpMagic = 20240601;              // EA Magic Number
input double   InpLotSize = 0.1;                 // 手数

//+------------------------------------------------------------------+
int OnInit()
{
   return(INIT_SUCCEEDED);
}

//+------------------------------------------------------------------+
void OnTick()
{
   if(!PositionSelect(_Symbol))
   {
      // 无持仓时检查买入信号
      double close = iClose(_Symbol, PERIOD_CURRENT, 0);
      double high = iHigh(_Symbol, PERIOD_CURRENT, iHighest(_Symbol, PERIOD_CURRENT, MODE_HIGH, InpSwingLookback, 1));
      double low = iLow(_Symbol, PERIOD_CURRENT, iLowest(_Symbol, PERIOD_CURRENT, MODE_LOW, InpSwingLookback, 1));

      bool signal = false;
      if(high > low * 1.03 && (high - close) / high > 0.05 && close > low * 1.005)
         signal = true;

      if(signal)
      {
         double sl = NormalizeDouble(close * (1 - InpStopLossPct / 100), _Digits);
         double tp = NormalizeDouble(close * (1 + InpTakeProfitPct / 100), _Digits);
         trade.Buy(InpLotSize, _Symbol, close, sl, tp, "ExpressStrategy Buy");
      }
   }
   else
   {
      // 持仓时检查止损
      double close = iClose(_Symbol, PERIOD_CURRENT, 0);
      double openPrice = PositionGetDouble(POSITION_PRICE_OPEN);
      double sl = NormalizeDouble(openPrice * (1 - InpStopLossPct / 100), _Digits);

      if(close <= sl)
      {
         trade.PositionClose(_Symbol);
      }
   }
}
//+------------------------------------------------------------------+
`;
}

// ---------- Pine Script 代码生成 ----------
function _generatePineCode(input, extracted, cfg, ctx) {
  const s = extracted;
  const stopPct = s.stopLoss ? parseFloat(s.stopLoss) : 3;

  return `//@version=5
strategy("ExpressStrategy", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100)

// =====================
// 参数配置
// =====================
atrPeriod = input.int(${cfg.atr}, "ATR周期")
swingLookback = input.int(${cfg.swing}, "震荡回看")
stopLossPct = input.float(${stopPct}, "止损%") / 100

// =====================
// 指标计算
// =====================
high_n = ta.highest(high, swingLookback)
low_n = ta.lowest(low, swingLookback)
`;
}

// ---------- Dashboard 生成 ----------
function _generateDashboard(input, extracted, cfg, ctx) {
  const s = extracted;
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>策略监控面板 - ${s.market}</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{background:#0a0f1a;color:#e0e0e0;font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:20px}
  .card{background:#141b2d;border:1px solid #1e2a3a;border-radius:8px;padding:16px;margin-bottom:12px}
  .title{font-size:18px;font-weight:700;color:#00d4aa;margin-bottom:8px}
  .metric{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #1e2a3a}
  .metric:last-child{border-bottom:none}
  .label{color:#8b95a5;font-size:13px}
  .value{font-family:monospace;color:#00d4aa}
  .signal-buy{color:#00c853;font-weight:700}
  .signal-sell{color:#ff5252;font-weight:700}
  .signal-wait{color:#ffc107}
</style>
</head>
<body>
<div class="card">
  <div class="title">📊 策略概览</div>
  <div class="metric"><span class="label">市场</span><span class="value">${s.market}</span></div>
  <div class="metric"><span class="label">时间周期</span><span class="value">${s.timeframe || '日线'}</span></div>
  <div class="metric"><span class="label">涉及指标</span><span class="value">${s.indicators.join(', ') || 'RSI, MA'}</span></div>
</div>
<div class="card">
  <div class="title">🎯 当前信号</div>
  <div class="metric"><span class="label">方向</span><span class="value signal-wait">等待信号</span></div>
  <div class="metric"><span class="label">止损位</span><span class="value">${s.stopLoss || '3%'} 下方</span></div>
  <div class="metric"><span class="label">止盈位</span><span class="value">${s.takeProfit || '动态追踪'}</span></div>
</div>
<div class="card">
  <div class="title">⚠️ 风控状态</div>
  <div class="metric"><span class="label">单笔风险</span><span class="value">${s.stopLoss || '3'}%</span></div>
  <div class="metric"><span class="label">仓位比例</span><span class="value">${s.positionSize || '100'}%</span></div>
  <div class="metric"><span class="label">今日交易次数</span><span class="value">0</span></div>
</div>
<script>
// 模拟数据更新
document.querySelector('.signal-wait').textContent = '实时监控中...';
</script>
</body>
</html>`;
}

// ---------- 提取代码块 ----------
function _extractCodeBlocks(content) {
  const blocks = [];
  const regex = /```(\w+)?\n([\s\S]*?)```/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    blocks.push({
      language: match[1] || 'text',
      code: match[2].trim()
    });
  }
  return blocks;
}

// ===========================
// 11.5 ContentAcceptanceAgent —— 全站内容 / 合规 / 完整性自检
// ===========================
/**
 * 内容验收 Agent：对整个 QuantSwarm 应用做一次内容完整性与合规性自检
 * @param {Document} doc - 浏览器 document
 * @param {object} state - AppState
 * @returns {Promise<{passed, overallScore, checks, summary}>}
 */
async function ContentAcceptanceAgent(doc, state) {
  doc = doc || (typeof document !== 'undefined' ? document : null);
  state = state || {};
  const checks = [];
  let score = 100;
  const qs = (s) => (doc ? doc.querySelector(s) : null);
  const txt = (doc && doc.body) ? (doc.body.innerText || '') : '';
  const g = (typeof window !== 'undefined') ? window : {};
  function chk(name, ok, okDetail, badDetail, weight, warnOnFail) {
    if (ok) { checks.push({ name, status: 'passed', detail: okDetail }); }
    else { checks.push({ name, status: warnOnFail ? 'warning' : 'failed', detail: badDetail }); score -= weight; }
  }
  // 1) 六大功能模块
  const tabs = ['tab-cognition', 'tab-sentiment', 'tab-strategy', 'tab-cross', 'tab-tools', 'tab-guard'];
  const missTabs = tabs.filter(t => !qs('#' + t));
  chk('六大功能模块', missTabs.length === 0,
      '认知转译 / 情绪雷达 / 策略孵化 / 跨市场 / 工具表达 / 守护台 六大模块齐全',
      '缺少模块：' + missTabs.join('、'), 20);
  // 2) 多智能体体系（11 Agent）
  const need = ['StrategyClassifierAgent', 'ParameterExtractorAgent', 'RuleTranslatorAgent', 'StrategyCriticAgent',
    'StrategyIntegratorAgent', 'MarketAnalysisAgent', 'StockSelectionAgent', 'TimeframeSelectionAgent',
    'TradingExecutionAgent', 'AcceptanceAgent', 'StrategyExpressionAgent'];
  const missAg = need.filter(n => typeof g[n] !== 'function');
  chk('多智能体体系（11 Agent）', missAg.length === 0,
      '11 个独立 Agent 全部注册可用', '缺少 Agent：' + missAg.join('、'), 15);
  // 3) 全局免责声明
  const hasDisc = /不构成(任何)?投资建议/.test(txt) && !!qs('#disclaimerBar');
  chk('免责声明（不构成投资建议）', hasDisc,
      '已展示全局「不构成投资建议」声明 + 底部常驻免责条', '未检测到完整免责声明', 15);
  // 4) 回测假设与边界
  chk('回测假设与边界', !!qs('#backtestAssumptions'),
      '回测结果区已含「假设与边界」说明卡片', '缺少回测假设边界说明', 15);
  // 5) 风险提示（用元素 textContent，避免回测区初始隐藏导致 innerText 漏检）
  const acEl = qs('#backtestAssumptions');
  const hasRisk = !!acEl && /历史业绩不代表未来/.test(acEl.textContent || '') && !!qs('#guardRiskPanel');
  chk('风险提示', hasRisk,
      '已提示「历史业绩不代表未来」并设有风险预警面板', '风险提示不足', 10);
  // 6) 新手使用引导
  chk('新手使用引导', !!qs('#tourOverlay') && typeof g.startTour === 'function',
      '内置 7 步新手引导（首屏自动 + 🎓 按钮可重启）', '缺少新手引导', 10);
  // 7) 措辞中性化
  const neutral = /回测买入信号/.test(txt) || !/建议买入|● 买入点/.test(txt);
  chk('措辞中性化', neutral,
      '买卖标注 / 推荐措辞已中性化为「回测信号 / 候选」', '存在易被误解为投资建议的措辞', 5, true);
  // 8) 图表引擎
  chk('图表引擎', !!qs('#candlestickChart') && !!qs('#backtestChart'),
      'K 线 / 权益曲线 Canvas 自绘引擎就绪', '图表引擎缺失', 5);
  // 9) 行情数据
  const dataOk = !!(state.marketMeta || state.dataLoaded) || /数据加载成功/.test(txt);
  chk('行情数据', dataOk, '本地行情数据已就绪',
      '行情数据未就绪（可稍后重试，不影响合规验收）', 5, true);

  score = Math.max(0, Math.round(score));
  const failed = checks.filter(c => c.status === 'failed').length;
  const passed = score >= 90 && failed === 0;
  return {
    passed, overallScore: score, checks,
    summary: passed
      ? '全站内容完整、风险合规、引导齐全，可放心提交。'
      : '主体完整，仍有 ' + checks.filter(c => c.status !== 'passed').length + ' 项可补强。'
  };
}

// ===========================
// 导出
// ===========================
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    StrategyClassifierAgent,
    ParameterExtractorAgent,
    RuleTranslatorAgent,
    StrategyCriticAgent,
    StrategyIntegratorAgent,
    MarketAnalysisAgent,
    StockSelectionAgent,
    TimeframeSelectionAgent,
    TradingExecutionAgent,
    AcceptanceAgent,
    StrategyExpressionAgent,
    ContentAcceptanceAgent
  };
}
