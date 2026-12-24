import { fasonUnit } from '@/lib/fason-unit';
import { NextRequest, NextResponse } from 'next/server';
import { SHIP_NOTE, partMaterialIds, withPartMaterials } from '@/lib/fason';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (user?.type !== 'portal' || user?.portalType !== 'SUBCONTRACTOR') {
    return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  }

  const order = await prisma.subcontractorOrder.findFirst({
    where: { id: params.id, subcontractorId: user.subcontractorId, companyId: user.companyId },
    include: {
      company: { select: { companyType: true } },
      // Fasoncuya yalnızca üretim için gereken ürün bilgisi (fiyat, maliyet ve iç notlar gönderilmez)
      product: {
        select: {
          id: true, code: true, name: true, unit: true, sizes: true, renk: true, shore: true,
          parts: {
            select: { id: true, name: true, materialId: true, gramsPerPiece: true, wasteRate: true, quantity: true, material: { select: { id: true, name: true, unit: true } } },
            orderBy: { sortOrder: 'asc' },
          },
        },
      },
      materialTransfers: {
        include: {
          material: { select: { id: true, name: true, unit: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
      productionUpdates: { orderBy: { createdAt: 'asc' } },
      scraps: {
        include: {
          material: { select: { id: true, name: true, unit: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!order) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  const { companyId: _c, company, ...rest } = order;
  const chosen = await prisma.material.findMany({ where: { id: { in: partMaterialIds(order.partMaterials) }, companyId: user.companyId }, select: { id: true, name: true, unit: true } });
  const product = order.product && { ...order.product, parts: withPartMaterials(order.product.parts, order.partMaterials, chosen) };
  return NextResponse.json({ ...rest, product, unit: fasonUnit(order.product, company.companyType), shipped: order.productionUpdates.some(u => u.notes === SHIP_NOTE) });
}
