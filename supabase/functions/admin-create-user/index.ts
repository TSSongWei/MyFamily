// @ts-nocheck
// 家序 · 管理员为家庭成员创建手机号账号并直接加入家庭
// 部署：supabase functions deploy admin-create-user（保持默认 JWT 校验）
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const PHONE_ALIAS_DOMAIN = 'family.local';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors },
  });
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'AUTH_REQUIRED' });

  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  const caller = authData && authData.user;
  if (authError || !caller) return json({ error: 'AUTH_REQUIRED' });

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: 'INVALID_BODY' });
  }

  const memberId = String(body.memberId || '');
  const phone = String(body.phone || '').replace(/[\s-]/g, '');
  const password = String(body.password || '');
  const role = ['admin', 'member', 'viewer'].includes(body.role) ? body.role : 'member';

  if (!memberId) return json({ error: 'MEMBER_REQUIRED' });
  if (!/^\+?\d{6,15}$/.test(phone)) return json({ error: 'PHONE_INVALID' });
  if (password.length < 6) return json({ error: 'PASSWORD_TOO_SHORT' });

  const { data: member, error: memberError } = await supabase
    .from('family_members')
    .select('id,family_id,name,linked_user_id')
    .eq('id', memberId)
    .maybeSingle();
  if (memberError) return json({ error: 'MEMBER_LOOKUP_FAILED' });
  if (!member) return json({ error: 'MEMBER_NOT_FOUND' });
  if (member.linked_user_id) return json({ error: 'MEMBER_ALREADY_LINKED' });

  const { data: access } = await supabase
    .from('family_access')
    .select('role')
    .eq('family_id', member.family_id)
    .eq('user_id', caller.id)
    .maybeSingle();
  const callerRole = access && access.role;
  if (callerRole !== 'owner' && callerRole !== 'admin') return json({ error: 'FORBIDDEN' });
  if (role === 'admin' && callerRole !== 'owner') return json({ error: 'ONLY_OWNER_CAN_MANAGE_ADMIN' });

  const email = phone + '@' + PHONE_ALIAS_DOMAIN;
  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: member.name, phone },
  });
  if (createError) {
    const message = createError.message || '';
    if (/already registered|already exists|duplicate|user already/i.test(message)) {
      return json({ error: 'ACCOUNT_EXISTS' });
    }
    return json({ error: 'CREATE_FAILED', message });
  }

  const user = created.user;
  if (!user) return json({ error: 'CREATE_FAILED' });

  const { error: accessError } = await supabase
    .from('family_access')
    .upsert(
      { family_id: member.family_id, user_id: user.id, role },
      { onConflict: 'family_id,user_id' },
    );
  if (accessError) {
    try { await supabase.auth.admin.deleteUser(user.id); } catch { /* noop */ }
    return json({ error: 'ACCESS_FAILED', message: accessError.message });
  }

  const { error: linkError } = await supabase
    .from('family_members')
    .update({ linked_user_id: user.id })
    .eq('id', member.id);
  if (linkError) {
    try {
      await supabase.from('family_access').delete()
        .eq('family_id', member.family_id).eq('user_id', user.id);
      await supabase.auth.admin.deleteUser(user.id);
    } catch { /* noop */ }
    return json({ error: 'LINK_FAILED', message: linkError.message });
  }

  return json({ ok: true, userId: user.id, email });
});
