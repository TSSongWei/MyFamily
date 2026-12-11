/* =========================================================
   家序 · 家庭资料档案馆
   Interactive prototype — vanilla JS
   ========================================================= */
(function () {
  'use strict';

  const DATA = window.FV_DATA;
  // 提醒看板会带 ?go=add 跳过来；登录数据就绪后直接打开「添加资料」。
  const START_PARAMS = (function () {
    try { return new URLSearchParams(window.location.search); } catch (err) { return null; }
  })();
  const START_ACTION = START_PARAMS ? (START_PARAMS.get('go') || '') : '';
  const START_MODE = START_PARAMS ? (START_PARAMS.get('mode') || '') : '';
  let startActionDone = false;
  // let：登录后由 assets/cloud.js 通过 window.FVSetData 替换为云端数据。
  let assets = DATA.assets;
  let members = DATA.members;
  let categories = DATA.categories;
  let notes = DATA.notes || [];
  let growthRecords = DATA.growthRecords || [];
  let healthEvents = DATA.healthEvents || [];
  let healthDismissals = DATA.healthDismissals || [];
  let growthMoments = DATA.growthMoments || [];
  let growthLikes = DATA.growthLikes || [];
  let growthComments = DATA.growthComments || [];
  let medicalRecords = DATA.medicalRecords || [];
  let birthdayRecipients = DATA.birthdayRecipients || [];
  let relatives = DATA.relatives || [];
  const devices = DATA.devices || [];
  const icon = window.icon;
  const VIEWS = ['home', 'library', 'growth', 'notes', 'reminders', 'family', 'mine'];
  const PAGE_NAMES = { home: '总览', library: '资料库', growth: '成长时光', notes: '记事本', reminders: '提醒管理', family: '家庭成员', mine: '我的' };
  const TYPE = {
    document: { label: '文档', icon: 'file-text' },
    photo: { label: '照片', icon: 'image' },
    video: { label: '视频', icon: 'video' },
    archive: { label: '资料包', icon: 'archive' }
  };
  const ROLE = { owner: '管理员', admin: '共同管理员', member: '成员', viewer: '只读成员', shared: '共享' };
  const SPACE = { life: '生活', work: '工作' };
  const MEMBER_COLORS = [
    { color: '#36624F', soft: '#DCE9DF' }, // 松柏绿
    { color: '#56728F', soft: '#E8EFF5' }, // 雾蓝
    { color: '#A96547', soft: '#F5E6DB' }, // 陶土
    { color: '#93773D', soft: '#F4EDDB' }, // 赭金
    { color: '#68765F', soft: '#E9EDE6' }, // 苔绿
    { color: '#7C6A58', soft: '#EFE9E1' }, // 棕褐
    { color: '#8A5A73', soft: '#F2E4EA' }, // 梅紫
    { color: '#4E7A72', soft: '#E2EEEB' }, // 青瓷
    { color: '#B35C4A', soft: '#F8E5E1' }, // 砖红
    { color: '#5B6B8C', soft: '#E8ECF4' }, // 靛蓝
    { color: '#8B7448', soft: '#F3EDE0' }, // 麦色
    { color: '#6F5D7A', soft: '#EDE7F1' }  // 紫灰
  ];

  const state = {
    view: 'home',
    lastFocus: null,
    library: {
      scope: 'all', query: '', member: 'all', category: 'all', status: 'all',
      mode: 'grid', modeTouched: false, sort: 'recent', limit: 24
    },
    growthChild: null,
    addMode: 'link',
    addPreset: {},
    addFile: null,
    addFiles: [],
    addBusy: false,
    index: {
      scope: 'all', links: true, codes: true, expiry: true, generated: false, working: false
    },
    searchQuery: '',
    searchActive: 0,
    notes: {
      filter: 'all',
      query: '',
      limit: 20
    },
    deviceLog: [],
    localPhotos: [],
    lightbox: null,
    memberEdit: null,
    memberBusy: false,
    measureEdit: null,
    measureBusy: false,
    healthEdit: null,
    healthBusy: false,
    reminderEdit: null,
    reminderBusy: false,
    reminders: { onlyFollowed: false },
    healthArchiveKind: 'vaccine',
    healthChoice: null,
    healthChoiceBusy: false,
    growthLimits: { moments: 8, photos: 18, measures: 8 },
    growthBusy: false,
    growthCommentFor: null,
    medicalEdit: null,
    medicalBusy: false,
    growthMomentOwner: null,
    growthMomentCategory: null,
    accountBusy: false,
    roleEdit: null,
    roleBusy: false,
    accountCreate: null,
    accountCreateBusy: false,
    relativeEdit: null,
    relativeBusy: false,
    relativeCalendar: 'lunar',
    relativeFormId: null,
    pushBoundMemberIds: null,
    ocrFiles: [],
    ocrPreset: null,
    ocrMode: 'table',
    ocrBusy: false,
    editAsset: null,
    editAssetBusy: false,
    familyToggles: {
      memberAdd: true,
      privateLinks: true,
      expiryReminder: true,
      deviceVerify: true
    }
  };

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const overlayRoot = $('#overlayRoot');
  const viewRoot = $('#viewRoot');

  /* ---------- Utilities ---------- */

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function categoryFor(id) {
    return categories.find((c) => c.id === id) || categories[0];
  }

  function memberFor(id) {
    return members.find((m) => m.id === id) || members[members.length - 1];
  }

  function countByCategory(id) {
    return assets.filter((a) => a.categoryId === id).length;
  }

  function countByMember(id) {
    return assets.filter((a) => a.ownerId === id).length;
  }

  function daysUntil(iso) {
    if (!iso) return null;
    const target = new Date(iso + 'T12:00:00');
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    return Math.round((target.getTime() - today.getTime()) / 86400000);
  }

  function daysAgo(iso) {
    return Math.max(0, -daysUntil(iso));
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const parts = iso.split('-');
    return parts.length === 3 ? parts[0] + '.' + parts[1] + '.' + parts[2] : iso;
  }

  function formatShort(iso) {
    if (!iso) return '';
    const parts = iso.split('-');
    return parts.length === 3 ? parts[1] + '.' + parts[2] : iso;
  }

  function formatRelative(iso) {
    const days = daysAgo(iso);
    if (days === 0) return '今天';
    if (days === 1) return '昨天';
    if (days < 7) return days + ' 天前';
    if (days < 30) return Math.floor(days / 7) + ' 周前';
    return formatDate(iso);
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
    return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }

  function loginIdentifier(value) {
    const text = String(value || '');
    return text.endsWith('@family.local') ? text.slice(0, -'@family.local'.length) : text;
  }

  function memberBirthdayText(member) {
    if (!member || !member.birthday) return '';
    const parts = String(member.birthday).split('-');
    if (member.birthdayCalendar === 'lunar' && window.FVLunar) {
      return '农历 ' + window.FVLunar.formatLunar(Number(parts[1]), Number(parts[2]), member.birthdayIsLeap);
    }
    return '公历 ' + Number(parts[1]) + ' 月 ' + Number(parts[2]) + ' 日';
  }

  function reminderOffsetLabel(offset) {
    if (offset === 0) return '当天';
    if (offset === -1) return '提前 1 天';
    if (offset === -7) return '提前 1 周';
    return offset < 0 ? '提前 ' + Math.abs(offset) + ' 天' : '延后 ' + offset + ' 天';
  }

  function softenColor(hex, ratio) {
    const value = String(hex || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(value)) return '#DCE9DF';
    const channels = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
    return '#' + channels
      .map((c) => Math.round(c + (255 - c) * ratio).toString(16).padStart(2, '0'))
      .join('');
  }

  function todayISO() {
    const d = new Date();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + month + '-' + day;
  }

  function statusFor(asset) {
    const diff = daysUntil(asset.expiry);
    if (diff === null) {
      return { key: 'permanent', label: '长期有效', short: '长期', cls: 'is-permanent', pill: 'pill-green' };
    }
    if (diff < 0) {
      return { key: 'expired', label: '已过期 ' + Math.abs(diff) + ' 天', short: '已过期', cls: 'is-expired', pill: 'pill-red' };
    }
    if (diff <= 30) {
      return { key: 'warning', label: diff + ' 天后到期', short: diff + ' 天后', cls: 'is-warning', pill: 'pill-amber' };
    }
    return { key: 'valid', label: formatDate(asset.expiry) + ' 到期', short: formatShort(asset.expiry), cls: 'is-valid', pill: 'pill-green' };
  }

  function ownerType(file) {
    const type = (file && file.type) || '';
    const name = ((file && file.name) || '').toLowerCase();
    if (type.startsWith('image/')) return 'photo';
    if (type.startsWith('video/')) return 'video';
    if (/\.(zip|rar|7z|tar|gz)$/.test(name)) return 'archive';
    return 'document';
  }

  function fileFormat(file) {
    if (!file || !file.name) return 'FILE';
    const ext = file.name.split('.').pop();
    return ext && ext.length <= 5 ? ext.toUpperCase() : 'FILE';
  }

  // 小家庭成员：接收推送、拥有资料；亲人不算。
  function householdMembers() {
    return members.filter(function (m) { return m.inHousehold !== false; });
  }

  function memberOptions(selected) {
    return householdMembers().map((m) =>
      '<option value="' + esc(m.id) + '"' + (m.id === selected ? ' selected' : '') + '>' +
      esc(m.name) + ' · ' + esc(m.relation) + '</option>'
    ).join('');
  }

  function categoryOptions(selected) {
    return categories.map((c) =>
      '<option value="' + esc(c.id) + '"' + (c.id === selected ? ' selected' : '') + '>' + esc(c.name) + '</option>'
    ).join('');
  }

  function statusChip(asset) {
    const s = statusFor(asset);
    return '<span class="asset-status ' + s.cls + '"><i></i>' + esc(s.short) + '</span>';
  }

  function baiduFileCount() {
    return assets.reduce((sum, a) => sum + (a.baidu && a.baidu.files ? a.baidu.files : 0), 0);
  }

  function reminderCount() {
    return assets.filter((a) => {
      const diff = daysUntil(a.expiry);
      return diff !== null && diff <= 30;
    }).length;
  }

  /* ---------- Navigation & base render ---------- */

  function updateNavigation() {
    $$('.nav-item[data-view], .bottom-nav-item[data-view]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.view === state.view);
    });
    const page = $('#topbarPage');
    if (page) page.textContent = PAGE_NAMES[state.view];
    const count = $('#navAssetCount');
    if (count) count.textContent = String(assets.length);
    const noteCount = $('#navNoteCount');
    if (noteCount) noteCount.textContent = String(notes.length);
    const importantCount = notes.filter((n) => n.important).length;
    const badge = $('#bottomNoteBadge');
    if (badge) {
      badge.hidden = importantCount === 0;
      badge.textContent = String(importantCount);
    }
    renderSidebarCategories();
  }

  function renderSidebarCategories() {
    const host = $('#sideCategoryList');
    if (!host) return;
    host.innerHTML = categories.map((cat) =>
      '<button class="side-cat" type="button" data-action="open-category" data-category-id="' + esc(cat.id) + '">' +
        '<span class="side-cat-dot" style="--cat-color:' + cat.color + ';--cat-soft:' + cat.soft + '"></span>' +
        '<span>' + esc(cat.name) + '</span>' +
        '<span class="side-cat-count">' + countByCategory(cat.id) + '</span>' +
      '</button>'
    ).join('');
  }

  function render() {
    hideAssetTitleTip();
    updateNavigation();
    let html = '';
    if (state.view === 'library') html = renderLibrary();
    else if (state.view === 'growth') html = renderGrowth();
    else if (state.view === 'notes') html = renderNotes();
    else if (state.view === 'reminders') html = renderReminders();
    else if (state.view === 'devices') html = renderDevices();
    else if (state.view === 'family') html = renderFamily();
    else if (state.view === 'mine') html = renderMine();
    else html = renderHome();
    viewRoot.innerHTML = '<div class="view-enter">' + html + '</div>';
    window.hydrateIcons(viewRoot);
  }

  function navigate(view) {
    if (!VIEWS.includes(view)) return;
    if (view === 'reminders') state.pushBoundMemberIds = null;
    overlayRoot.innerHTML = '';
    document.body.classList.remove('is-locked');
    state.lastFocus = null;
    state.view = view;
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function closeLayer(restoreFocus) {
    if (!overlayRoot.innerHTML) return;
    if (state.index.working) state.index.working = false;
    overlayRoot.innerHTML = '';
    document.body.classList.remove('is-locked');
    if (restoreFocus !== false && state.lastFocus && state.lastFocus.isConnected) {
      try { state.lastFocus.focus({ preventScroll: true }); } catch (err) { /* noop */ }
    }
    state.lastFocus = null;
  }

  function setLayer(html, lock, focusSelector) {
    if (!state.lastFocus) state.lastFocus = document.activeElement;
    overlayRoot.innerHTML = html;
    document.body.classList.toggle('is-locked', lock !== false);
    window.hydrateIcons(overlayRoot);
    if (focusSelector) {
      window.setTimeout(function () {
        const el = $(focusSelector, overlayRoot);
        if (el) {
          el.focus();
          if (el.select) el.select();
        }
      }, 60);
    }
  }

  /* ---------- Home ---------- */

  function renderHome() {
    const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
    const canManage = cloudReady && typeof window.FVCloud.canManageMembers === 'function' && window.FVCloud.canManageMembers();
    const familyName = (DATA.family && DATA.family.name) || '家庭空间';
    const storageUsedPct = Math.max(0, Math.min(100, Math.round((DATA.storage.usedMb / DATA.storage.totalMb) * 100)));
    const storageRemaining = Math.max(0, Math.round((DATA.storage.totalMb - DATA.storage.usedMb) * 10) / 10);
    const storageTotalLabel = DATA.storage.totalMb >= 1024 ? '1 GB' : DATA.storage.totalMb + ' MB';
    const plainFileCount = DATA.storage.fileCount || 0;
    const ringStyle = 'background: conic-gradient(var(--green) 0 ' + storageUsedPct + '%, #e8e1d4 ' + storageUsedPct + '% 100%)';
    const total = assets.length;
    const recent = assets.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
    const lastWeek = assets.filter((a) => daysAgo(a.createdAt) <= 7).length;
    const fileTotal = baiduFileCount();
    const reminders = assets
      .filter((a) => {
        const d = daysUntil(a.expiry);
        return d !== null && d >= -30;
      })
      .sort((a, b) => daysUntil(a.expiry) - daysUntil(b.expiry))
      .slice(0, 3);

    let accessList = [
      { id: 'a06', time: '2 小时前' },
      { id: 'a10', time: '昨天' },
      { id: 'a15', time: '周一' }
    ].map((entry) => {
      const asset = assets.find((a) => a.id === entry.id);
      return asset ? { asset: asset, time: entry.time } : null;
    }).filter(Boolean);
    // 云端数据没有固定 id 时，用最近归档兜底。
    if (!accessList.length) {
      accessList = assets.slice(0, 3).map((asset) => ({ asset: asset, time: formatRelative(asset.createdAt) }));
    }

    const catTiles = categories.map((cat) =>
      '<button class="cat-tile" type="button" style="--cat-color:' + cat.color + ';--cat-soft:' + cat.soft + '" data-action="open-category" data-category-id="' + esc(cat.id) + '">' +
        '<span class="cat-arrow">' + icon('arrow-up-right', 12) + '</span>' +
        '<span class="cat-glyph">' + esc(cat.glyph) + '</span>' +
        '<span class="cat-name">' + esc(cat.name) + '</span>' +
        '<span class="cat-count">' + countByCategory(cat.id) + ' 份资料</span>' +
      '</button>'
    ).join('');

    const expiryRows = reminders.map((asset) => {
      const diff = daysUntil(asset.expiry);
      const expired = diff < 0;
      return '<button class="expiry-row" type="button" data-action="open-asset" data-asset-id="' + esc(asset.id) + '">' +
        '<span class="expiry-date ' + (expired ? 'is-red' : '') + '"><strong>' + esc(formatShort(asset.expiry)) + '</strong><small>' + (expired ? '已过期' : diff + '天') + '</small></span>' +
        '<span class="expiry-copy"><strong>' + esc(asset.title) + '</strong><small>' + esc(diff < 0 ? '需要更新或归档' : '建议近期处理') + '</small></span>' +
        icon('chevron-right', 13) +
      '</button>';
    }).join('');

    const birthdayItems = (window.FVLunar ? window.FVLunar.upcomingBirthdays(members, 30) : []).slice(0, 3);
    const birthdayRows = birthdayItems.map((item) => {
      const next = item.next;
      return '<button class="expiry-row" type="button" data-action="open-member" data-member-id="' + esc(item.member.id) + '">' +
        '<span class="expiry-date"><strong>' + esc(formatShort(next.date)) + '</strong><small>' + (next.daysLeft === 0 ? '今天' : next.daysLeft + ' 天') + '</small></span>' +
        '<span class="expiry-copy"><strong>' + esc(item.member.name) + ' 的生日</strong><small>' + esc(next.display) + ' · 当天 09:00 提醒</small></span>' +
        icon('chevron-right', 13) +
      '</button>';
    }).join('');

    const importantNotes = notes
      .filter((n) => n.important)
      .sort((a, b) => String(a.remind || '9').localeCompare(String(b.remind || '9')))
      .slice(0, 3);

    const noteAlertRows = importantNotes.map((note) => {
      const when = noteRemindText(note);
      const stats = noteTodoStats(note);
      return '<button class="note-alert" type="button" data-action="open-note" data-note-id="' + esc(note.id) + '">' +
        '<span class="note-alert-icon">' + icon('note', 15) + '</span>' +
        '<span class="note-alert-copy"><strong>' + esc(note.title) + '</strong><small>' +
          esc(notePreview(note) || '没有正文') +
        '</small></span>' +
        '<span class="note-alert-side">' +
          (when ? '<span class="note-alert-when">' + icon('bell', 10) + esc(when) + '</span>' : '') +
          (stats.open ? '<span class="note-alert-count">' + stats.open + ' 待办</span>' : '') +
        '</span>' +
      '</button>';
    }).join('');

    let cloudAlertRows = '';
    let cloudAlertCount = 0;
    if (cloudReady) {
      const birthdayAlerts = (window.FVLunar ? window.FVLunar.upcomingBirthdays(members, 30) : []).slice(0, 2);
      const expiryAlerts = assets
        .filter((a) => { const d = daysUntil(a.expiry); return d !== null && d <= 30; })
        .sort((a, b) => daysUntil(a.expiry) - daysUntil(b.expiry))
        .slice(0, 2);
      const importantRealNotes = notes
        .filter((n) => n.important)
        .sort((a, b) => String(b.updated).localeCompare(String(a.updated)))
        .slice(0, 2);
      cloudAlertCount = birthdayAlerts.length + expiryAlerts.length + importantRealNotes.length;
      cloudAlertRows =
        birthdayAlerts.map((item) => {
          const next = item.next;
          return '<button class="note-alert" type="button" data-action="open-member" data-member-id="' + esc(item.member.id) + '">' +
            '<span class="note-alert-icon">' + icon('heart', 15) + '</span>' +
            '<span class="note-alert-copy"><strong>' + esc(item.member.name) + ' 的生日</strong><small>' + esc(next.display) + ' · 当天 09:00 提醒</small></span>' +
            '<span class="note-alert-side"><span class="note-alert-when">' + icon('bell', 10) + (next.daysLeft === 0 ? '今天' : next.daysLeft + ' 天后') + '</span></span>' +
          '</button>';
        }).join('') +
        expiryAlerts.map((asset) => {
          const d = daysUntil(asset.expiry);
          return '<button class="note-alert" type="button" data-action="open-asset" data-asset-id="' + esc(asset.id) + '">' +
            '<span class="note-alert-icon">' + icon('clock', 15) + '</span>' +
            '<span class="note-alert-copy"><strong>' + esc(asset.title) + '</strong><small>' + (d < 0 ? '已过期 ' + Math.abs(d) + ' 天' : '还有 ' + d + ' 天到期') + ' · 到期前 30 天提醒</small></span>' +
            '<span class="note-alert-side"><span class="note-alert-when">' + icon('bell', 10) + esc(formatShort(asset.expiry)) + '</span></span>' +
          '</button>';
        }).join('') +
        importantRealNotes.map((note) =>
          '<button class="note-alert" type="button" data-action="open-note" data-note-id="' + esc(note.id) + '">' +
            '<span class="note-alert-icon">' + icon('note', 15) + '</span>' +
            '<span class="note-alert-copy"><strong>' + esc(note.title) + '</strong><small>' + esc(notePreview(note) || '没有正文') + '</small></span>' +
            '<span class="note-alert-side">' + (note.remind ? '<span class="note-alert-when">' + icon('bell', 10) + esc(noteRemindText(note)) + '</span>' : '') + '</span>' +
          '</button>'
        ).join('');
    }

    const alertSection = cloudReady
      ? (cloudAlertCount
        ? '<section class="section section-alerts">' +
            '<div class="section-head"><div class="section-title-wrap"><div class="section-eyebrow">UPCOMING</div><h2 class="section-title">近期提醒 <span class="section-count">' + cloudAlertCount + ' 项</span></h2></div><span class="section-sub">生日与有效期</span></div>' +
            '<div class="note-alert-list">' + cloudAlertRows + '</div>' +
          '</section>'
        : '')
      : (importantNotes.length
        ? '<section class="section section-alerts">' +
            '<div class="section-head">' +
              '<div class="section-title-wrap"><div class="section-eyebrow">IMPORTANT</div><h2 class="section-title">重要提醒 <span class="section-count">' + importantNotes.length + ' 条</span></h2></div>' +
              '<button class="link-more" type="button" data-view="notes">记事本 ' + icon('arrow-right', 13) + '</button>' +
            '</div>' +
            '<div class="note-alert-list">' + noteAlertRows + '</div>' +
          '</section>'
        : '');

    let growthFeature = '';
    if (cloudReady) {
      const homeGrowth = (typeof growthProfiles === 'function' ? growthProfiles() : [])[0];
      if (homeGrowth) {
        const yearText = homeGrowth.ageNumber ? '第 ' + homeGrowth.ageNumber + ' 年' : '正在长大';
        growthFeature = '<section class="section">' +
          '<div class="growth-feature growth-feature--real">' +
            '<div class="growth-feature-copy">' +
              '<div class="growth-feature-kicker">' + icon('sprout', 13) + ' GROWTH MOMENTS</div>' +
              '<h3>' + esc(homeGrowth.name) + '的成长册，<br>' + yearText + '，还在继续。</h3>' +
              '<p>' + esc(homeGrowth.intro) + '</p>' +
              '<div class="growth-feature-meta">' +
                '<span>' + icon('file-text', 12) + ' ' + homeGrowth.stats.records + ' 条成长记录</span>' +
                '<span>' + icon('image', 12) + ' ' + homeGrowth.stats.photos + ' 张照片</span>' +
                '<span>' + icon('video', 12) + ' ' + homeGrowth.stats.videos + ' 段视频</span>' +
              '</div>' +
              '<div class="growth-feature-actions">' +
                '<button class="btn btn-primary" type="button" data-view="growth">翻开成长册</button>' +
                '<button class="text-link" type="button" data-action="add-growth" data-owner="' + esc(homeGrowth.memberId) + '">' + icon('plus', 13) + ' 记一个片刻</button>' +
              '</div>' +
            '</div>' +
            '<div class="growth-feature-visual" style="--a:' + homeGrowth.member.soft + ';--c:' + homeGrowth.member.color + '" aria-hidden="true">' +
              '<span class="growth-feature-avatar">' + esc(homeGrowth.member.initial) + '</span>' +
              '<small>' + esc(homeGrowth.name) + '</small>' +
            '</div>' +
          '</div>' +
        '</section>';
      }
    }

    const accessRows = accessList.map((entry) =>
      '<button class="access-row" type="button" data-action="open-asset" data-asset-id="' + esc(entry.asset.id) + '">' +
        '<span class="access-dot" style="--cat-color:' + categoryFor(entry.asset.categoryId).color + ';--cat-soft:' + categoryFor(entry.asset.categoryId).soft + '">' + esc(categoryFor(entry.asset.categoryId).glyph) + '</span>' +
        '<span class="access-copy"><strong>' + esc(entry.asset.title) + '</strong><small>' + esc(categoryFor(entry.asset.categoryId).name) + (cloudReady ? ' · 最近归档' : ' · 最近查看') + '</small></span>' +
        '<span class="access-time" style="color:var(--faint);font-size:8px">' + esc(entry.time) + '</span>' +
      '</button>'
    ).join('');

    return '' +
      '<section class="hero">' +
        '<div class="hero-content">' +
          '<div class="hero-eyebrow">FAMILY ARCHIVE · ' + new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\//g, '.') + '</div>' +
          '<h1>一家人的资料，<br>找得到，才<em>安心</em>。</h1>' +
          '<p class="hero-copy">证件、成长影像与工作资料统一编目。照片和视频留在百度网盘，重要文件以加密包备份——按人、按类、按时效，一处就找到。</p>' +
          '<form class="hero-search" id="heroSearchForm" role="search">' +
            '<span>' + icon('search', 17) + '</span>' +
            '<input id="heroSearchInput" type="text" autocomplete="off" placeholder="搜证件、照片、工作资料，或试试「疫苗」" aria-label="搜索全家资料" />' +
            '<kbd>⌘ K</kbd>' +
            '<button class="hero-search-btn" type="submit" aria-label="开始搜索">' + icon('arrow-right', 17) + '</button>' +
          '</form>' +
          '<div class="hero-quick"><span>大家在找：</span>' +
            '<button type="button" data-action="quick-search" data-query="疫苗">疫苗</button>' +
            '<button type="button" data-action="quick-search" data-query="出生证明">出生证明</button>' +
            '<button type="button" data-action="quick-search" data-query="保单">保单</button>' +
            '<button type="button" data-action="quick-search" data-query="幼儿园">幼儿园</button>' +
          '</div>' +
          '<div class="hero-actions">' +
            '<button class="btn btn-cream" type="button" data-action="open-index">' + icon('spark-index', 16) + '一键索引</button>' +
            '<button class="btn btn-dark-outline" type="button" data-action="open-add">' + icon('plus', 16) + '添加资料</button>' +
          '</div>' +
        '</div>' +
        '<div class="hero-visual" aria-hidden="true">' +
          '<div class="hero-orbit"><i class="hero-orbit-dot d1"></i><i class="hero-orbit-dot d2"></i><i class="hero-orbit-dot d3"></i></div>' +
          '<div class="hero-hub">' +
            '<span class="avatar-group">' +
              members.slice(0, 3).map((m) => '<span class="avatar" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>').join('') +
            '</span>' +
            '<strong>' + total + '</strong><small>份资料 · 已编目</small>' +
          '</div>' +
          '<div class="float-card f1"><span class="float-icon">' + icon('image', 14) + '</span><div><strong>' + fileTotal + '</strong><small>个网盘文件</small></div></div>' +
          '<div class="float-card f2"><span class="float-icon">' + icon('lock', 14) + '</span><div><strong>' + DATA.storage.encryptedCount + '</strong><small>个加密包</small></div></div>' +
          '<div class="float-card f3"><span class="float-icon">' + icon('clock', 14) + '</span><div><strong>' + reminderCount() + '</strong><small>项待处理</small></div></div>' +
        '</div>' +
      '</section>' +

      '<div class="home-layout">' +
        '<div class="home-main">' +
          alertSection +
          '<section class="section">' +
            '<div class="section-head">' +
              '<div class="section-title-wrap"><div class="section-eyebrow">QUICK ACCESS</div><h2 class="section-title">按分类，直接找 <span class="section-count">' + categories.length + ' 类</span></h2></div>' +
              '<button class="link-more" type="button" data-view="library">全部资料 ' + icon('arrow-right', 13) + '</button>' +
            '</div>' +
            '<div class="cat-grid">' + catTiles + '</div>' +
          '</section>' +

          '<section class="section">' +
            '<div class="section-head">' +
              '<div class="section-title-wrap"><div class="section-eyebrow">RECENTLY ARCHIVED</div><h2 class="section-title">最近归档 <span class="section-count">' + lastWeek + ' 份 / 近 7 天</span></h2></div>' +
              '<button class="link-more" type="button" data-view="library">查看全部 ' + icon('arrow-right', 13) + '</button>' +
            '</div>' +
            (recent.length
              ? '<div class="recent-grid">' + recent.map(assetCardHTML).join('') + '</div>'
              : '<div class="recent-empty">' +
                  '<span>' + icon('archive', 22) + '</span>' +
                  '<strong>还没有归档资料</strong>' +
                  '<p>点「添加资料」，把第一份资料放回家里的位置。</p>' +
                  '<button class="btn btn-primary" type="button" data-action="open-add">' + icon('plus', 15) + '添加资料</button>' +
                '</div>') +
          '</section>' +

          growthFeature +
        '</div>' +

        '<aside class="home-rail" aria-label="家庭概览">' +
          '<div class="rail-card">' +
            '<div class="rail-head"><div class="rail-title">' + icon('cloud', 15) + ' 存储空间</div><span class="rail-sub">Supabase · 1 GB</span></div>' +
            '<div class="storage-ring-wrap">' +
              '<div class="storage-ring" style="' + ringStyle + '"><div class="storage-ring-inner"><strong>' + storageUsedPct + '%</strong><small>已使用</small></div></div>' +
              '<div class="storage-copy"><strong>' + DATA.storage.usedMb + ' MB / ' + storageTotalLabel + '</strong><p>' + DATA.storage.encryptedCount + ' 个加密包' + (plainFileCount ? ' · ' + plainFileCount + ' 个普通文件' : '') + '已备份，原始网盘链接不受影响。</p>' +
                '<div class="storage-legend"><span><i style="--dot-c:#24483a"></i>已用</span><span><i style="--dot-c:#e8e1d4"></i>可用</span></div>' +
              '</div>' +
            '</div>' +
            '<div class="storage-foot"><small>剩余 ' + storageRemaining + ' MB · 单个文件上限 100 MB</small><button class="text-link" type="button" data-view="family">管理空间 ' + icon('arrow-right', 12) + '</button></div>' +
          '</div>' +

          '<div class="rail-card">' +
            '<div class="rail-head"><div class="rail-title">' + icon('clock', 15) + ' 近期到期</div><button class="link-more" type="button" data-action="view-reminders">全部</button></div>' +
            '<div class="expiry-list">' + (expiryRows || '<div class="rail-empty">暂无近期到期</div>') + '</div>' +
          '</div>' +

          (birthdayRows
            ? '<div class="rail-card">' +
                '<div class="rail-head"><div class="rail-title">' + icon('heart', 15) + ' 近期生日</div><span class="rail-sub">提前 1 周 / 1 天 / 当天</span></div>' +
                '<div class="expiry-list">' + birthdayRows + '</div>' +
              '</div>'
            : '') +

          '<div class="rail-card rail-card--recent">' +
            '<div class="rail-head"><div class="rail-title">' + icon('eye', 15) + (cloudReady ? ' 最近归档' : ' 最近访问') + '</div><span class="rail-sub">' + (cloudReady ? '按更新时间' : '今天') + '</span></div>' +
            '<div class="recent-access">' + (accessRows || '<div class="rail-empty">还没有资料</div>') + '</div>' +
          '</div>' +

          '<div class="rail-card rail-card--family">' +
            '<div class="rail-family"><div class="avatar-group">' +
              members.slice(0, 5).map((m) => '<span class="avatar avatar-sm" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>').join('') +
            '</div><div class="rail-family-meta"><strong>' + esc(familyName) + '</strong>' + householdMembers().length + ' 位家人共同维护</div>' +
            (canManage
              ? '<button class="icon-btn" type="button" style="width:29px;height:29px;border-radius:9px" data-action="add-member" aria-label="添加成员">' + icon('plus', 14) + '</button>'
              : (cloudReady ? '' : '<button class="icon-btn" type="button" style="width:29px;height:29px;border-radius:9px" data-action="invite" aria-label="邀请成员">' + icon('plus', 14) + '</button>')) +
            '</div>' +
          '</div>' +
        '</aside>' +
      '</div>';
  }

  /* ---------- Asset cards ---------- */

  function assetCardHTML(asset, index) {
    const cat = categoryFor(asset.categoryId);
    const owner = memberFor(asset.ownerId);
    const type = TYPE[asset.type] || TYPE.document;
    const st = statusFor(asset);
    const isPhoto = !!asset.thumb;
    const mediaClass = isPhoto ? 'has-photo' : '';
    const style = '--cat-color:' + cat.color + ';--cat-soft:' + cat.soft;
    let media = '';
    if (isPhoto) {
      media = '<span class="media-fallback">' + esc(cat.glyph) + '</span>' +
        '<img src="' + esc(asset.thumb) + '" alt="" loading="lazy" onerror="this.remove()">';
    } else {
      media = '<div class="asset-cover type-' + esc(asset.type || 'document') + (asset.encrypted ? ' is-locked' : '') + '">' +
        '<span class="asset-cover-wash">' + esc(cat.glyph) + '</span>' +
        '<span class="asset-file">' +
          '<span class="asset-file-icon">' + icon(type.icon, 22) + '</span>' +
          '<span class="asset-file-format">' + esc(asset.format || 'FILE') + '</span>' +
        '</span>' +
      '</div>';
    }
    const footerText = isPhoto
      ? (asset.type === 'video' ? '视频 · ' + esc(asset.size) : esc(asset.size))
      : esc(asset.format || 'FILE') + ' · ' + esc(asset.size || '—');

    return '<article class="asset-card" role="button" tabindex="0" aria-label="查看 ' + esc(asset.title) + '" data-action="open-asset" data-asset-id="' + esc(asset.id) + '" style="' + style + ';--i:' + (index || 0) + '">' +
      '<div class="asset-media ' + mediaClass + '">' +
        media +
        '<span class="asset-type-chip ' + (isPhoto ? '' : 'type-doc') + '">' + icon(type.icon, 12) + esc(type.label) + '</span>' +
        (asset.encrypted ? '<span class="asset-lock-chip">' + icon('lock', 10) + '加密</span>' : '') +
        '<div class="asset-media-footer ' + (isPhoto ? '' : 'is-doc') + '"><span>' + esc(cat.name) + '</span><span class="file-meta">' + footerText + '</span></div>' +
      '</div>' +
      '<div class="asset-body">' +
        '<div class="asset-kicker"><span class="cat-dot" style="background:' + cat.color + '"></span><span>' + esc(cat.name) + '</span><span class="dot"></span><span>' + (asset.space === 'work' ? '工作' : '生活') + '</span></div>' +
        '<h3 class="asset-title">' + esc(asset.title) + '</h3>' +
        '<div class="asset-tags">' + asset.tags.slice(0, 2).map((t) => '<span class="asset-tag">' + esc(t) + '</span>').join('') + '</div>' +
        '<div class="asset-foot">' +
          '<span class="asset-owner"><span class="avatar" style="--a:' + owner.soft + ';--c:' + owner.color + '">' + esc(owner.initial) + '</span><span>' + esc(owner.name) + '</span></span>' +
          statusChip(asset) +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function assetRowHTML(asset) {
    const cat = categoryFor(asset.categoryId);
    const owner = memberFor(asset.ownerId);
    const type = TYPE[asset.type] || TYPE.document;
    const thumb = asset.thumb
      ? '<img src="' + esc(asset.thumb) + '" alt="" loading="lazy" onerror="this.remove()">'
      : esc(cat.glyph);
    return '<article class="asset-row" role="button" tabindex="0" data-action="open-asset" data-asset-id="' + esc(asset.id) + '" style="--cat-color:' + cat.color + ';--cat-soft:' + cat.soft + '">' +
      '<span class="asset-row-thumb">' + thumb + (asset.encrypted ? '<span class="thumb-lock">' + icon('lock', 9) + '</span>' : '') + '</span>' +
      '<span class="asset-row-main"><span class="asset-row-title">' + esc(asset.title) + '</span><span class="asset-row-sub"><span>' + esc(type.label) + '</span><span class="dot"></span><span>' + esc(cat.name) + '</span><span class="dot"></span><span>' + esc(formatRelative(asset.createdAt)) + '</span></span></span>' +
      '<span class="asset-row-tags">' + asset.tags.slice(0, 2).map((t) => '<span class="asset-tag">' + esc(t) + '</span>').join('') + '</span>' +
      '<span class="asset-row-owner"><span class="avatar" style="--a:' + owner.soft + ';--c:' + owner.color + '">' + esc(owner.initial) + '</span><span>' + esc(owner.name) + '</span></span>' +
      '<span class="asset-row-status">' + statusChip(asset) + '</span>' +
      icon('chevron-right', 14) +
    '</article>';
  }

  /* ---------- Library ---------- */

  function activeFilterCount() {
    const l = state.library;
    return (l.query ? 1 : 0) + (l.member !== 'all' ? 1 : 0) + (l.category !== 'all' ? 1 : 0) + (l.status !== 'all' ? 1 : 0);
  }

  function filteredAssets() {
    const l = state.library;
    const query = l.query.trim().toLowerCase();
    const list = assets.filter((asset) => {
      if (l.scope !== 'all' && asset.space !== l.scope) return false;
      if (l.member !== 'all' && asset.ownerId !== l.member) return false;
      if (l.category !== 'all' && asset.categoryId !== l.category) return false;
      if (l.status !== 'all') {
        const key = statusFor(asset).key;
        if (l.status === 'reminder') {
          if (key !== 'warning' && key !== 'expired') return false;
        } else if (key !== l.status) {
          return false;
        }
      }
      if (query) {
        const cat = categoryFor(asset.categoryId);
        const owner = memberFor(asset.ownerId);
        const haystack = [asset.title, asset.description, asset.format, cat.name, owner.name, asset.tags.join(' '), TYPE[asset.type].label, SPACE[asset.space]]
          .join(' ').toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
    const sort = state.library.sort || 'recent';
    if (sort === 'name') return list.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN'));
    if (sort === 'expiry') return list.sort((a, b) => String(a.expiry || '9999-12-31').localeCompare(String(b.expiry || '9999-12-31')));
    if (sort === 'size') return list.sort((a, b) => (Number(b.sizeBytes) || 0) - (Number(a.sizeBytes) || 0));
    return list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  function renderLibrary() {
    const l = state.library;
    const allCount = assets.length;
    if (!l.modeTouched && allCount > 24) l.mode = 'list';
    const lifeCount = assets.filter((a) => a.space === 'life').length;
    const workCount = assets.filter((a) => a.space === 'work').length;
    const isFiltered = activeFilterCount() > 0;

    return '' +
      '<div class="page-head">' +
        '<div class="page-title-block">' +
          '<div class="page-eyebrow">LIBRARY · INDEXED ARCHIVE</div>' +
          '<h1 class="page-title">资料库 <em>/</em> 一处检索</h1>' +
          '<p class="page-sub">按成员、分类和有效期管理。网盘资料保留原链接，重要文件以加密包备份，搜索会同时匹配名称、标签和备注。</p>' +
        '</div>' +
        '<div class="page-actions">' +
          '<button class="btn btn-outline" type="button" data-action="open-index">' + icon('spark-index', 15) + '一键索引</button>' +
          '<button class="btn btn-primary" type="button" data-action="open-add">' + icon('plus', 16) + '添加资料</button>' +
        '</div>' +
      '</div>' +
      '<div class="library-shell">' +
        '<div class="library-toolbar">' +
          '<div class="library-toolbar-top">' +
            '<div class="library-search">' + icon('search', 16) +
              '<input id="librarySearch" type="text" autocomplete="off" placeholder="搜索资料名称、标签、成员或备注…" value="' + esc(l.query) + '" aria-label="搜索资料库" />' +
              '<button class="search-clear" id="librarySearchClear" type="button" data-action="clear-library-search" aria-label="清除搜索"' + (l.query ? '' : ' hidden') + '>' + icon('close', 12) + '</button>' +
            '</div>' +
            '<div class="view-switch" role="group" aria-label="视图切换">' +
              '<button type="button" class="' + (l.mode === 'grid' ? 'is-active' : '') + '" data-action="set-library-mode" data-mode="grid" aria-label="网格视图">' + icon('grid', 14) + '</button>' +
              '<button type="button" class="' + (l.mode === 'list' ? 'is-active' : '') + '" data-action="set-library-mode" data-mode="list" aria-label="列表视图">' + icon('list', 14) + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="library-filters">' +
            '<div class="filter-field filter-field--scope">' +
              '<span class="filter-label">空间</span>' +
              '<div class="scope-tabs" role="tablist" aria-label="空间筛选">' +
                '<button type="button" class="scope-tab ' + (l.scope === 'all' ? 'is-active' : '') + '" data-action="set-library-scope" data-scope="all">全部<span class="scope-count">' + allCount + '</span></button>' +
                '<button type="button" class="scope-tab ' + (l.scope === 'life' ? 'is-active' : '') + '" data-action="set-library-scope" data-scope="life">生活<span class="scope-count">' + lifeCount + '</span></button>' +
                '<button type="button" class="scope-tab ' + (l.scope === 'work' ? 'is-active' : '') + '" data-action="set-library-scope" data-scope="work">工作<span class="scope-count">' + workCount + '</span></button>' +
              '</div>' +
            '</div>' +
            '<div class="filter-controls">' +
              '<label class="filter-field"><span class="filter-label">归属人</span>' +
                '<select class="select-control" data-filter="member" aria-label="按归属人筛选">' +
                  '<option value="all"' + (l.member === 'all' ? ' selected' : '') + '>全部成员</option>' +
                  householdMembers().map((m) => '<option value="' + esc(m.id) + '"' + (l.member === m.id ? ' selected' : '') + '>' + esc(m.name) + ' · ' + esc(m.relation) + '</option>').join('') +
                '</select>' +
              '</label>' +
              '<label class="filter-field"><span class="filter-label">分类</span>' +
                '<select class="select-control" data-filter="category" aria-label="按分类筛选">' +
                  '<option value="all"' + (l.category === 'all' ? ' selected' : '') + '>全部分类</option>' +
                  categories.map((c) => '<option value="' + esc(c.id) + '"' + (l.category === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') +
                '</select>' +
              '</label>' +
              '<label class="filter-field"><span class="filter-label">有效期</span>' +
                '<select class="select-control" data-filter="status" aria-label="按有效期筛选">' +
                  '<option value="all"' + (l.status === 'all' ? ' selected' : '') + '>全部状态</option>' +
                  '<option value="reminder"' + (l.status === 'reminder' ? ' selected' : '') + '>到期提醒</option>' +
                  '<option value="valid"' + (l.status === 'valid' ? ' selected' : '') + '>有效期正常</option>' +
                  '<option value="warning"' + (l.status === 'warning' ? ' selected' : '') + '>临期</option>' +
                  '<option value="expired"' + (l.status === 'expired' ? ' selected' : '') + '>已过期</option>' +
                  '<option value="permanent"' + (l.status === 'permanent' ? ' selected' : '') + '>长期有效</option>' +
                '</select>' +
              '</label>' +
              '<label class="filter-field"><span class="filter-label">排序</span>' +
                '<select class="select-control" data-filter="sort" aria-label="排序方式">' +
                  '<option value="recent"' + (l.sort === 'recent' ? ' selected' : '') + '>最近归档</option>' +
                  '<option value="name"' + (l.sort === 'name' ? ' selected' : '') + '>名称</option>' +
                  '<option value="expiry"' + (l.sort === 'expiry' ? ' selected' : '') + '>到期时间</option>' +
                  '<option value="size"' + (l.sort === 'size' ? ' selected' : '') + '>文件大小</option>' +
                '</select>' +
              '</label>' +
              (isFiltered ? '<button class="filter-reset" type="button" data-action="reset-filters">' + icon('close', 12) + '清除筛选</button>' : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="library-content"><div id="libraryResults">' + libraryResultsHTML() + '</div></div>' +
      '</div>';
  }

  function activeFilterChipsHTML() {
    const l = state.library;
    const chips = [];
    if (l.query) chips.push(['query', '搜索：' + l.query]);
    if (l.member !== 'all') chips.push(['member', memberFor(l.member).name]);
    if (l.category !== 'all') chips.push(['category', categoryFor(l.category).name]);
    if (l.status !== 'all') {
      const labels = { reminder: '到期提醒', valid: '有效期正常', warning: '临期', expired: '已过期', permanent: '长期有效' };
      chips.push(['status', labels[l.status] || l.status]);
    }
    return chips.map((c) =>
      '<span class="filter-chip">' + esc(c[1]) + '<button type="button" data-action="clear-filter" data-filter="' + esc(c[0]) + '" aria-label="移除筛选">' + icon('close', 10) + '</button></span>'
    ).join('');
  }

  function libraryResultsHTML() {
    const results = filteredAssets();
    const l = state.library;
    const limit = Math.max(24, Number(l.limit) || 24);
    const visible = results.slice(0, limit);
    const chips = activeFilterChipsHTML();
    const sortLabel = { recent: '按最近归档', name: '按名称', expiry: '按到期时间', size: '按文件大小' }[l.sort] || '按最近归档';
    const body = results.length
      ? (l.mode === 'list'
        ? '<div class="library-list">' + visible.map(assetRowHTML).join('') + '</div>'
        : '<div class="library-grid">' + visible.map((a, i) => assetCardHTML(a, i)).join('') + '</div>')
      : '<div class="empty-state">' +
          '<span class="empty-icon">' + icon('search', 23) + '</span>' +
          '<h3>没有找到符合条件的资料</h3>' +
          '<p>试试更换成员、分类或关键字。也可以直接添加一份新资料。</p>' +
          '<div style="display:flex;gap:7px;margin-top:14px"><button class="btn btn-sm btn-outline" type="button" data-action="reset-filters">清除筛选</button><button class="btn btn-sm btn-primary" type="button" data-action="open-add">添加资料</button></div>' +
        '</div>';

    return '<div class="library-summary">' +
      '<div class="library-summary-copy"><span>共找到 <strong>' + results.length + '</strong> 份资料' +
        (results.length > visible.length ? ' · 已显示 ' + visible.length : '') + '</span>' +
        (chips ? '<span class="active-filters">' + chips + '</span>' : '') +
      '</div>' +
      '<span class="library-sort">' + icon('sort-desc', 12) + ' ' + sortLabel + '</span>' +
    '</div>' + body +
      (results.length
        ? (results.length > visible.length
          ? '<div class="library-more-hint"><button class="btn btn-outline btn-sm" type="button" data-action="library-more">' + icon('chevron-down', 12) + ' 加载更多（还有 ' + (results.length - visible.length) + ' 份）</button></div>'
          : '<div class="library-more-hint">' + icon('check-circle', 12) + ' 已显示全部 ' + results.length + ' 份资料 · 网盘文件不占用本地空间</div>')
        : '');
  }

  function updateLibraryResults() {
    const host = $('#libraryResults');
    if (!host) return;
    host.innerHTML = libraryResultsHTML();
    window.hydrateIcons(host);
    const clear = $('#librarySearchClear');
    if (clear) clear.hidden = !state.library.query;
    const resetBtn = $('[data-action="reset-filters"]');
    const filters = $('.filter-controls');
    if (filters && activeFilterCount() > 0 && !filters.querySelector('[data-action="reset-filters"]')) {
      filters.insertAdjacentHTML('beforeend', '<button class="filter-reset" type="button" data-action="reset-filters">' + icon('close', 12) + '清除筛选</button>');
    }
    if (filters && activeFilterCount() === 0) {
      const btn = filters.querySelector('[data-action="reset-filters"]');
      if (btn) btn.remove();
    }
  }

  function resetLibraryFilters() {
    state.library.query = '';
    state.library.member = 'all';
    state.library.category = 'all';
    state.library.status = 'all';
    state.library.scope = 'all';
    state.library.sort = 'recent';
    state.library.limit = 24;
    if (state.view === 'library') render();
  }

  /* ---------- Growth ---------- */

  function memberAgeInfo(member) {
    if (!member || !member.birthday) return null;
    const parts = String(member.birthday).split('-').map(Number);
    if (parts.length !== 3) return null;
    let birth = { year: parts[0], month: parts[1], day: parts[2] };
    if (member.birthdayCalendar === 'lunar' && window.FVLunar && window.FVLunar.available()) {
      const iso = window.FVLunar.lunarToSolar(birth.year, birth.month, birth.day, member.birthdayIsLeap);
      if (iso) {
        const solar = iso.split('-').map(Number);
        birth = { year: solar[0], month: solar[1], day: solar[2] };
      }
    }
    const now = new Date();
    let years = now.getFullYear() - birth.year;
    let months = now.getMonth() + 1 - birth.month;
    if (now.getDate() < birth.day) months -= 1;
    if (months < 0) { years -= 1; months += 12; }
    if (years < 0) return null;
    return {
      years: years,
      months: months,
      text: years + ' 岁' + (years < 12 && months > 0 ? ' ' + months + ' 个月' : '')
    };
  }

  function constellationFor(month, day) {
    const d = month * 100 + day;
    if (d >= 120 && d <= 218) return '水瓶座';
    if (d >= 219 && d <= 320) return '双鱼座';
    if (d >= 321 && d <= 419) return '白羊座';
    if (d >= 420 && d <= 520) return '金牛座';
    if (d >= 521 && d <= 621) return '双子座';
    if (d >= 622 && d <= 722) return '巨蟹座';
    if (d >= 723 && d <= 822) return '狮子座';
    if (d >= 823 && d <= 922) return '处女座';
    if (d >= 923 && d <= 1023) return '天秤座';
    if (d >= 1024 && d <= 1122) return '天蝎座';
    if (d >= 1123 && d <= 1221) return '射手座';
    return '摩羯座';
  }

  function growthBirthInfo(member) {
    if (!member || !member.birthday) return null;
    const parts = String(member.birthday).split('-').map(Number);
    if (parts.length !== 3 || !parts[0]) return null;
    let birth = { year: parts[0], month: parts[1], day: parts[2] };
    if (member.birthdayCalendar === 'lunar' && window.FVLunar && window.FVLunar.available()) {
      const iso = window.FVLunar.lunarToSolar(birth.year, birth.month, birth.day, member.birthdayIsLeap);
      if (iso) {
        const solar = iso.split('-').map(Number);
        birth = { year: solar[0], month: solar[1], day: solar[2] };
      }
    }
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const born = new Date(birth.year, birth.month - 1, birth.day);
    const days = Math.max(0, Math.floor((today.getTime() - born.getTime()) / 86400000));

    // 精确到「几年几个月零几天」
    let years = today.getFullYear() - birth.year;
    let months = today.getMonth() + 1 - birth.month;
    let dayPart = today.getDate() - birth.day;
    if (dayPart < 0) {
      months -= 1;
      dayPart += new Date(today.getFullYear(), today.getMonth(), 0).getDate();
    }
    if (months < 0) {
      years -= 1;
      months += 12;
    }
    const ageParts = [];
    if (years > 0) ageParts.push(years + ' 岁');
    if (months > 0) ageParts.push(months + ' 个月');
    let ageText = ageParts.join(' ');
    if (dayPart > 0 || !ageText) {
      ageText = ageText ? ageText + '零 ' + dayPart + ' 天' : dayPart + ' 天';
    }

    let zodiac = '';
    try {
      const lib = window.solarLunar && (window.solarLunar.default || window.solarLunar);
      const lunar = lib && lib.solar2lunar(birth.year, birth.month, birth.day);
      zodiac = (lunar && lunar.animal) || '';
    } catch (err) { /* noop */ }
    const next = window.FVLunar ? window.FVLunar.nextBirthday(member) : null;
    return {
      days: days,
      ageText: ageText,
      constellation: constellationFor(birth.month, birth.day),
      zodiac: zodiac,
      lunarText: memberBirthdayText(member),
      nextDays: next ? next.daysLeft : null,
      nextText: next ? next.display : ''
    };
  }

  /* ---------- 疫苗与儿保（依据国家免疫规划及广东省现行方案推算，仅作家庭提醒） ---------- */

  // 免疫规划程序按国家现行程序（2021 年版及 2025 年百白破调整：2/4/6/18 月龄 + 6 岁）；
  // 水痘为非免疫规划疫苗，广东常规建议 12 月龄、4 岁各 1 剂。
  const VACCINE_PLAN = [
    { title: '乙肝疫苗', doses: [{ n: 1, m: 0 }, { n: 2, m: 1 }, { n: 3, m: 6 }] },
    { title: '卡介苗', doses: [{ n: 1, m: 0 }] },
    { title: '脊灰疫苗', doses: [{ n: 1, m: 2 }, { n: 2, m: 3 }, { n: 3, m: 4 }, { n: 4, m: 48, note: '4 岁加强（口服）' }] },
    { title: '百白破疫苗', doses: [{ n: 1, m: 2 }, { n: 2, m: 4 }, { n: 3, m: 6 }, { n: 4, m: 18 }, { n: 5, m: 72, note: '6 岁加强' }] },
    { title: '麻腮风疫苗', doses: [{ n: 1, m: 8 }, { n: 2, m: 18 }] },
    { title: '乙脑减毒疫苗', doses: [{ n: 1, m: 8 }, { n: 2, m: 24 }] },
    { title: 'A群流脑疫苗', doses: [{ n: 1, m: 6 }, { n: 2, m: 9 }] },
    { title: 'A+C群流脑疫苗', doses: [{ n: 1, m: 36 }, { n: 2, m: 72 }] },
    { title: '甲肝减毒疫苗', doses: [{ n: 1, m: 18 }] },
    { title: '水痘疫苗', optional: true, doses: [{ n: 1, m: 12 }, { n: 2, m: 48, note: '广东省建议 4 岁第 2 剂（自费）' }] }
  ];

  // 0–6 岁儿童健康管理（儿保）时间表，依据《国家基本公共卫生服务规范（第三版）》。
  const CHECKUP_PLAN = [
    { m: 1, label: '满月体检' },
    { m: 3, label: '3 月龄体检' },
    { m: 6, label: '6 月龄体检', items: '血常规 · 眼保健' },
    { m: 8, label: '8 月龄体检' },
    { m: 12, label: '12 月龄体检', items: '视力筛查' },
    { m: 18, label: '18 月龄体检', items: '血常规 · 视力筛查 · 孤独症初筛' },
    { m: 24, label: '2 岁体检', items: '视力筛查 · 孤独症初筛' },
    { m: 30, label: '2 岁半体检', items: '血常规 · 视力筛查 · 孤独症初筛' },
    { m: 36, label: '3 岁体检', items: '视力筛查' },
    { m: 48, label: '4 岁体检', items: '视力筛查' },
    { m: 60, label: '5 岁体检', items: '视力筛查' },
    { m: 72, label: '6 岁体检', items: '视力筛查' }
  ];

  // 接种证上的疫苗名称会带厂家工艺（如「脊灰灭活疫苗(Sabin株)」），
  // 推算剂次时按疫苗类别归一化，显示仍保留官方全名。
  function vaccineKey(title) {
    const text = String(title || '').replace(/\s+/g, '');
    if (/乙肝/.test(text)) return '乙肝疫苗';
    if (/卡介苗/.test(text)) return '卡介苗';
    if (/脊灰/.test(text)) return '脊灰疫苗';
    if (/百白破/.test(text)) return '百白破疫苗';
    if (/麻腮风/.test(text)) return '麻腮风疫苗';
    if (/乙脑/.test(text)) return '乙脑减毒疫苗';
    if (/流脑/.test(text)) return /A\+C|A群C群|AC群/.test(text) ? 'A+C群流脑疫苗' : 'A群流脑疫苗';
    if (/甲肝/.test(text)) return '甲肝减毒疫苗';
    if (/水痘/.test(text)) return '水痘疫苗';
    if (/EV71/i.test(text)) return 'EV71疫苗';
    if (/肺炎/.test(text)) return '13价肺炎疫苗';
    if (/Hib/i.test(text)) return 'Hib疫苗';
    if (/流感/.test(text)) return '流感疫苗';
    return text;
  }

  function solarBirthDate(member) {
    if (!member || !member.birthday) return null;
    const parts = String(member.birthday).split('-').map(Number);
    if (parts.length !== 3 || !parts[0]) return null;
    let y = parts[0];
    let m = parts[1];
    let d = parts[2];
    if (member.birthdayCalendar === 'lunar' && window.FVLunar && window.FVLunar.available()) {
      const iso = window.FVLunar.lunarToSolar(y, m, d, member.birthdayIsLeap);
      if (iso) {
        const solar = iso.split('-').map(Number);
        y = solar[0]; m = solar[1]; d = solar[2];
      }
    }
    return new Date(y, m - 1, d);
  }

  function isoFromDate(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '-' + month + '-' + day;
  }

  function healthRelative(iso) {
    const diff = daysUntil(iso);
    if (diff === null) return '';
    if (diff === 0) return '今天';
    if (diff > 0) return '还有 ' + diff + ' 天';
    return '已过 ' + Math.abs(diff) + ' 天';
  }

  function computeHealthPlan(member, records) {
    const birth = solarBirthDate(member);
    if (!birth) return null;
    const list = records || [];
    const dismissed = new Set(
      healthDismissals
        .filter(function (d) { return d.memberId === member.id; })
        .map(function (d) { return d.kind + ':' + d.title + '#' + (d.dose || 1); })
    );
    const vaccineByKey = {};
    const checkupByTitle = {};
    list.forEach(function (r) {
      if (!r || !r.title) return;
      if (r.kind === 'checkup') {
        checkupByTitle[r.title] = r;
      } else {
        vaccineByKey[vaccineKey(r.title) + '#' + (r.dose || 1)] = r;
      }
    });

    const shots = [];
    VACCINE_PLAN.forEach(function (group) {
      group.doses.forEach(function (dose) {
        const record = vaccineByKey[group.title + '#' + dose.n] || null;
        shots.push({
          title: group.title,
          dose: dose.n,
          optional: !!group.optional,
          note: dose.note || '',
          dueOn: isoFromDate(addMonthsClamped(birth, dose.m)),
          record: record
        });
      });
    });

    // 流感按流行季（10 月—次年 3 月）每年接种。
    const now = new Date();
    const month = now.getMonth() + 1;
    const seasonYear = month >= 10 ? now.getFullYear() : (month <= 3 ? now.getFullYear() - 1 : now.getFullYear());
    const seasonStart = isoFromDate(new Date(seasonYear, 9, 1));
    const fluRecord = list.find(function (r) {
      return r.kind === 'vaccine' && r.title === '流感疫苗' && r.givenOn >= seasonStart;
    }) || null;
    shots.push({
      title: '流感疫苗',
      dose: null,
      optional: true,
      note: '每年流感季接种；6 月龄–8 岁首次接种需 2 剂，间隔 4 周（自费）',
      dueOn: seasonStart,
      record: fluRecord
    });

    const pendingShots = shots
      .filter(function (s) {
        return !s.record && !dismissed.has('vaccine:' + s.title + '#' + (s.dose || 1));
      })
      .sort(function (a, b) { return a.dueOn.localeCompare(b.dueOn); });

    const checkups = CHECKUP_PLAN.map(function (item) {
      const record = checkupByTitle[item.label] || null;
      return {
        title: item.label,
        items: item.items || '',
        dueOn: isoFromDate(addMonthsClamped(birth, item.m)),
        record: record
      };
    });

    const pendingCheckups = checkups
      .filter(function (c) {
        return !c.record && !dismissed.has('checkup:' + c.title + '#1');
      })
      .sort(function (a, b) { return a.dueOn.localeCompare(b.dueOn); });

    return {
      shots: shots,
      pendingShots: pendingShots,
      checkups: checkups,
      pendingCheckups: pendingCheckups,
      nextRequiredShot: pendingShots.find(function (s) { return !s.optional; }) || null,
      nextOptionalShot: pendingShots.find(function (s) { return s.optional; }) || null,
      // 取最近一条未记录的体检；已到期但没做的会直接排在最前面。
      nextCheckup: pendingCheckups[0] || null,
      recorded: list.slice().sort(function (a, b) { return String(b.givenOn).localeCompare(String(a.givenOn)); })
    };
  }

  function pendingShotHTML(shot, memberId) {
    const diff = daysUntil(shot.dueOn);
    const stateKey = diff < 0 ? 'late' : diff === 0 ? 'today' : 'plan';
    return '<li class="health-item is-' + stateKey + '">' +
      '<span class="health-item-main">' +
        '<strong>' + esc(shot.title) + (shot.dose ? ' <small>第 ' + shot.dose + ' 剂</small>' : '') +
          (shot.optional ? ' <span class="health-chip is-soft">自费</span>' : '') + '</strong>' +
        (shot.note ? '<span class="health-item-note">' + esc(shot.note) + '</span>' : '') +
      '</span>' +
      '<span class="health-item-meta"><strong>' + esc(formatDate(shot.dueOn)) + '</strong><small>' + esc(shot.title === '流感疫苗' && diff < 0 ? '本季可接种' : healthRelative(shot.dueOn)) + '</small></span>' +
      '<button class="health-check" type="button" data-action="health-choice" data-kind="vaccine" data-title="' + esc(shot.title) + '" data-dose="' + (shot.dose || '') + '" data-owner="' + esc(memberId) + '" data-date="' + esc(shot.dueOn) + '">选择</button>' +
    '</li>';
  }

  function checkupRowHTML(item, memberId) {
    const isRecord = !!item.record;
    const diff = daysUntil(item.dueOn);
    const stateKey = isRecord ? 'done' : diff < 0 ? 'late' : diff === 0 ? 'today' : 'plan';
    return '<li class="health-item is-' + stateKey + '">' +
      '<span class="health-item-main"><strong>' + esc(item.title) + '</strong>' +
        (item.items ? '<span class="health-item-note">' + esc(item.items) + '</span>' : '') +
      '</span>' +
      '<span class="health-item-meta"><strong>' + esc(formatDate(isRecord ? item.record.givenOn : item.dueOn)) + '</strong><small>' + (isRecord ? '已记录' : healthRelative(item.dueOn)) + '</small></span>' +
      (isRecord
        ? '<button class="health-check is-done" type="button" data-action="health-edit" data-id="' + esc(item.record.id) + '">查看</button>'
        : '<button class="health-check" type="button" data-action="health-choice" data-kind="checkup" data-title="' + esc(item.title) + '" data-owner="' + esc(memberId) + '" data-date="' + esc(item.dueOn) + '">选择</button>') +
    '</li>';
  }

  function medicalRowHTML(record) {
    const meta = [record.hospital, record.doctor].filter(Boolean).join(' · ');
    return '<button class="health-archive-row" type="button" data-action="medical-edit" data-id="' + esc(record.id) + '">' +
      '<span class="health-archive-date">' + esc(formatDate(record.visitedOn)) + '</span>' +
      '<span class="health-archive-main"><strong>' + esc(record.title) + '</strong>' + (meta ? '<small>' + esc(meta) + '</small>' : '') + '</span>' +
      '<span class="health-archive-kind">病例</span>' +
    '</button>';
  }

  function archiveRowHTML(record) {
    const label = record.title + (record.dose ? ' 第 ' + record.dose + ' 剂' : '');
    return '<button class="health-archive-row" type="button" data-action="health-edit" data-id="' + esc(record.id) + '">' +
      '<span class="health-archive-date">' + esc(formatDate(record.givenOn)) + '</span>' +
      '<span class="health-archive-main"><strong>' + esc(label) + '</strong>' + (record.note ? '<small>' + esc(record.note) + '</small>' : '') + '</span>' +
      '<span class="health-archive-kind">' + (record.kind === 'checkup' ? '体检' : '疫苗') + '</span>' +
    '</button>';
  }

  function healthHighlight(label, title, sub, accent) {
    return '<div class="health-highlight' + (accent ? ' is-accent' : '') + '">' +
      '<small>' + esc(label) + '</small>' +
      '<strong>' + esc(title || '暂无') + '</strong>' +
      '<span>' + esc(sub || '') + '</span>' +
    '</div>';
  }

  function renderHealthSection(child, member) {
    // 没有真实孩子资料时不展示疫苗推算，避免整页显示成“到期未接种”。
    if (child.demo) return '';
    const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
    const records = healthEvents.filter(function (r) { return r.memberId === child.memberId; });
    const plan = computeHealthPlan(member, records);
    const head = '<div class="section-head">' +
        '<div class="section-title-wrap">' +
          '<div class="section-eyebrow">HEALTH &amp; VACCINES</div>' +
          '<h2 class="section-title">疫苗与儿保 <span class="section-count">国家免疫规划 · 广东省方案</span></h2>' +
        '</div>' +
      '</div>';

    if (!plan) {
      return '<section class="growth-health">' + head +
        '<div class="health-empty">给' + esc(child.name) + '设置生日后，这里会依据国家免疫规划和广东省现行接种方案，自动推算下一针和儿保体检时间。</div>' +
      '</section>';
    }

    const nextShot = plan.nextRequiredShot;
    const nextOptional = plan.nextOptionalShot;
    const nextCheck = plan.nextCheckup;
    const shotTitle = nextShot
      ? nextShot.title + (nextShot.dose ? ' 第 ' + nextShot.dose + ' 剂' : '')
      : '近期没有待接种的免疫规划疫苗';
    const shotSub = nextShot ? formatDate(nextShot.dueOn) + ' · ' + healthRelative(nextShot.dueOn) : '';
    const optionalTitle = nextOptional
      ? nextOptional.title + (nextOptional.dose ? ' 第 ' + nextOptional.dose + ' 剂' : '')
      : '暂无';
    const optionalSub = nextOptional
      ? (nextOptional.title === '流感疫苗'
        ? formatDate(nextOptional.dueOn) + ' 起 · 本季可接种'
        : formatDate(nextOptional.dueOn) + ' · ' + healthRelative(nextOptional.dueOn))
      : '';
    const checkTitle = nextCheck ? nextCheck.title : '暂无';
    const checkSub = nextCheck ? formatDate(nextCheck.record ? nextCheck.record.givenOn : nextCheck.dueOn) + ' · ' + (nextCheck.record ? '已记录' : healthRelative(nextCheck.dueOn)) : '';

    const pendingShotsHTML = plan.pendingShots.length
      ? plan.pendingShots.map(function (s) { return pendingShotHTML(s, child.memberId); }).join('')
      : '<li class="health-empty-row">免疫规划疫苗都按程序完成了。</li>';
    const checkupsHTML = plan.pendingCheckups.length
      ? plan.pendingCheckups.map(function (c) { return checkupRowHTML(c, child.memberId); }).join('')
      : '<li class="health-empty-row">儿保体检都按时间完成了。</li>';
    const vaccineRecords = plan.recorded.filter(function (r) { return r.kind !== 'checkup'; });
    const checkupRecords = plan.recorded.filter(function (r) { return r.kind === 'checkup'; });
    const archiveKind = state.healthArchiveKind === 'checkup' ? 'checkup' : 'vaccine';
    const archiveRows = archiveKind === 'checkup' ? checkupRecords : vaccineRecords;
    const archiveHTML = archiveRows.length
      ? archiveRows.map(archiveRowHTML).join('')
      : '<div class="health-archive-empty">还没有' + (archiveKind === 'checkup' ? '体检' : '疫苗') + '记录。</div>';
    const dismissedForMember = healthDismissals
      .filter(function (d) { return d.memberId === child.memberId; })
      .sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
    const dismissedSection = dismissedForMember.length
      ? '<details class="health-dismissed">' +
          '<summary>已忽略 ' + dismissedForMember.length + ' 项</summary>' +
          '<div class="health-dismissed-list">' +
            dismissedForMember.map(function (d) {
              const label = d.title + (d.dose ? ' · 第 ' + d.dose + ' 剂' : '');
              return '<div class="health-dismissed-row">' +
                '<span><strong>' + esc(label) + '</strong><small>' + (d.kind === 'checkup' ? '儿保体检' : '疫苗') + '</small></span>' +
                '<button class="btn btn-ghost btn-sm" type="button" data-action="health-restore" data-id="' + esc(d.id) + '">恢复</button>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</details>'
      : '';
    const medicalForMember = medicalRecords
      .filter(function (r) { return r.memberId === child.memberId; })
      .sort(function (a, b) { return String(b.visitedOn).localeCompare(String(a.visitedOn)); });
    const medicalSection = '<section class="health-archive medical-records">' +
      '<div class="health-archive-head"><span>就诊与病例</span>' +
        (cloudReady ? '<button class="btn btn-ghost btn-sm" type="button" data-action="medical-add" data-owner="' + esc(child.memberId) + '">' + icon('plus', 12) + '记录一次</button>' : '') +
      '</div>' +
      '<div class="health-archive-list medical-list">' +
        (medicalForMember.length ? medicalForMember.map(medicalRowHTML).join('') : '<div class="health-archive-empty">还没有就诊记录。</div>') +
      '</div>' +
    '</section>';

    const urgentCheckup = nextCheck && !nextCheck.record && daysUntil(nextCheck.dueOn) <= 0;
    return '<section class="growth-health">' +
      '<details class="growth-health-details">' +
      '<summary class="growth-health-summary">' +
        '<div class="growth-health-summary-main">' + head + '</div>' +
        '<span class="growth-health-toggle">' + icon('chevron-down', 14) + '</span>' +
      '</summary>' +
      '<div class="growth-health-body">' +
      '<div class="health-highlights">' +
        healthHighlight('下一针 · 免疫规划', shotTitle, shotSub, nextShot && daysUntil(nextShot.dueOn) <= 0) +
        healthHighlight('建议接种 · 自费', optionalTitle, optionalSub, nextOptional && daysUntil(nextOptional.dueOn) <= 0) +
        healthHighlight('下一次儿保', checkTitle, checkSub, nextCheck && !nextCheck.record && daysUntil(nextCheck.dueOn) <= 0) +
      '</div>' +
      '<div class="health-grid">' +
        '<div class="health-panel">' +
          '<div class="health-panel-head"><strong>待接种</strong><span>' + plan.pendingShots.length + ' 项</span></div>' +
          '<ul class="health-list is-scroll">' + pendingShotsHTML + '</ul>' +
        '</div>' +
        '<div class="health-panel">' +
          '<div class="health-panel-head"><strong>儿保体检</strong><span>' + plan.pendingCheckups.length + ' 项待做</span></div>' +
          '<ul class="health-list is-scroll">' + checkupsHTML + '</ul>' +
        '</div>' +
      '</div>' +
      '<section class="health-archive">' +
        '<div class="health-archive-head">' +
          '<span>疫苗 / 体检档案</span>' +
          '<div class="health-archive-tabs">' +
            '<button class="' + (archiveKind === 'vaccine' ? 'is-active' : '') + '" type="button" data-action="health-archive-kind" data-kind="vaccine">疫苗 <small>' + vaccineRecords.length + '</small></button>' +
            '<button class="' + (archiveKind === 'checkup' ? 'is-active' : '') + '" type="button" data-action="health-archive-kind" data-kind="checkup">体检 <small>' + checkupRecords.length + '</small></button>' +
          '</div>' +
        '</div>' +
        '<div class="health-archive-list">' + archiveHTML + '</div>' +
      '</section>' +
      dismissedSection +
      medicalSection +
      '<p class="health-disclaimer">' + icon('info', 11) + ' 依据国家卫生健康委员会《国家免疫规划疫苗儿童免疫程序及说明（2021年版）》、百白破疫苗免疫程序调整（2025年起），以及广东省卫生健康委员会/广东省疾病预防控制中心公布的现行接种方案；儿保依据《国家基本公共卫生服务规范（第三版）》0–6岁儿童健康管理服务规范推算。仅作家庭提醒，具体以接种门诊和儿保医生安排为准。</p>' +
      '</div>' +
      '</details>' +
    '</section>';
  }

  // 儿童 BMI 参考区间（按整岁取近似值，参考 WHO 2007 生长参考；
  // 只用于家庭内部的日常提示，不作为医疗判断）。
  const CHILD_BMI_RANGES = {
    2: [13.7, 18.8], 3: [13.2, 18.4], 4: [13.3, 18.3], 5: [12.9, 16.8],
    6: [12.9, 17.0], 7: [13.0, 17.3], 8: [13.2, 17.6], 9: [13.4, 18.1],
    10: [13.6, 19.1], 11: [13.9, 19.8], 12: [14.3, 20.4], 13: [14.7, 21.1],
    14: [15.1, 21.8], 15: [15.6, 22.5], 16: [16.0, 23.2], 17: [16.3, 23.8]
  };

  function growthBmiInfo(child) {
    const height = parseFloat(child && child.stats && child.stats.height);
    const weight = parseFloat(child && child.stats && child.stats.weight);
    if (!(height > 0) || !(weight > 0)) return null;
    const bmi = weight / Math.pow(height / 100, 2);
    const age = child.ageNumber;

    if (age == null) {
      return { bmi: bmi, status: '', statusKey: '', rangeText: '补充生日后可按年龄判断' };
    }
    if (age < 2) {
      return { bmi: bmi, status: '', statusKey: '', rangeText: '2 岁以下请参考儿保生长曲线' };
    }
    if (age < 18) {
      const range = CHILD_BMI_RANGES[Math.min(17, Math.floor(age))];
      if (!range) return { bmi: bmi, status: '', statusKey: '', rangeText: '按年龄参考生长曲线' };
      const status = bmi < range[0] ? '偏瘦' : (bmi > range[1] ? '超重' : '正常');
      return {
        bmi: bmi,
        status: status,
        statusKey: bmi < range[0] ? 'low' : (bmi > range[1] ? 'high' : 'ok'),
        rangeText: '按 ' + Math.floor(age) + ' 岁参考 ' + range[0] + '–' + range[1] + '（儿童估算）'
      };
    }

    let status = '正常';
    let statusKey = 'ok';
    if (bmi < 18.5) { status = '偏瘦'; statusKey = 'low'; }
    else if (bmi >= 28) { status = '肥胖'; statusKey = 'high'; }
    else if (bmi >= 24) { status = '超重'; statusKey = 'high'; }
    return { bmi: bmi, status: status, statusKey: statusKey, rangeText: '参考 18.5–23.9' };
  }

  function growthBmiHTML(child) {
    const info = growthBmiInfo(child);
    if (!info) return '';
    const value = (Math.round(info.bmi * 10) / 10).toFixed(1);
    return '<div class="bmi-block">' +
      '<div class="bmi-head"><span>BMI</span><strong class="bmi-value">' + value + '</strong>' +
        (info.status
          ? '<span class="bmi-status is-' + info.statusKey + '">' + esc(info.status) + '</span>'
          : '') +
      '</div>' +
      '<small class="bmi-hint">' + esc(info.rangeText) + '</small>' +
    '</div>';
  }

  /* ---------- 成长照片 · 本地图库（IndexedDB） ---------- */

  const LocalPhotos = {
    dbName: 'fv-growth-photos',
    store: 'photos',
    _db: null,
    _failed: false,
    _mem: new Map(),
    _urls: new Map(),

    open() {
      if (this._db) return Promise.resolve(this._db);
      if (this._failed || !('indexedDB' in window)) return Promise.reject(new Error('idb unavailable'));
      return new Promise((resolve, reject) => {
        let settled = false;
        const fail = (err) => {
          if (settled) return;
          settled = true;
          this._failed = true;
          reject(err);
        };
        const timer = setTimeout(() => fail(new Error('idb timeout')), 1500);
        const req = indexedDB.open(this.dbName, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(this.store)) {
            const os = db.createObjectStore(this.store, { keyPath: 'id' });
            os.createIndex('memberId', 'memberId', { unique: false });
          }
        };
        req.onsuccess = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this._db = req.result;
          resolve(this._db);
        };
        req.onerror = () => { clearTimeout(timer); fail(req.error || new Error('idb error')); };
      });
    },

    all() {
      if (this._failed) return Promise.resolve(Array.from(this._mem.values()));
      return this.open().then((db) => new Promise((resolve, reject) => {
        const req = db.transaction(this.store, 'readonly').objectStore(this.store).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      })).catch(() => Array.from(this._mem.values()));
    },

    put(rec) {
      this._mem.set(rec.id, rec);
      return this.open().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(this.store, 'readwrite');
        tx.objectStore(this.store).put(rec);
        tx.oncomplete = () => resolve(rec);
        tx.onerror = () => reject(tx.error);
      })).catch(() => rec);
    },

    remove(id) {
      this._mem.delete(id);
      return this.open().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(this.store, 'readwrite');
        tx.objectStore(this.store).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })).catch(() => {});
    },

    url(photo) {
      if (!photo || !photo.blob) return '';
      if (!this._urls.has(photo.id)) {
        this._urls.set(photo.id, URL.createObjectURL(photo.blob));
      }
      return this._urls.get(photo.id);
    },

    forget(id) {
      if (this._urls.has(id)) {
        URL.revokeObjectURL(this._urls.get(id));
        this._urls.delete(id);
      }
    }
  };

  const PHOTO_MAX_EDGE = 1800;
  const PHOTO_QUALITY = 0.86;

  function photosFor(memberId) {
    return state.localPhotos.filter((p) => p.memberId === memberId);
  }

  function photoSrc(photo) {
    if (!photo) return '';
    if (photo.thumb) return photo.thumb;
    if (photo.blob) return LocalPhotos.url(photo);
    return '';
  }

  function cloudWallPhotos(memberId) {
    return assets
      .filter((a) => a.ownerId === memberId && a.type === 'photo' && a.source === 'file')
      .map((a) => ({
        id: a.id,
        memberId: a.ownerId,
        name: (a.file && a.file.name) || a.title,
        size: a.size,
        takenAt: a.eventDate || a.createdAt,
        thumb: a.thumb || '',
        cloud: true,
        asset: a
      }));
  }

  function wallPhotosFor(memberId, cloudReady) {
    const cloudPhotos = cloudReady ? cloudWallPhotos(memberId) : [];
    const locals = photosFor(memberId).map((p) => Object.assign({}, p, { localOnly: !!cloudReady }));
    return cloudPhotos.concat(locals).filter((p) => !!photoSrc(p));
  }

  function compressPhoto(file) {
    // 兜底：解码/压缩若在 3.5s 内没结果（极端大图、HEIC、受限环境），直接存原文件。
    const fallback = new Promise((resolve) => {
      setTimeout(() => resolve({ blob: file, width: 0, height: 0, compressed: false }), 3500);
    });

    const work = Promise.resolve().then(() => {
      const decode = () => {
        if (typeof createImageBitmap === 'function') {
          try {
            return createImageBitmap(file, { imageOrientation: 'from-image' })
              .catch(() => decodeViaImg(file));
          } catch (err) {
            return decodeViaImg(file);
          }
        }
        return decodeViaImg(file);
      };
      return decode().then((src) => {
        const sw = src.width || src.naturalWidth || 0;
        const sh = src.height || src.naturalHeight || 0;
        if (!sw || !sh) throw new Error('empty image');
        const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(sw, sh));
        const w = Math.max(1, Math.round(sw * scale));
        const h = Math.max(1, Math.round(sh * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(src, 0, 0, w, h);
        if (src.close) src.close();
        return new Promise((resolve) => {
          canvas.toBlob((blob) => resolve({
            blob: blob || file, width: w, height: h, compressed: true
          }), 'image/jpeg', PHOTO_QUALITY);
        });
      });
    }).catch(() => ({ blob: file, width: 0, height: 0, compressed: false }));

    return Promise.race([work, fallback]);
  }

  function decodeViaImg(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }

  function ingestGrowthPhotos(fileList, memberId) {
    const files = Array.prototype.slice.call(fileList || []).filter((f) => f && /^image\//.test(f.type || ''));
    if (!files.length) {
      showToast('这里只收图片，JPG / PNG / WebP 都行', 'warn');
      return Promise.resolve();
    }
    const owner = memberId || state.growthChild;
    const cloudReady = !!(window.FVCloud && window.FVCloud.isReady() && typeof window.FVCloud.uploadPlainAsset === 'function');
    if (cloudReady) return uploadGrowthPhotosToCloud(files, owner);

    showToast('正在处理 ' + files.length + ' 张照片…', 'default');
    let ok = 0;
    let fail = 0;
    return files.reduce((chain, file) => chain.then(() => compressPhoto(file).then((packed) => {
      const rec = {
        id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        memberId: owner,
        blob: packed.blob,
        width: packed.width,
        height: packed.height,
        name: file.name || '照片',
        size: packed.blob.size,
        takenAt: new Date(file.lastModified || Date.now()).toISOString(),
        createdAt: new Date().toISOString()
      };
      return LocalPhotos.put(rec).then(() => {
        state.localPhotos.unshift(rec);
        ok++;
      });
    }).catch((err) => {
      console.warn('[growth] photo failed', file.name, err);
      fail++;
    })), Promise.resolve()).then(() => {
      if (ok) {
        try {
          render();
        } catch (err) {
          console.error('[growth] render failed', err);
          showToast('照片已存下，但页面刷新出错：' + (err && err.message ? err.message : err), 'error');
          return;
        }
        showToast('已保存 ' + ok + ' 张照片' + (fail ? '，' + fail + ' 张没读成功' : ''), 'success');
      } else {
        showToast('照片读不出来，可能是 HEIC 格式，先在相册里转成 JPG 再传', 'error');
      }
    });
  }

  function uploadGrowthPhotosToCloud(files, owner) {
    const growthCat = categories.find((c) => c.slug === 'growth' || c.name === '教育成长') || categories[0];
    if (!growthCat) {
      showToast('还没有可用的分类，先创建一个教育成长分类再上传', 'error');
      return Promise.resolve();
    }
    showToast('正在上传 ' + files.length + ' 张照片…', 'default');
    let ok = 0;
    let fail = 0;
    let lastError = null;
    return files.reduce((chain, file) => chain.then(() =>
      compressPhoto(file).then((packed) => {
        const base = String(file.name || '成长照片').replace(/\.[^.]+$/, '').slice(0, 80) || '成长照片';
        const uploadFile = new File([packed.blob], base + '.jpg', { type: 'image/jpeg' });
        const taken = new Date(file.lastModified || Date.now()).toISOString().slice(0, 10);
        return window.FVCloud.uploadPlainAsset({
          file: uploadFile,
          title: base,
          categoryId: growthCat.id,
          ownerMemberId: owner,
          space: 'life',
          eventDate: taken,
          expiresOn: null,
          tags: ['成长照片'],
          description: ''
        }).then(function () {
          ok += 1;
        }).catch(function (err) {
          console.warn('[growth] 照片上传失败', file.name, err);
          fail += 1;
          lastError = err;
        });
      }).catch(function (err) {
        console.warn('[growth] 照片压缩失败', file.name, err);
        fail += 1;
        lastError = err;
      })
    ), Promise.resolve()).then(function () {
      render();
      if (ok) {
        showToast('已上传 ' + ok + ' 张照片' + (fail ? '，' + fail + ' 张没成功' : ''), 'success');
      } else {
        showToast(lastError ? cloudError(lastError) : '照片上传失败', 'error');
      }
    });
  }

  function pickGrowthPhotos(memberId) {
    let input = document.getElementById('growthFileInput');
    if (!input) {
      input = document.createElement('input');
      input.type = 'file';
      input.id = 'growthFileInput';
      input.accept = 'image/*';
      input.multiple = true;
      input.hidden = true;
      document.body.appendChild(input);
    }
    input.dataset.owner = memberId || state.growthChild;
    input.value = '';
    input.click();
  }

  /* ---------- 图片灯箱 ---------- */

  let lightboxTimer = null;
  const LIGHTBOX_INTERVAL = 4500;
  let lightboxTouchX = null;

  function clearLightboxTimer() {
    if (lightboxTimer) {
      window.clearTimeout(lightboxTimer);
      lightboxTimer = null;
    }
  }

  function scheduleLightboxTimer() {
    clearLightboxTimer();
    if (!state.lightbox || !state.lightbox.playing) return;
    lightboxTimer = window.setTimeout(function () {
      lightboxTimer = null;
      stepLightbox(1);
    }, LIGHTBOX_INTERVAL);
  }

  function lightboxEl() {
    let el = document.getElementById('fvLightbox');
    if (!el) {
      el = document.createElement('div');
      el.id = 'fvLightbox';
      el.className = 'fv-lightbox';
      el.addEventListener('click', (event) => {
        const target = event.target.closest('[data-lb]');
        if (!target) {
          if (event.target === el) closeLightbox();
          return;
        }
        const act = target.dataset.lb;
        if (act === 'close') closeLightbox();
        else if (act === 'prev') stepLightbox(-1);
        else if (act === 'next') stepLightbox(1);
        else if (act === 'play') toggleLightboxPlayback();
        else if (act === 'del') deleteLightboxPhoto();
        else if (act === 'download') downloadLightboxPhoto();
      });
      el.addEventListener('touchstart', function (event) {
        if (!event.touches || !event.touches.length) return;
        lightboxTouchX = event.touches[0].clientX;
      }, { passive: true });
      el.addEventListener('touchend', function (event) {
        if (lightboxTouchX === null || !event.changedTouches || !event.changedTouches.length) return;
        const dx = event.changedTouches[0].clientX - lightboxTouchX;
        lightboxTouchX = null;
        if (Math.abs(dx) > 45) stepLightbox(dx < 0 ? 1 : -1);
      });
      document.body.appendChild(el);
    }
    return el;
  }

  function openLightbox(list, index, autoplay) {
    if (!list || !list.length) return;
    state.lightbox = {
      list: list.slice(),
      index: Math.max(0, index || 0),
      playing: !!autoplay && list.length > 1
    };
    paintLightbox();
  }

  function closeLightbox() {
    clearLightboxTimer();
    state.lightbox = null;
    const el = document.getElementById('fvLightbox');
    if (el) el.classList.remove('is-open');
  }

  function toggleLightboxPlayback() {
    if (!state.lightbox || state.lightbox.list.length < 2) return;
    state.lightbox.playing = !state.lightbox.playing;
    paintLightbox();
  }

  function stepLightbox(delta) {
    if (!state.lightbox) return;
    const n = state.lightbox.list.length;
    state.lightbox.index = (state.lightbox.index + delta + n) % n;
    paintLightbox();
  }

  function downloadLightboxPhoto() {
    if (!state.lightbox) return;
    const photo = state.lightbox.list[state.lightbox.index];
    if (!photo) return;
    if (photo.cloud && photo.asset && window.FVCloud && window.FVCloud.isReady()) {
      window.FVCloud.downloadPlainAsset(photo.asset).catch(function (err) {
        showToast(cloudError(err), 'error');
      });
      return;
    }
    const src = photoSrc(photo);
    if (!src) return;
    downloadImageSrc(src, photo.name || '照片', state.lightbox.index);
  }

  function deleteLightboxPhoto() {
    if (!state.lightbox) return;
    const photo = state.lightbox.list[state.lightbox.index];
    closeLightbox();
    deleteGrowthPhoto(photo.id);
  }

  function paintLightbox() {
    const el = lightboxEl();
    const lb = state.lightbox;
    if (!lb) return;
    clearLightboxTimer();
    const photo = lb.list[lb.index];
    const src = photoSrc(photo);
    const date = photo.takenAt ? formatDate(String(photo.takenAt).slice(0, 10)) : '';
    const sizeText = typeof photo.size === 'number' ? formatSize(photo.size) : (photo.size || '');
    const canNavigate = lb.list.length > 1;
    el.innerHTML =
      (lb.playing ? '<div class="fv-lb-progress"><span style="animation-duration:' + LIGHTBOX_INTERVAL + 'ms"></span></div>' : '') +
      '<div class="fv-lb-bar">' +
        '<span class="fv-lb-meta">' + esc(date) + ' <em>·</em> ' + (lb.index + 1) + ' / ' + lb.list.length + '</span>' +
        '<span class="fv-lb-tools">' +
          (canNavigate ? '<button class="fv-lb-btn is-play" type="button" data-lb="play">' + (lb.playing ? '暂停' : '播放') + '</button>' : '') +
          '<button class="fv-lb-btn" type="button" data-lb="download">下载</button>' +
          '<button class="fv-lb-btn" type="button" data-lb="del">删除</button>' +
          '<button class="fv-lb-btn is-close" type="button" data-lb="close" aria-label="关闭">' + icon('close', 18) + '</button>' +
        '</span>' +
      '</div>' +
      '<div class="fv-lb-stage">' +
        (canNavigate ? '<button class="fv-lb-nav is-prev" type="button" data-lb="prev" aria-label="上一张">' + icon('arrow-left', 20) + '</button>' : '') +
        '<img class="fv-lb-img' + (lb.playing ? ' is-playing' : '') + '" src="' + esc(src) + '" alt="' + esc(photo.name) + '">' +
        (canNavigate ? '<button class="fv-lb-nav is-next" type="button" data-lb="next" aria-label="下一张">' + icon('arrow-right', 20) + '</button>' : '') +
      '</div>' +
      '<div class="fv-lb-foot">' + esc(photo.name || '') + ' <em>·</em> ' +
        (photo.width && photo.height ? photo.width + '×' + photo.height + ' <em>·</em> ' : '') +
        (sizeText ? esc(sizeText) : '') + '</div>';
    el.classList.add('is-open');
    scheduleLightboxTimer();
  }

  function deleteGrowthPhoto(id) {
    const cloudAsset = assets.find((a) => a.id === id);
    if (cloudAsset && window.FVCloud && window.FVCloud.isReady() && cloudAsset.source !== 'baidu') {
      if (!window.confirm('删除这张照片？家庭私有空间里的文件也会一起删除。')) return;
      window.FVCloud.deleteAsset(cloudAsset).then(function () {
        showToast('照片已删除', 'success');
      }).catch(function (err) {
        showToast(cloudError(err), 'error');
      });
      return;
    }
    removeLocalPhoto(id);
  }

  function removeLocalPhoto(id) {
    const photo = state.localPhotos.find((p) => p.id === id);
    if (!photo) return;
    const ok = window.confirm('删除这张照片？本地副本会一起清掉，网盘原片不受影响。');
    if (!ok) return;
    LocalPhotos.remove(id).then(() => {
      LocalPhotos.forget(id);
      state.localPhotos = state.localPhotos.filter((p) => p.id !== id);
      render();
      showToast('照片已删除', 'success');
    }).catch(() => {
      showToast('删除失败，刷新后重试', 'error');
    });
  }

  function formatSize(bytes) {
    const n = Number(bytes) || 0;
    if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }

  function growthProfiles() {
    const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
    if (!cloudReady) {
      return Object.keys(DATA.growth).map((id) => {
        const g = DATA.growth[id];
        const member = members.find((m) => m.id === id) || {
          id: id, name: g.name, initial: String(g.name || '满').slice(0, 1),
          color: '#A96547', soft: '#F5E6DB', relation: '孩子'
        };
        return {
          memberId: id, name: g.name, age: g.age, ageNumber: parseInt(g.age, 10) || 0,
          hero: g.hero, cover: g.cover, intro: g.intro, stats: g.stats,
          milestones: g.milestones, member: member, demo: true,
          measures: [],
          birthInfo: growthBirthInfo(member)
        };
      });
    }

    const growthCatIds = categories
      .filter((c) => c.slug === 'growth' || c.name === '教育成长')
      .map((c) => c.id);
    return members.filter((m) => m.isChild).map((m) => {
      const owned = assets.filter((a) =>
        a.ownerId === m.id &&
        (growthCatIds.indexOf(a.categoryId) !== -1 || a.type === 'photo' || a.type === 'video')
      );
      const sorted = owned.slice().sort((a, b) =>
        String(b.eventDate || b.createdAt).localeCompare(String(a.eventDate || a.createdAt))
      );
      const ageInfo = memberAgeInfo(m);
      const latestPhoto = sorted.find((a) => a.type === 'photo' && a.thumb) || null;
      const measures = growthRecords
        .filter((r) => r.memberId === m.id)
        .sort((a, b) => String(a.recordedOn).localeCompare(String(b.recordedOn)));
      // 身高、体重可能不是每次都一起记录，分别取各自最近一次非空值。
      const latestHeight = measures.slice().reverse().find((r) => r.height != null) || null;
      const latestWeight = measures.slice().reverse().find((r) => r.weight != null) || null;
      const moments = growthMoments
        .filter((r) => r.memberId === m.id)
        .sort((a, b) => String(b.occurredOn).localeCompare(String(a.occurredOn)));
      const byDate = new Map();
      moments.forEach(function (moment) {
        const key = moment.occurredOn;
        if (!byDate.has(key)) byDate.set(key, []);
        byDate.get(key).push(moment);
      });
      const milestones = Array.from(byDate.entries())
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(function (entry) {
          const date = entry[0];
          const items = entry[1];
          const posts = items.map(function (moment) {
            const linked = (moment.assetIds || [])
              .map((id) => assets.find((a) => a.id === id))
              .filter(Boolean);
            const myId = DATA.currentUser && DATA.currentUser.userId;
            const likes = growthLikes.filter(function (like) { return like.momentId === moment.id; });
            const comments = growthComments
              .filter(function (comment) { return comment.momentId === moment.id; })
              .sort(function (a, b) { return String(a.createdAt || '').localeCompare(String(b.createdAt || '')); })
              .map(function (comment) {
                const member = members.find(function (m) { return m.linkedUserId === comment.userId; });
                return {
                  id: comment.id,
                  content: comment.content,
                  author: member || { name: '家人', initial: '家', color: '#36624F', soft: '#DCE9DF' }
                };
              });
            return {
              id: moment.id,
              title: moment.title,
              description: moment.description || '',
              images: linked.filter((a) => a.thumb).map((a) => a.thumb).slice(0, 9),
              media: linked.length,
              assetId: linked[0] ? linked[0].id : null,
              likeCount: likes.length,
              likedByMe: !!myId && likes.some(function (like) { return like.userId === myId; }),
              comments: comments
            };
          });
          const allImages = [];
          posts.forEach(function (post) {
            post.images.forEach(function (src) { if (allImages.length < 9) allImages.push(src); });
          });
          return {
            id: 'day-' + date,
            date: date,
            dayCount: items.length,
            posts: posts,
            images: allImages,
            media: posts.reduce(function (sum, post) { return sum + post.media; }, 0),
            assetId: (posts.find(function (post) { return post.assetId; }) || {}).assetId || null,
            isMoment: true
          };
        });
      return {
        memberId: m.id,
        name: m.name,
        age: ageInfo ? ageInfo.text : (m.birthday ? '' : '未设置生日'),
        ageNumber: ageInfo ? ageInfo.years : null,
        hero: latestPhoto ? latestPhoto.thumb : null,
        cover: latestPhoto ? latestPhoto.thumb : null,
        intro: moments.length
          ? '这里记录了 ' + moments.length + ' 个和' + m.name + '有关的成长片刻。'
          : '还没有成长片刻。点「记一个片刻」，写下日期、故事，也可以带照片或视频。',
        stats: {
          records: moments.length,
          photos: owned.filter((a) => a.type === 'photo').length,
          videos: owned.filter((a) => a.type === 'video').length,
          height: latestHeight ? String(latestHeight.height) : '—',
          weight: latestWeight ? String(latestWeight.weight) : '—'
        },
        measures: measures,
        milestones: milestones,
        member: m,
        demo: false,
        birthInfo: growthBirthInfo(m)
      };
    });
  }

  function renderGrowth() {
    const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
    const canManage = cloudReady && typeof window.FVCloud.canManageMembers === 'function' && window.FVCloud.canManageMembers();
    const profiles = growthProfiles();

    if (!profiles.length) {
      return '<div class="page-head">' +
          '<div class="page-title-block">' +
            '<div class="page-eyebrow">GROWTH · KEPT WITH CARE</div>' +
            '<h1 class="page-title">成长时光 <em>/</em> 把长大慢慢收藏</h1>' +
            '<p class="page-sub">添加孩子成员并设置生日后，成长时光会按孩子自动汇总资料。</p>' +
          '</div>' +
        '</div>' +
        '<section class="growth-empty">' +
          '<span class="growth-empty-icon">' + icon('sprout', 24) + '</span>' +
          '<strong>还没有孩子成员</strong>' +
          '<p>在「家庭成员」里添加孩子，勾选「这是孩子」并设置生日，成长时光就会自动出现。</p>' +
          (canManage ? '<button class="btn btn-primary" type="button" data-action="add-member">' + icon('plus', 15) + '添加孩子成员</button>' : '') +
        '</section>';
    }

    if (!profiles.some((p) => p.memberId === state.growthChild)) {
      state.growthChild = profiles[0].memberId;
    }
    const child = profiles.find((p) => p.memberId === state.growthChild) || profiles[0];
    const member = child.member;
    const wallPhotos = wallPhotosFor(child.memberId, cloudReady);
    const latestPhoto = wallPhotos.find((p) => photoSrc(p));
    const latestSrc = latestPhoto ? photoSrc(latestPhoto) : '';
    const localPhotoCount = photosFor(child.memberId).length;
    const photoStat = (Number(child.stats.photos) || 0) + localPhotoCount;
    const yearNumber = child.ageNumber || (child.age ? parseInt(child.age, 10) : 0) || 0;
    const videos = assets.filter((a) => a.ownerId === child.memberId && a.type === 'video');
    const sideVideos = videos.slice(0, 2);
    if (sideVideos.length === 0 && !cloudReady) {
      const fallback = assets.find((a) => a.id === 'a09');
      if (fallback) sideVideos.push(fallback);
    }

    const childChips = profiles.map((p) => {
      const m = p.member;
      return '<button class="child-chip ' + (p.memberId === child.memberId ? 'is-active' : '') + '" type="button" data-action="growth-child" data-child="' + esc(p.memberId) + '">' +
        '<span class="avatar" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>' +
        '<span>' + esc(p.name) + '</span><small>' + esc(p.age) + '</small>' +
      '</button>';
    }).join('');

    const limits = state.growthLimits || { moments: 8, photos: 18, measures: 8 };
    const momentSlice = child.milestones.slice(0, limits.moments);
    const milestones = momentSlice.map(function (day) {
      const posts = (day.posts || []).map(function (post, index) {
        const photos = post.images && post.images.length
          ? '<div class="moment-photos count-' + Math.min(9, post.images.length) + '">' +
              post.images.map(function (src) {
                return '<img src="' + esc(src) + '" alt="" loading="lazy" onerror="this.remove()">';
              }).join('') +
            '</div>'
          : '';
        const likes = '<button class="moment-action' + (post.likedByMe ? ' is-liked' : '') + '" type="button" data-action="growth-like" data-id="' + esc(post.id) + '">' + icon('heart', 14) + '<span>' + (post.likeCount || '赞') + '</span></button>';
        const commentsBtn = '<button class="moment-action" type="button" data-action="growth-comment-open" data-id="' + esc(post.id) + '">' + icon('note', 14) + '<span>' + ((post.comments && post.comments.length) || '评论') + '</span></button>';
        const commentList = post.comments && post.comments.length
          ? '<div class="moment-comments">' + post.comments.map(function (comment) {
              return '<div class="moment-comment">' +
                '<span class="avatar avatar-sm" style="--a:' + comment.author.soft + ';--c:' + comment.author.color + '">' + esc(comment.author.initial) + '</span>' +
                '<div><strong>' + esc(comment.author.name) + '</strong><p>' + esc(comment.content) + '</p></div>' +
              '</div>';
            }).join('') + '</div>'
          : '';
        const commentForm = state.growthCommentFor === post.id
          ? '<div class="moment-comment-form"><input class="input" id="growthCommentInput" type="text" maxlength="500" placeholder="说点什么…" /><button class="btn btn-primary btn-sm" type="button" data-action="growth-comment-send" data-id="' + esc(post.id) + '">发送</button></div>'
          : '';
        return '<div class="moment-post' + (index > 0 ? ' is-continued' : '') + '">' +
          (post.description ? '<p class="moment-text">' + esc(post.description) + '</p>' : '') +
          photos +
          (post.assetId
            ? '<button class="text-link moment-origin" type="button" data-action="open-asset" data-asset-id="' + esc(post.assetId) + '">查看原图 ' + icon('arrow-up-right', 11) + '</button>'
            : '') +
          '<div class="moment-actions">' + likes + commentsBtn + '</div>' +
          commentList + commentForm +
        '</div>';
      }).join('');
      const dateParts = String(day.date || '').split('-');
      const month = dateParts[1] ? Number(dateParts[1]) + '月' : '';
      return '<article class="milestone moment-item">' +
        '<div class="milestone-dot"></div>' +
        '<div class="milestone-date"><strong>' + esc(month) + '</strong><small>' + esc(dateParts[2] || '') + ' · ' + esc(dateParts[0] || '') + '</small></div>' +
        '<div class="milestone-card moment-day-card">' +
          '<header class="moment-day-head">' +
            '<span class="avatar avatar-md" style="--a:' + member.soft + ';--c:' + member.color + '">' + esc(member.initial) + '</span>' +
            '<div><strong>' + esc(child.name) + '</strong><small>' + esc(formatDate(day.date)) + (day.dayCount > 1 ? ' · ' + day.dayCount + ' 条动态' : '') + '</small></div>' +
          '</header>' +
          '<div class="moment-day-body">' + posts + '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    const timelineMoreBtn = child.milestones.length > momentSlice.length
      ? '<div class="timeline-more"><button class="btn btn-outline btn-sm" type="button" data-action="growth-more-moments">' + icon('chevron-down', 12) + ' 加载更早的动态（还有 ' + (child.milestones.length - momentSlice.length) + ' 天）</button></div>'
      : '';
    const timeline = child.milestones.length
      ? milestones
      : '<div class="milestone-empty">' +
          '<strong>还没有成长动态</strong>' +
          '<p>像发朋友圈一样，写下这一刻，配几张照片。</p>' +
          (cloudReady ? '<button class="btn btn-primary" type="button" data-action="add-growth" data-owner="' + esc(child.memberId) + '">' + icon('plus', 15) + '发第一条动态</button>' : '') +
        '</div>';

    const videosHTML = sideVideos.map((asset) => {
      const cat = categoryFor(asset.categoryId);
      return '<button class="side-video-row" type="button" data-action="open-asset" data-asset-id="' + esc(asset.id) + '">' +
        '<span class="video-thumb" style="--cat-soft:' + cat.soft + '">' + (asset.thumb ? '<img src="' + esc(asset.thumb) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '<span class="icon-wrap">' + icon('play', 13) + '</span></span>' +
        '<span class="side-video-copy"><strong>' + esc(asset.title) + '</strong><small>' + esc(asset.size) + ' · ' + esc(formatRelative(asset.createdAt)) + '</small></span>' +
      '</button>';
    }).join('');

    const heroSrc = child.hero || latestSrc;
    const heroMedia = heroSrc
      ? '<div class="growth-hero-media">' +
          '<img src="' + esc(heroSrc) + '" alt="' + esc(child.name) + '的成长照片" onerror="this.remove()">' +
          '<div class="growth-media-caption"><div><strong>' + esc(child.name) + '</strong><small>' + (child.hero ? '最近更新' : '最新上传') + '</small></div><span class="pill">' + esc(child.age) + '</span></div>' +
        '</div>'
      : '<div class="growth-hero-media is-placeholder" style="--a:' + member.soft + ';--c:' + member.color + '">' +
          '<span class="growth-placeholder-avatar">' + esc(member.initial) + '</span>' +
          '<small>还没有成长照片</small>' +
          '<button class="btn btn-outline growth-placeholder-btn" type="button" data-action="growth-upload" data-owner="' + esc(child.memberId) + '">' + icon('upload', 14) + '上传第一张</button>' +
          '<div class="growth-media-caption"><div><strong>' + esc(child.name) + '</strong><small>成长资料会汇总到这里</small></div><span class="pill">' + esc(child.age) + '</span></div>' +
        '</div>';

    const visiblePhotos = wallPhotos.slice(0, limits.photos);
    const photoGroups = [];
    const photoGroupMap = {};
    visiblePhotos.forEach(function (photo, index) {
      const key = String(photo.takenAt || '').slice(0, 7) || '未分类';
      if (!photoGroupMap[key]) {
        photoGroupMap[key] = { key: key, photos: [] };
        photoGroups.push(photoGroupMap[key]);
      }
      photoGroupMap[key].photos.push({ photo: photo, index: index });
    });
    const monthLabel = function (key) {
      if (!/^\d{4}-\d{2}$/.test(key)) return '照片';
      const parts = key.split('-');
      return parts[0] + ' 年 ' + Number(parts[1]) + ' 月';
    };
    const photoTile = function (photo, index) {
      return '<figure class="photo-tile" data-action="growth-photo-open" data-photo-id="' + esc(photo.id) + '" data-index="' + index + '" tabindex="0" role="button" aria-label="查看 ' + esc(photo.name) + '">' +
        '<img src="' + esc(photoSrc(photo)) + '" alt="' + esc(photo.name) + '" loading="lazy">' +
        '<button class="photo-del" type="button" data-action="growth-photo-del" data-photo-id="' + esc(photo.id) + '" aria-label="删除这张">' + icon('close', 12) + '</button>' +
        '<figcaption><span>' + esc(formatDate(String(photo.takenAt || '').slice(0, 10))) + (cloudReady && photo.localOnly ? ' · 本地' : '') + '</span></figcaption>' +
      '</figure>';
    };
    const photoWall = '<section class="photo-wall" aria-label="照片墙">' +
        '<div class="photo-wall-head">' +
          '<div class="photo-wall-title">' +
            '<h2>照片墙</h2>' +
            '<p>' + (wallPhotos.length
              ? '已收录 ' + wallPhotos.length + ' 张 · ' + (cloudReady ? '存在家庭私有空间，家人登录可见' : '这里放压缩副本，原图仍在你手机和网盘')
              : '把照片拖进来，或者点右边上传') + '</p>' +
          '</div>' +
          '<div class="photo-wall-actions">' +
            (wallPhotos.length > 1
              ? '<button class="btn btn-outline btn-sm" type="button" data-action="growth-slideshow" data-owner="' + esc(child.memberId) + '">' + icon('play', 14) + '播放</button>'
              : '') +
            '<button class="btn btn-primary btn-sm" type="button" data-action="growth-upload" data-owner="' + esc(child.memberId) + '">' + icon('upload', 15) + '上传照片</button>' +
          '</div>' +
        '</div>' +
        (wallPhotos.length
          ? '<div class="photo-wall-body">' +
              photoGroups.map(function (group) {
                return '<div class="photo-month">' +
                  '<div class="photo-month-head"><strong>' + esc(monthLabel(group.key)) + '</strong><small>' + group.photos.length + ' 张</small></div>' +
                  '<div class="photo-grid">' + group.photos.map(function (entry) { return photoTile(entry.photo, entry.index); }).join('') + '</div>' +
                '</div>';
              }).join('') +
            '</div>' +
            (wallPhotos.length > visiblePhotos.length
              ? '<div class="photo-more"><button class="btn btn-outline btn-sm" type="button" data-action="growth-more-photos">' + icon('chevron-down', 12) + ' 加载更多照片（还有 ' + (wallPhotos.length - visiblePhotos.length) + ' 张）</button></div>'
              : '')
          : '<div class="photo-drop" data-action="growth-upload" data-owner="' + esc(child.memberId) + '">' +
              '<span class="photo-drop-icon">' + icon('image', 26) + '</span>' +
              '<strong>还没有照片</strong>' +
              '<small>点击这里选择照片，或直接拖进这一段 · 支持 JPG / PNG / WebP</small>' +
            '</div>') +
      '</section>';

    const birth = child.birthInfo;
    const birthHTML = birth
      ? '<div class="growth-birth">' +
          '<span class="growth-birth-chip">' + icon('calendar', 12) + ' 出生 ' + birth.days + ' 天 · ' + esc(birth.ageText) + '</span>' +
          (birth.constellation ? '<span class="growth-birth-chip">' + icon('star', 12) + ' ' + esc(birth.constellation) + '</span>' : '') +
          (birth.zodiac ? '<span class="growth-birth-chip">' + icon('sprout', 12) + ' 属' + esc(birth.zodiac) + '</span>' : '') +
          (birth.lunarText ? '<span class="growth-birth-chip">' + icon('clock', 12) + ' ' + esc(birth.lunarText) + '</span>' : '') +
          (member.bloodType
            ? '<span class="growth-birth-chip">' + icon('heart', 12) + ' 血型 ' + esc(member.bloodType === 'unknown' ? '未知' : member.bloodType) + '</span>'
            : '') +
          (birth.nextDays !== null
            ? '<span class="growth-birth-chip is-accent">' + icon('heart', 12) + ' 下次生日 ' + (birth.nextDays === 0 ? '今天' : birth.nextDays + ' 天') + '</span>'
            : '') +
        '</div>'
      : '';

    const measures = (child.measures || []).slice()
      .sort((a, b) => String(a.recordedOn).localeCompare(String(b.recordedOn)));
    const num = (v) => (v == null ? '' : String(Math.round(Number(v) * 10) / 10));
    const deltaTag = (value, unit) => {
      if (value == null || Math.abs(value) < 0.01) return '';
      return '<span class="measure-delta ' + (value > 0 ? 'is-up' : 'is-down') + '">' +
        (value > 0 ? '+' : '') + num(value) + ' ' + unit + '</span>';
    };
    const measureRows = measures.map((rec, index) => {
      const prevHeight = measures.slice(0, index).reverse()
        .find((p) => p.height != null) || null;
      const prevWeight = measures.slice(0, index).reverse()
        .find((p) => p.weight != null) || null;
      const dh = prevHeight && rec.height != null ? rec.height - prevHeight.height : null;
      const dw = prevWeight && rec.weight != null ? rec.weight - prevWeight.weight : null;
      return '<button class="measure-row" type="button"' +
        (cloudReady ? ' data-action="edit-measure" data-id="' + esc(rec.id) + '"' : '') + '>' +
        '<span class="measure-date"><strong>' + esc(formatShort(rec.recordedOn)) + '</strong><small>' + esc(formatDate(rec.recordedOn)) + '</small></span>' +
        '<span class="measure-values">' +
          (rec.height != null ? '<span class="measure-value"><strong>' + num(rec.height) + '</strong><small>cm</small>' + deltaTag(dh, 'cm') + '</span>' : '') +
          (rec.weight != null ? '<span class="measure-value"><strong>' + num(rec.weight) + '</strong><small>kg</small>' + deltaTag(dw, 'kg') + '</span>' : '') +
          (rec.note ? '<span class="measure-note">' + esc(rec.note) + '</span>' : '') +
        '</span>' +
        '<span class="measure-chevron">' + icon('chevron-right', 13) + '</span>' +
      '</button>';
    }).reverse().join('');

    const historyMeasures = measures.length > 1 ? measures.slice(0, -1) : [];
    const historyRows = historyMeasures.map(function (rec, index) {
      const prevHeight = historyMeasures.slice(0, index).reverse().find(function (p) { return p.height != null; }) || null;
      const prevWeight = historyMeasures.slice(0, index).reverse().find(function (p) { return p.weight != null; }) || null;
      const dh = prevHeight && rec.height != null ? rec.height - prevHeight.height : null;
      const dw = prevWeight && rec.weight != null ? rec.weight - prevWeight.weight : null;
      return '<button class="measure-row" type="button"' +
        (cloudReady ? ' data-action="edit-measure" data-id="' + esc(rec.id) + '"' : '') + '>' +
        '<span class="measure-date"><strong>' + esc(formatShort(rec.recordedOn)) + '</strong><small>' + esc(formatDate(rec.recordedOn)) + '</small></span>' +
        '<span class="measure-values">' +
          (rec.height != null ? '<span class="measure-value"><strong>' + num(rec.height) + '</strong><small>cm</small>' + deltaTag(dh, 'cm') + '</span>' : '') +
          (rec.weight != null ? '<span class="measure-value"><strong>' + num(rec.weight) + '</strong><small>kg</small>' + deltaTag(dw, 'kg') + '</span>' : '') +
          (rec.note ? '<span class="measure-note">' + esc(rec.note) + '</span>' : '') +
        '</span>' +
        '<span class="measure-chevron">' + icon('chevron-right', 13) + '</span>' +
      '</button>';
    }).reverse().join('');

    const measureSection = '<section class="growth-measure">' +
      '<div class="section-head">' +
        '<div class="section-title-wrap"><div class="section-eyebrow">MEASUREMENTS</div><h2 class="section-title">身高体重 <span class="section-count">' + measures.length + ' 次</span></h2></div>' +
        (cloudReady
          ? '<button class="btn btn-primary btn-sm" type="button" data-action="add-measure" data-owner="' + esc(child.memberId) + '">' + icon('plus', 14) + '记录一次</button>'
          : '') +
      '</div>' +
      (measures.length
        ? '<div class="measure-timeline">' + measureRows + '</div>'
        : '<div class="measure-empty">还没有身高体重记录。' + (cloudReady ? '点「记录一次」开始记录。' : '登录后可以记录。') + '</div>') +
    '</section>';

    const heightText = child.stats.height && child.stats.height !== '—' ? esc(child.stats.height) + '<small>cm</small>' : '—';
    const weightText = child.stats.weight && child.stats.weight !== '—' ? esc(child.stats.weight) + '<small>kg</small>' : '—';
    const heightWidth = child.stats.height === '—' ? '0%' : (child.demo ? (child.memberId === 'manman' ? '88%' : '62%') : Math.min(100, Math.max(8, parseFloat(child.stats.height) || 0)) + '%');
    const weightWidth = child.stats.weight === '—' ? '0%' : (child.demo ? (child.memberId === 'manman' ? '76%' : '53%') : Math.min(100, Math.max(8, (parseFloat(child.stats.weight) || 0) * 4)) + '%');
    const bmiHTML = growthBmiHTML(child);
    const measureNote = child.demo
      ? '下次体检建议在 2027 年 3 月。生长曲线记录在「' + child.name + '身高体重记录」中。'
      : (member.birthday ? '生日：' + memberBirthdayText(member) + '。点「记录」添加每次测量的身高体重。' : '在成员编辑里补充生日后，这里会显示年龄。');

    const healthSection = renderHealthSection(child, member);
    const healthAlert = (function () {
      const records = healthEvents.filter(function (r) { return r.memberId === child.memberId; });
      const plan = computeHealthPlan(member, records);
      if (!plan) return '';
      const pending = plan.pendingShots.length + plan.pendingCheckups.length;
      if (!pending) return '';
      const today = todayISO();
      const overdueCheck = plan.pendingCheckups
        .filter(function (c) { return c.dueOn < today; })
        .sort(function (a, b) { return b.dueOn.localeCompare(a.dueOn); })[0];
      const overdueShot = plan.pendingShots
        .filter(function (shot) { return !shot.optional && shot.dueOn < today; })
        .sort(function (a, b) { return b.dueOn.localeCompare(a.dueOn); })[0];
      let line = '';
      if (overdueCheck) {
        line = overdueCheck.title + ' 已过 ' + Math.abs(daysUntil(overdueCheck.dueOn)) + ' 天';
      } else if (overdueShot) {
        line = overdueShot.title + ' 第 ' + overdueShot.dose + ' 剂已过 ' + Math.abs(daysUntil(overdueShot.dueOn)) + ' 天';
      } else if (plan.nextRequiredShot) {
        line = '下一针：' + plan.nextRequiredShot.title + ' · ' + formatDate(plan.nextRequiredShot.dueOn);
      } else if (plan.nextCheckup) {
        line = '下次体检：' + plan.nextCheckup.title + ' · ' + formatDate(plan.nextCheckup.dueOn);
      } else {
        line = '还有 ' + pending + ' 项待办';
      }
      return '<button class="growth-health-alert" type="button" data-action="scroll-health">' +
        '<span class="growth-health-alert-icon">' + icon('shield', 16) + '</span>' +
        '<span class="growth-health-alert-copy"><strong>疫苗与儿保 · ' + pending + ' 项待办</strong><small>' + esc(line) + '</small></span>' +
        '<span class="growth-health-alert-arrow">' + icon('chevron-right', 14) + '</span>' +
      '</button>';
    })();
    const healthPlanSide = computeHealthPlan(member, healthEvents.filter(function (r) { return r.memberId === child.memberId; }));
    const albumStyle = child.cover ? '' : ' style="background:linear-gradient(135deg,' + member.color + ',' + member.soft + ')"';
    const albumImg = child.cover ? '<img src="' + esc(child.cover) + '" alt="" loading="lazy" onerror="this.remove()">' : '';
    const albumButton = child.demo
      ? '<button class="btn" type="button" data-action="demo-link" data-context="百度网盘相册">' + icon('external', 12) + '打开相册</button>'
      : '<button class="btn" type="button" data-view="library">' + icon('library', 12) + '去资料库看看</button>';
    const albumCaption = child.demo
      ? child.stats.photos + ' 张照片 · 由百度网盘托管'
      : child.stats.records + ' 份成长资料 · 家庭资料库';

    const headerAlbum = child.demo
      ? '<button class="btn btn-outline" type="button" data-action="demo-link" data-context="成长网盘相册">' + icon('external', 15) + '网盘相册</button>'
      : '<button class="btn btn-outline" type="button" data-view="library">' + icon('library', 15) + '资料库</button>';
    const timelineMore = child.demo
      ? '<button class="link-more" type="button" data-action="demo-link" data-context="全部成长记录">全部 ' + child.milestones.length + ' 条 ' + icon('arrow-right', 12) + '</button>'
      : '<button class="link-more" type="button" data-view="library">资料库 ' + icon('arrow-right', 12) + '</button>';

    const coverPhoto = heroSrc
      ? '<img src="' + esc(heroSrc) + '" alt="' + esc(child.name) + '" onerror="this.remove()">'
      : '<span class="growth-cover-initial">' + esc(member.initial) + '</span>';
    const bmiInfo = growthBmiInfo(child);
    const bmiValue = bmiInfo ? (Math.round(bmiInfo.bmi * 10) / 10).toFixed(1) : '—';
    const bmiStatus = bmiInfo && bmiInfo.status ? bmiInfo.status : '';
    const heightDisplay = child.stats.height && child.stats.height !== '—' ? esc(child.stats.height) + '<i>cm</i>' : '—';
    const weightDisplay = child.stats.weight && child.stats.weight !== '—' ? esc(child.stats.weight) + '<i>kg</i>' : '—';
    const miniStats = [
      { value: child.stats.records, label: '条动态', target: '.growth-moments' },
      { value: photoStat, label: '张照片', target: '.photo-wall' },
      { value: child.stats.videos, label: '段视频', target: '.growth-moments' }
    ];
    const todoNow = new Date();
    const todoCutoff = new Date(todoNow.getFullYear(), todoNow.getMonth(), todoNow.getDate() + 30);
    const todoCutoffISO = isoFromDate(todoCutoff);
    const todoItems = [];
    if (healthPlanSide) {
      healthPlanSide.pendingShots.forEach(function (shot) {
        if (shot.dueOn > todoCutoffISO) return;
        todoItems.push({
          type: shot.optional ? '自费建议' : '疫苗',
          title: shot.title + (shot.dose ? ' 第 ' + shot.dose + ' 剂' : ''),
          date: shot.dueOn,
          action: 'health'
        });
      });
      healthPlanSide.pendingCheckups.forEach(function (checkup) {
        if (checkup.dueOn > todoCutoffISO) return;
        todoItems.push({ type: '儿保体检', title: checkup.title, date: checkup.dueOn, action: 'health' });
      });
    }
    notes.forEach(function (note) {
      const next = noteNextRemind(note);
      if (!next) return;
      const when = new Date(next.at);
      if (isNaN(when.getTime())) return;
      const day = new Date(when.getFullYear(), when.getMonth(), when.getDate());
      if (day > todoCutoff) return;
      todoItems.push({
        type: '笔记',
        title: note.title,
        date: isoFromDate(day),
        action: 'note',
        id: note.id
      });
    });
    assets.forEach(function (asset) {
      if (!asset.expiry || asset.expiry > todoCutoffISO) return;
      todoItems.push({ type: '资料到期', title: asset.title, date: asset.expiry, action: 'asset', id: asset.id });
    });
    const todoToday = todayISO();
    todoItems.sort(function (a, b) { return a.date.localeCompare(b.date); });
    const todoOverdueCount = todoItems.filter(function (item) { return item.date < todoToday; }).length;
    const coverTodos = '<div class="cover-card cover-card-todos' + (todoOverdueCount ? ' has-overdue' : '') + '">' +
      '<div class="cover-card-head"><strong>待办提醒</strong><span class="cover-todos-meta">' +
        (todoOverdueCount ? '<em>' + todoOverdueCount + ' 项已逾期</em> · ' : '') +
        '近 30 天 ' + todoItems.length + ' 项</span></div>' +
      '<div class="cover-card-body">' +
        (todoItems.length
          ? '<ol class="cover-todo-list">' + todoItems.slice(0, 6).map(function (item, index) {
              const overdue = item.date < todoToday;
              const overdueDays = overdue ? Math.abs(daysUntil(item.date)) : 0;
              let attrs = ' data-action="scroll-health"';
              if (item.action === 'note') attrs = ' data-action="open-note" data-note-id="' + esc(item.id) + '"';
              if (item.action === 'asset') attrs = ' data-action="open-asset" data-asset-id="' + esc(item.id) + '"';
              return '<li><button class="cover-todo-row' + (overdue ? ' is-overdue' : '') + '" type="button"' + attrs + '>' +
                '<span class="cover-todo-index">' + (index + 1) + '</span>' +
                '<span class="cover-todo-main"><strong>' + esc(item.title) + '</strong><small>' + esc(item.type) + ' · ' + esc(formatDate(item.date)) + '</small></span>' +
                (overdue
                  ? '<span class="cover-todo-overdue">逾期 ' + overdueDays + ' 天</span>'
                  : '<span class="cover-todo-date">' + esc(formatDate(item.date)) + '</span>') +
              '</button></li>';
            }).join('') + '</ol>'
          : '<p class="cover-todos-empty">未来 30 天没有待办。</p>') +
      '</div>' +
      (todoItems.length ? '<div class="cover-card-foot"><button class="text-link cover-todos-more" type="button" data-action="reminder-center">打开提醒中心 ' + icon('arrow-right', 11) + '</button></div>' : '') +
    '</div>';
    const trendCard = '<div class="cover-card cover-card-trend">' +
      '<div class="cover-card-head"><strong>生长趋势</strong></div>' +
      '<div class="cover-card-body">' +
        '<div class="measure-row"><div class="measure-head"><span>身高</span><strong>' + heightText + '</strong></div><div class="measure-track"><span style="width:' + heightWidth + '"></span></div></div>' +
        '<div class="measure-row"><div class="measure-head"><span>体重</span><strong>' + weightText + '</strong></div><div class="measure-track amber"><span style="width:' + weightWidth + '"></span></div></div>' +
        bmiHTML +
        '<div class="measure-note">' + esc(measureNote) + '</div>' +
      '</div>' +
    '</div>';
    const historyCard = '<div class="cover-card cover-card-history">' +
      '<div class="cover-card-head"><strong>历史记录</strong>' +
        (cloudReady ? '<button class="btn btn-primary btn-sm" type="button" data-action="add-measure" data-owner="' + esc(child.memberId) + '">' + icon('plus', 12) + '记录一次</button>' : '') +
      '</div>' +
      '<div class="cover-card-body">' +
        (measures.length
          ? '<div class="measure-timeline">' + measureRows + '</div>'
          : '<div class="measure-empty">还没有身高体重记录。</div>') +
      '</div>' +
    '</div>';
    const coverContent = '<div class="growth-cover-content">' + coverTodos + trendCard + historyCard + '</div>';
    const growthCover = '<section class="growth-cover" style="--member-soft:' + member.soft + ';--member-color:' + member.color + '">' +
      '<div class="growth-cover-top">' +
        '<div class="growth-cover-photo">' + coverPhoto + '</div>' +
        '<div class="growth-cover-copy">' +
          '<div class="growth-kicker">' + icon('sprout', 13) + ' LITTLE MOMENTS, BIG YEARS</div>' +
          '<h1>' + esc(child.name) + '的成长册<span>' + (yearNumber ? '第 ' + yearNumber + ' 年' : '正在长大') + '</span></h1>' +
          '<p class="growth-intro">' + esc(child.intro) + '</p>' +
          birthHTML +
        '</div>' +
      '</div>' +
      '<div class="growth-cover-stats">' +
        '<div class="cover-stat-minis">' +
          miniStats.map(function (item) {
            return '<button class="cover-stat cover-stat-mini" type="button" data-action="scroll-to" data-target="' + esc(item.target) + '"><strong>' + esc(String(item.value)) + '</strong><span>' + esc(item.label) + '</span></button>';
          }).join('') +
        '</div>' +
        '<button class="cover-stat cover-stat-growth" type="button" data-action="scroll-to" data-target=".cover-card-trend">' +
          '<span class="cover-growth-label">' + icon('sprout', 12) + ' 当前生长</span>' +
          '<strong>' + heightDisplay + '<em>·</em>' + weightDisplay + '</strong>' +
          '<span class="cover-growth-meta">BMI ' + esc(bmiValue) + (bmiStatus ? ' · ' + esc(bmiStatus) : '') + '</span>' +
        '</button>' +
      '</div>' +
      coverContent +
      '<div class="growth-cover-actions">' +
        '<button class="btn btn-primary" type="button" data-action="add-growth" data-owner="' + esc(child.memberId) + '">' + icon('plus', 15) + '记录这一刻</button>' +
        (child.demo
          ? '<button class="btn btn-outline" type="button" data-action="demo-link" data-context="成长网盘相册">' + icon('image', 15) + '查看全部资料</button>'
          : '<button class="btn btn-outline" type="button" data-action="growth-materials" data-owner="' + esc(child.memberId) + '">' + icon('library', 15) + '查看全部资料</button>') +
      '</div>' +
    '</section>';

    return '' +
      '<div class="page-head">' +
        '<div class="page-title-block">' +
          '<div class="page-eyebrow">GROWTH · KEPT WITH CARE</div>' +
          '<h1 class="page-title">成长时光 <em>/</em> 把长大慢慢收藏</h1>' +
          '<p class="page-sub">以时间线串起照片、视频和第一次。原片在网盘或家庭私有空间，这里保存故事与索引。</p>' +
        '</div>' +
      '</div>' +
      '<div class="child-switch" aria-label="选择孩子">' + childChips + '</div>' +
      growthCover +
      photoWall +
      healthSection +
      '<section class="growth-moments">' +
        '<div class="growth-moments-head"><div><h2>成长里程碑</h2><p>按时间倒序 · 已发布的成长动态</p></div></div>' +
        '<div class="growth-moments-body">' +
          (child.milestones.length
            ? '<div class="timeline">' + milestones + '</div>' + timelineMoreBtn
            : timeline) +
        '</div>' +
        '<div class="growth-moments-foot">' +
          '<button class="btn btn-outline btn-sm" type="button" data-action="growth-materials" data-owner="' + esc(child.memberId) + '">' + icon('library', 13) + '查看全部成长资料 ' + icon('arrow-right', 11) + '</button>' +
        '</div>' +
      '</section>';
  }

  /* ---------- Family ---------- */

  function renderFamily() {
    const realMembers = members.filter((m) => m.role !== 'shared');
    const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
    const canManage = cloudReady && typeof window.FVCloud.canManageMembers === 'function' && window.FVCloud.canManageMembers();
    const familyName = (DATA.family && DATA.family.name) || '家庭空间';
    const adminCount = realMembers.filter((m) => m.role === 'owner' || m.role === 'admin').length;
    const memberCards = realMembers.map((m) => {
      const count = countByMember(m.id);
      const info = growthBirthInfo(m);
      const birthMeta = info
        ? '<div class="member-birth-meta">' +
            (info.constellation ? '<span>' + esc(info.constellation) + '</span>' : '') +
            (info.ageText ? '<span>' + esc(info.ageText) + '</span>' : '') +
            (info.nextDays !== null
              ? '<span class="is-accent">' + (info.nextDays === 0 ? '今天生日' : '距生日 ' + info.nextDays + ' 天') + '</span>'
              : '') +
          '</div>'
        : '';
      return '<article class="member-card" style="--member-color:' + m.color + '">' +
        '<div class="member-card-top">' +
          '<span class="avatar avatar-xl" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>' +
          '<span class="member-card-tools">' +
            '<span class="member-role-badge">' + esc(m.inHousehold === false ? '亲人' : ROLE[m.role]) + '</span>' +
            (canManage && cloudReady && !m.linkedUserId && m.inHousehold !== false
              ? '<button class="member-edit-btn" type="button" data-action="create-member-account" data-member-id="' + esc(m.id) + '" aria-label="为 ' + esc(m.name) + ' 创建登录账号" title="创建登录账号">' + icon('key', 12) + '</button>' +
                '<button class="member-edit-btn" type="button" data-action="invite-member" data-member-id="' + esc(m.id) + '" aria-label="邀请 ' + esc(m.name) + '" title="已有账号时生成邀请链接">' + icon('link', 12) + '</button>'
              : '') +
            (canManage ? '<button class="member-edit-btn" type="button" data-action="edit-member" data-member-id="' + esc(m.id) + '" aria-label="编辑 ' + esc(m.name) + '">' + icon('edit', 12) + '</button>' : '') +
            (canManage && cloudReady && m.linkedUserId && m.role !== 'owner' &&
              m.id !== (DATA.currentUser && DATA.currentUser.memberId) &&
              !((DATA.currentUser && DATA.currentUser.roleKey) === 'admin' && m.role === 'admin')
              ? '<button class="member-edit-btn" type="button" data-action="manage-role" data-member-id="' + esc(m.id) + '" aria-label="设置 ' + esc(m.name) + ' 的角色">' + icon('shield', 12) + '</button>'
              : '') +
          '</span>' +
        '</div>' +
        '<div class="member-name">' + esc(m.name) + '</div>' +
        '<div class="member-relation">' + esc(m.relation) + (m.birthday ? ' · ' + esc(memberBirthdayText(m)) : '') + (m.bloodType ? ' · 血型 ' + esc(m.bloodType === 'unknown' ? '未知' : m.bloodType) : '') + '</div>' +
        birthMeta +
        (m.inHousehold === false
          ? '<div class="member-relative-note">' + icon('bell', 11) + ' 仅用于生日提醒</div>'
          : '<div class="member-stats"><span class="member-stat"><strong>' + count + '</strong><span>份资料</span></span><span class="member-stat"><strong>' + m.storage + '<span style="font-size:8px"> MB</span></strong><span>存储占用</span></span></div>') +
        '<div class="member-foot"><span><i class="member-status-dot"></i>' + (m.inHousehold === false ? '亲人' : '已加入') + '</span><span>' + esc(m.joined) + '</span></div>' +
      '</article>';
    }).join('');

    const settings = [
      { key: 'memberAdd', icon: 'upload-cloud', title: '成员可添加资料', desc: '家庭成员可上传文件、添加网盘链接' },
      { key: 'privateLinks', icon: 'link', title: '网盘链接仅成员可见', desc: '索引与提取码不公开，不参与搜索引擎收录' },
      { key: 'expiryReminder', icon: 'bell', title: '到期前 30 天提醒', desc: '证件、保单与合同到期时通知管理员' },
      { key: 'deviceVerify', icon: 'shield', title: '新设备登录验证', desc: '预留能力：后续接陌生设备校验，当前不生效' }
    ];

    const settingRows = settings.map((s) =>
      '<div class="setting-row">' +
        '<span class="setting-icon">' + icon(s.icon, 15) + '</span>' +
        '<span class="setting-copy"><strong>' + esc(s.title) + '</strong><small>' + esc(s.desc) + '</small></span>' +
        '<button class="toggle ' + (state.familyToggles[s.key] ? 'is-on' : '') + '" type="button" role="switch" aria-checked="' + (state.familyToggles[s.key] ? 'true' : 'false') + '" data-action="toggle-setting" data-setting="' + esc(s.key) + '" aria-label="' + esc(s.title) + '"' + (canManage ? '' : ' disabled') + '></button>' +
      '</div>'
    ).join('');

    const maxStorage = householdMembers().reduce((max, m) => Math.max(max, Number(m.storage) || 0), 1);
    const storageRows = householdMembers().map((m) =>
      '<div class="member-storage-row" style="--member-color:' + m.color + '">' +
        '<span class="avatar" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>' +
        '<span class="member-storage-main"><span class="member-storage-head"><strong>' + esc(m.name) + '</strong><span>' + m.storage + ' MB</span></span><span class="member-storage-track"><i style="width:' + Math.round((m.storage / maxStorage) * 100) + '%"></i></span></span>' +
      '</div>'
    ).join('');

    const activitySeed = cloudReady
      ? (assets.length
        ? assets.slice(0, 4).map((a) => ({
          icon: 'plus',
          text: memberFor(a.ownerId).name + ' 归档了「' + a.title + '」',
          time: formatRelative(a.createdAt)
        }))
        : [{ icon: 'note', text: '还没有归档动态', time: '等待第一份资料' }])
      : [{ icon: 'note', text: '还没有归档动态', time: '等待第一份资料' }];
    const activities = activitySeed.map((item) =>
      '<div class="activity-row"><span class="activity-icon">' + icon(item.icon, 13) + '</span><span class="activity-copy"><strong>' + esc(item.text) + '</strong><small>家庭空间动态</small></span><span class="activity-time">' + esc(item.time) + '</span></div>'
    ).join('');

    const invitePanel = '<div class="family-panel">' +
      '<div class="family-panel-head"><div class="family-panel-title">' + icon('users', 15) + ' 邀请新成员</div><span class="pill pill-green">' + adminCount + ' 位管理员</span></div>' +
      (cloudReady
        ? '<p class="family-panel-sub">在成员卡片上点「邀请」生成链接；对方已有登录账号时，打开链接登录后会自动加入并绑定为该成员。新成员账号请先在 Supabase 后台创建。邀请 48 小时内有效。</p>' +
          '<div class="invite-row">' +
            '<span class="invite-row-icon">' + icon('users', 14) + '</span>' +
            '<div><strong>添加成员档案</strong><small>孩子、长辈都可以，不需要登录账号</small></div>' +
            (canManage ? '<button class="btn btn-sm btn-primary" type="button" data-action="add-member">添加</button>' : '') +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;margin-top:12px;color:var(--faint);font-size:8px">' + icon('shield', 11) + ' 添加、编辑与删除仅管理员可用</div>'
        : '<p class="family-panel-sub">邀请链接 48 小时内有效。对方加入后，默认拥有只读权限，管理员可再调整。</p>' +
          '<div class="invite-row">' +
            '<span class="invite-row-icon">' + icon('link', 14) + '</span>' +
            '<div><strong>复制邀请链接</strong><small>通过微信发送给家人 · 48 小时后自动失效</small></div>' +
            '<button class="btn btn-sm btn-primary" type="button" data-action="invite">复制</button>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;margin-top:12px;color:var(--faint);font-size:8px">' + icon('shield', 11) + ' 成员需通过邮箱验证后才能访问加密包</div>') +
    '</div>';

    const familyHeroPhoto = '<div class="family-hero-photo family-hero-photo--placeholder">' +
        '<div class="family-photo-fallback">' +
          '<div class="avatar-group">' +
            realMembers.map((m) => '<span class="avatar" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>').join('') +
          '</div>' +
          '<strong>' + esc(familyName) + '</strong>' +
          '<small>照片和资料只在家庭成员之间流转</small>' +
        '</div>' +
        '<span class="family-photo-note">' + icon('lock', 10) + ' 仅家庭成员可见</span>' +
      '</div>';

    return '' +
      '<div class="page-head">' +
        '<div class="page-title-block">' +
          '<div class="page-eyebrow">FAMILY · SHARED WITH TRUST</div>' +
          '<h1 class="page-title">家庭成员 <em>/</em> 一起守护的事</h1>' +
          '<p class="page-sub">每位成员都有自己的资料归属与访问边界。共同资料全员可见，敏感文件仅管理员可取。</p>' +
        '</div>' +
        '<div class="page-actions">' +
          '<button class="btn btn-outline" type="button" data-action="open-index">' + icon('spark-index', 15) + '导出家庭索引</button>' +
          (canManage
            ? '<button class="btn btn-primary" type="button" data-action="add-member">' + icon('plus', 16) + '添加成员</button>'
            : (cloudReady ? '' : '<button class="btn btn-primary" type="button" data-action="invite">' + icon('users', 16) + '邀请成员</button>')) +
        '</div>' +
      '</div>' +
      '<section class="family-hero">' +
        '<div class="family-hero-copy">' +
          '<div class="family-kicker">' + icon('family', 13) + ' ONE FAMILY, ONE ARCHIVE</div>' +
          '<h2>' + householdMembers().length + ' 个人，<br>一本共同的<em>家史</em>。</h2>' +
          '<p>从出生证明到第一幅画，从工资流水到项目复盘。资料各归其位，也在需要的时候，被家人稳稳接住。</p>' +
          '<div class="family-hero-bottom">' +
            '<div class="avatar-group">' + realMembers.map((m) => '<span class="avatar" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>').join('') + '</div>' +
            '<div class="family-hero-meta"><strong>' + householdMembers().length + ' 位家人</strong> · ' + members.filter(function (m) { return m.inHousehold === false; }).length + ' 位亲人 · ' + adminCount + ' 位管理员<br>共同维护 ' + assets.length + ' 份资料</div>' +
          '</div>' +
          '<div class="family-hero-actions">' +
            (canManage
              ? '<button class="btn btn-cream" type="button" data-action="add-member">' + icon('plus', 15) + '添加家庭成员</button>'
              : (cloudReady ? '' : '<button class="btn btn-cream" type="button" data-action="invite">' + icon('plus', 15) + '邀请家人加入</button>')) +
            '<button class="btn btn-dark-outline" type="button" data-action="demo-link" data-context="家庭相册">' + icon('image', 15) + '家庭相册</button>' +
          '</div>' +
        '</div>' +
        familyHeroPhoto +
      '</section>' +
      '<section class="family-section">' +
        '<div class="section-head"><div class="section-title-wrap"><div class="section-eyebrow">MEMBERS</div><h2 class="section-title">成员与归属 <span class="section-count">' + realMembers.length + ' 人</span></h2></div><span class="section-sub">' + (cloudReady ? '资料按归属人管理' : '资料按归属人管理，也可以设为全家共享') + '</span></div>' +
        '<div class="member-grid">' + memberCards + '</div>' +
      '</section>' +
      '<div class="family-content-grid">' +
        '<div class="family-panel">' +
          '<div class="family-panel-head"><div class="family-panel-title">' + icon('shield', 15) + ' 共享与安全</div><span class="pill pill-green">' + icon('lock', 9) + '已加密传输</span></div>' +
          '<p class="family-panel-sub">这些设置对所有成员生效，修改后会记录在家庭日志中。</p>' +
          settingRows +
        '</div>' +
        '<div class="family-panel">' +
          '<div class="family-panel-head"><div class="family-panel-title">' + icon('cloud', 15) + ' 存储用量</div><span class="pill">Supabase · 1 GB</span></div>' +
          '<p class="family-panel-sub">加密包和普通文件会占用空间，网盘文件保留在百度网盘，不重复占用。</p>' +
          '<div class="member-storage-list">' + storageRows + '</div>' +
          '<div class="storage-total-row"><span>已使用 ' + DATA.storage.usedMb + ' MB · ' + DATA.storage.encryptedCount + ' 个加密包' + ((DATA.storage.fileCount || 0) ? ' · ' + DATA.storage.fileCount + ' 个普通文件' : '') + '</span><strong>剩余 ' + Math.max(0, Math.round((DATA.storage.totalMb - DATA.storage.usedMb) * 10) / 10) + ' MB</strong></div>' +
          '<div class="invite-row">' +
            '<span class="invite-row-icon">' + icon('upload-cloud', 14) + '</span>' +
            '<div><strong>空间不够时</strong><small>可清理旧版加密包，或把大文件继续放在网盘</small></div>' +
            '<button class="btn btn-sm btn-outline" type="button" data-action="manage-storage">管理</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="family-content-grid" style="margin-top:16px">' +
        '<div class="family-panel">' +
          '<div class="family-panel-head"><div class="family-panel-title">' + icon('clock', 15) + ' 最近动态</div><span class="pill">仅家庭可见</span></div>' +
          '<p class="family-panel-sub">最近 7 天，家庭空间发生了这些变化。</p>' +
          '<div class="activity-list">' + activities + '</div>' +
        '</div>' +
        invitePanel +
      '</div>';
  }

  /* ---------- Member editor ---------- */

  function openMemberEditor(memberId) {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('请先登录，再管理家庭成员', 'warn');
      return;
    }
    if (!window.FVCloud.canManageMembers()) {
      showToast('只有家庭管理员可以管理成员', 'warn');
      return;
    }
    const member = memberId ? members.find((m) => m.id === memberId) : null;
    const maxSort = members.reduce((max, m) => Math.max(max, m.sortOrder || 0), 0);
    const first = MEMBER_COLORS[0];
    const birthParts = member && member.birthday ? String(member.birthday).split('-').map(Number) : null;
    state.memberEdit = {
      id: member ? member.id : null,
      color: member ? member.color : first.color,
      soft: member ? member.soft : first.soft,
      isSelf: !!(member && member.linkedUserId),
      sortOrder: member ? (member.sortOrder || 0) : maxSort + 10,
      calendar: member && member.birthdayCalendar === 'lunar' ? 'lunar' : 'gregorian',
      lunarYear: birthParts ? birthParts[0] : new Date().getFullYear(),
      lunarMonth: birthParts ? birthParts[1] : 1,
      lunarDay: birthParts ? birthParts[2] : 1,
      lunarLeap: !!(member && member.birthdayIsLeap)
    };
    state.memberBusy = false;
    setLayer(memberModalHTML(member), true, '#memberName');
  }

  function openMeasureEditor(recordId, memberId) {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('登录后才能记录身高体重', 'warn');
      return;
    }
    const record = recordId ? growthRecords.find((r) => r.id === recordId) : null;
    const owner = record ? record.memberId : (memberId || state.growthChild);
    const member = members.find((m) => m.id === owner);
    if (!member) {
      showToast('请先在家庭成员里添加孩子', 'warn');
      return;
    }
    state.measureEdit = { id: record ? record.id : null, memberId: owner };
    state.measureBusy = false;
    const now = new Date();
    const iso = now.getFullYear() + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0');
    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal measure-modal" role="dialog" aria-modal="true" aria-label="记录身高体重">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">MEASUREMENT · ' + esc(member.name) + '</div>' +
            '<h2 class="modal-title">' + (record ? '修改记录' : '记录身高体重') + '</h2>' +
            '<p class="modal-sub">填写当天测量的数据，留空的项目不会显示。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<div class="form-grid">' +
              '<label class="field"><span>测量日期</span>' +
                '<input class="input" type="date" id="measureDate" value="' + esc(record ? record.recordedOn : iso) + '" /></label>' +
              '<label class="field"><span>身高（cm）</span>' +
                '<input class="input" type="number" id="measureHeight" step="0.1" min="0" max="250" inputmode="decimal" value="' + (record && record.height != null ? esc(String(record.height)) : '') + '" placeholder="例如 96.5" /></label>' +
              '<label class="field"><span>体重（kg）</span>' +
                '<input class="input" type="number" id="measureWeight" step="0.1" min="0" max="300" inputmode="decimal" value="' + (record && record.weight != null ? esc(String(record.weight)) : '') + '" placeholder="例如 14.2" /></label>' +
              '<label class="field field-span-2"><span>备注（可选）</span>' +
                '<input class="input" type="text" id="measureNote" maxlength="500" value="' + esc(record ? record.note : '') + '" placeholder="例如：幼儿园体检" /></label>' +
            '</div>' +
          '</div>' +
          '<footer class="modal-foot">' +
            (record ? '<button class="btn btn-ghost" type="button" data-action="measure-delete">删除</button>' : '') +
            '<button class="btn btn-primary" type="button" data-action="measure-save">保存</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true,
      '#measureHeight'
    );
  }

  function openGrowthMomentEditor(ownerId) {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('登录后才能记录成长片刻', 'warn');
      return;
    }
    const member = (ownerId && members.find(function (m) { return m.id === ownerId; })) ||
      members.find(function (m) { return m.id === state.growthChild; }) ||
      members.find(function (m) { return m.isChild; });
    if (!member) {
      showToast('请先在家庭成员里添加孩子', 'warn');
      return;
    }
    const growthCat = categories.find(function (c) {
      return c.slug === 'growth' || c.name === '教育成长';
    }) || categories[0];
    if (!growthCat) {
      showToast('还没有可用的分类', 'warn');
      return;
    }
    state.growthMomentOwner = member.id;
    state.growthMomentCategory = growthCat.id;
    state.growthBusy = false;
    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal growth-moment-modal" role="dialog" aria-modal="true" aria-label="发一条成长动态">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">GROWTH MOMENT · ' + esc(member.name) + '</div>' +
            '<h2 class="modal-title">发一条成长动态</h2>' +
            '<p class="modal-sub">像发朋友圈一样，写下这一刻；照片或视频可以多选。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<label class="field growth-compose-text"><textarea class="textarea" id="growthMomentDesc" rows="5" maxlength="2000" placeholder="这一刻，发生了什么？"></textarea></label>' +
            '<div class="growth-compose-row">' +
              '<label class="growth-compose-files" for="growthMomentFiles">' + icon('image', 16) + '照片 / 视频' +
                '<input type="file" id="growthMomentFiles" accept="image/*,video/*" multiple hidden />' +
              '</label>' +
              '<label class="growth-compose-date"><span>日期</span><input class="input" type="date" id="growthMomentDate" value="' + esc(todayISO()) + '" /></label>' +
            '</div>' +
            '<p class="field-hint">不选照片也可以只发文字；上传后会存进家庭私有空间，同时出现在照片墙。</p>' +
          '</div>' +
          '<footer class="modal-foot">' +
            '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
            '<button class="btn btn-primary" type="button" data-action="growth-moment-save">发表</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true,
      '#growthMomentDesc'
    );
  }

  function openMedicalEditor(recordId, memberId) {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('登录后才能记录就诊', 'warn');
      return;
    }
    const record = recordId
      ? medicalRecords.find(function (r) { return r.id === recordId; })
      : null;
    if (recordId && !record) return;
    const ownerId = record ? record.memberId : (memberId || state.growthChild);
    const member = members.find(function (m) { return m.id === ownerId; });
    if (!member) { showToast('请先选择孩子成员', 'warn'); return; }
    state.medicalEdit = { id: record ? record.id : null, memberId: ownerId };
    state.medicalBusy = false;
    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal" role="dialog" aria-modal="true" aria-label="' + (record ? '编辑就诊记录' : '记录一次就诊') + '">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">MEDICAL · ' + esc(member.name) + '</div>' +
            '<h2 class="modal-title">' + (record ? '编辑就诊记录' : '记录一次就诊') + '</h2>' +
            '<p class="modal-sub">记下时间、医院和诊断，之后找起来更方便。</p>' +
          '</header>' +
          '<div class="modal-body"><div class="form-grid">' +
            '<label class="field"><span>就诊日期</span><input class="input" type="date" id="medicalDate" value="' + esc(record ? record.visitedOn : todayISO()) + '" /></label>' +
            '<label class="field"><span>诊断 / 症状</span><input class="input" id="medicalTitle" type="text" maxlength="160" value="' + esc(record ? record.title : '') + '" placeholder="例如：发热、咳嗽" /></label>' +
            '<label class="field"><span>医院</span><input class="input" id="medicalHospital" type="text" maxlength="120" value="' + esc(record ? record.hospital : '') + '" placeholder="例如：南沙区妇幼保健院" /></label>' +
            '<label class="field"><span>医生</span><input class="input" id="medicalDoctor" type="text" maxlength="60" value="' + esc(record ? record.doctor : '') + '" placeholder="可选" /></label>' +
            '<label class="field field-span-2"><span>备注</span><textarea class="textarea" id="medicalNotes" rows="4" maxlength="2000" placeholder="用药、检查结果、复诊时间…">' + esc(record ? record.notes : '') + '</textarea></label>' +
          '</div></div>' +
          '<footer class="modal-foot">' +
            (record ? '<button class="btn btn-ghost member-delete" type="button" data-action="medical-delete">删除</button>' : '') +
            '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
            '<button class="btn btn-primary" type="button" data-action="medical-save">保存</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true,
      '#medicalTitle'
    );
  }

  function openHealthChoice(payload) {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('登录后才能记录', 'warn');
      return;
    }
    const member = members.find(function (m) { return m.id === payload.memberId; });
    const isCheckup = payload.kind === 'checkup';
    const label = payload.title + (payload.dose ? ' · 第 ' + payload.dose + ' 剂' : '');
    state.healthChoice = payload;
    state.healthChoiceBusy = false;
    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal health-choice-modal" role="dialog" aria-modal="true" aria-label="确认接种">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">' + (isCheckup ? 'CHECKUP' : 'VACCINE') + ' · ' + esc(member ? member.name : '') + '</div>' +
            '<h2 class="modal-title">' + (isCheckup ? '这次体检做了吗？' : '这一针接种了吗？') + '</h2>' +
            '<p class="modal-sub">' + esc(label) + ' · 计划 ' + esc(formatDate(payload.date)) + '</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<p class="field-hint">选「已' + (isCheckup ? '完成' : '接种') + '」会记录并进入下一次提醒；选「暂不」会从待接种移除，不再提醒。</p>' +
          '</div>' +
          '<footer class="modal-foot">' +
            '<button class="btn btn-ghost" type="button" data-action="health-choice-no">暂不' + (isCheckup ? '体检' : '接种') + '</button>' +
            '<button class="btn btn-primary" type="button" data-action="health-choice-yes">已' + (isCheckup ? '完成' : '接种') + '</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true
    );
  }

  function openHealthEditor(input) {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('登录后才能记录疫苗和体检', 'warn');
      return;
    }
    const record = input && input.id
      ? healthEvents.find(function (r) { return r.id === input.id; })
      : null;
    const memberId = record ? record.memberId : ((input && input.memberId) || state.growthChild);
    const member = members.find(function (m) { return m.id === memberId; });
    if (!member) {
      showToast('请先在家庭成员里添加孩子', 'warn');
      return;
    }
    const kind = record ? record.kind : (input && input.kind === 'checkup' ? 'checkup' : 'vaccine');
    const title = record ? record.title : String((input && input.title) || '').trim();
    if (!title) return;
    const dose = record ? record.dose : (input && input.dose ? Number(input.dose) : null);
    const date = record ? record.givenOn : ((input && input.date) || todayISO());
    state.healthEdit = { id: record ? record.id : null, memberId: memberId, kind: kind, title: title, dose: dose };
    state.healthBusy = false;
    const kindLabel = kind === 'checkup' ? '儿保体检' : '疫苗接种';
    const label = title + (dose ? ' · 第 ' + dose + ' 剂' : '');
    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal measure-modal" role="dialog" aria-modal="true" aria-label="' + (record ? '修改' : '记录') + kindLabel + '">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">' + (kind === 'checkup' ? 'CHECKUP' : 'VACCINE') + ' · ' + esc(member.name) + '</div>' +
            '<h2 class="modal-title">' + (record ? '修改记录' : '记录' + kindLabel) + '</h2>' +
            '<p class="modal-sub">' + esc(label) + '</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<div class="form-grid">' +
              '<label class="field"><span>' + (kind === 'checkup' ? '体检日期' : '接种日期') + '</span>' +
                '<input class="input" type="date" id="healthDate" value="' + esc(date) + '" /></label>' +
              '<label class="field"><span>备注（可选）</span>' +
                '<input class="input" type="text" id="healthNote" maxlength="500" value="' + esc(record ? record.note : '') + '" placeholder="例如：黄阁镇社区卫生服务中心" /></label>' +
            '</div>' +
          '</div>' +
          '<footer class="modal-foot">' +
            (record ? '<button class="btn btn-ghost" type="button" data-action="health-delete">删除</button>' : '') +
            '<button class="btn btn-primary" type="button" data-action="health-save">保存</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true,
      '#healthDate'
    );
  }

  function openVaultPassphrase(asset) {
    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal" role="dialog" aria-modal="true" aria-label="输入加密口令">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">ENCRYPTED VAULT</div>' +
            '<h2 class="modal-title">输入加密口令</h2>' +
            '<p class="modal-sub">口令只在本机解密，不会上传或保存。忘记口令将无法恢复内容。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<label class="field"><span>口令</span>' +
              '<input class="input" id="vaultOpenPass" type="password" autocomplete="current-password" placeholder="输入加密时设置的口令" /></label>' +
          '</div>' +
          '<footer class="modal-foot">' +
            '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
            '<button class="btn btn-primary" type="button" data-action="vault-open-confirm" data-asset-id="' + esc(asset.id) + '">解密下载</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true,
      '#vaultOpenPass'
    );
  }

  function openInviteModal(invite, link) {
    const name = invite && invite.member_name ? invite.member_name : '这位家人';
    const expires = invite && invite.expires_at ? new Date(invite.expires_at) : null;
    const expiresText = expires && !isNaN(expires.getTime())
      ? expires.toLocaleString('zh-CN', { hour12: false })
      : '48 小时内';
    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal invite-modal" role="dialog" aria-modal="true" aria-label="邀请成员">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">FAMILY INVITE</div>' +
            '<h2 class="modal-title">邀请 ' + esc(name) + '</h2>' +
            '<p class="modal-sub">对方已有登录账号时，打开链接登录后会自动加入家庭并绑定为「' + esc(name) + '」；新账号请先在 Supabase 后台创建。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<div class="invite-code-box"><span>邀请码</span><strong>' + esc(invite.token) + '</strong></div>' +
            '<label class="invite-link-field"><span>邀请链接</span>' +
              '<div class="invite-link-row">' +
                '<input class="input" type="text" readonly value="' + esc(link) + '" id="inviteLinkInput" />' +
                '<button class="btn btn-primary" type="button" data-action="copy-invite-link" data-link="' + esc(link) + '">复制链接</button>' +
              '</div>' +
            '</label>' +
            '<div class="invite-modal-foot">' + icon('clock', 12) + ' 有效期至 ' + esc(expiresText) + ' · 仅可使用一次</div>' +
          '</div>' +
          '<footer class="modal-foot">' +
            '<button class="btn btn-ghost" type="button" data-action="copy-invite-code" data-code="' + esc(invite.token) + '">复制邀请码</button>' +
            '<button class="btn btn-primary" type="button" data-action="close-layer">完成</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true
    );
  }

  function memberModalHTML(member) {
    const editing = !!member;
    const isSelf = !!(member && member.linkedUserId);
    const hasPreset = MEMBER_COLORS.some((c) => c.color === state.memberEdit.color);
    const colors = MEMBER_COLORS.map((c, i) =>
      '<button type="button" class="member-color-dot' + (c.color === state.memberEdit.color ? ' is-active' : '') + '" ' +
        'style="--a:' + c.soft + ';--c:' + c.color + '" data-action="member-color" ' +
        'data-color="' + c.color + '" data-soft="' + c.soft + '" aria-label="头像颜色 ' + (i + 1) + '"></button>'
    ).join('') +
      '<label class="member-color-custom' + (hasPreset ? '' : ' is-active') + '" title="自定义颜色">' +
        '<input type="color" id="memberCustomColor" value="' + state.memberEdit.color + '" aria-label="自定义头像颜色" />' +
        '<span aria-hidden="true">+</span>' +
      '</label>';
    const relations = ['成员', '我', '爱人', '女儿', '儿子', '父亲', '母亲', '爷爷', '奶奶', '外公', '外婆', '其他'];
    if (member && member.relation && relations.indexOf(member.relation) === -1) {
      relations.unshift(member.relation);
    }
    const relationOptions = relations.map((r) =>
      '<option value="' + r + '"' + (member && member.relation === r ? ' selected' : '') + '>' + r + '</option>'
    ).join('');
    const bloodValue = member ? (member.bloodType || '') : '';
    const bloodOptions = [['', '未设置'], ['A', 'A 型'], ['B', 'B 型'], ['AB', 'AB 型'], ['O', 'O 型'], ['unknown', '未知']]
      .map(function (item) {
        return '<option value="' + item[0] + '"' + (bloodValue === item[0] ? ' selected' : '') + '>' + item[1] + '</option>';
      }).join('');

    const edit = state.memberEdit;
    const calendar = edit.calendar || 'gregorian';
    const nowYear = new Date().getFullYear();
    const yearOptions = [];
    for (let y = nowYear; y >= 1900; y -= 1) {
      yearOptions.push('<option value="' + y + '"' + (y === edit.lunarYear ? ' selected' : '') + '>' + y + ' 年</option>');
    }
    const monthOptions = Array.from({ length: 12 }, (_, i) => {
      const month = i + 1;
      const label = window.FVLunar ? window.FVLunar.formatLunarMonth(month) : month + ' 月';
      return '<option value="' + month + '"' + (month === edit.lunarMonth ? ' selected' : '') + '>' + label + '</option>';
    }).join('');
    const dayOptions = Array.from({ length: 30 }, (_, i) => {
      const day = i + 1;
      const label = window.FVLunar ? window.FVLunar.formatLunarDay(day) : day;
      return '<option value="' + day + '"' + (day === edit.lunarDay ? ' selected' : '') + '>' + label + '</option>';
    }).join('');
    const reminderPlan = (member && member.reminders && member.reminders.length)
      ? member.reminders
      : (window.FVLunar ? window.FVLunar.reminderPlan() : []);
    const reminderChips = reminderPlan.map((r) =>
      '<span class="pill">' + esc(reminderOffsetLabel(r.offset)) + ' · ' + esc(r.time || '09:00') + '</span>'
    ).join('');
    const gregorianValue = member && calendar === 'gregorian' ? member.birthday : '';

    return '<div class="modal-backdrop" data-action="backdrop-close">' +
      '<section class="modal" role="dialog" aria-modal="true" aria-labelledby="memberModalTitle">' +
        '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
        '<header class="modal-head">' +
          '<div class="modal-head-kicker">FAMILY MEMBER</div>' +
          '<h2 class="modal-title" id="memberModalTitle">' + (editing ? '编辑成员' : '添加一位家人') + '</h2>' +
          '<p class="modal-sub">成员会出现在资料归属人下拉里；勾选「孩子」后可关联成长时光。</p>' +
        '</header>' +
        '<form id="memberForm" novalidate>' +
          '<div class="modal-body"><div class="form-grid">' +
            '<div class="field field-span-2"><label for="memberName">姓名 <em>*</em></label><input class="input" id="memberName" name="name" type="text" maxlength="40" required value="' + esc(member ? member.name : '') + '" placeholder="例如：家人姓名" autocomplete="off" /></div>' +
            '<div class="field"><label for="memberRelation">关系</label><select class="select-input" id="memberRelation" name="relation">' + relationOptions + '</select></div>' +
            '<div class="field"><label for="memberInitial">头像字</label><input class="input" id="memberInitial" name="initial" type="text" maxlength="2" value="' + esc(member ? member.initial : '') + '" placeholder="留空取姓名首字" autocomplete="off" /></div>' +
            '<div class="field"><label for="memberBloodType">血型</label><select class="select-input" id="memberBloodType" name="bloodType">' + bloodOptions + '</select></div>' +
            '<div class="field field-span-2"><label>生日</label>' +
              '<div class="birthday-calendar-seg" role="tablist" aria-label="生日历法">' +
                '<button type="button" data-action="birthday-calendar" data-calendar="gregorian" role="tab" aria-selected="' + (calendar === 'gregorian') + '" class="' + (calendar === 'gregorian' ? 'is-active' : '') + '">公历</button>' +
                '<button type="button" data-action="birthday-calendar" data-calendar="lunar" role="tab" aria-selected="' + (calendar === 'lunar') + '" class="' + (calendar === 'lunar' ? 'is-active' : '') + '">农历</button>' +
              '</div>' +
              '<div class="birthday-wrap" id="birthdayGregorianWrap"' + (calendar === 'gregorian' ? '' : ' hidden') + '>' +
                '<input class="input" id="memberBirthday" name="birthday" type="date" value="' + esc(gregorianValue) + '" />' +
              '</div>' +
              '<div class="birthday-lunar" id="birthdayLunarWrap"' + (calendar === 'lunar' ? '' : ' hidden') + '>' +
                '<select class="select-input" id="lunarYear" name="lunarYear" aria-label="农历年">' + yearOptions.join('') + '</select>' +
                '<select class="select-input" id="lunarMonth" name="lunarMonth" aria-label="农历月">' + monthOptions + '</select>' +
                '<select class="select-input" id="lunarDay" name="lunarDay" aria-label="农历日">' + dayOptions + '</select>' +
                '<label class="lunar-leap"><input type="checkbox" id="lunarLeap" name="lunarLeap"' + (edit.lunarLeap ? ' checked' : '') + ' /> 闰月</label>' +
              '</div>' +
              '<div class="birthday-reminder-chips">' + reminderChips + '</div>' +
              '<span class="field-hint">设置生日后自动生成这三段提醒；农历生日会每年换算成对应公历。</span>' +
            '</div>' +
            '<div class="field field-span-2"><label>头像颜色</label><div class="member-color-row">' + colors + '</div></div>' +
            '<div class="field field-span-2"><label class="member-check"><input type="checkbox" name="isChild" ' + (member && member.isChild ? 'checked' : '') + ' /><span>这是孩子，关联「成长时光」</span></label></div>' +
          '</div></div>' +
          '<footer class="modal-foot">' +
            (editing && !isSelf
              ? '<button class="btn btn-ghost member-delete" type="button" data-action="delete-member" data-member-id="' + esc(member.id) + '">' + icon('trash', 13) + '删除成员</button>'
              : '<span class="foot-note">' + (isSelf ? '这是你的登录账号成员' : '保存后立即出现在归属人列表') + '</span>') +
            '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
            '<button class="btn btn-primary" type="submit">' + (editing ? '保存修改' : '添加成员') + '</button>' +
          '</footer>' +
        '</form>' +
      '</section>' +
    '</div>';
  }

  function setBirthdayCalendar(calendar) {
    const edit = state.memberEdit;
    if (!edit) return;
    const current = edit.calendar || 'gregorian';
    if (current === calendar) return;

    if (window.FVLunar && calendar === 'lunar') {
      const input = $('#memberBirthday', overlayRoot);
      const value = input && input.value;
      if (value) {
        const parts = value.split('-').map(Number);
        const lunar = window.FVLunar.solarToLunar(parts[0], parts[1], parts[2]);
        if (lunar) {
          edit.lunarYear = lunar.year;
          edit.lunarMonth = lunar.month;
          edit.lunarDay = lunar.day;
          edit.lunarLeap = lunar.isLeap;
        }
      }
    } else if (window.FVLunar && calendar === 'gregorian') {
      const year = Number(($('#lunarYear', overlayRoot) || {}).value);
      const month = Number(($('#lunarMonth', overlayRoot) || {}).value);
      const day = Number(($('#lunarDay', overlayRoot) || {}).value);
      const leap = !!($('#lunarLeap', overlayRoot) || {}).checked;
      if (year && month && day) {
        const iso = window.FVLunar.lunarToSolar(year, month, day, leap);
        const input = $('#memberBirthday', overlayRoot);
        if (iso && input) input.value = iso;
      }
    }

    edit.calendar = calendar;
    $$('.birthday-calendar-seg button', overlayRoot).forEach((btn) => {
      const active = btn.dataset.calendar === calendar;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    const gregorianWrap = $('#birthdayGregorianWrap', overlayRoot);
    const lunarWrap = $('#birthdayLunarWrap', overlayRoot);
    if (gregorianWrap) gregorianWrap.hidden = calendar !== 'gregorian';
    if (lunarWrap) lunarWrap.hidden = calendar !== 'lunar';
    const yearEl = $('#lunarYear', overlayRoot);
    if (yearEl) yearEl.value = String(edit.lunarYear);
    const monthEl = $('#lunarMonth', overlayRoot);
    if (monthEl) monthEl.value = String(edit.lunarMonth);
    const dayEl = $('#lunarDay', overlayRoot);
    if (dayEl) dayEl.value = String(edit.lunarDay);
    const leapEl = $('#lunarLeap', overlayRoot);
    if (leapEl) leapEl.checked = !!edit.lunarLeap;
  }

  function handleMemberSubmit(form) {
    if (state.memberBusy) return;
    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    if (!name) {
      showToast('请填写成员姓名', 'warn');
      const input = $('#memberName', overlayRoot);
      if (input) input.focus();
      return;
    }
    const edit = state.memberEdit || {};
    const calendar = edit.calendar === 'lunar' ? 'lunar' : 'gregorian';
    let birthday = null;
    let isLeap = false;
    if (calendar === 'lunar') {
      const year = Number(fd.get('lunarYear'));
      const month = Number(fd.get('lunarMonth'));
      const day = Number(fd.get('lunarDay'));
      isLeap = fd.get('lunarLeap') === 'on';
      if (year && month && day) {
        if (isLeap && window.FVLunar && window.FVLunar.available()) {
          const leapIso = window.FVLunar.lunarToSolar(year, month, 1, true);
          if (!leapIso) {
            showToast('这一年的这个月没有闰月，请取消「闰月」勾选', 'warn');
            return;
          }
        }
        if (window.FVLunar && window.FVLunar.available() && !window.FVLunar.lunarToSolar(year, month, day, isLeap)) {
          showToast('这个农历日期不存在，请调整月或日', 'warn');
          return;
        }
        birthday = year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      }
    } else {
      birthday = String(fd.get('birthday') || '') || null;
    }
    const input = {
      id: edit.id || null,
      name: name,
      relation: String(fd.get('relation') || '成员'),
      birthday: birthday,
      calendar: calendar,
      isLeap: isLeap,
      initial: String(fd.get('initial') || '').trim() || name.slice(0, 1),
      bloodType: String(fd.get('bloodType') || '') || null,
      color: edit.color || MEMBER_COLORS[0].color,
      soft: edit.soft || MEMBER_COLORS[0].soft,
      isChild: fd.get('isChild') === 'on',
      sortOrder: edit.sortOrder
    };
    state.memberBusy = true;
    const submit = $('#memberForm [type="submit"]', overlayRoot);
    if (submit) {
      submit.disabled = true;
      submit.textContent = '正在保存…';
    }
    window.FVCloud.saveMember(input).then(function () {
      state.memberBusy = false;
      closeLayer(false);
      showToast(input.id ? '成员信息已更新' : '「' + name + '」已加入家庭', 'success');
    }).catch(function (err) {
      console.error('[家序] 保存成员失败：', err);
      state.memberBusy = false;
      if (submit) {
        submit.disabled = false;
        submit.textContent = input.id ? '保存修改' : '添加成员';
      }
      showToast(cloudError(err), 'error');
    });
  }

  /* ---------- Search palette ---------- */

  /* ---------- Notes ---------- */

  let editorDraft = { id: null, important: false, pinned: false };
  let noteLightboxState = { images: [], index: 0 };
  let noteLightboxTouchX = null;

  function htmlToPlain(html) {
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

  function textToHtml(text) {
    return String(text || '')
      .split('\n')
      .map(function (line) { return '<div>' + (line ? esc(line) : '<br>') + '</div>'; })
      .join('');
  }

  function sanitizeNoteHTML(html) {
    const host = document.createElement('div');
    host.innerHTML = String(html || '');
    host.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,textarea,select,option,button,label').forEach(function (el) { el.remove(); });
    host.querySelectorAll('*').forEach(function (el) {
      if (el.hasAttribute('class')) el.removeAttribute('class');
      if (el.hasAttribute('id')) el.removeAttribute('id');
      if (el.hasAttribute('contenteditable')) el.removeAttribute('contenteditable');
      Array.from(el.attributes).forEach(function (attr) {
        const name = attr.name.toLowerCase();
        const value = String(attr.value || '');
        if (name === 'style') {
          const safe = [];
          Array.from(el.style).forEach(function (prop) {
            if (/^(color|background-color|font-weight|font-style|text-decoration(-line)?|font-size|text-align)$/i.test(prop)) {
              safe.push(prop + ':' + el.style.getPropertyValue(prop));
            }
          });
          if (safe.length) el.setAttribute('style', safe.join(';'));
          else el.removeAttribute('style');
        } else if (name === 'width' || name === 'height' || name.indexOf('on') === 0) {
          el.removeAttribute(attr.name);
        } else if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(value)) {
          el.removeAttribute(attr.name);
        }
      });
    });
    return host.innerHTML;
  }

  function sanitizePastedHTML(html) {
    const host = document.createElement('div');
    host.innerHTML = String(html || '');
    // 粘贴页面时会把表单、按钮和 App 的 CSS 类一起带进来，这里全部丢掉。
    host.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,textarea,select,option,button,label,nav,header,footer,aside').forEach(function (el) { el.remove(); });
    host.querySelectorAll('*').forEach(function (el) {
      if (el.hasAttribute('class')) el.removeAttribute('class');
      if (el.hasAttribute('id')) el.removeAttribute('id');
      if (el.hasAttribute('contenteditable')) el.removeAttribute('contenteditable');
      Array.from(el.attributes).forEach(function (attr) {
        const name = attr.name.toLowerCase();
        const value = String(attr.value || '');
        if (name.indexOf('on') === 0 || name === 'style' || name === 'width' || name === 'height') {
          if (name === 'style') {
            const safe = [];
            Array.from(el.style).forEach(function (prop) {
              if (/^(color|background-color|font-weight|font-style|text-decoration(-line)?|font-size|text-align)$/i.test(prop)) {
                safe.push(prop + ':' + el.style.getPropertyValue(prop));
              }
            });
            if (safe.length) el.setAttribute('style', safe.join(';'));
            else el.removeAttribute('style');
          } else if (name !== 'style') {
            el.removeAttribute(attr.name);
          }
        } else if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(value)) {
          el.removeAttribute(attr.name);
        }
      });
    });
    return host.innerHTML;
  }

  function noteText(note) {
    if (!note) return '';
    if (note.text != null) return String(note.text);
    if (note.html) return htmlToPlain(note.html);
    return String(note.body || '');
  }

  function notePreview(note) {
    return noteText(note)
      .split('\n')
      .map((line) => line.replace(/^[☐☑·\-]\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 2)
      .join(' ');
  }

  function noteTodoStats(note) {
    const text = noteText(note);
    const open = (text.match(/☐/g) || []).length;
    const done = (text.match(/☑/g) || []).length;
    return { open: open, done: done };
  }

  function addMonthsClamped(date, months) {
    const next = new Date(date);
    const day = next.getDate();
    next.setDate(1);
    next.setMonth(next.getMonth() + months);
    const max = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(day, max));
    return next;
  }

  function addYearsClamped(date, years) {
    const next = new Date(date);
    const day = next.getDate();
    next.setDate(1);
    next.setFullYear(next.getFullYear() + years);
    const max = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(day, max));
    return next;
  }

  function toLocalInputValue(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
      'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  // 推送任务每 15 分钟跑一次，自动推算的提醒至少留在 15 分钟之后，
  // 否则很容易出现「刚保存就错过这一轮」的情况。
  function nextPushSlot() {
    const date = new Date(Date.now() + 15 * 60000);
    date.setSeconds(0, 0);
    const remainder = date.getMinutes() % 15;
    if (remainder) date.setMinutes(date.getMinutes() + (15 - remainder));
    if (date.getHours() < 9) date.setHours(9, 0, 0, 0);
    return date;
  }

  function checkedNoteOffsets() {
    return $$('input[name="neOffset"]:checked', overlayRoot)
      .map((input) => Number(input.value))
      .filter((n) => Number.isInteger(n) && n <= 0 && n >= -365)
      .sort((a, b) => a - b);
  }

  // 未填写首次提醒时，用最远的「提前 N 天」反推事件时间，
  // 让选中的提醒尽量落在今天，并至少留 15 分钟给推送任务。
  function autoReminderValue(offsets) {
    const advance = (offsets || []).reduce((max, offset) => Math.max(max, Math.abs(offset)), 0);
    const slot = nextPushSlot();
    return toLocalInputValue(new Date(
      slot.getFullYear(),
      slot.getMonth(),
      slot.getDate() + advance,
      slot.getHours(),
      slot.getMinutes(),
      0,
      0
    ));
  }

  function noteOffsetLabel(offset) {
    if (offset === 0) return '当天';
    if (offset === -1) return '提前 1 天';
    if (offset === -3) return '提前 3 天';
    if (offset === -7) return '提前 1 周';
    if (offset === -30) return '提前 30 天';
    return '提前 ' + Math.abs(offset) + ' 天';
  }

  function noteNextRemind(note) {
    if (!note || !note.remind) return null;
    const repeat = note.repeat || 'none';
    const offsets = (Array.isArray(note.offsets) && note.offsets.length ? note.offsets : [0])
      .map(Number)
      .filter((n) => Number.isInteger(n))
      .sort((a, b) => a - b);
    const base = new Date(note.remind);
    if (isNaN(base.getTime())) return null;
    const until = note.repeatUntil ? new Date(note.repeatUntil + 'T23:59:59') : null;
    const now = new Date();
    const baseYear = base.getFullYear();
    const baseMonth = base.getMonth();
    const baseDay = base.getDate();
    const baseHour = base.getHours();
    const baseMinute = base.getMinutes();

    // 始终用“原始日号”生成每次发生日，避免 31 号在 2 月被裁剪后永久变成 28 号。
    function occurrenceFor(year, monthIndex) {
      const lastDay = new Date(year, monthIndex + 1, 0).getDate();
      const day = Math.min(baseDay, lastDay);
      return new Date(year, monthIndex, day, baseHour, baseMinute, 0, 0);
    }

    function firstUpcoming(occurrence) {
      if (until && occurrence > until) return { ended: true };
      for (let i = 0; i < offsets.length; i += 1) {
        const at = new Date(occurrence);
        at.setDate(at.getDate() + offsets[i]);
        if (at >= now) return { at: toLocalInputValue(at), offset: offsets[i] };
      }
      return null;
    }

    if (repeat === 'none') {
      const result = firstUpcoming(occurrenceFor(baseYear, baseMonth));
      return result && result.at ? result : null;
    }

    if (repeat === 'daily') {
      const start = new Date(Math.max(base.getTime(), now.getTime() - 86400000));
      const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      // 最多看 400 天，覆盖 -365 天的提前提醒。
      for (let i = 0; i < 400; i += 1) {
        const occurrence = new Date(
          startDay.getFullYear(),
          startDay.getMonth(),
          startDay.getDate() + i,
          baseHour,
          baseMinute,
          0,
          0
        );
        if (occurrence < base) continue;
        const result = firstUpcoming(occurrence);
        if (result && result.ended) return null;
        if (result && result.at) return result;
      }
      return null;
    }

    if (repeat === 'monthly') {
      const baseIndex = baseYear * 12 + baseMonth;
      const nowIndex = now.getFullYear() * 12 + now.getMonth();
      const start = Math.max(baseIndex, nowIndex - 1);
      for (let index = start; index <= nowIndex + 3; index += 1) {
        const year = Math.floor(index / 12);
        const monthIndex = index % 12;
        const result = firstUpcoming(occurrenceFor(year, monthIndex));
        if (result && result.ended) return null;
        if (result && result.at) return result;
      }
      return null;
    }

    for (let year = Math.max(baseYear, now.getFullYear() - 1); year <= now.getFullYear() + 2; year += 1) {
      const result = firstUpcoming(occurrenceFor(year, baseMonth));
      if (result && result.ended) return null;
      if (result && result.at) return result;
    }
    return null;
  }

  function noteRemindText(note) {
    if (!note.remind) return '';
    const next = noteNextRemind(note);
    const repeat = note.repeat || 'none';
    if (!next) return repeat === 'none' ? '已过期' : '提醒已结束';
    const time = next.at.slice(11, 16);
    const diff = daysUntil(next.at.slice(0, 10));
    let dayText;
    if (diff === 0) dayText = '今天';
    else if (diff === 1) dayText = '明天';
    else dayText = formatShort(next.at.slice(0, 10));
    const repeatText = repeat === 'daily' ? ' · 每日' : repeat === 'monthly' ? ' · 每月' : repeat === 'yearly' ? ' · 每年' : '';
    return dayText + ' ' + time + ' · ' + noteOffsetLabel(next.offset) + repeatText;
  }

  function noteFilters() {
    return [
      { id: 'all', name: '全部' },
      { id: 'important', name: '重要' },
      { id: 'pinned', name: '置顶' },
      { id: 'todo', name: '待办' }
    ];
  }

  function filteredNotes() {
    let list = notes.slice();
    const q = state.notes.query.trim().toLowerCase();
    if (state.notes.filter === 'important') list = list.filter((n) => n.important);
    else if (state.notes.filter === 'pinned') list = list.filter((n) => n.pinned);
    else if (state.notes.filter === 'todo') list = list.filter((n) => noteTodoStats(n).open > 0);
    if (q) {
      list = list.filter((n) =>
        [n.title, noteText(n), (n.tags || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0
      );
    }
    list.sort((a, b) => {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      return String(b.updated).localeCompare(String(a.updated));
    });
    return list;
  }

  function noteRowHTML(note) {
    const stats = noteTodoStats(note);
    const remind = noteRemindText(note);
    const tags = (note.tags || []).map((t) => '<span class="note-tag">' + esc(t) + '</span>').join('');
    return '<button class="note-row" type="button" data-action="open-note" data-note-id="' + esc(note.id) + '">' +
      '<span class="note-row-main">' +
        '<span class="note-row-title">' +
          (note.pinned ? '<span class="note-flag" aria-label="已置顶">' + icon('pin', 11) + '</span>' : '') +
          (note.important ? '<span class="note-flag is-important" aria-label="重要">' + icon('star', 11) + '</span>' : '') +
          '<span class="note-row-title-text">' + esc(note.title) + '</span>' +
        '</span>' +
        '<span class="note-row-preview">' + (esc(notePreview(note)) || '空白笔记') + '</span>' +
        '<span class="note-row-meta">' +
          '<span>' + esc(formatRelative(note.updated)) + '</span>' +
          (stats.open ? '<span class="note-pill is-todo">' + stats.open + ' 项待办</span>' : '') +
          (remind ? '<span class="note-pill is-remind">' + icon('bell', 10) + esc(remind) + '</span>' : '') +
          tags +
        '</span>' +
      '</span>' +
      '<span class="note-row-chevron">' + icon('chevron-right', 14) + '</span>' +
    '</button>';
  }

  function renderNotes() {
    const list = filteredNotes();
    const filters = noteFilters().map((f) =>
      '<button class="note-tab' + (state.notes.filter === f.id ? ' is-active' : '') + '" type="button" data-action="note-filter" data-filter="' + f.id + '">' + esc(f.name) + '</button>'
    ).join('');

    const importantCount = notes.filter((n) => n.important).length;
    const openTodos = notes.reduce((sum, n) => sum + noteTodoStats(n).open, 0);

    const limit = Math.max(20, Number(state.notes.limit) || 20);
    const visible = list.slice(0, limit);
    const body = list.length
      ? '<div class="note-list">' + visible.map(noteRowHTML).join('') + '</div>' +
        (list.length > visible.length
          ? '<div class="timeline-more"><button class="btn btn-outline btn-sm" type="button" data-action="notes-more">' + icon('chevron-down', 12) + ' 加载更多笔记（还有 ' + (list.length - visible.length) + ' 条）</button></div>'
          : '')
      : '<div class="note-empty">' +
          '<span>' + icon('note', 22) + '</span>' +
          '<strong>还没有符合条件的笔记</strong>' +
          '<small>随手记一句话，重要的事会出现在首页提醒里。</small>' +
        '</div>';

    return '' +
      '<section class="view-head">' +
        '<div class="view-head-copy">' +
          '<div class="section-eyebrow">MEMO · 随手写，慢慢改</div>' +
          '<h1 class="view-title">记事本</h1>' +
          '<p class="view-sub">共 ' + notes.length + ' 条 · ' + importantCount + ' 条重要 · ' + openTodos + ' 项待办未完成</p>' +
        '</div>' +
        '<div class="view-head-actions">' +
          '<button class="btn btn-dark" type="button" data-action="new-note">' + icon('plus', 15) + '新建笔记</button>' +
        '</div>' +
      '</section>' +

      '<div class="note-toolbar">' +
        '<div class="note-tabs">' + filters + '</div>' +
        '<label class="note-search">' + icon('search', 15) +
          '<input id="noteSearch" type="search" autocomplete="off" placeholder="搜标题、正文、标签" value="' + esc(state.notes.query) + '" aria-label="搜索笔记" />' +
        '</label>' +
      '</div>' +

      body +
      '<div class="note-hint">' + icon('info', 14) +
        '<span>支持加粗、颜色、标题、列表和插图；点「☐ 待办」把当前这一行变成待办，再点一次打勾。</span>' +
      '</div>';
  }

  const NOTE_COLORS = ['#1f2922', '#b45b4d', '#c77a50', '#ae8a45', '#3e6e58', '#557794', '#8a5a73', '#7b6d59'];

  function noteEditorHTML(note) {
    const noteHtml = note ? sanitizeNoteHTML(note.html || textToHtml(noteText(note))) : '';
    const repeat = note && note.repeat ? note.repeat : 'none';
    const offsets = note && Array.isArray(note.offsets) && note.offsets.length ? note.offsets : [0];
    let termYears = '';
    if (note && note.repeatUntil && note.remind) {
      const first = new Date(note.remind);
      const until = new Date(note.repeatUntil);
      if (!isNaN(first.getTime()) && !isNaN(until.getTime())) {
        const years = until.getFullYear() - first.getFullYear();
        if (years > 0) termYears = years;
      }
    }
    const colors = NOTE_COLORS.map((c) =>
      '<button type="button" class="ne-color-swatch-btn" style="--swatch:' + c + '" data-action="note-color-apply" data-color="' + c + '" aria-label="文字颜色 ' + c + '"></button>'
    ).join('');

    return '' +
      '<div class="note-editor" role="dialog" aria-modal="true" aria-label="编辑笔记">' +
        '<header class="ne-bar">' +
          '<button class="ne-back" type="button" data-action="note-back">' + icon('chevron-left', 17) + '备忘录</button>' +
          '<span class="ne-bar-title">' + (note ? '编辑笔记' : '新笔记') + '</span>' +
          '<button class="ne-done" type="button" data-action="note-save">完成</button>' +
        '</header>' +
        '<div class="ne-formatbar" role="toolbar" aria-label="文字格式">' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="undo" title="撤销">↶</button>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="redo" title="重做">↷</button>' +
          '<span class="ne-sep"></span>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="bold" title="加粗"><b>B</b></button>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="italic" title="斜体"><i>I</i></button>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="underline" title="下划线"><u>U</u></button>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="strikeThrough" title="删除线"><s>S</s></button>' +
          '<span class="ne-sep"></span>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="formatBlock" data-value="h2" title="大标题">H1</button>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="formatBlock" data-value="h3" title="小标题">H2</button>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="formatBlock" data-value="p" title="正文">正文</button>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="insertUnorderedList" title="无序列表">• 列表</button>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="insertOrderedList" title="有序列表">1. 列表</button>' +
          '<button class="ne-fmt" type="button" data-action="note-todo" title="待办">☐ 待办</button>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="formatBlock" data-value="blockquote" title="引用">❝ 引用</button>' +
          '<span class="ne-sep"></span>' +
          '<button class="ne-fmt" type="button" data-action="note-color" title="文字颜色"><span class="ne-color-swatch"></span>颜色</button>' +
          '<button class="ne-fmt" type="button" data-action="note-image" title="插入图片">🖼 图片</button>' +
          '<button class="ne-fmt" type="button" data-action="note-table" title="插入表格">▦ 表格</button>' +
          '<button class="ne-fmt" type="button" data-action="note-cmd" data-cmd="removeFormat" title="清除格式">清除</button>' +
        '</div>' +
        '<div class="ne-tablebar" id="neTableBar" hidden>' +
          '<span class="ne-tablebar-label">表格</span>' +
          '<button class="ne-tbtn" type="button" data-action="table-row-before">↑ 上方加行</button>' +
          '<button class="ne-tbtn" type="button" data-action="table-row-after">↓ 下方加行</button>' +
          '<button class="ne-tbtn" type="button" data-action="table-col-before">← 左加列</button>' +
          '<button class="ne-tbtn" type="button" data-action="table-col-after">右加列 →</button>' +
          '<button class="ne-tbtn" type="button" data-action="table-row-delete">删行</button>' +
          '<button class="ne-tbtn" type="button" data-action="table-col-delete">删列</button>' +
          '<button class="ne-tbtn" type="button" data-action="table-header">表头</button>' +
          '<button class="ne-tbtn is-danger" type="button" data-action="table-delete">删表格</button>' +
        '</div>' +
        '<div class="ne-color-panel" id="neColorPanel" hidden>' + colors +
          '<label class="ne-custom-color"><input type="color" id="neCustomColor" value="#c77a50" /> 自定义</label>' +
        '</div>' +
        '<div class="ne-scroll">' +
          '<textarea class="ne-title" id="neTitle" rows="1" maxlength="160" placeholder="标题" autocomplete="off">' + esc(note ? note.title : '') + '</textarea>' +
          '<div class="ne-body-rich" id="neBody" contenteditable="true" role="textbox" aria-multiline="true" data-placeholder="开始输入…">' + noteHtml + '</div>' +
          '<div class="ne-fields">' +
            '<label class="ne-field"><span>标签</span>' +
              '<input id="neTags" type="text" placeholder="孩子, 待办" autocomplete="off" value="' + esc(note ? (note.tags || []).join(', ') : '') + '" />' +
            '</label>' +
            '<label class="ne-field"><span>首次提醒</span>' +
              '<input id="neRemind" type="datetime-local" value="' + esc(note && note.remind ? note.remind : '') + '" />' +
            '</label>' +
            '<label class="ne-field"><span>重复</span>' +
              '<select id="neRepeat">' +
                '<option value="none"' + (repeat === 'none' ? ' selected' : '') + '>不重复</option>' +
                '<option value="daily"' + (repeat === 'daily' ? ' selected' : '') + '>每日</option>' +
                '<option value="monthly"' + (repeat === 'monthly' ? ' selected' : '') + '>每月</option>' +
                '<option value="yearly"' + (repeat === 'yearly' ? ' selected' : '') + '>每年</option>' +
              '</select>' +
            '</label>' +
            '<label class="ne-field" id="neTermField"' + (repeat === 'none' ? ' hidden' : '') + '><span>持续年限</span>' +
              '<input id="neTerm" type="number" min="0" max="100" step="1" inputmode="numeric" value="' + esc(String(termYears)) + '" placeholder="留空表示长期" />' +
            '</label>' +
            '<div class="ne-field ne-field-wide"><span>提醒提前（可多选）</span>' +
              '<div class="ne-offsets" id="neOffsets">' +
                [[-30, '提前 30 天'], [-7, '提前 1 周'], [-3, '提前 3 天'], [-1, '提前 1 天'], [0, '当天']].map(function (item) {
                  return '<label class="ne-offset"><input type="checkbox" name="neOffset" value="' + item[0] + '"' + (offsets.indexOf(item[0]) >= 0 ? ' checked' : '') + ' /><span>' + item[1] + '</span></label>';
                }).join('') +
              '</div>' +
              '<small class="ne-offsets-hint">未填首次提醒时，会按所选提前项自动推算，并至少留 15 分钟给推送任务。</small>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="ne-table-overlay" id="neTableOverlay" hidden>' +
          '<button class="ne-edge-btn ne-edge-row" type="button" data-action="table-append-row" aria-label="添加行">+</button>' +
          '<button class="ne-edge-btn ne-edge-col" type="button" data-action="table-append-col" aria-label="添加列">+</button>' +
          '<button class="ne-edge-btn ne-edge-corner" type="button" data-action="table-corner" aria-label="表格操作">+</button>' +
          '<div class="ne-table-menu" id="neTableMenu" hidden>' +
            '<button type="button" data-action="table-row-after">↓ 下方加行</button>' +
            '<button type="button" data-action="table-col-after">右加列 →</button>' +
            '<button type="button" data-action="table-row-before">↑ 上方加行</button>' +
            '<button type="button" data-action="table-col-before">← 左加列</button>' +
            '<span class="ne-table-menu-sep"></span>' +
            '<button type="button" data-action="table-row-delete">删除当前行</button>' +
            '<button type="button" data-action="table-col-delete">删除当前列</button>' +
            '<button type="button" class="is-danger" data-action="table-delete">删除表格</button>' +
          '</div>' +
        '</div>' +
        '<footer class="ne-tools">' +
          '<span class="ne-count" id="neCount">0 字</span>' +
          '<button class="ne-tool' + (note && note.important ? ' is-on' : '') + '" type="button" data-action="note-star" id="neStar">' + (note && note.important ? '★ 重要' : '☆ 重要') + '</button>' +
          '<button class="ne-tool' + (note && note.pinned ? ' is-on' : '') + '" type="button" data-action="note-pin" id="nePin">' + (note && note.pinned ? '已置顶' : '置顶') + '</button>' +
          (note ? '<button class="ne-tool ne-danger" type="button" data-action="note-delete">删除</button>' : '') +
        '</footer>' +
        '<div class="ne-lightbox" id="neLightbox" hidden>' +
          '<div class="ne-lightbox-stage">' +
            '<button class="ne-lightbox-nav is-prev" type="button" data-action="note-lightbox-prev" aria-label="上一张">' + icon('chevron-left', 22) + '</button>' +
            '<img alt="查看图片" />' +
            '<button class="ne-lightbox-nav is-next" type="button" data-action="note-lightbox-next" aria-label="下一张">' + icon('chevron-right', 22) + '</button>' +
          '</div>' +
          '<div class="ne-lightbox-bar">' +
            '<span class="ne-lightbox-count" id="neLightboxCount">1 / 1</span>' +
            '<button class="ne-lightbox-btn" type="button" data-action="note-lightbox-download">' + icon('download', 14) + ' 下载</button>' +
          '</div>' +
          '<button class="ne-lightbox-close" type="button" data-action="note-lightbox-close" aria-label="关闭">' + icon('close', 18) + '</button>' +
        '</div>' +
        '<input type="file" id="neImageInput" accept="image/*" hidden />' +
      '</div>';
  }

  function updateNoteCount() {
    const body = $('#neBody', overlayRoot);
    const count = $('#neCount', overlayRoot);
    if (!body || !count) return;
    const text = htmlToPlain(body.innerHTML).replace(/\s+/g, '');
    count.textContent = text.length + ' 字';
  }

  function openNoteEditor(noteId) {
    const note = noteId ? notes.find((n) => n.id === noteId) : null;
    editorDraft = { id: note ? note.id : null, important: !!note && !!note.important, pinned: !!note && !!note.pinned, deleteArmed: false };
    setLayer(noteEditorHTML(note), true);

    const titleInput = $('#neTitle', overlayRoot);
    if (titleInput) {
      const growTitle = function () {
        titleInput.style.height = 'auto';
        titleInput.style.height = titleInput.scrollHeight + 'px';
      };
      titleInput.addEventListener('input', growTitle);
      titleInput.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        const bodyEl = $('#neBody', overlayRoot);
        if (bodyEl) bodyEl.focus();
      });
      window.setTimeout(growTitle, 0);
    }
    const bar = $('.ne-formatbar', overlayRoot);
    if (bar) {
      bar.addEventListener('mousedown', function (event) {
        if (event.target.closest('button')) event.preventDefault();
      });
    }
    const tableBar = $('#neTableBar', overlayRoot);
    if (tableBar) {
      tableBar.addEventListener('mousedown', function (event) {
        if (event.target.closest('button')) event.preventDefault();
      });
    }
    const tableOverlay = $('#neTableOverlay', overlayRoot);
    if (tableOverlay) {
      tableOverlay.addEventListener('mousedown', function (event) {
        if (event.target.closest('button')) event.preventDefault();
      });
    }
    const scroller = $('.ne-scroll', overlayRoot);
    if (scroller) {
      scroller.addEventListener('scroll', positionTableOverlay);
    }
    const panel = $('#neColorPanel', overlayRoot);
    if (panel) {
      panel.addEventListener('mousedown', function (event) {
        if (event.target.closest('button')) event.preventDefault();
      });
    }
    const offsetsBox = $('#neOffsets', overlayRoot);
    const remindInput = $('#neRemind', overlayRoot);
    if (offsetsBox && remindInput) {
      const syncOffsetReminder = function () {
        const offsets = checkedNoteOffsets();
        if (!offsets.length) {
          if (remindInput.dataset.auto === '1') {
            remindInput.value = '';
            delete remindInput.dataset.auto;
          }
          return;
        }
        // 手工填过的时间优先；只有空着或上次是自动推算的才覆盖。
        if (remindInput.value && remindInput.dataset.auto !== '1') return;
        remindInput.value = autoReminderValue(offsets);
        remindInput.dataset.auto = '1';
      };
      offsetsBox.addEventListener('change', function (event) {
        if (event.target && event.target.name === 'neOffset') syncOffsetReminder();
      });
      remindInput.addEventListener('input', function () {
        delete remindInput.dataset.auto;
      });
    }
    const body = $('#neBody', overlayRoot);
    if (body) {
      body.addEventListener('input', updateNoteCount);
      body.addEventListener('paste', handleNotePaste);
      body.addEventListener('click', function (event) {
        const img = event.target.closest('img');
        if (!img) return;
        event.preventDefault();
        openNoteLightbox(img);
      });
      body.addEventListener('click', updateTableBar);
      body.addEventListener('keyup', updateTableBar);
      body.addEventListener('keydown', function (event) {
        if (event.key !== 'Tab') return;
        const cell = currentTableCell();
        if (!cell) return;
        event.preventDefault();
        const table = cell.closest('table');
        if (!table) return;
        const cells = Array.from(table.querySelectorAll('th, td'));
        const index = cells.indexOf(cell);
        const next = cells[index + (event.shiftKey ? -1 : 1)];
        if (next) {
          placeCaretAtEnd(next);
          return;
        }
        if (event.shiftKey) return;
        const lastRow = table.rows[table.rows.length - 1];
        if (!lastRow) return;
        const newRow = document.createElement('tr');
        Array.from(lastRow.cells).forEach(function () {
          newRow.appendChild(emptyTableCell('td'));
        });
        lastRow.after(newRow);
        placeCaretAtEnd(newRow.cells[0]);
      });
      updateNoteCount();
      updateTableBar();
    }
    const noteLightbox = $('#neLightbox', overlayRoot);
    if (noteLightbox) {
      noteLightbox.addEventListener('click', function (event) {
        if (event.target === noteLightbox || event.target.classList.contains('ne-lightbox-stage')) {
          closeNoteLightbox();
        }
      });
      noteLightbox.addEventListener('touchstart', function (event) {
        if (event.touches && event.touches.length) noteLightboxTouchX = event.touches[0].clientX;
      }, { passive: true });
      noteLightbox.addEventListener('touchend', function (event) {
        if (noteLightboxTouchX === null || !event.changedTouches || !event.changedTouches.length) return;
        const dx = event.changedTouches[0].clientX - noteLightboxTouchX;
        noteLightboxTouchX = null;
        if (Math.abs(dx) > 45) stepNoteLightbox(dx < 0 ? 1 : -1);
      });
    }
    const target = note ? body : $('#neTitle', overlayRoot);
    if (target) {
      window.setTimeout(function () { target.focus(); }, 80);
    }
  }

  function deleteNoteById(noteId) {
    if (!noteId) { closeLayer(false); render(); return; }
    if (window.FVCloud && window.FVCloud.isReady()) {
      window.FVCloud.deleteNote(noteId).then(function () {
        closeLayer(false);
        showToast('笔记已删除', 'success');
      }).catch(function (err) {
        console.error('[家序] 删除笔记失败：', err);
        showToast(cloudError(err), 'error');
      });
      return;
    }
    const idx = notes.findIndex((n) => n.id === noteId);
    if (idx >= 0) notes.splice(idx, 1);
    closeLayer(false);
    render();
    showToast('笔记已删除', 'success');
  }

  function saveNoteFromEditor() {
    const titleEl = $('#neTitle', overlayRoot);
    const bodyEl = $('#neBody', overlayRoot);
    const tagsEl = $('#neTags', overlayRoot);
    const remindEl = $('#neRemind', overlayRoot);
    if (!titleEl || !bodyEl) { closeLayer(false); return; }

    const title = titleEl.value.trim();
    const html = sanitizeNoteHTML(bodyEl.innerHTML);
    const text = htmlToPlain(html);
    if (!title && !text) {
      if (editorDraft.id) {
        deleteNoteById(editorDraft.id);
      } else {
        closeLayer(false);
        render();
        showToast('空笔记已丢弃', 'default');
      }
      return;
    }

    const tags = (tagsEl ? tagsEl.value : '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    const offsets = checkedNoteOffsets();
    let remind = remindEl && remindEl.value ? remindEl.value : null;
    // 只勾了「提前 N 天 / 当天」但没填首次提醒时，自动推算一个至少 15 分钟后的时间，
    // 避免保存后静默地没有提醒。
    if (!remind && offsets.length) {
      remind = autoReminderValue(offsets);
      if (remindEl) {
        remindEl.value = remind;
        remindEl.dataset.auto = '1';
      }
    }
    const repeatEl = $('#neRepeat', overlayRoot);
    const termEl = $('#neTerm', overlayRoot);
    let repeat = repeatEl && /^(daily|monthly|yearly)$/.test(repeatEl.value) ? repeatEl.value : 'none';
    if (!remind) repeat = 'none';
    let repeatUntil = null;
    if (remind && repeat !== 'none' && termEl && String(termEl.value).trim()) {
      const years = Math.min(100, Math.max(0, Number(termEl.value) || 0));
      if (years > 0) {
        const first = new Date(remind);
        if (!isNaN(first.getTime())) {
          first.setFullYear(first.getFullYear() + years);
          const pad = (n) => String(n).padStart(2, '0');
          repeatUntil = first.getFullYear() + '-' + pad(first.getMonth() + 1) + '-' + pad(first.getDate());
        }
      }
    }
    if (remind && !offsets.length) offsets.push(0);

    if (window.FVCloud && window.FVCloud.isReady()) {
      const done = $('.ne-done', overlayRoot);
      if (done) { done.disabled = true; done.textContent = '保存中…'; }
      window.FVCloud.saveNote({
        id: editorDraft.id,
        title: title || '未命名',
        html: html,
        tags: tags,
        remind: remind,
        repeat: repeat,
        repeatUntil: repeatUntil,
        offsets: offsets,
        important: editorDraft.important,
        pinned: editorDraft.pinned
      }).then(function () {
        closeLayer(false);
        showToast(editorDraft.important ? '笔记已保存，并会出现在首页提醒' : '笔记已保存', 'success');
      }).catch(function (err) {
        console.error('[家序] 保存笔记失败：', err);
        if (done) { done.disabled = false; done.textContent = '完成'; }
        showToast(cloudError(err), 'error');
      });
      return;
    }

    const local = {
      title: title || '未命名',
      html: html,
      text: text,
      body: text,
      tags: tags,
      remind: remind,
      repeat: repeat,
      repeatUntil: repeatUntil,
      offsets: offsets,
      important: editorDraft.important,
      pinned: editorDraft.pinned,
      updated: todayISO()
    };
    if (editorDraft.id) {
      const note = notes.find((n) => n.id === editorDraft.id);
      if (note) Object.assign(note, local);
      showToast('笔记已保存', 'success');
    } else {
      notes.unshift(Object.assign({ id: 'n' + Date.now() }, local));
      showToast(local.important ? '笔记已保存，并会出现在首页提醒' : '笔记已保存', 'success');
    }
    closeLayer(false);
    render();
  }

  function toggleNoteTodo() {
    const editor = $('#neBody', overlayRoot);
    if (!editor) return;
    editor.focus();
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const node = sel.anchorNode;
    if (!node || !editor.contains(node)) return;
    let block = node.nodeType === 1 ? node : node.parentElement;
    block = block && block.closest('div,p,li,h1,h2,h3,h4,blockquote');
    if (!block || !editor.contains(block)) block = editor;
    const text = block.textContent || '';
    let next;
    if (text.indexOf('☐ ') === 0) next = '☑ ' + text.slice(2);
    else if (text.indexOf('☑ ') === 0) next = '☐ ' + text.slice(2);
    else next = '☐ ' + text;

    if (block === editor) {
      const div = document.createElement('div');
      div.textContent = next;
      editor.appendChild(div);
      block = div;
    } else {
      block.textContent = next;
    }
    const range = document.createRange();
    range.selectNodeContents(block);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
    updateNoteCount();
  }

  function insertNoteImage(file) {
    if (!file || String(file.type || '').indexOf('image/') !== 0) return;
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      const max = 1400;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (!width || !height) { URL.revokeObjectURL(objectUrl); return; }
      const scale = Math.min(1, max / Math.max(width, height));
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(objectUrl);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      if (dataUrl.length > 2.4 * 1024 * 1024) {
        showToast('图片压缩后仍然太大，请换一张小一点的照片', 'warn');
        return;
      }
      const editor = $('#neBody', overlayRoot);
      if (!editor) return;
      editor.focus();
      document.execCommand('insertHTML', false, '<img src="' + dataUrl + '" alt="插图" />');
      updateNoteCount();
    };
    img.onerror = function () {
      URL.revokeObjectURL(objectUrl);
      showToast('图片读取失败', 'error');
    };
    img.src = objectUrl;
  }

  function handleNotePaste(event) {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const html = clipboard.getData('text/html');
    const text = clipboard.getData('text/plain');
    if (!html) return;
    event.preventDefault();
    const safe = sanitizePastedHTML(html);
    const plain = safe.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
    if (!plain && !/<img/i.test(safe)) {
      if (text) document.execCommand('insertText', false, text);
      updateNoteCount();
      return;
    }
    document.execCommand('insertHTML', false, safe);
    updateNoteCount();
  }

  function applyNoteColor(color) {
    const editor = $('#neBody', overlayRoot);
    if (!editor || !color) return;
    editor.focus();
    document.execCommand('foreColor', false, color);
    const panel = $('#neColorPanel', overlayRoot);
    if (panel) panel.hidden = true;
    updateNoteCount();
  }

  function insertNoteTable() {
    const editor = $('#neBody', overlayRoot);
    if (!editor) return;
    editor.focus();
    const table =
      '<table>' +
        '<thead><tr><th>表头 1</th><th>表头 2</th><th>表头 3</th></tr></thead>' +
        '<tbody>' +
          '<tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr>' +
          '<tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr>' +
        '</tbody>' +
      '</table><p><br></p>';
    document.execCommand('insertHTML', false, table);
    updateNoteCount();
  }

  function imageExtension(src, name) {
    const nameMatch = /\.([a-zA-Z0-9]{2,5})$/.exec(String(name || ''));
    const dataMatch = /^data:image\/([a-zA-Z0-9.+-]+)/i.exec(String(src || ''));
    let ext = dataMatch ? dataMatch[1] : (nameMatch ? nameMatch[1] : '');
    if (!ext) {
      const urlMatch = String(src || '').split('#')[0].split('?')[0].match(/\.([a-zA-Z0-9]{2,5})$/);
      ext = urlMatch ? urlMatch[1] : 'jpg';
    }
    ext = ext.toLowerCase();
    if (ext === 'jpeg') return 'jpg';
    if (ext === 'svg+xml') return 'svg';
    return ext.replace('+xml', '');
  }

  function downloadImageSrc(src, name, index) {
    if (!src) return;
    const safeBase = String(name || '图片').replace(/[\\/:*?"<>|]/g, '_').slice(0, 50) || '图片';
    const hasExt = /\.[a-zA-Z0-9]{2,5}$/.test(safeBase);
    const filename = hasExt
      ? safeBase
      : safeBase + (index != null ? '-' + (index + 1) : '') + '.' + imageExtension(src, safeBase);
    const click = function (href) {
      const link = document.createElement('a');
      link.href = href;
      link.download = filename;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
    };
    if (/^(data|blob):/i.test(src)) {
      click(src);
      return;
    }
    fetch(src, { credentials: 'omit' })
      .then(function (res) {
        if (!res.ok) throw new Error('DOWNLOAD_FAILED');
        return res.blob();
      })
      .then(function (blob) {
        const url = URL.createObjectURL(blob);
        click(url);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      })
      .catch(function () {
        window.open(src, '_blank', 'noopener');
      });
  }

  function openNoteLightbox(imgEl) {
    const box = $('#neLightbox', overlayRoot);
    if (!box || !imgEl) return;
    const images = $$('#neBody img', overlayRoot);
    noteLightboxState = {
      images: images.map(function (img, i) {
        return { src: img.src, alt: img.getAttribute('alt') || ('笔记图片 ' + (i + 1)) };
      }),
      index: Math.max(0, images.indexOf(imgEl))
    };
    paintNoteLightbox();
    box.hidden = false;
  }

  function paintNoteLightbox() {
    const box = $('#neLightbox', overlayRoot);
    if (!box) return;
    const images = noteLightboxState.images || [];
    const count = images.length;
    noteLightboxState.index = count
      ? Math.max(0, Math.min(noteLightboxState.index, count - 1))
      : 0;
    const current = count ? images[noteLightboxState.index] : null;
    const img = $('.ne-lightbox-stage img', box);
    if (img) {
      if (current) {
        img.src = current.src;
        img.alt = current.alt || '查看图片';
      } else {
        img.removeAttribute('src');
        img.alt = '查看图片';
      }
    }
    const countEl = $('#neLightboxCount', box);
    if (countEl) countEl.textContent = count ? (noteLightboxState.index + 1) + ' / ' + count : '0 / 0';
    $$('.ne-lightbox-nav', box).forEach(function (btn) { btn.hidden = count < 2; });
    const downloadBtn = $('[data-action="note-lightbox-download"]', box);
    if (downloadBtn) downloadBtn.hidden = !current;
  }

  function stepNoteLightbox(delta) {
    const count = (noteLightboxState.images || []).length;
    if (count < 2) return;
    noteLightboxState.index = (noteLightboxState.index + delta + count) % count;
    paintNoteLightbox();
  }

  function downloadNoteLightbox() {
    const images = noteLightboxState.images || [];
    const current = images[noteLightboxState.index];
    if (!current) return;
    downloadImageSrc(current.src, current.alt || '笔记图片', noteLightboxState.index);
  }

  function closeNoteLightbox() {
    const box = $('#neLightbox', overlayRoot);
    if (!box) return;
    box.hidden = true;
    const img = $('.ne-lightbox-stage img', box);
    if (img) img.removeAttribute('src');
  }

  function emptyTableCell(tag) {
    const cell = document.createElement(tag || 'td');
    cell.innerHTML = '&nbsp;';
    return cell;
  }

  function currentTableCell() {
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode) return null;
    const node = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
    if (!node || !node.closest) return null;
    return node.closest('#neBody td, #neBody th');
  }

  function placeCaretAtEnd(el) {
    if (!el) return;
    const editor = el.closest('[contenteditable="true"]');
    if (editor) editor.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function updateTableBar() {
    const bar = $('#neTableBar', overlayRoot);
    const cell = currentTableCell();
    if (bar) bar.hidden = !cell;
    const body = $('#neBody', overlayRoot);
    if (body) {
      body.querySelectorAll('td.is-active, th.is-active').forEach(function (el) {
        el.classList.remove('is-active');
      });
    }
    if (cell) cell.classList.add('is-active');
    positionTableOverlay();
  }

  function tableAction(kind) {
    const cell = currentTableCell();
    if (!cell) return;
    const row = cell.parentElement;
    const table = cell.closest('table');
    if (!table || !row) return;
    const rowIndex = row.rowIndex;
    const colIndex = Array.from(row.cells).indexOf(cell);

    if (kind === 'row-before' || kind === 'row-after') {
      const newRow = document.createElement('tr');
      Array.from(row.cells).forEach(function () {
        newRow.appendChild(emptyTableCell('td'));
      });
      if (kind === 'row-before') row.before(newRow);
      else row.after(newRow);
      placeCaretAtEnd(newRow.cells[0]);
    } else if (kind === 'col-before' || kind === 'col-after') {
      Array.from(table.rows).forEach(function (r) {
        const current = r.cells[colIndex];
        if (!current) return;
        const newCell = emptyTableCell(current.tagName.toLowerCase() === 'th' ? 'th' : 'td');
        if (kind === 'col-before') current.before(newCell);
        else current.after(newCell);
      });
      const target = table.rows[rowIndex] &&
        table.rows[rowIndex].cells[colIndex + (kind === 'col-after' ? 1 : 0)];
      placeCaretAtEnd(target || cell);
    } else if (kind === 'row-delete') {
      if (table.rows.length <= 1) {
        table.remove();
      } else {
        row.remove();
        const target = table.rows[Math.min(rowIndex, table.rows.length - 1)];
        if (target) placeCaretAtEnd(target.cells[0]);
      }
    } else if (kind === 'col-delete') {
      if (row.cells.length <= 1) {
        table.remove();
      } else {
        Array.from(table.rows).forEach(function (r) {
          if (r.cells[colIndex]) r.cells[colIndex].remove();
        });
        const targetRow = table.rows[Math.min(rowIndex, table.rows.length - 1)];
        if (targetRow) {
          placeCaretAtEnd(targetRow.cells[Math.min(colIndex, targetRow.cells.length - 1)]);
        }
      }
    } else if (kind === 'header') {
      const firstRow = table.rows[0];
      if (!firstRow) return;
      const hasHeader = !!firstRow.querySelector('th');
      Array.from(firstRow.cells).forEach(function (c) {
        const el = document.createElement(hasHeader ? 'td' : 'th');
        el.innerHTML = c.innerHTML;
        if (c.colSpan > 1) el.colSpan = c.colSpan;
        if (c.rowSpan > 1) el.rowSpan = c.rowSpan;
        c.replaceWith(el);
      });
      if (table.rows[0] && table.rows[0].cells[0]) placeCaretAtEnd(table.rows[0].cells[0]);
    } else if (kind === 'row-append') {
      const lastRow = table.rows[table.rows.length - 1];
      if (lastRow) {
        const newRow = document.createElement('tr');
        Array.from(lastRow.cells).forEach(function () {
          newRow.appendChild(emptyTableCell('td'));
        });
        lastRow.after(newRow);
        placeCaretAtEnd(newRow.cells[0]);
      }
    } else if (kind === 'col-append') {
      Array.from(table.rows).forEach(function (r) {
        const last = r.cells[r.cells.length - 1];
        const tag = last && last.tagName.toLowerCase() === 'th' ? 'th' : 'td';
        r.appendChild(emptyTableCell(tag));
      });
      if (table.rows[rowIndex] && table.rows[rowIndex].cells[colIndex]) {
        placeCaretAtEnd(table.rows[rowIndex].cells[colIndex]);
      }
    } else if (kind === 'delete') {
      table.remove();
    }

    updateNoteCount();
    updateTableBar();
    hideTableMenu();
  }

  function hideTableMenu() {
    const menu = $('#neTableMenu', overlayRoot);
    if (menu) menu.hidden = true;
  }

  function positionTableOverlay() {
    const overlay = $('#neTableOverlay', overlayRoot);
    if (!overlay) return;
    const cell = currentTableCell();
    const table = cell ? cell.closest('table') : null;
    if (!table) {
      overlay.hidden = true;
      hideTableMenu();
      return;
    }
    const rect = table.getBoundingClientRect();
    const scroll = $('.ne-scroll', overlayRoot);
    const scrollRect = scroll ? scroll.getBoundingClientRect() : null;
    const topLimit = scrollRect ? scrollRect.top : 0;
    const bottomLimit = scrollRect ? scrollRect.bottom : window.innerHeight;
    if (rect.bottom < topLimit || rect.top > bottomLimit) {
      overlay.hidden = true;
      hideTableMenu();
      return;
    }
    overlay.hidden = false;
    const rowBtn = $('.ne-edge-row', overlay);
    const colBtn = $('.ne-edge-col', overlay);
    const corner = $('.ne-edge-corner', overlay);
    const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
    if (rowBtn) {
      rowBtn.style.left = clamp(rect.left + rect.width / 2 - 11, 6, window.innerWidth - 28) + 'px';
      rowBtn.style.top = clamp(rect.bottom + 3, 6, window.innerHeight - 28) + 'px';
    }
    if (colBtn) {
      colBtn.style.left = clamp(rect.right + 3, 6, window.innerWidth - 28) + 'px';
      colBtn.style.top = clamp(rect.top + rect.height / 2 - 11, 6, window.innerHeight - 28) + 'px';
    }
    if (corner) {
      corner.style.left = clamp(rect.right + 3, 6, window.innerWidth - 28) + 'px';
      corner.style.top = clamp(rect.bottom + 3, 6, window.innerHeight - 28) + 'px';
    }
    const menu = $('#neTableMenu', overlay);
    if (menu && !menu.hidden) {
      menu.style.left = clamp(rect.right + 3, 6, window.innerWidth - 190) + 'px';
      menu.style.top = clamp(rect.bottom + 30, 6, window.innerHeight - 230) + 'px';
    }
  }

  function toggleTableMenu() {
    const menu = $('#neTableMenu', overlayRoot);
    if (!menu) return;
    menu.hidden = !menu.hidden;
    positionTableOverlay();
  }

  /* ---------- Devices ---------- */

  function renderDeviceCard(device) {
    const offline = !device.online;
    return '<article class="device-card' + (offline ? ' is-offline' : '') + '" style="--dev-color:' + device.color + ';--dev-soft:' + device.soft + '">' +
      '<div class="device-top">' +
        '<span class="device-glyph">' + icon(device.icon, 18) + '</span>' +
        '<span class="device-ident">' +
          '<strong>' + esc(device.name) + '</strong>' +
          '<small>' + esc(device.brand) + ' · ' + esc(device.room) + '</small>' +
        '</span>' +
        '<span class="device-group-chip">' + esc(device.group) + '</span>' +
      '</div>' +
      '<p class="device-status">' + esc(device.status) + '</p>' +
      '<div class="device-foot">' +
        '<span class="device-dot' + (offline ? ' is-off' : '') + '">' + (offline ? '未接入' : '在线') + '</span>' +
        '<button class="device-btn' + (device.action === 'blocked' ? ' is-dim' : '') + '" type="button" data-action="device-tap" data-device-id="' + esc(device.id) + '">' + esc(device.actionLabel) + '</button>' +
      '</div>' +
    '</article>';
  }

  function renderDevices() {
    const online = devices.filter((d) => d.online).length;
    const offline = devices.length - online;

    return '' +
      '<section class="view-head">' +
        '<div class="view-head-copy">' +
          '<div class="section-eyebrow">HOME DEVICES</div>' +
          '<h1 class="view-title">家庭设备</h1>' +
          '<p class="view-sub">' + devices.length + ' 台设备 · ' + online + ' 台在线' + (offline ? ' · ' + offline + ' 台待接入' : '') + ' · 这里只做统一入口，不替代厂商 App</p>' +
        '</div>' +
      '</section>' +

      '<div class="device-note">' + icon('info', 15) +
        '<div><strong>先说清楚边界。</strong>摄像头、美的空调可以在局域网里直连。TCL 电视走 Android TV 的 ADB。' +
        '<b>米家灯分三档</b>：Yeelight 系在米家 App 里打开「局域网控制」就能直连；其余 Wi-Fi 灯要取设备 token 走云端轮询；蓝牙 Mesh 灯必须配网关。' +
        '好太太晾衣架大多没有开放接口，只有支持米家的型号才接得进来。统一由 Home Assistant 中转，这里只是它的一面墙。</div>' +
      '</div>' +

      '<div class="device-grid">' + devices.map(renderDeviceCard).join('') + '</div>' +

      '<div class="device-footnote">' + icon('alert', 14) +
        '<span>没有 Home Assistant 也能用：摄像头和空调的官方 App 扫码添加即可。<b>这里不会破解任何厂商接口。</b></span>' +
      '</div>';
  }

  function deviceTap(id) {
    const device = devices.find((d) => d.id === id);
    if (!device) return;
    if (device.action === 'blocked') {
      showToast(device.note || '这台设备还没有可用的接入方式', 'warn');
      return;
    }
    if (!device.online) {
      showToast(device.name + '当前离线，检查一下网关或电源', 'warn');
      return;
    }
    state.deviceLog.unshift({ id: id, at: new Date().toISOString() });

    if (device.action === 'view') {
      showToast('设备控制暂未接入：' + device.name, 'default');
      return;
    }

    if (device.action === 'toggle') {
      const wasOn = device.status.indexOf('已开') === 0;
      if (device.group === '照明') {
        device.status = wasOn ? '已关 · 刚刚熄灭' : '已开 · 亮度 60% · 4000K 中性光';
      } else if (device.group === '环境') {
        device.status = wasOn ? '已关 · 刚刚关机' : '已开 · 制冷 26°C · 风速自动';
      } else {
        device.status = wasOn ? '待机 · 刚刚关闭' : '已开 · 刚刚打开';
      }
      device.actionLabel = wasOn
        ? (device.group === '照明' ? '开灯' : '开机')
        : (device.group === '照明' ? '关灯' : '关机');
      render();
      showToast(device.name + ' 控制暂未接入', 'warn');
      return;
    }

    showToast('设备控制暂未接入：' + device.name, 'warn');
  }

  /* ---------- Mine ---------- */

  function renderMine() {
    const user = DATA.currentUser;
    const childCount = members.filter((m) => m.isChild).length;
    // 与 PC 侧栏一致的模块分组：底部导航放总览/资料库/记事本，
    // 「我的」只补充空间模块和工具，避免重复入口。
    const spaceTiles = [
      { view: 'growth', icon: 'sprout', name: '成长时光', sub: childCount ? childCount + ' 个孩子的第一次' : '把第一次串起来' },
      { view: 'family', icon: 'users', name: '家庭成员', sub: householdMembers().length + ' 位家人与权限' }
    ];
    const toolTiles = [
      { action: 'open-index', icon: 'spark-index', name: '一键索引', sub: '导出成清单' },
      { view: 'reminders', icon: 'bell', name: '提醒管理', sub: '生日、收件人与推送' },
      { action: 'reminder-center', icon: 'clock', name: '提醒中心', sub: '最近即将到来' }
    ];
    if (window.FVCloud && window.FVCloud.isReady() &&
        typeof window.FVCloud.canManageMembers === 'function' &&
        window.FVCloud.canManageMembers()) {
      toolTiles.push({ action: 'push-settings', icon: 'key', name: '微信推送', sub: '按人配置 SendKey' });
    }

    const tileHTML = (t) =>
      '<button class="mine-tile" type="button" ' + (t.action ? 'data-action="' + t.action + '"' : 'data-view="' + t.view + '"') + '>' +
        '<span class="mine-tile-icon">' + icon(t.icon, 18) + '</span>' +
        '<strong>' + esc(t.name) + '</strong>' +
        '<small>' + esc(t.sub) + '</small>' +
      '</button>';
    const spaceHTML = spaceTiles.map(tileHTML).join('');
    const toolHTML = toolTiles.map(tileHTML).join('');

    const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
    const accountSection = '<section class="section"><div class="section-head">' +
      '<div class="section-title-wrap"><div class="section-eyebrow">ACCOUNT</div><h2 class="section-title">账号</h2></div>' +
    '</div><div class="mine-list">' +
      (cloudReady
        ? '<div class="mine-row"><span>' + icon('key', 16) + '登录账号</span><span class="mine-value">' + esc(loginIdentifier(user.email) || '已登录') + '</span></div>' +
          '<button class="mine-row mine-row-button" type="button" data-cloud-signout><span>' + icon('logout', 16) + '退出登录</span><span class="mine-value">切换账号</span></button>'
        : '<button class="mine-row mine-row-button" type="button" data-cloud-openauth><span>' + icon('key', 16) + '登录</span><span class="mine-value">同步到云端</span></button>' +
          '<div class="mine-row"><span>' + icon('cloud', 16) + '数据状态</span><span class="mine-value">未登录</span></div>') +
    '</div></section>';

    return '' +
      '<section class="mine-hero">' +
        '<span class="avatar avatar-lg" style="--a:' + user.soft + ';--c:' + user.color + '">' + esc(user.initial) + '</span>' +
        '<div class="mine-hero-copy">' +
          '<strong>' + esc(DATA.family.name) + '</strong>' +
          '<small>' + esc(user.name) + ' · ' + esc(user.role) + ' · ' + DATA.family.members + ' 位成员</small>' +
        '</div>' +
        '<span class="mine-storage">存储空间 ' + DATA.storage.usedMb + ' MB</span>' +
      '</section>' +

      '<section class="section"><div class="section-head">' +
        '<div class="section-title-wrap"><div class="section-eyebrow">SPACE</div><h2 class="section-title">空间</h2></div>' +
        '<span class="section-sub">成长、设备与成员</span>' +
      '</div><div class="mine-grid mine-grid--space">' + spaceHTML + '</div></section>' +

      '<section class="section"><div class="section-head">' +
        '<div class="section-title-wrap"><div class="section-eyebrow">TOOLS</div><h2 class="section-title">工具</h2></div>' +
        '<span class="section-sub">索引、提醒与推送</span>' +
      '</div><div class="mine-grid">' + toolHTML + '</div></section>' +

      '<section class="section"><div class="section-head">' +
        '<div class="section-title-wrap"><div class="section-eyebrow">PREFERENCES</div><h2 class="section-title">提醒与备份</h2></div>' +
      '</div>' +
        '<div class="mine-list">' +
          '<div class="mine-row"><span>' + icon('bell', 16) + '重要笔记提醒</span><span class="mine-value">已开启</span></div>' +
          '<div class="mine-row"><span>' + icon('clock', 16) + '免打扰时段</span><span class="mine-value">22:00 – 08:00</span></div>' +
          '<div class="mine-row"><span>' + icon('cloud', 16) + '网盘链接巡检</span><span class="mine-value">每天 10:00</span></div>' +
          '<div class="mine-row"><span>' + icon('lock', 16) + '加密包</span><span class="mine-value">' + DATA.storage.encryptedCount + ' 个</span></div>' +
        '</div>' +
      '</section>' +

      accountSection;
  }

  function searchMatches(query) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return assets.filter((asset) => {
      const cat = categoryFor(asset.categoryId);
      const owner = memberFor(asset.ownerId);
      const haystack = [asset.title, asset.description, asset.tags.join(' '), cat.name, owner.name, SPACE[asset.space], TYPE[asset.type].label]
        .join(' ').toLowerCase();
      return haystack.includes(q);
    }).slice(0, 9);
  }

  function paletteResultHTML(asset, index) {
    const cat = categoryFor(asset.categoryId);
    const owner = memberFor(asset.ownerId);
    const thumb = asset.thumb
      ? '<img src="' + esc(asset.thumb) + '" alt="" loading="lazy" onerror="this.remove()">'
      : esc(cat.glyph);
    return '<button class="palette-result ' + (index === state.searchActive ? 'is-active' : '') + '" type="button" data-action="open-asset" data-asset-id="' + esc(asset.id) + '">' +
      '<span class="palette-result-icon" style="--cat-color:' + cat.color + ';--cat-soft:' + cat.soft + '">' + thumb + '</span>' +
      '<span class="palette-result-copy"><strong>' + esc(asset.title) + '</strong><small>' + esc(cat.name) + ' · ' + esc(owner.name) + ' · ' + esc(formatRelative(asset.createdAt)) + '</small></span>' +
      '<span class="pill">' + esc(TYPE[asset.type].label) + '</span>' +
      icon('arrow-up-right', 13) +
    '</button>';
  }

  function paletteBodyHTML() {
    const query = state.searchQuery.trim();
    if (!query) {
      const recentResults = assets.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
      const catButtons = categories.map((cat) =>
        '<button class="palette-category" type="button" style="--cat-color:' + cat.color + ';--cat-soft:' + cat.soft + '" data-action="search-category" data-category-id="' + esc(cat.id) + '">' +
          '<span class="palette-category-glyph">' + esc(cat.glyph) + '</span><span>' + esc(cat.name) + '</span>' +
        '</button>'
      ).join('');
      return '<div class="palette-section-label"><span>最近搜索</span><span>快捷入口</span></div>' +
        '<div class="palette-chips">' + DATA.recentSearches.map((q) => '<button class="palette-chip" type="button" data-action="search-chip" data-query="' + esc(q) + '">' + icon('clock', 10) + esc(q) + '</button>').join('') + '</div>' +
        '<div class="palette-section-label"><span>按分类浏览</span><span>' + categories.length + ' 类</span></div>' +
        '<div class="palette-category-grid">' + catButtons + '</div>' +
        '<div class="palette-section-label" style="margin-top:14px"><span>最近归档</span><span>按时间</span></div>' +
        '<div class="palette-results">' + recentResults.map((a, i) => paletteResultHTML(a, i)).join('') + '</div>';
    }
    const results = searchMatches(query);
    state.searchActive = Math.min(state.searchActive, Math.max(0, results.length - 1));
    if (!results.length) {
      return '<div class="palette-empty"><span class="empty-icon">' + icon('search', 21) + '</span><strong>没有找到「' + esc(query) + '」</strong><p>试试成员名字、分类或更短的关键字</p></div>';
    }
    return '<div class="palette-section-label"><span>搜索结果</span><span>' + results.length + ' 条</span></div>' +
      '<div class="palette-results">' + results.map((a, i) => paletteResultHTML(a, i)).join('') + '</div>' +
      '<div style="padding:9px 7px 2px;text-align:center"><button class="text-link" type="button" data-action="search-all">在资料库中查看全部结果 ' + icon('arrow-right', 12) + '</button></div>';
  }

  function updatePaletteResults() {
    const body = $('#paletteBody');
    if (!body) return;
    body.innerHTML = paletteBodyHTML();
    window.hydrateIcons(body);
  }

  function openSearch(initialQuery) {
    state.searchQuery = initialQuery || '';
    state.searchActive = 0;
    setLayer(
      '<div class="palette-layer" data-action="backdrop-close">' +
        '<section class="search-palette" role="dialog" aria-modal="true" aria-label="搜索家庭资料">' +
          '<div class="palette-head">' +
            '<span class="palette-search-icon">' + icon('search', 18) + '</span>' +
            '<input id="paletteInput" type="text" autocomplete="off" spellcheck="false" placeholder="搜索名字、标签、分类或备注…" value="' + esc(state.searchQuery) + '" aria-label="搜索家庭资料" />' +
            '<span class="palette-esc">ESC</span>' +
          '</div>' +
          '<div class="palette-body" id="paletteBody">' + paletteBodyHTML() + '</div>' +
          '<div class="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 打开</span><span class="spacer"></span><span>' + icon('shield', 11) + ' 仅在家庭空间内搜索</span></div>' +
        '</section>' +
      '</div>',
      true,
      '#paletteInput'
    );
  }

  function movePaletteSelection(direction) {
    const results = $$('.palette-result', overlayRoot);
    if (!results.length) return;
    state.searchActive = (state.searchActive + direction + results.length) % results.length;
    results.forEach((el, i) => el.classList.toggle('is-active', i === state.searchActive));
    const active = results[state.searchActive];
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
  }

  /* ---------- Notifications & profile ---------- */

  function openNotifications() {
    const reminders = assets
      .filter((a) => {
        const d = daysUntil(a.expiry);
        return d !== null && d <= 30;
      })
      .sort((a, b) => daysUntil(a.expiry) - daysUntil(b.expiry))
      .slice(0, 4);
    const birthdayItems = (window.FVLunar ? window.FVLunar.upcomingBirthdays(members, 30) : []).slice(0, 3);
    const birthdayNotify = birthdayItems.map((item) => {
      const next = item.next;
      return '<button class="notify-item" type="button" data-action="open-member" data-member-id="' + esc(item.member.id) + '">' +
        '<span class="notify-icon">' + icon('heart', 14) + '</span>' +
        '<span class="notify-copy"><strong>' + esc(item.member.name) + ' 的生日</strong><small>' + (next.daysLeft === 0 ? '今天' : next.daysLeft + ' 天后') + ' · ' + esc(next.display) + ' · 09:00 提醒</small></span>' +
      '</button>';
    }).join('');
    const importantNotes = notes
      .filter((note) => note.important)
      .sort((a, b) => String(b.updated).localeCompare(String(a.updated)))
      .slice(0, 3);
    const noteNotify = importantNotes.map((note) =>
      '<button class="notify-item" type="button" data-action="open-note" data-note-id="' + esc(note.id) + '">' +
        '<span class="notify-icon">' + icon('note', 14) + '</span>' +
        '<span class="notify-copy"><strong>' + esc(note.title) + '</strong><small>' + esc(notePreview(note) || '重要笔记') + (note.remind ? ' · ' + esc(noteRemindText(note)) : '') + '</small></span>' +
      '</button>'
    ).join('');
    const items = reminders.map((asset) => {
      const s = statusFor(asset);
      const isRed = s.key === 'expired';
      return '<button class="notify-item" type="button" data-action="open-asset" data-asset-id="' + esc(asset.id) + '">' +
        '<span class="notify-icon ' + (isRed ? 'is-red' : '') + '">' + icon(isRed ? 'alert' : 'clock', 14) + '</span>' +
        '<span class="notify-copy"><strong>' + esc(asset.title) + '</strong><small>' + esc(s.label) + ' · 点击查看资料详情</small></span>' +
      '</button>';
    }).join('');
    setLayer(
      '<div class="popover-scrim" data-action="close-popover"></div>' +
      '<section class="notify-popover" role="dialog" aria-label="到期提醒">' +
        '<div class="popover-head"><strong>提醒</strong><small>' + (reminders.length + birthdayItems.length + importantNotes.length) + ' 项需要留意</small></div>' +
        '<div class="notify-list">' + (noteNotify + birthdayNotify + items || '<div class="palette-empty" style="min-height:140px"><strong>暂时没有待办</strong><p>到期前 30 天、生日前 1 周、重要笔记会在这里提醒你</p></div>') + '</div>' +
        '<div class="popover-foot"><button class="text-link" type="button" data-action="reminder-center">打开提醒中心 ' + icon('arrow-right', 12) + '</button></div>' +
      '</section>',
      false
    );
  }

  function reminderWhenParts(date) {
    const pad = (n) => String(n).padStart(2, '0');
    const iso = date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
    const diff = daysUntil(iso);
    const day = diff === 0 ? '今天' : diff === 1 ? '明天' : formatShort(iso);
    return { day: day, time: pad(date.getHours()) + ':' + pad(date.getMinutes()) };
  }

  function nextFromPlan(baseISO, plan) {
    const now = new Date();
    let best = null;
    (plan || []).forEach((r) => {
      const at = new Date(baseISO + 'T' + (r.time || '09:00') + ':00');
      if (isNaN(at.getTime())) return;
      at.setDate(at.getDate() + Number(r.offset || 0));
      if (at >= now && (!best || at < best)) best = at;
    });
    return best;
  }

  function reminderCenterItems() {
    const items = [];
    notes.forEach((note) => {
      const next = noteNextRemind(note);
      if (!next) return;
      const when = new Date(next.at);
      if (isNaN(when.getTime())) return;
      const repeatText = note.repeat === 'daily' ? ' · 每日' : note.repeat === 'monthly' ? ' · 每月' : note.repeat === 'yearly' ? ' · 每年' : '';
      items.push({
        when: when,
        title: note.title,
        sub: '笔记 · ' + noteOffsetLabel(next.offset) + repeatText,
        icon: 'note',
        action: 'open-note',
        id: note.id,
        source: '笔记'
      });
    });

    if (window.FVLunar) {
      members.forEach((member) => {
        if (!member.birthday) return;
        const next = window.FVLunar.nextBirthday(member);
        if (!next) return;
        const plan = (member.reminders && member.reminders.length)
          ? member.reminders
          : window.FVLunar.reminderPlan();
        const when = nextFromPlan(next.date, plan) || new Date(next.date + 'T09:00:00');
        const planText = plan.map((r) => noteOffsetLabel(r.offset) + ' ' + (r.time || '09:00')).join(' / ');
        items.push({
          when: when,
          title: member.name + ' 的生日',
          sub: '生日 · ' + planText,
          icon: 'heart',
          action: 'open-member',
          id: member.id,
          source: '生日'
        });
      });
      relatives.forEach((relative) => {
        if (!relative.birthday) return;
        const next = window.FVLunar.nextBirthday(relative);
        if (!next) return;
        const plan = Array.isArray(relative.reminderOffsets) && relative.reminderOffsets.length
          ? relative.reminderOffsets.map(function (offset) {
              return { offset: offset, time: relative.remindTime || '09:00' };
            })
          : window.FVLunar.reminderPlan();
        const when = nextFromPlan(next.date, plan) || new Date(next.date + 'T09:00:00');
        items.push({
          when: when,
          title: relative.name + ' 的生日',
          sub: '亲人 · 仅生日提醒',
          icon: 'heart',
          action: 'open-reminder-page',
          id: relative.id,
          source: '亲人'
        });
      });
    }

    const assetPlan = [{ offset: -30, time: '09:00' }, { offset: -1, time: '09:00' }, { offset: 0, time: '09:00' }];
    assets.forEach((asset) => {
      if (!asset.expiry) return;
      const when = nextFromPlan(asset.expiry, assetPlan) || new Date(asset.expiry + 'T09:00:00');
      if (isNaN(when.getTime()) || when < new Date()) return;
      items.push({
        when: when,
        title: asset.title,
        sub: '资料到期 · 提前 30 天 / 1 天 / 当天',
        icon: 'clock',
        action: 'open-asset',
        id: asset.id,
        source: '资料'
      });
    });

    // 疫苗 / 儿保：按国家免疫规划及广东省现行方案提前一周生成待办，和微信推送保持一致。
    if (window.FVCloud && window.FVCloud.isReady()) {
      const now = new Date();
      members.forEach((member) => {
        if (!member.isChild || !member.birthday) return;
        const records = healthEvents.filter(function (r) { return r.memberId === member.id; });
        const plan = computeHealthPlan(member, records);
        if (!plan) return;
        const pending = [];
        if (plan.nextRequiredShot) pending.push(Object.assign({ kind: 'vaccine' }, plan.nextRequiredShot));
        if (plan.nextCheckup) pending.push(Object.assign({ kind: 'checkup' }, plan.nextCheckup));
        pending.forEach((item) => {
          const dueAt = new Date(item.dueOn + 'T09:00:00');
          const when = new Date(dueAt.getTime() - 7 * 86400000);
          if (isNaN(when.getTime()) || when < now) return;
          const label = item.kind === 'checkup'
            ? item.title
            : item.title + (item.dose ? ' 第 ' + item.dose + ' 剂' : '');
          items.push({
            when: when,
            title: member.name + ' · ' + label,
            sub: (item.kind === 'checkup' ? '儿保体检' : '疫苗接种') + ' · 提前 1 周 · ' + formatDate(item.dueOn),
            icon: item.kind === 'checkup' ? 'heart' : 'shield',
            action: 'open-health',
            id: member.id,
            source: item.kind === 'checkup' ? '儿保' : '疫苗'
          });
        });
      });
    }

    items.sort((a, b) => a.when - b.when);
    return items;
  }

  function openReminderCenter() {
    const items = reminderCenterItems();
    const rows = items.map((item) => {
      let attrs = '';
      if (item.action === 'open-note') attrs = ' data-note-id="' + esc(item.id) + '"';
      else if (item.action === 'open-member') attrs = ' data-member-id="' + esc(item.id) + '"';
      else if (item.action === 'open-health') attrs = ' data-owner="' + esc(item.id) + '"';
      else if (item.action === 'open-reminder-page') attrs = '';
      else attrs = ' data-asset-id="' + esc(item.id) + '"';
      const when = reminderWhenParts(item.when);
      return '<button class="reminder-row" type="button" data-action="' + item.action + '"' + attrs + '>' +
        '<span class="reminder-icon">' + icon(item.icon, 16) + '</span>' +
        '<span class="reminder-copy"><strong>' + esc(item.title) + '</strong><small>' + esc(item.sub) + '</small></span>' +
        '<span class="reminder-when"><strong>' + esc(when.day) + '</strong><small>' + esc(when.time) + '</small></span>' +
        '<span class="reminder-tag">' + esc(item.source) + '</span>' +
      '</button>';
    }).join('');

    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal reminder-center" role="dialog" aria-modal="true" aria-labelledby="reminderCenterTitle">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">REMINDER CENTER</div>' +
            '<h2 class="modal-title" id="reminderCenterTitle">提醒中心</h2>' +
            '<p class="modal-sub">笔记、家人生日、资料到期，以及提前一周的疫苗/儿保待办都会汇总到这里。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<div class="push-card">' +
              '<div class="push-copy"><strong>微信提醒推送</strong><small>绑定 Server酱后按人私发：笔记只发给创建者；生日、到期提醒，以及提前一周的疫苗/儿保待办发给所有绑定成员。</small></div>' +
              '<div class="push-actions">' +
                ((typeof window.FVCloud.canManageMembers === 'function' && window.FVCloud.canManageMembers())
                  ? '<button class="btn btn-outline btn-sm" type="button" data-action="push-settings">配置推送</button>'
                  : '') +
                '<button class="btn btn-outline btn-sm" type="button" data-action="push-test">发送测试</button>' +
              '</div>' +
            '</div>' +
            (rows
              ? '<div class="reminder-list">' + rows + '</div>'
              : '<div class="note-empty"><span>' + icon('bell', 22) + '</span><strong>还没有即将到来的提醒</strong><small>在记事本里给笔记设置提醒，或者给家人设置生日。</small></div>') +
          '</div>' +
          '<footer class="modal-foot">' +
            '<span class="foot-note">' + items.length + ' 项即将到来</span>' +
            '<button class="btn btn-ghost" type="button" data-view="reminders">管理提醒</button>' +
            '<button class="btn btn-primary" type="button" data-action="close-layer">关闭</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true
    );
  }

  /* ---------- 提醒管理页面 ---------- */

  const REMINDER_OFFSET_PRESETS = [-30, -14, -7, -3, -1, 0];

  function birthdayPlanFor(member) {
    return (member && member.reminders && member.reminders.length)
      ? member.reminders
      : (window.FVLunar ? window.FVLunar.reminderPlan() : []);
  }

  function birthdayRecipientsFor(memberId) {
    return birthdayRecipients
      .filter(function (row) { return row.memberId === memberId; })
      .map(function (row) {
        return members.find(function (m) { return m.id === row.recipientMemberId; });
      })
      .filter(Boolean);
  }

  function ensurePushBindingStatus() {
    if (state.pushBoundMemberIds) return;
    if (!(window.FVCloud && window.FVCloud.isReady() &&
        typeof window.FVCloud.canManageMembers === 'function' && window.FVCloud.canManageMembers())) {
      return;
    }
    state.pushBoundMemberIds = [];
    window.FVCloud.getPushBindings().then(function (rows) {
      state.pushBoundMemberIds = (rows || [])
        .filter(function (row) { return row.enabled !== false && row.send_key; })
        .map(function (row) { return row.member_id; });
      if (state.view === 'reminders') render();
    }).catch(function (err) {
      console.warn('[家序] 读取推送绑定失败：', err);
    });
  }

  function renderReminders() {
    ensurePushBindingStatus();
    const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
    const canManage = cloudReady && typeof window.FVCloud.canManageMembers === 'function' && window.FVCloud.canManageMembers();
    const canFollow = cloudReady;
    const myMemberId = (DATA.currentUser && DATA.currentUser.memberId) || null;
    const household = householdMembers();
    const withBirthday = members.filter(function (m) { return !!m.birthday; });
    const boundIds = state.pushBoundMemberIds || [];
    const configuredCount = relatives.filter(function (r) {
      return Array.isArray(r.pushMemberIds) && r.pushMemberIds.length;
    }).length;

    const cards = withBirthday.map(function (member) {
      const next = window.FVLunar ? window.FVLunar.nextBirthday(member) : null;
      const plan = birthdayPlanFor(member);
      const recipients = birthdayRecipientsFor(member.id);
      const planHTML = plan.length
        ? plan.map(function (row) {
            return '<span class="rm-chip">' + esc(reminderOffsetLabel(row.offset)) + ' · ' + esc(row.time || '09:00') + '</span>';
          }).join('')
        : '<span class="rm-chip is-muted">未设置提醒</span>';
      const recipientHTML = recipients.length
        ? recipients.map(function (m) {
            const unbound = boundIds.length && boundIds.indexOf(m.id) === -1;
            return '<span class="rm-chip">' + esc(m.name) + (unbound ? '<i>未绑定</i>' : '') + '</span>';
          }).join('')
        : '<span class="rm-chip is-muted">所有已绑定推送的家人</span>';
      const nextText = next
        ? formatDate(next.date) + ' · ' + (next.daysLeft === 0 ? '今天' : (next.daysLeft > 0 ? '还有 ' + next.daysLeft + ' 天' : '已过'))
        : '';
      return '<article class="reminder-manage-card" style="--a:' + member.soft + ';--c:' + member.color + '">' +
        '<span class="avatar avatar-md" style="--a:' + member.soft + ';--c:' + member.color + '">' + esc(member.initial) + '</span>' +
        '<div class="rm-main">' +
          '<div class="rm-title"><strong>' + esc(member.name) + '</strong><small>' + esc(member.relation || '') + ' · ' + esc(memberBirthdayText(member) || '未设置生日') + '</small></div>' +
          (nextText ? '<div class="rm-next">' + icon('calendar', 11) + esc(nextText) + '</div>' : '') +
          '<div class="rm-meta"><span class="rm-label">提醒</span>' + planHTML + '</div>' +
          '<div class="rm-meta"><span class="rm-label">收件人</span>' + recipientHTML + '</div>' +
        '</div>' +
        (canManage
          ? '<button class="btn btn-outline btn-sm" type="button" data-action="edit-birthday-rule" data-member-id="' + esc(member.id) + '">' + icon('edit', 12) + '管理</button>'
          : '<span class="rm-readonly">仅管理员可改</span>') +
      '</article>';
    }).join('');

    const followedOnly = !!(state.reminders && state.reminders.onlyFollowed && myMemberId);
    const relativeSource = followedOnly
      ? relatives.filter(function (r) {
          return (r.pushMemberIds || []).indexOf(myMemberId) !== -1;
        })
      : relatives;
    const relativeCards = relativeSource.map(function (relative, index) {
      const palette = MEMBER_COLORS[index % MEMBER_COLORS.length];
      const initial = String(relative.name || '亲').slice(0, 1);
      const next = window.FVLunar ? window.FVLunar.nextBirthday(relative) : null;
      const plan = Array.isArray(relative.reminderOffsets) && relative.reminderOffsets.length
        ? relative.reminderOffsets.map(function (offset) {
            return { offset: offset, time: relative.remindTime || '09:00' };
          })
        : (window.FVLunar
          ? window.FVLunar.reminderPlan()
          : [{ offset: -7, time: '09:00' }, { offset: -1, time: '09:00' }, { offset: 0, time: '09:00' }]);
      const recipients = (relative.pushMemberIds || [])
        .map(function (id) { return members.find(function (m) { return m.id === id; }); })
        .filter(Boolean);
      const planHTML = plan.map(function (row) {
        return '<span class="rm-chip">' + esc(reminderOffsetLabel(row.offset)) + ' · ' + esc(row.time || '09:00') + '</span>';
      }).join('');
      const recipientHTML = recipients.length
        ? recipients.map(function (m) {
            const unbound = boundIds.length && boundIds.indexOf(m.id) === -1;
            return '<span class="rm-chip">' + esc(m.name) + (unbound ? '<i>未绑定</i>' : '') + '</span>';
          }).join('')
        : '<span class="rm-chip is-muted">所有已绑定推送的家人</span>';
      const nextText = next
        ? formatDate(next.date) + ' · ' + (next.daysLeft === 0 ? '今天' : (next.daysLeft > 0 ? '还有 ' + next.daysLeft + ' 天' : '已过'))
        : '';
      const canEditRelative = canFollow;
      const followedByMe = !!myMemberId && (relative.pushMemberIds || []).indexOf(myMemberId) !== -1;
      const followChip = myMemberId
        ? '<span class="rm-chip ' + (followedByMe ? 'is-self' : 'is-muted') + '">' + (followedByMe ? '我关注' : '我未关注') + '</span>'
        : '';
      return '<article class="reminder-manage-card" style="--a:' + palette.soft + ';--c:' + palette.color + '">' +
        '<span class="avatar avatar-md" style="--a:' + palette.soft + ';--c:' + palette.color + '">' + esc(initial) + '</span>' +
        '<div class="rm-main">' +
          '<div class="rm-title"><strong>' + esc(relative.name) + '</strong><span class="rm-chip is-relative">亲人 · 仅生日提醒</span>' + followChip + '<small>' + esc(relative.relation || '亲人') + ' · ' + esc(memberBirthdayText(relative) || '') + '</small></div>' +
          (nextText ? '<div class="rm-next">' + icon('calendar', 11) + esc(nextText) + '</div>' : '') +
          '<div class="rm-meta"><span class="rm-label">提醒</span>' + planHTML + '</div>' +
          '<div class="rm-meta"><span class="rm-label">收件人</span>' + recipientHTML + '</div>' +
        '</div>' +
        '<span class="rm-actions">' +
          (canEditRelative
            ? '<button class="btn btn-ghost btn-sm" type="button" data-action="edit-relative" data-relative-id="' + esc(relative.id) + '">' + icon('edit', 12) + '编辑</button>'
            : '') +
          (canFollow
            ? '<button class="btn btn-outline btn-sm" type="button" data-action="edit-relative-rule" data-relative-id="' + esc(relative.id) + '">' + icon('users', 12) + '关注设置</button>'
            : '<span class="rm-readonly">登录后可设置</span>') +
        '</span>' +
      '</article>';
    }).join('');

    const boundText = !canManage
      ? '仅管理员可见'
      : state.pushBoundMemberIds === null
        ? '读取中…'
        : (boundIds.length
          ? boundIds.map(function (id) {
              const m = members.find(function (x) { return x.id === id; });
              return m ? m.name : '';
            }).filter(Boolean).join('、')
          : '暂无');

    return '<div class="page-head">' +
        '<div class="page-title-block">' +
          '<div class="page-eyebrow">REMINDERS · KEPT IN STEP</div>' +
          '<h1 class="page-title">提醒管理 <em>/</em> 生日、收件人和推送</h1>' +
          '<p class="page-sub">小家庭的生日全员提醒；亲人的生日只提醒关注她的家人。默认提前 7 天、1 天和当天 09:00。</p>' +
          (canManage ? '' : '<p class="field-hint">亲人的生日全家都可以新增和修改；家人的生日提醒由管理员维护。</p>') +
        '</div>' +
        '<div class="page-actions">' +
          (cloudReady ? '<button class="btn btn-primary" type="button" data-action="add-relative">' + icon('plus', 14) + '添加亲人</button>' : '') +
          (canManage ? '<button class="btn btn-outline" type="button" data-action="push-settings">' + icon('key', 14) + '微信推送</button>' : '') +
          '<button class="btn ' + (canManage ? 'btn-outline' : 'btn-primary') + '" type="button" data-action="reminder-center">' + icon('bell', 14) + '提醒中心</button>' +
        '</div>' +
      '</div>' +
      '<section class="section reminder-page">' +
        '<div class="reminder-summary">' +
          '<div class="reminder-summary-card"><small>小家庭</small><strong>' + household.length + '</strong><span>亲人 ' + relatives.length + ' 位 · 仅生日提醒</span></div>' +
          (canManage
            ? '<div class="reminder-summary-card"><small>已绑定微信推送</small><strong>' + boundIds.length + '</strong><span>' + esc(boundText) + '</span></div>'
            : '<div class="reminder-summary-card"><small>我关注的亲人</small><strong>' + relatives.filter(function (r) { return myMemberId && (r.pushMemberIds || []).indexOf(myMemberId) !== -1; }).length + '</strong><span>位 · 只提醒你关注的人</span></div>') +
          '<div class="reminder-summary-card"><small>单独配置收件人</small><strong>' + configuredCount + '</strong><span>位亲人的生日</span></div>' +
        '</div>' +
        '<div class="section-head"><div class="section-title-wrap"><div class="section-eyebrow">BIRTHDAYS</div><h2 class="section-title">生日提醒</h2></div></div>' +
        (withBirthday.length
          ? '<div class="reminder-manage-list">' + cards + '</div>'
          : '<div class="health-empty">还没有成员设置生日。</div>') +
      '</section>' +
      '<section class="section">' +
        '<div class="section-head"><div class="section-title-wrap"><div class="section-eyebrow">RELATIVES</div><h2 class="section-title">亲人 <span class="section-count">仅生日提醒 · 不占家庭名额</span></h2></div>' +
          '<div class="rm-actions">' +
            (cloudReady && myMemberId
              ? '<button class="btn btn-outline btn-sm follow-filter' + (followedOnly ? ' is-active' : '') + '" type="button" data-action="toggle-followed-relatives">' + icon('users', 12) + '只看我关注的</button>'
              : '') +
            (cloudReady ? '<button class="btn btn-primary btn-sm" type="button" data-action="add-relative">' + icon('plus', 14) + '添加亲人</button>' : '') +
          '</div>' +
        '</div>' +
        (relativeCards
          ? '<div class="reminder-manage-list">' + relativeCards + '</div>'
          : '<div class="health-empty">' + (followedOnly ? '你还没有关注任何亲人。取消筛选后可以设置关注。' : '还没有添加亲人。亲人只用于生日提醒，不算家庭成员。') + '</div>') +
      '</section>' +
      '<section class="section">' +
        '<div class="section-head"><div class="section-title-wrap"><div class="section-eyebrow">MORE</div><h2 class="section-title">其它提醒</h2></div></div>' +
        '<div class="reminder-links">' +
          '<button class="reminder-link" type="button" data-view="growth"><span>' + icon('shield', 16) + '</span><strong>疫苗与儿保</strong><small>提前 1 周 / 已到期每天提醒</small></button>' +
          '<button class="reminder-link" type="button" data-view="notes"><span>' + icon('note', 16) + '</span><strong>记事本</strong><small>笔记提醒与逾期补推</small></button>' +
          '<button class="reminder-link" type="button" data-view="library"><span>' + icon('clock', 16) + '</span><strong>资料到期</strong><small>提前 30 天 / 1 天 / 当天</small></button>' +
        '</div>' +
      '</section>';
  }

  function openBirthdayRuleEditor(memberId) {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('登录后才能修改提醒', 'warn');
      return;
    }
    if (!(typeof window.FVCloud.canManageMembers === 'function' && window.FVCloud.canManageMembers())) {
      showToast('家人的生日提醒由管理员维护', 'warn');
      return;
    }
    const member = members.find(function (m) { return m.id === memberId; });
    if (!member) return;

    const plan = birthdayPlanFor(member);
    const activeOffsets = plan.map(function (row) { return Number(row.offset); });
    const extraOffsets = activeOffsets.filter(function (offset) {
      return REMINDER_OFFSET_PRESETS.indexOf(offset) === -1;
    });
    const offsets = REMINDER_OFFSET_PRESETS.concat(extraOffsets)
      .sort(function (a, b) { return a - b; });
    const time = plan.length ? String(plan[0].time || '09:00').slice(0, 5) : '09:00';

    state.reminderEdit = { memberId: memberId };
    state.reminderBusy = false;

    const offsetHTML = offsets.map(function (offset) {
      const checked = activeOffsets.indexOf(offset) !== -1;
      return '<label class="reminder-offset-option"><input type="checkbox" data-reminder-offset="' + offset + '"' + (checked ? ' checked' : '') + ' />' +
        esc(reminderOffsetLabel(offset)) + '</label>';
    }).join('');

    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal reminder-rule-modal" role="dialog" aria-modal="true" aria-label="管理生日提醒">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">BIRTHDAY · ' + esc(member.name) + '</div>' +
            '<h2 class="modal-title">管理生日提醒</h2>' +
            '<p class="modal-sub">' + esc(memberBirthdayText(member) || '') + ' · 小家庭的生日提醒会发给所有已绑定推送的家人。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<div class="form-section-title">' + icon('clock', 12) + '提醒时间</div>' +
            '<div class="reminder-offset-grid">' + offsetHTML + '</div>' +
            '<label class="field reminder-time-field"><span>发送时间</span>' +
              '<input class="input" type="time" id="reminderTime" value="' + esc(time) + '" />' +
            '</label>' +
          '</div>' +
          '<footer class="modal-foot">' +
            '<span class="foot-note">修改后立即生效</span>' +
            '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
            '<button class="btn btn-primary" type="button" data-action="birthday-rule-save">保存</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true,
      '#reminderTime'
    );
  }

  function openRelativeRuleEditor(relativeId) {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('登录后才能管理关注', 'warn');
      return;
    }
    const relative = relatives.find(function (r) { return r.id === relativeId; });
    if (!relative) return;
    const chosen = (relative.pushMemberIds || []).map(String);
    state.relativeEdit = { relativeId: relativeId };
    state.relativeBusy = false;
    const plan = window.FVLunar
      ? window.FVLunar.reminderPlan()
      : [{ offset: -7, time: '09:00' }, { offset: -1, time: '09:00' }, { offset: 0, time: '09:00' }];
    const planHTML = plan.map(function (row) {
      return '<span class="rm-chip">' + esc(reminderOffsetLabel(row.offset)) + ' · ' + esc(row.time || '09:00') + '</span>';
    }).join('');
    const recipientHTML = householdMembers().map(function (m) {
      const checked = chosen.indexOf(m.id) !== -1;
      return '<label class="reminder-recipient-option"><input type="checkbox" data-reminder-recipient="' + esc(m.id) + '"' + (checked ? ' checked' : '') + ' />' +
        '<span class="avatar avatar-sm" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>' +
        '<span>' + esc(m.name) + '</span></label>';
    }).join('');

    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal reminder-rule-modal" role="dialog" aria-modal="true" aria-label="管理亲人生日提醒">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">RELATIVE · ' + esc(relative.name) + '</div>' +
            '<h2 class="modal-title">亲人关注设置</h2>' +
            '<p class="modal-sub">' + esc(memberBirthdayText(relative) || '') + ' · 勾选关注这位亲人的家人，只有勾选的人会收到生日提醒。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<div class="form-section-title">' + icon('clock', 12) + '提醒时间</div>' +
            '<div class="reminder-offset-grid">' + planHTML + '</div>' +
            '<div class="form-section-title">' + icon('users', 12) + '收件人</div>' +
            '<p class="field-hint">勾选自己或想一起关注的家人；不勾选任何家人时，发给所有已绑定微信推送的家人。</p>' +
            '<div class="reminder-recipient-grid">' + recipientHTML + '</div>' +
          '</div>' +
          '<footer class="modal-foot">' +
            '<span class="foot-note">修改后立即生效</span>' +
            '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
            '<button class="btn btn-primary" type="button" data-action="relative-rule-save">保存</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true
    );
  }

  function openRelativeEditor(relativeId) {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('登录后才能管理亲人', 'warn');
      return;
    }
    const relative = relativeId
      ? relatives.find(function (r) { return r.id === relativeId; })
      : null;
    if (relativeId && !relative) return;
    state.relativeCalendar = relative ? relative.birthdayCalendar : 'lunar';
    state.relativeFormId = relative ? relative.id : null;
    state.relativeBusy = false;

    const calendar = state.relativeCalendar;
    const birth = relative ? String(relative.birthday || '').split('-').map(Number) : [];
    const nowYear = new Date().getFullYear();
    const defaultYear = birth[0] || 1990;
    let yearOptions = '';
    for (let y = nowYear; y >= 1900; y -= 1) {
      yearOptions += '<option value="' + y + '"' + (y === defaultYear ? ' selected' : '') + '>' + y + ' 年</option>';
    }
    const monthOptions = Array.from({ length: 12 }, function (_, i) {
      const month = i + 1;
      const label = window.FVLunar ? window.FVLunar.formatLunarMonth(month) : month + ' 月';
      return '<option value="' + month + '"' + (birth[1] === month ? ' selected' : '') + '>' + label + '</option>';
    }).join('');
    const dayOptions = Array.from({ length: 30 }, function (_, i) {
      const day = i + 1;
      const label = window.FVLunar ? window.FVLunar.formatLunarDay(day) : day;
      return '<option value="' + day + '"' + (birth[2] === day ? ' selected' : '') + '>' + label + '</option>';
    }).join('');
    const offsets = relative && Array.isArray(relative.reminderOffsets) && relative.reminderOffsets.length
      ? relative.reminderOffsets.map(Number)
      : [-7, -1, 0];
    const offsetHTML = REMINDER_OFFSET_PRESETS.map(function (offset) {
      return '<label class="reminder-offset-option"><input type="checkbox" data-relative-offset="' + offset + '"' + (offsets.indexOf(offset) !== -1 ? ' checked' : '') + ' />' +
        esc(reminderOffsetLabel(offset)) + '</label>';
    }).join('');
    const chosen = relative ? (relative.pushMemberIds || []).map(String) : [];
    const recipientHTML = householdMembers().map(function (m) {
      return '<label class="reminder-recipient-option"><input type="checkbox" data-reminder-recipient="' + esc(m.id) + '"' + (chosen.indexOf(m.id) !== -1 ? ' checked' : '') + ' />' +
        '<span class="avatar avatar-sm" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>' +
        '<span>' + esc(m.name) + '</span></label>';
    }).join('');
    const gregorianValue = relative && calendar === 'gregorian' ? relative.birthday : '';

    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal reminder-rule-modal" role="dialog" aria-modal="true" aria-label="' + (relative ? '编辑亲人' : '添加亲人') + '">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">' + (relative ? 'EDIT RELATIVE' : 'ADD RELATIVE') + '</div>' +
            '<h2 class="modal-title">' + (relative ? '编辑亲人' : '添加亲人') + '</h2>' +
            '<p class="modal-sub">亲人只用于生日提醒，不会出现在家庭成员和资料归属里。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<div class="form-grid">' +
              '<label class="field"><span>姓名</span><input class="input" id="relativeName" type="text" maxlength="40" value="' + esc(relative ? relative.name : '') + '" placeholder="例如：宋佩" /></label>' +
              '<label class="field"><span>关系</span><input class="input" id="relativeRelation" type="text" maxlength="30" value="' + esc(relative ? relative.relation : '') + '" placeholder="例如：姐姐 / 外婆" /></label>' +
              '<div class="field field-span-2"><span>生日</span>' +
                '<div class="birthday-calendar-seg" role="tablist" aria-label="生日历法">' +
                  '<button type="button" data-action="relative-calendar" data-calendar="gregorian" role="tab" aria-selected="' + (calendar === 'gregorian') + '" class="' + (calendar === 'gregorian' ? 'is-active' : '') + '">公历</button>' +
                  '<button type="button" data-action="relative-calendar" data-calendar="lunar" role="tab" aria-selected="' + (calendar === 'lunar') + '" class="' + (calendar === 'lunar' ? 'is-active' : '') + '">农历</button>' +
                '</div>' +
                '<div class="birthday-wrap" id="relativeGregorianWrap"' + (calendar === 'gregorian' ? '' : ' hidden') + '>' +
                  '<input class="input" id="relativeBirthday" type="date" value="' + esc(gregorianValue) + '" />' +
                '</div>' +
                '<div class="birthday-lunar" id="relativeLunarWrap"' + (calendar === 'lunar' ? '' : ' hidden') + '>' +
                  '<select class="select-input" id="relativeLunarYear" aria-label="农历年">' + yearOptions + '</select>' +
                  '<select class="select-input" id="relativeLunarMonth" aria-label="农历月">' + monthOptions + '</select>' +
                  '<select class="select-input" id="relativeLunarDay" aria-label="农历日">' + dayOptions + '</select>' +
                  '<label class="lunar-leap"><input type="checkbox" id="relativeLunarLeap"' + (relative && relative.birthdayIsLeap ? ' checked' : '') + ' /> 闰月</label>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="form-section-title">' + icon('clock', 12) + '提醒时间</div>' +
            '<div class="reminder-offset-grid">' + offsetHTML + '</div>' +
            '<label class="field reminder-time-field"><span>发送时间</span>' +
              '<input class="input" type="time" id="relativeRemindTime" value="' + esc(relative && relative.remindTime ? relative.remindTime : '09:00') + '" />' +
            '</label>' +
            '<div class="form-section-title">' + icon('users', 12) + '生日提醒发给</div>' +
            '<p class="field-hint">只勾选关注这位亲人的家人；不勾选时发给所有已绑定微信推送的家人。</p>' +
            '<div class="reminder-recipient-grid">' + recipientHTML + '</div>' +
          '</div>' +
          '<footer class="modal-foot">' +
            (relative ? '<button class="btn btn-ghost member-delete" type="button" data-action="relative-delete">删除亲人</button>' : '') +
            '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
            '<button class="btn btn-primary" type="button" data-action="relative-add-save">' + (relative ? '保存修改' : '保存') + '</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true,
      '#relativeName'
    );
  }

  function pushSettingsHTML(bindings) {
    const byMember = {};
    (bindings || []).forEach(function (binding) {
      byMember[binding.member_id] = binding;
    });
    const rows = householdMembers()
      .filter(function (m) { return m.role !== 'shared'; })
      .map(function (m) {
        const binding = byMember[m.id];
        return '<div class="push-member">' +
          '<span class="avatar" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>' +
          '<span class="push-member-copy"><strong>' + esc(m.name) + '</strong><small>' + esc(m.relation) + '</small></span>' +
          '<input class="input push-key-input" data-member-id="' + esc(m.id) + '" type="text" autocomplete="off" spellcheck="false" placeholder="SCT..." value="' + esc(binding ? binding.send_key : '') + '" />' +
          '<label class="push-enable"><input type="checkbox" data-member-id="' + esc(m.id) + '"' + (binding && binding.enabled === false ? '' : ' checked') + ' /><span>开启</span></label>' +
        '</div>';
      }).join('');

    return '<div class="modal-backdrop" data-action="backdrop-close">' +
      '<section class="modal push-settings" role="dialog" aria-modal="true" aria-labelledby="pushSettingsTitle">' +
        '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
        '<header class="modal-head">' +
          '<div class="modal-head-kicker">WECHAT PUSH</div>' +
          '<h2 class="modal-title" id="pushSettingsTitle">微信推送设置</h2>' +
          '<p class="modal-sub">给小家庭的 ' + householdMembers().length + ' 位家人配置 Server酱 SendKey。亲人只参与生日提醒，不需要绑定。</p>' +
        '</header>' +
        '<div class="modal-body">' +
          '<div class="push-member-list">' + rows + '</div>' +
          '<p class="push-hint">在 sct.ftqq.com 用微信扫码登录后复制 SendKey。关注「Server酱」服务号后，记得关闭消息免打扰、置顶并设为重要通知。留空表示不推送。</p>' +
        '</div>' +
        '<footer class="modal-foot">' +
          '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
          '<button class="btn btn-primary" type="button" data-action="push-save-all">保存全部</button>' +
        '</footer>' +
      '</section>' +
    '</div>';
  }

  function openPushSettings() {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('请先登录后再配置微信推送', 'warn');
      return;
    }
    if (!(typeof window.FVCloud.canManageMembers === 'function' && window.FVCloud.canManageMembers())) {
      showToast('只有家庭管理员可以配置推送', 'warn');
      return;
    }
    showToast('正在读取推送配置…', 'default');
    window.FVCloud.getPushBindings().then(function (bindings) {
      setLayer(pushSettingsHTML(bindings), true);
    }).catch(function (err) {
      showToast(cloudError(err), 'error');
    });
  }

  function savePushSettings() {
    const inputs = $$('.push-key-input', overlayRoot);
    const ops = [];
    for (let i = 0; i < inputs.length; i += 1) {
      const input = inputs[i];
      const memberId = input.dataset.memberId;
      const key = input.value.trim();
      const enableInput = $('.push-enable input[data-member-id="' + memberId + '"]', overlayRoot);
      const enabled = enableInput ? enableInput.checked : true;
      if (!key) {
        ops.push({ type: 'delete', memberId: memberId });
        continue;
      }
      if (!/^SCT[0-9A-Za-z]+$/.test(key)) {
        showToast('SendKey 格式不对，应以 SCT 开头', 'warn');
        input.focus();
        return;
      }
      ops.push({ type: 'save', memberId: memberId, key: key, enabled: enabled });
    }
    const btn = $('[data-action="push-save-all"]', overlayRoot);
    if (btn) {
      btn.disabled = true;
      btn.textContent = '保存中…';
    }
    let chain = Promise.resolve();
    ops.forEach(function (op) {
      chain = chain.then(function () {
        return op.type === 'save'
          ? window.FVCloud.savePushBinding({ memberId: op.memberId, sendKey: op.key, enabled: op.enabled })
          : window.FVCloud.deletePushBinding(op.memberId);
      });
    });
    chain.then(function () {
      state.pushBoundMemberIds = null;
      closeLayer(false);
      showToast('推送配置已保存', 'success');
      if (state.view === 'reminders') render();
    }).catch(function (err) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '保存全部';
      }
      showToast(cloudError(err), 'error');
    });
  }

  function openCreateMemberAccount(memberId) {
    const member = members.find(function (m) { return m.id === memberId; });
    if (!member) return;
    if (member.linkedUserId) {
      showToast('这位成员已经有登录账号了', 'warn');
      return;
    }
    const callerRole = (DATA.currentUser && DATA.currentUser.roleKey) || '';
    if (callerRole !== 'owner' && callerRole !== 'admin') {
      showToast('只有家庭管理员可以创建账号', 'warn');
      return;
    }
    state.accountCreate = { memberId: memberId };
    state.accountCreateBusy = false;
    const adminOption = '<option value="admin"' + (callerRole === 'owner' ? '' : ' disabled') + '>管理员</option>';
    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal reminder-rule-modal" role="dialog" aria-modal="true" aria-label="创建登录账号">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">ACCOUNT · ' + esc(member.name) + '</div>' +
            '<h2 class="modal-title">创建登录账号</h2>' +
            '<p class="modal-sub">用手机号作为账号，对方登录后会自动加入家庭并绑定为「' + esc(member.name) + '」，不需要邀请链接。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<div class="form-grid">' +
              '<label class="field"><span>手机号</span><input class="input" id="newAccountPhone" type="tel" inputmode="tel" maxlength="20" placeholder="例如：13800138000" /></label>' +
              '<label class="field"><span>初始密码</span><input class="input" id="newAccountPassword" type="password" autocomplete="new-password" minlength="6" placeholder="至少 6 位" /></label>' +
              '<label class="field"><span>角色</span><select class="select-input" id="newAccountRole">' +
                '<option value="member" selected>成员</option>' +
                '<option value="viewer">只读成员</option>' +
                adminOption +
              '</select></label>' +
            '</div>' +
            '<p class="field-hint">不会发送短信；对方在登录页输入这个手机号和密码即可。忘记密码由管理员重置。</p>' +
          '</div>' +
          '<footer class="modal-foot">' +
            '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
            '<button class="btn btn-primary" type="button" data-action="create-member-account-save">创建账号</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true,
      '#newAccountPhone'
    );
  }

  function openRoleEditor(memberId) {
    const member = members.find(function (m) { return m.id === memberId; });
    if (!member || !member.linkedUserId) {
      showToast('这位成员还没有登录账号', 'warn');
      return;
    }
    const callerRole = (DATA.currentUser && DATA.currentUser.roleKey) || '';
    if (callerRole !== 'owner' && callerRole !== 'admin') {
      showToast('只有家庭管理员可以调整角色', 'warn');
      return;
    }
    if (member.role === 'owner') {
      showToast('家庭创建者的角色不能修改', 'warn');
      return;
    }
    if (callerRole === 'admin' && member.role === 'admin') {
      showToast('只有家庭创建者可以调整管理员', 'warn');
      return;
    }
    const role = member.role || 'member';
    state.roleEdit = { memberId: memberId };
    state.roleBusy = false;
    const options = [
      { key: 'admin', label: '管理员', desc: '管理成员、资料、推送和提醒' },
      { key: 'member', label: '成员', desc: '添加资料和笔记，修改自己创建的' },
      { key: 'viewer', label: '只读成员', desc: '只能查看，不能新增或修改' }
    ];
    const optionsHTML = options.map(function (item) {
      const disabled = item.key === 'admin' && callerRole !== 'owner';
      return '<label class="role-option' + (disabled ? ' is-disabled' : '') + '">' +
        '<input type="radio" name="memberRole" value="' + item.key + '"' + (role === item.key ? ' checked' : '') + (disabled ? ' disabled' : '') + ' />' +
        '<span><strong>' + esc(item.label) + '</strong><small>' + esc(item.desc) + '</small></span>' +
      '</label>';
    }).join('');
    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal role-modal" role="dialog" aria-modal="true" aria-label="成员角色">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">MEMBER ROLE · ' + esc(member.name) + '</div>' +
            '<h2 class="modal-title">设置成员角色</h2>' +
            '<p class="modal-sub">' + (callerRole === 'owner' ? '家庭创建者可以调整所有成员和管理员。' : '管理员可以调整普通成员；管理员的授予与撤销只有家庭创建者能做。') + '</p>' +
          '</header>' +
          '<div class="modal-body"><div class="role-options">' + optionsHTML + '</div></div>' +
          '<footer class="modal-foot">' +
            '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
            '<button class="btn btn-primary" type="button" data-action="member-role-save">保存</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true
    );
  }

  async function openFamilySwitcher() {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('登录后才能切换家庭', 'warn');
      return;
    }
    showToast('正在读取家庭列表…', 'default');
    try {
      const families = await window.FVCloud.listFamilies();
      const currentId = DATA.currentUser && DATA.currentUser.familyId;
      const rows = families.map(function (family) {
        const active = family.id === currentId;
        return '<button class="family-switch-row' + (active ? ' is-active' : '') + '" type="button" data-action="switch-family" data-family-id="' + esc(family.id) + '">' +
          '<span class="family-switch-mark">' + icon('users', 15) + '</span>' +
          '<span><strong>' + esc(family.name) + '</strong><small>' + esc(ROLE[family.role] || family.role) + (active ? ' · 当前' : '') + '</small></span>' +
        '</button>';
      }).join('');
      setLayer(
        '<div class="modal-backdrop" data-action="backdrop-close">' +
          '<section class="modal family-switch-modal" role="dialog" aria-modal="true" aria-label="切换家庭">' +
            '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
            '<header class="modal-head">' +
              '<div class="modal-head-kicker">FAMILIES</div>' +
              '<h2 class="modal-title">切换家庭</h2>' +
              '<p class="modal-sub">你加入的家庭都在这里；切换后会加载对应的成员和资料。</p>' +
            '</header>' +
            '<div class="modal-body">' +
              '<div class="family-switch-list">' + (rows || '<div class="health-empty">还没有加入任何家庭。</div>') + '</div>' +
              '<div class="form-section-title">' + icon('plus', 12) + '创建新家庭</div>' +
              '<div class="family-create-row">' +
                '<input class="input" id="newFamilyName" type="text" maxlength="60" placeholder="例如：南沙小家" />' +
                '<button class="btn btn-primary btn-sm" type="button" data-action="create-family">创建</button>' +
              '</div>' +
              '<p class="field-hint">创建后你会成为新家庭的管理员，并自动切换过去。</p>' +
            '</div>' +
          '</section>' +
        '</div>',
        true,
        '#newFamilyName'
      );
    } catch (err) {
      console.error('[家序] 读取家庭列表失败：', err);
      showToast(cloudError(err), 'error');
    }
  }

  function openAccountSettings() {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      setLayer(
        '<div class="modal-backdrop" data-action="backdrop-close">' +
          '<section class="modal" role="dialog" aria-modal="true" aria-label="账户设置">' +
            '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
            '<header class="modal-head">' +
              '<div class="modal-head-kicker">ACCOUNT</div>' +
              '<h2 class="modal-title">账户设置</h2>' +
              '<p class="modal-sub">当前未登录，登录后可以修改显示名和密码。</p>' +
            '</header>' +
            '<footer class="modal-foot">' +
              '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
              '<button class="btn btn-primary" type="button" data-cloud-openauth>登录</button>' +
            '</footer>' +
          '</section>' +
        '</div>',
        true
      );
      return;
    }
    const user = DATA.currentUser || {};
    const family = DATA.family || {};
    const avatar = '<span class="avatar avatar-lg" style="--a:' + (user.soft || '#DCE9DF') + ';--c:' + (user.color || '#36624F') + '">' + esc(user.initial || '家') + '</span>';
    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal account-settings" role="dialog" aria-modal="true" aria-label="账户设置">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">ACCOUNT</div>' +
            '<h2 class="modal-title">账户设置</h2>' +
            '<p class="modal-sub">管理显示名和登录密码。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<div class="account-profile">' + avatar +
              '<div><strong>' + esc(user.name || '') + '</strong><small>' + esc(user.role || '') + ' · ' + esc(family.name || '家庭空间') + '</small>' +
              '<span class="account-email">' + icon('key', 11) + esc(loginIdentifier(user.email) || '') + '</span></div>' +
            '</div>' +
            '<section class="account-section">' +
              '<div class="account-section-head"><strong>显示名</strong><small>显示在家庭成员和操作记录里</small></div>' +
              '<div class="account-row">' +
                '<input class="input" id="accountName" type="text" maxlength="40" value="' + esc(user.name || '') + '" placeholder="例如：巍" />' +
                '<button class="btn btn-primary btn-sm" type="button" data-action="account-name-save">保存</button>' +
              '</div>' +
            '</section>' +
            '<section class="account-section">' +
              '<div class="account-section-head"><strong>修改密码</strong><small>至少 6 位，修改后立即生效</small></div>' +
              '<div class="account-password-grid">' +
                '<input class="input" id="accountPassword" type="password" autocomplete="new-password" placeholder="新密码" />' +
                '<input class="input" id="accountPassword2" type="password" autocomplete="new-password" placeholder="确认新密码" />' +
              '</div>' +
              '<div class="account-actions">' +
                '<button class="btn btn-outline btn-sm" type="button" data-action="account-password-save">更新密码</button>' +
              '</div>' +
            '</section>' +
          '</div>' +
          '<footer class="modal-foot account-foot">' +
            '<button class="account-signout" type="button" data-cloud-signout>' + icon('logout', 14) + '退出登录</button>' +
            '<button class="btn btn-primary" type="button" data-action="close-layer">关闭</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true,
      '#accountName'
    );
  }

  function openProfile() {
    setLayer(
      '<div class="popover-scrim" data-action="close-popover"></div>' +
      '<section class="profile-menu" role="dialog" aria-label="账户菜单">' +
        '<div class="profile-menu-head">' +
          '<span class="avatar avatar-lg" style="--a:' + DATA.currentUser.soft + ';--c:' + DATA.currentUser.color + '">' + esc(DATA.currentUser.initial) + '</span>' +
          '<div><strong>' + esc(DATA.currentUser.name) + '</strong><small>' + esc(DATA.currentUser.role) + ' · ' + esc((DATA.family && DATA.family.name) || '家庭空间') + '</small></div>' +
        '</div>' +
        '<div class="profile-menu-list">' +
          '<button class="profile-menu-item" type="button" data-view="family">' + icon('users', 15) + '家庭设置</button>' +
          '<button class="profile-menu-item" type="button" data-action="open-index">' + icon('spark-index', 15) + '一键索引</button>' +
          '<button class="profile-menu-item" type="button" data-action="profile-storage">' + icon('cloud', 15) + '存储与加密</button>' +
          ((window.FVCloud && window.FVCloud.isReady() && typeof window.FVCloud.canManageMembers === 'function' && window.FVCloud.canManageMembers())
            ? '<button class="profile-menu-item" type="button" data-action="push-settings">' + icon('key', 15) + '微信推送</button>'
            : '') +
          '<button class="profile-menu-item" type="button" data-view="reminders">' + icon('bell', 15) + '提醒管理</button>' +
          '<button class="profile-menu-item" type="button" data-action="account-settings">' + icon('settings', 15) + '账户设置</button>' +
          (window.FVCloud && window.FVCloud.isReady()
            ? '<button class="profile-menu-item is-danger" type="button" data-cloud-signout>' + icon('logout', 15) + '退出登录</button>'
            : '<button class="profile-menu-item" type="button" data-cloud-openauth>' + icon('key', 15) + '登录</button>') +
        '</div>' +
      '</section>',
      false
    );
  }

  /* ---------- Add modal ---------- */

  function openAdd(mode, preset) {
    if (window.FVCloud && window.FVCloud.isReady() && state.familyToggles && state.familyToggles.memberAdd === false) {
      const canManage = typeof window.FVCloud.canManageMembers === 'function' && window.FVCloud.canManageMembers();
      if (!canManage) {
        showToast('管理员已关闭「成员可添加资料」', 'warn');
        return;
      }
    }
    state.addMode = mode || 'link';
    state.addPreset = preset || {};
    state.addFiles = (preset && preset.file)
      ? [preset.file]
      : ((preset && preset.files) || []);
    state.addFile = state.addFiles[0] || null;
    state.addBusy = false;
    showAddModal();
  }

  function baseFileName(name) {
    return String(name || '').replace(/\.[^.]+$/, '').slice(0, 80);
  }

  function addFilesToState(files) {
    if (!files || !files.length) return;
    state.addFiles = state.addFiles || [];
    Array.from(files).forEach(function (file) {
      const exists = state.addFiles.some(function (f) {
        return f.name === file.name && f.size === file.size;
      });
      if (!exists) state.addFiles.push(file);
    });
    updateFileHost();
    if (state.addFiles.length === 1) {
      const titleInput = $('#addTitle', overlayRoot);
      if (titleInput && !titleInput.value.trim()) {
        titleInput.value = baseFileName(state.addFiles[0].name);
      }
    }
  }

  function openSmartOcr() {
    if (!(window.FVCloud && window.FVCloud.isReady())) {
      showToast('请先登录后再使用智能识别', 'warn');
      return;
    }
    state.ocrFiles = [];
    state.ocrPreset = null;
    state.ocrMode = 'table';
    state.ocrBusy = false;
    setLayer(
      '<div class="modal-backdrop" data-action="backdrop-close">' +
        '<section class="modal ocr-modal" role="dialog" aria-modal="true" aria-label="智能识别">' +
          '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
          '<header class="modal-head">' +
            '<div class="modal-head-kicker">SMART RECOGNITION</div>' +
            '<h2 class="modal-title">粘贴截图或文字，自动识别</h2>' +
            '<p class="modal-sub">先复制一张截图或一段文字，点下面的区域按 Ctrl+V 粘贴；识别后勾选要填入的字段，确认后自动填到添加资料表单。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<div class="ocr-paste-zone" id="ocrPasteZone" tabindex="0">' +
              '<span class="ocr-paste-icon">' + icon('image', 22) + '</span>' +
              '<strong>按 Ctrl+V 粘贴截图或文字</strong>' +
              '<small>支持一次粘贴/选择多张图片，识别后合并文字</small>' +
              '<div class="ocr-paste-actions">' +
                '<button class="btn btn-outline btn-sm" type="button" data-action="ocr-paste">粘贴内容</button>' +
                '<label class="btn btn-ghost btn-sm" for="ocrFile">选择图片</label>' +
                '<input id="ocrFile" type="file" accept="image/*" multiple hidden />' +
              '</div>' +
            '</div>' +
            '<div class="ocr-preview" id="ocrPreview" hidden></div>' +
            '<div class="ocr-mode">' +
              '<button class="ocr-mode-btn is-active" type="button" data-action="ocr-mode" data-mode="table">表格识别</button>' +
              '<button class="ocr-mode-btn" type="button" data-action="ocr-mode" data-mode="general">通用文字</button>' +
            '</div>' +
            '<div class="ocr-actions">' +
              '<button class="btn btn-primary" type="button" data-action="ocr-run" id="ocrRunBtn" disabled>' + icon('search', 14) + '开始识别</button>' +
            '</div>' +
            '<div class="ocr-result" id="ocrResult" hidden>' +
              '<label class="field"><span>识别文字（可编辑）</span><textarea class="textarea" id="ocrText" rows="5"></textarea></label>' +
              '<div class="ocr-fields" id="ocrFields"></div>' +
              '<button class="btn btn-primary btn-block" type="button" data-action="ocr-use">确认并填入</button>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>',
      true
    );
    const zone = $('#ocrPasteZone', overlayRoot);
    if (zone) zone.focus();
    const modal = $('.ocr-modal', overlayRoot);
    if (modal) modal.addEventListener('paste', handleOcrPaste);
  }

  function handleOcrPaste(event) {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const items = clipboard.items;
    const files = [];
    if (items) {
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type && item.type.indexOf('image/') === 0) {
          const file = item.getAsFile();
          if (file) files.push(file);
        }
      }
    }
    if (files.length) {
      event.preventDefault();
      addOcrFiles(files);
      runOcr();
      return;
    }
    const text = clipboard.getData('text/plain');
    if (text && text.trim()) {
      event.preventDefault();
      applyOcrText(text.trim());
    }
  }

  function applyOcrText(text) {
    state.ocrPreset = parseOcrPreset(text);
    const textarea = $('#ocrText', overlayRoot);
    const result = $('#ocrResult', overlayRoot);
    if (textarea) textarea.value = text;
    renderOcrFields(state.ocrPreset);
    if (result) result.hidden = false;
  }

  async function pasteOcrContent() {
    try {
      if (navigator.clipboard && navigator.clipboard.read) {
        const items = await navigator.clipboard.read();
        const files = [];
        for (const item of items) {
          const type = item.types.find(function (t) { return t.indexOf('image/') === 0; });
          if (type) {
            const blob = await item.getType(type);
            files.push(new File([blob], 'clipboard-' + (files.length + 1) + '.png', { type: type }));
          }
        }
        if (files.length) {
          addOcrFiles(files);
          runOcr();
          return;
        }
      }
      if (navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          applyOcrText(text.trim());
          return;
        }
      }
      showToast('剪贴板里没有图片或文字', 'warn');
    } catch (err) {
      showToast('读取剪贴板失败，请按 Ctrl+V 粘贴', 'warn');
    }
  }

  function renderOcrFields(preset) {
    const host = $('#ocrFields', overlayRoot);
    if (!host) return;
    const catOptions = categories.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (c.id === preset.categoryId ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
    host.innerHTML =
      '<label class="ocr-check"><input type="checkbox" data-ocr-field="title" checked /><span>标题</span><input class="input" id="ocrFieldTitle" value="' + esc(preset.title || '') + '" /></label>' +
      '<label class="ocr-check"><input type="checkbox" data-ocr-field="category" checked /><span>分类</span><select class="select-input" id="ocrFieldCategory">' + catOptions + '</select></label>' +
      '<label class="ocr-check"><input type="checkbox" data-ocr-field="expiry"' + (preset.expiry ? ' checked' : '') + ' /><span>有效期</span><input class="input" type="date" id="ocrFieldExpiry" value="' + esc(preset.expiry || '') + '" /></label>' +
      '<label class="ocr-check"><input type="checkbox" data-ocr-field="tags" checked /><span>标签</span><input class="input" id="ocrFieldTags" value="' + esc((preset.tags || []).join('，')) + '" /></label>' +
      (preset.url ? '<label class="ocr-check"><input type="checkbox" data-ocr-field="url" checked /><span>网盘链接</span><input class="input" id="ocrFieldUrl" value="' + esc(preset.url) + '" /></label>' : '') +
      (preset.code ? '<label class="ocr-check"><input type="checkbox" data-ocr-field="code" checked /><span>提取码</span><input class="input" id="ocrFieldCode" value="' + esc(preset.code) + '" /></label>' : '') +
      '<label class="ocr-check"><input type="checkbox" data-ocr-field="description" checked /><span>备注</span><textarea class="textarea" id="ocrFieldDesc">' + esc(preset.description || '') + '</textarea></label>';
  }

  function buildOcrPresetFromFields() {
    const preset = {};
    const checked = function (name) {
      const box = $('[data-ocr-field="' + name + '"]', overlayRoot);
      return !!(box && box.checked);
    };
    if (checked('title')) preset.title = ($('#ocrFieldTitle', overlayRoot) || {}).value || '';
    if (checked('category')) preset.categoryId = ($('#ocrFieldCategory', overlayRoot) || {}).value || undefined;
    if (checked('expiry')) preset.expiry = ($('#ocrFieldExpiry', overlayRoot) || {}).value || null;
    if (checked('tags')) preset.tags = String(($('#ocrFieldTags', overlayRoot) || {}).value || '').split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (checked('url')) preset.url = ($('#ocrFieldUrl', overlayRoot) || {}).value || '';
    if (checked('code')) preset.code = ($('#ocrFieldCode', overlayRoot) || {}).value || '';
    if (checked('description')) preset.description = ($('#ocrFieldDesc', overlayRoot) || {}).value || '';
    const files = state.ocrFiles || [];
    if (files.length) preset.files = files.slice();
    return preset;
  }

  function addOcrFiles(files) {
    const list = Array.from(files || []).filter(function (file) {
      return file && String(file.type || '').indexOf('image/') === 0;
    });
    if (!list.length) {
      showToast('请选择图片', 'warn');
      return;
    }
    state.ocrFiles = state.ocrFiles || [];
    list.forEach(function (file) {
      const exists = state.ocrFiles.some(function (f) {
        return f.name === file.name && f.size === file.size;
      });
      if (!exists) state.ocrFiles.push(file);
    });
    renderOcrPreviews();
    const run = $('#ocrRunBtn', overlayRoot);
    if (run) run.disabled = !state.ocrFiles.length;
  }

  function renderOcrPreviews() {
    const preview = $('#ocrPreview', overlayRoot);
    if (!preview) return;
    preview.querySelectorAll('img').forEach(function (img) {
      URL.revokeObjectURL(img.src);
    });
    const files = state.ocrFiles || [];
    preview.hidden = !files.length;
    preview.innerHTML = files.map(function (file, index) {
      const url = URL.createObjectURL(file);
      return '<div class="ocr-thumb">' +
        '<img src="' + url + '" alt="待识别图片 ' + (index + 1) + '" />' +
        '<button type="button" data-action="ocr-remove" data-index="' + index + '" aria-label="移除图片">' + icon('close', 11) + '</button>' +
        '<span>' + (index + 1) + '</span>' +
      '</div>';
    }).join('');
  }

  function compressImageForOcr(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        const max = 1800;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (!width || !height) {
          URL.revokeObjectURL(url);
          reject(new Error('图片读取失败'));
          return;
        }
        const scale = Math.min(1, max / Math.max(width, height));
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.86).split(',')[1]);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('图片读取失败'));
      };
      img.src = url;
    });
  }

  function parseOcrPreset(text) {
    const raw = String(text || '');
    const compact = raw.replace(/\s+/g, ' ');
    const lines = raw.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    const titleLine = lines.find(function (line) {
      return !/^https?:\/\//i.test(line) && !/(提取码|密码|code)[：:\s]/i.test(line);
    }) || lines[0] || '智能识别资料';
    const title = titleLine.replace(/\s*20\d{2}.*$/, '').replace(/[|｜]/g, ' ').trim().slice(0, 40) || '智能识别资料';
    const dateRe = /(20\d{2})[年\-/.](\d{1,2})[月\-/.](\d{1,2})/g;
    const dates = [];
    let match;
    while ((match = dateRe.exec(compact))) {
      const month = String(match[2]).padStart(2, '0');
      const day = String(match[3]).padStart(2, '0');
      dates.push(match[1] + '-' + month + '-' + day);
    }
    let expiry = null;
    if (/有效期|截止|到期|失效|至\s*20/.test(compact) && dates.length) {
      expiry = dates.slice().sort().slice(-1)[0];
    }
    const keywords = ['疫苗', '接种', '体检', '证件', '身份证', '户口', '房产', '合同', '保单', '发票', '银行', '幼儿园', '学校', '成绩', '奖状', '工作', '项目', '照片', '视频', '医疗', '药品'];
    const tags = Array.from(new Set(keywords.filter(function (k) { return compact.indexOf(k) !== -1; }))).slice(0, 6);
    const rules = [
      ['证件档案', /身份证|户口|房产|结婚证|出生证明|护照|驾驶证|行驶证|证书|证明/],
      ['医疗健康', /疫苗|接种|体检|病历|医院|医疗|药品/],
      ['教育成长', /幼儿园|学校|成绩|成长|奖状|作业|老师/],
      ['照片影像', /照片|视频|影像/],
      ['财务资产', /保单|保险|发票|银行|存款|理财|房贷/],
      ['工作资料', /合同|项目|工作|公司|汇报|会议/],
      ['家庭生活', /水电|物业|生活|家电|维修/]
    ];
    const hit = rules.find(function (rule) { return rule[1].test(compact); });
    const category = hit ? categories.find(function (c) { return c.name === hit[0]; }) : null;
    const urlMatch = compact.match(/https?:\/\/[^\s"'<>]+/);
    const baiduUrl = urlMatch && /pan\.baidu\.com/i.test(urlMatch[0]) ? urlMatch[0] : '';
    const codeMatch = compact.match(/(?:提取码|密码|code)[：:\s]*([a-zA-Z0-9]{4})/i);
    return {
      title: title,
      expiry: expiry,
      tags: tags,
      categoryId: category ? category.id : undefined,
      description: raw.slice(0, 2000),
      url: baiduUrl,
      code: codeMatch ? codeMatch[1] : ''
    };
  }

  async function runOcr() {
    if (state.ocrBusy) return;
    const files = state.ocrFiles || [];
    if (!files.length) {
      showToast('请先粘贴或选择图片', 'warn');
      return;
    }
    const runBtn = $('#ocrRunBtn', overlayRoot);
    if (runBtn) {
      runBtn.disabled = true;
      runBtn.textContent = '识别中…';
    }
    state.ocrBusy = true;
    try {
      const token = await window.FVCloud.getAccessToken();
      if (!token) throw new Error('登录已失效，请刷新页面重新登录');
      const endpoint = window.FVCloud.getOcrEndpoint();
      const texts = [];
      const failed = [];
      let lastError = null;
      for (let i = 0; i < files.length; i += 1) {
        if (runBtn) runBtn.textContent = '识别中 ' + (i + 1) + '/' + files.length + '…';
        try {
          const base64 = await compressImageForOcr(files[i]);
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ imageBase64: base64, mode: state.ocrMode })
          });
          const data = await response.json().catch(function () { return {}; });
          if (!response.ok) {
            throw new Error(data.message || data.error || ('OCR ' + response.status));
          }
          const text = String(data.text || '').trim();
          if (text) texts.push(text);
        } catch (err) {
          lastError = err;
          failed.push(files[i].name || ('第 ' + (i + 1) + ' 张'));
          console.error('[家序] OCR 失败：', files[i].name, err);
        }
      }
      const combined = texts.join('\n\n').trim();
      if (!combined) {
        const message = lastError ? String(lastError.message || lastError) : '';
        if (/ResourcePackageRunOut|资源包/i.test(message)) {
          showToast('OCR 免费额度还没生效，请稍后再试', 'warn');
        } else {
          showToast('没有识别到文字，换一张更清晰的图片试试', 'warn');
        }
        return;
      }
      applyOcrText(combined);
      showToast(
        failed.length
          ? '已识别 ' + (files.length - failed.length) + ' 张，' + failed.length + ' 张失败：' + failed.join('、')
          : '识别完成，勾选要填入的字段',
        failed.length ? 'warn' : 'success'
      );
    } catch (err) {
      console.error('[家序] OCR 失败：', err);
      const message = String((err && err.message) || err);
      if (/AUTH_REQUIRED|登录已失效/i.test(message)) {
        showToast('登录已失效，请刷新后重试', 'warn');
      } else {
        showToast('识别失败：' + message, 'error');
      }
    } finally {
      state.ocrBusy = false;
      if (runBtn) {
        runBtn.disabled = !(state.ocrFiles && state.ocrFiles.length);
        runBtn.innerHTML = icon('search', 14) + '开始识别';
      }
    }
  }

  function selectedSpace(preset) {
    if (preset.space) return preset.space;
    const cat = categories.find((c) => c.id === preset.categoryId);
    if (cat && cat.space) return cat.space;
    return preset.categoryId === 'work' ? 'work' : 'life';
  }

  function addModalHTML() {
    const isVault = state.addMode === 'vault';
    const isFile = state.addMode === 'file';
    const preset = state.addPreset;
    const presetCat = preset.categoryId || (categories[0] && categories[0].id) || 'docs';
    const presetOwner = preset.ownerId || (DATA.currentUser && DATA.currentUser.memberId) || 'me';
    const presetSpace = selectedSpace(preset);

    const sourceTabItems = [
      { mode: 'link', icon: 'link', title: '百度网盘链接', sub: '照片、视频与大文件' },
      { mode: 'vault', icon: 'lock-keyhole', title: '加密包上传', sub: '证件、合同与敏感文件' },
      { mode: 'file', icon: 'file', title: '普通文件上传', sub: '图片、文档等非敏感资料' }
    ];
    const sourceTabs = '<div class="source-tabs source-tabs--three" role="tablist" aria-label="添加方式">' +
      sourceTabItems.map(function (item) {
        const active = state.addMode === item.mode;
        return '<button type="button" class="source-tab ' + (active ? 'is-active' : '') + '" data-action="add-mode" data-mode="' + item.mode + '" role="tab" aria-selected="' + active + '">' +
          '<span class="source-tab-icon">' + icon(item.icon, 15) + '</span><span class="source-tab-copy"><strong>' + item.title + '</strong><small>' + item.sub + '</small></span><span class="source-radio"></span>' +
        '</button>';
      }).join('') +
    '</div>';

    const commonFields =
      '<div class="form-grid">' +
        '<div class="field field-span-2"><label for="addTitle">资料名称 <em>*</em></label><input class="input" id="addTitle" name="title" type="text" required value="' + esc(preset.title || '') + '" placeholder="例如：房屋不动产权证" autocomplete="off" /></div>' +
        '<div class="field"><label for="addCategory">分类</label><select class="select-input" id="addCategory" name="categoryId">' + categoryOptions(presetCat) + '</select></div>' +
        '<div class="field"><label for="addOwner">归属人</label><select class="select-input" id="addOwner" name="ownerId">' + memberOptions(presetOwner) + '</select></div>' +
        '<div class="field"><label for="addSpace">空间</label><select class="select-input" id="addSpace" name="space"><option value="life"' + (presetSpace === 'life' ? ' selected' : '') + '>生活</option><option value="work"' + (presetSpace === 'work' ? ' selected' : '') + '>工作</option></select></div>' +
        '<div class="field"><label for="addExpiry">有效期至</label><input class="input" id="addExpiry" name="expiry" type="date" value="' + esc(preset.expiry || '') + '" /><span class="field-hint">留空表示长期有效</span></div>' +
        '<div class="field field-span-2"><label for="addTags">标签</label><input class="input" id="addTags" name="tags" type="text" value="' + esc((preset.tags || []).join('，')) + '" placeholder="用中文逗号分隔，例如：疫苗，接种，儿童保健" autocomplete="off" /></div>' +
        '<div class="field field-span-2"><label for="addDesc">备注</label><textarea class="textarea" id="addDesc" name="description" placeholder="写给未来的自己：原件放在哪里？什么时候会用到？">' + esc(preset.description || '') + '</textarea></div>' +
      '</div>';

    let modeFields = '';
    if (isVault) {
      modeFields =
        '<div class="form-grid" style="margin-top:13px">' +
          '<div class="field field-span-2" style="gap:0">' +
            '<label class="dropzone" id="dropzone" for="vaultFile">' +
              '<input id="vaultFile" name="file" type="file" multiple />' +
              '<span class="dropzone-icon">' + icon('upload-cloud', 19) + '</span>' +
              '<strong>把文件拖到这里，或点击选择</strong>' +
              '<span>支持 PDF、Office、图片、视频与压缩包 · <em>可多选，多个文件会打包成一个资料 · 单个上限 100 MB</em></span>' +
              '<small>浏览器本地加密后再上传，服务端只保存密文</small>' +
            '</label>' +
            '<div id="fileHost">' + fileHostHTML() + '</div>' +
          '</div>' +
          '<div class="field"><label for="vaultPass">加密口令 <em>*</em></label><input class="input" id="vaultPass" name="passphrase" type="password" minlength="8" placeholder="至少 8 位，建议混合字母与数字" autocomplete="new-password" /></div>' +
          '<div class="field"><label for="vaultPass2">确认口令 <em>*</em></label><input class="input" id="vaultPass2" name="passphrase2" type="password" minlength="8" placeholder="再次输入口令" autocomplete="new-password" /></div>' +
          '<div class="encrypt-note field-span-2">' + icon('shield', 15) + '<span><strong>口令不会被保存。</strong>文件使用 AES-256-GCM 在浏览器本地加密，盐值与 IV 随包保存。忘记口令将无法恢复内容。</span></div>' +
          '<div class="upload-progress field-span-2" id="uploadProgress"><div class="upload-progress-head"><span id="uploadStage">准备加密…</span><strong id="uploadPct">0%</strong></div><div class="progress-track"><span id="uploadBar"></span></div></div>' +
        '</div>';
    } else if (isFile) {
      modeFields =
        '<div class="form-grid">' +
          '<div class="field field-span-2" style="gap:0">' +
            '<label class="dropzone" id="dropzone" for="plainFile">' +
              '<input id="plainFile" name="file" type="file" multiple />' +
              '<span class="dropzone-icon">' + icon('upload-cloud', 19) + '</span>' +
              '<strong>把文件拖到这里，或点击选择</strong>' +
              '<span>支持 PDF、Office、图片、视频与压缩包 · <em>可多选，多个文件会打包成一个资料 · 单个上限 100 MB</em></span>' +
              '<small>明文上传到 Supabase 私有空间，仅家庭成员可读</small>' +
            '</label>' +
            '<div id="fileHost">' + fileHostHTML() + '</div>' +
          '</div>' +
          '<div class="plain-note field-span-2">' + icon('info', 15) + '<span><strong>普通文件不加密。</strong>适合合同以外的普通资料；证件、保单等敏感原件请改用「加密包上传」。</span></div>' +
          '<div class="upload-progress field-span-2" id="uploadProgress"><div class="upload-progress-head"><span id="uploadStage">准备上传…</span><strong id="uploadPct">0%</strong></div><div class="progress-track"><span id="uploadBar"></span></div></div>' +
        '</div>';
    } else {
      modeFields =
        '<div class="form-grid">' +
          '<div class="field field-span-2"><label for="baiduUrl">百度网盘链接 <em>*</em></label><div class="input-icon-wrap">' + icon('link', 14) + '<input class="input" id="baiduUrl" name="url" type="url" required value="' + esc(preset.url || '') + '" placeholder="https://pan.baidu.com/s/…" autocomplete="off" /></div></div>' +
          '<div class="field"><label for="baiduCode">提取码</label><input class="input" id="baiduCode" name="code" type="text" maxlength="8" value="' + esc(preset.code || '') + '" placeholder="例如：m7x2" autocomplete="off" /></div>' +
          '<div class="field"><label for="addType">资料类型</label><select class="select-input" id="addType" name="type"><option value="document">文档</option><option value="photo">照片</option><option value="video">视频</option><option value="archive">资料包</option></select></div>' +
        '</div>';
    }

    const sectionTitle = isVault ? '加密文件信息' : isFile ? '文件与索引信息' : '链接与索引信息';
    const sectionIcon = isVault ? 'lock' : isFile ? 'file' : 'file-text';
    const submitLabel = isVault ? '加密并上传' : isFile ? '上传文件' : '添加到资料库';
    const submitIcon = isVault ? 'lock' : isFile ? 'upload-cloud' : 'plus';

    return '<div class="modal-backdrop" data-action="backdrop-close">' +
      '<section class="modal modal--add" role="dialog" aria-modal="true" aria-labelledby="addModalTitle">' +
        '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
        '<header class="modal-head"><div class="modal-head-kicker">ADD TO ARCHIVE</div><h2 class="modal-title" id="addModalTitle">把一份资料，放回它的位置。</h2><p class="modal-sub">网盘链接负责大文件，加密包负责重要原件，普通文件直接放在家庭私有空间。</p></header>' +
        '<form id="addForm" novalidate>' +
          '<div class="modal-body">' +
            sourceTabs +
            '<button class="smart-ocr-entry" type="button" data-action="smart-ocr">' +
              '<span class="smart-ocr-icon">' + icon('image', 16) + '</span>' +
              '<span class="smart-ocr-copy"><strong>粘贴截图或文字，自动识别填表</strong><small>疫苗本、证件、合同截图，或网盘分享文案，识别后自动填名称、分类、标签</small></span>' +
              '<span class="smart-ocr-arrow">' + icon('arrow-right', 13) + '</span>' +
            '</button>' +
            '<div class="form-section-title">' + icon(sectionIcon, 13) + sectionTitle + '</div>' +
            (isVault ? commonFields + modeFields : modeFields + commonFields) +
          '</div>' +
          '<footer class="modal-foot"><span class="foot-note">' + icon('shield', 11) + ' 仅 ' + esc((DATA.family && DATA.family.name) || '家庭空间') + ' 成员可访问</span><button class="btn btn-ghost" type="button" data-action="close-layer">取消</button><button class="btn btn-primary" type="submit">' + icon(submitIcon, 14) + submitLabel + '</button></footer>' +
        '</form>' +
      '</section>' +
    '</div>';
  }

  function fileHostHTML() {
    const files = state.addFiles || [];
    if (!files.length) return '';
    return files.map(function (file, index) {
      return '<div class="file-selected">' +
        '<span class="file-selected-icon">' + icon('file', 14) + '</span>' +
        '<span class="file-selected-copy"><strong>' + esc(file.name) + '</strong><small>' + formatBytes(file.size) + ' · ' + (state.addMode === 'vault' ? '待加密' : '待上传') + '</small></span>' +
        '<button type="button" data-action="remove-file" data-index="' + index + '" aria-label="移除文件">' + icon('close', 12) + '</button>' +
      '</div>';
    }).join('') +
      (files.length > 1
        ? '<div class="file-pack-hint">' + icon('archive', 11) + ' ' + files.length + ' 个文件会打包成一个资料（zip）</div>'
        : '');
  }

  function showAddModal() {
    setLayer(addModalHTML(), true, '#addTitle');
    bindDropzone();
  }

  function bindDropzone() {
    const zone = $('#dropzone', overlayRoot);
    if (!zone) return;
    ['dragenter', 'dragover'].forEach((evt) => {
      zone.addEventListener(evt, function (e) {
        e.preventDefault();
        zone.classList.add('is-dragging');
      });
    });
    ['dragleave', 'dragend'].forEach((evt) => {
      zone.addEventListener(evt, function () { zone.classList.remove('is-dragging'); });
    });
    zone.addEventListener('drop', function (e) {
      e.preventDefault();
      zone.classList.remove('is-dragging');
      addFilesToState(Array.from((e.dataTransfer && e.dataTransfer.files) || []));
    });
  }

  function updateFileHost() {
    const host = $('#fileHost');
    if (host) host.innerHTML = fileHostHTML();
    if (!(state.addFiles && state.addFiles.length)) {
      ['vaultFile', 'plainFile'].forEach(function (id) {
        const input = $('#' + id);
        if (input) input.value = '';
      });
    }
  }

  /* ---------- Add submit ---------- */

  function handleAddSubmit(form) {
    if (state.addBusy) return;
    const fd = new FormData(form);
    const title = String(fd.get('title') || '').trim();
    const categoryId = String(fd.get('categoryId') || 'docs');
    const ownerId = String(fd.get('ownerId') || 'me');
    const space = String(fd.get('space') || 'life');
    const expiry = String(fd.get('expiry') || '') || null;
    const tags = String(fd.get('tags') || '').split(/[,，、]/).map((t) => t.trim()).filter(Boolean);
    const description = String(fd.get('description') || '').trim();

    const files = state.addFiles || [];
    const isFileMode = state.addMode === 'vault' || state.addMode === 'file';
    if (!title && (!isFileMode || files.length <= 1)) {
      showToast('先给这份资料取一个名字吧', 'warn');
      $('#addTitle', overlayRoot) && $('#addTitle', overlayRoot).focus();
      return;
    }

    if (state.addMode === 'vault') {
      const pass = String(fd.get('passphrase') || '');
      const pass2 = String(fd.get('passphrase2') || '');
      if (!files.length) { showToast('请选择要加密的文件', 'warn'); return; }
      if (files.some(function (f) { return f.size > 100 * 1024 * 1024; })) {
        showToast('单个加密包不能超过 100 MB，大文件建议继续放在网盘', 'warn');
        return;
      }
      if (pass.length < 8) { showToast('口令至少需要 8 位', 'warn'); $('#vaultPass', overlayRoot) && $('#vaultPass', overlayRoot).focus(); return; }
      if (pass !== pass2) { showToast('两次输入的口令不一致', 'warn'); $('#vaultPass2', overlayRoot) && $('#vaultPass2', overlayRoot).focus(); return; }

      if (window.FVCloud && window.FVCloud.isReady()) {
        submitBatchToCloud('vault', {
          files: files, passphrase: pass, title: title, categoryId: categoryId,
          ownerId: ownerId, space: space, expiry: expiry, tags: tags, description: description
        });
        return;
      }

      const file = files[0];
      const type = ownerType(file);
      const draft = {
        id: 'a' + Date.now(),
        title: title || baseFileName(file.name),
        categoryId: categoryId,
        ownerId: ownerId,
        space: space,
        type: type,
        format: fileFormat(file),
        createdAt: todayISO(),
        eventDate: todayISO(),
        expiry: expiry,
        tags: tags.length ? tags : ['加密备份'],
        source: 'vault',
        encrypted: { name: file.name, size: formatBytes(file.size), files: 1 },
        size: formatBytes(file.size),
        views: 0,
        description: description || '本地加密后上传的资料。需要口令才能解密，口令不会被系统保存。'
      };
      simulateUpload(draft);
      return;
    }

    if (state.addMode === 'file') {
      if (!files.length) { showToast('请选择要上传的文件', 'warn'); return; }
      if (files.some(function (f) { return f.size > 100 * 1024 * 1024; })) {
        showToast('单个文件不能超过 100 MB', 'warn');
        return;
      }
      if (!(window.FVCloud && window.FVCloud.isReady())) {
        showToast('请先登录后再上传普通文件', 'warn');
        return;
      }
      submitBatchToCloud('file', {
        files: files, title: title, categoryId: categoryId,
        ownerId: ownerId, space: space, expiry: expiry, tags: tags, description: description
      });
      return;
    }

    const urlRaw = String(fd.get('url') || '').trim();
    if (!urlRaw) { showToast('请填写百度网盘链接', 'warn'); $('#baiduUrl', overlayRoot) && $('#baiduUrl', overlayRoot).focus(); return; }
    const url = /^https?:\/\//i.test(urlRaw) ? urlRaw : 'https://' + urlRaw;
    const type = String(fd.get('type') || 'document');
    const asset = {
      id: 'a' + Date.now(),
      title: title,
      categoryId: categoryId,
      ownerId: ownerId,
      space: space,
      type: type,
      format: type === 'video' ? 'MP4' : type === 'photo' ? 'JPG' : type === 'archive' ? 'ZIP' : 'PDF',
      createdAt: todayISO(),
      eventDate: todayISO(),
      expiry: expiry,
      tags: tags.length ? tags : ['新资料'],
      source: 'baidu',
      baidu: { url: url, code: String(fd.get('code') || '').trim(), files: 1 },
      size: '新增',
      views: 0,
      description: description || '新添加到家庭资料库的资料。'
    };

    if (window.FVCloud && window.FVCloud.isReady()) {
      submitLinkToCloud({
        title: title,
        categoryId: categoryId,
        ownerMemberId: ownerId,
        space: space,
        assetType: type,
        format: asset.format,
        url: url,
        code: asset.baidu.code,
        fileCount: 1,
        eventDate: todayISO(),
        expiresOn: expiry,
        tags: asset.tags,
        description: asset.description
      });
      return;
    }

    assets.unshift(asset);
    closeLayer(false);
    showToast('「' + title + '」已加入资料库', 'success');
    render();
  }

  function cloudError(err) {
    const message = (err && err.message) || '操作失败，请稍后重试';
    if (/row-level security|permission denied/i.test(message)) return '当前账号没有写入权限，请确认家庭角色';
    if (/JWT|AUTH/i.test(message)) return '登录已失效，请刷新页面重新登录';
    if (/violates foreign key|23503/i.test(message)) return '该成员名下还有资料，先转移或删除这些资料再试';
    if (/MEMBER_NAME_REQUIRED/i.test(message)) return '请填写成员姓名';
    if (/RELATIVE_NAME_REQUIRED/i.test(message)) return '请填写亲人姓名';
    if (/BIRTHDAY_REQUIRED/i.test(message)) return '请选择生日';
    if (/^NAME_REQUIRED$/i.test(message)) return '请填写显示名';
    if (/PASSWORD_TOO_SHORT/i.test(message)) return '密码至少需要 6 位';
    if (/FAMILY_NAME_REQUIRED/i.test(message)) return '请填写家庭名称';
    if (/^FORBIDDEN$/i.test(message)) return '没有权限执行这个操作';
    if (/ACCOUNT_EXISTS/i.test(message)) return '这个手机号已经有账号了，可以直接用该账号登录';
    if (/MEMBER_ALREADY_LINKED/i.test(message)) return '这位成员已经绑定了登录账号';
    if (/PHONE_INVALID/i.test(message)) return '手机号格式不对';
    if (/CREATE_FAILED|ACCESS_FAILED|LINK_FAILED|MEMBER_LOOKUP_FAILED/i.test(message)) {
      return '创建账号失败，请稍后重试或查看函数日志';
    }
    if (/MEMBER_NOT_FOUND|ACCESS_NOT_FOUND/i.test(message)) return '成员或权限不存在，请刷新后重试';
    if (/ONLY_OWNER_CAN_MANAGE_ADMIN/i.test(message)) return '只有家庭创建者可以授予或撤销管理员';
    if (/CANNOT_CHANGE_OWNER/i.test(message)) return '家庭创建者的角色不能修改';
    if (/MEMBER_NOT_LINKED/i.test(message)) return '这位成员还没有登录账号';
    if (/INVALID_ROLE/i.test(message)) return '角色不合法';
    if (/RELATIVE_NOT_FOUND/i.test(message)) return '这位亲人不存在，请刷新后重试';
    if (/RELATIVE_REQUIRED/i.test(message)) return '这位亲人不存在，请刷新后重试';
    if (/FILE_REQUIRED/i.test(message)) return '请选择一个要上传的文件';
    if (/FILE_TOO_LARGE/i.test(message)) return '单个文件不能超过 100 MB';
    if (/FILE_PATH_MISSING/i.test(message)) return '找不到文件路径，请刷新后重试';
    if (/Invalid key|InvalidKey/i.test(message)) return '文件名里有云端存储不支持的字符，请重命名后再上传';
    if (/SECURE_CONTEXT_REQUIRED/i.test(message)) return '当前地址不是 HTTPS/localhost，浏览器禁用了加密。手机测试请用 https 地址打开，或先部署到线上再上传加密包';
    if (/WRONG_PASSPHRASE_OR_CORRUPTED_FILE/i.test(message)) return '口令不对，或文件已损坏';
    if (/PASSPHRASE_TOO_SHORT/i.test(message)) return '口令至少需要 8 位';
    if (/SIGNED_URL_MISSING|DOWNLOAD_FAILED/i.test(message)) return '签名下载链接获取失败，请稍后重试';
    if (/INVALID_PACKAGE|INVALID_MAGIC|UNSUPPORTED_VERSION/i.test(message)) return '加密包格式不正确或已损坏';
    if (/Bucket not found|NoSuchBucket/i.test(message)) return '普通文件存储桶 files 还没创建，请先在 SQL Editor 执行 files bucket 迁移';
    if (/Failed to send a request to the Edge Function|FunctionsFetchError|FunctionsHttpError|non-2xx|Edge Function.*not found/i.test(message)) {
      return '服务函数还没部署或返回错误，请检查 Supabase Edge Functions 的部署和日志';
    }
    if (/PUSH_PROVIDER_NOT_CONFIGURED/i.test(message)) {
      return '还没配置推送：请先在页面给成员绑定 Server酱 SendKey';
    }
    if (/SERVERCHAN_SEND_FAILED/i.test(message)) {
      return 'Server酱推送失败：' + message.replace(/^SERVERCHAN_SEND_FAILED:\s*/, '');
    }
    if (/CRON_SECRET_NOT_CONFIGURED/i.test(message)) {
      return '定时推送的 CRON_SECRET 还没配置';
    }
    if (/SERVERCHAN_KEY_INVALID/i.test(message)) return 'SendKey 格式不对，应以 SCT 开头';
    if (/birthday_calendar|birthday_is_leap|member_reminders|content_html|remind_offsets|push_bindings|notes|Could not find the table/i.test(message)) {
      return '数据库还没更新，请在 SQL Editor 重新执行 schema.sql 后重试';
    }
    return message;
  }

  function submitLinkToCloud(payload) {
    state.addBusy = true;
    const submit = $('#addForm [type="submit"]', overlayRoot);
    if (submit) {
      submit.disabled = true;
      submit.innerHTML = icon('link', 14) + '正在保存…';
    }
    window.FVCloud.addBaiduAsset(payload).then(function () {
      state.addBusy = false;
      closeLayer(false);
      showToast('「' + payload.title + '」已加入资料库', 'success');
    }).catch(function (err) {
      console.error('[家序] 保存资料失败：', err);
      state.addBusy = false;
      if (submit) {
        submit.disabled = false;
        submit.innerHTML = icon('plus', 14) + '添加到资料库';
      }
      showToast(cloudError(err), 'error');
    });
  }

  function submitBatchToCloud(kind, input) {
    const files = input.files || [];
    if (!files.length) return;
    state.addBusy = true;
    const progress = $('#uploadProgress', overlayRoot);
    const bar = $('#uploadBar', overlayRoot);
    const pct = $('#uploadPct', overlayRoot);
    const stage = $('#uploadStage', overlayRoot);
    const submit = $('#addForm [type="submit"]', overlayRoot);
    if (progress) progress.classList.add('is-visible');
    if (submit) {
      submit.disabled = true;
      submit.innerHTML = kind === 'vault'
        ? icon('lock', 14) + '正在加密…'
        : icon('upload-cloud', 14) + '正在上传…';
    }
    const labels = kind === 'vault'
      ? { zipping: '正在打包文件…', encrypting: '正在本地加密（AES-256-GCM）…', indexing: '正在上传并写入索引…', done: '已完成，正在刷新索引…' }
      : { zipping: '正在打包文件…', uploading: '正在上传文件到 Supabase…', indexing: '正在写入资料索引…', done: '已完成，正在刷新索引…' };
    const title = input.title || baseFileName(files[0].name);

    const onProgress = function (progressState) {
      const ratio = Math.max(0, Math.min(1, (progressState && progressState.ratio) || 0));
      if (bar) bar.style.width = Math.round(ratio * 100) + '%';
      if (pct) pct.textContent = Math.round(ratio * 100) + '%';
      if (stage) stage.textContent = labels[progressState && progressState.phase] || '正在处理…';
    };

    (async function () {
      let uploadFile = files[0];
      if (files.length > 1) {
        if (!window.fflate || typeof window.fflate.zipSync !== 'function') {
          throw new Error('压缩模块还没有加载，请刷新页面后重试');
        }
        if (stage) stage.textContent = labels.zipping;
        const entries = {};
        for (const file of files) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          let name = String(file.name || 'file');
          let n = 1;
          while (entries[name]) {
            n += 1;
            name = n + '_' + (file.name || 'file');
          }
          entries[name] = bytes;
        }
        const zipped = window.fflate.zipSync(entries, { level: 6 });
        const safeTitle = title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || '资料包';
        uploadFile = new File([zipped], safeTitle + '.zip', { type: 'application/zip' });
      }

      if (kind === 'vault') {
        return window.FVCloud.addVaultAsset({
          file: uploadFile,
          passphrase: input.passphrase,
          title: title,
          categoryId: input.categoryId,
          ownerMemberId: input.ownerId,
          space: input.space,
          expiresOn: input.expiry,
          tags: input.tags,
          description: input.description
        }, { onProgress: onProgress });
      }
      return window.FVCloud.uploadPlainAsset({
        file: uploadFile,
        title: title,
        categoryId: input.categoryId,
        ownerMemberId: input.ownerId,
        space: input.space,
        expiresOn: input.expiry,
        tags: input.tags,
        description: input.description,
        eventDate: todayISO()
      }, { onProgress: onProgress });
    })().then(function () {
      state.addBusy = false;
      closeLayer(false);
      showToast('「' + title + '」已上传' + (files.length > 1 ? '（' + files.length + ' 个文件已打包）' : ''), 'success');
    }).catch(function (err) {
      console.error('[家序] 上传失败：', err);
      state.addBusy = false;
      if (submit) {
        submit.disabled = false;
        submit.innerHTML = kind === 'vault'
          ? icon('lock', 14) + '加密并上传'
          : icon('upload-cloud', 14) + '上传文件';
      }
      showToast(cloudError(err), 'error');
    });
  }

  function submitVaultToCloud(input) {
    state.addBusy = true;
    const progress = $('#uploadProgress', overlayRoot);
    const bar = $('#uploadBar', overlayRoot);
    const pct = $('#uploadPct', overlayRoot);
    const stage = $('#uploadStage', overlayRoot);
    const submit = $('#addForm [type="submit"]', overlayRoot);
    if (progress) progress.classList.add('is-visible');
    if (submit) {
      submit.disabled = true;
      submit.innerHTML = icon('lock', 14) + '正在加密…';
    }
    const labels = {
      encrypting: '正在本地加密（AES-256-GCM）…',
      indexing: '正在上传并写入索引…',
      done: '已完成，正在刷新索引…'
    };
    window.FVCloud.addVaultAsset({
      file: input.file,
      passphrase: input.passphrase,
      title: input.title,
      categoryId: input.categoryId,
      ownerMemberId: input.ownerId,
      space: input.space,
      expiresOn: input.expiry,
      tags: input.tags,
      description: input.description
    }, {
      onProgress: function (state) {
        const ratio = Math.max(0, Math.min(1, (state && state.ratio) || 0));
        if (bar) bar.style.width = Math.round(ratio * 100) + '%';
        if (pct) pct.textContent = Math.round(ratio * 100) + '%';
        if (stage) stage.textContent = labels[state && state.phase] || '正在处理…';
      }
    }).then(function () {
      state.addBusy = false;
      closeLayer(false);
      showToast('「' + input.title + '」已加密并上传', 'success');
    }).catch(function (err) {
      console.error('[家序] 加密上传失败：', err);
      state.addBusy = false;
      if (submit) {
        submit.disabled = false;
        submit.innerHTML = icon('lock', 14) + '加密并上传';
      }
      showToast(cloudError(err), 'error');
    });
  }

  function submitFileToCloud(input) {
    state.addBusy = true;
    const progress = $('#uploadProgress', overlayRoot);
    const bar = $('#uploadBar', overlayRoot);
    const pct = $('#uploadPct', overlayRoot);
    const stage = $('#uploadStage', overlayRoot);
    const submit = $('#addForm [type="submit"]', overlayRoot);
    if (progress) progress.classList.add('is-visible');
    if (submit) {
      submit.disabled = true;
      submit.innerHTML = icon('upload-cloud', 14) + '正在上传…';
    }
    const labels = {
      uploading: '正在上传文件到 Supabase…',
      indexing: '正在写入资料索引…',
      done: '已完成，正在刷新索引…'
    };
    window.FVCloud.uploadPlainAsset({
      file: input.file,
      title: input.title,
      categoryId: input.categoryId,
      ownerMemberId: input.ownerId,
      space: input.space,
      expiresOn: input.expiry,
      tags: input.tags,
      description: input.description,
      eventDate: todayISO()
    }, {
      onProgress: function (state) {
        const ratio = Math.max(0, Math.min(1, (state && state.ratio) || 0));
        if (bar) bar.style.width = Math.round(ratio * 100) + '%';
        if (pct) pct.textContent = Math.round(ratio * 100) + '%';
        if (stage) stage.textContent = labels[state && state.phase] || '正在处理…';
      }
    }).then(function () {
      state.addBusy = false;
      closeLayer(false);
      showToast('「' + input.title + '」已上传', 'success');
    }).catch(function (err) {
      console.error('[家序] 文件上传失败：', err);
      state.addBusy = false;
      if (submit) {
        submit.disabled = false;
        submit.innerHTML = icon('upload-cloud', 14) + '上传文件';
      }
      showToast(cloudError(err), 'error');
    });
  }

  function simulateUpload(draft) {
    state.addBusy = true;
    const progress = $('#uploadProgress', overlayRoot);
    const bar = $('#uploadBar', overlayRoot);
    const pct = $('#uploadPct', overlayRoot);
    const stage = $('#uploadStage', overlayRoot);
    const submit = $('#addForm [type="submit"]', overlayRoot);
    if (progress) progress.classList.add('is-visible');
    if (submit) {
      submit.disabled = true;
      submit.innerHTML = icon('lock', 14) + '正在加密…';
    }
    const stages = [
      { pct: 12, text: '正在生成 PBKDF2 密钥…', wait: 480 },
      { pct: 34, text: '正在本地加密（AES-256-GCM）…', wait: 620 },
      { pct: 61, text: '正在上传加密包到 Supabase…', wait: 700 },
      { pct: 86, text: '正在写入加密元数据…', wait: 560 },
      { pct: 100, text: '已完成，正在刷新索引…', wait: 420 }
    ];
    let i = 0;
    function tick() {
      if (!$('#addForm', overlayRoot)) { state.addBusy = false; return; }
      const step = stages[i];
      if (bar) bar.style.width = step.pct + '%';
      if (pct) pct.textContent = step.pct + '%';
      if (stage) stage.textContent = step.text;
      i += 1;
      if (i < stages.length) {
        window.setTimeout(tick, step.wait);
      } else {
        window.setTimeout(function () {
          assets.unshift(draft);
          state.addBusy = false;
          closeLayer(false);
          showToast('加密包已加入索引（未上传）', 'success');
          render();
        }, step.wait);
      }
    }
    window.setTimeout(tick, 120);
  }

  /* ---------- Index ---------- */

  function resetIndexState() {
    state.index = { scope: 'all', links: true, codes: true, expiry: true, generated: false, working: false };
  }

  function openIndex() {
    closeLayer(false);
    resetIndexState();
    showIndexModal();
  }

  function indexRows() {
    const scope = state.index.scope;
    return assets
      .filter((a) => scope === 'all' || a.space === scope)
      .map((asset) => ({
        asset: asset,
        category: categoryFor(asset.categoryId),
        owner: memberFor(asset.ownerId),
        status: statusFor(asset)
      }))
      .sort((a, b) => a.category.name.localeCompare(b.category.name, 'zh-CN') || a.asset.title.localeCompare(b.asset.title, 'zh-CN'));
  }

  function indexSuccessHTML(rows) {
    const catCount = new Set(rows.map((r) => r.category.id)).size;
    const ownerCount = new Set(rows.map((r) => r.owner.id)).size;
    return '<div class="index-success">' +
      '<span class="success-seal">' + icon('check', 26) + '</span>' +
      '<h3>索引整理好了。</h3>' +
      '<p>一份按分类与成员编排的家庭资料清单，已包含有效期与索引编号。网盘链接与文件本体保持原样。</p>' +
      '<div class="index-summary">' +
        '<div class="index-summary-cell"><strong>' + rows.length + '</strong><span>份资料</span></div>' +
        '<div class="index-summary-cell"><strong>' + catCount + '</strong><span>个分类</span></div>' +
        '<div class="index-summary-cell"><strong>' + ownerCount + '</strong><span>位归属人</span></div>' +
      '</div>' +
      '<div class="index-success-actions">' +
        '<button class="btn btn-primary" type="button" data-action="download-index">' + icon('download', 14) + '下载 CSV 索引</button>' +
        '<button class="btn btn-outline" type="button" data-action="print-index">' + icon('file-text', 14) + '打印 / PDF</button>' +
        '<button class="btn btn-ghost" type="button" data-action="copy-index-summary">' + icon('copy', 14) + '复制摘要</button>' +
      '</div>' +
      '<div class="index-success-note">' + icon('shield', 11) + ' 索引含家庭资料元数据，请勿公开分享</div>' +
    '</div>';
  }

  function indexWorkingHTML() {
    return '<div class="index-intro"><span class="index-intro-icon">' + icon('spark-index', 19) + '</span><div><strong>正在整理家庭索引…</strong><p>读取资料、归属人、分类与有效期，生成一份可检索清单。</p></div></div>' +
      '<div class="upload-progress is-visible" style="margin-top:0"><div class="upload-progress-head"><span>正在生成索引</span><strong>92%</strong></div><div class="progress-track"><span style="width:92%"></span></div></div>' +
      '<div class="index-security">' + icon('shield', 12) + ' 只读取元数据，不会访问或移动网盘中的文件。</div>';
  }

  function indexOptionsHTML() {
    const rows = indexRows();
    const allCount = assets.length;
    const lifeCount = assets.filter((a) => a.space === 'life').length;
    const workCount = assets.filter((a) => a.space === 'work').length;
    const includeCount = rows.filter((r) => state.index.links && r.asset.baidu).length;
    return '<div class="index-intro"><span class="index-intro-icon">' + icon('spark-index', 19) + '</span><div><strong>把全家的资料，整理成一份找得到的清单。</strong><p>按分类和成员编排，可选包含网盘链接、提取码与有效期。生成后可下载 CSV 或打印成册。</p></div></div>' +
      '<div class="index-section-label"><span>索引范围</span><small>按生活 / 工作空间</small></div>' +
      '<div class="choice-grid">' +
        '<button class="choice-card ' + (state.index.scope === 'all' ? 'is-selected' : '') + '" type="button" data-action="index-scope" data-scope="all"><span class="choice-check">' + icon('check', 9) + '</span><strong>全部资料</strong><small>' + allCount + ' 份 · 完整索引</small></button>' +
        '<button class="choice-card ' + (state.index.scope === 'life' ? 'is-selected' : '') + '" type="button" data-action="index-scope" data-scope="life"><span class="choice-check">' + icon('check', 9) + '</span><strong>仅生活</strong><small>' + lifeCount + ' 份 · 家庭资料</small></button>' +
        '<button class="choice-card ' + (state.index.scope === 'work' ? 'is-selected' : '') + '" type="button" data-action="index-scope" data-scope="work"><span class="choice-check">' + icon('check', 9) + '</span><strong>仅工作</strong><small>' + workCount + ' 份 · 工作资料</small></button>' +
      '</div>' +
      '<div class="index-section-label"><span>包含内容</span><small>敏感信息可单独隐藏</small></div>' +
      '<div class="check-grid">' +
        '<button class="check-row ' + (state.index.links ? 'is-checked' : '') + '" type="button" data-action="index-toggle" data-key="links"><span class="check-box">' + icon('check', 10) + '</span><span class="check-row-copy"><strong>网盘链接</strong><small>' + includeCount + ' 条可用链接</small></span></button>' +
        '<button class="check-row ' + (state.index.codes ? 'is-checked' : '') + '" type="button" data-action="index-toggle" data-key="codes"><span class="check-box">' + icon('check', 10) + '</span><span class="check-row-copy"><strong>提取码</strong><small>便于家人直接打开</small></span></button>' +
        '<button class="check-row ' + (state.index.expiry ? 'is-checked' : '') + '" type="button" data-action="index-toggle" data-key="expiry"><span class="check-box">' + icon('check', 10) + '</span><span class="check-row-copy"><strong>有效期与状态</strong><small>标注临期与已过期</small></span></button>' +
        '<div class="check-row is-checked"><span class="check-box">' + icon('check', 10) + '</span><span class="check-row-copy"><strong>备注摘要</strong><small>保留存放位置说明</small></span></div>' +
      '</div>' +
      '<div class="index-preview">' +
        '<span class="index-preview-doc"><i></i><i></i><i></i><i></i></span>' +
        '<span class="index-preview-copy"><strong>家庭资料索引 · ' + esc(formatDate(todayISO())) + '</strong><p>按分类 → 成员 → 资料编排，含索引编号与来源类型。生成后可直接打印成 A4 小册子。</p></span>' +
        '<span class="index-preview-count"><strong>' + rows.length + '</strong><small>份资料</small></span>' +
      '</div>' +
      '<div class="index-security">' + icon('shield', 12) + ' 索引只包含资料目录与可选链接，不包含任何文件本体。请妥善保管含提取码的版本。</div>';
  }

  function indexModalHTML() {
    const rows = indexRows();
    let body;
    let foot = '';
    if (state.index.working) {
      body = indexWorkingHTML();
      foot = '<footer class="modal-foot"><span class="foot-note">请不要关闭窗口</span><button class="btn btn-primary" type="button" disabled>' + icon('spark-index', 14) + '正在整理…</button></footer>';
    } else if (state.index.generated) {
      body = indexSuccessHTML(rows);
    } else {
      body = indexOptionsHTML();
      foot = '<footer class="modal-foot"><span class="foot-note">' + icon('shield', 11) + ' 仅生成索引，不移动文件</span><button class="btn btn-ghost" type="button" data-action="close-layer">取消</button><button class="btn btn-primary" type="button" data-action="generate-index">' + icon('spark-index', 14) + '生成索引 · ' + rows.length + ' 份</button></footer>';
    }

    return '<div class="modal-backdrop" data-action="backdrop-close">' +
      '<section class="modal modal--index" role="dialog" aria-modal="true" aria-labelledby="indexTitle">' +
        '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
        '<header class="modal-head"><div class="modal-head-kicker">ONE-CLICK INDEX</div><h2 class="modal-title" id="indexTitle">一键索引</h2><p class="modal-sub">把散落在网盘与家庭私有空间的资料，整理成一份家人看得懂的清单。</p></header>' +
        '<div class="modal-body">' + body + '</div>' +
        foot +
      '</section>' +
    '</div>';
  }

  function showIndexModal() {
    setLayer(indexModalHTML(), true, '.modal-close');
  }

  function startIndexGeneration() {
    if (state.index.working) return;
    state.index.generated = false;
    state.index.working = true;
    showIndexModal();
    window.setTimeout(function () {
      if (!state.index.working) return;
      state.index.working = false;
      state.index.generated = true;
      showIndexModal();
      showToast('家庭索引已生成', 'success');
    }, 1250);
  }

  function buildIndexCSV() {
    const rows = indexRows();
    const header = ['索引编号', '资料名称', '分类', '归属人', '空间', '类型', '有效期', '状态', '标签', '网盘链接', '提取码', '加密备份', '备注'];
    const lines = [header];
    rows.forEach((row, index) => {
      const a = row.asset;
      lines.push([
        'JX-' + String(index + 1).padStart(3, '0'),
        a.title,
        row.category.name,
        row.owner.name,
        SPACE[a.space],
        TYPE[a.type].label,
        state.index.expiry ? (a.expiry ? formatDate(a.expiry) : '长期有效') : '',
        state.index.expiry ? row.status.label : '',
        a.tags.join(' / '),
        state.index.links && a.baidu ? a.baidu.url : '',
        state.index.codes && a.baidu ? a.baidu.code : '',
        a.encrypted ? '是 · ' + a.encrypted.size : (a.file ? '否 · 普通文件' : '否'),
        a.description
      ]);
    });
    return '﻿' + lines.map((line) => line.map(csvCell).join(',')).join('\r\n');
  }

  function csvCell(value) {
    const text = String(value == null ? '' : value);
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function downloadIndexCSV() {
    const blob = new Blob([buildIndexCSV()], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = '家序-家庭资料索引-' + todayISO() + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast('CSV 索引已开始下载', 'success');
  }

  function indexSummaryText() {
    const rows = indexRows();
    const cats = {};
    rows.forEach((r) => { cats[r.category.name] = (cats[r.category.name] || 0) + 1; });
    const catLines = Object.keys(cats).map((name) => name + ' ' + cats[name] + ' 份').join('，');
    return '家序 · 家庭资料索引\n生成时间：' + new Date().toLocaleString('zh-CN') +
      '\n共 ' + rows.length + ' 份资料，覆盖 ' + new Set(rows.map((r) => r.owner.id)).size + ' 位归属人。\n' +
      catLines + '\n\n提示：只含资料元数据' + (state.index.links ? '与网盘链接' : '') + '，请妥善保管。';
  }

  function printIndex() {
    const rows = indexRows();
    const includeLinks = state.index.links;
    const includeCodes = state.index.codes;
    const includeExpiry = state.index.expiry;
    const win = window.open('', '_blank');
    if (!win) { showToast('浏览器拦截了新窗口，请允许弹窗后重试', 'warn'); return; }
    const list = rows.map((row, index) => {
      const a = row.asset;
      const link = includeLinks && a.baidu ? '<a href="' + esc(a.baidu.url) + '">' + esc(a.baidu.url) + '</a>' : (a.encrypted ? '加密包（需签名下载）' : (a.file ? '普通文件（登录后下载）' : '—'));
      const code = includeCodes && a.baidu ? esc(a.baidu.code || '—') : '—';
      const expiry = includeExpiry ? esc(a.expiry ? formatDate(a.expiry) + ' · ' + row.status.label : '长期有效') : '—';
      return '<tr><td>' + (index + 1) + '</td><td><strong>' + esc(a.title) + '</strong><div class="sub">' + esc(a.description) + '</div></td><td>' + esc(row.category.name) + '</td><td>' + esc(row.owner.name) + '</td><td>' + esc(TYPE[a.type].label) + '</td><td>' + expiry + '</td><td>' + link + '<div class="sub">提取码：' + code + '</div></td></tr>';
    }).join('');
    const categories = Array.from(new Set(rows.map((r) => r.category.name))).join(' · ');
    win.document.write('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>家序 · 家庭资料索引</title><style>' +
      '*{box-sizing:border-box}body{font-family:"PingFang SC","Microsoft YaHei",sans-serif;color:#1f2922;margin:34px;font-size:11px;line-height:1.6}' +
      'h1{font-family:"Songti SC",SimSun,serif;font-size:27px;margin:0;letter-spacing:.04em}.brand{font-size:9px;letter-spacing:.2em;color:#a55d37;text-transform:uppercase;margin-bottom:8px}' +
      '.meta{display:flex;justify-content:space-between;margin:16px 0 20px;padding:12px 0;border-top:1px solid #ddd4c5;border-bottom:1px solid #ddd4c5;color:#6e776e;font-size:10px}' +
      '.summary{background:#f5f1e9;padding:10px 14px;border-radius:8px;margin-bottom:18px}.summary strong{font-size:15px}' +
      'table{width:100%;border-collapse:collapse}th{background:#24483a;color:#fff;text-align:left;padding:8px;font-size:9px}td{border-bottom:1px solid #e5ded1;padding:8px;vertical-align:top}' +
      'tr:nth-child(even) td{background:#faf7f0}.sub{color:#8a928a;font-size:8.5px;margin-top:2px;max-width:260px}a{color:#356452;word-break:break-all}' +
      '.footer{margin-top:20px;padding-top:10px;border-top:1px solid #ddd4c5;color:#8a928a;font-size:8.5px;display:flex;justify-content:space-between}' +
      '@media print{body{margin:14mm}tr{break-inside:avoid}}</style></head><body>' +
      '<div class="brand">JIAXU · FAMILY ARCHIVE</div><h1>家庭资料索引</h1>' +
      '<div class="meta"><span>' + esc((DATA.family && DATA.family.name) || '家庭空间') + ' · ' + rows.length + ' 份资料</span><span>生成于 ' + esc(new Date().toLocaleDateString('zh-CN')) + ' · ' + esc(categories) + '</span></div>' +
      '<div class="summary"><strong>' + rows.length + '</strong> 份资料 · ' + new Set(rows.map((r) => r.owner.id)).size + ' 位归属人 · ' + categories + '</div>' +
      '<table><thead><tr><th>#</th><th>资料</th><th>分类</th><th>归属人</th><th>类型</th><th>有效期</th><th>获取方式</th></tr></thead><tbody>' + list + '</tbody></table>' +
      '<div class="footer"><span>由 家序 生成 · 本清单包含私人资料，请妥善保管</span><span>仅索引元数据，文件本体保存在百度网盘 / 家庭私有空间</span></div>' +
      '</body></html>');
    win.document.close();
    win.focus();
    window.setTimeout(function () { win.print(); }, 350);
  }

  /* ---------- Detail drawer ---------- */

  function drawerHTML(asset) {
    const cat = categoryFor(asset.categoryId);
    const owner = memberFor(asset.ownerId);
    const type = TYPE[asset.type] || TYPE.document;
    const st = statusFor(asset);
    const diff = daysUntil(asset.expiry);
    const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
    const canEdit = !cloudReady || (typeof window.FVCloud.canEditAsset === 'function' && window.FVCloud.canEditAsset(asset));
    const hero = asset.thumb
      ? '<img class="drawer-hero-img" src="' + esc(asset.thumb) + '" alt="" onerror="this.remove()">'
      : '<div class="drawer-doc-hero" style="--cat-color:' + cat.color + ';--cat-soft:' + cat.soft + '"><div style="transform:translateY(8px)"><div class="drawer-doc-paper"><span class="paper-glyph">' + esc(cat.glyph) + '</span><i></i><i></i><i></i><i></i><span class="paper-seal">' + esc(cat.short.charAt(0)) + '</span></div></div></div>';

    const linkSection = asset.baidu
      ? '<div class="link-box"><span class="link-box-icon">' + icon('link', 15) + '</span><span class="link-box-copy"><strong>百度网盘</strong><span>' + esc(asset.baidu.url) + '</span></span><span class="link-box-actions"><button class="link-action" type="button" data-action="open-baidu" data-url="' + esc(asset.baidu.url) + '" aria-label="打开网盘链接">' + icon('external', 13) + '</button><button class="link-action" type="button" data-action="copy" data-copy="' + esc(asset.baidu.url) + '" aria-label="复制链接">' + icon('copy', 13) + '</button></span></div>' +
        '<div class="code-row"><span>提取码</span><span class="code-chip">' + esc(asset.baidu.code || '无') + '<button type="button" data-action="copy" data-copy="' + esc(asset.baidu.code || '') + '" aria-label="复制提取码">' + icon('copy', 11) + '</button></span><span>' + (asset.baidu.files || 1) + ' 个文件 · 链接由家庭空间管理</span></div>'
      : '';

    const vaultSection = asset.encrypted
      ? '<div class="vault-box"><div class="vault-box-head"><span class="vault-icon">' + icon('lock', 15) + '</span><span class="vault-copy"><strong>加密包 · ' + esc(asset.encrypted.name) + '</strong><small>' + esc(asset.encrypted.size) + ' · AES-256-GCM</small></span></div><button class="btn btn-primary btn-block" type="button" data-action="signed-download" data-asset-id="' + esc(asset.id) + '">' + icon('lock', 13) + '获取签名下载链接</button><div class="vault-hint">' + icon('shield', 10) + '签名链接 5 分钟后失效；下载后需输入加密口令，口令不会被保存。</div></div>'
      : '';

    const fileSection = asset.file
      ? '<div class="vault-box file-box"><div class="vault-box-head"><span class="vault-icon">' + icon('file', 15) + '</span><span class="vault-copy"><strong>普通文件 · ' + esc(asset.file.name) + '</strong><small>' + esc(asset.file.size) + ' · 明文存储 · 仅家庭成员可读</small></span></div><button class="btn btn-primary btn-block" type="button" data-action="download-file" data-asset-id="' + esc(asset.id) + '">' + icon('download', 13) + '下载文件</button><div class="vault-hint">' + icon('info', 10) + '下载链接 5 分钟后失效；文件未加密，请勿存放敏感原件。</div></div>'
      : '';

    const expirySection = asset.expiry
      ? '<div class="expiry-box ' + (diff < 0 ? 'is-expired' : diff <= 30 ? 'is-warning' : '') + '"><span class="expiry-calendar"><strong>' + esc(formatShort(asset.expiry)) + '</strong><small>' + (diff < 0 ? '已过期' : diff + '天') + '</small></span><span class="expiry-copy"><strong>' + (diff < 0 ? '已过期 ' + Math.abs(diff) + ' 天' : diff <= 30 ? '还有 ' + diff + ' 天到期' : '有效期正常') + '</strong><small>到期日 ' + esc(formatDate(asset.expiry)) + ' · 到期前 30 天提醒</small></span></div>'
      : '<div class="expiry-box"><span class="expiry-calendar">' + icon('archive', 16) + '</span><span class="expiry-copy"><strong>长期有效</strong><small>没有设置到期时间，可随时在编辑中补充</small></span></div>';

    return '<div class="drawer-layer" data-action="backdrop-close">' +
      '<aside class="detail-drawer" role="dialog" aria-modal="true" aria-label="' + esc(asset.title) + '">' +
        '<div class="drawer-hero" style="--cat-color:' + cat.color + ';--cat-soft:' + cat.soft + '">' +
          hero +
          '<div class="drawer-hero-badges"><span class="pill" style="color:' + cat.color + ';background:' + cat.soft + '">' + esc(cat.name) + '</span><button class="drawer-close" type="button" data-action="close-layer" aria-label="关闭详情">' + icon('close', 17) + '</button></div>' +
        '</div>' +
        '<div class="drawer-scroll"><div class="drawer-body">' +
          '<div class="drawer-kicker"><span class="cat-dot" style="background:' + cat.color + '"></span><span>' + esc(cat.name) + '</span><span class="dot"></span><span>' + esc(type.label) + '</span><span class="dot"></span><span>' + esc(SPACE[asset.space]) + '空间</span></div>' +
          '<h2 class="drawer-title">' + esc(asset.title) + '</h2>' +
          '<p class="drawer-sub">' + esc(type.label) + ' · ' + esc(asset.format || '—') + ' · 添加于 ' + esc(formatDate(asset.createdAt)) + ' · ' + esc(owner.name) + '</p>' +
          '<div class="drawer-tags">' + asset.tags.map((t) => '<span class="asset-tag">' + esc(t) + '</span>').join('') + '</div>' +
          '<section class="detail-section"><div class="detail-section-title">' + icon('link', 13) + ' 获取资料</div>' + (linkSection || '') + (vaultSection || '') + (fileSection || '') + (!asset.baidu && !asset.encrypted && !asset.file ? '<div class="encrypt-note">' + icon('info', 13) + '<span>这份资料还没有添加获取方式。</span></div>' : '') + '</section>' +
          '<section class="detail-section"><div class="detail-section-title">' + icon('calendar', 13) + ' 有效期</div>' + expirySection + '</section>' +
          '<section class="detail-section"><div class="detail-section-title">' + icon('info', 13) + ' 资料信息</div><div class="meta-grid">' +
            '<div class="meta-item"><span>归属人</span><strong>' + esc(owner.name) + ' · ' + esc(owner.relation) + '</strong></div>' +
            '<div class="meta-item"><span>分类</span><strong>' + esc(cat.name) + '</strong></div>' +
            '<div class="meta-item"><span>空间</span><strong>' + esc(SPACE[asset.space]) + '</strong></div>' +
            '<div class="meta-item"><span>格式</span><strong>' + esc(asset.format || '—') + '</strong></div>' +
            '<div class="meta-item"><span>大小</span><strong>' + esc(asset.size || '—') + '</strong></div>' +
            '<div class="meta-item"><span>添加时间</span><strong>' + esc(formatDate(asset.createdAt)) + '</strong></div>' +
            '<div class="meta-item"><span>状态</span><strong>' + esc(st.label) + '</strong></div>' +
            '<div class="meta-item"><span>索引编号</span><strong>JX-' + esc(String(asset.id).slice(0, 8).toUpperCase()) + '</strong></div>' +
          '</div></section>' +
          '<section class="detail-section"><div class="detail-section-title">' + icon('edit', 13) + ' 备注</div><div class="drawer-note">' + esc(asset.description || '还没有添加备注。') + '</div></section>' +
        '</div></div>' +
        '<div class="drawer-footer">' +
          (asset.baidu
            ? '<button class="btn btn-primary" type="button" data-action="open-baidu" data-url="' + esc(asset.baidu.url) + '">' + icon('external', 14) + '打开网盘</button>'
            : asset.file
              ? '<button class="btn btn-primary" type="button" data-action="download-file" data-asset-id="' + esc(asset.id) + '">' + icon('download', 14) + '下载文件</button>'
              : '<button class="btn btn-primary" type="button" data-action="signed-download" data-asset-id="' + esc(asset.id) + '">' + icon('download', 14) + '签名下载</button>') +
          (canEdit ? '<button class="btn btn-ghost" type="button" data-action="edit-asset" data-asset-id="' + esc(asset.id) + '">' + icon('edit', 14) + '编辑</button>' : '') +
          '<span class="spacer"></span>' +
          '<button class="icon-btn" type="button" data-action="share-asset" data-asset-id="' + esc(asset.id) + '" aria-label="分享索引">' + icon('share', 15) + '</button>' +
        '</div>' +
      '</aside>' +
    '</div>';
  }

  function openAsset(id) {
    const asset = assets.find((a) => a.id === id);
    if (!asset) return;
    setLayer(drawerHTML(asset), true, '.drawer-close');
  }

  function editAssetHTML(asset) {
    const isBaidu = asset.source === 'baidu';
    const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
    const canDelete = !cloudReady || (typeof window.FVCloud.canEditAsset === 'function' && window.FVCloud.canEditAsset(asset));
    const typeOptions = Object.keys(TYPE).map((key) =>
      '<option value="' + key + '"' + (asset.type === key ? ' selected' : '') + '>' + TYPE[key].label + '</option>'
    ).join('');

    return '<div class="modal-backdrop" data-action="backdrop-close">' +
      '<section class="modal" role="dialog" aria-modal="true" aria-labelledby="editAssetTitle">' +
        '<button class="icon-btn modal-close" type="button" data-action="close-layer" aria-label="关闭">' + icon('close', 17) + '</button>' +
        '<header class="modal-head">' +
          '<div class="modal-head-kicker">EDIT ASSET</div>' +
          '<h2 class="modal-title" id="editAssetTitle">编辑这份资料</h2>' +
          '<p class="modal-sub">修改索引信息；文件本体和网盘链接不会被搬动。</p>' +
        '</header>' +
        '<form id="editAssetForm" novalidate>' +
          '<div class="modal-body"><div class="form-grid">' +
            '<div class="field field-span-2"><label for="editAssetTitleInput">资料名称 <em>*</em></label><input class="input" id="editAssetTitleInput" name="title" type="text" maxlength="160" required value="' + esc(asset.title) + '" /></div>' +
            '<div class="field"><label for="editCategory">分类</label><select class="select-input" id="editCategory" name="categoryId">' + categoryOptions(asset.categoryId) + '</select></div>' +
            '<div class="field"><label for="editOwner">归属人</label><select class="select-input" id="editOwner" name="ownerId">' + memberOptions(asset.ownerId) + '</select></div>' +
            '<div class="field"><label for="editSpace">空间</label><select class="select-input" id="editSpace" name="space"><option value="life"' + (asset.space === 'life' ? ' selected' : '') + '>生活</option><option value="work"' + (asset.space === 'work' ? ' selected' : '') + '>工作</option></select></div>' +
            '<div class="field"><label for="editType">资料类型</label><select class="select-input" id="editType" name="type">' + typeOptions + '</select></div>' +
            '<div class="field"><label for="editEventDate">资料日期</label><input class="input" id="editEventDate" name="eventDate" type="date" value="' + esc(asset.eventDate || '') + '" /></div>' +
            '<div class="field"><label for="editExpiry">有效期至</label><input class="input" id="editExpiry" name="expiry" type="date" value="' + esc(asset.expiry || '') + '" /><span class="field-hint">留空表示长期有效</span></div>' +
            '<div class="field field-span-2"><label for="editTags">标签</label><input class="input" id="editTags" name="tags" type="text" value="' + esc((asset.tags || []).join(', ')) + '" placeholder="用中文逗号分隔" autocomplete="off" /></div>' +
            '<div class="field field-span-2"><label for="editDesc">备注</label><textarea class="textarea" id="editDesc" name="description">' + esc(asset.description || '') + '</textarea></div>' +
            (isBaidu
              ? '<div class="field field-span-2"><label for="editUrl">百度网盘链接 <em>*</em></label><input class="input" id="editUrl" name="url" type="url" required value="' + esc((asset.baidu && asset.baidu.url) || '') + '" /></div>' +
                '<div class="field"><label for="editCode">提取码</label><input class="input" id="editCode" name="code" type="text" maxlength="8" value="' + esc((asset.baidu && asset.baidu.code) || '') + '" /></div>' +
                '<div class="field"><label for="editFileCount">文件数量</label><input class="input" id="editFileCount" name="fileCount" type="number" min="1" value="' + esc(String((asset.baidu && asset.baidu.files) || 1)) + '" /></div>'
              : '<div class="field field-span-2"><div class="encrypt-note">' + icon('info', 13) + '<span>文件本体不可在这里替换。需要更新文件时，删除这份资料后重新上传。</span></div></div>') +
          '</div></div>' +
          '<footer class="modal-foot">' +
            (canDelete ? '<button class="btn btn-ghost member-delete" type="button" data-action="delete-asset" data-asset-id="' + esc(asset.id) + '">' + icon('trash', 13) + '删除资料</button>' : '') +
            '<button class="btn btn-ghost" type="button" data-action="close-layer">取消</button>' +
            '<button class="btn btn-primary" type="submit">保存修改</button>' +
          '</footer>' +
        '</form>' +
      '</section>' +
    '</div>';
  }

  function openEditAsset(assetId) {
    const asset = assets.find((a) => a.id === assetId);
    if (!asset) return;
    if (window.FVCloud && window.FVCloud.isReady() && !(typeof window.FVCloud.canEditAsset === 'function' && window.FVCloud.canEditAsset(asset))) {
      showToast('只有资料创建者或管理员可以编辑', 'warn');
      return;
    }
    state.editAsset = asset.id;
    state.editAssetBusy = false;
    setLayer(editAssetHTML(asset), true, '#editAssetTitleInput');
  }

  function handleEditAssetSubmit(form) {
    if (state.editAssetBusy) return;
    const asset = assets.find((a) => a.id === state.editAsset);
    if (!asset) { closeLayer(false); return; }
    const fd = new FormData(form);
    const title = String(fd.get('title') || '').trim();
    if (!title) {
      showToast('请填写资料名称', 'warn');
      const input = $('#editAssetTitleInput', overlayRoot);
      if (input) input.focus();
      return;
    }
    const isBaidu = asset.source === 'baidu';
    let url = '';
    if (isBaidu) {
      const raw = String(fd.get('url') || '').trim();
      if (!raw) {
        showToast('请填写百度网盘链接', 'warn');
        const input = $('#editUrl', overlayRoot);
        if (input) input.focus();
        return;
      }
      url = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw;
    }
    const patch = {
      title: title,
      categoryId: String(fd.get('categoryId') || asset.categoryId),
      ownerMemberId: String(fd.get('ownerId') || asset.ownerId),
      space: String(fd.get('space') || asset.space),
      assetType: String(fd.get('type') || asset.type),
      format: asset.format,
      eventDate: String(fd.get('eventDate') || '') || null,
      expiresOn: String(fd.get('expiry') || '') || null,
      tags: String(fd.get('tags') || '').split(/[,，、]/).map((s) => s.trim()).filter(Boolean),
      description: String(fd.get('description') || '').trim(),
      source: asset.source,
      url: url,
      code: String(fd.get('code') || '').trim(),
      fileCount: Number(fd.get('fileCount') || 1)
    };

    state.editAssetBusy = true;
    const submit = $('#editAssetForm [type="submit"]', overlayRoot);
    if (submit) { submit.disabled = true; submit.textContent = '保存中…'; }

    if (window.FVCloud && window.FVCloud.isReady()) {
      window.FVCloud.updateAsset(asset.id, patch).then(function () {
        state.editAssetBusy = false;
        closeLayer(false);
        openAsset(asset.id);
        showToast('资料已更新', 'success');
      }).catch(function (err) {
        console.error('[家序] 更新资料失败：', err);
        state.editAssetBusy = false;
        if (submit) { submit.disabled = false; submit.textContent = '保存修改'; }
        showToast(cloudError(err), 'error');
      });
      return;
    }

    asset.title = title;
    asset.categoryId = patch.categoryId;
    asset.ownerId = patch.ownerMemberId;
    asset.space = patch.space;
    asset.type = patch.assetType;
    asset.eventDate = patch.eventDate || '';
    asset.expiry = patch.expiresOn;
    asset.tags = patch.tags;
    asset.description = patch.description;
    if (isBaidu) asset.baidu = { url: url, code: patch.code, files: patch.fileCount };
    state.editAssetBusy = false;
    closeLayer(false);
    render();
    openAsset(asset.id);
    showToast('资料已更新', 'success');
  }

  /* ---------- Overlay interactions ---------- */

  function openBaidu(url) {
    if (!url) { showToast('这份资料没有网盘链接', 'warn'); return; }
    if (url.includes('FvDemo')) {
      showToast('这个链接暂时无法打开', 'warn');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function shareAsset(id) {
    const asset = assets.find((a) => a.id === id);
    if (!asset) return;
    const text = '家序 · ' + asset.title +
      (asset.baidu
        ? '\n' + asset.baidu.url + ' 提取码：' + asset.baidu.code
        : asset.file
          ? '\n（普通文件，需登录家庭空间下载）'
          : '\n（加密包，需在家庭空间中获取）');
    copyText(text, '资料索引已复制');
  }

  function copyText(text, message) {
    if (!text) { showToast('没有可复制的内容', 'warn'); return; }
    const done = function () { showToast(message || '已复制到剪贴板', 'success'); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
      done();
    } catch (err) {
      showToast('复制失败，请手动选择文本', 'error');
    }
    area.remove();
  }

  function showToast(message, type) {
    const root = $('#toastRoot');
    if (!root) return;
    const kinds = { success: 'check-circle', warn: 'alert', error: 'alert', default: 'info' };
    const toast = document.createElement('div');
    toast.className = 'toast' + (type ? ' is-' + type : '');
    toast.innerHTML = '<span class="toast-icon">' + icon(kinds[type] || 'info', 13) + '</span><span class="toast-copy">' + esc(message) + '</span>';
    root.appendChild(toast);
    while (root.children.length > 3) root.firstElementChild.remove();
    window.setTimeout(function () {
      toast.classList.add('is-leaving');
      window.setTimeout(function () { toast.remove(); }, 260);
    }, 3400);
  }

  /* ---------- Event handlers ---------- */

  function handleClick(event) {
    const actionEl = event.target.closest('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      if (action === 'backdrop-close') {
        if (event.target === actionEl) closeLayer();
        return;
      }
      switch (action) {
        case 'close-layer': closeLayer(); return;
        case 'close-popover': closeLayer(false); return;
        case 'open-search': event.preventDefault(); openSearch(); return;
        case 'quick-search': openSearch(actionEl.dataset.query || ''); return;
        case 'open-add': event.preventDefault(); openAdd(actionEl.dataset.mode || 'link', { categoryId: actionEl.dataset.category, ownerId: actionEl.dataset.owner, space: actionEl.dataset.space }); return;
        case 'smart-ocr': event.preventDefault(); openSmartOcr(); return;
        case 'ocr-mode': {
          event.preventDefault();
          state.ocrMode = actionEl.dataset.mode === 'general' ? 'general' : 'table';
          $$('.ocr-mode-btn', overlayRoot).forEach(function (btn) {
            btn.classList.toggle('is-active', btn.dataset.mode === state.ocrMode);
          });
          return;
        }
        case 'ocr-run': event.preventDefault(); runOcr(); return;
        case 'ocr-paste': event.preventDefault(); pasteOcrContent(); return;
        case 'ocr-remove': {
          event.preventDefault();
          const index = Number(actionEl.dataset.index);
          if (Number.isInteger(index) && state.ocrFiles[index]) {
            state.ocrFiles.splice(index, 1);
          }
          renderOcrPreviews();
          const run = $('#ocrRunBtn', overlayRoot);
          if (run) run.disabled = !state.ocrFiles.length;
          return;
        }
        case 'ocr-use': {
          event.preventDefault();
          const preset = buildOcrPresetFromFields();
          const files = state.ocrFiles || [];
          const mode = preset.url ? 'link' : (files.length ? 'file' : 'link');
          openAdd(mode, preset);
          return;
        }
        case 'open-index': event.preventDefault(); openIndex(); return;
        case 'open-notifications': event.preventDefault(); openNotifications(); return;
        case 'open-profile': event.preventDefault(); openProfile(); return;
        case 'account-settings':
          event.preventDefault();
          closeLayer(false);
          openAccountSettings();
          return;
        case 'account-name-save': {
          event.preventDefault();
          if (state.accountBusy) return;
          const input = $('#accountName', overlayRoot);
          const name = input ? input.value.trim() : '';
          if (!name) { showToast('请填写显示名', 'warn'); if (input) input.focus(); return; }
          state.accountBusy = true;
          window.FVCloud.updateDisplayName(name).then(function () {
            showToast('显示名已更新', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 修改显示名失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.accountBusy = false;
          });
          return;
        }
        case 'account-password-save': {
          event.preventDefault();
          if (state.accountBusy) return;
          const passEl = $('#accountPassword', overlayRoot);
          const pass2El = $('#accountPassword2', overlayRoot);
          const pass = passEl ? passEl.value : '';
          const pass2 = pass2El ? pass2El.value : '';
          if (pass.length < 6) { showToast('密码至少需要 6 位', 'warn'); if (passEl) passEl.focus(); return; }
          if (pass !== pass2) { showToast('两次输入的密码不一致', 'warn'); if (pass2El) pass2El.focus(); return; }
          state.accountBusy = true;
          window.FVCloud.changePassword(pass).then(function () {
            showToast('密码已更新', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 修改密码失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.accountBusy = false;
          });
          return;
        }
        case 'open-asset': event.preventDefault(); openAsset(actionEl.dataset.assetId); return;
        case 'open-category': {
          event.preventDefault();
          state.library = { scope: 'all', query: '', member: 'all', category: actionEl.dataset.categoryId, status: 'all', mode: state.library.mode };
          navigate('library');
          return;
        }
        case 'set-library-scope': {
          state.library.scope = actionEl.dataset.scope;
          state.library.limit = 24;
          $$('.scope-tab', viewRoot).forEach((el) => el.classList.toggle('is-active', el === actionEl));
          updateLibraryResults();
          return;
        }
        case 'set-library-mode': {
          state.library.mode = actionEl.dataset.mode;
          state.library.modeTouched = true;
          $$('.view-switch button', viewRoot).forEach((el) => el.classList.toggle('is-active', el === actionEl));
          updateLibraryResults();
          return;
        }
        case 'library-more':
          state.library.limit = Math.max(24, Number(state.library.limit) || 24) + 24;
          updateLibraryResults();
          return;
        case 'reset-filters': resetLibraryFilters(); return;
        case 'clear-library-search':
          state.library.query = '';
          state.library.limit = 24;
          if ($('#librarySearch')) $('#librarySearch').value = '';
          updateLibraryResults();
          return;
        case 'clear-filter': {
          const key = actionEl.dataset.filter;
          state.library[key] = key === 'query' ? '' : 'all';
          state.library.limit = 24;
          render();
          return;
        }
        case 'growth-materials': {
          event.preventDefault();
          const owner = actionEl.dataset.owner;
          const growthCat = categories.find(function (c) {
            return c.slug === 'growth' || c.name === '教育成长';
          });
          state.library = {
            scope: 'all', query: '', member: owner || 'all',
            category: growthCat ? growthCat.id : 'all', status: 'all',
            mode: 'list', modeTouched: true, sort: 'recent', limit: 24
          };
          navigate('library');
          return;
        }
        case 'scroll-to': {
          event.preventDefault();
          const selector = actionEl.dataset.target;
          const target = selector ? document.querySelector(selector) : null;
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        case 'scroll-health': {
          event.preventDefault();
          const section = $('.growth-health');
          if (!section) return;
          const details = $('.growth-health-details', section);
          if (details) details.open = true;
          section.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        case 'growth-child':
          state.growthChild = actionEl.dataset.child;
          state.growthLimits = { moments: 8, photos: 18, measures: 8 };
          state.growthCommentFor = null;
          render();
          window.scrollTo({ top: 0, behavior: 'auto' });
          return;
        case 'growth-like':
          event.preventDefault();
          window.FVCloud.toggleGrowthLike(actionEl.dataset.id).catch(function (err) {
            console.error('[家序] 点赞失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        case 'growth-comment-open':
          event.preventDefault();
          state.growthCommentFor = state.growthCommentFor === actionEl.dataset.id ? null : actionEl.dataset.id;
          render();
          window.setTimeout(function () {
            const input = $('#growthCommentInput');
            if (input) input.focus();
          }, 60);
          return;
        case 'growth-comment-send': {
          event.preventDefault();
          const input = $('#growthCommentInput');
          const content = input ? input.value.trim() : '';
          if (!content) { if (input) input.focus(); return; }
          window.FVCloud.addGrowthComment(actionEl.dataset.id, content).then(function () {
            state.growthCommentFor = null;
          }).catch(function (err) {
            console.error('[家序] 评论失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'growth-more-moments':
          state.growthLimits.moments = Math.max(8, Number(state.growthLimits.moments) || 8) + 8;
          render();
          return;
        case 'growth-more-photos':
          state.growthLimits.photos = Math.max(18, Number(state.growthLimits.photos) || 18) + 18;
          render();
          return;
        case 'copy': event.preventDefault(); copyText(actionEl.dataset.copy, actionEl.dataset.message || '已复制到剪贴板'); return;
        case 'open-baidu': event.preventDefault(); openBaidu(actionEl.dataset.url); return;
        case 'share-asset': shareAsset(actionEl.dataset.assetId); return;
        case 'signed-download': {
          event.preventDefault();
          const asset = assets.find((a) => a.id === actionEl.dataset.assetId);
          if (!asset) return;
          if (!(window.FVCloud && window.FVCloud.isReady())) {
            showToast('请先登录后再下载', 'warn');
            return;
          }
          if (asset.source === 'vault') {
            openVaultPassphrase(asset);
          } else if (asset.source === 'file') {
            showToast('正在生成下载链接…', 'default');
            window.FVCloud.downloadPlainAsset(asset).then(function () {
              showToast('下载链接已打开（5 分钟有效）', 'success');
            }).catch(function (err) {
              console.error('[家序] 下载文件失败：', err);
              showToast(cloudError(err), 'error');
            });
          } else if (asset.baidu && asset.baidu.url) {
            openBaidu(asset.baidu.url);
          }
          return;
        }
        case 'vault-open-confirm': {
          event.preventDefault();
          const input = $('#vaultOpenPass', overlayRoot);
          const pass = input ? input.value : '';
          if (!pass) {
            showToast('请输入加密口令', 'warn');
            if (input) input.focus();
            return;
          }
          const assetId = actionEl.dataset.assetId;
          showToast('正在解密…', 'default');
          window.FVCloud.downloadEncryptedAsset(assetId, pass).then(function () {
            closeLayer(false);
            showToast('已开始下载', 'success');
          }).catch(function (err) {
            console.error('[家序] 解密下载失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'download-file': {
          const fileAsset = assets.find((a) => a.id === actionEl.dataset.assetId);
          if (!fileAsset) return;
          if (!(window.FVCloud && window.FVCloud.isReady())) {
            showToast('请先登录后再下载文件', 'warn');
            return;
          }
          showToast('正在生成下载链接…', 'default');
          window.FVCloud.downloadPlainAsset(fileAsset).then(function () {
            showToast('下载链接已生成，5 分钟内有效', 'success');
          }).catch(function (err) {
            console.error('[家序] 文件下载失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'edit-asset': event.preventDefault(); openEditAsset(actionEl.dataset.assetId); return;
        case 'delete-asset': {
          event.preventDefault();
          if (state.editAssetBusy) return;
          const targetAsset = assets.find((a) => a.id === actionEl.dataset.assetId);
          if (!targetAsset) return;
          if (actionEl.dataset.confirm !== '1') {
            actionEl.dataset.confirm = '1';
            actionEl.innerHTML = icon('trash', 13) + '再点一次确认删除';
            return;
          }
          state.editAssetBusy = true;
          actionEl.disabled = true;
          if (window.FVCloud && window.FVCloud.isReady()) {
            window.FVCloud.deleteAsset(targetAsset).then(function () {
              state.editAssetBusy = false;
              closeLayer(false);
              showToast('资料已删除', 'success');
            }).catch(function (err) {
              console.error('[家序] 删除资料失败：', err);
              state.editAssetBusy = false;
              actionEl.disabled = false;
              actionEl.dataset.confirm = '';
              actionEl.innerHTML = icon('trash', 13) + '删除资料';
              showToast(cloudError(err), 'error');
            });
            return;
          }
          const index = assets.indexOf(targetAsset);
          if (index >= 0) assets.splice(index, 1);
          state.editAssetBusy = false;
          closeLayer(false);
          render();
          showToast('资料已删除', 'success');
          return;
        }
        case 'add-measure': {
          event.preventDefault();
          openMeasureEditor(null, actionEl.dataset.owner);
          return;
        }
        case 'edit-measure': {
          event.preventDefault();
          openMeasureEditor(actionEl.dataset.id, null);
          return;
        }
        case 'measure-save': {
          event.preventDefault();
          if (state.measureBusy || !state.measureEdit) return;
          const dateEl = $('#measureDate', overlayRoot);
          const heightEl = $('#measureHeight', overlayRoot);
          const weightEl = $('#measureWeight', overlayRoot);
          const noteEl = $('#measureNote', overlayRoot);
          const height = heightEl ? heightEl.value : '';
          const weight = weightEl ? weightEl.value : '';
          const note = noteEl ? noteEl.value : '';
          const recordedOn = dateEl ? dateEl.value : '';
          if (height === '' && weight === '' && !String(note).trim()) {
            showToast('请至少填写身高、体重或备注', 'warn');
            return;
          }
          state.measureBusy = true;
          window.FVCloud.saveGrowthRecord({
            id: state.measureEdit.id,
            memberId: state.measureEdit.memberId,
            recordedOn: recordedOn,
            height: height,
            weight: weight,
            note: note
          }).then(function () {
            showToast('已保存', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 保存身高体重失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.measureBusy = false;
          });
          return;
        }
        case 'measure-delete': {
          event.preventDefault();
          if (!state.measureEdit || !state.measureEdit.id) return;
          if (!window.confirm('删除这条身高体重记录？')) return;
          window.FVCloud.deleteGrowthRecord(state.measureEdit.id).then(function () {
            showToast('已删除', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 删除身高体重失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'health-archive-kind':
          event.preventDefault();
          state.healthArchiveKind = actionEl.dataset.kind === 'checkup' ? 'checkup' : 'vaccine';
          render();
          return;
        case 'health-restore':
          event.preventDefault();
          window.FVCloud.restoreHealthItem(actionEl.dataset.id).then(function () {
            showToast('已恢复到待接种', 'success');
          }).catch(function (err) {
            console.error('[家序] 恢复待接种失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        case 'health-choice':
          event.preventDefault();
          openHealthChoice({
            memberId: actionEl.dataset.owner,
            kind: actionEl.dataset.kind,
            title: actionEl.dataset.title,
            dose: actionEl.dataset.dose ? Number(actionEl.dataset.dose) : null,
            date: actionEl.dataset.date
          });
          return;
        case 'health-choice-yes': {
          event.preventDefault();
          if (!state.healthChoice) return;
          const payload = state.healthChoice;
          state.healthChoice = null;
          closeLayer(false);
          openHealthEditor(payload);
          return;
        }
        case 'health-choice-no': {
          event.preventDefault();
          if (state.healthChoiceBusy || !state.healthChoice) return;
          const payload = state.healthChoice;
          state.healthChoiceBusy = true;
          window.FVCloud.dismissHealthItem(payload).then(function () {
            showToast('已从待接种移除', 'success');
            state.healthChoice = null;
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 移除待接种失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.healthChoiceBusy = false;
          });
          return;
        }
        case 'medical-add':
          event.preventDefault();
          openMedicalEditor(null, actionEl.dataset.owner);
          return;
        case 'medical-edit':
          event.preventDefault();
          openMedicalEditor(actionEl.dataset.id);
          return;
        case 'medical-save': {
          event.preventDefault();
          if (state.medicalBusy || !state.medicalEdit) return;
          const dateEl = $('#medicalDate', overlayRoot);
          const titleEl = $('#medicalTitle', overlayRoot);
          const hospitalEl = $('#medicalHospital', overlayRoot);
          const doctorEl = $('#medicalDoctor', overlayRoot);
          const notesEl = $('#medicalNotes', overlayRoot);
          const title = titleEl ? titleEl.value.trim() : '';
          if (!title) { showToast('请填写诊断或症状', 'warn'); if (titleEl) titleEl.focus(); return; }
          state.medicalBusy = true;
          window.FVCloud.saveMedicalRecord({
            id: state.medicalEdit.id,
            memberId: state.medicalEdit.memberId,
            visitedOn: dateEl ? dateEl.value : todayISO(),
            title: title,
            hospital: hospitalEl ? hospitalEl.value : '',
            doctor: doctorEl ? doctorEl.value : '',
            notes: notesEl ? notesEl.value : ''
          }).then(function () {
            showToast('就诊记录已保存', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 保存就诊记录失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.medicalBusy = false;
          });
          return;
        }
        case 'medical-delete': {
          event.preventDefault();
          if (!state.medicalEdit || !state.medicalEdit.id) return;
          if (!window.confirm('删除这条就诊记录？')) return;
          window.FVCloud.deleteMedicalRecord(state.medicalEdit.id).then(function () {
            showToast('就诊记录已删除', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 删除就诊记录失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'health-record': {
          event.preventDefault();
          openHealthEditor({
            memberId: actionEl.dataset.owner,
            kind: actionEl.dataset.kind,
            title: actionEl.dataset.title,
            dose: actionEl.dataset.dose,
            date: actionEl.dataset.date
          });
          return;
        }
        case 'health-edit': {
          event.preventDefault();
          openHealthEditor({ id: actionEl.dataset.id });
          return;
        }
        case 'health-save': {
          event.preventDefault();
          if (state.healthBusy || !state.healthEdit) return;
          const dateEl = $('#healthDate', overlayRoot);
          const noteEl = $('#healthNote', overlayRoot);
          const givenOn = dateEl ? dateEl.value : '';
          if (!givenOn) { showToast('请选择日期', 'warn'); return; }
          state.healthBusy = true;
          window.FVCloud.saveHealthEvent({
            id: state.healthEdit.id,
            memberId: state.healthEdit.memberId,
            kind: state.healthEdit.kind,
            title: state.healthEdit.title,
            dose: state.healthEdit.dose,
            givenOn: givenOn,
            note: noteEl ? noteEl.value : ''
          }).then(function () {
            showToast('已记录', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 保存疫苗/体检记录失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.healthBusy = false;
          });
          return;
        }
        case 'health-delete': {
          event.preventDefault();
          if (!state.healthEdit || !state.healthEdit.id) return;
          if (!window.confirm('删除这条记录？')) return;
          window.FVCloud.deleteHealthEvent(state.healthEdit.id).then(function () {
            showToast('已删除', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 删除疫苗/体检记录失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'add-growth':
          openGrowthMomentEditor(actionEl.dataset.owner || state.growthChild);
          return;
        case 'growth-moment-save': {
          event.preventDefault();
          if (state.growthBusy || !state.growthMomentOwner) return;
          const dateEl = $('#growthMomentDate', overlayRoot);
          const descEl = $('#growthMomentDesc', overlayRoot);
          const filesEl = $('#growthMomentFiles', overlayRoot);
          const description = descEl ? descEl.value.trim() : '';
          const files = filesEl && filesEl.files ? Array.from(filesEl.files) : [];
          if (!description && !files.length) {
            showToast('写点什么，或者选一张照片', 'warn');
            if (descEl) descEl.focus();
            return;
          }
          const title = (description.split('\n')[0] || '').trim().slice(0, 60) || '成长片刻';
          const occurredOn = dateEl ? dateEl.value : todayISO();
          state.growthBusy = true;
          const btn = $('[data-action="growth-moment-save"]', overlayRoot);
          if (btn) { btn.disabled = true; btn.textContent = '正在发表…'; }
          window.FVCloud.saveGrowthMoment({
            memberId: state.growthMomentOwner,
            categoryId: state.growthMomentCategory,
            occurredOn: occurredOn,
            title: title,
            description: description,
            files: files
          }).then(function () {
            showToast('已发表', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 保存成长片刻失败：', err);
            showToast(cloudError(err), 'error');
            if (btn) { btn.disabled = false; btn.textContent = '保存片刻'; }
          }).finally(function () {
            state.growthBusy = false;
          });
          return;
        }
        case 'growth-upload':
          pickGrowthPhotos(actionEl.dataset.owner || state.growthChild);
          return;
        case 'growth-photo-open': {
          const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
          const list = wallPhotosFor(state.growthChild, cloudReady);
          const idx = Math.max(0, parseInt(actionEl.dataset.index, 10) || 0);
          openLightbox(list, idx, false);
          return;
        }
        case 'growth-slideshow': {
          const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
          const owner = actionEl.dataset.owner || state.growthChild;
          const list = wallPhotosFor(owner, cloudReady);
          if (!list.length) {
            showToast('还没有可播放的照片', 'warn');
            return;
          }
          openLightbox(list, 0, true);
          return;
        }
        case 'growth-photo-del':
          event.stopPropagation();
          deleteGrowthPhoto(actionEl.dataset.photoId);
          return;
        case 'add-mode': {
          const nextMode = actionEl.dataset.mode;
          state.addMode = nextMode;
          // 普通文件 / 加密包之间切换时保留已选附件；切到网盘链接才清空。
          if (nextMode === 'link') {
            state.addFiles = [];
            state.addFile = null;
          }
          showAddModal();
          return;
        }
        case 'remove-file': {
          const index = Number(actionEl.dataset.index);
          if (Number.isInteger(index) && state.addFiles[index]) {
            state.addFiles.splice(index, 1);
          }
          state.addFile = state.addFiles[0] || null;
          updateFileHost();
          return;
        }
        case 'index-scope':
          state.index.scope = actionEl.dataset.scope;
          state.index.generated = false;
          showIndexModal();
          return;
        case 'index-toggle':
          state.index[actionEl.dataset.key] = !state.index[actionEl.dataset.key];
          state.index.generated = false;
          showIndexModal();
          return;
        case 'generate-index': startIndexGeneration(); return;
        case 'download-index': downloadIndexCSV(); return;
        case 'print-index': printIndex(); return;
        case 'copy-index-summary': copyText(indexSummaryText(), '索引摘要已复制'); return;
        case 'view-reminders':
          state.library = { scope: 'all', query: '', member: 'all', category: 'all', status: 'reminder', mode: 'grid' };
          navigate('library');
          return;
        case 'reminder-center':
          openReminderCenter();
          return;
        case 'push-settings':
          openPushSettings();
          return;
        case 'edit-birthday-rule':
          event.preventDefault();
          openBirthdayRuleEditor(actionEl.dataset.memberId);
          return;
        case 'toggle-followed-relatives':
          event.preventDefault();
          state.reminders.onlyFollowed = !state.reminders.onlyFollowed;
          render();
          return;
        case 'add-relative':
          event.preventDefault();
          openRelativeEditor();
          return;
        case 'edit-relative':
          event.preventDefault();
          openRelativeEditor(actionEl.dataset.relativeId);
          return;
        case 'relative-calendar': {
          event.preventDefault();
          const calendar = actionEl.dataset.calendar === 'gregorian' ? 'gregorian' : 'lunar';
          state.relativeCalendar = calendar;
          $$('.birthday-calendar-seg button', overlayRoot).forEach(function (btn) {
            const active = btn.dataset.calendar === calendar;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', String(active));
          });
          const gregorianWrap = $('#relativeGregorianWrap', overlayRoot);
          const lunarWrap = $('#relativeLunarWrap', overlayRoot);
          if (gregorianWrap) gregorianWrap.hidden = calendar !== 'gregorian';
          if (lunarWrap) lunarWrap.hidden = calendar !== 'lunar';
          return;
        }
        case 'relative-add-save': {
          event.preventDefault();
          if (state.relativeBusy) return;
          const nameEl = $('#relativeName', overlayRoot);
          const relationEl = $('#relativeRelation', overlayRoot);
          const name = nameEl ? nameEl.value.trim() : '';
          if (!name) { showToast('请填写亲人姓名', 'warn'); if (nameEl) nameEl.focus(); return; }
          const calendar = state.relativeCalendar || 'lunar';
          let birthday = '';
          let isLeap = false;
          if (calendar === 'gregorian') {
            const dateEl = $('#relativeBirthday', overlayRoot);
            birthday = dateEl ? dateEl.value : '';
          } else {
            const yearEl = $('#relativeLunarYear', overlayRoot);
            const monthEl = $('#relativeLunarMonth', overlayRoot);
            const dayEl = $('#relativeLunarDay', overlayRoot);
            const year = yearEl ? Number(yearEl.value) : 0;
            const month = monthEl ? Number(monthEl.value) : 0;
            const day = dayEl ? Number(dayEl.value) : 0;
            isLeap = !!($('#relativeLunarLeap', overlayRoot) || {}).checked;
            if (year && month && day) {
              birthday = year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
            }
          }
          if (!birthday) { showToast('请选择生日', 'warn'); return; }
          const offsets = $$('[data-relative-offset]', overlayRoot)
            .filter(function (el) { return el.checked; })
            .map(function (el) { return Number(el.dataset.relativeOffset); });
          if (!offsets.length) { showToast('至少保留一个提醒时间', 'warn'); return; }
          const timeEl = $('#relativeRemindTime', overlayRoot);
          const recipients = $$('[data-reminder-recipient]', overlayRoot)
            .filter(function (el) { return el.checked; })
            .map(function (el) { return el.dataset.reminderRecipient; });
          state.relativeBusy = true;
          window.FVCloud.saveRelative({
            id: state.relativeFormId,
            name: name,
            relation: relationEl ? relationEl.value.trim() : '亲人',
            birthday: birthday,
            calendar: calendar,
            isLeap: isLeap,
            reminderOffsets: offsets,
            remindTime: timeEl ? timeEl.value : '09:00',
            recipients: recipients
          }).then(function () {
            showToast(state.relativeFormId ? '亲人信息已更新' : '已添加亲人', 'success');
            state.relativeFormId = null;
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 保存亲人失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.relativeBusy = false;
          });
          return;
        }
        case 'relative-delete': {
          event.preventDefault();
          if (!state.relativeFormId) return;
          if (!window.confirm('删除这位亲人和她的生日提醒？')) return;
          state.relativeBusy = true;
          window.FVCloud.deleteRelative(state.relativeFormId).then(function () {
            showToast('亲人已删除', 'success');
            state.relativeFormId = null;
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 删除亲人失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.relativeBusy = false;
          });
          return;
        }
        case 'edit-relative-rule':
          event.preventDefault();
          openRelativeRuleEditor(actionEl.dataset.relativeId);
          return;
        case 'relative-rule-save': {
          event.preventDefault();
          if (state.relativeBusy || !state.relativeEdit) return;
          const recipients = $$('[data-reminder-recipient]', overlayRoot)
            .filter(function (el) { return el.checked; })
            .map(function (el) { return el.dataset.reminderRecipient; });
          state.relativeBusy = true;
          window.FVCloud.saveRelativeSettings({
            relativeId: state.relativeEdit.relativeId,
            recipients: recipients
          }).then(function () {
            showToast('亲人提醒已保存', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 保存亲人提醒失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.relativeBusy = false;
          });
          return;
        }
        case 'birthday-rule-save': {
          event.preventDefault();
          if (state.reminderBusy || !state.reminderEdit) return;
          const timeEl = $('#reminderTime', overlayRoot);
          const offsets = $$('[data-reminder-offset]', overlayRoot)
            .filter(function (el) { return el.checked; })
            .map(function (el) { return Number(el.dataset.reminderOffset); });
          if (!offsets.length) {
            showToast('至少保留一个提醒时间', 'warn');
            return;
          }
          state.reminderBusy = true;
          window.FVCloud.saveBirthdaySettings({
            memberId: state.reminderEdit.memberId,
            reminders: offsets.map(function (offset) {
              return { offset: offset, time: timeEl ? timeEl.value : '09:00' };
            })
          }).then(function () {
            showToast('提醒设置已保存', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 保存生日提醒失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.reminderBusy = false;
          });
          return;
        }
        case 'push-save-all':
          savePushSettings();
          return;
        case 'push-test': {
          event.preventDefault();
          if (!(window.FVCloud && window.FVCloud.isReady())) {
            showToast('请先登录后再测试微信推送', 'warn');
            return;
          }
          showToast('正在发送测试消息…', 'default');
          window.FVCloud.sendPushTest().then(function () {
            showToast('测试消息已发送，请查看微信', 'success');
          }).catch(function (err) {
            console.error('[家序] 微信推送测试失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'toggle-setting': {
          const key = actionEl.dataset.setting;
          if (!(window.FVCloud && window.FVCloud.isReady() && window.FVCloud.canManageMembers())) {
            showToast('只有家庭管理员可以修改设置', 'warn');
            return;
          }
          const next = !state.familyToggles[key];
          state.familyToggles[key] = next;
          actionEl.classList.toggle('is-on', next);
          actionEl.setAttribute('aria-checked', next ? 'true' : 'false');
          window.FVCloud.saveFamilySettings(state.familyToggles).then(function () {
            showToast(next ? '设置已开启' : '设置已关闭', 'success');
          }).catch(function (err) {
            state.familyToggles[key] = !next;
            actionEl.classList.toggle('is-on', !next);
            actionEl.setAttribute('aria-checked', !next ? 'true' : 'false');
            console.error('[家序] 保存家庭设置失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'invite':
          showToast('登录后可以在「家庭成员」里生成邀请链接', 'warn');
          return;
        case 'invite-member': {
          event.preventDefault();
          const memberId = actionEl.dataset.memberId;
          if (!(window.FVCloud && window.FVCloud.isReady())) {
            showToast('请先登录后再生成邀请', 'warn');
            return;
          }
          showToast('正在生成邀请…', 'default');
          window.FVCloud.createFamilyInvite(memberId, 'member').then(function (invite) {
            const url = new URL(window.location.href);
            url.search = '';
            url.hash = '';
            url.searchParams.set('invite', invite.token);
            openInviteModal(invite, url.toString());
          }).catch(function (err) {
            console.error('[家序] 生成邀请失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'copy-invite-link':
          event.preventDefault();
          copyText(actionEl.dataset.link, '邀请链接已复制');
          return;
        case 'copy-invite-code':
          event.preventDefault();
          copyText(actionEl.dataset.code, '邀请码已复制');
          return;
        case 'add-member': openMemberEditor(null); return;
        case 'create-member-account':
          event.preventDefault();
          openCreateMemberAccount(actionEl.dataset.memberId);
          return;
        case 'create-member-account-save': {
          event.preventDefault();
          if (state.accountCreateBusy || !state.accountCreate) return;
          const phoneEl = $('#newAccountPhone', overlayRoot);
          const passEl = $('#newAccountPassword', overlayRoot);
          const roleEl = $('#newAccountRole', overlayRoot);
          const phone = phoneEl ? phoneEl.value.trim() : '';
          const password = passEl ? passEl.value : '';
          const role = roleEl ? roleEl.value : 'member';
          if (!/^\+?\d{6,15}$/.test(phone.replace(/[\s-]/g, ''))) {
            showToast('请填写正确的手机号', 'warn');
            if (phoneEl) phoneEl.focus();
            return;
          }
          if (password.length < 6) {
            showToast('密码至少需要 6 位', 'warn');
            if (passEl) passEl.focus();
            return;
          }
          state.accountCreateBusy = true;
          window.FVCloud.createMemberAccount({
            memberId: state.accountCreate.memberId,
            phone: phone,
            password: password,
            role: role
          }).then(function () {
            showToast('账号已创建，可以用手机号登录了', 'success');
            state.accountCreate = null;
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 创建成员账号失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.accountCreateBusy = false;
          });
          return;
        }
        case 'manage-role':
          event.preventDefault();
          openRoleEditor(actionEl.dataset.memberId);
          return;
        case 'member-role-save': {
          event.preventDefault();
          if (state.roleBusy || !state.roleEdit) return;
          const checked = $('input[name="memberRole"]:checked', overlayRoot);
          if (!checked) { showToast('请选择角色', 'warn'); return; }
          state.roleBusy = true;
          window.FVCloud.setMemberRole(state.roleEdit.memberId, checked.value).then(function () {
            showToast('成员角色已更新', 'success');
            closeLayer(false);
          }).catch(function (err) {
            console.error('[家序] 设置成员角色失败：', err);
            showToast(cloudError(err), 'error');
          }).finally(function () {
            state.roleBusy = false;
          });
          return;
        }
        case 'edit-member': openMemberEditor(actionEl.dataset.memberId); return;
        case 'birthday-calendar': setBirthdayCalendar(actionEl.dataset.calendar); return;
        case 'open-member': {
          const memberId = actionEl.dataset.memberId;
          closeLayer(false);
          navigate('family');
          if (memberId && window.FVCloud && window.FVCloud.isReady() && window.FVCloud.canManageMembers()) {
            window.setTimeout(function () { openMemberEditor(memberId); }, 80);
          }
          return;
        }
        case 'open-health': {
          const owner = actionEl.dataset.owner;
          closeLayer(false);
          if (owner) state.growthChild = owner;
          navigate('growth');
          window.setTimeout(function () {
            const section = $('.growth-health');
            if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 60);
          return;
        }
        case 'open-reminder-page':
          event.preventDefault();
          closeLayer(false);
          navigate('reminders');
          return;
        case 'member-color': {
          if (!state.memberEdit) return;
          state.memberEdit.color = actionEl.dataset.color;
          state.memberEdit.soft = actionEl.dataset.soft;
          $$('.member-color-dot', overlayRoot).forEach((dot) => {
            dot.classList.toggle('is-active', dot.dataset.color === actionEl.dataset.color);
          });
          const customDot = $('.member-color-custom', overlayRoot);
          if (customDot) customDot.classList.remove('is-active');
          return;
        }
        case 'delete-member': {
          if (!state.memberEdit || !state.memberEdit.id || state.memberBusy) return;
          if (actionEl.dataset.confirm !== '1') {
            actionEl.dataset.confirm = '1';
            actionEl.innerHTML = icon('trash', 13) + '再点一次确认删除';
            return;
          }
          const memberId = state.memberEdit.id;
          state.memberBusy = true;
          actionEl.disabled = true;
          window.FVCloud.deleteMember(memberId).then(function () {
            state.memberBusy = false;
            closeLayer(false);
            showToast('成员已移除', 'success');
          }).catch(function (err) {
            console.error('[家序] 删除成员失败：', err);
            state.memberBusy = false;
            actionEl.disabled = false;
            actionEl.dataset.confirm = '';
            actionEl.innerHTML = icon('trash', 13) + '删除成员';
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'manage-storage': showToast('空间清理建议还在开发中', 'default'); return;
        case 'profile-storage': closeLayer(false); navigate('family'); return;
        case 'demo-link': showToast((actionEl.dataset.context || '这个入口') + '还在开发中', 'warn'); return;
        case 'search-chip': {
          const input = $('#paletteInput');
          if (input) {
            input.value = actionEl.dataset.query || '';
            state.searchQuery = input.value;
            state.searchActive = 0;
            updatePaletteResults();
            input.focus();
          }
          return;
        }
        case 'search-category': {
          state.library = { scope: 'all', query: '', member: 'all', category: actionEl.dataset.categoryId, status: 'all', mode: 'grid' };
          navigate('library');
          return;
        }
        case 'search-all': {
          state.library = { scope: 'all', query: state.searchQuery, member: 'all', category: 'all', status: 'all', mode: state.library.mode };
          navigate('library');
          return;
        }
        case 'family-switch':
          openFamilySwitcher();
          return;
        case 'switch-family': {
          const familyId = actionEl.dataset.familyId;
          if (!familyId) return;
          window.FVCloud.switchFamily(familyId).then(function () {
            closeLayer(false);
            navigate('home');
            showToast('已切换家庭', 'success');
          }).catch(function (err) {
            console.error('[家序] 切换家庭失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'create-family': {
          const input = $('#newFamilyName', overlayRoot);
          const name = input ? input.value.trim() : '';
          if (!name) { showToast('请填写家庭名称', 'warn'); if (input) input.focus(); return; }
          window.FVCloud.createFamily(name, (DATA.currentUser && DATA.currentUser.name) || null).then(function () {
            closeLayer(false);
            navigate('home');
            showToast('已创建并切换到新家庭', 'success');
          }).catch(function (err) {
            console.error('[家序] 创建家庭失败：', err);
            showToast(cloudError(err), 'error');
          });
          return;
        }
        case 'manage-categories':
          showToast('分类自定义还在开发中', 'default');
          return;
        case 'open-note': event.preventDefault(); openNoteEditor(actionEl.dataset.noteId); return;
        case 'new-note': event.preventDefault(); openNoteEditor(null); return;
        case 'note-save': event.preventDefault(); saveNoteFromEditor(); return;
        case 'note-back':
        case 'note-close':
          event.preventDefault();
          closeLayer(false);
          return;
        case 'note-todo': event.preventDefault(); toggleNoteTodo(); return;
        case 'note-cmd': {
          event.preventDefault();
          const editor = $('#neBody', overlayRoot);
          if (!editor) return;
          editor.focus();
          document.execCommand(actionEl.dataset.cmd, false, actionEl.dataset.value || null);
          updateNoteCount();
          return;
        }
        case 'note-color': {
          event.preventDefault();
          const panel = $('#neColorPanel', overlayRoot);
          if (panel) panel.hidden = !panel.hidden;
          return;
        }
        case 'note-color-apply': event.preventDefault(); applyNoteColor(actionEl.dataset.color); return;
        case 'note-table': event.preventDefault(); insertNoteTable(); return;
        case 'note-lightbox-close': event.preventDefault(); closeNoteLightbox(); return;
        case 'note-lightbox-prev': event.preventDefault(); stepNoteLightbox(-1); return;
        case 'note-lightbox-next': event.preventDefault(); stepNoteLightbox(1); return;
        case 'note-lightbox-download': event.preventDefault(); downloadNoteLightbox(); return;
        case 'table-append-row': event.preventDefault(); tableAction('row-append'); return;
        case 'table-append-col': event.preventDefault(); tableAction('col-append'); return;
        case 'table-corner': event.preventDefault(); toggleTableMenu(); return;
        case 'table-row-before': event.preventDefault(); tableAction('row-before'); return;
        case 'table-row-after': event.preventDefault(); tableAction('row-after'); return;
        case 'table-col-before': event.preventDefault(); tableAction('col-before'); return;
        case 'table-col-after': event.preventDefault(); tableAction('col-after'); return;
        case 'table-row-delete': event.preventDefault(); tableAction('row-delete'); return;
        case 'table-col-delete': event.preventDefault(); tableAction('col-delete'); return;
        case 'table-header': event.preventDefault(); tableAction('header'); return;
        case 'table-delete': event.preventDefault(); tableAction('delete'); return;
        case 'note-image': {
          event.preventDefault();
          const input = $('#neImageInput', overlayRoot);
          if (input) input.click();
          return;
        }
        case 'note-star': {
          event.preventDefault();
          editorDraft.important = !editorDraft.important;
          const starBtn = $('#neStar', overlayRoot);
          if (starBtn) {
            starBtn.textContent = editorDraft.important ? '★ 重要' : '☆ 重要';
            starBtn.classList.toggle('is-on', editorDraft.important);
          }
          return;
        }
        case 'note-pin': {
          event.preventDefault();
          editorDraft.pinned = !editorDraft.pinned;
          const pinBtn = $('#nePin', overlayRoot);
          if (pinBtn) {
            pinBtn.textContent = editorDraft.pinned ? '已置顶' : '置顶';
            pinBtn.classList.toggle('is-on', editorDraft.pinned);
          }
          return;
        }
        case 'note-delete': {
          event.preventDefault();
          if (!editorDraft.id || editorDraft.deleteArmed) {
            deleteNoteById(editorDraft.id);
            return;
          }
          editorDraft.deleteArmed = true;
          actionEl.textContent = '再点一次删除';
          return;
        }
        case 'note-filter':
          event.preventDefault();
          state.notes.filter = actionEl.dataset.filter;
          state.notes.limit = 20;
          render();
          return;
        case 'notes-more':
          event.preventDefault();
          state.notes.limit = Math.max(20, Number(state.notes.limit) || 20) + 20;
          render();
          return;
        case 'device-tap': event.preventDefault(); deviceTap(actionEl.dataset.deviceId); return;
        default:
          return;
      }
    }

    const viewEl = event.target.closest('[data-view]');
    if (viewEl) {
      event.preventDefault();
      const isPrimary = viewEl.matches('.nav-item, .bottom-nav-item');
      if (isPrimary && viewEl.dataset.view === 'library') {
        state.library = { scope: 'all', query: '', member: 'all', category: 'all', status: 'all', mode: state.library.mode };
      }
      navigate(viewEl.dataset.view);
    }
  }

  function handleChange(event) {
    const target = event.target;
    if (target.id === 'neRepeat') {
      const term = $('#neTermField', overlayRoot);
      if (term) term.hidden = target.value === 'none';
      return;
    }
    if (target.id === 'growthFileInput') {
      const files = target.files;
      const owner = target.dataset.owner || state.growthChild;
      ingestGrowthPhotos(files, owner);
      target.value = '';
      return;
    }
    if (target.id === 'ocrFile') {
      const files = Array.from(target.files || []);
      if (files.length) {
        addOcrFiles(files);
        runOcr();
      }
      target.value = '';
      return;
    }
    if (target.matches('[data-filter]')) {
      const key = target.dataset.filter;
      state.library[key] = target.value;
      state.library.limit = 24;
      updateLibraryResults();
      return;
    }
    if (target.id === 'vaultFile' || target.id === 'plainFile') {
      addFilesToState(Array.from(target.files || []));
      target.value = '';
      return;
    }
    if (target.id === 'neImageInput') {
      const file = target.files && target.files[0];
      if (file) insertNoteImage(file);
      target.value = '';
      return;
    }
  }

  function handleInput(event) {
    const target = event.target;
    if (target.id === 'librarySearch') {
      state.library.query = target.value;
      state.library.limit = 24;
      updateLibraryResults();
      return;
    }
    if (target.id === 'paletteInput') {
      state.searchQuery = target.value;
      state.searchActive = 0;
      updatePaletteResults();
      return;
    }
    if (target.id === 'neCustomColor') {
      const editor = $('#neBody', overlayRoot);
      if (editor) {
        editor.focus();
        document.execCommand('foreColor', false, target.value);
        updateNoteCount();
      }
      return;
    }
    if (target.id === 'memberCustomColor') {
      if (!state.memberEdit) return;
      state.memberEdit.color = target.value;
      state.memberEdit.soft = softenColor(target.value, 0.86);
      $$('.member-color-dot', overlayRoot).forEach((dot) => dot.classList.remove('is-active'));
      const custom = target.closest('.member-color-custom');
      if (custom) custom.classList.add('is-active');
      return;
    }
    if (target.id === 'noteSearch') {
      state.notes.query = target.value;
      state.notes.limit = 20;
      const host = viewRoot.querySelector('.note-list, .note-empty');
      const list = filteredNotes();
      const visible = list.slice(0, 20);
      if (host) {
        const wrapper = document.createElement('div');
        wrapper.innerHTML = list.length
          ? '<div class="note-list">' + visible.map(noteRowHTML).join('') + '</div>'
          : '<div class="note-empty"><span>' + icon('note', 22) + '</span><strong>没有匹配的笔记</strong><small>换个词试试，或者清空搜索。</small></div>';
        const fresh = wrapper.firstElementChild;
        host.replaceWith(fresh);
        window.hydrateIcons(fresh);
      }
    }
  }

  function handleSubmit(event) {
    if (event.target.id === 'heroSearchForm') {
      event.preventDefault();
      const input = $('#heroSearchInput');
      openSearch(input ? input.value : '');
      return;
    }
    if (event.target.id === 'addForm') {
      event.preventDefault();
      handleAddSubmit(event.target);
    }
    if (event.target.id === 'memberForm') {
      event.preventDefault();
      handleMemberSubmit(event.target);
      return;
    }
    if (event.target.id === 'editAssetForm') {
      event.preventDefault();
      handleEditAssetSubmit(event.target);
    }
  }

  function handleKeydown(event) {
    const noteLightbox = $('#neLightbox', overlayRoot);
    if (noteLightbox && !noteLightbox.hidden) {
      if (event.key === 'Escape') { event.preventDefault(); closeNoteLightbox(); return; }
      if (event.key === 'ArrowLeft') { event.preventDefault(); stepNoteLightbox(-1); return; }
      if (event.key === 'ArrowRight') { event.preventDefault(); stepNoteLightbox(1); return; }
    }
    const paletteOpen = !!$('.palette-layer', overlayRoot);
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openSearch();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'i') {
      event.preventDefault();
      openIndex();
      return;
    }
    if (event.key === 'Escape') {
      if (overlayRoot.innerHTML) {
        event.preventDefault();
        closeLayer();
      }
      return;
    }
    if (paletteOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      movePaletteSelection(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (paletteOpen && event.key === 'Enter' && document.activeElement && document.activeElement.id === 'paletteInput') {
      const results = $$('.palette-result', overlayRoot);
      if (results.length) {
        event.preventDefault();
        const active = results[state.searchActive] || results[0];
        if (active) active.click();
      }
    }
  }

  function handleKeyboardActivation(event) {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[role="button"][data-action]')) {
      event.preventDefault();
      event.target.click();
    }
  }

  /* ---------- Cloud sync hook ---------- */

  // assets/cloud.js 登录成功后调用，把云端数据换成 UI 使用的结构并重绘。
  window.FVSetData = function (patch) {
    if (!patch) return;
    if (patch.assets) { assets = patch.assets; DATA.assets = assets; }
    if (patch.members) { members = patch.members; DATA.members = members; }
    if (patch.categories) { categories = patch.categories; DATA.categories = categories; }
    if (patch.notes) { notes = patch.notes; DATA.notes = notes; }
    if (patch.growthRecords) { growthRecords = patch.growthRecords; DATA.growthRecords = growthRecords; }
    if (patch.healthEvents) { healthEvents = patch.healthEvents; DATA.healthEvents = healthEvents; }
    if (patch.healthDismissals) { healthDismissals = patch.healthDismissals; DATA.healthDismissals = healthDismissals; }
    if (patch.growthMoments) { growthMoments = patch.growthMoments; DATA.growthMoments = growthMoments; }
    if (patch.growthLikes) { growthLikes = patch.growthLikes; DATA.growthLikes = growthLikes; }
    if (patch.growthComments) { growthComments = patch.growthComments; DATA.growthComments = growthComments; }
    if (patch.medicalRecords) { medicalRecords = patch.medicalRecords; DATA.medicalRecords = medicalRecords; }
    if (patch.birthdayRecipients) { birthdayRecipients = patch.birthdayRecipients; DATA.birthdayRecipients = birthdayRecipients; }
    if (patch.relatives) { relatives = patch.relatives; DATA.relatives = relatives; }
    if (patch.familySettings) {
      DATA.familySettings = patch.familySettings;
      state.familyToggles = {
        memberAdd: patch.familySettings.memberAdd !== false,
        privateLinks: patch.familySettings.privateLinks !== false,
        expiryReminder: patch.familySettings.expiryReminder !== false,
        deviceVerify: patch.familySettings.deviceVerify === true
      };
    }
    if (patch.members || patch.categories) {
      state.library.member = 'all';
      state.library.category = 'all';
      state.library.query = '';
    }
    if (patch.currentUser) DATA.currentUser = patch.currentUser;
    if (patch.family) DATA.family = patch.family;
    if (patch.storage) DATA.storage = patch.storage;
    render();
    if (START_ACTION === 'add' && !startActionDone) {
      startActionDone = true;
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('go');
        url.searchParams.delete('mode');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      } catch (err) { /* noop */ }
      navigate('library');
      openAdd(START_MODE === 'file' || START_MODE === 'vault' ? START_MODE : 'link');
    }
    if (window.FVCloud && typeof window.FVCloud.consumeInviteNotice === 'function') {
      const notice = window.FVCloud.consumeInviteNotice();
      if (notice && notice.type === 'welcome') {
        const memberName = notice.data && notice.data.member_name;
        const familyName = notice.data && notice.data.family_name;
        showToast(
          memberName
            ? '已加入「' + familyName + '」，你是「' + memberName + '」'
            : '已加入「' + familyName + '」',
          'success'
        );
      } else if (notice && notice.type === 'error') {
        showToast(notice.message, 'warn');
      }
    }
  };

  window.FVGetState = function () {
    return {
      familyId: DATA.currentUser && DATA.currentUser.familyId,
      memberId: DATA.currentUser && DATA.currentUser.memberId
    };
  };

  /* ---------- 资料标题悬停显示全名 ---------- */

  var assetTitleTip = null;
  var assetTitleTipTarget = null;

  function hideAssetTitleTip() {
    assetTitleTipTarget = null;
    if (assetTitleTip) assetTitleTip.classList.remove('is-visible');
  }

  function showAssetTitleTip(titleEl) {
    var text = (titleEl.textContent || '').trim();
    if (!text) return;
    // 只有被截断的标题才需要提示。
    var truncated = titleEl.scrollHeight > titleEl.clientHeight + 1 ||
      titleEl.scrollWidth > titleEl.clientWidth + 1;
    if (!truncated) { hideAssetTitleTip(); return; }
    if (!assetTitleTip || !document.body.contains(assetTitleTip)) {
      assetTitleTip = document.createElement('div');
      assetTitleTip.className = 'asset-title-tip';
      assetTitleTip.setAttribute('role', 'tooltip');
      document.body.appendChild(assetTitleTip);
    }
    assetTitleTipTarget = titleEl;
    assetTitleTip.textContent = text;
    assetTitleTip.classList.add('is-visible');
    var rect = titleEl.getBoundingClientRect();
    var tipRect = assetTitleTip.getBoundingClientRect();
    var gap = 8;
    var left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(10, Math.min(left, window.innerWidth - tipRect.width - 10));
    var top = rect.top - tipRect.height - gap;
    if (top < 10) top = rect.bottom + gap;
    assetTitleTip.style.left = Math.round(left) + 'px';
    assetTitleTip.style.top = Math.round(top) + 'px';
  }

  document.addEventListener('mouseover', function (event) {
    var target = event.target;
    var titleEl = target && target.closest ? target.closest('.asset-title, .asset-row-title') : null;
    if (titleEl) {
      if (titleEl !== assetTitleTipTarget) showAssetTitleTip(titleEl);
      return;
    }
    hideAssetTitleTip();
  });

  document.addEventListener('mouseout', function (event) {
    var target = event.target;
    var titleEl = target && target.closest ? target.closest('.asset-title, .asset-row-title') : null;
    if (!titleEl) return;
    var related = event.relatedTarget;
    if (related && titleEl.contains(related)) return;
    hideAssetTitleTip();
  });

  document.addEventListener('scroll', hideAssetTitleTip, true);
  window.addEventListener('resize', hideAssetTitleTip);

  /* ---------- Boot ---------- */

  document.addEventListener('click', handleClick);
  document.addEventListener('change', handleChange);
  document.addEventListener('input', handleInput);
  document.addEventListener('submit', handleSubmit);
  document.addEventListener('keydown', handleKeydown);
  document.addEventListener('keydown', handleKeyboardActivation);

  /* ---------- 成长照片 · 拖拽 / 灯箱快捷键 ---------- */

  document.addEventListener('dragover', (event) => {
    const zone = event.target.closest ? event.target.closest('.photo-wall') : null;
    if (!zone) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    zone.classList.add('is-drop');
  });

  document.addEventListener('dragleave', (event) => {
    const zone = event.target.closest ? event.target.closest('.photo-wall') : null;
    if (!zone) return;
    if (!zone.contains(event.relatedTarget)) zone.classList.remove('is-drop');
  });

  document.addEventListener('drop', (event) => {
    const zone = event.target.closest ? event.target.closest('.photo-wall') : null;
    if (!zone) return;
    event.preventDefault();
    zone.classList.remove('is-drop');
    const trigger = zone.querySelector('[data-action="growth-upload"]');
    const owner = trigger && trigger.dataset.owner ? trigger.dataset.owner : state.growthChild;
    if (event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length) {
      ingestGrowthPhotos(event.dataTransfer.files, owner);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (!state.lightbox) return;
    if (event.key === 'Escape') { closeLightbox(); return; }
    if (event.key === ' ' || event.code === 'Space') {
      event.preventDefault();
      toggleLightboxPlayback();
      return;
    }
    if (event.key === 'ArrowLeft') { stepLightbox(-1); return; }
    if (event.key === 'ArrowRight') { stepLightbox(1); }
  });

  /* ---------- 成长照片 · 启动加载 ---------- */

  LocalPhotos.all().then((list) => {
    state.localPhotos = list.sort((a, b) => String(b.takenAt || '').localeCompare(String(a.takenAt || '')));
    if (state.localPhotos.length) render();
  }).catch((err) => {
    console.warn('[growth] 本地图库不可用', err);
  });

  render();
  window.hydrateIcons();
})();
