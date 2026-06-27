/**
 * 市场数据自动更新脚本
 * 通过 CORS 代理访问 Yahoo Finance，通过新浪获取 A 股数据
 * 
 * 用法: node update-market-data.js [数据目录]
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const DATA_DIR = process.argv[2] || path.join(__dirname, '..', 'market_data');

const MARKETS = {
  'crypto.json': {
    symbols: ['BTC-USD','ETH-USD','XRP-USD','ADA-USD','DOGE-USD'],
    label: '加密货币', source: 'yahoo'
  },
  'us-stock.json': {
    symbols: ['AAPL','MSFT','NVDA','GOOGL','AMZN'],
    label: '美股', source: 'yahoo'
  },
  'a-stock.json': {
    symbols: ['600519.SS','000858.SZ','601318.SS','600036.SS','000001.SZ'],
    label: 'A股', source: 'sina'
  },
  'forex.json': {
    symbols: ['EURUSD=X','GBPUSD=X','USDJPY=X','AUDUSD=X','USDCAD=X'],
    label: '外汇', source: 'yahoo'
  },
  'commodity.json': {
    symbols: ['GC=F','SI=F','CL=F','NG=F','ZW=F'],
    label: '大宗商品', source: 'yahoo'
  }
};

const PROXIES = [
  'https://api.allorigins.win/raw?url=',
  'https://corsproxy.io/?',
  'https://api.codetabs.com/v1/proxy?quest=',
  'https://thingproxy.freeboard.io/fetch/'
];

function log(msg) {
  const now = new Date().toLocaleString('zh-CN');
  console.log(`[${now}] ${msg}`);
}

function round(v) {
  if (v === null || v === undefined || isNaN(v)) return 0;
  return Math.round(v * 10000) / 10000;
}

function httpGet(url, timeout = 20000) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    const req = client.get(url, { timeout, headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        httpGet(res.headers.location, timeout).then(resolve).catch(reject);
        return;
      }
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error('HTTP ' + res.statusCode));
          return;
        }
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error('JSON parse error')); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
  });
}

async function fetchFromYahoo(symbol, startTs, endTs) {
  const p1 = startTs || Math.floor(Date.now() / 1000) - 86400 * 60;
  const p2 = endTs || Math.floor(Date.now() / 1000);
  const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&period1=${p1}&period2=${p2}`;

  for (const proxy of PROXIES) {
    try {
      const url = proxy + encodeURIComponent(yahooUrl);
      const data = await httpGet(url, 20000);
      if (data.chart?.error) {
        log(`Yahoo错误 ${symbol}: ${data.chart.error.description}`);
        continue;
      }
      const q = data.chart?.result?.[0]?.indicators?.quote?.[0];
      const ts = data.chart?.result?.[0]?.timestamp;
      if (!q || !ts) { log(`${symbol}: 无数据`); continue; }
      const result = ts.map((t, i) => ({
        date: new Date(t * 1000).toISOString().split('T')[0],
        timestamp: t,
        open: round(q.open?.[i]),
        high: round(q.high?.[i]),
        low: round(q.low?.[i]),
        close: round(q.close?.[i]),
        volume: Math.floor(q.volume?.[i] || 0)
      })).filter(c => c.close > 0);
      if (result.length > 0) {
        log(`Yahoo成功 ${symbol}: ${result.length} 条`);
        return result;
      }
    } catch (e) {
      log(`代理 ${proxy} 失败: ${e.message}`);
    }
  }
  throw new Error(`Yahoo所有代理失败: ${symbol}`);
}

async function fetchFromSina(symbol) {
  let sinaCode = symbol;
  let prefix = '';
  if (symbol.match(/\.(SS|ss)$/)) {
    sinaCode = symbol.replace(/\.(SS|ss)$/, '');
    prefix = 'sh';
  } else if (symbol.match(/\.(SZ|sz)$/)) {
    sinaCode = symbol.replace(/\.(SZ|sz)$/, '');
    prefix = 'sz';
  }
  const url = `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=${prefix}${sinaCode}&scale=240&ma=no&datalen=100`;
  try {
    const data = await httpGet(url, 15000);
    if (!Array.isArray(data)) throw new Error('新浪返回格式异常');
    return data.map(d => ({
      date: d.day,
      timestamp: Math.floor(new Date(d.day).getTime() / 1000),
      open: parseFloat(d.open),
      high: parseFloat(d.high),
      low: parseFloat(d.low),
      close: parseFloat(d.close),
      volume: Math.floor(parseFloat(d.volume) || 0)
    })).filter(c => c.close > 0).sort((a, b) => a.timestamp - b.timestamp);
  } catch (e) {
    throw new Error('新浪获取失败 ' + symbol + ': ' + e.message);
  }
}

async function updateMarketFile(filename, config) {
  const filepath = path.join(DATA_DIR, filename);
  log(`=== 更新 ${config.label} (${filename}) ===`);

  let existing = {};
  try {
    existing = JSON.parse(fs.readFileSync(filepath, 'utf8'));
    log(`现有数据: ${Object.keys(existing).length} 个标的`);
  } catch (e) {
    log(`文件不存在，将创建新文件`);
  }

  const updated = {};
  let totalNew = 0;

  for (const symbol of config.symbols) {
    const oldData = existing[symbol] || [];
    const lastDate = oldData.length > 0 ? oldData[oldData.length - 1].date : null;
    log(`处理 ${symbol}: 现有 ${oldData.length} 条, 最后 ${lastDate || '无'}`);

    let newData = [];
    try {
      if (config.source === 'sina') {
        newData = await fetchFromSina(symbol);
        if (lastDate) {
          const seen = new Set(oldData.map(d => d.date));
          newData = newData.filter(d => !seen.has(d.date));
        }
        log(`${symbol}: 新增 ${newData.length} 条`);
      } else {
        const startTs = lastDate ? Math.floor(new Date(lastDate).getTime() / 1000) - 86400 : null;
        newData = await fetchFromYahoo(symbol, startTs, null);
        if (lastDate) {
          const seen = new Set(oldData.map(d => d.date));
          newData = newData.filter(d => !seen.has(d.date));
        }
        log(`${symbol}: 新增 ${newData.length} 条`);
      }
    } catch (e) {
      log(`${symbol} 获取失败: ${e.message}`);
      updated[symbol] = oldData;
      continue;
    }

    const merged = [...oldData, ...newData].sort((a, b) => a.timestamp - b.timestamp);
    updated[symbol] = merged;
    totalNew += newData.length;
  }

  try {
    fs.writeFileSync(filepath, JSON.stringify(updated), 'utf8');
    log(`${filename} 更新完成，共新增 ${totalNew} 条`);
  } catch (e) {
    log(`写入失败: ${e.message}`);
  }
}

async function main() {
  log('========================================');
  log('市场数据自动更新（Yahoo Finance + 新浪）');
  log(`数据目录: ${DATA_DIR}`);
  log('========================================');

  if (!fs.existsSync(DATA_DIR)) {
    log(`错误: 数据目录不存在 ${DATA_DIR}`);
    process.exit(1);
  }

  for (const [filename, config] of Object.entries(MARKETS)) {
    try {
      await updateMarketFile(filename, config);
    } catch (e) {
      log(`更新 ${filename} 失败: ${e.message}`);
    }
  }

  log('========================================');
  log('市场数据自动更新完成');
  log('========================================');
}

main().catch(e => { log(`致命错误: ${e.message}`); process.exit(1); });
