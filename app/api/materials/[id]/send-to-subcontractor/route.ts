import { bodyWarehouse } from '@/lib/warehouse-route';
import { changeStock } from '@/lib/warehouses';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { rejectForeignRefs } from '@/lib/tenant';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
    const user = session.user as any;
    if (user.role === 'VIEWER') return NextResponse.json({ error: 'Bu işlem için yetkiniz yok.' }, { status: 403 });

    const { subcontractorId, quantity, notes, warehouseId } = await req.json();
    const foreign = await rejectForeignRefs(user.companyId, { subcontractor: subcontractorId });
    if (foreign) return foreign;

    if (!subcontractorId || !quantity || quantity <= 0) {
      return NextResponse.json({ error: 'Fasoncu ve miktar gerekli' }, { status: 400 });
    }

    const material = await prisma.material.findFirst({
      where: { id: params.id, companyId: user.companyId },
    });
    if (!material) return NextResponse.json({ error: 'Hammadde bulunamadı' }, { status: 404 });

    const subcontractor = await prisma.subcontractor.findFirst({
      where: { id: subcontractorId, companyId: user.companyId },
    });
    if (!subcontractor) return NextResponse.json({ error: 'Fasoncu bulunamadı' }, { status: 404 });

    const depot = await bodyWarehouse(user.companyId, warehouseId);
    if ('res' in depot) return depot.res;
    await prisma.$transaction(async (tx) => {
      // Ana stoktan düş
      await changeStock(tx, user.companyId, { materialId: params.id }, -quantity, depot.id);

      // Fasoncu stokuna ekle (upsert)
      const existing = await tx.subcontractorStock.findFirst({
        where: { subcontractorId, materialId: params.id },
      });
      if (existing) {
        await tx.subcontractorStock.update({
          where: { id: existing.id },
          data: { quantity: { increment: quantity } },
        });
      } else {
        await tx.subcontractorStock.create({
          data: { subcontractorId, materialId: params.id, quantity },
        });
      }

      // Transfer kaydı oluştur
      await tx.materialTransfer.create({
        data: {
          companyId: user.companyId,
          subcontractorId,
          materialId: params.id,
          quantity,
          direction: 'OUTGOING',
          warehouseId: depot.id ?? null,
          notes: notes || null,
        },
      });
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('send-to-subcontractor error:', err);
    return NextResponse.json({ error: 'İşlem başarısız' }, { status: 500 });
  }
}
