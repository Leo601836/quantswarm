/**
 * QuantSwarm 本地服务器
 * - 静态文件服务（替代 python -m http.server）
 * - POST /api/save-data 支持将内存中的数据持久化到本地 JSON 文件
 * 
 * 用法: node server.js [port]
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.env.PORT) || parseInt(process.argv[2]) || 8080;
const HOST = process.env.RENDER ? '0.0.0.0' : 'localhost';
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'market_data');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function log(msg) {
  const now = new Date().toLocaleString('zh-CN');
  console.log(`[${now}] ${msg}`);
}

function sendJSON(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(obj));
}

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/quantswarm_demo.html';
  
  // Windows 下处理路径分隔符
  const filePath = path.normalize(path.join(ROOT, urlPath));
  
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  
  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404);
        res.end('Not Found: ' + urlPath);
      } else {
        res.writeHead(500);
        res.end('Internal Server Error');
      }
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
}

function handleSaveData(req, res) {
  let body = '';
  req.on('data', chunk => body += chunk);
  req.on('end', () => {
    try {
      const payload = JSON.parse(body);
      const { filename, data } = payload;
      
      if (!filename || !data) {
        sendJSON(res, 400, { error: '缺少 filename 或 data 参数' });
        return;
      }
      
      // 安全校验：只允许写入 market_data 目录下的 JSON 文件
      const safeName = filename.replace(/[^a-zA-Z0-9_.-]/g, '');
      if (safeName !== filename) {
        sendJSON(res, 400, { error: '文件名包含非法字符' });
        return;
      }
      
      const filePath = path.join(DATA_DIR, safeName);
      if (!filePath.startsWith(DATA_DIR)) {
        sendJSON(res, 403, { error: '只能写入 market_data 目录' });
        return;
      }
      
      fs.writeFileSync(filePath, JSON.stringify(data), 'utf8');
      const symCount = Object.keys(data).length;
      log(`数据持久化: ${safeName} (${symCount} 个标的)`);
      sendJSON(res, 200, { success: true, symbols: symCount, file: safeName });
    } catch (e) {
      sendJSON(res, 500, { error: e.message });
    }
  });
}

const server = http.createServer((req, res) => {
  // CORS 预检
  if (req.method === 'OPTIONS') {
    res.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }
  
  // API 路由
  if (req.method === 'POST' && req.url === '/api/save-data') {
    handleSaveData(req, res);
    return;
  }
  
  // 静态文件
  if (req.method === 'GET') {
    serveStatic(req, res);
    return;
  }
  
  res.writeHead(405);
  res.end('Method Not Allowed');
});

server.listen(PORT, HOST, () => {
  log('========================================');
  log('  QuantSwarm 服务器已启动');
  log('  地址: http://' + HOST + ':' + PORT);
  log('  页面: http://' + HOST + ':' + PORT + '/quantswarm_demo.html');
  log('  数据: ' + DATA_DIR);
  log('========================================');
});
