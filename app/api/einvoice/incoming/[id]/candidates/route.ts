export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { loadIncoming } from '@/lib/einvoice/incoming-route';

// "Mevcut alışa bağla" için aday alışlar: gelen faturaya bağlanmamış, gönderenin VKN'siyle eşleşen tedarikçinin
// alışları önce; eşleşen tedarikçi yoksa son alışlar
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id);
  if ('res' in r) return r.res;
  const { doc, user } = r;
  const base = { companyId: user.companyId, incomingDocument: null } as const;
  const select = { id: true, invoiceNo: true, date: true, total: true, currency: true, isReturn: true, supplier: { select: { id: true, name: true } } };
  const bySupplier = doc.senderTaxId
    ? await prisma.purchase.findMany({ where: { ...base, supplier: { taxId: doc.senderTaxId } }, orderBy: { date: 'desc' }, take: 30, select })
    : [];
  const purchases = bySupplier.length
    ? bySupplier
    : await prisma.purchase.findMany({ where: base, orderBy: { date: 'desc' }, take: 30, select });
  return NextResponse.json({ purchases, matchedSupplier: bySupplier.length > 0 });
}
