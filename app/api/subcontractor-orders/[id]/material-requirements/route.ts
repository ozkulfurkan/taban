import { partNeed, partUnit } from '@/lib/material-needs';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { partMaterialIds, withPartMaterials } from '@/lib/fason';
import { prisma } from '@/lib/prisma';

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const order = await prisma.subcontractorOrder.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: {
      product: {
        include: {
          parts: {
            include: {
              material: { select: { id: true, name: true, stock: true, unit: true } },
            },
            orderBy: { sortOrder: 'asc' },
          },
        },
      },
    },
  });

  if (!order) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  if (!order.product) return NextResponse.json([]);

  // Fasoncu stok durumunu getir
  const subcontractorStocks = await prisma.subcontractorStock.findMany({
    where: { subcontractorId: order.subcontractorId },
  });
  const stockMap = new Map(
    subcontractorStocks.map(s => [s.materialId, s.quantity])
  );
  // Bu siparişe gönderilen hammadde (gönderilen − iade)
  const transfers = await prisma.materialTransfer.findMany({ where: { orderId: order.id }, select: { materialId: true, quantity: true, direction: true } });
  const sentMap = new Map<string, number>();
  for (const t of transfers) sentMap.set(t.materialId, (sentMap.get(t.materialId) ?? 0) + (t.direction === 'OUTGOING' ? t.quantity : -t.quantity));

  // Siparişte başka hammadde seçildiyse o kullanılır
  const chosen = await prisma.material.findMany({ where: { id: { in: partMaterialIds(order.partMaterials) }, companyId: user.companyId }, select: { id: true, name: true, stock: true, unit: true } });
  const requirements = withPartMaterials(order.product.parts, order.partMaterials, chosen).map(part => {
    const kgRequired = partNeed(part, order.totalPairs);
    const currentStock = stockMap.get(part.materialId ?? '') ?? 0;
    return {
      partId: part.id,
      partName: part.name,
      materialId: part.materialId,
      materialName: part.material?.name ?? '—',
      unit: partUnit(part, part.material),
      gramsPerPiece: part.gramsPerPiece,
      wasteRate: part.wasteRate,
      kgRequired: Math.round(kgRequired * 1000) / 1000,
      sentToOrder: Math.round((sentMap.get(part.materialId ?? '') ?? 0) * 1000) / 1000,
      remainingToSend: Math.max(0, Math.round((kgRequired - (sentMap.get(part.materialId ?? '') ?? 0)) * 1000) / 1000),
      currentSubcontractorStock: currentStock,
      deficit: Math.max(0, Math.round((kgRequired - currentStock) * 1000) / 1000),
    };
  });

  return NextResponse.json(requirements);
}
