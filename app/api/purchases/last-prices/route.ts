import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

// GET: her ürünün en son alış fiyatı (yeni alışta satış fiyatı yerine önerilir)
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json([]);

  const rows = await prisma.purchaseMaterial.findMany({
    where: { productId: { not: null }, pricePerKg: { gt: 0 }, purchase: { companyId: user.companyId, isReturn: false } },
    distinct: ['productId'],
    orderBy: [{ purchase: { date: 'desc' } }, { createdAt: 'desc' }],
    select: { productId: true, pricePerKg: true, purchase: { select: { currency: true } } },
  });
  return NextResponse.json(rows.map(r => ({ productId: r.productId, unitPrice: r.pricePerKg, currency: r.purchase.currency })));
}
