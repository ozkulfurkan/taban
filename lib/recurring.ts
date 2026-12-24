// Tekrarlayan satış (aylık bakım, kira): sıradaki günün hesabı. Saf modül: ekran, sunucu ve test ortak.
export const EVERY_OPTIONS = [
  { months: 1, label: 'Her ay' }, { months: 2, label: '2 ayda bir' }, { months: 3, label: '3 ayda bir' },
  { months: 6, label: '6 ayda bir' }, { months: 12, label: 'Yılda bir' },
] as const;
export const everyLabel = (n: number) => EVERY_OPTIONS.find(o => o.months === n)?.label ?? `${n} ayda bir`;

/** "2027-01-31" + 1 ay, ayın 31'i → "2027-02-28"; sonraki "2027-03-31" (kısa ayda ayın son günü) */
export function nextDay(day: string, everyMonths: number, dayOfMonth: number): string {
  const [y, m] = day.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + everyMonths, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(dayOfMonth, last));
  return first.toISOString().slice(0, 10);
}

export type RecurringState = 'due' | 'waiting' | 'paused' | 'ended';
/** day ve today: "YYYY-MM-DD" (Türkiye günü) */
export function recurringState(r: { active: boolean; nextDay: string; endDay?: string | null }, today: string): RecurringState {
  if (r.endDay && r.nextDay > r.endDay) return 'ended';
  if (!r.active) return 'paused';
  return r.nextDay <= today ? 'due' : 'waiting';
}
