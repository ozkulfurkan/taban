import { bodyWarehouse } from '@/lib/warehouse-route';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { addProducedStock } from '@/lib/production';
import { rejectForeignRefs } from '@/lib/tenant';

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json({ error: 'Firma bulunamadı.' }, { status: 400 });

  const { productId, quantity, notes, warehouseId } = await req.json();
  const foreign = await rejectForeignRefs(user.companyId, { product: productId });
  if (foreign) return foreign;
  if (!productId || !quantity || quantity <= 0) {
    return NextResponse.json({ error: 'Girilen bilgileri kontrol edin.' }, { status: 400 });
  }

  const product = await prisma.product.findFirst({
    where: { id: productId, companyId: user.companyId },
  });
  if (!product) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  if (!product.trackStock) return NextResponse.json({ error: 'Bu kalemde stok takibi kapalı' }, { status: 400 });

  const depot = await bodyWarehouse(user.companyId, warehouseId);
  if ('res' in depot) return depot.res;
  const updated = await prisma.$transaction(tx => addProducedStock(tx, user.companyId, productId, Number(quantity), { type: 'barkod_yazdir', notes: notes ?? null, warehouseId: depot.id }));

  return NextResponse.json({ stock: updated.stock });
}
