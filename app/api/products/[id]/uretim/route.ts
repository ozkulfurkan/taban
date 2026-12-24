import { bodyWarehouse } from '@/lib/warehouse-route';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { cleanSizes } from '@/lib/shipment';
import { cleanQuantity, formatQty, unitDecimals } from '@/lib/order-units';
import { sumSizes } from '@/lib/sizes';
import { addProducedStock, deductsAtProduction } from '@/lib/production';
import { nowUtc, parseDocDate } from '@/lib/time';

const find = (id: string, companyId: string) => prisma.product.findFirst({ where: { id, companyId }, select: { id: true, name: true, unit: true, trackStock: true } });

// GET: son üretim girişleri ve hammaddenin ne zaman düştüğü
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!(await find(params.id, user.companyId))) return NextResponse.json({ error: 'Ürün bulunamadı' }, { status: 404 });
  const [company, entries] = await Promise.all([
    prisma.company.findUnique({ where: { id: user.companyId }, select: { companyType: true, materialDeduction: true } }),
    prisma.productStockAdjustment.findMany({
      where: { productId: params.id, companyId: user.companyId, type: 'uretim' }, orderBy: { createdAt: 'desc' }, take: 5,
      select: { id: true, delta: true, notes: true, sizes: true, createdAt: true, warehouse: { select: { name: true } } },
    }),
  ]);
  return NextResponse.json({ deductsMaterials: deductsAtProduction(company), entries });
}

// POST: üretildi. { quantity } ya da { sizes: { "38": 10 } }, date?, notes?, warehouseId? (ürünün girdiği depo), materialWarehouseId? (hammaddenin düştüğü depo)
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const product = await find(params.id, user.companyId);
  if (!product) return NextResponse.json({ error: 'Ürün bulunamadı' }, { status: 404 });
  if (!product.trackStock) return NextResponse.json({ error: 'Bu kalemde stok takibi kapalı' }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const sizes = cleanSizes(body?.sizes);
  const quantity = cleanQuantity(sumSizes(sizes) || body?.quantity, product.unit);
  if (!quantity) return NextResponse.json({ error: `Üretilen miktarı girin (${product.unit}${unitDecimals(product.unit) ? '' : ', tam sayı'})` }, { status: 400 });
  if (quantity > 10_000_000) return NextResponse.json({ error: 'Miktar çok büyük' }, { status: 400 });
  const date = body?.date ? parseDocDate(body.date) : nowUtc();
  if (!date) return NextResponse.json({ error: 'Tarih geçersiz' }, { status: 400 });
  const notes = typeof body?.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 500) : null;

  const depot = await bodyWarehouse(user.companyId, body?.warehouseId);
  if ('res' in depot) return depot.res;
  const from = await bodyWarehouse(user.companyId, body?.materialWarehouseId);
  if ('res' in from) return from.res;

  const r = await prisma.$transaction(tx => addProducedStock(tx, user.companyId, product.id, quantity, { type: 'uretim', notes, sizes, date, warehouseId: depot.id, materialWarehouseId: from.id }));
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'CREATE', entity: 'Production', entityId: r.entry.id,
    detail: `Üretim girişi: ${product.name} · ${formatQty(quantity, product.unit)}`, meta: { productId: product.id, quantity, materials: r.materials }, ip: getIp(req),
  });
  return NextResponse.json({ id: r.entry.id, stock: r.stock, materials: r.materials.length }, { status: 201 });
}
