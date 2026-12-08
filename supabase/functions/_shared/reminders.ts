// @ts-nocheck
// 家序 · 提醒推送共用工具
// 所有时间按 Asia/Shanghai（UTC+8，无夏令时）计算。

export const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toShanghaiParts(date: Date) {
  const d = new Date(date.getTime() + SHANGHAI_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

export function fromShanghaiParts(year: number, month: number, day: number, hour = 9, minute = 0): Date {
  return new Date(Date.UTC(year, month - 1, day, hour - 8, minute, 0, 0));
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86400000);
}

export function parseDateParts(iso: string) {
  const [year, month, day] = String(iso).split('-').map(Number);
  return { year, month, day };
}

export function clampDay(year: number, month: number, day: number): number {
  const max = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Math.min(day, max);
}

const WEEK_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function formatShanghai(date: Date): string {
  const p = toShanghaiParts(date);
  const week = WEEK_CN[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()];
  return `${p.month} 月 ${p.day} 日 ${week} ${pad(p.hour)}:${pad(p.minute)}`;
}

export function formatShanghaiDay(date: Date): string {
  const p = toShanghaiParts(date);
  const week = WEEK_CN[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()];
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${week}`;
}

export function offsetLabel(offset: number): string {
  if (offset === 0) return '当天';
  if (offset === -1) return '提前 1 天';
  if (offset === -3) return '提前 3 天';
  if (offset === -7) return '提前 1 周';
  if (offset === -30) return '提前 30 天';
  return `提前 ${Math.abs(offset)} 天`;
}

export function isDue(
  at: Date,
  now: Date,
  windowStart: Date,
  windowEnd: Date = new Date(now.getTime() + 60 * 1000),
): boolean {
  return at.getTime() >= windowStart.getTime() && at.getTime() <= windowEnd.getTime();
}

export function safeText(value: unknown): string {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').replace(/</g, '‹').replace(/>/g, '›').trim();
}
