/* =========================================================
   家序 · 家庭资料档案馆
   Interactive prototype — vanilla JS
   ========================================================= */
(function () {
  'use strict';

  const DATA = window.FV_DATA;
  // let：登录后由 assets/cloud.js 通过 window.FVSetData 替换为云端数据。
  let assets = DATA.assets;
  let members = DATA.members;
  let categories = DATA.categories;
  let notes = DATA.notes || [];
  const devices = DATA.devices || [];
  const icon = window.icon;
  const VIEWS = ['home', 'library', 'growth', 'notes', 'devices', 'family', 'mine'];
  const PAGE_NAMES = { home: '总览', library: '资料库', growth: '成长时光', notes: '记事本', devices: '家庭设备', family: '家庭成员', mine: '我的' };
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
      scope: 'all', query: '', member: 'all', category: 'all', status: 'all', mode: 'grid'
    },
    growthChild: 'manman',
    addMode: 'link',
    addPreset: {},
    addFile: null,
    addBusy: false,
    index: {
      scope: 'all', links: true, codes: true, expiry: true, generated: false, working: false
    },
    searchQuery: '',
    searchActive: 0,
    notes: {
      filter: 'all',
      query: ''
    },
    deviceLog: [],
    localPhotos: [],
    lightbox: null,
    memberEdit: null,
    memberBusy: false,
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

  function memberOptions(selected) {
    return members.map((m) =>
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
    updateNavigation();
    let html = '';
    if (state.view === 'library') html = renderLibrary();
    else if (state.view === 'growth') html = renderGrowth();
    else if (state.view === 'notes') html = renderNotes();
    else if (state.view === 'devices') html = renderDevices();
    else if (state.view === 'family') html = renderFamily();
    else if (state.view === 'mine') html = renderMine();
    else html = renderHome();
    viewRoot.innerHTML = '<div class="view-enter">' + html + '</div>';
    window.hydrateIcons(viewRoot);
  }

  function navigate(view) {
    if (!VIEWS.includes(view)) return;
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
    // 云端数据没有演示里的固定 id 时，用最近归档兜底。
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
    } else {
      growthFeature = '<section class="section">' +
        '<div class="growth-feature">' +
          '<div class="growth-feature-copy">' +
            '<div class="growth-feature-kicker">' + icon('sprout', 13) + ' GROWTH MOMENTS</div>' +
            '<h3>小满的成长册，<br>已经写到第 5 年。</h3>' +
            '<p>第一次自己读完绘本，第一次登台，第一次松开手。照片和视频都在网盘里，这里负责把时刻串起来。</p>' +
            '<div class="growth-feature-meta"><span>' + icon('image', 12) + ' 612 张照片</span><span>' + icon('video', 12) + ' 24 段视频</span><span>' + icon('sprout', 12) + ' 86 个里程碑</span></div>' +
            '<div class="growth-feature-actions">' +
              '<button class="btn btn-primary" type="button" data-view="growth">翻开成长册</button>' +
              '<button class="text-link" type="button" data-action="add-growth" data-owner="manman">' + icon('plus', 13) + ' 记一个片刻</button>' +
            '</div>' +
          '</div>' +
          '<div class="collage" aria-hidden="true">' +
            '<span class="collage-sticker">' + icon('star', 11) + ' 小满 · 5 岁</span>' +
            '<div class="collage-photo c1"><img src="' + DATA.images.girl + '" alt="" loading="lazy" onerror="this.remove()"></div>' +
            '<div class="collage-photo c2"><img src="' + DATA.images.paint + '" alt="" loading="lazy" onerror="this.remove()"></div>' +
            '<div class="collage-photo c3"><img src="' + DATA.images.birthday + '" alt="" loading="lazy" onerror="this.remove()"></div>' +
          '</div>' +
        '</div>' +
      '</section>';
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
            '</div><div class="rail-family-meta"><strong>' + esc(familyName) + '</strong>' + members.length + ' 位成员共同维护</div>' +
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
      media = '<div class="asset-doc-preview">' +
        '<div class="doc-paper-head"><span>JIAXU / ARCHIVE</span><span>' + esc(asset.format || 'FILE') + '</span></div>' +
        '<span class="doc-glyph-watermark">' + esc(cat.glyph) + '</span>' +
        '<div class="doc-lines"><i></i><i></i><i></i></div>' +
        '<span class="doc-seal">' + esc(cat.short.charAt(0)) + '</span>' +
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
    return assets.filter((asset) => {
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
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  function renderLibrary() {
    const l = state.library;
    const allCount = assets.length;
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
                  members.map((m) => '<option value="' + esc(m.id) + '"' + (l.member === m.id ? ' selected' : '') + '>' + esc(m.name) + ' · ' + esc(m.relation) + '</option>').join('') +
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
    const chips = activeFilterChipsHTML();
    const body = results.length
      ? (l.mode === 'list'
        ? '<div class="library-list">' + results.map(assetRowHTML).join('') + '</div>'
        : '<div class="library-grid">' + results.map((a, i) => assetCardHTML(a, i)).join('') + '</div>')
      : '<div class="empty-state">' +
          '<span class="empty-icon">' + icon('search', 23) + '</span>' +
          '<h3>没有找到符合条件的资料</h3>' +
          '<p>试试更换成员、分类或关键字。也可以直接添加一份新资料。</p>' +
          '<div style="display:flex;gap:7px;margin-top:14px"><button class="btn btn-sm btn-outline" type="button" data-action="reset-filters">清除筛选</button><button class="btn btn-sm btn-primary" type="button" data-action="open-add">添加资料</button></div>' +
        '</div>';

    return '<div class="library-summary">' +
      '<div class="library-summary-copy"><span>共找到 <strong>' + results.length + '</strong> 份资料</span>' +
        (chips ? '<span class="active-filters">' + chips + '</span>' : '') +
      '</div>' +
      '<span class="library-sort">' + icon('sort-desc', 12) + ' 按最近归档</span>' +
    '</div>' + body +
      (results.length ? '<div class="library-more-hint">' + icon('check-circle', 12) + ' 已显示全部 ' + results.length + ' 份资料 · 网盘文件不占用本地空间</div>' : '');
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
          milestones: g.milestones, member: member, demo: true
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
      return {
        memberId: m.id,
        name: m.name,
        age: ageInfo ? ageInfo.text : (m.birthday ? '' : '未设置生日'),
        ageNumber: ageInfo ? ageInfo.years : null,
        hero: latestPhoto ? latestPhoto.thumb : null,
        cover: latestPhoto ? latestPhoto.thumb : null,
        intro: owned.length
          ? '这里收录了 ' + owned.length + ' 份和' + m.name + '有关的成长资料。'
          : '还没有成长资料。上传照片、视频，或把资料归到「教育成长」后，会自动出现在这里。',
        stats: {
          records: owned.length,
          photos: owned.filter((a) => a.type === 'photo').length,
          videos: owned.filter((a) => a.type === 'video').length,
          height: '—',
          weight: '—'
        },
        milestones: sorted.map((a) => ({
          id: a.id,
          date: a.eventDate || a.createdAt,
          tag: categoryFor(a.categoryId).short,
          title: a.title,
          text: a.description || '已归档到家庭资料库。',
          images: a.thumb ? [a.thumb] : [],
          previewHint: a.type === 'photo' && !a.thumb
            ? (a.encrypted ? '加密图片，下载后可查看' : a.baidu ? '图片在网盘，可打开资料查看' : '图片预览不可用，可下载原图')
            : '',
          media: (a.baidu && a.baidu.files) || 1,
          assetId: a.id
        })),
        member: m,
        demo: false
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

    const milestones = child.milestones.map((item) => {
      const dateParts = String(item.date || '').split('-');
      const month = dateParts[1] ? Number(dateParts[1]) + '月' : '';
      const day = dateParts[2] || '';
      const mobileDate = formatDate(item.date);
      const hasImages = item.images && item.images.length;
      const images = hasImages
        ? item.images.map((src) => '<img src="' + esc(src) + '" alt="" loading="lazy" onerror="this.remove()">').join('')
        : '<span class="milestone-placeholder" style="--a:' + member.soft + ';--c:' + member.color + '">' + icon('image', 20) + (item.previewHint ? '<small>' + esc(item.previewHint) + '</small>' : '') + '</span>';
      const foot = item.assetId
        ? '<button class="text-link" type="button" data-action="open-asset" data-asset-id="' + esc(item.assetId) + '">查看资料 ' + icon('arrow-up-right', 12) + '</button>'
        : '<button class="text-link" type="button" data-action="demo-link" data-context="成长网盘相册">查看网盘相册 ' + icon('arrow-up-right', 12) + '</button>';
      return '<article class="milestone">' +
        '<div class="milestone-dot"></div>' +
        '<div class="milestone-date"><strong>' + esc(month) + '</strong><small>' + esc(day) + ' · ' + esc(dateParts[0] || '') + '</small></div>' +
        '<div class="milestone-card">' +
          '<div class="milestone-images ' + (item.images && item.images.length === 1 ? 'one' : '') + '">' + images +
            (item.media ? '<span class="image-count">' + icon('image', 10) + ' ' + item.media + ' 张 / 段</span>' : '') +
          '</div>' +
          '<div class="milestone-body">' +
            '<div class="milestone-top"><span class="pill pill-accent">' + esc(item.tag) + '</span><span class="milestone-date-mobile">' + esc(mobileDate) + '</span></div>' +
            '<h3 class="milestone-title">' + esc(item.title) + '</h3>' +
            '<p class="milestone-text">' + esc(item.text) + '</p>' +
            '<div class="milestone-foot">' + foot + '<span style="color:var(--faint);font-size:8px">' + esc(child.name) + ' · 成长记录</span></div>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    const timeline = child.milestones.length
      ? milestones
      : '<div class="milestone-empty">' +
          '<strong>还没有成长记录</strong>' +
          '<p>添加照片、视频，或选择「教育成长」分类的资料，就会按时间出现在这里。</p>' +
          (canManage ? '<button class="btn btn-primary" type="button" data-action="add-growth" data-owner="' + esc(child.memberId) + '">' + icon('plus', 15) + '添加第一份成长记录</button>' : '') +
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
          ? '<div class="photo-grid">' + wallPhotos.map((p, i) =>
              '<figure class="photo-tile" data-action="growth-photo-open" data-photo-id="' + esc(p.id) + '" data-index="' + i + '" tabindex="0" role="button" aria-label="查看 ' + esc(p.name) + '">' +
                '<img src="' + esc(photoSrc(p)) + '" alt="' + esc(p.name) + '" loading="lazy">' +
                '<button class="photo-del" type="button" data-action="growth-photo-del" data-photo-id="' + esc(p.id) + '" aria-label="删除这张">' + icon('close', 12) + '</button>' +
                '<figcaption><span>' + esc(formatDate(String(p.takenAt || '').slice(0, 10))) + (cloudReady && p.localOnly ? ' · 本地' : '') + '</span></figcaption>' +
              '</figure>').join('') +
              '<button class="photo-add-tile" type="button" data-action="growth-upload" data-owner="' + esc(child.memberId) + '">' + icon('plus', 20) + '<span>继续添加</span></button>' +
            '</div>'
          : '<div class="photo-drop" data-action="growth-upload" data-owner="' + esc(child.memberId) + '">' +
              '<span class="photo-drop-icon">' + icon('image', 26) + '</span>' +
              '<strong>还没有照片</strong>' +
              '<small>点击这里选择照片，或直接拖进这一段 · 支持 JPG / PNG / WebP</small>' +
            '</div>') +
      '</section>';

    const heightText = child.stats.height && child.stats.height !== '—' ? esc(child.stats.height) + '<small>cm</small>' : '—';
    const weightText = child.stats.weight && child.stats.weight !== '—' ? esc(child.stats.weight) + '<small>kg</small>' : '—';
    const heightWidth = child.stats.height === '—' ? '0%' : (child.demo ? (child.memberId === 'manman' ? '88%' : '62%') : Math.min(100, Math.max(8, parseFloat(child.stats.height) || 0)) + '%');
    const weightWidth = child.stats.weight === '—' ? '0%' : (child.demo ? (child.memberId === 'manman' ? '76%' : '53%') : Math.min(100, Math.max(8, (parseFloat(child.stats.weight) || 0) * 4)) + '%');
    const measureNote = child.demo
      ? '下次体检建议在 2027 年 3 月。生长曲线记录在「' + child.name + '身高体重记录」中。'
      : (member.birthday ? '生日：' + memberBirthdayText(member) + '。身高体重可以随资料一起归档。' : '在成员编辑里补充生日后，这里会显示年龄。');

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

    return '' +
      '<div class="page-head">' +
        '<div class="page-title-block">' +
          '<div class="page-eyebrow">GROWTH · KEPT WITH CARE</div>' +
          '<h1 class="page-title">成长时光 <em>/</em> 把长大慢慢收藏</h1>' +
          '<p class="page-sub">以时间线串起照片、视频和第一次。原片在网盘或家庭私有空间，这里保存故事与索引。</p>' +
        '</div>' +
        '<div class="page-actions">' +
          headerAlbum +
          '<button class="btn btn-primary" type="button" data-action="add-growth" data-owner="' + esc(child.memberId) + '">' + icon('plus', 16) + '添加成长记录</button>' +
        '</div>' +
      '</div>' +
      '<div class="child-switch" aria-label="选择孩子">' + childChips + '</div>' +
      '<section class="growth-hero">' +
        '<div class="growth-hero-copy">' +
          '<div class="growth-kicker">' + icon('sprout', 13) + ' LITTLE MOMENTS, BIG YEARS</div>' +
          '<h1>' + esc(child.name) + '的成长册，<br><em>' + (yearNumber ? '第 ' + yearNumber + ' 年' : '正在长大') + '</em>，还在继续。</h1>' +
          '<p class="growth-intro">' + esc(child.intro) + '</p>' +
          '<div class="growth-stats">' +
            '<div class="growth-stat"><strong>' + child.stats.records + '</strong><span>条成长记录</span></div>' +
            '<div class="growth-stat"><strong>' + photoStat + '</strong><span>张照片</span></div>' +
            '<div class="growth-stat"><strong>' + child.stats.videos + '</strong><span>段视频</span></div>' +
            '<div class="growth-stat"><strong>' + heightText + '</strong><span>最近身高</span></div>' +
          '</div>' +
          '<div class="growth-hero-actions">' +
            '<button class="btn btn-primary" type="button" data-action="add-growth" data-owner="' + esc(child.memberId) + '">' + icon('plus', 15) + '记录这一刻</button>' +
            (wallPhotos.length > 1
              ? '<button class="btn btn-outline" type="button" data-action="growth-slideshow" data-owner="' + esc(child.memberId) + '">' + icon('play', 15) + '播放相册</button>'
              : '') +
            (child.demo
              ? '<button class="btn btn-outline" type="button" data-action="demo-link" data-context="成长网盘相册">' + icon('image', 15) + '查看全部照片</button>'
              : '<button class="btn btn-outline" type="button" data-view="library">' + icon('library', 15) + '查看全部资料</button>') +
          '</div>' +
        '</div>' +
        heroMedia +
      '</section>' +
      photoWall +
      '<div class="growth-layout">' +
        '<div class="growth-main">' +
          '<div class="timeline-head"><div><h2>成长里程碑</h2><p>按时间倒序 · 来自孩子名下的照片、视频与教育成长资料</p></div>' + timelineMore + '</div>' +
          '<div class="timeline">' + timeline + '</div>' +
        '</div>' +
        '<aside class="growth-side" aria-label="成长数据">' +
          '<div class="growth-side-card">' +
            '<div class="growth-side-title"><strong>成长数据</strong><small>' + (member.birthday ? '生日已设置' : '最近测量') + '</small></div>' +
            '<div class="measure-row"><div class="measure-head"><span>身高</span><strong>' + heightText + '</strong></div><div class="measure-track"><span style="width:' + heightWidth + '"></span></div></div>' +
            '<div class="measure-row"><div class="measure-head"><span>体重</span><strong>' + weightText + '</strong></div><div class="measure-track amber"><span style="width:' + weightWidth + '"></span></div></div>' +
            '<div class="measure-note">' + esc(measureNote) + '</div>' +
          '</div>' +
          '<div class="growth-side-card">' +
            '<div class="growth-side-title"><strong>最近视频</strong>' + (child.demo ? '<button class="text-mini" type="button" data-action="demo-link" data-context="成长视频">全部</button>' : '') + '</div>' +
            '<div>' + (videosHTML || '<div class="growth-side-empty">还没有视频资料</div>') + '</div>' +
          '</div>' +
          '<div class="album-card"' + albumStyle + '>' +
            albumImg +
            '<strong>' + esc(child.name) + '的成长资料</strong>' +
            '<small>' + albumCaption + '</small>' +
            albumButton +
          '</div>' +
        '</aside>' +
      '</div>';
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
      return '<article class="member-card" style="--member-color:' + m.color + '">' +
        '<div class="member-card-top">' +
          '<span class="avatar avatar-xl" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>' +
          '<span class="member-card-tools">' +
            '<span class="member-role-badge">' + esc(ROLE[m.role]) + '</span>' +
            (canManage && cloudReady && !m.linkedUserId
              ? '<button class="member-edit-btn" type="button" data-action="invite-member" data-member-id="' + esc(m.id) + '" aria-label="邀请 ' + esc(m.name) + '" title="生成邀请链接">' + icon('link', 12) + '</button>'
              : '') +
            (canManage ? '<button class="member-edit-btn" type="button" data-action="edit-member" data-member-id="' + esc(m.id) + '" aria-label="编辑 ' + esc(m.name) + '">' + icon('edit', 12) + '</button>' : '') +
          '</span>' +
        '</div>' +
        '<div class="member-name">' + esc(m.name) + '</div>' +
        '<div class="member-relation">' + esc(m.relation) + (m.birthday ? ' · ' + esc(memberBirthdayText(m)) : '') + '</div>' +
        '<div class="member-stats"><span class="member-stat"><strong>' + count + '</strong><span>份资料</span></span><span class="member-stat"><strong>' + m.storage + '<span style="font-size:8px"> MB</span></strong><span>存储占用</span></span></div>' +
        '<div class="member-foot"><span><i class="member-status-dot"></i>已加入</span><span>' + esc(m.joined) + '</span></div>' +
      '</article>';
    }).join('');

    const settings = [
      { key: 'memberAdd', icon: 'upload-cloud', title: '成员可添加资料', desc: '家庭成员可上传文件、添加网盘链接' },
      { key: 'privateLinks', icon: 'link', title: '网盘链接仅成员可见', desc: '索引与提取码不公开，不参与搜索引擎收录' },
      { key: 'expiryReminder', icon: 'bell', title: '到期前 30 天提醒', desc: '证件、保单与合同到期时通知管理员' },
      { key: 'deviceVerify', icon: 'shield', title: '新设备登录验证', desc: '陌生设备需邮箱验证码确认后才能访问' }
    ];

    const settingRows = settings.map((s) =>
      '<div class="setting-row">' +
        '<span class="setting-icon">' + icon(s.icon, 15) + '</span>' +
        '<span class="setting-copy"><strong>' + esc(s.title) + '</strong><small>' + esc(s.desc) + '</small></span>' +
        '<button class="toggle ' + (state.familyToggles[s.key] ? 'is-on' : '') + '" type="button" role="switch" aria-checked="' + (state.familyToggles[s.key] ? 'true' : 'false') + '" data-action="toggle-setting" data-setting="' + esc(s.key) + '" aria-label="' + esc(s.title) + '"></button>' +
      '</div>'
    ).join('');

    const maxStorage = members.reduce((max, m) => Math.max(max, Number(m.storage) || 0), 1);
    const storageRows = members.map((m) =>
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
      : [
        { icon: 'eye', text: '林序查看了「结婚证 · 原件扫描」', time: '10 分钟前' },
        { icon: 'plus', text: '周屿新增了「大理亲子旅行 · 2026 夏」', time: '昨天 20:41' },
        { icon: 'bell', text: '小满的疫苗记录将在 33 天后到期', time: '昨天' },
        { icon: 'edit', text: '林序更新了「2026 Q4 项目复盘」', time: '12 月 5 日' }
      ];
    const activities = activitySeed.map((item) =>
      '<div class="activity-row"><span class="activity-icon">' + icon(item.icon, 13) + '</span><span class="activity-copy"><strong>' + esc(item.text) + '</strong><small>家庭空间动态</small></span><span class="activity-time">' + esc(item.time) + '</span></div>'
    ).join('');

    const invitePanel = '<div class="family-panel">' +
      '<div class="family-panel-head"><div class="family-panel-title">' + icon('users', 15) + ' 邀请新成员</div><span class="pill pill-green">' + adminCount + ' 位管理员</span></div>' +
      (cloudReady
        ? '<p class="family-panel-sub">在成员卡片上点「邀请」生成链接；对方打开链接注册或登录后，会自动加入这个家庭并绑定为该成员。邀请 48 小时内有效。</p>' +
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

    const familyHeroPhoto = cloudReady
      ? '<div class="family-hero-photo family-hero-photo--placeholder">' +
          '<div class="family-photo-fallback">' +
            '<div class="avatar-group">' +
              realMembers.slice(0, 4).map((m) => '<span class="avatar" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>').join('') +
            '</div>' +
            '<strong>' + esc(familyName) + '</strong>' +
            '<small>照片和资料只在家庭成员之间流转</small>' +
          '</div>' +
          '<span class="family-photo-note">' + icon('lock', 10) + ' 仅家庭成员可见</span>' +
        '</div>'
      : '<div class="family-hero-photo">' +
          '<img src="' + DATA.images.family + '" alt="一家人的合影" onerror="this.remove()">' +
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
          '<h2>' + realMembers.length + ' 个人，<br>一本共同的<em>家史</em>。</h2>' +
          '<p>从出生证明到第一幅画，从工资流水到项目复盘。资料各归其位，也在需要的时候，被家人稳稳接住。</p>' +
          '<div class="family-hero-bottom">' +
            '<div class="avatar-group">' + realMembers.map((m) => '<span class="avatar" style="--a:' + m.soft + ';--c:' + m.color + '">' + esc(m.initial) + '</span>').join('') + '</div>' +
            '<div class="family-hero-meta"><strong>' + realMembers.length + ' 位成员</strong> · ' + adminCount + ' 位管理员<br>共同维护 ' + assets.length + ' 份资料</div>' +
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
            '<p class="modal-sub">对方打开链接注册或登录后，会自动加入家庭并绑定为「' + esc(name) + '」。</p>' +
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
            '<div class="field field-span-2"><label for="memberName">姓名 <em>*</em></label><input class="input" id="memberName" name="name" type="text" maxlength="40" required value="' + esc(member ? member.name : '') + '" placeholder="例如：周小满" autocomplete="off" /></div>' +
            '<div class="field"><label for="memberRelation">关系</label><select class="select-input" id="memberRelation" name="relation">' + relationOptions + '</select></div>' +
            '<div class="field"><label for="memberInitial">头像字</label><input class="input" id="memberInitial" name="initial" type="text" maxlength="2" value="' + esc(member ? member.initial : '') + '" placeholder="留空取姓名首字" autocomplete="off" /></div>' +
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
    const repeatText = repeat === 'monthly' ? ' · 每月' : repeat === 'yearly' ? ' · 每年' : '';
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

    const body = list.length
      ? '<div class="note-list">' + list.map(noteRowHTML).join('') + '</div>'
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
        '<div class="ne-color-panel" id="neColorPanel" hidden>' + colors +
          '<label class="ne-custom-color"><input type="color" id="neCustomColor" value="#c77a50" /> 自定义</label>' +
        '</div>' +
        '<div class="ne-scroll">' +
          '<input class="ne-title" id="neTitle" type="text" placeholder="标题" autocomplete="off" value="' + esc(note ? note.title : '') + '" />' +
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
                '<option value="monthly"' + (repeat === 'monthly' ? ' selected' : '') + '>每月</option>' +
                '<option value="yearly"' + (repeat === 'yearly' ? ' selected' : '') + '>每年</option>' +
              '</select>' +
            '</label>' +
            '<label class="ne-field" id="neTermField"' + (repeat === 'none' ? ' hidden' : '') + '><span>持续年限</span>' +
              '<input id="neTerm" type="number" min="0" max="100" step="1" inputmode="numeric" value="' + esc(String(termYears)) + '" placeholder="留空表示长期" />' +
            '</label>' +
            '<div class="ne-field ne-field-wide"><span>提醒提前（可多选）</span>' +
              '<div class="ne-offsets">' +
                [[-30, '提前 30 天'], [-7, '提前 1 周'], [-3, '提前 3 天'], [-1, '提前 1 天'], [0, '当天']].map(function (item) {
                  return '<label class="ne-offset"><input type="checkbox" name="neOffset" value="' + item[0] + '"' + (offsets.indexOf(item[0]) >= 0 ? ' checked' : '') + ' /><span>' + item[1] + '</span></label>';
                }).join('') +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<footer class="ne-tools">' +
          '<span class="ne-count" id="neCount">0 字</span>' +
          '<button class="ne-tool' + (note && note.important ? ' is-on' : '') + '" type="button" data-action="note-star" id="neStar">' + (note && note.important ? '★ 重要' : '☆ 重要') + '</button>' +
          '<button class="ne-tool' + (note && note.pinned ? ' is-on' : '') + '" type="button" data-action="note-pin" id="nePin">' + (note && note.pinned ? '已置顶' : '置顶') + '</button>' +
          (note ? '<button class="ne-tool ne-danger" type="button" data-action="note-delete">删除</button>' : '') +
        '</footer>' +
        '<div class="ne-lightbox" id="neLightbox" data-action="note-lightbox-close" hidden>' +
          '<img alt="查看图片" />' +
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

    const bar = $('.ne-formatbar', overlayRoot);
    if (bar) {
      bar.addEventListener('mousedown', function (event) {
        if (event.target.closest('button')) event.preventDefault();
      });
    }
    const panel = $('#neColorPanel', overlayRoot);
    if (panel) {
      panel.addEventListener('mousedown', function (event) {
        if (event.target.closest('button')) event.preventDefault();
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
        openNoteLightbox(img.src, img.alt);
      });
      updateNoteCount();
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
    const remind = remindEl && remindEl.value ? remindEl.value : null;
    const repeatEl = $('#neRepeat', overlayRoot);
    const termEl = $('#neTerm', overlayRoot);
    let repeat = repeatEl && (repeatEl.value === 'monthly' || repeatEl.value === 'yearly') ? repeatEl.value : 'none';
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
    const offsets = $$('input[name="neOffset"]:checked', overlayRoot)
      .map((input) => Number(input.value))
      .filter((n) => Number.isInteger(n) && n <= 0 && n >= -365)
      .sort((a, b) => a - b);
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

  function openNoteLightbox(src, alt) {
    const box = $('#neLightbox', overlayRoot);
    if (!box) return;
    const img = $('img', box);
    if (!img) return;
    img.src = src;
    img.alt = alt || '查看图片';
    box.hidden = false;
  }

  function closeNoteLightbox() {
    const box = $('#neLightbox', overlayRoot);
    if (!box) return;
    box.hidden = true;
    const img = $('img', box);
    if (img) img.removeAttribute('src');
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
      showToast('演示模式：正式版会在 Home Assistant 里打开 ' + device.name + ' 的实时画面', 'default');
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
      showToast(device.name + (wasOn ? ' 已关闭' : ' 已打开') + '（演示）', 'success');
      return;
    }

    showToast('演示模式：已向 ' + device.name + ' 发送「' + device.actionLabel + '」指令', 'success');
  }

  /* ---------- Mine ---------- */

  function renderMine() {
    const user = DATA.currentUser;
    const childCount = members.filter((m) => m.isChild).length;
    // 与 PC 侧栏一致的模块分组：底部导航放总览/资料库/记事本，
    // 「我的」只补充空间模块和工具，避免重复入口。
    const spaceTiles = [
      { view: 'growth', icon: 'sprout', name: '成长时光', sub: childCount ? childCount + ' 个孩子的第一次' : '把第一次串起来' },
      { view: 'devices', icon: 'cpu', name: '家庭设备', sub: devices.length + ' 台 · ' + devices.filter((d) => d.online).length + ' 台在线' },
      { view: 'family', icon: 'users', name: '家庭成员', sub: members.length + ' 位成员与权限' }
    ];
    const toolTiles = [
      { action: 'open-index', icon: 'spark-index', name: '一键索引', sub: '导出成清单' },
      { action: 'reminder-center', icon: 'bell', name: '提醒中心', sub: '笔记、生日与到期' }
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
        ? '<div class="mine-row"><span>' + icon('key', 16) + '登录邮箱</span><span class="mine-value">' + esc(user.email || '已登录') + '</span></div>' +
          '<button class="mine-row mine-row-button" type="button" data-cloud-signout><span>' + icon('logout', 16) + '退出登录</span><span class="mine-value">切换账号</span></button>'
        : '<button class="mine-row mine-row-button" type="button" data-cloud-openauth><span>' + icon('key', 16) + '登录 / 注册</span><span class="mine-value">同步到云端</span></button>' +
          '<div class="mine-row"><span>' + icon('cloud', 16) + '数据状态</span><span class="mine-value">当前为演示数据</span></div>') +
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
      const repeatText = note.repeat === 'monthly' ? ' · 每月' : note.repeat === 'yearly' ? ' · 每年' : '';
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

    items.sort((a, b) => a.when - b.when);
    return items;
  }

  function openReminderCenter() {
    const items = reminderCenterItems();
    const rows = items.map((item) => {
      let attrs = '';
      if (item.action === 'open-note') attrs = ' data-note-id="' + esc(item.id) + '"';
      else if (item.action === 'open-member') attrs = ' data-member-id="' + esc(item.id) + '"';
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
            '<p class="modal-sub">笔记、家人生日和资料到期都会汇总到这里；生日和到期提醒不需要单独设置。</p>' +
          '</header>' +
          '<div class="modal-body">' +
            '<div class="push-card">' +
              '<div class="push-copy"><strong>微信提醒推送</strong><small>绑定 Server酱后按人私发：笔记只发给创建者，生日和到期提醒发给所有绑定成员。</small></div>' +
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
            '<button class="btn btn-primary" type="button" data-action="close-layer">关闭</button>' +
          '</footer>' +
        '</section>' +
      '</div>',
      true
    );
  }

  function pushSettingsHTML(bindings) {
    const byMember = {};
    (bindings || []).forEach(function (binding) {
      byMember[binding.member_id] = binding;
    });
    const rows = members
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
          '<p class="modal-sub">给每位家人配置 Server酱 SendKey。笔记只发给创建者；生日和到期提醒发给所有已开启的成员。</p>' +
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
      closeLayer(false);
      showToast('推送配置已保存', 'success');
    }).catch(function (err) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '保存全部';
      }
      showToast(cloudError(err), 'error');
    });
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
          '<button class="profile-menu-item" type="button" data-action="demo-link" data-context="账户设置">' + icon('settings', 15) + '账户设置</button>' +
          (window.FVCloud && window.FVCloud.isReady()
            ? '<button class="profile-menu-item is-danger" type="button" data-cloud-signout>' + icon('logout', 15) + '退出登录</button>'
            : '<button class="profile-menu-item" type="button" data-cloud-openauth>' + icon('key', 15) + '登录 / 注册</button>') +
        '</div>' +
      '</section>',
      false
    );
  }

  /* ---------- Add modal ---------- */

  function openAdd(mode, preset) {
    state.addMode = mode || 'link';
    state.addPreset = preset || {};
    state.addFile = null;
    state.addBusy = false;
    showAddModal();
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
        '<div class="field field-span-2"><label for="addTitle">资料名称 <em>*</em></label><input class="input" id="addTitle" name="title" type="text" required placeholder="例如：房屋不动产权证" autocomplete="off" /></div>' +
        '<div class="field"><label for="addCategory">分类</label><select class="select-input" id="addCategory" name="categoryId">' + categoryOptions(presetCat) + '</select></div>' +
        '<div class="field"><label for="addOwner">归属人</label><select class="select-input" id="addOwner" name="ownerId">' + memberOptions(presetOwner) + '</select></div>' +
        '<div class="field"><label for="addSpace">空间</label><select class="select-input" id="addSpace" name="space"><option value="life"' + (presetSpace === 'life' ? ' selected' : '') + '>生活</option><option value="work"' + (presetSpace === 'work' ? ' selected' : '') + '>工作</option></select></div>' +
        '<div class="field"><label for="addExpiry">有效期至</label><input class="input" id="addExpiry" name="expiry" type="date" /><span class="field-hint">留空表示长期有效</span></div>' +
        '<div class="field field-span-2"><label for="addTags">标签</label><input class="input" id="addTags" name="tags" type="text" placeholder="用中文逗号分隔，例如：疫苗，接种，儿童保健" autocomplete="off" /></div>' +
        '<div class="field field-span-2"><label for="addDesc">备注</label><textarea class="textarea" id="addDesc" name="description" placeholder="写给未来的自己：原件放在哪里？什么时候会用到？"></textarea></div>' +
      '</div>';

    let modeFields = '';
    if (isVault) {
      modeFields =
        '<div class="form-grid" style="margin-top:13px">' +
          '<div class="field field-span-2" style="gap:0">' +
            '<label class="dropzone" id="dropzone" for="vaultFile">' +
              '<input id="vaultFile" name="file" type="file" />' +
              '<span class="dropzone-icon">' + icon('upload-cloud', 19) + '</span>' +
              '<strong>把文件拖到这里，或点击选择</strong>' +
              '<span>支持 PDF、Office、图片、视频与压缩包 · <em>单个文件上限 100 MB</em></span>' +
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
              '<input id="plainFile" name="file" type="file" />' +
              '<span class="dropzone-icon">' + icon('upload-cloud', 19) + '</span>' +
              '<strong>把文件拖到这里，或点击选择</strong>' +
              '<span>支持 PDF、Office、图片、视频与压缩包 · <em>单个文件上限 100 MB</em></span>' +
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
          '<div class="field field-span-2"><label for="baiduUrl">百度网盘链接 <em>*</em></label><div class="input-icon-wrap">' + icon('link', 14) + '<input class="input" id="baiduUrl" name="url" type="url" required placeholder="https://pan.baidu.com/s/…" autocomplete="off" /></div></div>' +
          '<div class="field"><label for="baiduCode">提取码</label><input class="input" id="baiduCode" name="code" type="text" maxlength="8" placeholder="例如：m7x2" autocomplete="off" /></div>' +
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
            '<div class="form-section-title">' + icon(sectionIcon, 13) + sectionTitle + '</div>' +
            (isVault ? commonFields + modeFields : modeFields + commonFields) +
          '</div>' +
          '<footer class="modal-foot"><span class="foot-note">' + icon('shield', 11) + ' 仅 ' + esc((DATA.family && DATA.family.name) || '家庭空间') + ' 成员可访问</span><button class="btn btn-ghost" type="button" data-action="close-layer">取消</button><button class="btn btn-primary" type="submit">' + icon(submitIcon, 14) + submitLabel + '</button></footer>' +
        '</form>' +
      '</section>' +
    '</div>';
  }

  function fileHostHTML() {
    if (!state.addFile) return '';
    return '<div class="file-selected"><span class="file-selected-icon">' + icon('file', 14) + '</span><span class="file-selected-copy"><strong>' + esc(state.addFile.name) + '</strong><small>' + formatBytes(state.addFile.size) + ' · ' + (state.addMode === 'vault' ? '待加密' : '待上传') + '</small></span><button type="button" data-action="remove-file" aria-label="移除文件">' + icon('close', 12) + '</button></div>';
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
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) {
        state.addFile = file;
        const host = $('#fileHost');
        if (host) host.innerHTML = fileHostHTML();
      }
    });
  }

  function updateFileHost() {
    const host = $('#fileHost');
    if (host) host.innerHTML = fileHostHTML();
    ['vaultFile', 'plainFile'].forEach(function (id) {
      const input = $('#' + id);
      if (input && !state.addFile) input.value = '';
    });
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

    if (!title) {
      showToast('先给这份资料取一个名字吧', 'warn');
      $('#addTitle', overlayRoot) && $('#addTitle', overlayRoot).focus();
      return;
    }

    if (state.addMode === 'vault') {
      const file = state.addFile;
      const pass = String(fd.get('passphrase') || '');
      const pass2 = String(fd.get('passphrase2') || '');
      if (!file) { showToast('请选择一个要加密的文件', 'warn'); return; }
      if (file.size > 100 * 1024 * 1024) { showToast('单个加密包不能超过 100 MB，大文件建议继续放在网盘', 'warn'); return; }
      if (pass.length < 8) { showToast('口令至少需要 8 位', 'warn'); $('#vaultPass', overlayRoot) && $('#vaultPass', overlayRoot).focus(); return; }
      if (pass !== pass2) { showToast('两次输入的口令不一致', 'warn'); $('#vaultPass2', overlayRoot) && $('#vaultPass2', overlayRoot).focus(); return; }

      if (window.FVCloud && window.FVCloud.isReady()) {
        submitVaultToCloud({
          file: file, passphrase: pass, title: title, categoryId: categoryId,
          ownerId: ownerId, space: space, expiry: expiry, tags: tags, description: description
        });
        return;
      }

      const type = ownerType(file);
      const draft = {
        id: 'a' + Date.now(),
        title: title,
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
      const file = state.addFile;
      if (!file) { showToast('请选择一个要上传的文件', 'warn'); return; }
      if (file.size > 100 * 1024 * 1024) { showToast('单个文件不能超过 100 MB', 'warn'); return; }
      if (!(window.FVCloud && window.FVCloud.isReady())) {
        showToast('请先登录后再上传普通文件', 'warn');
        return;
      }
      submitFileToCloud({
        file: file, title: title, categoryId: categoryId,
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
    if (/FILE_REQUIRED/i.test(message)) return '请选择一个要上传的文件';
    if (/FILE_TOO_LARGE/i.test(message)) return '单个文件不能超过 100 MB';
    if (/FILE_PATH_MISSING/i.test(message)) return '找不到文件路径，请刷新后重试';
    if (/Bucket not found|NoSuchBucket/i.test(message)) return '普通文件存储桶 files 还没创建，请先在 SQL Editor 执行 files bucket 迁移';
    if (/Failed to send a request to the Edge Function|FunctionsFetchError|FunctionsHttpError|non-2xx|Edge Function.*not found/i.test(message)) {
      return '推送服务还没部署或返回错误，请检查 push-test / push-reminders 部署和日志';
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
          showToast('加密包已加入索引（演示模式，未真实上传）', 'success');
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
      showToast('这是演示链接。接入真实资料后会直接打开百度网盘。', 'warn');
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
        case 'open-index': event.preventDefault(); openIndex(); return;
        case 'open-notifications': event.preventDefault(); openNotifications(); return;
        case 'open-profile': event.preventDefault(); openProfile(); return;
        case 'open-asset': event.preventDefault(); openAsset(actionEl.dataset.assetId); return;
        case 'open-category': {
          event.preventDefault();
          state.library = { scope: 'all', query: '', member: 'all', category: actionEl.dataset.categoryId, status: 'all', mode: state.library.mode };
          navigate('library');
          return;
        }
        case 'set-library-scope': {
          state.library.scope = actionEl.dataset.scope;
          $$('.scope-tab', viewRoot).forEach((el) => el.classList.toggle('is-active', el === actionEl));
          updateLibraryResults();
          return;
        }
        case 'set-library-mode': {
          state.library.mode = actionEl.dataset.mode;
          $$('.view-switch button', viewRoot).forEach((el) => el.classList.toggle('is-active', el === actionEl));
          updateLibraryResults();
          return;
        }
        case 'reset-filters': resetLibraryFilters(); return;
        case 'clear-library-search':
          state.library.query = '';
          if ($('#librarySearch')) $('#librarySearch').value = '';
          updateLibraryResults();
          return;
        case 'clear-filter': {
          const key = actionEl.dataset.filter;
          state.library[key] = key === 'query' ? '' : 'all';
          render();
          return;
        }
        case 'growth-child':
          state.growthChild = actionEl.dataset.child;
          render();
          window.scrollTo({ top: 0, behavior: 'auto' });
          return;
        case 'copy': event.preventDefault(); copyText(actionEl.dataset.copy, actionEl.dataset.message || '已复制到剪贴板'); return;
        case 'open-baidu': event.preventDefault(); openBaidu(actionEl.dataset.url); return;
        case 'share-asset': shareAsset(actionEl.dataset.assetId); return;
        case 'signed-download':
          showToast(
            window.FVCloud && window.FVCloud.isReady()
              ? '加密包下载需要先部署 signed-download Edge Function'
              : '演示模式：正式接入 Supabase 后会生成 5 分钟有效的签名下载链接',
            'warn'
          );
          return;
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
        case 'add-growth': {
          const growthCat = categories.find((c) => c.slug === 'growth' || c.name === '教育成长');
          const cloudReady = !!(window.FVCloud && window.FVCloud.isReady());
          openAdd(cloudReady ? 'file' : 'link', {
            categoryId: growthCat ? growthCat.id : (categories[0] && categories[0].id),
            ownerId: actionEl.dataset.owner || state.growthChild,
            space: 'life'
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
        case 'add-mode':
          state.addMode = actionEl.dataset.mode;
          state.addFile = null;
          showAddModal();
          return;
        case 'remove-file':
          state.addFile = null;
          updateFileHost();
          return;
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
          state.familyToggles[key] = !state.familyToggles[key];
          actionEl.classList.toggle('is-on', state.familyToggles[key]);
          actionEl.setAttribute('aria-checked', state.familyToggles[key] ? 'true' : 'false');
          showToast(state.familyToggles[key] ? '设置已开启' : '设置已关闭', 'success');
          return;
        }
        case 'invite':
          copyText('https://jia-xu.family/invite/7d2m-XiaoMan', '邀请链接已复制（演示）');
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
        case 'manage-storage': showToast('演示模式：正式版会在「家庭设置」中提供空间清理建议', 'default'); return;
        case 'profile-storage': closeLayer(false); navigate('family'); return;
        case 'demo-link': showToast('演示模式：' + (actionEl.dataset.context || '相关页面') + '会在正式版中打开对应网盘链接', 'warn'); return;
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
          navigate('family');
          return;
        case 'manage-categories':
          showToast('演示模式：分类可在家庭设置中自定义', 'default');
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
    if (target.matches('[data-filter]')) {
      const key = target.dataset.filter;
      state.library[key] = target.value;
      updateLibraryResults();
      return;
    }
    if (target.id === 'vaultFile' || target.id === 'plainFile') {
      const file = target.files && target.files[0];
      if (file) {
        state.addFile = file;
        updateFileHost();
        const titleInput = $('#addTitle', overlayRoot);
        if (titleInput && !titleInput.value.trim()) {
          titleInput.value = String(file.name || '').replace(/\.[^.]+$/, '').slice(0, 80);
        }
      }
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
      const host = viewRoot.querySelector('.note-list, .note-empty');
      const list = filteredNotes();
      if (host) {
        const wrapper = document.createElement('div');
        wrapper.innerHTML = list.length
          ? '<div class="note-list">' + list.map(noteRowHTML).join('') + '</div>'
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
    if (patch.members || patch.categories) {
      state.library.member = 'all';
      state.library.category = 'all';
      state.library.query = '';
    }
    if (patch.currentUser) DATA.currentUser = patch.currentUser;
    if (patch.family) DATA.family = patch.family;
    if (patch.storage) DATA.storage = patch.storage;
    render();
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
