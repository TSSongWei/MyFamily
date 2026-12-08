// @ts-nocheck
// 家序 · 定时推送家庭提醒到 Server酱
// 由 pg_cron / Supabase Cron 调用，请求头带 x-cron-secret。
import { createClient } from 'npm:@supabase/supabase-js@2';
import solarLunarPkg from 'npm:solarlunar@3.1.0';
import {
  addDays,
  clampDay,
  formatShanghai,
  fromShanghaiParts,
  isDue,
  offsetLabel,
  parseDateParts,
  safeText,
  toShanghaiParts,
} from '../_shared/reminders.ts';
import { sendServerChan } from '../_shared/serverchan.ts';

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
  source: 'note' | 'member' | 'asset';
  subject_id: string;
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

  for (const note of data || []) {
    const base = new Date(note.remind_at);
    if (isNaN(base.getTime())) continue;
    const local = toShanghaiParts(base);
    const offsets = Array.isArray(note.remind_offsets) && note.remind_offsets.length
      ? note.remind_offsets.map(Number).filter((n) => Number.isInteger(n))
      : [0];
    const repeat = note.remind_repeat || 'none';
    const until = note.remind_until ? parseDateParts(note.remind_until) : null;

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

async function collectAssets(now: Date, windowStart: Date, windowEnd: Date): Promise<Candidate[]> {
  let query = supabase
    .from('assets')
    .select('id,family_id,title,expires_on')
    .not('expires_on', 'is', null);
  if (FAMILY_FILTER) query = query.eq('family_id', FAMILY_FILTER);
  const { data, error } = await query;
  if (error) throw error;

  const out: Candidate[] = [];
  for (const asset of data || []) {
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

// Server酱标题上限约 32 字；把具体内容放进标题，
// 这样即使不点开详情，微信通知里也能直接看到提醒的是什么。
const TITLE_LIMIT = 32;

function clipTitle(text: string, max: number): string {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (max <= 0) return '';
  if (value.length <= max) return value;
  return value.slice(0, Math.max(0, max - 1)) + '…';
}

function buildTitle(candidates: Candidate[]): string {
  const first = candidates[0];
  const label = safeText(first?.title || '家庭提醒');
  if (candidates.length <= 1) {
    return `家序 · ${clipTitle(label, TITLE_LIMIT - '家序 · '.length)}`;
  }
  const suffix = ` 等 ${candidates.length} 条`;
  return `家序 · ${clipTitle(label, TITLE_LIMIT - '家序 · '.length - suffix.length)}${suffix}`;
}

function buildDigest(candidates: Candidate[]): string {
  const groups = new Map<string, Candidate[]>();
  for (const item of candidates) {
    const key = formatShanghai(item.reminder_at);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  let content = `今天共有 **${candidates.length}** 条提醒：\n\n`;
  for (const [label, items] of groups) {
    content += `### ${label}\n`;
    for (const item of items) {
      content += `- **${safeText(item.title)}**（${safeText(item.context)}）\n`;
    }
    content += '\n';
  }
  if (APP_URL) content += `\n[打开家序](${APP_URL})`;
  return content;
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
    const localNow = toShanghaiParts(now);
    if (localNow.hour < 9) return json({ sent: false, reason: 'BEFORE_09_00' });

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

    const dayStart = fromShanghaiParts(localNow.year, localNow.month, localNow.day, 0, 0);
    const dayEnd = fromShanghaiParts(localNow.year, localNow.month, localNow.day, 23, 59);
    const [notes, members, assets] = await Promise.all([
      collectNotes(now, dayStart, dayEnd),
      collectMembers(now, dayStart, dayEnd),
      collectAssets(now, dayStart, dayEnd),
    ]);
    const allCandidates = [...notes, ...members, ...assets]
      .sort((a, b) => a.reminder_at.getTime() - b.reminder_at.getTime());

    if (bindings.length) {
      const { data: memberRows, error: memberError } = await supabase
        .from('family_members')
        .select('id,family_id,linked_user_id')
        .not('linked_user_id', 'is', null);
      if (memberError) throw memberError;
      const memberById = new Map((memberRows || []).map((m) => [m.id, m]));

      let total = 0;
      for (const binding of bindings) {
        const member = memberById.get(binding.member_id);
        const notesForMember = member && member.linked_user_id
          ? allCandidates.filter((item) =>
            item.source === 'note' &&
            item.family_id === binding.family_id &&
            item.created_by === member.linked_user_id)
          : [];
        const general = allCandidates.filter((item) =>
          (item.source === 'member' || item.source === 'asset') &&
          item.family_id === binding.family_id);
        const recipientCandidates = [...notesForMember, ...general]
          .sort((a, b) => a.reminder_at.getTime() - b.reminder_at.getTime());
        if (!recipientCandidates.length) continue;

        const sentKeys = await loadSent(
          'serverchan',
          new Date(dayStart.getTime() - 86400000),
          dayEnd,
          String(binding.member_id),
        );
        const due = recipientCandidates.filter((item) => !sentKeys.has(candidateKey(item)));
        if (!due.length) continue;

        await sendServerChan(
          binding.send_key,
          buildTitle(due),
          buildDigest(due),
        );
        await recordDeliveries(due, 'serverchan', String(binding.member_id));
        total += due.length;
      }
      return json({ sent: total > 0, provider: 'serverchan', count: total });
    }

    // 兼容旧的单 SendKey 模式
    if (!allCandidates.length) return json({ sent: false, count: 0, provider: 'serverchan' });
    const sentKeys = await loadSent('serverchan', new Date(dayStart.getTime() - 86400000), dayEnd, 'legacy');
    const due = allCandidates.filter((item) => !sentKeys.has(candidateKey(item)));
    if (!due.length) return json({ sent: false, count: 0, skipped: allCandidates.length, provider: 'serverchan' });

    await sendServerChan(
      SERVERCHAN_KEY,
      buildTitle(due),
      buildDigest(due),
    );
    await recordDeliveries(due, 'serverchan', 'legacy');
    return json({ sent: true, provider: 'serverchan', count: due.length });
  } catch (error) {
    console.error('[push-reminders]', error);
    return json({ error: String(error?.message || error) }, 500);
  }
});
