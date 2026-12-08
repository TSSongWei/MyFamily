// @ts-nocheck
// 家序 · 微信推送测试（Server酱）
// 登录用户可在「提醒中心」点「发送测试」触发。
import { createClient } from 'npm:@supabase/supabase-js@2';
import { formatShanghai, safeText } from '../_shared/reminders.ts';
import { sendServerChan } from '../_shared/serverchan.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const SERVERCHAN_KEY = Deno.env.get('SERVERCHAN_SENDKEY') || '';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader) return json({ error: 'UNAUTHORIZED' }, 401);

  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await userClient.auth.getUser();
  if (error || !data?.user) return json({ error: 'UNAUTHORIZED' }, 401);

  // 用 service role 读取当前用户成员绑定的 SendKey（客户端不暴露 Key）。
  const service = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let memberSendKey = '';
  try {
    const memberResult = await service
      .from('family_members')
      .select('id')
      .eq('linked_user_id', data.user.id)
      .limit(1)
      .maybeSingle();
    if (memberResult.data) {
      const bindingResult = await service
        .from('push_bindings')
        .select('send_key')
        .eq('member_id', memberResult.data.id)
        .eq('enabled', true)
        .maybeSingle();
      if (bindingResult.data) memberSendKey = bindingResult.data.send_key;
    }
  } catch (lookupError) {
    console.warn('[push-test] 读取推送绑定失败', lookupError);
  }

  let body: any = {};
  try { body = await req.json(); } catch { /* noop */ }
  const note = safeText(body.content || '');
  const content = '### 家序 · 推送测试\n' +
    '> 微信提醒推送已连通。\n' +
    `- 测试时间：${formatShanghai(new Date())}\n` +
    `- 操作人：${safeText(data.user.email || '家庭成员')}\n` +
    (note ? `- 备注：${note}\n` : '');

  try {
    const sendKey = memberSendKey || SERVERCHAN_KEY;
    if (!sendKey) return json({ error: 'PUSH_PROVIDER_NOT_CONFIGURED' }, 500);
    await sendServerChan(sendKey, '家序 · 推送测试', content);
    return json({ ok: true, provider: 'serverchan' });
  } catch (error) {
    console.error('[push-test]', error);
    return json({ error: String(error?.message || error) }, 500);
  }
});
