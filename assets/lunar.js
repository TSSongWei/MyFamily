/* =========================================================
   家序 · 公历 / 农历生日工具
   依赖 assets/vendor/solarlunar.min.js（1900—2100）
   暴露 window.FVLunar
   ========================================================= */
(function () {
  'use strict';

  const MONTH_CN = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
  const DAY_CN = [
    '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
  ];
  const REMINDER_PLAN = [
    { offset: -7, label: '提前 1 周', time: '09:00' },
    { offset: -1, label: '提前 1 天', time: '09:00' },
    { offset: 0, label: '当天', time: '09:00' }
  ];

  function api() {
    const lib = window.solarLunar;
    return lib && (lib.default || lib);
  }

  function available() {
    const lib = api();
    return !!(lib && typeof lib.solar2lunar === 'function' && typeof lib.lunar2solar === 'function');
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function isoOf(y, m, d) {
    return y + '-' + pad(m) + '-' + pad(d);
  }

  function parseISO(iso) {
    const parts = String(iso || '').split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    return { year: parts[0], month: parts[1], day: parts[2] };
  }

  function todayISO() {
    const now = new Date();
    return isoOf(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  function daysBetween(fromISO, toISO) {
    const a = new Date(fromISO + 'T12:00:00');
    const b = new Date(toISO + 'T12:00:00');
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function solarToLunar(y, m, d) {
    if (!available()) return null;
    try {
      const r = api().solar2lunar(y, m, d);
      if (!r || !r.lYear) return null;
      return {
        year: r.lYear,
        month: r.lMonth,
        day: r.lDay,
        isLeap: !!r.isLeap,
        monthCn: r.monthCn,
        dayCn: r.dayCn
      };
    } catch (err) {
      return null;
    }
  }

  function tryLunarToSolar(y, m, d, isLeap) {
    if (!available()) return null;
    let day = Math.min(Math.max(d, 1), 30);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const r = api().lunar2solar(y, m, day, !!isLeap);
        if (r && r.cYear && r.cMonth && r.cDay) {
          // 农历小月只有 29 天：三十会被顺延到下月，这里回退到廿九。
          if (day === 30) {
            const back = api().solar2lunar(r.cYear, r.cMonth, r.cDay);
            if (!back || back.lMonth !== m || !!back.isLeap !== !!isLeap) {
              day = 29;
              continue;
            }
          }
          return { year: r.cYear, month: r.cMonth, day: r.cDay };
        }
      } catch (err) {
        /* fall through */
      }
      break;
    }
    return null;
  }

  function lunarToSolar(y, m, d, isLeap) {
    const result = tryLunarToSolar(y, m, d, isLeap);
    return result ? isoOf(result.year, result.month, result.day) : null;
  }

  function formatLunarMonth(month) {
    return (MONTH_CN[Number(month) - 1] || String(month)) + '月';
  }

  function formatLunarDay(day) {
    return DAY_CN[Number(day) - 1] || String(day);
  }

  function formatLunar(month, day, isLeap) {
    return (isLeap ? '闰' : '') + formatLunarMonth(month) + formatLunarDay(day);
  }

  function safeSolarISO(year, month, day) {
    const max = new Date(year, month, 0).getDate();
    return isoOf(year, month, Math.min(day, max));
  }

  function nextSolarOccurrence(month, day, today) {
    const t = parseISO(today);
    if (!t) return null;
    for (let year = t.year; year <= t.year + 100; year += 1) {
      const iso = safeSolarISO(year, month, day);
      if (iso >= today) return iso;
    }
    return null;
  }

  function nextLunarOccurrence(month, day, isLeap, today) {
    const t = parseISO(today);
    if (!t || !available()) return null;
    const todayLunar = solarToLunar(t.year, t.month, t.day);
    if (!todayLunar) return null;
    for (let lunarYear = todayLunar.year; lunarYear <= todayLunar.year + 2; lunarYear += 1) {
      let solar = isLeap ? tryLunarToSolar(lunarYear, month, day, true) : null;
      if (!solar) solar = tryLunarToSolar(lunarYear, month, day, false);
      if (!solar) continue;
      const iso = isoOf(solar.year, solar.month, solar.day);
      if (iso >= today) return { iso: iso, lunarYear: lunarYear, usedLeap: !!isLeap };
    }
    return null;
  }

  /**
   * 计算下一次生日。
   * member: { birthday, birthdayCalendar, birthdayIsLeap }
   */
  function nextBirthday(member, todayInput) {
    if (!member || !member.birthday) return null;
    const today = todayInput || todayISO();
    const birth = parseISO(member.birthday);
    if (!birth) return null;

    if (member.birthdayCalendar === 'lunar') {
      if (!available()) return null;
      const occurrence = nextLunarOccurrence(birth.month, birth.day, !!member.birthdayIsLeap, today);
      if (!occurrence) return null;
      return {
        date: occurrence.iso,
        daysLeft: daysBetween(today, occurrence.iso),
        age: occurrence.lunarYear - birth.year,
        calendar: 'lunar',
        lunarText: formatLunar(birth.month, birth.day, member.birthdayIsLeap),
        display: '农历 ' + formatLunar(birth.month, birth.day, member.birthdayIsLeap)
      };
    }

    const iso = nextSolarOccurrence(birth.month, birth.day, today);
    if (!iso) return null;
    const solar = parseISO(iso);
    return {
      date: iso,
      daysLeft: daysBetween(today, iso),
      age: solar.year - birth.year,
      calendar: 'gregorian',
      lunarText: '',
      display: '公历 ' + birth.month + ' 月 ' + birth.day + ' 日'
    };
  }

  function upcomingBirthdays(members, withinDays, todayInput) {
    const today = todayInput || todayISO();
    const limit = typeof withinDays === 'number' ? withinDays : 30;
    return (members || [])
      .map(function (member) {
        return { member: member, next: nextBirthday(member, today) };
      })
      .filter(function (item) { return item.next && item.next.daysLeft <= limit; })
      .sort(function (a, b) { return a.next.daysLeft - b.next.daysLeft; });
  }

  window.FVLunar = {
    available: available,
    todayISO: todayISO,
    solarToLunar: solarToLunar,
    lunarToSolar: lunarToSolar,
    formatLunar: formatLunar,
    formatLunarMonth: formatLunarMonth,
    formatLunarDay: formatLunarDay,
    nextBirthday: nextBirthday,
    upcomingBirthdays: upcomingBirthdays,
    reminderPlan: function () { return REMINDER_PLAN.slice(); }
  };
})();
