// Tekrarlayan satışın kaydı ve kesilmesi (sunucu). Satış, elle girilen satışla aynı koddan geçer (createSaleInvoice);
// sıradaki gün satışla AYNI işlemde ilerler: iki tıklama ya da elle + otomatik çakışması ikinci satış açamaz.
// e-Fatura kendiliğinden gönderilmez.
import { prisma } from '@/lib/prisma';
import { validateInvoiceInput } from '@/lib/invoice-input';
import { createSaleInvoice } from '@/lib/sale-invoice';
import { findForeignRef } from '@/lib/tenant';
import { logAction } from '@/lib/audit-logger';
import { pushToUsers } from '@/lib/push';
import { trDayStart } from '@/lib/order-due';
import { parseDateInput, toDateInputValue } from '@/lib/time';
import { EVERY_OPTIONS, nextDay, recurringState } from '@/lib/recurring';

type User = { id: string | null; name?: string | null };
const day = (d: Date) => toDateInputValue(d);

/** Ekrana giden hali: tutar, durum, günler "YYYY-MM-DD" */
export function recurringOut(r: any) {
  const v = validateInvoiceInput({ items: r.items, vatRate: r.vatRate }, { isReturn: false });
  const nextDate = day(r.nextDate), endDate = r.endDate ? day(r.endDate) : null;
  return { ...r, nextDate, endDate, total: v.ok ? v.total : 0, state: recurringState({ active: r.active, nextDay: nextDate, endDay: endDate }, day(new Date())) };
}

/** İstek gövdesi → kayıt alanları */
export async function recurringFields(companyId: string, customerId: string, body: any, existing?: { nextDate: Date; dayOfMonth: number }) {
  const fail = (error: string, status = 400) => ({ ok: false as const, error, status });
  const customer = await prisma.customer.findFirst({ where: { id: customerId, companyId }, select: { currency: true } });
  if (!customer) return fail('Müşteri bulunamadı', 404);
  if (body?.currency && body.currency !== customer.currency) return fail(`Para birimi uyumsuz. Müşteri para birimi: ${customer.currency}`);
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
  if (!name) return fail('Bir ad yazın (ör. Aylık bakım)');
  if (!Array.isArray(body.items) || !body.items.length) return fail('En az bir kalem ekleyin');
  if (body.items.length > 200) return fail('En çok 200 kalem olabilir');
  const input = validateInvoiceInput({ items: body.items, vatRate: body.vatRate }, { isReturn: false });
  if (!input.ok) return fail(input.error);
  const everyMonths = Number(body.everyMonths);
  if (!EVERY_OPTIONS.some(o => o.months === everyMonths)) return fail('Tekrar aralığını seçin');
  const nextDate = parseDateInput(body.nextDate), endDate = body.endDate ? parseDateInput(body.endDate) : null;
  if (!nextDate) return fail('Sıradaki satışın tarihini seçin');
  if (body.endDate && !endDate) return fail('Bitiş tarihi geçersiz');
  if (endDate && endDate < nextDate) return fail('Bitiş tarihi sıradaki satıştan önce olamaz');
  // Eski bir tarih verilirse geçmiş aylar için art arda satış birikmesin
  if (day(nextDate) < day(new Date()) && !(existing && day(existing.nextDate) === day(nextDate))) return fail('Sıradaki satış geçmiş bir gün olamaz');
  const items = input.lines.map(l => ({
    productId: l.productId, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, discount: l.discount, notes: l.notes || null,
    ...(l.sizes ? { sizes: l.sizes } : {}), ...(l.partVariantsData ? { partVariantsData: l.partVariantsData } : {}), ...(l.entered ? { entered: l.entered } : {}),
  }));
  return {
    ok: true as const,
    data: {
      name, items: items as any, currency: customer.currency, vatRate: input.vatRate, notes: typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 2000) : null,
      everyMonths, nextDate, endDate, autoCreate: body.autoCreate === true, lastError: null,
      // 31'inde başlayan kayıt şubatta 28'ine düşer; tarih değişmediyse asıl gün korunur
      dayOfMonth: existing && day(existing.nextDate) === day(nextDate) ? existing.dayOfMonth : Number(day(nextDate).slice(8)),
    },
  };
}

class AlreadyRunError extends Error {}
const gone = { ok: false as const, status: 409, error: 'Bu satış zaten oluşturuldu ya da kayıt değişti. Sayfayı yenileyin.' };

/** Sıradaki satışı keser. expected: ekranda görülen gün; bu arada ilerlediyse 409 */
export async function runRecurring(companyId: string, id: string, expected: string, user: User) {
  const r = await prisma.recurringSale.findFirst({ where: { id, companyId } });
  if (!r) return { ok: false as const, status: 404, error: 'Kayıt bulunamadı' };
  if (!r.active || day(r.nextDate) !== expected || (r.endDate && r.nextDate > r.endDate)) return gone;
  const fail = async (error: string) => {
    await prisma.recurringSale.updateMany({ where: { id, companyId }, data: { lastError: error.slice(0, 300) } });
    return { ok: false as const, status: 400, error };
  };
  const items = r.items as any[];
  if (await findForeignRef(companyId, { product: items.map(i => i.productId) })) return fail('Kalemlerden birinin ürünü silinmiş. Kaydı düzenleyip kalemi yeniden seçin.');
  let sale;
  try {
    sale = await createSaleInvoice(companyId, user.id, { customerId: r.customerId, currency: r.currency, vatRate: r.vatRate, notes: r.notes, items, date: expected }, async (tx, invoiceId) => {
      const moved = await tx.recurringSale.updateMany({
        where: { id, companyId, active: true, nextDate: r.nextDate },
        data: { nextDate: parseDateInput(nextDay(expected, r.everyMonths, r.dayOfMonth))!, lastInvoiceId: invoiceId, lastRunAt: new Date(), lastError: null },
      });
      if (!moved.count) throw new AlreadyRunError();
    });
  } catch (e) {
    if (e instanceof AlreadyRunError) return gone;
    console.error('recurring-sale', id, e);
    return fail('Satış oluşturulamadı');
  }
  if (!sale.ok) return fail(sale.error);
  await logAction({
    companyId, userId: user.id ?? undefined, userName: user.name ?? 'Tekrarlayan satış', action: 'CREATE', entity: 'Invoice', entityId: sale.invoice.id,
    detail: `Tekrarlayan satıştan oluşturuldu — ${sale.invoice.invoiceNo} · ${r.name}`, meta: { total: sale.invoice.total, currency: sale.invoice.currency, recurringSaleId: id },
  });
  return { ok: true as const, invoice: { id: sale.invoice.id as string, invoiceNo: sale.invoice.invoiceNo as string, total: sale.invoice.total as number, currency: sale.invoice.currency as string }, stockWarnings: sale.negativeStock };
}

/** Günlük görev (TR 10:00): otomatik olanlar kesilir, diğerlerinin günü gelince kaydeden kişiye bildirilir */
export async function runDueRecurringSales(now = new Date(), onlyCompanyIds?: string[]) {
  const rows = await prisma.recurringSale.findMany({
    where: { active: true, nextDate: { lt: trDayStart(now, 1) }, company: { deletionScheduledAt: null }, ...(onlyCompanyIds ? { companyId: { in: onlyCompanyIds } } : {}) },
    include: { customer: { select: { name: true } } }, orderBy: { nextDate: 'asc' }, take: 500,
  });
  let created = 0, failed = 0, waiting = 0;
  const today = day(now);
  for (const r of rows) {
    if (r.endDate && r.nextDate > r.endDate) continue;
    const who = `${r.customer.name} · ${r.name}`;
    try {
      if (!r.autoCreate) {
        waiting++;
        if (day(r.nextDate) === today) await pushToUsers([r.createdById], { title: 'Tekrarlayan satışın günü geldi', body: who, url: '/invoices/tekrarlayan' });
        continue;
      }
      // Görev birkaç gün çalışmadıysa kaçan aylar da kesilir
      let d = day(r.nextDate);
      for (let i = 0; i < 12 && d <= today && !(r.endDate && d > day(r.endDate)); i++) {
        const res = await runRecurring(r.companyId, r.id, d, { id: r.createdById, name: 'Tekrarlayan satış' });
        if (!res.ok) {
          if (res.status === 409) break;
          failed++;
          if (!r.lastError) await pushToUsers([r.createdById], { title: 'Tekrarlayan satış oluşturulamadı', body: `${who}: ${res.error}`, url: '/invoices/tekrarlayan' });
          break;
        }
        created++;
        await pushToUsers([r.createdById], { title: 'Tekrarlayan satış oluşturuldu', body: `${who} · ${res.invoice.invoiceNo}`, url: `/invoices/${res.invoice.id}` });
        d = nextDay(d, r.everyMonths, r.dayOfMonth);
      }
    } catch (e) { failed++; console.error('recurring-sale', r.id, e); }
  }
  return { due: rows.length, created, waiting, failed };
}
