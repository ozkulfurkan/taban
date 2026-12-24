import { bodyWarehouse } from '@/lib/warehouse-route';
import { changeStock } from '@/lib/warehouses';
import { fasonUnit } from '@/lib/fason-unit';
import { NextRequest, NextResponse } from 'next/server';
import { consumeFromSubcontractorStock, isClosed, partMaterialIds, withPartMaterials } from '@/lib/fason';
import { cleanQuantity, unitDecimals } from '@/lib/order-units';
import { sumSizes } from '@/lib/sizes';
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
    include: { product: { select: { unit: true, trackStock: true, parts: { select: { id: true, materialId: true, gramsPerPiece: true, wasteRate: true, quantity: true } } } } },
  });
  if (!order) return NextResponse.json({ error: 'Sipariş bulunamadı' }, { status: 404 });
  if (isClosed(order.status)) {
    return NextResponse.json({ error: order.status === 'RECEIVED' ? 'Bu sipariş zaten teslim alındı' : 'İptal edilmiş sipariş teslim alınamaz' }, { status: 400 });
  }
  if (!order.productId) {
    return NextResponse.json({ error: 'Bu siparişe ürün tanımlı değil' }, { status: 400 });
  }

  const { receivedPairs, notes, warehouseId } = await req.json();
  const unit = fasonUnit(order.product, user.companyType);
  const pairs = cleanQuantity(receivedPairs, unit);
  if (!pairs) return NextResponse.json({ error: unitDecimals(unit) ? 'Geçerli miktar giriniz' : 'Geçerli adet giriniz' }, { status: 400 });
  if (pairs > order.totalPairs * 2) return NextResponse.json({ error: `Teslim alınan adet sipariş adedinin (${order.totalPairs}) çok üzerinde` }, { status: 400 });

  const depot = await bodyWarehouse(user.companyId, warehouseId);
  if ('res' in depot) return depot.res;

  const done = await prisma.$transaction(async (tx) => {
    // 1. Sipariş durumu RECEIVED: yalnızca hâlâ açıksa (aynı anda iki teslim alma stoğu iki kez artırmasın)
    const claimed = await tx.subcontractorOrder.updateMany({
      where: { id: params.id, status: { notIn: ['RECEIVED', 'CANCELLED'] } },
      data: { status: 'RECEIVED' },
    });
    if (!claimed.count) return false;

    // 2. Ürün stoğunu artır
    await changeStock(tx, user.companyId, { productId: order.productId! }, pairs, depot.id);
    // Ürün hareketlerinde görünür; tamamı teslim alındıysa beden dağılımıyla
    if (order.product?.trackStock) {
      const sizes = order.sizeDistribution as Record<string, number>;
      await tx.productStockAdjustment.create({
        data: { companyId: user.companyId, productId: order.productId!, delta: pairs, type: 'fason', notes: order.orderNo, warehouseId: depot.id ?? null, ...(sumSizes(sizes) === pairs ? { sizes } : {}) },
      });
    }

    // 3. Üretimde harcanan hammadde fasoncu zimmetinden düşer (reçeteye göre)
    await consumeFromSubcontractorStock(tx, order.subcontractorId, withPartMaterials(order.product?.parts ?? [], order.partMaterials, partMaterialIds(order.partMaterials).map(id => ({ id }))), pairs);

    // 4. Üretim güncelleme kaydı
    await tx.productionUpdate.create({
      data: {
        orderId: params.id,
        status: 'RECEIVED',
        completedPairs: pairs,
        notes: notes || `${pairs.toLocaleString('tr-TR')} ${unit} teslim alındı`,
        updatedBy: (user as any).name ?? user.email ?? 'Admin',
      },
    });
    return true;
  });
  if (!done) return NextResponse.json({ error: 'Bu sipariş zaten teslim alındı' }, { status: 400 });

  return NextResponse.json({ ok: true });
}
