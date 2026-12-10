// @ts-nocheck
// 家序 · 定时推送家庭提醒到 Server酱
// 由 pg_cron / Supabase Cron 调用，请求头带 x-cron-secret。
import { createClient } from 'npm:@supabase/supabase-js@2';
import solarLunarPkg from 'npm:solarlunar@3.1.0';
import {
  addDays,
  clampDay,
  formatShanghai,
  formatShanghaiDay,
  fromShanghaiParts,
  isDue,
  offsetLabel,
  parseDateParts,
  safeText,
  toShanghaiParts,
} from '../_shared/reminders.ts';
import { sendServerChan } from '../_shared/serverchan.ts';
import {
  CHECKUP_PLAN,
  NIP_VACCINE_PLAN,
  addMonthsToParts,
  healthSubjectId,
  normalizeVaccineName,
} from '../_shared/child-health.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const SERVERCHAN_KEY = Deno.env.get('SERVERCHAN_SENDKEY') || '';
const APP_URL = Deno.env.get('APP_URL') || '';
const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';
const FAMILY_FILTER = Deno.env.get('PUSH_FAMILY_ID') || '';

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const lunarLib: any = (solarLunarPkg as any)?.default ?? solarLunarPkg;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function lunarToSolar(year: number, month: number, day: number, isLeap: boolean) {
  if (!lunarLib || typeof lunarLib.lunar2solar !== 'function') return null;
  const attempt = (leap: boolean, targetDay = day) => {
    try {
      const r = lunarLib.lunar2solar(year, month, targetDay, leap);
      if (!r || !r.cYear || !r.cMonth || !r.cDay) return null;
      if (targetDay === 30) {
        const back = lunarLib.solar2lunar(r.cYear, r.cMonth, r.cDay);
        if (!back || back.lMonth !== month || !!back.isLeap !== !!leap) return null;
      }
      return { year: r.cYear, month: r.cMonth, day: r.cDay };
    } catch {
      return null;
    }
  };
  return attempt(!!isLeap) || attempt(false) || attempt(!!isLeap, 29) || attempt(false, 29);
}

function parseTime(value: string) {
  const [hour, minute] = String(value || '09:00').slice(0, 5).split(':').map(Number);
  return { hour: Number.isFinite(hour) ? hour : 9, minute: Number.isFinite(minute) ? minute : 0 };
}

type Candidate = {
  family_id: string | null;
  source: 'note' | 'member' | 'asset' | 'health';
  subject_id: string;
  // 生日提醒的指定收件人（成员 id）；为空表示所有绑定成员。
  target_member_ids?: string[] | null;
  occurrence_at: Date;
  offset_days: number;
  reminder_at: Date;
  title: string;
  context: string;
  created_by?: string | null;
};

function candidateKey(c: Candidate): string {
  return `${c.source}:${c.subject_id}:${c.reminder_at.toISOString()}`;
}

async function collectNotes(now: Date, windowStart: Date, windowEnd: Date): Promise<Candidate[]> {
  let query = supabase
    .from('notes')
    .select('id,family_id,created_by,title,remind_at,remind_repeat,remind_until,remind_offsets')
    .not('remind_at', 'is', null);
  if (FAMILY_FILTER) query = query.eq('family_id', FAMILY_FILTER);
  const { data, error } = await query;
  if (error) throw error;

  const out: Candidate[] = [];
  const nowLocal = toShanghaiParts(now);
  // 逾期记事本提醒也并入每天 09:00 的汇总消息。
  const todayUtc = Date.UTC(nowLocal.year, nowLocal.month - 1, nowLocal.day);
  const catchUpAt = fromShanghaiParts(nowLocal.year, nowLocal.month, nowLocal.day, 9, 0);
  const catchUpDue = isDue(catchUpAt, now, windowStart, windowEnd);

  for (const note of data || []) {
    const base = new Date(note.remind_at);
    if (isNaN(base.getTime())) continue;
    const local = toShanghaiParts(base);
    const offsets = Array.isArray(note.remind_offsets) && note.remind_offsets.length
      ? note.remind_offsets.map(Number).filter((n) => Number.isInteger(n))
      : [0];
    const repeat = note.remind_repeat || 'none';
    const until = note.remind_until ? parseDateParts(note.remind_until) : null;
    const noteDayUtc = Date.UTC(local.year, local.month - 1, local.day);
    const untilEndUtc = until ? Date.UTC(until.year, until.month - 1, until.day) : null;

    // 一次性提醒已过期但还没处理：每天 09:00 汇总里再提醒一次，最长补推 30 天。
    const overdueDays = Math.floor((todayUtc - noteDayUtc) / 86400000);
    if (
      catchUpDue && repeat === 'none' &&
      overdueDays >= 1 && overdueDays <= 30 &&
      (untilEndUtc === null || noteDayUtc <= untilEndUtc)
    ) {
      out.push({
        family_id: note.family_id,
        source: 'note',
        subject_id: note.id,
        occurrence_at: base,
        offset_days: 0,
        reminder_at: catchUpAt,
        title: note.title,
        created_by: note.created_by,
        context: `已逾期 ${overdueDays} 天 · 记事本提醒`,
      });
    }

    if (repeat === 'daily') {
      // 每天一次：对每个「提前 N 天」反推 occurrence，让提醒时间落在今天。
      const baseUtc = Date.UTC(local.year, local.month - 1, local.day);
      for (const offset of offsets) {
        const occurrence = new Date(
          Date.UTC(nowLocal.year, nowLocal.month - 1, nowLocal.day - offset),
        );
        const occurrenceUtc = Date.UTC(
          occurrence.getUTCFullYear(),
          occurrence.getUTCMonth(),
          occurrence.getUTCDate(),
        );
        if (occurrenceUtc < baseUtc) continue;
        if (until) {
          const end = Date.UTC(until.year, until.month - 1, until.day);
          if (occurrenceUtc > end) continue;
        }
        const eventAt = fromShanghaiParts(
          occurrence.getUTCFullYear(),
          occurrence.getUTCMonth() + 1,
          occurrence.getUTCDate(),
          local.hour,
          local.minute,
        );
        const reminderAt = addDays(eventAt, offset);
        if (!isDue(reminderAt, now, windowStart, windowEnd)) continue;
        out.push({
          family_id: note.family_id,
          source: 'note',
          subject_id: note.id,
          occurrence_at: eventAt,
          offset_days: offset,
          reminder_at: reminderAt,
          title: note.title,
          created_by: note.created_by,
          context: offsetLabel(offset) + ' · 每日',
        });
      }
      continue;
    }

    const occurrences: { year: number; month: number; day: number }[] = [];
    if (repeat === 'none') {
      occurrences.push({ year: local.year, month: local.month, day: local.day });
    } else if (repeat === 'monthly') {
      for (let k = -2; k <= 2; k += 1) {
        const anchor = new Date(Date.UTC(nowLocal.year, nowLocal.month - 1 + k, 1));
        const year = anchor.getUTCFullYear();
        const month = anchor.getUTCMonth() + 1;
        occurrences.push({ year, month, day: clampDay(year, month, local.day) });
      }
    } else {
      for (let k = -1; k <= 1; k += 1) {
        const year = nowLocal.year + k;
        occurrences.push({ year, month: local.month, day: clampDay(year, local.month, local.day) });
      }
    }

    for (const occurrence of occurrences) {
      if (until) {
        const occ = Date.UTC(occurrence.year, occurrence.month - 1, occurrence.day);
        const end = Date.UTC(until.year, until.month - 1, until.day);
        if (occ > end) continue;
      }
      const eventAt = fromShanghaiParts(occurrence.year, occurrence.month, occurrence.day, local.hour, local.minute);
      for (const offset of offsets) {
        const reminderAt = addDays(eventAt, offset);
        if (!isDue(reminderAt, now, windowStart, windowEnd)) continue;
        out.push({
          family_id: note.family_id,
          source: 'note',
          subject_id: note.id,
          occurrence_at: eventAt,
          offset_days: offset,
          reminder_at: reminderAt,
          title: note.title,
          created_by: note.created_by,
          context: offsetLabel(offset) +
            (repeat === 'monthly' ? ' · 每月' : repeat === 'yearly' ? ' · 每年' : ''),
        });
      }
    }
  }
  return out;
}

async function collectMembers(now: Date, windowStart: Date, windowEnd: Date): Promise<Candidate[]> {
  let memberQuery = supabase
    .from('family_members')
    .select('id,family_id,name,birthday,birthday_calendar,birthday_is_leap')
    .not('birthday', 'is', null);
  if (FAMILY_FILTER) memberQuery = memberQuery.eq('family_id', FAMILY_FILTER);
  const { data: members, error: memberError } = await memberQuery;
  if (memberError) throw memberError;

  // 小家庭的生日提醒固定发给所有已绑定推送的家人；亲人的关注人在 relatives 里单独配置。

  const { data: plans, error: planError } = await supabase
    .from('member_reminders')
    .select('member_id,offset_days,remind_time,enabled')
    .eq('enabled', true);
  if (planError) throw planError;

  const planByMember: Record<string, any[]> = {};
  for (const row of plans || []) {
    if (!planByMember[row.member_id]) planByMember[row.member_id] = [];
    planByMember[row.member_id].push(row);
  }

  const out: Candidate[] = [];
  const nowLocal = toShanghaiParts(now);
  const defaultPlan = [
    { offset_days: -7, remind_time: '09:00' },
    { offset_days: -1, remind_time: '09:00' },
    { offset_days: 0, remind_time: '09:00' },
  ];

  for (const member of members || []) {
    const birth = parseDateParts(member.birthday);
    const plan = planByMember[member.id] && planByMember[member.id].length
      ? planByMember[member.id]
      : defaultPlan;
    const lunar = member.birthday_calendar === 'lunar';

    for (let k = -1; k <= 1; k += 1) {
      const targetYear = nowLocal.year + k;
      const solar = lunar
        ? lunarToSolar(targetYear, birth.month, birth.day, !!member.birthday_is_leap)
        : { year: targetYear, month: birth.month, day: clampDay(targetYear, birth.month, birth.day) };
      if (!solar) continue;

      for (const row of plan) {
        const offset = Number(row.offset_days || 0);
        const time = parseTime(row.remind_time);
        const eventAt = fromShanghaiParts(solar.year, solar.month, solar.day, time.hour, time.minute);
        const reminderAt = addDays(eventAt, offset);
        if (!isDue(reminderAt, now, windowStart, windowEnd)) continue;
        out.push({
          family_id: member.family_id,
          source: 'member',
          subject_id: member.id,
          occurrence_at: eventAt,
          offset_days: offset,
          reminder_at: reminderAt,
          title: `${member.name} 的生日`,
          context: offsetLabel(offset),
        });
      }
    }
  }
  return out;
}

// 亲人只用于生日提醒：不是家庭成员，但会按各自关注人推送。
async function collectRelatives(now: Date, windowStart: Date, windowEnd: Date): Promise<Candidate[]> {
  let query = supabase
    .from('relatives')
    .select('id,family_id,name,birthday,birthday_calendar,birthday_is_leap,push_member_ids,reminder_offsets,remind_time');
  if (FAMILY_FILTER) query = query.eq('family_id', FAMILY_FILTER);
  const { data, error } = await query;
  if (error) {
    if (/does not exist|Could not find the table|schema cache/i.test(error.message || '')) return [];
    throw error;
  }

  const out: Candidate[] = [];
  const nowLocal = toShanghaiParts(now);
  for (const relative of data || []) {
    const birth = parseDateParts(relative.birthday);
    const lunar = relative.birthday_calendar === 'lunar';
    const targets = Array.isArray(relative.push_member_ids)
      ? relative.push_member_ids.filter(Boolean).map(String)
      : [];
    const offsets = Array.isArray(relative.reminder_offsets) && relative.reminder_offsets.length
      ? relative.reminder_offsets
        .map(Number)
        .filter((n) => Number.isInteger(n) && n <= 0 && n >= -365)
      : [-7, -1, 0];
    const time = parseTime(relative.remind_time);

    for (let k = -1; k <= 1; k += 1) {
      const targetYear = nowLocal.year + k;
      const solar = lunar
        ? lunarToSolar(targetYear, birth.month, birth.day, !!relative.birthday_is_leap)
        : { year: targetYear, month: birth.month, day: clampDay(targetYear, birth.month, birth.day) };
      if (!solar) continue;

      for (const offset of (offsets.length ? offsets : [-7, -1, 0])) {
        const eventAt = fromShanghaiParts(solar.year, solar.month, solar.day, time.hour, time.minute);
        const reminderAt = addDays(eventAt, offset);
        if (!isDue(reminderAt, now, windowStart, windowEnd)) continue;
        out.push({
          family_id: relative.family_id,
          source: 'member',
          subject_id: relative.id,
          target_member_ids: targets.length ? targets : null,
          occurrence_at: eventAt,
          offset_days: offset,
          reminder_at: reminderAt,
          title: `${relative.name} 的生日`,
          context: offsetLabel(offset) + ' · 亲人',
        });
      }
    }
  }
  return out;
}

async function collectAssets(now: Date, windowStart: Date, windowEnd: Date): Promise<Candidate[]> {
  let query = supabase
    .from('assets')
    .select('id,family_id,title,expires_on')
    .not('expires_on', 'is', null);
  if (FAMILY_FILTER) query = query.eq('family_id', FAMILY_FILTER);
  const { data, error } = await query;
  if (error) throw error;

  // 家庭可以关闭“到期提醒”。
  const disabledFamilies = new Set<string>();
  const settingsResult = await supabase
    .from('family_settings')
    .select('family_id')
    .eq('expiry_reminder', false);
  if (!settingsResult.error) {
    for (const row of settingsResult.data || []) disabledFamilies.add(String(row.family_id));
  } else if (!/does not exist|Could not find the table|schema cache/i.test(settingsResult.error.message || '')) {
    throw settingsResult.error;
  }

  const out: Candidate[] = [];
  for (const asset of data || []) {
    if (disabledFamilies.has(String(asset.family_id))) continue;
    const exp = parseDateParts(asset.expires_on);
    const eventAt = fromShanghaiParts(exp.year, exp.month, exp.day, 9, 0);
    for (const offset of [-30, -1, 0]) {
      const reminderAt = addDays(eventAt, offset);
      if (!isDue(reminderAt, now, windowStart, windowEnd)) continue;
      out.push({
        family_id: asset.family_id,
        source: 'asset',
        subject_id: asset.id,
        occurrence_at: eventAt,
        offset_days: offset,
        reminder_at: reminderAt,
        title: asset.title,
        context: offsetLabel(offset) + '到期',
      });
    }
  }
  return out;
}

// 疫苗 / 儿保：按孩子生日和已记录的接种数据推算，提前 1 周生成待办推送。
async function collectHealth(now: Date, windowStart: Date, windowEnd: Date): Promise<Candidate[]> {
  let memberQuery = supabase
    .from('family_members')
    .select('id,family_id,name,birthday,birthday_calendar,birthday_is_leap,is_child')
    .eq('is_child', true)
    .not('birthday', 'is', null);
  if (FAMILY_FILTER) memberQuery = memberQuery.eq('family_id', FAMILY_FILTER);
  const { data: members, error: memberError } = await memberQuery;
  if (memberError) throw memberError;
  if (!members || !members.length) return [];

  const memberIds = members.map((member: any) => member.id);
  const { data: records, error: recordError } = await supabase
    .from('child_health_events')
    .select('member_id,kind,title,dose')
    .in('member_id', memberIds);
  if (recordError) {
    // 数据表是后加的：还没迁移时不影响其它提醒。
    if (/does not exist|Could not find the table|schema cache/i.test(recordError.message || '')) return [];
    throw recordError;
  }

  const done = new Set<string>();
  for (const row of records || []) {
    done.add(row.kind === 'checkup'
      ? `checkup:${row.title}`
      : `vaccine:${normalizeVaccineName(row.title)}#${row.dose || 1}`);
  }

  // 在应用里选了「暂不接种/暂不体检」的项目不再推送。
  const dismissed = new Set<string>();
  const dismissalResult = await supabase
    .from('child_health_dismissals')
    .select('member_id,kind,title,dose');
  if (!dismissalResult.error) {
    for (const row of dismissalResult.data || []) {
      dismissed.add(`${row.member_id}:${row.kind}:${row.title}#${row.dose || 1}`);
    }
  } else if (!/does not exist|Could not find the table|schema cache/i.test(dismissalResult.error.message || '')) {
    throw dismissalResult.error;
  }

  const items: { kind: 'vaccine' | 'checkup'; title: string; dose: number | null; months: number }[] = [];
  for (const group of NIP_VACCINE_PLAN) {
    for (const dose of group.doses) {
      items.push({ kind: 'vaccine', title: group.title, dose: dose.dose, months: dose.months });
    }
  }
  for (const checkup of CHECKUP_PLAN) {
    items.push({ kind: 'checkup', title: checkup.title, dose: null, months: checkup.months });
  }

  const todayParts = toShanghaiParts(now);
  // 逾期补推固定在每天 09:00 发一次，和普通提醒的时间保持一致。
  const todayReminder = fromShanghaiParts(todayParts.year, todayParts.month, todayParts.day, 9, 0);
  const catchUpDue = isDue(todayReminder, now, windowStart, windowEnd);

  const out: Candidate[] = [];
  for (const member of members) {
    const birth = parseDateParts(member.birthday);
    let solar = { year: birth.year, month: birth.month, day: birth.day };
    if (member.birthday_calendar === 'lunar') {
      const converted = lunarToSolar(birth.year, birth.month, birth.day, !!member.birthday_is_leap);
      if (!converted) continue;
      solar = converted;
    }

    for (const item of items) {
      const key = item.kind === 'checkup'
        ? `checkup:${item.title}`
        : `vaccine:${item.title}#${item.dose || 1}`;
      if (done.has(key)) continue;
      if (dismissed.has(`${member.id}:${item.kind}:${item.title}#${item.dose || 1}`)) continue;

      const due = addMonthsToParts(solar.year, solar.month, solar.day, item.months);
      const occurrenceAt = fromShanghaiParts(due.year, due.month, due.day, 9, 0);
      const label = item.kind === 'checkup'
        ? item.title
        : `${item.title}${item.dose ? ` 第 ${item.dose} 剂` : ''}`;
      const subjectId = healthSubjectId(`${member.id}:${key}`);

      const overdueDays = Math.round(
        (Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day) -
          Date.UTC(due.year, due.month - 1, due.day)) / 86400000,
      );
      if (overdueDays > 0) {
        // 已过预定日期但还没记录：全部并入当天 09:00 的汇总消息。
        // 发送环节按接收人按天去重，同一项一天只会出现一次。
        if (!catchUpDue) continue;
        out.push({
          family_id: member.family_id,
          source: 'health',
          subject_id: subjectId,
          occurrence_at: occurrenceAt,
          offset_days: 0,
          reminder_at: todayReminder,
          title: `${member.name} · ${label}`,
          context: `已到期 ${overdueDays} 天 · ` + (item.kind === 'checkup' ? '儿保体检' : '疫苗接种'),
        });
        continue;
      }

      const reminderAt = addDays(occurrenceAt, -7);
      if (!isDue(reminderAt, now, windowStart, windowEnd)) continue;

      out.push({
        family_id: member.family_id,
        source: 'health',
        subject_id: subjectId,
        occurrence_at: occurrenceAt,
        offset_days: -7,
        reminder_at: reminderAt,
        title: `${member.name} · ${label}`,
        context: '提前 1 周 · ' + formatShanghaiDay(occurrenceAt) + (item.kind === 'checkup' ? ' 儿保体检' : ' 接种'),
      });
    }
  }
  return out;
}

// 微信通知标题只露出约 14 个字；每条提醒单独发一条，
// 标题只写这一条的主语和逾期天数，正文给完整信息。
const TITLE_LIMIT = 14;
// Server酱免费版每个 SendKey 每天 5 条。当天第 5 条改为维护提醒，
// 把没来得及单独发的提醒汇总在正文里，避免静默丢提醒。
const DAILY_PUSH_LIMIT = 5;

function clipTitle(text: string, max: number): string {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (max <= 0) return '';
  if (value.length <= max) return value;
  return value.slice(0, Math.max(0, max - 1)) + '…';
}

// 以事件发生日计算逾期天数；生日、未来事件返回 0。
function overdueDays(item: Candidate, now: Date): number {
  const occ = toShanghaiParts(item.occurrence_at);
  const cur = toShanghaiParts(now);
  const occUtc = Date.UTC(occ.year, occ.month - 1, occ.day);
  const todayUtc = Date.UTC(cur.year, cur.month - 1, cur.day);
  return Math.max(0, Math.round((todayUtc - occUtc) / 86400000));
}

// 同一紧急程度下，健康 / 到期优先于生日，记事本最后。
function sourceRank(source: Candidate['source']): number {
  if (source === 'health') return 0;
  if (source === 'asset') return 1;
  if (source === 'member') return 2;
  return 3;
}

function sortByUrgency(items: Candidate[], now: Date): Candidate[] {
  return items.slice().sort((a, b) => {
    const diff = overdueDays(b, now) - overdueDays(a, now);
    return diff !== 0 ? diff : sourceRank(a.source) - sourceRank(b.source);
  });
}

// 标题里最短的主语：孩子体检 → 诺诺体检；亲人生日 → 麻麻生日。
function shortLead(item: Candidate): string {
  const title = safeText(item.title);
  if (item.source === 'health') {
    const parts = title.split('·');
    const name = (parts.length > 1 ? parts[0] : '').trim();
    if (!name) return title;
    return name + (/体检/.test(title + item.context) ? '体检' : '疫苗');
  }
  if (item.source === 'member') {
    return title.replace(/\s*的生日\s*$/, '') + '生日';
  }
  return title;
}

function isTodayEvent(item: Candidate, now: Date): boolean {
  const occ = toShanghaiParts(item.occurrence_at);
  const cur = toShanghaiParts(now);
  return occ.year === cur.year && occ.month === cur.month && occ.day === cur.day;
}

function buildTitle(item: Candidate, now: Date): string {
  const days = overdueDays(item, now);
  // 逾期给天数；资料当天到期给「到期」；其余只给主语。
  const status = days > 0
    ? `逾期${days}天`
    : (item.source === 'asset' && isTodayEvent(item, now) ? '到期' : '');
  // 先保住状态词，再用剩余字数截取主语。
  const subject = clipTitle(shortLead(item), Math.max(1, TITLE_LIMIT - status.length));
  return clipTitle(subject + status, TITLE_LIMIT);
}

function buildItemDigest(item: Candidate): string {
  let content = `### ${safeText(item.title)}\n` +
    `- 提醒时间：${formatShanghai(item.reminder_at)}\n` +
    `- ${safeText(item.context)}`;
  if (APP_URL) content += `\n\n[打开家序](${APP_URL})`;
  return content;
}

// 当日额度用完时的第 5 条：列出剩余提醒，提示维护。
function buildLimitTitle(): string {
  return `推送已达${DAILY_PUSH_LIMIT}条·请维护`;
}

function buildLimitDigest(items: Candidate[]): string {
  let content = `今日微信推送已达 ${DAILY_PUSH_LIMIT} 条上限，剩余 ${items.length} 条提醒未单独发送：\n\n`;
  for (const item of items) {
    content += `- **${safeText(item.title)}**（${safeText(item.context)}）\n`;
  }
  if (APP_URL) content += `\n[打开家序](${APP_URL})`;
  return content;
}

// 当天已经发过多少条（按发送批次计；老版本合并摘要算一条）。
async function countSentToday(recipientKey: string, now: Date): Promise<number> {
  const parts = toShanghaiParts(now);
  const dayStart = fromShanghaiParts(parts.year, parts.month, parts.day, 0, 0);
  const { data, error } = await supabase
    .from('reminder_deliveries')
    .select('sent_at')
    .eq('channel', 'serverchan')
    .eq('recipient_key', recipientKey)
    .gte('sent_at', dayStart.toISOString());
  if (error) throw error;
  const stamps = new Set((data || []).map((row: any) => String(row.sent_at).slice(0, 19)));
  return stamps.size;
}

async function deliverIndividually(
  sendKey: string,
  candidates: Candidate[],
  recipientKey: string,
  now: Date,
): Promise<number> {
  if (!candidates.length) return 0;
  const sentToday = await countSentToday(recipientKey, now);
  const remaining = Math.max(0, DAILY_PUSH_LIMIT - sentToday);
  if (remaining <= 0) return 0;

  let covered = 0;
  const sendOne = async (item: Candidate) => {
    try {
      await sendServerChan(sendKey, buildTitle(item, now), buildItemDigest(item));
      await recordDeliveries([item], 'serverchan', recipientKey);
      covered += 1;
    } catch (error) {
      console.error('[push-reminders] 单条推送失败', recipientKey, item.source, item.subject_id, error);
    }
  };

  if (candidates.length <= remaining) {
    for (const item of candidates) await sendOne(item);
    return covered;
  }

  // 超过当天剩余额度：前面的单独发，最后一条额度留给维护提醒。
  const direct = candidates.slice(0, Math.max(0, remaining - 1));
  const rest = candidates.slice(direct.length);
  for (const item of direct) await sendOne(item);
  try {
    await sendServerChan(sendKey, buildLimitTitle(), buildLimitDigest(rest));
    // 剩余项已在维护消息正文里列出，记为已推送，避免下一次 cron 反复重试。
    await recordDeliveries(rest, 'serverchan', recipientKey);
    covered += rest.length;
  } catch (error) {
    console.error('[push-reminders] 维护提醒发送失败', recipientKey, error);
  }
  return covered;
}

async function loadSent(channel: string, from: Date, to: Date, recipientKey: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('reminder_deliveries')
    .select('source,subject_id,reminder_at')
    .eq('channel', channel)
    .eq('recipient_key', recipientKey)
    .gte('reminder_at', from.toISOString())
    .lte('reminder_at', to.toISOString());
  if (error) throw error;
  return new Set((data || []).map((row) =>
    `${row.source}:${row.subject_id}:${new Date(row.reminder_at).toISOString()}`));
}

// 逾期补推按接收人按天去重：同一项（疫苗/体检）每天只提醒一次。
async function loadTodayHealthSubjects(recipientKey: string, now: Date): Promise<Set<string>> {
  const parts = toShanghaiParts(now);
  const dayStart = fromShanghaiParts(parts.year, parts.month, parts.day, 0, 0);
  const { data, error } = await supabase
    .from('reminder_deliveries')
    .select('subject_id')
    .eq('channel', 'serverchan')
    .eq('source', 'health')
    .eq('recipient_key', recipientKey)
    .gte('sent_at', dayStart.toISOString());
  if (error) throw error;
  return new Set((data || []).map((row: any) => String(row.subject_id)));
}

async function recordDeliveries(items: Candidate[], channel: string, recipientKey: string) {
  const { error } = await supabase.from('reminder_deliveries').upsert(
    items.map((item) => ({
      family_id: item.family_id,
      source: item.source,
      subject_id: item.subject_id,
      occurrence_at: item.occurrence_at.toISOString(),
      offset_days: item.offset_days,
      reminder_at: item.reminder_at.toISOString(),
      title: item.title,
      channel,
      recipient_key: recipientKey,
    })),
    {
      onConflict: 'channel,source,subject_id,reminder_at,recipient_key',
      ignoreDuplicates: true,
    },
  );
  if (error) console.error('[push-reminders] 写入推送记录失败', error);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  if (!CRON_SECRET) return json({ error: 'CRON_SECRET_NOT_CONFIGURED' }, 500);

  const secret = req.headers.get('x-cron-secret') || '';
  if (secret !== CRON_SECRET) return json({ error: 'UNAUTHORIZED' }, 401);

  try {
    const now = new Date();
    // 按提醒时间前后 15 分钟投递，不再攒到 09:00 的当天摘要。
    const windowStart = new Date(now.getTime() - 15 * 60 * 1000);
    const windowEnd = new Date(now.getTime() + 15 * 60 * 1000);

    let bindings: any[] = [];
    const bindingsResult = await supabase
      .from('push_bindings')
      .select('member_id,family_id,send_key')
      .eq('enabled', true)
      .not('member_id', 'is', null);
    if (bindingsResult.error) {
      if (!/does not exist|Could not find the table|schema cache/i.test(bindingsResult.error.message || '')) {
        throw bindingsResult.error;
      }
    } else {
      bindings = bindingsResult.data || [];
    }

    if (!bindings.length && !SERVERCHAN_KEY) {
      return json({ error: 'PUSH_PROVIDER_NOT_CONFIGURED' }, 500);
    }

    const [notes, members, relativesDue, assets, health] = await Promise.all([
      collectNotes(now, windowStart, windowEnd),
      collectMembers(now, windowStart, windowEnd),
      collectRelatives(now, windowStart, windowEnd),
      collectAssets(now, windowStart, windowEnd),
      collectHealth(now, windowStart, windowEnd),
    ]);
    const seenCandidates = new Set<string>();
    const allCandidates = [...notes, ...members, ...relativesDue, ...assets, ...health]
      .sort((a, b) => a.reminder_at.getTime() - b.reminder_at.getTime())
      .filter((item) => {
        // 「每日 + 多个提前项」可能在同一个提醒时间生成多条重复候选，这里按去重键合并。
        const key = candidateKey(item);
        if (seenCandidates.has(key)) return false;
        seenCandidates.add(key);
        return true;
      });

    if (bindings.length) {
      const { data: memberRows, error: memberError } = await supabase
        .from('family_members')
        .select('id,family_id,linked_user_id,in_household')
        .not('linked_user_id', 'is', null);
      if (memberError) throw memberError;
      const memberById = new Map((memberRows || []).map((m) => [m.id, m]));

      let total = 0;
      for (const binding of bindings) {
        const member = memberById.get(binding.member_id);
        // 只有小家庭成员接收推送；亲人只作为生日提醒对象。
        if (member && member.in_household === false) continue;
        const notesForMember = member && member.linked_user_id
          ? allCandidates.filter((item) =>
            item.source === 'note' &&
            item.family_id === binding.family_id &&
            item.created_by === member.linked_user_id)
          : [];
        const general = allCandidates.filter((item) =>
          (item.source === 'member' || item.source === 'asset' || item.source === 'health') &&
          item.family_id === binding.family_id);
        const recipientCandidates = [...notesForMember, ...general]
          .sort((a, b) => a.reminder_at.getTime() - b.reminder_at.getTime());
        if (!recipientCandidates.length) continue;

        const sentKeys = await loadSent(
          'serverchan',
          new Date(now.getTime() - 86400000),
          new Date(now.getTime() + 86400000),
          String(binding.member_id),
        );
        const recentHealth = await loadTodayHealthSubjects(String(binding.member_id), now);
        const due = recipientCandidates.filter((item) => {
          if (sentKeys.has(candidateKey(item))) return false;
          if (item.source === 'health' && recentHealth.has(String(item.subject_id))) return false;
          // 生日提醒可按成员指定收件人；未指定则发给所有绑定成员。
          if (item.target_member_ids && item.target_member_ids.length &&
              !item.target_member_ids.includes(String(binding.member_id))) {
            return false;
          }
          return true;
        });
        if (!due.length) continue;

        // 每条单独发；单个成员的 SendKey 失效不能中断其他人的推送。
        try {
          total += await deliverIndividually(
            binding.send_key,
            sortByUrgency(due, now),
            String(binding.member_id),
            now,
          );
        } catch (sendError) {
          console.error('[push-reminders] 成员推送失败', binding.member_id, sendError);
        }
      }
      return json({ sent: total > 0, provider: 'serverchan', count: total });
    }

    // 兼容旧的单 SendKey 模式
    if (!allCandidates.length) return json({ sent: false, count: 0, provider: 'serverchan' });
    const sentKeys = await loadSent(
      'serverchan',
      new Date(now.getTime() - 86400000),
      new Date(now.getTime() + 86400000),
      'legacy',
    );
    const recentHealth = await loadTodayHealthSubjects('legacy', now);
    const due = allCandidates.filter((item) =>
      !sentKeys.has(candidateKey(item)) &&
      !(item.source === 'health' && recentHealth.has(String(item.subject_id))));
    if (!due.length) return json({ sent: false, count: 0, skipped: allCandidates.length, provider: 'serverchan' });

    const covered = await deliverIndividually(
      SERVERCHAN_KEY,
      sortByUrgency(due, now),
      'legacy',
      now,
    );
    return json({ sent: covered > 0, provider: 'serverchan', count: covered });
  } catch (error) {
    console.error('[push-reminders]', error);
    return json({ error: String(error?.message || error) }, 500);
  }
});
