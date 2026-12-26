// Geciken alacakların verisi. Bakiye müşteri listesi ve ekstreyle aynı kayıt ve kurallardan (lib/money.ts) gelir.
import { prisma } from '@/lib/prisma';
import { customerBalance, paymentBalanceEffect } from '@/lib/money';
import { noteDueDate, overdueOf, overdueReport, type DebitIn, type OverdueCustomer, type OverdueReport } from '@/lib/overdue';

const byCustomer = <T extends { customerId: string | null }>(rows: T[]) => {
  const m = new Map<string, T[]>();
  for (const r of rows) if (r.customerId) { const l = m.get(r.customerId); if (l) l.push(r); else m.set(r.customerId, [r]); }
  return m;
};

export async function overdueReceivables(companyId: string, now = new Date()): Promise<OverdueReport> {
  const mine = { companyId, customerId: { not: null } };
  const [customers, invoiceRows, paymentRows, cekRows] = await Promise.all([
    prisma.customer.findMany({ where: { companyId, status: { not: 1 } }, select: { id: true, name: true, phone: true, currency: true } }),
    prisma.invoice.findMany({ where: { companyId }, select: { id: true, customerId: true, invoiceNo: true, date: true, dueDate: true, total: true, isReturn: true } }),
    prisma.payment.findMany({ where: mine, select: { id: true, customerId: true, date: true, amount: true, method: true, notes: true } }),
    prisma.cek.findMany({ where: { ...mine, islem: 'Müşteriden Alınan Çek Kaydı' }, select: { customerId: true, tutar: true, customerAmount: true } }),
  ]);
  const invoices = byCustomer(invoiceRows), payments = byCustomer(paymentRows), cekler = byCustomer(cekRows);
  const out: OverdueCustomer[] = [];
  for (const c of customers) {
    const inv = invoices.get(c.id) ?? [], pay = payments.get(c.id) ?? [];
    const { balance } = customerBalance(inv, pay, cekler.get(c.id) ?? []);
    if (balance <= 0) continue;
    const debits: DebitIn[] = [
      ...inv.filter(i => !i.isReturn).map(i => ({ id: i.id, kind: 'invoice' as const, no: i.invoiceNo, date: i.date, dueDate: i.dueDate, amount: Math.abs(i.total) })),
      // Borç fişi ve "+" bakiye düzeltmesi (açılış bakiyesi) kendi tarihinde borçtur
      ...pay.filter(p => paymentBalanceEffect(p) > 0).map(p => ({ id: p.id, kind: 'debit' as const, no: p.method ?? 'Borç Fişi', date: p.date, dueDate: noteDueDate(p.notes), amount: p.amount })),
    ];
    const row = overdueOf({ ...c, currency: c.currency || 'TRY' }, debits, balance, now);
    if (row) out.push(row);
  }
  return overdueReport(out);
}
