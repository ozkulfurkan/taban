export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';

// Tedarikçinin faturalaşmamış gelen e-irsaliyeleri: stoğa alınmış (kaydedilmiş) ama henüz bir faturaya
// bağlanmamış irsaliyeler. Tedarikçi gönderen VKN/TCKN ile eşlenir.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });

  const supplier = await prisma.supplier.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { taxId: true } });
  if (!supplier) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  if (!supplier.taxId) return NextResponse.json([]);

  const docs = await prisma.incomingDocument.findMany({
    where: { companyId: user.companyId, kind: 'EIRSALIYE', senderTaxId: supplier.taxId, stockAppliedAt: { not: null }, invoiceDocId: null },
    orderBy: { issueDate: 'desc' },
    take: 100,
    select: { id: true, documentNo: true, issueDate: true, stockAppliedAt: true, lines: true },
  });
  return NextResponse.json(docs.map(({ lines, ...d }) => {
    const list = Array.isArray(lines) ? (lines as any[]) : [];
    return { ...d, lineCount: list.length, totalQty: Math.round(list.reduce((s, l) => s + (Number(l?.qty) || 0), 0) * 1000) / 1000 };
  }));
}
