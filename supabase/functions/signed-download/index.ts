// 家序 · 生成 5 分钟有效的加密包下载链接
// Deploy: supabase functions deploy signed-download
// Secrets: SUPABASE_URL / SUPABASE_ANON_KEY are injected by Supabase.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SIGNED_URL_TTL_SECONDS = 300;
const STORAGE_BUCKET = 'vault';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return json({ error: 'AUTH_REQUIRED' }, 401);
  }

  let assetId: string;
  try {
    const body = await req.json();
    assetId = String(body.assetId || body.asset_id || '');
  } catch {
    return json({ error: 'INVALID_JSON' }, 400);
  }

  if (!/^[0-9a-f-]{36}$/i.test(assetId)) {
    return json({ error: 'INVALID_ASSET_ID' }, 400);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !anonKey) {
    return json({ error: 'SERVER_NOT_CONFIGURED' }, 500);
  }

  // User-scoped client: RLS on assets, activity_log and storage.objects
  // verifies that the caller is a member of the asset's family.
  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return json({ error: 'INVALID_SESSION' }, 401);
  }

  const { data: asset, error: assetError } = await supabase
    .from('assets')
    .select(
      'id, family_id, title, source, storage_path, encryption_algorithm, encryption_kdf, encryption_salt, encryption_iv, encryption_iterations, encryption_version',
    )
    .eq('id', assetId)
    .maybeSingle();

  if (assetError) {
    console.error('asset lookup failed', assetError.message);
    return json({ error: 'ASSET_LOOKUP_FAILED' }, 500);
  }
  if (!asset) {
    return json({ error: 'ASSET_NOT_FOUND' }, 404);
  }
  if (asset.source !== 'vault' || !asset.storage_path) {
    return json({ error: 'ASSET_IS_NOT_ENCRYPTED_PACKAGE' }, 400);
  }

  const { data: signed, error: signedError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(asset.storage_path, SIGNED_URL_TTL_SECONDS);

  if (signedError || !signed?.signedUrl) {
    console.error('signed url failed', signedError?.message);
    return json({ error: 'SIGNED_URL_FAILED' }, 500);
  }

  // Audit trail. Non-fatal: a failed log must not block an otherwise valid download.
  const { error: logError } = await supabase.from('activity_log').insert({
    family_id: asset.family_id,
    actor: userData.user.id,
    asset_id: asset.id,
    action: 'asset.signed_download',
    detail: {
      expires_in: SIGNED_URL_TTL_SECONDS,
      storage_path: asset.storage_path,
    },
  });
  if (logError) console.warn('activity log failed', logError.message);

  return json({
    signedUrl: signed.signedUrl,
    expiresIn: SIGNED_URL_TTL_SECONDS,
    fileName: asset.storage_path.split('/').pop(),
    encryption: {
      algorithm: asset.encryption_algorithm,
      kdf: asset.encryption_kdf,
      salt: asset.encryption_salt,
      iv: asset.encryption_iv,
      iterations: asset.encryption_iterations,
      version: asset.encryption_version,
    },
  });
});
