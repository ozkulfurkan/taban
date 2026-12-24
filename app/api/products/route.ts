import { changeStock } from '@/lib/warehouses';
import { bodyWarehouse } from '@/lib/warehouse-route';
import { cleanSizeList } from '@/lib/sizes';
import { productOptions } from '@/lib/product-options';
import { companyProfile } from '@/lib/company-profile';
import { packFields } from '@/lib/pack';
import { cleanUnit } from '@/lib/units';
import { NextRequest, NextResponse } from 'next/server';
import { normalizeGtip } from '@/lib/einvoice/codes';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { rejectForeignRefs } from '@/lib/tenant';
import { isRestricted } from '@/lib/access';
import { normColors } from '@/lib/product-colors';

// ?list=1: liste ekranları için hafif yanıt (reçete parçaları olmadan)
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json([]);

  // Kısıtlı profil (nakliyeci, usta): yalnız ad/kod/birim; fiyat ve maliyet yok
  if (isRestricted(user)) {
    return NextResponse.json(await prisma.product.findMany({
      where: { companyId: user.companyId }, select: { id: true, name: true, code: true, unit: true, sizes: true, sized: true, trackStock: true, colors: true, parts: { select: { name: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } } }, orderBy: { name: 'asc' },
    }));
  }

  const products = await prisma.product.findMany({
    where: { companyId: user.companyId },
    include: req.nextUrl.searchParams.get('list') === '1' ? {
      _count: { select: { portalCustomers: true } },
      category: { select: { id: true, name: true } },
      // Parça bazında renk seçimi için yalnız parça adları
      parts: { select: { name: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } },
    } : {
      parts: {
        include: {
          material: {
            select: {
              id: true,
              name: true,
              stock: true,
            },
          },
        },
        orderBy: { sortOrder: 'asc' },
      },
      _count: { select: { portalCustomers: true } },
      category: { select: { id: true, name: true } },
    },
    orderBy: { name: 'asc' },
  });
  return NextResponse.json(products);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json({ error: 'Firma bulunamadı.' }, { status: 400 });

  const body = await req.json();
  const foreign = await rejectForeignRefs(user.companyId, { productCategory: body?.categoryId });
  if (foreign) return foreign;
  const profile = companyProfile(user.companyType);
  const unit = body.unit ? cleanUnit(body.unit) : profile.defaultUnit;
  if (!unit) return NextResponse.json({ error: 'Geçersiz birim' }, { status: 400 });
  const pack = packFields(profile.productOptions ? body : {}, unit);
  if (!pack.ok) return NextResponse.json({ error: pack.error }, { status: 400 });
  const options = productOptions(profile, body);
  const depot = await bodyWarehouse(user.companyId, body.warehouseId);
  if ('res' in depot) return depot.res;
  // Açılış stoğu ek depoya girecekse hareket olarak yazılır
  const opening = options.trackStock === false ? 0 : parseFloat(body.stock) || 0;
  const inDepot = depot.id && opening ? depot.id : null;
  const product = await prisma.$transaction(async tx => {
   const created = await tx.product.create({
    data: {
      companyId: user.companyId,
      name: body.name,
      code: body.code || null,
      gtip: normalizeGtip(body.gtip),
      description: body.description || null,
      unit,
      unitPrice: parseFloat(body.unitPrice) || 0,
      currency: body.currency || profile.costCurrency,
      laborCurrency: profile.costCurrency,
      koliCurrency: profile.costCurrency,
      stock: inDepot ? 0 : opening,
      ...options,
      ...pack.data,
      notes: body.notes || null,
      categoryId: body.categoryId || null,
      sizes: cleanSizeList(body.sizes),
      colors: normColors(body.colors),
    },
   });
   if (!inDepot) return created;
   await changeStock(tx, user.companyId, { productId: created.id }, opening, inDepot);
   await tx.productStockAdjustment.create({ data: { companyId: user.companyId, productId: created.id, delta: opening, type: 'manuel_ekle', notes: 'Açılış stoğu', warehouseId: inDepot } });
   return { ...created, stock: opening };
  });
  return NextResponse.json(product);
}
