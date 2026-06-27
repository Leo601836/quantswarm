const fs = require('fs');
const path = require('path');
const dataDir = path.join(__dirname, '..', 'market_data');
const tasks = [
  { market: 'a-stock', sym: '000001.SZ', file: 'a-stock.json' },
  { market: 'us-stock', sym: 'AAPL', file: 'us-stock.json' },
  { market: 'crypto', sym: 'BTC-USD', file: 'crypto.json' },
  { market: 'forex', sym: 'EURUSD=X', file: 'forex.json' },
  { market: 'commodity', sym: 'GC=F', file: 'commodity.json' }
];

const lightData = {};
for (const task of tasks) {
  console.log('Processing:', task.file, '->', task.sym);
  const raw = fs.readFileSync(dataDir + '/' + task.file, 'utf8');
  
  // 流式提取: 找到 "SYMBOL": [ ... ] 并用JSON.parse解析数组
  const searchStr = '"' + task.sym + '":[';
  const startIdx = raw.indexOf(searchStr);
  if (startIdx === -1) {
    console.log('  NOT FOUND');
    continue;
  }
  
  // 找到数组的起始位置
  const arrStart = raw.indexOf('[', startIdx + searchStr.length);
  // 手动找匹配的 ] (处理嵌套)
  let depth = 0;
  let arrEnd = arrStart;
  for (let i = arrStart; i < raw.length; i++) {
    if (raw[i] === '[') depth++;
    else if (raw[i] === ']') { depth--; if (depth === 0) { arrEnd = i + 1; break; } }
  }
  
  const arrStr = raw.substring(arrStart, arrEnd);
  const data = JSON.parse(arrStr);
  lightData[task.market] = { [task.sym]: data };
  console.log('  OK: ' + data.length + ' records');
}

const outPath = dataDir + '/market_sentiment_light.json';
fs.writeFileSync(outPath, JSON.stringify(lightData));
const stat = fs.statSync(outPath);
console.log('Output: ' + Math.round(stat.size / 1024) + ' KB');
