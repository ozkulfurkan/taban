export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';

// Müşterinin faturalaşmamış irsaliyeleri: kesilmiş ama henüz satışa (cariye) işlenmemiş sevk fişleri.
// e-İrsaliyesi gönderilmiş olanlar da dahildir.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });

  const customer = await prisma.customer.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { id: true } });
  if (!customer) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });

  const list = await prisma.dispatch.findMany({
    where: { companyId: user.companyId, customerId: customer.id, status: 'DRAFT', invoiceId: null },
    orderBy: { date: 'desc' },
    take: 100,
    select: {
      id: true, no: true, date: true, total: true, currency: true,
      edocument: { select: { id: true, documentNo: true, status: true } },
    },
  });
  return NextResponse.json(list);
}
