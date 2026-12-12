// GİB belge numarası: 3 karakter seri + yıl + 9 hane sıra (ör. ARS2026000000001). Seri ayarlardan gelir.
import type { Prisma } from '@prisma/client';

export function formatDocNo(series: string, year: number, seq: number) {
  return `${series.toUpperCase()}${year}${String(seq).padStart(9, '0')}`;
}

/** Bu seri ve yıl için sıradaki numara. Çakışmayı @@unique([companyId, documentNo]) yakalar; çağıran bir kez yeniden dener. */
export async function nextDocNo(tx: Prisma.TransactionClient, companyId: string, series: string, year: number) {
  const prefix = `${series.toUpperCase()}${year}`;
  const last = await tx.eDocument.findFirst({
    where: { companyId, documentNo: { startsWith: prefix } },
    orderBy: { documentNo: 'desc' },
    select: { documentNo: true },
  });
  const seq = last ? Number(last.documentNo.slice(prefix.length)) + 1 : 1;
  return formatDocNo(series, year, seq);
}
