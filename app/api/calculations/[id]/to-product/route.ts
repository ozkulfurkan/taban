export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession, unauthorized } from '@/lib/helpers';

// B-3: eski "Taban Hesaplama" kaydından ürün oluşturur. Parçalar (hammadde + brüt gram + fire) ürün reçetesine,
// işçilik ürün işçiliğine, boya ek maliyete aktarılır; birim fiyat hesaplamanın KDV hariç satış fiyatıdır.
// Tutarlar hesaplamanın para birimindedir (sunucu kaydederken işçiliği zaten bu para birimine çevirmişti).
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getAuthSession();
  if (!session?.user) return unauthorized();
  const companyId = (session.user as any).companyId as string | undefined;
  if (!companyId) return NextResponse.json({ error: 'Firma bulunamadı' }, { status: 400 });

  const calc = await prisma.soleCalculation.findFirst({
    where: { id: params.id, companyId },
    include: { parts: { orderBy: { createdAt: 'asc' } } },
  });
  if (!calc) return NextResponse.json({ error: 'Hesaplama bulunamadı' }, { status: 404 });

  const product = await prisma.product.create({
    data: {
      companyId,
      name: calc.name,
      unit: 'çift',
      unitPrice: Math.round((calc.sellingPrice || 0) * 100) / 100,
      currency: calc.currency,
      laborCostPerPair: calc.laborCostPerPair || 0,
      laborCurrency: calc.currency,
      notes: `"${calc.name}" maliyet hesaplamasından oluşturuldu`,
      parts: {
        create: calc.parts.map((p, i) => ({
          materialId: p.materialId, name: p.partName || `Parça ${i + 1}`, gramsPerPiece: p.grossWeight, wasteRate: p.wasteRate, sortOrder: i,
        })),
      },
      ...(calc.paintCost > 0 ? { extraCosts: { create: [{ name: 'Boya', amount: calc.paintCost, currency: calc.currency, sortOrder: 0 }] } } : {}),
    },
    select: { id: true },
  });
  return NextResponse.json({ id: product.id }, { status: 201 });
}
