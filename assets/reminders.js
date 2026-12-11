/* =========================================================
   家序 · 提醒看板（手机单页）
   只读看板：记事本提醒、资料到期、生日、疫苗与儿保。
   数据走和主应用相同的 Supabase 项目 / RLS。
   ========================================================= */
(function () {
  'use strict';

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
  const SUPABASE_KEY = 'sb_publishable_f3-jQfnBCxBz_Unnzlh6XQ_FjuNGFeV';
  const PHONE_ALIAS_DOMAIN = 'family.local';
  const FAMILY_KEY = 'fv_active_family';
  const DAY = 86400000;

  const state = {
    client: null,
    user: null,
    access: null,
    members: [],
    notes: [],
    assets: [],
    relatives: [],
    healthEvents: [],
    dismissals: [],
    bindings: [],
    items: [],
    filter: 'all',
    loading: false,
    lastUpdated: null
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function daysUntil(iso) {
    if (!iso) return null;
    const target = new Date(iso + 'T12:00:00');
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    return Math.round((target.getTime() - today.getTime()) / DAY);
  }

  function toLocalInputValue(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
      'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  function isoFromDate(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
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
      const start = new Date(Math.max(base.getTime(), now.getTime() - DAY));
      const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      for (let i = 0; i < 400; i += 1) {
        const occurrence = new Date(
          startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + i,
          baseHour, baseMinute, 0, 0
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

  /* ---------- 疫苗 / 儿保推算（与国家免疫规划一致的客户端副本） ---------- */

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

  function computeHealthPlan(member, records, dismissals) {
    const birth = solarBirthDate(member);
    if (!birth) return null;
    const list = records || [];
    const dismissed = new Set(
      (dismissals || [])
        .filter(function (d) { return d.memberId === member.id; })
        .map(function (d) { return d.kind + ':' + d.title + '#' + (d.dose || 1); })
    );
    const vaccineByKey = {};
    const checkupByTitle = {};
    list.forEach(function (r) {
      if (!r || !r.title) return;
      if (r.kind === 'checkup') checkupByTitle[r.title] = r;
      else vaccineByKey[vaccineKey(r.title) + '#' + (r.dose || 1)] = r;
    });

    const shots = [];
    VACCINE_PLAN.forEach(function (group) {
      group.doses.forEach(function (dose) {
        shots.push({
          title: group.title,
          dose: dose.n,
          optional: !!group.optional,
          note: dose.note || '',
          dueOn: isoFromDate(addMonthsClamped(birth, dose.m)),
          record: vaccineByKey[group.title + '#' + dose.n] || null
        });
      });
    });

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
      note: '每年流感季接种（自费）',
      dueOn: seasonStart,
      record: fluRecord
    });

    const pendingShots = shots
      .filter(function (s) { return !s.record && !dismissed.has('vaccine:' + s.title + '#' + (s.dose || 1)); })
      .sort(function (a, b) { return a.dueOn.localeCompare(b.dueOn); });

    const checkups = CHECKUP_PLAN.map(function (item) {
      return {
        title: item.label,
        items: item.items || '',
        dueOn: isoFromDate(addMonthsClamped(birth, item.m)),
        record: checkupByTitle[item.label] || null
      };
    });
    const pendingCheckups = checkups
      .filter(function (c) { return !c.record && !dismissed.has('checkup:' + c.title + '#1'); })
      .sort(function (a, b) { return a.dueOn.localeCompare(b.dueOn); });

    return { shots: shots, pendingShots: pendingShots, checkups: checkups, pendingCheckups: pendingCheckups };
  }

  /* ---------- 数据转换 / 构建提醒项 ---------- */

  function normalizeIdentifier(value) {
    const raw = String(value || '').trim();
    const digits = raw.replace(/[\s-]/g, '');
    if (/^\+?\d{6,15}$/.test(digits)) return digits + '@' + PHONE_ALIAS_DOMAIN;
    return raw;
  }

  function readStore(key) {
    try { return localStorage.getItem(key) || ''; } catch (err) { return ''; }
  }

  function mapMember(row) {
    return {
      id: row.id,
      name: row.name || '家人',
      relation: row.relation || '成员',
      initial: row.avatar_initial || String(row.name || '家').slice(0, 1),
      color: row.avatar_color || '#36624F',
      soft: row.avatar_soft || '#DCE9DF',
      birthday: row.birthday || '',
      birthdayCalendar: row.birthday_calendar || 'gregorian',
      birthdayIsLeap: !!row.birthday_is_leap,
      isChild: !!row.is_child,
      inHousehold: row.in_household !== false,
      linkedUserId: row.linked_user_id || null
    };
  }

  function mapNote(row) {
    return {
      id: row.id,
      title: row.title || '未命名笔记',
      remind: row.remind_at ? toLocalInputValue(new Date(row.remind_at)) : '',
      repeat: row.remind_repeat || 'none',
      repeatUntil: row.remind_until || '',
      offsets: Array.isArray(row.remind_offsets) && row.remind_offsets.length ? row.remind_offsets : [0],
      createdBy: row.created_by || null
    };
  }

  function memberName(id) {
    const m = state.members.find(function (x) { return x.id === id; });
    return m ? m.name : '';
  }

  function offsetLabel(offset) {
    if (offset === 0) return '当天';
    if (offset === -1) return '提前 1 天';
    if (offset === -7) return '提前 1 周';
    if (offset === -30) return '提前 30 天';
    if (offset < 0) return '提前 ' + Math.abs(offset) + ' 天';
    return '延后 ' + offset + ' 天';
  }

  function repeatLabel(repeat) {
    return { daily: '每日', monthly: '每月', yearly: '每年' }[repeat] || '';
  }

  function formatMonthDay(value) {
    if (!value) return '';
    const date = new Date(value.length <= 10 ? value + 'T12:00:00' : value);
    if (isNaN(date.getTime())) return value;
    return (date.getMonth() + 1) + ' 月 ' + date.getDate() + ' 日';
  }

  function formatClock(value) {
    const date = new Date(value);
    if (isNaN(date.getTime())) return '';
    return pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  function weekdayText(date) {
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()];
  }

  function relativeText(diff) {
    if (diff == null) return '';
    if (diff < 0) return '已逾期 ' + Math.abs(diff) + ' 天';
    if (diff === 0) return '今天';
    if (diff === 1) return '明天';
    return '还有 ' + diff + ' 天';
  }

  function statusFor(diff) {
    if (diff < 0) return 'overdue';
    if (diff === 0) return 'today';
    if (diff <= 7) return 'soon';
    return 'normal';
  }

  function addItem(item) {
    const dateOnly = String(item.date || '').slice(0, 10);
    const diff = daysUntil(dateOnly);
    if (diff == null) return;
    item.diff = diff;
    item.status = statusFor(diff);
    item.sortTs = new Date(item.date.length <= 10 ? item.date + 'T12:00:00' : item.date).getTime();
    state.items.push(item);
  }

  function buildItems() {
    state.items = [];
    const now = new Date();

    // 记事本提醒
    state.notes.forEach(function (note) {
      const creator = state.members.find(function (m) { return m.linkedUserId && m.linkedUserId === note.createdBy; });
      const creatorHint = creator && state.user && creator.linkedUserId !== state.user.id ? ' · 仅' + creator.name + '收到推送' : '';
      const next = noteNextRemind(note);
      if (next) {
        if (next.at.slice(0, 10) > isoFromDate(new Date(now.getTime() + 60 * DAY))) return;
        addItem({
          id: 'note-' + note.id,
          type: 'note',
          kind: '记事',
          title: note.title,
          meta: '记事本' + (repeatLabel(note.repeat) ? ' · ' + repeatLabel(note.repeat) : '') + creatorHint,
          detail: offsetLabel(next.offset) + (repeatLabel(note.repeat) ? ' · ' + repeatLabel(note.repeat) : ''),
          date: next.at,
          time: next.at,
          showTime: true
        });
        return;
      }
      // 一次性提醒已逾期：和推送任务一致，补推 30 天内的。
      if (note.repeat === 'none' && note.remind) {
        const base = new Date(note.remind);
        if (isNaN(base.getTime())) return;
        const baseIso = isoFromDate(base);
        const diff = daysUntil(baseIso);
        if ((diff < 0 && diff >= -30) || (diff === 0 && base < now)) {
          addItem({
            id: 'note-' + note.id,
            type: 'note',
            kind: '记事',
            title: note.title,
            meta: '记事本 · ' + (diff < 0 ? '逾期补推' : '今天已过') + creatorHint,
            detail: diff < 0 ? '提醒时间已过，处理后可清除该提醒' : '今天的提醒时间已过',
            date: note.remind,
            time: note.remind,
            showTime: true
          });
        }
      }
    });

    // 资料到期：90 天内到期与全部已过期
    state.assets.forEach(function (asset) {
      if (!asset.expires_on) return;
      const diff = daysUntil(asset.expires_on);
      if (diff == null) return;
      if (diff > 90) return;
      addItem({
        id: 'asset-' + asset.id,
        type: 'asset',
        kind: '到期',
        title: asset.title || '未命名资料',
        meta: '资料到期' + (memberName(asset.owner_member_id) ? ' · ' + memberName(asset.owner_member_id) : ''),
        detail: diff < 0 ? '已过期，请更新或归档' : '到期前 30 天 / 1 天 / 当天会推送',
        date: asset.expires_on + 'T09:00',
        time: asset.expires_on
      });
    });

    // 生日：家庭成员 + 亲人，30 天内
    const birthdayPeople = state.members.map(function (m) {
      return { id: m.id, name: m.name, relation: m.relation, birthday: m.birthday, birthdayCalendar: m.birthdayCalendar, birthdayIsLeap: m.birthdayIsLeap, source: 'member' };
    }).concat(state.relatives.map(function (r) {
      return { id: r.id, name: r.name, relation: r.relation, birthday: r.birthday, birthdayCalendar: r.birthdayCalendar || 'gregorian', birthdayIsLeap: !!r.birthdayIsLeap, source: 'relative' };
    }));
    const seenBirthday = new Set();
    birthdayPeople.forEach(function (person) {
      if (!person.birthday || !window.FVLunar) return;
      const birthdayKey = person.name + '|' + person.birthday;
      if (seenBirthday.has(birthdayKey)) return;
      seenBirthday.add(birthdayKey);
      const next = window.FVLunar.nextBirthday(person);
      if (!next || next.daysLeft > 30) return;
      addItem({
        id: 'birthday-' + person.source + '-' + person.id,
        type: 'birthday',
        kind: '生日',
        title: person.name + ' 的生日',
        meta: (person.relation || '家人') + ' · ' + next.display,
        detail: (next.age ? next.age + ' 岁 · ' : '') + (next.daysLeft === 0 ? '今天生日' : '还有 ' + next.daysLeft + ' 天'),
        date: next.date + 'T09:00',
        time: next.date
      });
    });

    // 疫苗与儿保：所有未记录项（含逾期），只看 30 天内到期与逾期
    const healthByMember = {};
    state.healthEvents.forEach(function (r) {
      if (!healthByMember[r.memberId]) healthByMember[r.memberId] = [];
      healthByMember[r.memberId].push(r);
    });
    state.members.filter(function (m) { return m.isChild && m.inHousehold && m.birthday; }).forEach(function (child) {
      const plan = computeHealthPlan(child, healthByMember[child.id] || [], state.dismissals);
      if (!plan) return;
      plan.pendingShots.forEach(function (shot) {
        const diff = daysUntil(shot.dueOn);
        if (diff == null || diff > 30) return;
        addItem({
          id: 'health-shot-' + child.id + '-' + shot.title + '-' + (shot.dose || ''),
          type: 'health',
          kind: '疫苗',
          title: child.name + ' · ' + shot.title + (shot.dose ? ' 第 ' + shot.dose + ' 剂' : ''),
          meta: '疫苗接种' + (shot.optional ? ' · 自费' : '') + (shot.note ? ' · ' + shot.note : ''),
          detail: '按国家免疫规划 / 广东省方案推算',
          date: shot.dueOn + 'T09:00',
          time: shot.dueOn
        });
      });
      plan.pendingCheckups.forEach(function (checkup) {
        const diff = daysUntil(checkup.dueOn);
        if (diff == null || diff > 30) return;
        addItem({
          id: 'health-checkup-' + child.id + '-' + checkup.title,
          type: 'health',
          kind: '儿保',
          title: child.name + ' · ' + checkup.title,
          meta: '儿保体检' + (checkup.items ? ' · ' + checkup.items : ''),
          detail: '按 0–6 岁儿童健康管理时间表推算',
          date: checkup.dueOn + 'T09:00',
          time: checkup.dueOn
        });
      });
    });

    state.items.sort(function (a, b) {
      if (a.sortTs !== b.sortTs) return a.sortTs - b.sortTs;
      return typeRank(a.type) - typeRank(b.type);
    });
  }

  function typeRank(type) {
    return { health: 0, asset: 1, note: 2, birthday: 3 }[type] || 9;
  }

  /* ---------- 渲染 ---------- */

  function summaryHTML() {
    const counts = { overdue: 0, today: 0, week: 0, month: 0 };
    state.items.forEach(function (item) {
      if (item.diff < 0) counts.overdue += 1;
      else if (item.diff === 0) counts.today += 1;
      else if (item.diff <= 7) counts.week += 1;
      if (item.diff >= 0 && item.diff <= 30) counts.month += 1;
    });
    return [
      ['is-red', counts.overdue, '已逾期'],
      ['is-amber', counts.today, '今天'],
      ['is-amber', counts.week, '7 天内'],
      ['is-green', counts.month, '30 天内']
    ].map(function (cell) {
      return '<div class="summary-card ' + cell[0] + '"><strong>' + cell[1] + '</strong><span>' + cell[2] + '</span></div>';
    }).join('');
  }

  function filterCounts() {
    const counts = { all: state.items.length, note: 0, asset: 0, birthday: 0, health: 0 };
    state.items.forEach(function (item) { if (counts[item.type] != null) counts[item.type] += 1; });
    return counts;
  }

  function filtersHTML() {
    const counts = filterCounts();
    const tabs = [
      ['all', '全部'], ['note', '记事'], ['asset', '到期'], ['birthday', '生日'], ['health', '疫苗儿保']
    ];
    return tabs.map(function (tab) {
      return '<button class="filter ' + (state.filter === tab[0] ? 'is-active' : '') + '" type="button" data-filter="' + tab[0] + '">' + tab[1] + '<b>' + counts[tab[0]] + '</b></button>';
    }).join('');
  }

  function groupLabel(item) {
    if (item.diff < 0) return '已逾期';
    if (item.diff === 0) return '今天';
    if (item.diff <= 7) return '未来 7 天';
    if (item.diff <= 30) return '未来 30 天';
    return '更晚';
  }

  function itemTimeHTML(item) {
    const dateText = formatMonthDay(item.time || item.date);
    const clock = item.showTime && item.date && item.date.length > 10 ? formatClock(item.date) : '';
    return '<strong>' + esc(relativeText(item.diff)) + '</strong> · ' + esc(dateText) + (clock ? ' ' + clock : '');
  }

  function itemHTML(item) {
    return '<article class="item is-' + item.status + '">' +
      '<span class="item-bar"></span>' +
      '<div class="item-body">' +
        '<div class="item-top">' +
          '<span class="item-kind kind-' + item.type + '"><i></i>' + esc(item.kind) + '</span>' +
          '<span class="item-time">' + itemTimeHTML(item) + '</span>' +
        '</div>' +
        '<div class="item-title">' + esc(item.title) + '</div>' +
        '<div class="item-meta"><span>' + esc(item.meta || '') + '</span></div>' +
        (item.detail ? '<div class="item-note">' + esc(item.detail) + '</div>' : '') +
      '</div>' +
    '</article>';
  }

  function listHTML() {
    const items = state.items.filter(function (item) { return state.filter === 'all' || item.type === state.filter; });
    if (!items.length) {
      return '<div class="empty"><strong>这段时间没有提醒</strong><span>逾期与近期 60 天内的提醒会显示在这里。</span></div>';
    }
    let html = '';
    let group = '';
    items.forEach(function (item) {
      const nextGroup = groupLabel(item);
      if (nextGroup !== group) {
        group = nextGroup;
        html += '<div class="day-label">' + group + '</div>';
      }
      html += itemHTML(item);
    });
    return html;
  }

  function pushPanelHTML() {
    const admin = state.access && (state.access.role === 'owner' || state.access.role === 'admin');
    const bound = state.bindings.filter(function (b) { return b.enabled !== false && b.send_key; }).length;
    const head = '<div class="push-head"><div><strong>微信推送</strong><small>定时任务每 15 分钟检查；免费版每个 SendKey 每天 5 条</small></div>' +
      '<span class="push-badge ' + (bound ? '' : 'is-off') + '">' + (bound ? bound + ' 人已绑定' : '未配置') + '</span></div>';

    if (!admin) {
      const publicHead = '<div class="push-head"><div><strong>微信推送</strong><small>定时任务每 15 分钟检查；免费版每个 SendKey 每天 5 条</small></div>' +
        '<span class="push-badge is-off">管理员配置</span></div>';
      return '<section class="push-panel">' + publicHead +
        '<div class="push-body"><p class="push-hint">微信推送由家庭管理员配置；已绑定的成员会收到生日、资料到期、疫苗儿保提醒。</p>' +
        '<p class="push-note">记事本提醒只发给创建者；生日、到期、疫苗儿保发给所有已绑定成员。</p></div></section>';
    }

    const bindingByMember = {};
    state.bindings.forEach(function (b) { bindingByMember[b.member_id] = b; });
    const rows = state.members.filter(function (m) { return m.inHousehold; }).map(function (m) {
      const b = bindingByMember[m.id];
      return '<div class="push-member">' +
        '<span class="push-avatar" style="--a:' + esc(m.soft) + ';--c:' + esc(m.color) + '">' + esc(m.initial) + '</span>' +
        '<div class="push-member-copy"><strong>' + esc(m.name) + '</strong>' +
          '<input class="push-key" type="text" autocomplete="off" spellcheck="false" data-push-member="' + esc(m.id) + '" placeholder="SCT...（留空表示不推送）" value="' + esc(b ? b.send_key : '') + '" />' +
        '</div>' +
        '<label class="push-toggle"><input type="checkbox" data-push-enabled="' + esc(m.id) + '"' + (b && b.enabled === false ? '' : ' checked') + ' />开启</label>' +
      '</div>';
    }).join('');

    return '<section class="push-panel">' + head +
      '<div class="push-body">' +
        '<p class="push-hint">在 sct.ftqq.com 用本人微信扫码登录，复制 SendKey 填到对应成员；点保存后，定时任务会按这个微信推送。</p>' +
        (rows || '<p class="push-hint">还没有可绑定的家庭成员。</p>') +
        '<div class="push-actions">' +
          '<button class="push-btn is-primary" type="button" data-push-save>保存全部</button>' +
          '<button class="push-btn" type="button" data-push-test>测试我的微信</button>' +
        '</div>' +
        '<p class="push-note">超过当天 5 条时，第 5 条会改成「维护提醒」，列出剩余项；一台失败不影响其他人。</p>' +
      '</div></section>';
  }

  function render() {
    if (!state.access) return;
    $('#familyName').textContent = (state.access.families && state.access.families.name) || '家庭提醒';
    const now = new Date();
    $('#todayText').textContent = (now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日 · ' + weekdayText(now);
    $('#lastUpdated').textContent = state.lastUpdated ? '更新于 ' + formatClock(state.lastUpdated.toISOString()) : '';
    $('#summary').innerHTML = summaryHTML();
    $('#filters').innerHTML = filtersHTML();
    $('#list').innerHTML = listHTML();
    $('#pushPanel').innerHTML = pushPanelHTML();
  }

  /* ---------- 数据加载 ---------- */

  async function getAccess(userId) {
    const pinned = readStore(FAMILY_KEY);
    if (pinned) {
      const pinnedResult = await state.client
        .from('family_access')
        .select('family_id, role, families(id, name)')
        .eq('family_id', pinned)
        .eq('user_id', userId)
        .limit(1);
      if (!pinnedResult.error && pinnedResult.data && pinnedResult.data[0]) return pinnedResult.data[0];
    }
    const result = await state.client
      .from('family_access')
      .select('family_id, role, families(id, name)')
      .eq('user_id', userId)
      .limit(1);
    if (result.error) throw result.error;
    return (result.data && result.data[0]) || null;
  }

  async function loadData() {
    if (!state.access) return;
    state.loading = true;
    try {
    const familyId = state.access.family_id;
    $('#list').innerHTML = '<div class="empty"><strong>正在读取提醒…</strong><span>请稍候</span></div>';

    const results = await Promise.all([
      state.client.from('family_members').select('*').eq('family_id', familyId).order('sort_order'),
      state.client.from('notes').select('*').eq('family_id', familyId),
      state.client.from('assets').select('id,title,expires_on,owner_member_id,asset_type').eq('family_id', familyId).not('expires_on', 'is', null),
      state.client.from('relatives').select('*').eq('family_id', familyId),
      state.client.from('child_health_events').select('*').eq('family_id', familyId),
      state.client.from('child_health_dismissals').select('*').eq('family_id', familyId),
      state.client.from('push_bindings').select('member_id,send_key,enabled').eq('family_id', familyId)
    ]);

    const [membersRes, notesRes, assetsRes, relativesRes, healthRes, dismissRes, bindingsRes] = results;
    const fatal = [membersRes, notesRes, assetsRes, relativesRes].find(function (r) { return r.error; });
    if (fatal) throw fatal.error;

    state.members = (membersRes.data || []).map(mapMember);
    state.currentMemberId = (state.members.find(function (m) { return m.linkedUserId === state.user.id; }) || {}).id || null;
    state.notes = (notesRes.data || []).map(mapNote);
    state.assets = assetsRes.data || [];
    state.relatives = (relativesRes.data || []).map(function (r) {
      return {
        id: r.id, name: r.name, relation: r.relation, birthday: r.birthday || '',
        birthdayCalendar: r.birthday_calendar || 'gregorian', birthdayIsLeap: !!r.birthday_is_leap
      };
    });
    state.healthEvents = (healthRes.error ? [] : (healthRes.data || [])).map(function (r) {
      return { memberId: r.member_id, kind: r.kind, title: r.title, dose: r.dose == null ? null : Number(r.dose), givenOn: String(r.given_on || '').slice(0, 10) };
    });
    state.dismissals = (dismissRes.error ? [] : (dismissRes.data || [])).map(function (r) {
      return { memberId: r.member_id, kind: r.kind, title: r.title, dose: r.dose == null ? null : Number(r.dose) };
    });
    state.bindings = (bindingsRes.error ? [] : (bindingsRes.data || [])).map(function (r) {
      return { member_id: r.member_id, send_key: r.send_key || '', enabled: r.enabled !== false };
    });

    buildItems();
    state.lastUpdated = new Date();
    render();
    } finally {
      state.loading = false;
    }
  }

  /* ---------- 微信推送 ---------- */

  async function savePushSettings() {
    const inputs = $$('[data-push-member]');
    const ops = [];
    for (const input of inputs) {
      const memberId = input.getAttribute('data-push-member');
      const key = input.value.trim();
      const toggle = $('[data-push-enabled="' + memberId + '"]');
      const enabled = toggle ? toggle.checked : true;
      if (!key) { ops.push({ type: 'delete', memberId }); continue; }
      if (!/^SCT[0-9A-Za-z]+$/.test(key)) {
        toast('SendKey 格式不对，应以 SCT 开头', true);
        input.focus();
        return;
      }
      ops.push({ type: 'save', memberId, key, enabled });
    }
    const btn = $('[data-push-save]');
    if (btn) { btn.disabled = true; btn.textContent = '保存中…'; }
    try {
      for (const op of ops) {
        if (op.type === 'save') {
          const result = await state.client.from('push_bindings').upsert({
            family_id: state.access.family_id,
            member_id: op.memberId,
            provider: 'serverchan',
            send_key: op.key,
            enabled: op.enabled
          }, { onConflict: 'family_id,member_id,provider' });
          if (result.error) throw result.error;
        } else {
          const result = await state.client.from('push_bindings').delete()
            .eq('family_id', state.access.family_id).eq('member_id', op.memberId).eq('provider', 'serverchan');
          if (result.error) throw result.error;
        }
      }
      toast('推送配置已保存');
      await loadData();
    } catch (err) {
      toast(friendlyError(err), true);
      if (btn) { btn.disabled = false; btn.textContent = '保存全部'; }
    }
  }

  async function testPush() {
    const btn = $('[data-push-test]');
    if (btn) { btn.disabled = true; btn.textContent = '发送中…'; }
    try {
      const result = await state.client.functions.invoke('push-test', { body: { content: '来自提醒看板的测试消息' } });
      let message = result.error && result.error.message;
      try {
        const detail = result.error && result.error.context;
        if (detail && typeof detail.json === 'function') {
          const body = await detail.json();
          if (body && body.error) message = body.error;
        }
      } catch (err) { /* noop */ }
      if (result.data && result.data.error) message = result.data.error;
      if (result.error || message) throw new Error(message || '推送测试失败');
      toast('测试消息已发送，请查看微信');
    } catch (err) {
      toast(friendlyError(err), true);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '测试我的微信'; }
    }
  }

  /* ---------- 登录 / 启动 ---------- */

  function friendlyError(err) {
    const message = String((err && (err.message || err.error_description || err.error)) || err || '操作失败');
    if (/Invalid login credentials/i.test(message)) return '手机号/邮箱或密码不对';
    if (/Email not confirmed/i.test(message)) return '邮箱还没验证';
    if (/rate limit|too many/i.test(message)) return '尝试太频繁，请稍后再试';
    if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return '网络连接失败，请检查网络后重试';
    if (/PUSH_PROVIDER_NOT_CONFIGURED/i.test(message)) return '还没配置推送：请先填写并保存 SendKey';
    if (/SERVERCHAN_SEND_FAILED/i.test(message)) return 'Server酱推送失败：' + message.replace(/^SERVERCHAN_SEND_FAILED:\s*/, '');
    if (/SERVERCHAN_KEY_INVALID/i.test(message)) return 'SendKey 格式不对，应以 SCT 开头';
    if (/Could not find the table|schema cache/i.test(message)) return '数据库还没更新，请先执行 schema.sql';
    return message;
  }

  function showLogin(message) {
    $('#login').hidden = false;
    $('#board').hidden = true;
    $('#loginMsg').textContent = message || '';
  }

  async function enterApp(user) {
    state.user = user;
    $('#login').hidden = true;
    $('#board').hidden = false;
    try {
      state.access = await getAccess(user.id);
      if (!state.access) {
        $('#list').innerHTML = '<div class="empty"><strong>还没有加入家庭</strong><span>请先打开完整家序应用完成家庭初始化。</span></div>';
        return;
      }
      await loadData();
    } catch (err) {
      $('#list').innerHTML = '<div class="empty"><strong>读取提醒失败</strong><span>' + esc(friendlyError(err)) + '</span></div>';
      toast(friendlyError(err), true);
    }
  }

  function toast(text, isError) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('is-error', !!isError);
    el.classList.add('is-visible');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { el.classList.remove('is-visible'); }, 2600);
  }

  function bindEvents() {
    $('#loginForm').addEventListener('submit', async function (event) {
      event.preventDefault();
      const btn = $('.auth-submit');
      const email = normalizeIdentifier($('#loginEmail').value);
      const password = $('#loginPassword').value;
      if (!email || !password) { $('#loginMsg').textContent = '请填写账号和密码'; return; }
      btn.disabled = true; btn.textContent = '登录中…';
      $('#loginMsg').textContent = '';
      try {
        const result = await state.client.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
        await enterApp(result.data.user);
        $('#loginPassword').value = '';
      } catch (err) {
        $('#loginMsg').textContent = friendlyError(err);
      } finally {
        btn.disabled = false; btn.textContent = '登录';
      }
    });

    $('#togglePassword').addEventListener('click', function () {
      const input = $('#loginPassword');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      this.textContent = show ? '隐藏' : '显示';
    });

    $('#logoutBtn').addEventListener('click', async function () {
      await state.client.auth.signOut();
      state.user = null; state.access = null;
      showLogin('已退出登录');
    });

    $('#refreshBtn').addEventListener('click', function () {
      $('#refreshBtn').textContent = '…';
      loadData().catch(function (err) { toast(friendlyError(err), true); })
        .finally(function () { $('#refreshBtn').textContent = '↻'; });
    });

    $('#filters').addEventListener('click', function (event) {
      const tab = event.target.closest('[data-filter]');
      if (!tab) return;
      state.filter = tab.getAttribute('data-filter');
      $('#filters').innerHTML = filtersHTML();
      $('#list').innerHTML = listHTML();
    });

    $('#pushPanel').addEventListener('click', function (event) {
      if (event.target.closest('[data-push-save]')) { savePushSettings(); return; }
      if (event.target.closest('[data-push-test]')) { testPush(); }
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state.user && state.access && !state.loading) {
        loadData().catch(function () { /* 静默刷新失败 */ });
      }
    });
  }


  /* ---------- 本地预览数据（仅 localhost?demo=1） ---------- */

  function loadDemo() {
    const future = function (days) { return isoFromDate(new Date(Date.now() + days * DAY)); };
    const birth = new Date(2024, 11, 1);
    const health = [];
    VACCINE_PLAN.forEach(function (group) {
      group.doses.forEach(function (dose) {
        const due = addMonthsClamped(birth, dose.m);
        if (due.getTime() < Date.now() - 45 * DAY) {
          health.push({ memberId: 'demo-child', kind: 'vaccine', title: group.title, dose: dose.n, givenOn: isoFromDate(due) });
        }
      });
    });
    CHECKUP_PLAN.forEach(function (item) {
      const due = addMonthsClamped(birth, item.m);
      if (due.getTime() < Date.now() - 45 * DAY) {
        health.push({ memberId: 'demo-child', kind: 'checkup', title: item.label, dose: null, givenOn: isoFromDate(due) });
      }
    });
    const birthdayIn = function (days, year) {
      const d = new Date(Date.now() + days * DAY);
      return year + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    };
    state.user = { id: 'demo-user' };
    state.access = { family_id: 'demo-family', role: 'owner', families: { id: 'demo-family', name: '演示家庭' } };
    state.currentMemberId = 'demo-me';
    state.members = [
      { id: 'demo-me', name: '林序', relation: '我', initial: '序', color: '#36624F', soft: '#DCE9DF', birthday: birthdayIn(130, 1992), birthdayCalendar: 'gregorian', birthdayIsLeap: false, isChild: false, inHousehold: true, linkedUserId: 'demo-user' },
      { id: 'demo-child', name: '周小满', relation: '女儿', initial: '满', color: '#A96547', soft: '#F5E6DB', birthday: '2024-12-01', birthdayCalendar: 'gregorian', birthdayIsLeap: false, isChild: true, inHousehold: true, linkedUserId: null },
      { id: 'demo-mom', name: '老妈', relation: '母亲', initial: '妈', color: '#68765F', soft: '#E9EDE6', birthday: birthdayIn(12, 1966), birthdayCalendar: 'gregorian', birthdayIsLeap: false, isChild: false, inHousehold: true, linkedUserId: null }
    ];
    state.notes = [
      { id: 'demo-n1', title: '小满的疫苗本复印件要交', remind: future(1) + 'T09:00', repeat: 'none', repeatUntil: '', offsets: [0], createdBy: 'demo-user' },
      { id: 'demo-n2', title: '房贷 12 月还款日', remind: future(-3) + 'T20:00', repeat: 'none', repeatUntil: '', offsets: [0], createdBy: 'demo-user' },
      { id: 'demo-n3', title: '父亲下次复查时间', remind: future(2) + 'T08:30', repeat: 'none', repeatUntil: '', offsets: [0], createdBy: 'demo-user' }
    ];
    state.assets = [
      { id: 'demo-a1', title: '2026 家庭综合保险', expires_on: future(20), owner_member_id: 'demo-me' },
      { id: 'demo-a2', title: '临时居住登记凭证', expires_on: future(-12), owner_member_id: 'demo-me' },
      { id: 'demo-a3', title: '小满的疫苗接种记录', expires_on: future(33), owner_member_id: 'demo-child' }
    ];
    state.relatives = [
      { id: 'demo-r1', name: '外婆', relation: '外婆', birthday: birthdayIn(5, 1962), birthdayCalendar: 'gregorian', birthdayIsLeap: false }
    ];
    state.healthEvents = health;
    state.dismissals = [];
    state.bindings = [
      { member_id: 'demo-me', send_key: 'SCTDEMO000000000000000000000000000', enabled: true },
      { member_id: 'demo-mom', send_key: 'SCTDEMO111111111111111111111111111', enabled: true }
    ];
    buildItems();
    state.lastUpdated = new Date();
    $('#login').hidden = true;
    $('#board').hidden = false;
    render();
  }

  async function boot() {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      showLogin('Supabase SDK 没有加载，请刷新页面');
      return;
    }
    state.client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
    bindEvents();
    if (LOCAL_DEV && new URLSearchParams(location.search).get('demo') === '1') {
      loadDemo();
      return;
    }
    const sessionResult = await state.client.auth.getSession();
    const session = sessionResult.data && sessionResult.data.session;
    if (session) {
      await enterApp(session.user);
    } else {
      showLogin('');
    }
  }

  boot();
})();
