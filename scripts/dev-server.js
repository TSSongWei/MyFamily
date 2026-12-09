// 本地开发服务器：静态文件 + /supabase 反向代理到 CloudBase 代理。
// 用法：node scripts/dev-server.js  →  http://localhost:5500/
// 这样浏览器是同源请求，不会触发 file:// 的 Origin: null CORS 问题。

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 5500);
const UPSTREAM = 'https://anonymous-grouse-d7exbat4c6a3c08-1554544675.ap-shanghai.app.tcloudbase.com/supabase';
const OCR_UPSTREAM = 'https://anonymous-grouse-d7exbat4c6a3c08-1554544675.ap-shanghai.app.tcloudbase.com/ocr';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.license': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function serveStatic(req, res) {
  let pathname = decodeURIComponent(req.url.split('?')[0]);
  if (pathname === '/') pathname = '/index.html';
  const file = path.join(ROOT, pathname);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}

function handleRequest(req, res) {
  const isSupabase = req.url.startsWith('/supabase-proxy/');
  const isOcr = req.url === '/ocr' || req.url.startsWith('/ocr?');
  if (isSupabase || isOcr) {
    const target = isOcr
      ? OCR_UPSTREAM + req.url.slice('/ocr'.length)
      : UPSTREAM + req.url.slice('/supabase-proxy'.length);
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', async () => {
      const headers = { ...req.headers };
      for (const name of ['host', 'connection', 'content-length', 'accept-encoding', 'origin', 'referer']) {
        delete headers[name];
      }
      try {
        const upstream = await fetch(target, {
          method: req.method,
          headers,
          body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks)
        });
        const out = {};
        upstream.headers.forEach((value, key) => {
          const name = key.toLowerCase();
          if (
            name === 'content-encoding' || name === 'transfer-encoding' ||
            name === 'connection' || name === 'content-length' ||
            name === 'set-cookie' || name.startsWith('access-control-')
          ) return;
          out[name] = value;
        });
        const buffer = Buffer.from(await upstream.arrayBuffer());
        out['content-length'] = String(buffer.length);
        res.writeHead(upstream.status, out);
        res.end(buffer);
      } catch (err) {
        res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'UPSTREAM_FAILED', message: err.message }));
      }
    });
    return;
  }
  serveStatic(req, res);
}

http.createServer(handleRequest).listen(PORT, '0.0.0.0', () => {
  console.log(`[dev] http://localhost:${PORT}/ (LAN: http://<本机IP>:${PORT}/)`);
});

// 手机通过局域网 IP 访问时，HTTP 不是安全上下文，Web Crypto 不可用；
// 额外提供一个 HTTPS 端口，证书在 scripts/.certs/ 下（自签名，首次需手动信任）。
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 5443);
const certDir = path.join(__dirname, '.certs');
const keyPath = path.join(certDir, 'key.pem');
const certPath = path.join(certDir, 'cert.pem');
if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  https.createServer(
    { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) },
    handleRequest
  ).listen(HTTPS_PORT, '0.0.0.0', () => {
    console.log(`[dev] https://localhost:${HTTPS_PORT}/ (LAN: https://<本机IP>:${HTTPS_PORT}/)`);
  });
}
