// 家序 · Supabase 反向代理（腾讯云 CloudBase Web 函数）
//
// 国内很多网络直连 *.supabase.co（Cloudflare）会失败。前端把
// SUPABASE_URL 指向本函数，函数把请求流式转发到 Supabase。
// 只允许 /auth /rest /storage /functions 四类路径。

const http = require('http');
const https = require('https');

const UPSTREAM_HOST = 'vvzvxmeptvbjxzenhsbf.supabase.co';
const PREFIX = '/supabase';
const ALLOWED = ['/auth/v1', '/rest/v1', '/storage/v1', '/functions/v1'];

// CORS 由 CloudBase 网关统一处理（它会回显请求的 Origin）。
// 函数里不要再设置 access-control-*，否则会变成 "origin,*" 两个值被浏览器拒绝。

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8'
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const raw = req.url || '/';
  const qIndex = raw.indexOf('?');
  let pathname = qIndex >= 0 ? raw.slice(0, qIndex) : raw;
  const query = qIndex >= 0 ? raw.slice(qIndex) : '';

  if (pathname.startsWith(PREFIX)) {
    pathname = pathname.slice(PREFIX.length) || '/';
  }
  if (!pathname.startsWith('/')) pathname = '/' + pathname;

  if (!ALLOWED.some((prefix) => pathname === prefix || pathname.startsWith(prefix + '/'))) {
    sendJson(res, 403, { error: 'PATH_NOT_ALLOWED' });
    return;
  }

  const headers = { ...req.headers };
  for (const name of [
    'host',
    'connection',
    'accept-encoding',
    'x-forwarded-for',
    'x-forwarded-proto',
    'x-real-ip'
  ]) {
    delete headers[name];
  }

  const upstreamReq = https.request(
    {
      hostname: UPSTREAM_HOST,
      port: 443,
      path: pathname + query,
      method: req.method,
      headers
    },
    (upstreamRes) => {
      const out = { ...upstreamRes.headers };
      for (const name of Object.keys(out)) {
        if (
          name.startsWith('access-control-') ||
          name === 'content-encoding' ||
          name === 'transfer-encoding' ||
          name === 'connection' ||
          name === 'content-length' ||
          name === 'set-cookie'
        ) {
          delete out[name];
        }
      }
      res.writeHead(upstreamRes.statusCode || 502, out);
      upstreamRes.pipe(res);
    }
  );

  upstreamReq.on('error', (err) => {
    if (!res.headersSent) {
      sendJson(res, 502, { error: 'UPSTREAM_FAILED', message: err.message });
    } else {
      res.end();
    }
  });

  req.pipe(upstreamReq);
});

const port = Number(process.env.PORT || 9000);
server.listen(port, '0.0.0.0', () => {
  console.log(`[supabase-proxy] listening on ${port}`);
});
