// @ts-nocheck
// 家序 · 儿童疫苗 / 儿保计划（服务端版，与 assets/app.js 的展示规则一致）
// 推送只覆盖免疫规划疫苗和儿保体检；自费可选疫苗留在应用内提示。

export type VaccineDose = { dose: number; months: number };
export type VaccineGroup = { title: string; doses: VaccineDose[] };

// 2025 版程序：百白破改为 2/4/6/18 月龄 + 6 岁；脊灰 2/3 月龄 IPV、4 月龄和 4 岁 bOPV。
export const NIP_VACCINE_PLAN: VaccineGroup[] = [
  { title: '乙肝疫苗', doses: [{ dose: 1, months: 0 }, { dose: 2, months: 1 }, { dose: 3, months: 6 }] },
  { title: '卡介苗', doses: [{ dose: 1, months: 0 }] },
  { title: '脊灰疫苗', doses: [{ dose: 1, months: 2 }, { dose: 2, months: 3 }, { dose: 3, months: 4 }, { dose: 4, months: 48 }] },
  { title: '百白破疫苗', doses: [{ dose: 1, months: 2 }, { dose: 2, months: 4 }, { dose: 3, months: 6 }, { dose: 4, months: 18 }, { dose: 5, months: 72 }] },
  { title: '麻腮风疫苗', doses: [{ dose: 1, months: 8 }, { dose: 2, months: 18 }] },
  { title: '乙脑减毒疫苗', doses: [{ dose: 1, months: 8 }, { dose: 2, months: 24 }] },
  { title: 'A群流脑疫苗', doses: [{ dose: 1, months: 6 }, { dose: 2, months: 9 }] },
  { title: 'A+C群流脑疫苗', doses: [{ dose: 1, months: 36 }, { dose: 2, months: 72 }] },
  { title: '甲肝减毒疫苗', doses: [{ dose: 1, months: 18 }] },
];

export const CHECKUP_PLAN: { title: string; months: number }[] = [
  { title: '满月体检', months: 1 },
  { title: '3 月龄体检', months: 3 },
  { title: '6 月龄体检', months: 6 },
  { title: '8 月龄体检', months: 8 },
  { title: '12 月龄体检', months: 12 },
  { title: '18 月龄体检', months: 18 },
  { title: '2 岁体检', months: 24 },
  { title: '2 岁半体检', months: 30 },
  { title: '3 岁体检', months: 36 },
  { title: '4 岁体检', months: 48 },
  { title: '5 岁体检', months: 60 },
  { title: '6 岁体检', months: 72 },
];

// 接种证上的名称可能带厂家工艺，例如「脊灰灭活疫苗(Sabin株)」；
// 与计划里的类别名对齐，避免误判为漏种。
export function normalizeVaccineName(title: string): string {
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

export function addMonthsToParts(year: number, month: number, day: number, months: number) {
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const y = target.getUTCFullYear();
  const m = target.getUTCMonth() + 1;
  const max = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { year: y, month: m, day: Math.min(day, max) };
}

// reminder_deliveries.subject_id 是 uuid；把「孩子 + 疫苗/体检项」哈希成稳定的 uuid，
// 保证同一个提醒每次运行得到相同的去重键。
export function healthSubjectId(key: string): string {
  const bytes = new Uint8Array(16);
  const seeds = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
  for (let i = 0; i < 4; i += 1) {
    let h = seeds[i] >>> 0;
    for (let j = 0; j < key.length; j += 1) {
      h ^= key.charCodeAt(j);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995) >>> 0;
    h ^= h >>> 15;
    for (let b = 0; b < 4; b += 1) bytes[i * 4 + b] = (h >>> (b * 8)) & 0xff;
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
