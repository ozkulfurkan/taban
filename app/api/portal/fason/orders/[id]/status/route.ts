import { NextRequest, NextResponse } from 'next/server';
import { fasonUnit } from '@/lib/fason-unit';
import { completedPairsError } from '@/lib/fason';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  MATERIAL_SENT: ['IN_PRODUCTION'],
  IN_PRODUCTION: ['IN_PROGRESS', 'COMPLETED'],
  IN_PROGRESS: ['COMPLETED'],
};

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (user?.type !== 'portal' || user?.portalType !== 'SUBCONTRACTOR') {
    return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  }

  const { status, completedPairs, notes } = await req.json();
  if (!status) return NextResponse.json({ error: 'Durum gerekli' }, { status: 400 });

  const order = await prisma.subcontractorOrder.findFirst({
    where: { id: params.id, subcontractorId: user.subcontractorId, companyId: user.companyId },
    include: { product: { select: { unit: true } }, company: { select: { companyType: true } } },
  });
  if (!order) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });

  const pairsErr = completedPairsError(completedPairs, order.totalPairs, fasonUnit(order.product, order.company.companyType));
  if (pairsErr) return NextResponse.json({ error: pairsErr }, { status: 400 });
  // Üretim sürerken aynı durumda kalıp yalnızca üretilen adet bildirilebilir
  const progressOnly = status === order.status && ['IN_PRODUCTION', 'IN_PROGRESS'].includes(status) && completedPairs !== undefined && completedPairs !== '';
  const allowed = ALLOWED_TRANSITIONS[order.status] ?? [];
  if (!progressOnly && !allowed.includes(status)) {
    return NextResponse.json({ error: `${order.status} durumundan ${status} durumuna geçiş yapılamaz` }, { status: 400 });
  }

  await prisma.$transaction([
    prisma.subcontractorOrder.update({
      where: { id: params.id },
      data: { status },
    }),
    prisma.productionUpdate.create({
      data: {
        orderId: params.id,
        status,
        completedPairs: completedPairs === undefined || completedPairs === '' || completedPairs === null ? null : Number(completedPairs),
        notes: notes ? String(notes).slice(0, 300) : null,
        updatedBy: user.email,
      },
    }),
  ]);

  return NextResponse.json({ ok: true });
}
