// 家序 · 静态站点代理
// 前端文件存放在 Storage 的 site 桶里。Supabase Storage 出于安全会把 HTML
// 以 text/plain 返回（浏览器不会渲染），所以这里用 Edge Function 重新取文件，
// 按扩展名设置正确的 Content-Type，让 index.html + assets 能作为网页运行。

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const BUCKET = 'site';
const PREFIX = '/functions/v1/site';

const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  mjs: 'application/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  json: 'application/json; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  license: 'text/plain; charset=utf-8',
  woff2: 'font/woff2'
};

function contentTypeFor(path: string, fallback: string | null): string {
  const name = path.split('/').pop() || '';
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  return MIME[ext] || fallback || 'application/octet-stream';
}

Deno.serve((req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405 });
  }

  const url = new URL(req.url);
  const rawPath = url.pathname;

  // 少了结尾斜杠时跳转，否则相对路径会解析到上一级。
  if (rawPath === PREFIX || rawPath === '/site') {
    return Response.redirect(`${SUPABASE_URL}${PREFIX}/`, 301);
  }

  // Supabase 运行时可能保留也可能去掉 /functions/v1/site 前缀，
  // 这里统一剥掉，得到站点内的相对路径。
  let path = rawPath;
  for (const marker of [PREFIX, '/site']) {
    if (path === marker) { path = ''; break; }
    if (path.startsWith(marker + '/')) { path = path.slice(marker.length); break; }
  }
  try {
    path = decodeURIComponent(path);
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  path = path.replace(/^\/+/, '');
  if (!path) path = 'index.html';
  if (path.includes('..')) return new Response('Bad request', { status: 400 });

  return handle(path, req.method === 'HEAD');
});

async function handle(path: string, head: boolean): Promise<Response> {
  const upstream = await fetch(
    `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`
  );

  if (!upstream.ok) {
    const notFound = upstream.status === 400 || upstream.status === 404;
    return new Response(notFound ? 'Not found' : 'Bad gateway', {
      status: notFound ? 404 : 502
    });
  }

  const headers = new Headers();
  headers.set('Content-Type', contentTypeFor(path, upstream.headers.get('content-type')));
  headers.set(
    'Cache-Control',
    path.endsWith('.html') ? 'no-cache' : 'public, max-age=300'
  );
  headers.set('X-Content-Type-Options', 'nosniff');

  if (head) return new Response(null, { status: 200, headers });
  return new Response(upstream.body, { status: 200, headers });
}
