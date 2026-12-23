// Satışla birlikte alınan peşin tahsilat: satış ve tahsilat aynı işlemde yazılır (biri olmazsa diğeri de olmaz).
import type { Prisma, PrismaClient } from '@prisma/client';
import { COLLECT_METHODS } from '@/lib/sale-collection-methods';
import { parseAmount, round2 } from '@/lib/money';

export type SaleCollection = { amount: number; method: string; accountId: string | null };

/** body.collection: { method, accountId?, amount? } — tutar boşsa satışın tamamı */
export async function readCollection(db: PrismaClient, companyId: string, raw: any, total: number, currency: string): Promise<{ ok: true; value: SaleCollection | null } | { ok: false; error: string }> {
  if (!raw) return { ok: true, value: null };
  if (typeof raw !== 'object' || !COLLECT_METHODS.includes(raw.method)) return { ok: false, error: 'Tahsilat yöntemi geçersiz' };
  const amount = raw.amount == null || raw.amount === '' ? total : round2(parseAmount(raw.amount));
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: 'Tahsilat tutarı sıfırdan büyük olmalı' };
  if (amount > total + 0.004) return { ok: false, error: 'Tahsilat tutarı satış toplamından büyük olamaz' };
  let accountId: string | null = null;
  if (raw.accountId) {
    const acc = await db.account.findFirst({ where: { id: String(raw.accountId), companyId }, select: { id: true, currency: true } });
    if (!acc) return { ok: false, error: 'Kasa / banka hesabı bulunamadı' };
    if (acc.currency !== currency) return { ok: false, error: `Hesabın para birimi ${currency} olmalı` };
    accountId = acc.id;
  }
  return { ok: true, value: { amount, method: raw.method, accountId } };
}

export async function writeCollection(tx: Prisma.TransactionClient, companyId: string, c: SaleCollection, sale: { customerId: string; currency: string; date: Date; invoiceNo: string }) {
  const p = await tx.payment.create({
    data: {
      companyId, type: 'RECEIVED', customerId: sale.customerId, accountId: c.accountId, amount: c.amount, currency: sale.currency,
      date: sale.date, method: c.method, notes: `Peşin tahsilat · ${sale.invoiceNo}`,
    },
  });
  if (c.accountId) await tx.account.update({ where: { id: c.accountId }, data: { balance: { increment: c.amount } } });
  return p;
}
