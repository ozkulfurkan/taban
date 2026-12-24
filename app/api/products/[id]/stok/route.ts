import { bodyWarehouse } from '@/lib/warehouse-route';
import { changeStock } from '@/lib/warehouses';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';

// POST: ürün stokunu elle güncelle (delta: pozitif = ekle, negatif = çıkar).
// Her düzeltme ürün ekstresinde görünmesi için ProductStockAdjustment olarak kaydedilir.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const product = await prisma.product.findFirst({
    where: { id: params.id, companyId: user.companyId },
  });
  if (!product) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  if (!product.trackStock) return NextResponse.json({ error: 'Bu kalemde stok takibi kapalı' }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const d = Number(body?.delta);
  if (!Number.isFinite(d) || d === 0) return NextResponse.json({ error: 'delta gerekli' }, { status: 400 });
  const notes = typeof body?.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 500) : null;

  const depot = await bodyWarehouse(user.companyId, body?.warehouseId);
  if ('res' in depot) return depot.res;
  const warehouseId = depot.id ?? null;

  const updated = await prisma.$transaction(async tx => {
    await changeStock(tx, user.companyId, { productId: params.id }, d, warehouseId);
    await tx.productStockAdjustment.create({
      data: {
        warehouseId,
        companyId: user.companyId,
        productId: params.id,
        delta: d,
        type: d > 0 ? 'manuel_ekle' : 'manuel_cikar',
        notes,
      },
    });
    return tx.product.findUniqueOrThrow({ where: { id: params.id }, select: { stock: true } });
  });

  await logAction({
    companyId: user.companyId,
    userId: user.id,
    userName: user.name,
    action: 'UPDATE',
    entity: 'Stock',
    entityId: params.id,
    detail: `Ürün stoku güncellendi — ${product.name} delta: ${d}`,
    meta: { delta: d, notes, warehouseId },
    ip: getIp(req),
  });

  return NextResponse.json({ stock: updated.stock });
}
