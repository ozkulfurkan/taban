import { bodyWarehouse } from '@/lib/warehouse-route';
import { changeStock, itemDepots, MAIN_ID } from '@/lib/warehouses';
import { materialUnit } from '@/lib/material-units';
import { NextRequest, NextResponse } from 'next/server';
import { isClosed } from '@/lib/fason';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (user.role === 'VIEWER') return NextResponse.json({ error: 'Bu işlem için yetkiniz yok.' }, { status: 403 });

  const order = await prisma.subcontractorOrder.findFirst({
    where: { id: params.id, companyId: user.companyId },
  });
  if (!order) return NextResponse.json({ error: 'Sipariş bulunamadı' }, { status: 404 });
  if (isClosed(order.status)) return NextResponse.json({ error: 'Teslim alınmış ya da iptal edilmiş siparişe hammadde gönderilemez' }, { status: 400 });

  const { materialId, quantity, notes, warehouseId } = await req.json();
  const qty = parseFloat(quantity) || 0;
  if (!materialId || qty <= 0) {
    return NextResponse.json({ error: 'materialId ve quantity gerekli' }, { status: 400 });
  }

  const material = await prisma.material.findFirst({
    where: { id: materialId, companyId: user.companyId },
  });
  if (!material) return NextResponse.json({ error: 'Hammadde bulunamadı' }, { status: 404 });

  const depot = await bodyWarehouse(user.companyId, warehouseId);
  if ('res' in depot) return depot.res;
  const before = (await itemDepots(prisma, user.companyId, { materialId }, material.stock)).find(d => d.id === (depot.id ?? MAIN_ID))?.quantity ?? material.stock;

  await prisma.$transaction(async (tx) => {
    // 1. Depo stoğunu düş
    await changeStock(tx, user.companyId, { materialId }, -qty, depot.id);

    // 2. Fasoncu stoğunu artır (upsert)
    const existing = await tx.subcontractorStock.findFirst({
      where: { subcontractorId: order.subcontractorId, materialId },
    });
    if (existing) {
      await tx.subcontractorStock.update({
        where: { id: existing.id },
        data: { quantity: { increment: qty } },
      });
    } else {
      await tx.subcontractorStock.create({
        data: { subcontractorId: order.subcontractorId, materialId, quantity: qty },
      });
    }

    // 3. Transfer kaydı
    await tx.materialTransfer.create({
      data: {
        companyId: user.companyId,
        subcontractorId: order.subcontractorId,
        orderId: params.id,
        materialId,
        quantity: qty,
        direction: 'OUTGOING',
        warehouseId: depot.id ?? null,
        notes: notes || null,
      },
    });

    // 4. Sipariş PENDING ise MATERIAL_SENT yap
    if (order.status === 'PENDING') {
      await tx.subcontractorOrder.update({
        where: { id: params.id },
        data: { status: 'MATERIAL_SENT' },
      });
    }
  });

  // Depoda yeterli stok yoksa gönderim yine yapılır, kullanıcı uyarılır (depo stoğu eksiye düşebilir)
  const warning = before < qty
    ? `Depoda ${before.toLocaleString('tr-TR', { maximumFractionDigits: 3 })} ${materialUnit(material)} ${material.name} vardı; gönderimden sonra depo stoğu eksiye düştü.`
    : null;
  return NextResponse.json({ ok: true, warning });
}
