/* =========================================================
   家序 · Supabase 接入层（经典脚本，无需构建）
   - 邮箱注册 / 登录
   - 首次登录自动创建家庭（或加入已有家庭）
   - 成员 / 分类 / 资料从数据库读取，映射成 UI 使用的数据结构
   - 新增百度网盘链接、加密包上传真实写入
   - 记事本 / 成长 / 设备仍使用本地演示数据
   ========================================================= */
(function () {
  'use strict';

  // 通过 CloudBase 云函数反向代理访问 Supabase，避免国内直连 supabase.co 失败。
  const SUPABASE_URL = 'https://anonymous-grouse-d7exbat4c6a3c08-1554544675.ap-shanghai.app.tcloudbase.com/supabase';
  // 可公开的 publishable key（等同于 anon key），不要在这里放 service_role。
  const SUPABASE_KEY = 'sb_publishable_f3-jQfnBCxBz_Unnzlh6XQ_FjuNGFeV';
  // 优先加载仓库内 vendored 的 supabase-js（2.120.0, MIT），
  // 避免国内访问 jsdelivr / unpkg 不稳定导致退回演示模式。
  const SDK_SOURCES = [
    'assets/vendor/supabase-js.js',
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
    'https://unpkg.com/@supabase/supabase-js@2'
  ];

  const INVITE_KEY = 'fv_pending_invite';
  const FAMILY_KEY = 'fv_active_family';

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
      .fv-auth-skip {
        border: 0; background: none; padding: 2px; cursor: pointer;
        font: inherit; font-size: 12px; color: var(--muted, #7b857c);
        text-decoration: underline; text-underline-offset: 3px;
      }
      .fv-auth-skip:hover { color: var(--ink, #1f2922); }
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
        <p class="fv-auth-lede">登录后，你新增的资料会保存到自己的家庭空间。默认先展示演示数据，登录即切换为真实数据。</p>
        <div class="fv-auth-tabs" role="tablist" aria-label="登录或注册">
          <button type="button" data-fv-tab="login" class="is-active" role="tab" aria-selected="true">登录</button>
          <button type="button" data-fv-tab="register" role="tab" aria-selected="false">注册</button>
        </div>
        <form class="fv-auth-form" novalidate>
          <label>邮箱<input name="email" type="email" autocomplete="email" required placeholder="you@example.com" /></label>
          <label>密码<span class="fv-password-wrap"><input name="password" type="password" autocomplete="current-password" required minlength="6" placeholder="至少 6 位" /><button type="button" class="fv-password-toggle" data-fv-password-toggle aria-label="显示密码">显示</button></span></label>
          <div class="fv-auth-register" hidden>
            <label>显示名称<input name="displayName" type="text" maxlength="40" autocomplete="nickname" placeholder="例如：林序" /></label>
            <label>家庭名称<input name="familyName" type="text" maxlength="60" placeholder="例如：小满一家" /></label>
          </div>
          <button class="fv-auth-submit" type="submit">登录</button>
          <p class="fv-auth-msg" role="status"></p>
        </form>
        <div class="fv-auth-foot">
          <button class="fv-auth-skip" type="button">先看看演示 →</button>
          <p class="fv-auth-note">资料保存在你自己的 Supabase 项目中。加密包在浏览器本地加密，口令不会被上传。</p>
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
      if (event.target.closest('.fv-auth-skip')) {
        skipDemo();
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

  function showGate(mode, message) {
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

  // 只关闭当前这一屏；刷新页面会重新出现登录卡片。
  function skipDemo() {
    hideGate();
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    if (!client) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get('email') || '').trim();
    const password = String(data.get('password') || '');
    const displayName = String(data.get('displayName') || '').trim();
    const familyName = String(data.get('familyName') || '').trim();
    if (!email || !password) {
      setGateMessage('请填写邮箱和密码。', 'err');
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

  async function getAccess() {
    const pinned = readStore(FAMILY_KEY);
    if (pinned) {
      const pinnedResult = await client
        .from('family_access')
        .select('family_id, role, families(id, name)')
        .eq('family_id', pinned)
        .limit(1);
      if (!pinnedResult.error && pinnedResult.data && pinnedResult.data[0]) {
        return pinnedResult.data[0];
      }
    }
    const result = await client
      .from('family_access')
      .select('family_id, role, families(id, name)')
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

    let access = await getAccess();
    if (!access) {
      const displayName = (profile && profile.display_name) || user.email.split('@')[0] || '我';
      const meta = user.user_metadata || {};
      const familyName = meta.family_name || displayName + '的家';
      const created = await client.rpc('create_family', {
        p_name: familyName,
        p_display_name: displayName
      });
      if (created.error) throw created.error;
      access = await getAccess();
    }
    if (!access) throw new Error('FAMILY_NOT_FOUND');

    const familyId = access.family_id;
    const results = await Promise.all([
      client.from('family_members').select('*').eq('family_id', familyId).order('sort_order'),
      client.from('categories').select('*').eq('family_id', familyId).order('sort_order'),
      client.from('family_access').select('user_id, role').eq('family_id', familyId),
      client.from('assets').select('*').eq('family_id', familyId).order('updated_at', { ascending: false }).limit(500),
      client.from('member_reminders').select('member_id, offset_days, remind_time, enabled').eq('family_id', familyId),
      client.from('notes').select('*').eq('family_id', familyId).order('updated_at', { ascending: false })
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
      storage: storage,
      currentUser: {
        name: displayName,
        role: roleLabel(access.role),
        initial: String(displayName || '家').slice(0, 1),
        color: '#36624F',
        soft: '#DCE9DF',
        email: user.email || '',
        userId: user.id,
        roleKey: access.role,
        memberId: me ? me.id : null,
        familyId: familyId
      },
      familyMeta: { name: family, members: members.length }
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
        name: cleanName || 'file',
        size: humanBytes(size)
      } : null,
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

  function applyContext(context) {
    const patch = {
      assets: context.assets,
      members: context.members,
      categories: context.categories,
      notes: context.notes,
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
      // 先替换数据和侧栏，再隐藏登录卡片，避免闪一下演示数据。
      applyContext(context);
      hideGate();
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
      remind_repeat: input.repeat === 'monthly' || input.repeat === 'yearly' ? input.repeat : 'none',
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

  async function uploadPlainAsset(payload, handlers) {
    if (!ctx) throw new Error('AUTH_REQUIRED');
    const file = payload.file;
    if (!file) throw new Error('FILE_REQUIRED');
    if (file.size > 100 * 1024 * 1024) throw new Error('FILE_TOO_LARGE');
    const options = handlers || {};
    const onProgress = options.onProgress || function () {};

    onProgress({ phase: 'uploading', ratio: 0.2 });
    const safeName = String(file.name || 'file')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(-80);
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
        const detail = await result.error.context?.json();
        if (detail && detail.error) message = detail.error;
      } catch (err) { /* noop */ }
      throw new Error(message);
    }
    return result.data;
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
      console.warn('[家序] 无法加载 Supabase SDK，继续使用演示数据。');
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
    saveNote: saveNote,
    deleteNote: deleteNote,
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
    refresh: refreshAssets,
    reload: reloadContext,
    signOut: signOut,
    openAuth: function () { showGate('login'); },
    getUser: function () { return ctx ? ctx.currentUser : null; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
