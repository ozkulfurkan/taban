// G-27 F-2: termin durumu (Türkiye günü). Saf modül: liste ekranı, panel ve günlük e-posta aynı kuralı kullanır.
export const TR_OFFSET_MS = 3 * 60 * 60 * 1000; // Türkiye sabit UTC+3

/** Türkiye saatine göre günün başlangıcı (UTC Date) */
export function trDayStart(now: Date, addDays = 0) {
  const tr = new Date(now.getTime() + TR_OFFSET_MS);
  return new Date(Date.UTC(tr.getUTCFullYear(), tr.getUTCMonth(), tr.getUTCDate() + addDays) - TR_OFFSET_MS);
}

export type DueState = 'overdue' | 'today' | 'soon' | null;

/** Gecikti / bugün / 2 gün içinde (yarın ya da öbür gün) / yok */
export function dueState(due: string | Date | null | undefined, now = new Date()): DueState {
  if (!due) return null;
  const d = new Date(due);
  if (Number.isNaN(d.getTime())) return null;
  if (d < trDayStart(now)) return 'overdue';
  if (d < trDayStart(now, 1)) return 'today';
  if (d < trDayStart(now, 3)) return 'soon';
  return null;
}

export const DUE_LABEL: Record<Exclude<DueState, null>, string> = { overdue: 'Gecikti', today: 'Bugün', soon: '2 gün içinde' };
