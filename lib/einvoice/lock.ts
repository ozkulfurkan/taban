// e-Belgesi gönderilmiş (ya da gönderilmekte olan) satış değiştirilemez ve silinemez: düzeltme iade faturasıyla
// ya da e-Arşiv iptaliyle yapılır. Hata almış, reddedilmiş ya da iptal edilmiş belge kilitlemez.
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export const LOCKING_STATUSES = ['QUEUED', 'DRAFT', 'SENT', 'ACCEPTED'] as const;
export const LOCKED_MESSAGE = 'Bu satışın e-belgesi gönderildi; değiştirilemez ve silinemez. Düzeltme için iade faturası kesin (e-Arşiv ise önce iptal edebilirsiniz).';

export class EInvoiceLockedError extends Error {
  constructor() { super(LOCKED_MESSAGE); }
}

type Db = Prisma.TransactionClient | typeof prisma;

export async function invoiceLocked(invoiceId: string | null | undefined, db: Db = prisma): Promise<boolean> {
  if (!invoiceId) return false;
  const n = await db.eDocument.count({ where: { invoiceId, status: { in: [...LOCKING_STATUSES] } } });
  return n > 0;
}
