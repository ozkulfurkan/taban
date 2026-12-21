// Carinin güncel bakiyesi (fatura / alış detayında gösterilir). Müşteri ve tedarikçi detayıyla aynı hesap.
import { prisma } from '@/lib/prisma';
import { customerBalance, PENDING_CEK_DURUM, round2, supplierBalance } from '@/lib/money';

export async function customerBalanceOf(companyId: string, customerId: string) {
  const [invoices, payments, cekler] = await Promise.all([
    prisma.invoice.findMany({ where: { companyId, customerId }, select: { total: true, isReturn: true } }),
    prisma.payment.findMany({ where: { companyId, customerId }, select: { amount: true, method: true, notes: true } }),
    prisma.cek.findMany({ where: { companyId, customerId, islem: 'Müşteriden Alınan Çek Kaydı' }, select: { tutar: true, customerAmount: true } }),
  ]);
  return customerBalance(invoices, payments, cekler as any).balance;
}

export async function supplierBalanceOf(companyId: string, supplierId: string) {
  const [purchases, payments] = await Promise.all([
    prisma.purchase.findMany({ where: { companyId, supplierId }, select: { total: true, isReturn: true } }),
    prisma.payment.findMany({ where: { companyId, supplierId }, select: { amount: true, method: true, notes: true } }),
  ]);
  return supplierBalance(purchases, payments).balance;
}

/** Tahsil edilmemiş müşteri çekleri (portföyde / bankada), müşteri dövizinde */
export async function pendingChequesOf(companyId: string, customerId: string) {
  const rows = await prisma.cek.findMany({
    where: { companyId, customerId, islem: 'Müşteriden Alınan Çek Kaydı', durum: { in: [...PENDING_CEK_DURUM] as any } },
    select: { tutar: true, customerAmount: true },
  });
  return round2(rows.reduce((s, c) => s + (c.customerAmount ?? c.tutar), 0));
}

/**
 * Müşteri riski: açık bakiye + tahsil edilmemiş çekler. Çek alındığında bakiyeden düşüldüğü için
 * henüz tahsil edilmemiş olanlar riske geri eklenir.
 */
export async function customerRiskOf(companyId: string, customerId: string) {
  const [customer, balance, pendingCheques] = await Promise.all([
    prisma.customer.findFirst({ where: { id: customerId, companyId }, select: { riskLimit: true, currency: true } }),
    customerBalanceOf(companyId, customerId),
    pendingChequesOf(companyId, customerId),
  ]);
  if (!customer) return null;
  return { limit: customer.riskLimit ?? null, balance, pendingCheques, risk: round2(balance + pendingCheques), currency: customer.currency || 'TRY' };
}
