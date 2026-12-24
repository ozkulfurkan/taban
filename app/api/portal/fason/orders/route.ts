import { fasonUnit } from '@/lib/fason-unit';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';

async function getFasonSession(req?: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (user?.type !== 'portal' || user?.portalType !== 'SUBCONTRACTOR') return null;
  return user;
}

export async function GET(_: NextRequest) {
  const user = await getFasonSession();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });

  const orders = await prisma.subcontractorOrder.findMany({
    where: { subcontractorId: user.subcontractorId, companyId: user.companyId },
    include: {
      product: { select: { id: true, name: true, code: true, unit: true } },
      company: { select: { companyType: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(orders.map(({ companyId: _c, company, ...o }) => ({ ...o, unit: fasonUnit(o.product, company.companyType) })));
}
