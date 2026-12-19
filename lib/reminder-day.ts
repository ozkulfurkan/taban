// Hatırlatıcı yardımcıları (saf modül, testli; mobil de @shared ile kullanır).
// Hatırlatıcı bir güne bağlıdır; o gün Türkiye saatiyle öğlen 12:00 olarak saklanır ki saat dilimi kayması günü değiştirmesin.
import { TR_OFFSET_MS, trDayStart } from './order-due';

/** "2026-12-24" → o günün TR 12:00'ı (UTC 09:00). Geçersizse null. */
export function reminderDueDate(input: unknown): Date | null {
  if (typeof input !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const t = Date.UTC(y, mo - 1, d, 12) - TR_OFFSET_MS;
  const dt = new Date(t);
  const back = new Date(t + TR_OFFSET_MS);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return dt;
}

/** Kaydın TR günü "YYYY-MM-DD" (tarih alanına koymak için) */
export function reminderDayKey(due: Date | string): string {
  return new Date(new Date(due).getTime() + TR_OFFSET_MS).toISOString().slice(0, 10);
}

/** "24.12.2026" */
export function reminderDayLabel(due: Date | string): string {
  return reminderDayKey(due).split('-').reverse().join('.');
}

export type ReminderBucket = 'overdue' | 'today' | 'week' | 'later';

/** Geciken / bugün / önümüzdeki 7 gün / daha sonra (TR günü) */
export function reminderBucket(due: Date | string, now = new Date()): ReminderBucket {
  const d = new Date(due);
  if (d < trDayStart(now)) return 'overdue';
  if (d < trDayStart(now, 1)) return 'today';
  if (d < trDayStart(now, 8)) return 'week';
  return 'later';
}

/** Bildirim zamanı gelmiş mi: tarihi bugün (TR) ya da önce, tamamlanmamış ve daha önce bildirilmemiş */
export function reminderIsDue(r: { dueDate: Date | string; doneAt?: Date | string | null; notifiedAt?: Date | string | null }, now = new Date()) {
  return !r.doneAt && !r.notifiedAt && new Date(r.dueDate) < trDayStart(now, 1);
}

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Bildirim metni: "Yıldız Spor: 12.500,00 TRY ödeme sözü — Pazartesi arayacak" */
export function reminderPushBody(r: { partyName?: string | null; amount?: number | null; currency?: string | null; note: string }) {
  const head = [r.partyName?.trim(), r.amount && r.amount > 0 ? `${fmt(r.amount)} ${r.currency || 'TRY'} ödeme sözü` : null].filter(Boolean).join(': ');
  const note = r.note.trim();
  if (!head) return note;
  return note ? `${head} — ${note}` : head;
}

/** Mobil ekran yolu: bildirime dokununca cari detayı açılır (web karşılığı lib/notification-link.ts'te) */
export function reminderUrl(r: { customerId?: string | null; supplierId?: string | null }): string | undefined {
  if (r.customerId) return `/cariler/customer/${r.customerId}`;
  if (r.supplierId) return `/cariler/supplier/${r.supplierId}`;
  return undefined;
}
