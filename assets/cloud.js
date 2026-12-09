/* =========================================================
   家序 · Supabase 接入层（经典脚本，无需构建）
   - 邮箱注册 / 登录
   - 首次登录自动创建家庭（或加入已有家庭）
   - 成员 / 分类 / 资料从数据库读取，映射成 UI 使用的数据结构
   - 新增百度网盘链接、加密包上传真实写入
   - 未登录时只显示登录卡片，不展示任何示例数据
   ========================================================= */
(function () {
  'use strict';

  // 通过 CloudBase 云函数反向代理访问 Supabase，避免国内直连 supabase.co 失败。
  // 本地用 node scripts/dev-server.js 起服务时，改走同源的 /supabase-proxy 代理。
  const LOCAL_HOST =
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1' ||
    /^192\.168\./.test(location.hostname) ||
    /^10\./.test(location.hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(location.hostname);
  const LOCAL_DEV = /^https?:$/.test(location.protocol) && LOCAL_HOST;
  const SUPABASE_URL = LOCAL_DEV
    ? location.origin + '/supabase-proxy'
    : 'https://anonymous-grouse-d7exbat4c6a3c08-1554544675.ap-shanghai.app.tcloudbase.com/supabase';
  // 可公开的 publishable key（等同于 anon key），不要在这里放 service_role。
  const SUPABASE_KEY = 'sb_publishable_f3-jQfnBCxBz_Unnzlh6XQ_FjuNGFeV';
  // 优先加载仓库内 vendored 的 supabase-js（2.120.0, MIT），
  // 避免国内访问 jsdelivr / unpkg 不稳定导致无法登录。
  const SDK_SOURCES = [
    'assets/vendor/supabase-js.js',
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
    'https://unpkg.com/@supabase/supabase-js@2'
  ];

  const INVITE_KEY = 'fv_pending_invite';
  const FAMILY_KEY = 'fv_active_family';
  // 手机号登录：后台用「手机号@family.local」作为账号，避免短信服务商依赖。
  const PHONE_ALIAS_DOMAIN = 'family.local';

  function normalizeIdentifier(value) {
    const raw = String(value || '').trim();
    const digits = raw.replace(/[\s-]/g, '');
    if (/^\+?\d{6,15}$/.test(digits)) return digits + '@' + PHONE_ALIAS_DOMAIN;
    return raw;
  }

  function readStore(key) {
    try { return localStorage.getItem(key) || ''; } catch (err) { return ''; }
  }

  function writeStore(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch (err) { /* noop */ }
  }

  // 从 ?invite=token 里取出邀请码并保存，等登录/注册后再接受。
  function captureInvite() {
    try {
      const url = new URL(window.location.href);
      const token = url.searchParams.get('invite');
      if (!token) return;
      writeStore(INVITE_KEY, token);
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch (err) { /* noop */ }
  }

  let client = null;
  let ctx = null;
  let booting = false;
  let gateMode = 'login';
  let gateEl = null;

  const $ = (selector, root) => (root || document).querySelector(selector);

  /* ---------- 工具 ---------- */

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function humanBytes(bytes) {
    const n = Number(bytes || 0);
    if (!n) return '—';
    const units = ['B', 'KB', 'MB', 'GB'];
    let value = n;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit += 1;
    }
    return (value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)) + ' ' + units[unit];
  }

  function roleLabel(role) {
    return {
      owner: '家庭管理员',
      admin: '共同管理员',
      member: '家庭成员',
      viewer: '只读成员'
    }[role] || '家庭成员';
  }

  function shortName(name) {
    const map = {
      '证件档案': '证件',
      '医疗健康': '医疗',
      '教育成长': '成长',
      '照片影像': '影像',
      '财务资产': '财务',
      '工作资料': '工作',
      '家庭生活': '生活'
    };
    if (map[name]) return map[name];
    const text = String(name || '分类');
    return text.length > 2 ? text.slice(0, 2) : text;
  }

  function friendlyError(err) {
    const message = String((err && err.message) || err || '');
    if (/Invalid login credentials/i.test(message)) return '邮箱或密码不正确。';
    if (/Email not confirmed/i.test(message)) return '邮箱还没有确认，请先点开确认邮件。';
    if (/User already registered/i.test(message)) return '这个邮箱已经注册过，直接登录即可。';
    if (/Password should be at least/i.test(message)) return '密码至少需要 6 位。';
    if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return '网络连接失败，请检查网络后重试。';
    if (/row-level security|permission denied/i.test(message)) return '当前账号没有写入权限，请确认家庭角色。';
    if (/JWT|AUTH_REQUIRED/i.test(message)) return '登录已失效，请刷新页面重新登录。';
    if (/relation .* does not exist|schema cache/i.test(message)) return '数据库表还没建好，请先在 SQL Editor 执行 schema.sql。';
    if (/INVITE_NOT_FOUND/i.test(message)) return '邀请码不存在。';
    if (/INVITE_EXPIRED/i.test(message)) return '邀请码已过期，请让家人重新生成。';
    if (/INVITE_USED/i.test(message)) return '邀请码已经被使用。';
    if (/MEMBER_ALREADY_LINKED/i.test(message)) return '这个成员已经绑定其他账号。';
    if (/ACCOUNT_ALREADY_IN_FAMILY/i.test(message)) return '你的账号已经在这个家庭里了。';
    return message || '操作失败，请稍后重试。';
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = function () { reject(new Error('SDK_LOAD_FAILED')); };
      document.head.appendChild(script);
    });
  }

  async function ensureSdk() {
    if (window.supabase && typeof window.supabase.createClient === 'function') return true;
    for (let i = 0; i < SDK_SOURCES.length; i += 1) {
      try {
        await loadScript(SDK_SOURCES[i]);
        if (window.supabase && typeof window.supabase.createClient === 'function') return true;
      } catch (err) {
        console.warn('[家序] Supabase SDK 加载失败：', SDK_SOURCES[i]);
      }
    }
    return false;
  }

  /* ---------- 登录界面 ---------- */

  function injectGate() {
    if (gateEl) return gateEl;
    const style = document.createElement('style');
    style.textContent = `
      .fv-auth {
        position: fixed; inset: 0; z-index: 9000; display: flex;
        align-items: center; justify-content: center;
        padding: 24px; overflow: auto;
        background:
          radial-gradient(900px 600px at 78% -12%, rgba(255, 253, 247, .96), transparent 62%),
          radial-gradient(760px 520px at -10% 30%, rgba(230, 222, 207, .6), transparent 58%),
          var(--bg, #f5f1e9);
      }
      .fv-auth[hidden] { display: none !important; }
      .fv-auth-card {
        width: 100%; max-width: 430px; flex: 0 0 auto;
        padding: 30px 30px 24px; border-radius: 26px;
        background: var(--surface, #fffcf6); border: 1px solid var(--line, rgba(37,54,43,.1));
        box-shadow: var(--shadow-float, 0 22px 70px -30px rgba(24,39,31,.35));
        font-family: var(--font-sans, system-ui, sans-serif); color: var(--ink, #1f2922);
      }
      .fv-auth-brand { display: flex; align-items: center; gap: 12px; margin-bottom: 6px; }
      .fv-auth-mark {
        width: 44px; height: 44px; border-radius: 13px; display: grid; place-items: center;
        background: var(--green, #24483a); color: #f4efe4; font-family: var(--font-serif, serif);
        font-size: 20px; letter-spacing: 1px;
      }
      .fv-auth-brand strong {
        display: block; font-family: var(--font-serif, serif); font-size: 19px;
        letter-spacing: 3px; font-weight: 600; line-height: 1.1;
      }
      .fv-auth-brand small { display: block; margin-top: 3px; font-size: 8.5px; letter-spacing: 2.4px; color: var(--faint, #a2a99f); }
      .fv-auth-lede { margin: 14px 0 0; font-size: 12.5px; line-height: 1.75; color: var(--muted, #7b857c); }
      .fv-auth-tabs {
        display: grid; grid-template-columns: 1fr 1fr; gap: 2px; margin: 18px 0 16px;
        padding: 3px; border-radius: 12px; background: var(--surface-mute, #f2ede3);
      }
      .fv-auth-tabs button {
        border: 0; border-radius: 10px; padding: 8px; background: transparent;
        font: inherit; font-size: 12.5px; font-weight: 600; color: var(--muted, #7b857c); cursor: pointer;
      }
      .fv-auth-tabs button.is-active {
        background: var(--surface, #fffcf6); color: var(--ink, #1f2922);
        box-shadow: 0 1px 4px rgba(31, 41, 34, .08);
      }
      .fv-auth-form { display: grid; gap: 12px; }
      .fv-auth-form label { display: grid; gap: 6px; font-size: 11.5px; color: var(--ink-2, #46524a); }
      .fv-auth-form input {
        height: 42px; padding: 0 13px; border-radius: 12px;
        border: 1px solid var(--line-strong, rgba(37,54,43,.16));
        background: var(--surface-soft, #faf6ee); color: var(--ink, #1f2922);
        font: inherit; font-size: 13px; outline: none;
      }
      .fv-auth-form input:focus { border-color: var(--green-2, #356452); box-shadow: 0 0 0 3px rgba(36,72,58,.12); }
      .fv-password-wrap { position: relative; display: block; }
      .fv-password-wrap input { width: 100%; padding-right: 54px; }
      .fv-password-toggle {
        position: absolute; top: 50%; right: 7px; transform: translateY(-50%);
        padding: 4px 6px; border: 0; border-radius: 7px; background: transparent;
        color: var(--muted, #7b857c); font: inherit; font-size: 10px; cursor: pointer;
      }
      .fv-password-toggle:hover { color: var(--green, #24483a); background: var(--surface-mute, #f2ede3); }
      .fv-auth-register { display: grid; gap: 12px; }
      .fv-auth-register[hidden] { display: none; }
      .fv-auth-submit {
        height: 44px; margin-top: 2px; border: 0; border-radius: 12px; cursor: pointer;
        background: var(--green, #24483a); color: #f7f2e8; font: inherit; font-size: 13px; font-weight: 600;
        letter-spacing: .03em; transition: background .2s ease;
      }
      .fv-auth-submit:hover { background: var(--green-2, #356452); }
      .fv-auth-submit:disabled { opacity: .55; cursor: default; }
      .fv-auth-msg { min-height: 18px; margin: 0; font-size: 11.5px; line-height: 1.6; color: var(--red, #b45b4d); }
      .fv-auth-msg.is-ok { color: var(--green-2, #356452); }
      .fv-auth-foot { margin-top: 4px; display: grid; gap: 10px; text-align: center; }
      .fv-auth-note { font-size: 10.5px; line-height: 1.7; color: var(--faint, #a2a99f); }
      body.fv-locked { overflow: hidden; }
      @media (max-width: 720px) {
        .fv-auth { padding: 16px; align-items: flex-start; padding-top: 8vh; }
        .fv-auth-card { padding: 24px 20px 20px; border-radius: 22px; }
      }
    `;
    document.head.appendChild(style);

    gateEl = document.createElement('div');
    gateEl.className = 'fv-auth';
    gateEl.hidden = true;
    gateEl.innerHTML = `
      <section class="fv-auth-card" role="dialog" aria-modal="true" aria-labelledby="fvAuthTitle">
        <div class="fv-auth-brand">
          <span class="fv-auth-mark" aria-hidden="true">家</span>
          <div><strong id="fvAuthTitle">家序</strong><small>FAMILY ARCHIVE</small></div>
        </div>
        <p class="fv-auth-lede">仅限家庭成员登录。新成员账号由管理员在 Supabase 后台创建后，再通过邀请链接加入。</p>
        <form class="fv-auth-form" novalidate>
          <label>手机号或邮箱<input name="email" type="text" inputmode="email" autocomplete="username" required placeholder="例如：13800138000" /></label>
          <label>密码<span class="fv-password-wrap"><input name="password" type="password" autocomplete="current-password" required minlength="6" placeholder="至少 6 位" /><button type="button" class="fv-password-toggle" data-fv-password-toggle aria-label="显示密码">显示</button></span></label>
          <button class="fv-auth-submit" type="submit">登录</button>
          <p class="fv-auth-msg" role="status"></p>
        </form>
        <div class="fv-auth-foot">
          <p class="fv-auth-note">资料保存在你们家庭的 Supabase 项目中。加密包在浏览器本地加密，口令不会被上传。</p>
        </div>
      </section>
    `;
    document.body.appendChild(gateEl);

    gateEl.addEventListener('click', function (event) {
      const toggle = event.target.closest('[data-fv-password-toggle]');
      if (toggle) {
        const input = gateEl.querySelector('input[name="password"]');
        if (input) {
          const show = input.type === 'password';
          input.type = show ? 'text' : 'password';
          toggle.textContent = show ? '隐藏' : '显示';
          toggle.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
        }
        return;
      }
      const tab = event.target.closest('[data-fv-tab]');
      if (tab) {
        setGateMode(tab.dataset.fvTab);
        return;
      }
    });
    gateEl.querySelector('form').addEventListener('submit', handleAuthSubmit);
    return gateEl;
  }

  function setGateMode(mode, message) {
    gateMode = mode === 'register' ? 'register' : 'login';
    if (!gateEl) return;
    const isRegister = gateMode === 'register';
    gateEl.querySelectorAll('[data-fv-tab]').forEach(function (tab) {
      const active = tab.dataset.fvTab === gateMode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    const registerBlock = gateEl.querySelector('.fv-auth-register');
    if (registerBlock) registerBlock.hidden = !isRegister;
    const submit = gateEl.querySelector('.fv-auth-submit');
    if (submit) submit.textContent = isRegister ? '注册并创建家庭' : '登录';
    const password = gateEl.querySelector('[name="password"]');
    if (password) password.setAttribute('autocomplete', isRegister ? 'new-password' : 'current-password');
    setGateMessage(message || '', message ? 'err' : '');
  }

  function setGateMessage(text, kind) {
    if (!gateEl) return;
    const node = gateEl.querySelector('.fv-auth-msg');
    if (!node) return;
    node.textContent = text || '';
    node.classList.toggle('is-ok', kind === 'ok');
  }

  function setGateBusy(busy) {
    if (!gateEl) return;
    const submit = gateEl.querySelector('.fv-auth-submit');
    const inputs = gateEl.querySelectorAll('input');
    if (submit) {
      submit.disabled = busy;
      if (busy) submit.textContent = gateMode === 'register' ? '正在注册…' : '正在登录…';
      else submit.textContent = gateMode === 'register' ? '注册并创建家庭' : '登录';
    }
    inputs.forEach(function (input) { input.disabled = busy; });
  }

  const bootLoaderEl = document.getElementById('bootLoader');

  function hideBootLoader() {
    if (bootLoaderEl) bootLoaderEl.hidden = true;
  }

  function showGate(mode, message) {
    hideBootLoader();
    injectGate();
    // 关掉登录前可能已经打开的账户菜单 / 弹层，避免登录后残留旧快照。
    const overlay = document.getElementById('overlayRoot');
    if (overlay) overlay.innerHTML = '';
    document.body.classList.remove('is-locked');
    if (!client) {
      setGateMode('login', '无法连接 Supabase，请检查网络后刷新页面。');
    } else {
      setGateMode(mode || 'login', message);
    }
    gateEl.hidden = false;
    document.body.classList.add('fv-locked');
    window.setTimeout(function () {
      const first = gateEl.querySelector('input[name="email"]');
      if (first) first.focus();
    }, 60);
  }

  function hideGate() {
    if (gateEl) gateEl.hidden = true;
    document.body.classList.remove('fv-locked');
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    if (!client) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = normalizeIdentifier(data.get('email'));
    const password = String(data.get('password') || '');
    const displayName = String(data.get('displayName') || '').trim();
    const familyName = String(data.get('familyName') || '').trim();
    if (!email || !password) {
      setGateMessage('请填写手机号（或邮箱）和密码。', 'err');
      return;
    }
    setGateBusy(true);
    setGateMessage('', '');
    try {
      if (gateMode === 'register') {
        const result = await client.auth.signUp({
          email: email,
          password: password,
          options: {
            data: {
              display_name: displayName || email.split('@')[0],
              family_name: familyName || (displayName || email.split('@')[0]) + '的家'
            }
          }
        });
        if (result.error) throw result.error;
        if (!result.data.session) {
          setGateMode('login', '');
          setGateMessage('注册成功。请到邮箱点开确认链接，然后再回来登录。', 'ok');
          return;
        }
        await enterCloud(result.data.user || result.data.session.user);
      } else {
        const result = await client.auth.signInWithPassword({ email: email, password: password });
        if (result.error) throw result.error;
        await enterCloud(result.data.user);
      }
    } catch (err) {
      console.error('[家序] 登录失败：', err);
      setGateMessage(friendlyError(err), 'err');
    } finally {
      setGateBusy(false);
    }
  }

  /* ---------- 数据读取与映射 ---------- */

  async function getAccess(userId) {
    const pinned = readStore(FAMILY_KEY);
    if (pinned) {
      const pinnedResult = await client
        .from('family_access')
        .select('family_id, role, families(id, name)')
        .eq('family_id', pinned)
        .eq('user_id', userId)
        .limit(1);
      if (!pinnedResult.error && pinnedResult.data && pinnedResult.data[0]) {
        return pinnedResult.data[0];
      }
    }
    const result = await client
      .from('family_access')
      .select('family_id, role, families(id, name)')
      .eq('user_id', userId)
      .limit(1);
    if (result.error) throw result.error;
    return (result.data && result.data[0]) || null;
  }

  // 接受待处理的邀请：加入家庭、绑定预设成员，并记住这个家庭。
  async function acceptPendingInvite() {
    const token = readStore(INVITE_KEY);
    if (!token) return null;
    try {
      const result = await client.rpc('accept_family_invite', { p_token: token });
      writeStore(INVITE_KEY, '');
      if (result.error) {
        window.__fvInviteError = friendlyError(result.error);
        return null;
      }
      const data = result.data || {};
      if (data.family_id) writeStore(FAMILY_KEY, data.family_id);
      window.__fvInviteWelcome = data;
      return data;
    } catch (err) {
      writeStore(INVITE_KEY, '');
      window.__fvInviteError = '邀请处理失败，请重新打开邀请链接。';
      return null;
    }
  }

  function consumeInviteNotice() {
    const welcome = window.__fvInviteWelcome || null;
    const error = window.__fvInviteError || null;
    window.__fvInviteWelcome = null;
    window.__fvInviteError = null;
    if (welcome) return { type: 'welcome', data: welcome };
    if (error) return { type: 'error', message: error };
    return null;
  }

  async function getAccessToken() {
    if (!client) return '';
    const result = await client.auth.getSession();
    return (result.data && result.data.session && result.data.session.access_token) || '';
  }

  function getOcrEndpoint() {
    return LOCAL_DEV
      ? window.location.origin + '/ocr'
      : 'https://anonymous-grouse-d7exbat4c6a3c08-1554544675.ap-shanghai.app.tcloudbase.com/ocr';
  }

  async function createFamilyInvite(memberId, role) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    if (!canManageMembers()) throw new Error('只有家庭管理员可以生成邀请');
    const result = await client.rpc('create_family_invite', {
      p_family_id: ctx.familyId,
      p_member_id: memberId,
      p_role: role || 'member'
    });
    if (result.error) throw result.error;
    return result.data;
  }

  async function loadContext(user) {
    let profile = null;
    const profileResult = await client
      .from('profiles')
      .select('id, display_name, avatar_url')
      .eq('id', user.id)
      .maybeSingle();
    if (!profileResult.error) profile = profileResult.data;

    await acceptPendingInvite();

    let access = await getAccess(user.id);
    if (!access) {
      const displayName = (profile && profile.display_name) || user.email.split('@')[0] || '我';
      const meta = user.user_metadata || {};
      const familyName = meta.family_name || displayName + '的家';
      const created = await client.rpc('create_family', {
        p_name: familyName,
        p_display_name: displayName
      });
      if (created.error) throw created.error;
      access = await getAccess(user.id);
    }
    if (!access) throw new Error('FAMILY_NOT_FOUND');

    const familyId = access.family_id;
    const results = await Promise.all([
      client.from('family_members').select('*').eq('family_id', familyId).order('sort_order'),
      client.from('categories').select('*').eq('family_id', familyId).order('sort_order'),
      client.from('family_access').select('user_id, role').eq('family_id', familyId),
      client.from('assets').select('*').eq('family_id', familyId).order('updated_at', { ascending: false }).limit(500),
      client.from('member_reminders').select('member_id, offset_days, remind_time, enabled').eq('family_id', familyId),
      client.from('notes').select('*').eq('family_id', familyId).order('updated_at', { ascending: false }),
      client.from('growth_records').select('*').eq('family_id', familyId).order('recorded_on', { ascending: true }),
      client.from('child_health_events').select('*').eq('family_id', familyId).order('given_on', { ascending: true }),
      client.from('member_birthday_recipients').select('member_id,recipient_member_id').eq('family_id', familyId),
      client.from('relatives').select('*').eq('family_id', familyId).order('birthday'),
      client.from('family_settings').select('*').eq('family_id', familyId).maybeSingle(),
      client.from('child_health_dismissals').select('*').eq('family_id', familyId),
      client.from('growth_moments').select('*').eq('family_id', familyId).order('occurred_on', { ascending: false }),
      client.from('growth_moment_likes').select('moment_id,user_id').eq('family_id', familyId),
      client.from('growth_moment_comments').select('*').eq('family_id', familyId).order('created_at'),
      client.from('medical_records').select('*').eq('family_id', familyId).order('visited_on', { ascending: false })
    ]);
    const memberRows = results[0].data || [];
    const categoryRows = results[1].data || [];
    const accessRows = results[2].data || [];
    const assetRows = results[3].data || [];
    const firstError = results.slice(0, 4).find(function (r) { return r.error; });
    if (firstError) throw firstError.error;

    // 提醒表和笔记表是后加的：数据库还没迁移时不影响其它数据读取。
    let reminderRows = [];
    if (!results[4].error) {
      reminderRows = results[4].data || [];
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[4].error.message || '')) {
      throw results[4].error;
    }

    let noteRows = [];
    if (!results[5].error) {
      noteRows = results[5].data || [];
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[5].error.message || '')) {
      throw results[5].error;
    }

    let growthRows = [];
    if (!results[6].error) {
      growthRows = results[6].data || [];
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[6].error.message || '')) {
      throw results[6].error;
    }

    let healthRows = [];
    if (!results[7].error) {
      healthRows = results[7].data || [];
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[7].error.message || '')) {
      throw results[7].error;
    }

    let recipientRows = [];
    if (!results[8].error) {
      recipientRows = results[8].data || [];
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[8].error.message || '')) {
      throw results[8].error;
    }

    let relativeRows = [];
    if (!results[9].error) {
      relativeRows = results[9].data || [];
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[9].error.message || '')) {
      throw results[9].error;
    }

    let settingsRow = null;
    if (!results[10].error) {
      settingsRow = results[10].data || null;
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[10].error.message || '')) {
      throw results[10].error;
    }

    let dismissalRows = [];
    if (!results[11].error) {
      dismissalRows = results[11].data || [];
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[11].error.message || '')) {
      throw results[11].error;
    }

    let momentRows = [];
    if (!results[12].error) {
      momentRows = results[12].data || [];
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[12].error.message || '')) {
      throw results[12].error;
    }

    let likeRows = [];
    if (!results[13].error) {
      likeRows = results[13].data || [];
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[13].error.message || '')) {
      throw results[13].error;
    }

    let commentRows = [];
    if (!results[14].error) {
      commentRows = results[14].data || [];
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[14].error.message || '')) {
      throw results[14].error;
    }

    let medicalRows = [];
    if (!results[15].error) {
      medicalRows = results[15].data || [];
    } else if (!/does not exist|schema cache|Could not find the table/i.test(results[15].error.message || '')) {
      throw results[15].error;
    }

    const members = buildMembers(memberRows, accessRows, assetRows, reminderRows);
    const categories = categoryRows.map(function (row) {
      return {
        id: row.id,
        name: row.name,
        slug: row.slug || '',
        short: shortName(row.name),
        glyph: row.glyph || String(row.name || '家').slice(0, 1),
        color: row.color || '#3E6E58',
        soft: row.soft || '#E6EFE8',
        space: row.space || 'life'
      };
    });
    const assets = await attachSignedThumbs(assetRows.map(mapAsset));
    const storage = computeStorage(assetRows);
    const me = members.find(function (m) { return m.linkedUserId === user.id; }) || null;
    const displayName = (profile && profile.display_name) || (me && me.name) || user.email.split('@')[0];
    const family = (access.families && access.families.name) || '我的家庭';

    return {
      user: user,
      familyId: familyId,
      role: access.role,
      profile: profile,
      members: members,
      categories: categories,
      assets: assets,
      notes: noteRows.map(mapNote),
      growthRecords: growthRows.map(mapGrowthRecord),
      healthEvents: healthRows.map(mapHealthEvent),
      birthdayRecipients: recipientRows.map(function (row) {
        return { memberId: row.member_id, recipientMemberId: row.recipient_member_id };
      }),
      relatives: relativeRows.map(mapRelative),
      healthDismissals: dismissalRows.map(mapHealthDismissal),
      growthMoments: momentRows.map(mapGrowthMoment),
      growthLikes: likeRows.map(function (row) { return { momentId: row.moment_id, userId: row.user_id }; }),
      growthComments: commentRows.map(mapGrowthComment),
      medicalRecords: medicalRows.map(mapMedicalRecord),
      familySettings: {
        memberAdd: !settingsRow || settingsRow.member_add !== false,
        privateLinks: !settingsRow || settingsRow.private_links !== false,
        expiryReminder: !settingsRow || settingsRow.expiry_reminder !== false,
        deviceVerify: !!settingsRow && settingsRow.device_verify === true
      },
      storage: storage,
      currentUser: {
        name: displayName,
        role: roleLabel(access.role),
        // 头像字和颜色优先取绑定成员的资料（例如「老妈」的头像字是「菊」）。
        initial: (me && me.initial) || String(displayName || '家').slice(0, 1),
        color: (me && me.color) || '#36624F',
        soft: (me && me.soft) || '#DCE9DF',
        email: user.email || '',
        userId: user.id,
        roleKey: access.role,
        memberId: me ? me.id : null,
        familyId: familyId
      },
      familyMeta: {
        name: family,
        members: members.filter(function (m) { return m.inHousehold !== false; }).length
      }
    };
  }

  function buildMembers(memberRows, accessRows, assetRows, reminderRows) {
    const roleByUser = {};
    (accessRows || []).forEach(function (row) { roleByUser[row.user_id] = row.role; });

    const remindersByMember = {};
    (reminderRows || []).forEach(function (row) {
      if (!remindersByMember[row.member_id]) remindersByMember[row.member_id] = [];
      remindersByMember[row.member_id].push({
        offset: Number(row.offset_days),
        time: String(row.remind_time || '09:00').slice(0, 5),
        enabled: !!row.enabled
      });
    });

    const bytesByOwner = {};
    (assetRows || []).forEach(function (row) {
      if (row.source !== 'vault' && row.source !== 'file') return;
      const bytes = Number(row.size_bytes || 0);
      bytesByOwner[row.owner_member_id] = (bytesByOwner[row.owner_member_id] || 0) + bytes;
    });

    return (memberRows || []).map(function (row) {
      const userRole = row.linked_user_id ? roleByUser[row.linked_user_id] : null;
      const role = userRole || 'member';
      const sub = userRole ? roleLabel(userRole) : (row.relation || '家庭成员');
      return {
        id: row.id,
        name: row.name,
        relation: row.relation || '成员',
        sub: sub,
        initial: row.avatar_initial || String(row.name || '家').slice(0, 1),
        color: row.avatar_color || '#36624F',
        soft: row.avatar_soft || '#DCE9DF',
        birthday: row.birthday || '',
        birthdayCalendar: row.birthday_calendar || 'gregorian',
        birthdayIsLeap: !!row.birthday_is_leap,
        reminders: (remindersByMember[row.id] || []).sort(function (a, b) { return a.offset - b.offset; }),
        role: role,
        storage: Math.round(((bytesByOwner[row.id] || 0) / 1048576) * 10) / 10,
        joined: String(row.created_at || '').slice(0, 10).replace(/-/g, '.'),
        isChild: !!row.is_child,
        bloodType: row.blood_type || '',
        inHousehold: row.in_household !== false,
        sortOrder: Number(row.sort_order || 0),
        linkedUserId: row.linked_user_id
      };
    });
  }

  function assetFormat(row) {
    if (row.format) return row.format;
    return { document: 'DOC', photo: 'IMG', video: 'VIDEO', archive: 'ZIP' }[row.asset_type] || 'FILE';
  }

  function mapAsset(row) {
    const isVault = row.source === 'vault';
    const isFile = row.source === 'file';
    const nameFromPath = String(row.storage_path || '').split('/').pop();
    const cleanName = isFile ? nameFromPath.replace(/^[0-9a-f-]{36}-/, '') : nameFromPath;
    // Storage 的 object key 只允许 ASCII，上传时会把中文文件名换成安全名。
    // 展示和下载用的文件名优先取资料名称，扩展名沿用存储路径里的。
    const fileExt = (cleanName.match(/\.([A-Za-z0-9]{1,8})$/) || [])[1];
    const fileBase = String(row.title || '').trim().replace(/[\\/:*?"<>|]/g, '_');
    const fileDisplayName = fileBase
      ? (fileExt && !fileBase.toLowerCase().endsWith('.' + fileExt.toLowerCase())
        ? fileBase + '.' + fileExt.toLowerCase()
        : fileBase)
      : (cleanName || 'file');
    const size = Number(row.size_bytes || 0);
    return {
      id: row.id,
      title: row.title,
      categoryId: row.category_id,
      ownerId: row.owner_member_id,
      space: row.space,
      type: row.asset_type,
      format: assetFormat(row),
      createdAt: String(row.created_at || '').slice(0, 10),
      updatedAt: row.updated_at,
      eventDate: row.event_date || '',
      expiry: row.expires_on || null,
      tags: Array.isArray(row.tags) ? row.tags : [],
      source: row.source,
      createdBy: row.created_by || null,
      storagePath: row.storage_path || null,
      thumbPath: row.source === 'file' && row.asset_type === 'photo' ? (row.storage_path || null) : null,
      baidu: row.source === 'baidu' ? {
        url: row.baidu_url,
        code: row.baidu_code || '',
        files: Number(row.baidu_file_count || 1)
      } : null,
      encrypted: isVault ? {
        name: nameFromPath || 'vault-package.fvault',
        size: humanBytes(size),
        files: 1
      } : null,
      file: isFile ? {
        name: fileDisplayName,
        size: humanBytes(size)
      } : null,
      sizeBytes: size,
      size: size ? humanBytes(size) : (isVault ? '加密包' : isFile ? '文件' : '网盘'),
      views: 0,
      thumb: null,
      description: row.description || ''
    };
  }

  async function attachSignedThumbs(assets) {
    if (!client) return assets;
    const paths = (assets || [])
      .map(function (asset) { return asset.thumbPath; })
      .filter(Boolean);
    if (!paths.length) return assets;
    const signed = await client.storage.from('files').createSignedUrls(paths, 86400);
    if (signed.error) {
      console.warn('[家序] 生成图片预览链接失败：', signed.error);
      return assets;
    }
    const byPath = {};
    (signed.data || []).forEach(function (item) {
      if (item && item.path && item.signedUrl) byPath[item.path] = item.signedUrl;
    });
    (assets || []).forEach(function (asset) {
      if (asset.thumbPath && byPath[asset.thumbPath]) asset.thumb = byPath[asset.thumbPath];
    });
    return assets;
  }

  function htmlToText(html) {
    const host = document.createElement('div');
    host.innerHTML = String(html || '');
    Array.from(host.querySelectorAll('br')).forEach(function (br) {
      br.replaceWith(document.createTextNode('\n'));
    });
    Array.from(host.querySelectorAll('div,p,li,h1,h2,h3,h4,blockquote')).forEach(function (el) {
      el.appendChild(document.createTextNode('\n'));
    });
    return String(host.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  }

  function toLocalDateTime(iso) {
    const date = new Date(iso);
    if (isNaN(date.getTime())) return null;
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
      'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  function mapMedicalRecord(row) {
    return {
      id: row.id,
      memberId: row.member_id,
      visitedOn: String(row.visited_on || '').slice(0, 10),
      title: row.title || '',
      hospital: row.hospital || '',
      doctor: row.doctor || '',
      notes: row.notes || '',
      createdBy: row.created_by,
      createdAt: row.created_at
    };
  }

  function mapGrowthComment(row) {
    return {
      id: row.id,
      momentId: row.moment_id,
      userId: row.user_id,
      content: row.content || '',
      createdAt: row.created_at
    };
  }

  function mapGrowthMoment(row) {
    return {
      id: row.id,
      memberId: row.member_id,
      occurredOn: String(row.occurred_on || '').slice(0, 10),
      title: row.title || '',
      description: row.description || '',
      assetIds: Array.isArray(row.asset_ids) ? row.asset_ids.map(String) : [],
      createdBy: row.created_by,
      createdAt: row.created_at
    };
  }

  function mapGrowthRecord(row) {
    return {
      id: row.id,
      memberId: row.member_id,
      recordedOn: String(row.recorded_on || '').slice(0, 10),
      height: row.height_cm == null ? null : Number(row.height_cm),
      weight: row.weight_kg == null ? null : Number(row.weight_kg),
      note: row.note || '',
      createdBy: row.created_by,
      createdAt: row.created_at
    };
  }

  function mapRelative(row) {
    return {
      id: row.id,
      name: row.name || '',
      relation: row.relation || '亲人',
      birthday: String(row.birthday || '').slice(0, 10),
      birthdayCalendar: row.birthday_calendar === 'lunar' ? 'lunar' : 'gregorian',
      birthdayIsLeap: !!row.birthday_is_leap,
      pushMemberIds: Array.isArray(row.push_member_ids) ? row.push_member_ids.map(String) : [],
      reminderOffsets: Array.isArray(row.reminder_offsets) && row.reminder_offsets.length
        ? row.reminder_offsets.map(Number)
        : [-7, -1, 0],
      remindTime: String(row.remind_time || '09:00').slice(0, 5),
      createdBy: row.created_by || null
    };
  }

  function mapHealthDismissal(row) {
    return {
      id: row.id,
      memberId: row.member_id,
      kind: row.kind === 'checkup' ? 'checkup' : 'vaccine',
      title: row.title || '',
      dose: row.dose == null ? null : Number(row.dose),
      createdAt: row.created_at || null
    };
  }

  function mapHealthEvent(row) {
    return {
      id: row.id,
      memberId: row.member_id,
      kind: row.kind === 'checkup' ? 'checkup' : 'vaccine',
      title: row.title || '',
      dose: row.dose == null ? null : Number(row.dose),
      givenOn: String(row.given_on || '').slice(0, 10),
      note: row.note || '',
      createdBy: row.created_by,
      createdAt: row.created_at
    };
  }

  function mapNote(row) {
    const html = String(row.content_html || '');
    const text = htmlToText(html);
    return {
      id: row.id,
      title: row.title || '未命名',
      html: html,
      body: text,
      text: text,
      tags: Array.isArray(row.tags) ? row.tags : [],
      important: !!row.important,
      pinned: !!row.pinned,
      remind: row.remind_at ? toLocalDateTime(row.remind_at) : null,
      repeat: row.remind_repeat || 'none',
      repeatUntil: row.remind_until || null,
      offsets: Array.isArray(row.remind_offsets) && row.remind_offsets.length
        ? row.remind_offsets.map(Number)
        : [0],
      updated: String(row.updated_at || '').slice(0, 10),
      createdAt: String(row.created_at || '').slice(0, 10)
    };
  }

  function computeStorage(assetRows) {
    let bytes = 0;
    let encryptedCount = 0;
    let fileCount = 0;
    (assetRows || []).forEach(function (row) {
      if (row.source === 'vault') {
        bytes += Number(row.size_bytes || 0);
        encryptedCount += 1;
      } else if (row.source === 'file') {
        bytes += Number(row.size_bytes || 0);
        fileCount += 1;
      }
    });
    return {
      usedMb: Math.round((bytes / 1048576) * 10) / 10,
      totalMb: 1024,
      encryptedCount: encryptedCount,
      fileCount: fileCount
    };
  }

  async function saveGrowthRecord(input) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const memberId = input && input.memberId;
    if (!memberId) throw new Error('请选择孩子成员');
    const height = input.height === '' || input.height == null ? null : Number(input.height);
    const weight = input.weight === '' || input.weight == null ? null : Number(input.weight);
    const note = String(input.note || '').trim();
    if (height == null && weight == null && !note) {
      throw new Error('请至少填写身高、体重或备注');
    }
    const row = {
      family_id: ctx.familyId,
      member_id: memberId,
      recorded_on: input.recordedOn || new Date().toISOString().slice(0, 10),
      height_cm: height,
      weight_kg: weight,
      note: note || null
    };
    let result;
    if (input.id) {
      result = await client.from('growth_records').update(row).eq('id', input.id).select().single();
    } else {
      result = await client.from('growth_records').insert(row).select().single();
    }
    if (result.error) throw result.error;
    await reloadContext();
    return result.data;
  }

  async function saveMedicalRecord(input) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const memberId = input && input.memberId;
    const title = String((input && input.title) || '').trim().slice(0, 160);
    if (!memberId) throw new Error('MEMBERSHIP_REQUIRED');
    if (!title) throw new Error('TITLE_REQUIRED');
    const row = {
      family_id: ctx.familyId,
      member_id: memberId,
      visited_on: (input && input.visitedOn) || new Date().toISOString().slice(0, 10),
      title: title,
      hospital: String((input && input.hospital) || '').trim().slice(0, 120),
      doctor: String((input && input.doctor) || '').trim().slice(0, 60),
      notes: String((input && input.notes) || '').slice(0, 2000)
    };
    const result = input && input.id
      ? await client.from('medical_records').update(row).eq('id', input.id).select().single()
      : await client.from('medical_records').insert(row).select().single();
    if (result.error) throw result.error;
    await reloadContext();
    return result.data;
  }

  async function deleteMedicalRecord(id) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    if (!id) throw new Error('RECORD_REQUIRED');
    const result = await client.from('medical_records').delete().eq('id', id);
    if (result.error) throw result.error;
    await reloadContext();
  }

  async function toggleGrowthLike(momentId) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    if (!momentId) throw new Error('MOMENT_REQUIRED');
    const existing = await client
      .from('growth_moment_likes')
      .select('moment_id')
      .eq('moment_id', momentId)
      .eq('user_id', ctx.user.id)
      .maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data) {
      const removed = await client
        .from('growth_moment_likes')
        .delete()
        .eq('moment_id', momentId)
        .eq('user_id', ctx.user.id);
      if (removed.error) throw removed.error;
    } else {
      const inserted = await client.from('growth_moment_likes').insert({
        moment_id: momentId,
        family_id: ctx.familyId,
        user_id: ctx.user.id
      });
      if (inserted.error) throw inserted.error;
    }
    await reloadContext();
  }

  async function addGrowthComment(momentId, content) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    if (!momentId) throw new Error('MOMENT_REQUIRED');
    const text = String(content || '').trim().slice(0, 500);
    if (!text) throw new Error('COMMENT_REQUIRED');
    const inserted = await client.from('growth_moment_comments').insert({
      moment_id: momentId,
      family_id: ctx.familyId,
      user_id: ctx.user.id,
      content: text
    });
    if (inserted.error) throw inserted.error;
    await reloadContext();
  }

  // 成长片刻：可带 0–N 个照片/视频，上传到私有 files bucket 并归入教育成长分类。
  async function saveGrowthMoment(input) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const memberId = input && input.memberId;
    const title = String((input && input.title) || '').trim().slice(0, 160);
    const categoryId = input && input.categoryId;
    if (!memberId) throw new Error('MEMBERSHIP_REQUIRED');
    if (!title) throw new Error('TITLE_REQUIRED');
    if (!categoryId) throw new Error('CATEGORY_REQUIRED');
    const occurredOn = (input && input.occurredOn) || new Date().toISOString().slice(0, 10);
    const description = String((input && input.description) || '').slice(0, 2000);
    const files = Array.isArray(input && input.files) ? input.files : [];

    const uploadedPaths = [];
    const createdAssetIds = [];
    try {
      for (const file of files) {
        if (!file) continue;
        if (file.size > 100 * 1024 * 1024) throw new Error('FILE_TOO_LARGE');
        const storagePath = `${ctx.familyId}/${ctx.user.id}/${crypto.randomUUID()}-${storageSafeName(file.name)}`;
        const uploaded = await client.storage.from('files').upload(storagePath, file, {
          contentType: file.type || 'application/octet-stream',
          cacheControl: '3600',
          upsert: false
        });
        if (uploaded.error) throw uploaded.error;
        uploadedPaths.push(storagePath);

        const inserted = await client.from('assets').insert({
          family_id: ctx.familyId,
          owner_member_id: memberId,
          category_id: categoryId,
          title: title,
          description: description,
          asset_type: inferKind(file),
          space: 'life',
          format: inferExt(file),
          size_bytes: file.size,
          source: 'file',
          storage_path: storagePath,
          event_date: occurredOn,
          expires_on: null,
          tags: ['成长记录']
        }).select('id').single();
        if (inserted.error) throw inserted.error;
        createdAssetIds.push(inserted.data.id);
      }

      const moment = await client.from('growth_moments').insert({
        family_id: ctx.familyId,
        member_id: memberId,
        occurred_on: occurredOn,
        title: title,
        description: description,
        asset_ids: createdAssetIds
      }).select().single();
      if (moment.error) throw moment.error;

      await reloadContext();
      return moment.data;
    } catch (err) {
      if (createdAssetIds.length) {
        try { await client.from('assets').delete().in('id', createdAssetIds); } catch (cleanupErr) { /* noop */ }
      }
      if (uploadedPaths.length) {
        try { await client.storage.from('files').remove(uploadedPaths); } catch (cleanupErr) { /* noop */ }
      }
      throw err;
    }
  }

  async function deleteGrowthRecord(id) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const result = await client.from('growth_records').delete().eq('id', id);
    if (result.error) throw result.error;
    await reloadContext();
  }

  async function saveHealthEvent(input) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const memberId = input && input.memberId;
    if (!memberId) throw new Error('请选择孩子成员');
    const title = String(input.title || '').trim().slice(0, 120);
    if (!title) throw new Error('请填写项目名称');
    const row = {
      family_id: ctx.familyId,
      member_id: memberId,
      kind: input.kind === 'checkup' ? 'checkup' : 'vaccine',
      title: title,
      dose: input.dose == null ? null : Number(input.dose),
      given_on: input.givenOn || new Date().toISOString().slice(0, 10),
      note: String(input.note || '').trim().slice(0, 500)
    };
    let result;
    if (input.id) {
      result = await client.from('child_health_events').update(row).eq('id', input.id).select().single();
    } else {
      result = await client.from('child_health_events').insert(row).select().single();
    }
    if (result.error) throw result.error;
    await reloadContext();
    return result.data;
  }

  // 待接种里选择「暂不接种」：从列表和推送里移除。
  async function dismissHealthItem(input) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const memberId = input && input.memberId;
    const title = String((input && input.title) || '').trim().slice(0, 120);
    if (!memberId || !title) throw new Error('HEALTH_ITEM_REQUIRED');
    const row = {
      family_id: ctx.familyId,
      member_id: memberId,
      kind: input && input.kind === 'checkup' ? 'checkup' : 'vaccine',
      title: title,
      dose: input && input.dose != null ? Number(input.dose) : null
    };
    const result = await client.from('child_health_dismissals').insert(row);
    if (result.error && !/duplicate key|23505/i.test(result.error.message || '')) {
      throw result.error;
    }
    await reloadContext();
  }

  async function restoreHealthItem(id) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    if (!id) throw new Error('HEALTH_ITEM_REQUIRED');
    const result = await client.from('child_health_dismissals').delete().eq('id', id);
    if (result.error) throw result.error;
    await reloadContext();
  }

  async function deleteHealthEvent(id) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const result = await client.from('child_health_events').delete().eq('id', id);
    if (result.error) throw result.error;
    await reloadContext();
  }

  // 亲人只用于生日提醒：新增一位亲人。
  async function saveRelative(input) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const name = String((input && input.name) || '').trim().slice(0, 40);
    if (!name) throw new Error('RELATIVE_NAME_REQUIRED');
    const birthday = String((input && input.birthday) || '').slice(0, 10);
    if (!birthday) throw new Error('BIRTHDAY_REQUIRED');
    const offsets = Array.isArray(input && input.reminderOffsets)
      ? input.reminderOffsets.map(Number).filter(function (n) { return Number.isInteger(n) && n <= 0 && n >= -365; })
      : [-7, -1, 0];
    const row = {
      family_id: ctx.familyId,
      name: name,
      relation: String((input && input.relation) || '亲人').trim().slice(0, 30) || '亲人',
      birthday: birthday,
      birthday_calendar: input && input.calendar === 'lunar' ? 'lunar' : 'gregorian',
      birthday_is_leap: !!(input && input.isLeap),
      push_member_ids: Array.isArray(input && input.recipients) ? input.recipients : [],
      reminder_offsets: offsets.length ? offsets : [-7, -1, 0],
      remind_time: String((input && input.remindTime) || '09:00').slice(0, 5)
    };
    const result = input && input.id
      ? await client.from('relatives').update(row).eq('id', input.id).select().single()
      : await client.from('relatives').insert(row).select().single();
    if (result.error) throw result.error;
    await reloadContext();
    return result.data;
  }

  async function deleteRelative(id) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    if (!id) throw new Error('RELATIVE_REQUIRED');
    const result = await client.from('relatives').delete().eq('id', id);
    if (result.error) throw result.error;
    await reloadContext();
  }

  // 亲人只用于生日提醒：更新关注人（家庭任何成员都可以给自己/其他家人勾选）。
  async function saveRelativeSettings(input) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const relativeId = input && input.relativeId;
    if (!relativeId) throw new Error('RELATIVE_REQUIRED');
    const recipients = Array.isArray(input.recipients) ? input.recipients : [];
    const result = await client.rpc('set_relative_followers', {
      p_relative_id: relativeId,
      p_member_ids: recipients
    });
    if (result.error) throw result.error;
    await reloadContext();
  }

  // 生日提醒：提醒时间 + 指定收件人（空收件人 = 所有已绑定推送的成员）。
  async function saveBirthdaySettings(input) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const memberId = input && input.memberId;
    if (!memberId) throw new Error('MEMBER_REQUIRED');
    const reminders = Array.isArray(input.reminders) ? input.reminders : [];
    const recipients = Array.isArray(input.recipients) ? input.recipients : [];

    const removed = await client.from('member_reminders').delete().eq('member_id', memberId);
    if (removed.error) throw removed.error;
    if (reminders.length) {
      const rows = reminders.map(function (item) {
        return {
          family_id: ctx.familyId,
          member_id: memberId,
          offset_days: Number(item.offset),
          remind_time: String(item.time || '09:00').slice(0, 5),
          enabled: true
        };
      });
      const inserted = await client.from('member_reminders').insert(rows);
      if (inserted.error) throw inserted.error;
    }

    const removedRecipients = await client
      .from('member_birthday_recipients')
      .delete()
      .eq('member_id', memberId);
    if (removedRecipients.error &&
        !/does not exist|schema cache|Could not find the table/i.test(removedRecipients.error.message || '')) {
      throw removedRecipients.error;
    }
    if (recipients.length) {
      const rows = recipients.map(function (recipientId) {
        return {
          family_id: ctx.familyId,
          member_id: memberId,
          recipient_member_id: recipientId
        };
      });
      const inserted = await client.from('member_birthday_recipients').insert(rows);
      if (inserted.error) throw inserted.error;
    }

    await reloadContext();
  }

  function applyContext(context) {
    const patch = {
      assets: context.assets,
      members: context.members,
      categories: context.categories,
      notes: context.notes,
      growthRecords: context.growthRecords,
      healthEvents: context.healthEvents,
      birthdayRecipients: context.birthdayRecipients,
      relatives: context.relatives,
      healthDismissals: context.healthDismissals,
      growthMoments: context.growthMoments,
      growthLikes: context.growthLikes,
      growthComments: context.growthComments,
      medicalRecords: context.medicalRecords,
      familySettings: context.familySettings,
      currentUser: context.currentUser,
      family: context.familyMeta,
      storage: context.storage
    };
    if (typeof window.FVSetData === 'function') {
      window.FVSetData(patch);
    } else {
      window.setTimeout(function () { applyContext(context); }, 60);
    }
    updateChrome(context);
  }

  function updateChrome(context) {
    const user = context.currentUser;
    const family = context.familyMeta;
    const storage = context.storage;

    const chipAvatar = $('.user-chip .avatar');
    if (chipAvatar) {
      chipAvatar.textContent = user.initial;
      chipAvatar.style.setProperty('--a', user.soft);
      chipAvatar.style.setProperty('--c', user.color);
    }
    const chipName = $('.user-chip strong');
    if (chipName) chipName.textContent = user.name;
    const chipRole = $('.user-chip small');
    if (chipRole) chipRole.textContent = user.role;

    const topAvatar = $('.topbar-avatar');
    if (topAvatar) {
      topAvatar.textContent = user.initial;
      topAvatar.style.setProperty('--a', user.soft);
      topAvatar.style.setProperty('--c', user.color);
    }

    const notifyDot = $('.notification-dot');
    if (notifyDot) {
      const dayDiff = function (iso) {
        const target = new Date(iso + 'T12:00:00');
        const now = new Date();
        now.setHours(12, 0, 0, 0);
        return Math.round((target.getTime() - now.getTime()) / 86400000);
      };
      let hasReminder = false;
      if (Array.isArray(context.notes)) {
        hasReminder = context.notes.some(function (note) { return note.important; });
      }
      if (!hasReminder && Array.isArray(context.assets)) {
        hasReminder = context.assets.some(function (asset) {
          if (!asset.expiry) return false;
          const left = dayDiff(asset.expiry);
          return left !== null && left <= 30;
        });
      }
      if (!hasReminder && window.FVLunar && Array.isArray(context.members)) {
        hasReminder = window.FVLunar.upcomingBirthdays(context.members, 30).length > 0;
      }
      notifyDot.style.display = hasReminder ? '' : 'none';
    }

    const fsName = $('.family-switcher-text strong');
    if (fsName) fsName.textContent = family.name;
    const fsSub = $('.family-switcher-text small');
    if (fsSub) fsSub.textContent = '家庭空间 · ' + family.members + ' 位成员';

    const fsStack = $('.family-avatar-stack');
    if (fsStack && Array.isArray(context.members)) {
      const safeColor = function (value, fallback) {
        return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : fallback;
      };
      fsStack.innerHTML = context.members.slice(0, 3).map(function (m) {
        return '<i style="--a:' + safeColor(m.soft, '#DCE9DF') + ';--c:' + safeColor(m.color, '#36624F') + '">' +
          esc(m.initial) + '</i>';
      }).join('');
    }

    const storageHead = $('.storage-mini-head strong');
    if (storageHead) {
      storageHead.innerHTML = esc(storage.usedMb) + ' MB <em>/ 1 GB</em>';
    }
    const storageTrack = $('.storage-mini-track span, .storage-track span');
    if (storageTrack) {
      const trackPct = storage.usedMb > 0 ? Math.max(1, Math.min(100, Math.round((storage.usedMb / storage.totalMb) * 100))) : 0;
      storageTrack.style.width = trackPct + '%';
    }
    const storageNote = $('.storage-mini small');
    if (storageNote) {
      storageNote.textContent = storage.encryptedCount + ' 个加密包' +
        (storage.fileCount ? ' · ' + storage.fileCount + ' 个普通文件' : '');
    }

    const docTitle = document.title;
    if (docTitle) document.title = family.name + ' · 家序';
  }

  async function enterCloud(user) {
    if (booting) return;
    booting = true;
    try {
      const context = await loadContext(user);
      ctx = context;
      // 先替换数据和侧栏，再隐藏登录卡片，避免闪一下空数据。
      applyContext(context);
      hideGate();
      hideBootLoader();
    } finally {
      booting = false;
    }
  }

  async function refreshAssets() {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const result = await client
      .from('assets')
      .select('*')
      .eq('family_id', ctx.familyId)
      .order('updated_at', { ascending: false })
      .limit(500);
    if (result.error) throw result.error;
    const rows = result.data || [];
    ctx.assets = await attachSignedThumbs(rows.map(mapAsset));
    ctx.storage = computeStorage(rows);
    if (typeof window.FVSetData === 'function') {
      window.FVSetData({ assets: ctx.assets, storage: ctx.storage });
    }
    updateChrome(ctx);
    return ctx.assets;
  }

  /* ---------- 写入 ---------- */

  async function refreshNotes() {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const result = await client
      .from('notes')
      .select('*')
      .eq('family_id', ctx.familyId)
      .order('updated_at', { ascending: false });
    if (result.error) throw result.error;
    ctx.notes = (result.data || []).map(mapNote);
    if (typeof window.FVSetData === 'function') {
      window.FVSetData({ notes: ctx.notes });
    }
    updateChrome(ctx);
    return ctx.notes;
  }

  async function saveNote(input) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const title = String(input.title || '').trim() || '未命名';
    const row = {
      family_id: ctx.familyId,
      title: title.slice(0, 160),
      content_html: String(input.html || ''),
      tags: Array.isArray(input.tags) ? input.tags : [],
      important: !!input.important,
      pinned: !!input.pinned,
      remind_at: input.remind ? new Date(input.remind).toISOString() : null,
      remind_repeat: /^(daily|monthly|yearly)$/.test(String(input.repeat || '')) ? input.repeat : 'none',
      remind_until: input.repeatUntil || null,
      remind_offsets: Array.isArray(input.offsets) && input.offsets.length
        ? input.offsets.map(Number).filter(function (n) { return Number.isInteger(n) && n <= 0 && n >= -365; })
        : [0]
    };
    let result;
    if (input.id) {
      result = await client.from('notes').update(row).eq('id', input.id).select().single();
    } else {
      result = await client.from('notes').insert(row).select().single();
    }
    if (result.error) throw result.error;
    await refreshNotes();
    return result.data;
  }

  async function deleteNote(noteId) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const result = await client.from('notes').delete().eq('id', noteId);
    if (result.error) throw result.error;
    await refreshNotes();
  }

  async function reloadContext() {
    if (!ctx) return null;
    const next = await loadContext(ctx.user);
    ctx = next;
    applyContext(next);
    return next;
  }

  function canManageMembers() {
    return !!ctx && (ctx.role === 'owner' || ctx.role === 'admin');
  }

  async function saveMember(input) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    if (!canManageMembers()) throw new Error('只有家庭管理员可以管理成员');
    const name = String(input.name || '').trim();
    if (!name) throw new Error('MEMBER_NAME_REQUIRED');
    const row = {
      family_id: ctx.familyId,
      name: name.slice(0, 40),
      relation: String(input.relation || '成员').slice(0, 30),
      birthday: input.birthday || null,
      birthday_calendar: input.calendar === 'lunar' ? 'lunar' : 'gregorian',
      birthday_is_leap: input.calendar === 'lunar' ? !!input.isLeap : false,
      avatar_initial: String(input.initial || name.slice(0, 1)).slice(0, 2),
      avatar_color: input.color || '#36624F',
      avatar_soft: input.soft || '#DCE9DF',
      blood_type: input.bloodType || null,
      is_child: !!input.isChild,
      sort_order: Number.isFinite(input.sortOrder) ? input.sortOrder : 100
    };
    let result;
    if (input.id) {
      result = await client.from('family_members').update(row).eq('id', input.id).select().single();
    } else {
      result = await client.from('family_members').insert(row).select().single();
    }
    if (result.error) throw result.error;
    const saved = result.data;
    // 编辑的是自己：同步 profiles.display_name，保持登录名一致。
    if (saved && saved.linked_user_id && saved.linked_user_id === ctx.user.id) {
      const profileUpdate = await client
        .from('profiles')
        .update({ display_name: name })
        .eq('id', ctx.user.id);
      if (profileUpdate.error) console.warn('[家序] 同步显示名失败：', profileUpdate.error);
    }
    await reloadContext();
    return saved;
  }

  async function deleteMember(memberId) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    if (!canManageMembers()) throw new Error('只有家庭管理员可以管理成员');
    const result = await client.from('family_members').delete().eq('id', memberId);
    if (result.error) throw result.error;
    await reloadContext();
  }

  async function addBaiduAsset(payload) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const result = await client
      .from('assets')
      .insert({
        family_id: ctx.familyId,
        owner_member_id: payload.ownerMemberId,
        category_id: payload.categoryId,
        title: String(payload.title || '').trim(),
        description: payload.description || '',
        asset_type: payload.assetType || 'document',
        space: payload.space || 'life',
        format: payload.format || null,
        source: 'baidu',
        baidu_url: payload.url,
        baidu_code: payload.code ? String(payload.code).trim() : null,
        baidu_file_count: Number(payload.fileCount || 1),
        event_date: payload.eventDate || null,
        expires_on: payload.expiresOn || null,
        tags: Array.isArray(payload.tags) ? payload.tags : []
      })
      .select()
      .single();
    if (result.error) throw result.error;
    await refreshAssets();
    return result.data;
  }

  function canEditAsset(asset) {
    if (!ctx || !asset) return false;
    if (ctx.role === 'owner' || ctx.role === 'admin') return true;
    return !!asset.createdBy && asset.createdBy === ctx.user.id;
  }

  async function updateAsset(assetId, patch) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const row = {
      title: String(patch.title || '').trim().slice(0, 160),
      category_id: patch.categoryId,
      owner_member_id: patch.ownerMemberId,
      space: patch.space,
      asset_type: patch.assetType,
      format: patch.format || null,
      description: patch.description || '',
      event_date: patch.eventDate || null,
      expires_on: patch.expiresOn || null,
      tags: Array.isArray(patch.tags) ? patch.tags : []
    };
    if (patch.source === 'baidu') {
      row.baidu_url = patch.url;
      row.baidu_code = patch.code ? String(patch.code).trim() : null;
      row.baidu_file_count = Number(patch.fileCount || 1);
    }
    const result = await client
      .from('assets')
      .update(row)
      .eq('id', assetId)
      .select()
      .single();
    if (result.error) throw result.error;
    await refreshAssets();
    return result.data;
  }

  async function deleteAsset(asset) {
    if (!ctx || !asset) throw new Error('AUTH_REQUIRED');
    const result = await client.from('assets').delete().eq('id', asset.id);
    if (result.error) throw result.error;
    const bucket = asset.source === 'vault' ? 'vault' : asset.source === 'file' ? 'files' : null;
    if (bucket && asset.storagePath) {
      const removed = await client.storage.from(bucket).remove([asset.storagePath]);
      if (removed.error) console.warn('[家序] 删除存储文件失败：', removed.error);
    }
    await refreshAssets();
  }

  async function addVaultAsset(payload, handlers) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const vault = window.FVVault;
    if (!vault) throw new Error('加密模块未加载，请刷新页面重试');
    const options = handlers || {};
    const asset = await vault.uploadEncryptedAsset({
      supabase: client,
      familyId: ctx.familyId,
      ownerMemberId: payload.ownerMemberId,
      categoryId: payload.categoryId,
      file: payload.file,
      passphrase: payload.passphrase,
      title: payload.title,
      description: payload.description || '',
      space: payload.space || 'life',
      expiresOn: payload.expiresOn || null,
      tags: Array.isArray(payload.tags) ? payload.tags : [],
      onProgress: options.onProgress || function () {}
    });
    await refreshAssets();
    return asset;
  }

  function inferKind(file) {
    const type = String((file && file.type) || '');
    if (type.indexOf('image/') === 0) return 'photo';
    if (type.indexOf('video/') === 0) return 'video';
    if (/\.(zip|rar|7z|tar|gz)$/i.test((file && file.name) || '')) return 'archive';
    return 'document';
  }

  function inferExt(file) {
    const ext = String((file && file.name) || '').split('.').pop();
    return ext && ext.length <= 6 && /^[a-z0-9]+$/i.test(ext) ? ext.toUpperCase() : 'FILE';
  }

  // Supabase Storage 的 object key 只接受 ASCII 字母数字和少量符号，
  // 中文/emoji 会直接返回 400 "Invalid key"。这里把文件名压成安全名，
  // 原始中文名由资料名称（title）保留用于展示和下载。
  function storageSafeName(name) {
    const original = String(name || 'file');
    const dot = original.lastIndexOf('.');
    const rawExt = dot > 0 ? original.slice(dot + 1) : '';
    const ext = /^[A-Za-z0-9]{1,8}$/.test(rawExt) ? rawExt.toLowerCase() : '';
    const base = dot > 0 ? original.slice(0, dot) : original;
    const ascii = base
      .replace(/[^A-Za-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(-60);
    return (ascii || 'file') + (ext ? '.' + ext : '');
  }

  async function uploadPlainAsset(payload, handlers) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const file = payload.file;
    if (!file) throw new Error('FILE_REQUIRED');
    if (file.size > 100 * 1024 * 1024) throw new Error('FILE_TOO_LARGE');
    const options = handlers || {};
    const onProgress = options.onProgress || function () {};

    onProgress({ phase: 'uploading', ratio: 0.2 });
    const safeName = storageSafeName(file.name);
    const storagePath = `${ctx.familyId}/${ctx.user.id}/${crypto.randomUUID()}-${safeName}`;
    const uploaded = await client.storage
      .from('files')
      .upload(storagePath, file, {
        contentType: file.type || 'application/octet-stream',
        cacheControl: '3600',
        upsert: false
      });
    if (uploaded.error) throw uploaded.error;

    onProgress({ phase: 'indexing', ratio: 0.8 });
    const inserted = await client
      .from('assets')
      .insert({
        family_id: ctx.familyId,
        owner_member_id: payload.ownerMemberId,
        category_id: payload.categoryId,
        title: String(payload.title || '').trim(),
        description: payload.description || '',
        asset_type: payload.assetType || inferKind(file),
        space: payload.space || 'life',
        format: payload.format || inferExt(file),
        size_bytes: file.size,
        source: 'file',
        storage_path: storagePath,
        event_date: payload.eventDate || null,
        expires_on: payload.expiresOn || null,
        tags: Array.isArray(payload.tags) ? payload.tags : []
      })
      .select()
      .single();

    if (inserted.error) {
      // 元数据写入失败时清掉刚上传的文件，避免孤儿对象。
      await client.storage.from('files').remove([storagePath]);
      throw inserted.error;
    }

    onProgress({ phase: 'done', ratio: 1 });
    await refreshAssets();
    return inserted.data;
  }

  async function downloadPlainAsset(asset) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    if (!asset || !asset.storagePath) throw new Error('FILE_PATH_MISSING');
    const fileName = (asset.file && asset.file.name) || 'download';
    const signed = await client.storage
      .from('files')
      .createSignedUrl(asset.storagePath, 300, { download: fileName });
    if (signed.error) throw signed.error;
    window.open(signed.data.signedUrl, '_blank', 'noopener');
    return signed.data.signedUrl;
  }

  async function downloadEncryptedAsset(assetId, passphrase) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    if (!window.FVVault || typeof window.FVVault.downloadEncryptedAsset !== 'function') {
      throw new Error('加密模块还没有加载，请刷新页面后重试');
    }
    const asset = (ctx.assets || []).find(function (a) { return a.id === assetId; });
    if (!asset) throw new Error('资料不存在');
    if (!passphrase) throw new Error('请输入加密口令');
    return window.FVVault.downloadEncryptedAsset(client, asset, passphrase);
  }

  async function getPushBindings() {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const result = await client
      .from('push_bindings')
      .select('id,member_id,provider,send_key,enabled')
      .eq('family_id', ctx.familyId);
    if (result.error) throw result.error;
    return result.data || [];
  }

  async function savePushBinding(input) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const memberId = input && input.memberId;
    const key = String((input && input.sendKey) || '').trim();
    if (!memberId) throw new Error('MEMBER_REQUIRED');
    if (!/^SCT[0-9A-Za-z]+$/.test(key)) throw new Error('SERVERCHAN_KEY_INVALID');
    const result = await client
      .from('push_bindings')
      .upsert({
        family_id: ctx.familyId,
        member_id: memberId,
        provider: 'serverchan',
        send_key: key,
        enabled: input.enabled !== false
      }, { onConflict: 'family_id,member_id,provider' })
      .select('id,member_id,provider,send_key,enabled')
      .single();
    if (result.error) throw result.error;
    return result.data;
  }

  async function deletePushBinding(memberId) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const result = await client
      .from('push_bindings')
      .delete()
      .eq('family_id', ctx.familyId)
      .eq('member_id', memberId)
      .eq('provider', 'serverchan');
    if (result.error) throw result.error;
  }

  async function sendPushTest() {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const result = await client.functions.invoke('push-test', {
      body: { content: '来自家序提醒中心的测试消息' }
    });
    if (result.error) {
      let message = result.error.message || '推送测试失败';
      try {
        const response = result.error.context;
        const detail = response && typeof response.clone === 'function'
          ? await response.clone().json()
          : (response && typeof response.json === 'function' ? await response.json() : null);
        if (detail && detail.error) message = detail.error;
      } catch (err) { /* noop */ }
      throw new Error(message);
    }
    if (result.data && result.data.error) throw new Error(result.data.error);
    return result.data;
  }

  async function updateDisplayName(name) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const value = String(name || '').trim().slice(0, 40);
    if (!value) throw new Error('NAME_REQUIRED');
    const profile = await client
      .from('profiles')
      .update({ display_name: value })
      .eq('id', ctx.user.id);
    if (profile.error) throw profile.error;
    // 同步自己对应的成员名；普通成员没有成员管理权限时忽略。
    const member = await client
      .from('family_members')
      .update({ name: value })
      .eq('family_id', ctx.familyId)
      .eq('linked_user_id', ctx.user.id);
    if (member.error && !/row-level security|permission denied/i.test(member.error.message || '')) {
      throw member.error;
    }
    await reloadContext();
  }

  async function listFamilies() {
    if (!client || !ctx) return [];
    const result = await client
      .from('family_access')
      .select('family_id, role, families(id, name)')
      .eq('user_id', ctx.user.id);
    if (result.error) throw result.error;
    return (result.data || []).map(function (row) {
      return {
        id: row.family_id,
        name: (row.families && row.families.name) || '家庭空间',
        role: row.role
      };
    });
  }

  async function switchFamily(familyId) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    if (!familyId) throw new Error('FAMILY_NOT_FOUND');
    writeStore(FAMILY_KEY, familyId);
    await reloadContext();
  }

  async function createFamily(name, displayName) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const familyName = String(name || '').trim().slice(0, 60);
    if (!familyName) throw new Error('FAMILY_NAME_REQUIRED');
    const result = await client.rpc('create_family', {
      p_name: familyName,
      p_display_name: displayName || (ctx.currentUser && ctx.currentUser.name) || null
    });
    if (result.error) throw result.error;
    writeStore(FAMILY_KEY, result.data);
    await reloadContext();
    return result.data;
  }

  // 管理员为成员创建手机号账号并直接加入家庭（Edge Function，service_role 在服务端）。
  async function createMemberAccount(input) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const result = await client.functions.invoke('admin-create-user', {
      body: {
        memberId: input && input.memberId,
        phone: input && input.phone,
        password: input && input.password,
        role: (input && input.role) || 'member'
      }
    });
    if (result.error) throw result.error;
    if (!result.data || result.data.error) {
      throw new Error((result.data && result.data.error) || 'CREATE_FAILED');
    }
    await reloadContext();
    return result.data;
  }

  async function setMemberRole(memberId, role) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    if (!memberId) throw new Error('MEMBER_REQUIRED');
    const result = await client.rpc('set_member_role', {
      p_member_id: memberId,
      p_role: role === 'admin' || role === 'viewer' ? role : 'member'
    });
    if (result.error) throw result.error;
    await reloadContext();
  }

  async function saveFamilySettings(input) {
    if (!client || !ctx) throw new Error('AUTH_REQUIRED');
    const row = {
      family_id: ctx.familyId,
      member_add: !input || input.memberAdd !== false,
      private_links: !input || input.privateLinks !== false,
      expiry_reminder: !input || input.expiryReminder !== false,
      device_verify: !!input && input.deviceVerify === true
    };
    const result = await client.from('family_settings').upsert(row, { onConflict: 'family_id' });
    if (result.error) throw result.error;
    await reloadContext();
  }

  async function changePassword(password) {
    if (!client) throw new Error('AUTH_REQUIRED');
    const value = String(password || '');
    if (value.length < 6) throw new Error('PASSWORD_TOO_SHORT');
    const result = await client.auth.updateUser({ password: value });
    if (result.error) throw result.error;
  }

  async function signOut() {
    try {
      if (client) await client.auth.signOut();
    } catch (err) {
      console.warn('[家序] 退出登录失败：', err);
    }
    ctx = null;
    window.location.reload();
  }

  /* ---------- 启动 ---------- */

  async function boot() {
    captureInvite();
    const ok = await ensureSdk();
    if (!ok) {
      console.warn('[家序] 无法加载 Supabase SDK。');
      showGate('login');
      return;
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    });

    const sessionResult = await client.auth.getSession();
    const session = sessionResult.data && sessionResult.data.session;
    if (session) {
      try {
        await enterCloud(session.user);
        return;
      } catch (err) {
        console.error('[家序] 读取云端数据失败：', err);
        showGate('login', friendlyError(err));
        return;
      }
    }

    showGate('login');
  }

  document.addEventListener('click', function (event) {
    if (event.target.closest('[data-cloud-signout]')) {
      event.preventDefault();
      signOut();
      return;
    }
    if (event.target.closest('[data-cloud-openauth]')) {
      event.preventDefault();
      showGate('login');
    }
  });

  window.FVCloud = {
    isReady: function () { return !!(client && ctx); },
    active: function () { return !!(client && ctx); },
    addBaiduAsset: addBaiduAsset,
    addVaultAsset: addVaultAsset,
    updateAsset: updateAsset,
    deleteAsset: deleteAsset,
    canEditAsset: canEditAsset,
    uploadPlainAsset: uploadPlainAsset,
    downloadPlainAsset: downloadPlainAsset,
    downloadEncryptedAsset: downloadEncryptedAsset,
    saveNote: saveNote,
    deleteNote: deleteNote,
    saveGrowthRecord: saveGrowthRecord,
    deleteGrowthRecord: deleteGrowthRecord,
    saveGrowthMoment: saveGrowthMoment,
    toggleGrowthLike: toggleGrowthLike,
    addGrowthComment: addGrowthComment,
    saveMedicalRecord: saveMedicalRecord,
    deleteMedicalRecord: deleteMedicalRecord,
    saveHealthEvent: saveHealthEvent,
    dismissHealthItem: dismissHealthItem,
    restoreHealthItem: restoreHealthItem,
    deleteHealthEvent: deleteHealthEvent,
    saveBirthdaySettings: saveBirthdaySettings,
    saveRelative: saveRelative,
    deleteRelative: deleteRelative,
    saveRelativeSettings: saveRelativeSettings,
    setMemberRole: setMemberRole,
    createMemberAccount: createMemberAccount,
    saveFamilySettings: saveFamilySettings,
    listFamilies: listFamilies,
    switchFamily: switchFamily,
    createFamily: createFamily,
    refreshNotes: refreshNotes,
    sendPushTest: sendPushTest,
    getPushBindings: getPushBindings,
    savePushBinding: savePushBinding,
    deletePushBinding: deletePushBinding,
    saveMember: saveMember,
    deleteMember: deleteMember,
    canManageMembers: canManageMembers,
    createFamilyInvite: createFamilyInvite,
    consumeInviteNotice: consumeInviteNotice,
    getAccessToken: getAccessToken,
    getOcrEndpoint: getOcrEndpoint,
    refresh: refreshAssets,
    reload: reloadContext,
    updateDisplayName: updateDisplayName,
    changePassword: changePassword,
    signOut: signOut,
    openAuth: function () { showGate('login'); },
    getUser: function () { return ctx ? ctx.currentUser : null; }
  };

  function startBoot() {
    boot().catch(function (err) {
      console.error('[家序] 启动失败：', err);
      hideBootLoader();
      showGate('login', '加载失败，请刷新页面重试。');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startBoot);
  } else {
    startBoot();
  }
})();
