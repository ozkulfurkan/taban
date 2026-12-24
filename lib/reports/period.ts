// Rapor dönemleri: önayarlar (İstanbul takvimi) ve aynı uzunluktaki önceki dönem. Tarihler YYYY-MM-DD.
const DAY = 86_400_000;
const ISTANBUL = 3 * 60 * 60 * 1000;

export const PERIOD_PRESETS = [
  { key: 'today', label: 'Bugün' },
  { key: 'week', label: 'Bu hafta' },
  { key: 'month', label: 'Bu ay' },
  { key: 'lastMonth', label: 'Geçen ay' },
  { key: 'quarter', label: 'Bu çeyrek' },
  { key: 'year', label: 'Bu yıl' },
  { key: 'lastYear', label: 'Geçen yıl' },
  { key: 'custom', label: 'Özel' },
] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number]['key'];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));

/** İstanbul'a göre bugün */
export function istanbulToday(now = new Date()) {
  return iso(new Date(now.getTime() + ISTANBUL));
}

export function presetRange(preset: PeriodPreset, now = new Date()): { from: string; to: string } {
  const t = new Date(`${istanbulToday(now)}T00:00:00Z`);
  const y = t.getUTCFullYear(), m = t.getUTCMonth();
  switch (preset) {
    case 'today': return { from: iso(t), to: iso(t) };
    case 'week': { const wd = (t.getUTCDay() + 6) % 7; return { from: iso(new Date(t.getTime() - wd * DAY)), to: iso(t) }; } // Pazartesi
    case 'lastMonth': return { from: iso(utc(y, m - 1, 1)), to: iso(utc(y, m, 0)) };
    case 'quarter': return { from: iso(utc(y, Math.floor(m / 3) * 3, 1)), to: iso(t) };
    case 'year': return { from: iso(utc(y, 0, 1)), to: iso(t) };
    case 'lastYear': return { from: iso(utc(y - 1, 0, 1)), to: iso(utc(y - 1, 11, 31)) };
    case 'month': case 'custom': default: return { from: iso(utc(y, m, 1)), to: iso(t) };
  }
}

/** Aynı uzunlukta hemen önceki dönem */
export function previousRange(from: string, to: string) {
  const f = new Date(`${from}T00:00:00Z`).getTime();
  const t = new Date(`${to}T00:00:00Z`).getTime();
  const len = Math.round((t - f) / DAY) + 1;
  return { from: iso(new Date(f - len * DAY)), to: iso(new Date(f - DAY)) };
}

/** Gün sayısına göre varsayılan trend gruplaması */
export function defaultBucket(from: string, to: string): 'day' | 'week' | 'month' {
  const days = Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / DAY) + 1;
  return days <= 31 ? 'day' : days <= 120 ? 'week' : 'month';
}

export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

// ---- Ay seçimi (YYYY-MM) ----
export const isMonth = (s: unknown): s is string => typeof s === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(s);
export const thisMonth = (now = new Date()) => istanbulToday(now).slice(0, 7);
export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split('-').map(Number);
  return iso(utc(y, m - 1 + by, 1)).slice(0, 7);
}
export function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number);
  return { from: `${month}-01`, to: iso(utc(y, m, 0)) };
}
export const monthLabel = (month: string) =>
  new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
