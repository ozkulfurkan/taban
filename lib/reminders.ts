import { prisma } from '@/lib/prisma';
import { pushToUsers } from '@/lib/push';
import { trDayStart } from '@/lib/order-due';
import { reminderPushBody, reminderUrl } from '@/lib/reminder-day';

// Ödeme hatırlatıcıları: API çıktısı ve günlük bildirim (TR 10:00 görevi).

export const reminderInclude = {
  customer: { select: { id: true, name: true } },
  supplier: { select: { id: true, name: true } },
  user: { select: { id: true, name: true } },
} as const;

export type ReminderOut = {
  id: string; dueDate: string; note: string; amount: number | null; currency: string | null;
  customerId: string | null; supplierId: string | null; partyName: string | null;
  userId: string | null; userName: string | null; createdById: string | null; createdByName: string | null;
  doneAt: string | null; notifiedAt: string | null;
};

export function reminderOut(r: any): ReminderOut {
  return {
    id: r.id, dueDate: new Date(r.dueDate).toISOString(), note: r.note, amount: r.amount ?? null, currency: r.currency ?? null,
    customerId: r.customerId ?? null, supplierId: r.supplierId ?? null, partyName: r.customer?.name ?? r.supplier?.name ?? null,
    userId: r.userId ?? null, userName: r.user?.name ?? null, createdById: r.createdById ?? null, createdByName: r.createdByName ?? null,
    doneAt: r.doneAt ? new Date(r.doneAt).toISOString() : null, notifiedAt: r.notifiedAt ? new Date(r.notifiedAt).toISOString() : null,
  };
}

/**
 * Zamanı gelen hatırlatıcıları bildirir: tarihi bugün (TR) ya da önce, tamamlanmamış ve bildirilmemiş olanlar.
 * Atanan kişi yoksa (kullanıcı silinmiş) giren kişiye gider. Her hatırlatıcı bir kez bildirilir (notifiedAt).
 */
export async function sendDueReminders(now = new Date()) {
  const rows = await prisma.reminder.findMany({
    where: { doneAt: null, notifiedAt: null, dueDate: { lt: trDayStart(now, 1) }, company: { deletionScheduledAt: null } },
    include: reminderInclude,
    orderBy: { dueDate: 'asc' },
    take: 1000,
  });
  let sent = 0;
  for (const r of rows) {
    const to = r.userId ?? r.createdById;
    // Önce işaretlenir: gönderim hata verse bile aynı hatırlatıcı ertesi gün tekrar gitmez
    const claimed = await prisma.reminder.updateMany({ where: { id: r.id, notifiedAt: null }, data: { notifiedAt: now } });
    if (!claimed.count || !to) continue;
    await pushToUsers([to], {
      title: 'Ödeme hatırlatıcısı',
      body: reminderPushBody({ partyName: r.customer?.name ?? r.supplier?.name, amount: r.amount, currency: r.currency, note: r.note }),
      url: reminderUrl(r),
    });
    sent++;
  }
  return { due: rows.length, sent };
}

/** Günlük özet e-postası için firmanın bugünkü ve geciken açık hatırlatıcıları */
export async function todaysReminders(companyId: string, now = new Date()) {
  const rows = await prisma.reminder.findMany({
    where: { companyId, doneAt: null, dueDate: { lt: trDayStart(now, 1) } },
    include: reminderInclude,
    orderBy: { dueDate: 'asc' },
    take: 50,
  });
  const today = trDayStart(now);
  return rows.map(r => ({
    partyName: r.customer?.name ?? r.supplier?.name ?? null, amount: r.amount, currency: r.currency, note: r.note,
    userName: r.user?.name ?? null, overdue: r.dueDate < today, dueDate: r.dueDate,
  }));
}
