// 家序 · 腾讯云 OCR 代理（CloudBase Web 函数）
// 只允许已登录的家序用户调用，避免 OCR 额度被盗刷。
// 环境变量：TENCENT_SECRET_ID / TENCENT_SECRET_KEY / TENCENT_OCR_REGION

const http = require('http');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 9000);
const SECRET_ID = process.env.TENCENT_SECRET_ID || '';
const SECRET_KEY = process.env.TENCENT_SECRET_KEY || '';
const REGION = process.env.TENCENT_OCR_REGION || 'ap-guangzhou';
const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://vvzvxmeptvbjxzenhsbf.supabase.co').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_f3-jQfnBCxBz_Unnzlh6XQ_FjuNGFeV';

const HOST = 'ocr.tencentcloudapi.com';
const SERVICE = 'ocr';
const VERSION = '2018-11-19';
const MAX_BASE64 = 7 * 1024 * 1024;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body)
  });
  res.end(body);
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hmac = (key, s) => crypto.createHmac('sha256', key).update(s).digest();

async function callTencent(action, payload) {
  const timestamp = Math.floor(Date.now() / 1000);
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const canonicalHeaders =
    'content-type:application/json; charset=utf-8\n' +
    `host:${HOST}\n` +
    `x-tc-action:${action.toLowerCase()}\n`;
  const signedHeaders = 'content-type;host;x-tc-action';
  const canonicalRequest = [
    'POST',
    '/',
    '',
    canonicalHeaders,
    signedHeaders,
    sha256(payload)
  ].join('\n');
  const credentialScope = `${date}/${SERVICE}/tc3_request`;
  const stringToSign = [
    'TC3-HMAC-SHA256',
    timestamp,
    credentialScope,
    sha256(canonicalRequest)
  ].join('\n');
  const secretDate = hmac('TC3' + SECRET_KEY, date);
  const secretService = hmac(secretDate, SERVICE);
  const secretSigning = hmac(secretService, 'tc3_request');
  const signature = crypto
    .createHmac('sha256', secretSigning)
    .update(stringToSign)
    .digest('hex');
  const authorization =
    `TC3-HMAC-SHA256 Credential=${SECRET_ID}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const response = await fetch('https://' + HOST, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-TC-Action': action,
      'X-TC-Version': VERSION,
      'X-TC-Timestamp': String(timestamp),
      'X-TC-Region': REGION,
      'Authorization': authorization
    },
    body: payload
  });
  return response.json();
}

async function verifyUser(req) {
  const auth = req.headers['authorization'] || '';
  if (!auth.startsWith('Bearer ')) return null;
  try {
    const response = await fetch(SUPABASE_URL + '/auth/v1/user', {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: auth }
    });
    if (!response.ok) return null;
    const user = await response.json();
    return user && user.id ? user : null;
  } catch (err) {
    return null;
  }
}

async function callTencentSafe(accurateAction, basicAction, payload) {
  const accurate = await callTencent(accurateAction, payload);
  const accurateResponse = accurate.Response || {};
  if (!accurateResponse.Error) return accurate;
  const basic = await callTencent(basicAction, payload);
  return basic;
}

async function recognize(imageBase64, mode) {
  const payload = JSON.stringify({ ImageBase64: imageBase64 });

  if (mode === 'table') {
    const result = await callTencentSafe('RecognizeTableAccurateOCR', 'TableOCR', payload);
    const resp = result.Response || {};
    const tables = (resp.TableDetections || []).map((table) =>
      (table.Cells || []).map((cell) => ({
        text: cell.Text || '',
        row: cell.RowTl,
        col: cell.ColTl
      }))
    );
    const text = tables
      .map((cells) => cells.map((cell) => cell.text).join('\t'))
      .join('\n');
    // 表格识别没有结果时（例如普通截图），自动退回通用文字识别。
    if (text.trim()) {
      return { mode: 'table', text: text, tables: tables, requestId: resp.RequestId };
    }
    return recognize(imageBase64, 'general');
  }

  const result = await callTencentSafe('GeneralAccurateOCR', 'GeneralBasicOCR', payload);
  const resp = result.Response || {};
  if (resp.Error) {
    throw new Error(resp.Error.Code + ': ' + resp.Error.Message);
  }
  const lines = (resp.TextDetections || []).map((item) => ({
    text: item.DetectedText || '',
    confidence: item.Confidence
  }));
  return {
    mode: 'general',
    text: lines.map((line) => line.text).join('\n'),
    lines: lines,
    requestId: resp.RequestId
  };
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
    return;
  }
  if (!SECRET_ID || !SECRET_KEY) {
    sendJson(res, 500, { error: 'OCR_NOT_CONFIGURED' });
    return;
  }

  const chunks = [];
  let size = 0;
  let tooLarge = false;
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_BASE64 + 200000) {
      tooLarge = true;
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', async () => {
    if (tooLarge) {
      sendJson(res, 413, { error: 'IMAGE_TOO_LARGE' });
      return;
    }
    try {
      const user = await verifyUser(req);
      if (!user) {
        sendJson(res, 401, { error: 'AUTH_REQUIRED' });
        return;
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      } catch (err) {
        sendJson(res, 400, { error: 'INVALID_JSON' });
        return;
      }
      const imageBase64 = String(body.imageBase64 || '')
        .replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
      if (!imageBase64) {
        sendJson(res, 400, { error: 'IMAGE_REQUIRED' });
        return;
      }
      if (imageBase64.length > MAX_BASE64) {
        sendJson(res, 413, { error: 'IMAGE_TOO_LARGE' });
        return;
      }
      const mode = body.mode === 'table' ? 'table' : 'general';
      const result = await recognize(imageBase64, mode);
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: 'OCR_FAILED', message: err.message });
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[ocr] listening on ${PORT}`);
});
