// Ödeme durumu (en eskiden kapatma): carinin tüm tahsilat/ödemeleri, çekleri ve iadeleri en eski belgeden başlayarak
// düşülür. Kapanan belge "paid", kapanmayan "pending", vadesi geçmiş kapanmayan "overdue". Belgeye bağ kurulmaz;
// bakiye hesabıyla aynı kayıtlar kullanılır (lib/party-balance.ts, lib/money.ts).
import { prisma } from '@/lib/prisma';
import { paymentBalanceEffect } from '@/lib/money';

import { allocate, type PaymentState } from './allocation';
export type { PaymentState };

/** Satış faturalarının ödeme durumu (verilen müşteriler için) */
export async function salesPaymentStates(companyId: string, customerIds: string[]) {
  if (!customerIds.length) return new Map<string, PaymentState>();
  const [invoices, payments, cekler] = await Promise.all([
    prisma.invoice.findMany({ where: { companyId, customerId: { in: customerIds } }, select: { id: true, customerId: true, date: true, dueDate: true, total: true, isReturn: true } }),
    prisma.payment.findMany({ where: { companyId, customerId: { in: customerIds } }, select: { customerId: true, amount: true, method: true, notes: true } }),
    prisma.cek.findMany({ where: { companyId, customerId: { in: customerIds }, islem: 'Müşteriden Alınan Çek Kaydı' }, select: { customerId: true, tutar: true, customerAmount: true } }),
  ]);
  const credit = new Map<string, number>();
  const add = (id: string | null, v: number) => { if (id) credit.set(id, (credit.get(id) ?? 0) + v); };
  // Tahsilat alacağı artırır; borç fişi / "+" düzeltme azaltır
  for (const p of payments) add(p.customerId, -paymentBalanceEffect(p));
  for (const c of cekler) add(c.customerId, c.customerAmount ?? c.tutar);
  return allocate(invoices.map(i => ({ id: i.id, partyId: i.customerId, date: i.date, dueDate: i.dueDate, total: i.total, isReturn: i.isReturn })), credit);
}

/** Alışların ödeme durumu (verilen tedarikçiler için) */
export async function purchasePaymentStates(companyId: string, supplierIds: string[]) {
  if (!supplierIds.length) return new Map<string, PaymentState>();
  const [purchases, payments] = await Promise.all([
    prisma.purchase.findMany({ where: { companyId, supplierId: { in: supplierIds } }, select: { id: true, supplierId: true, date: true, total: true, isReturn: true } }),
    prisma.payment.findMany({ where: { companyId, supplierId: { in: supplierIds } }, select: { supplierId: true, amount: true, method: true, notes: true } }),
  ]);
  const credit = new Map<string, number>();
  for (const p of payments) if (p.supplierId) credit.set(p.supplierId, (credit.get(p.supplierId) ?? 0) - paymentBalanceEffect(p));
  return allocate(purchases.map(p => ({ id: p.id, partyId: p.supplierId, date: p.date, dueDate: null, total: p.total, isReturn: p.isReturn })), credit);
}
