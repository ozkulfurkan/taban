import { itemDepots } from '@/lib/warehouses';
import { packFields } from '@/lib/pack';
import { companyProfile } from '@/lib/company-profile';
import { cleanSizeList } from '@/lib/sizes';
import { productOptions } from '@/lib/product-options';
import { NextRequest, NextResponse } from 'next/server';
import { normalizeGtip } from '@/lib/einvoice/codes';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { OLD_CLIENT_RECIPE, dropsQuantities } from '@/lib/product-cost';
import { rejectForeignRefs } from '@/lib/tenant';
import { parseAmount } from '@/lib/money';
import { normColors } from '@/lib/product-colors';
import { cleanUnit } from '@/lib/units';

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const product = await prisma.product.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: {
      parts: {
        include: {
          material: { select: { id: true, name: true, pricePerKg: true, currency: true, unit: true } },
        },
        orderBy: { sortOrder: 'asc' },
      },
      extraCosts: { orderBy: { sortOrder: 'asc' } },
      category: { select: { id: true, name: true } },
    },
  });
  if (!product) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  return NextResponse.json({ ...product, depots: await itemDepots(prisma, user.companyId, { productId: product.id }, product.stock) });
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const body = await req.json();
  const { parts, extraCosts, ...productFields } = body;

  // Ürün bu firmaya ait değilse parça/ekstra maliyet işlemlerine hiç girme
  const owned = await prisma.product.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { id: true, unit: true, parts: { select: { quantity: true } } } });
  if (!owned) return NextResponse.json({ error: 'Ürün bulunamadı' }, { status: 404 });
  if (dropsQuantities(owned.parts, parts)) return NextResponse.json({ error: OLD_CLIENT_RECIPE }, { status: 409 });
  const foreign = await rejectForeignRefs(user.companyId, {
    productCategory: productFields.categoryId,
    material: Array.isArray(parts) ? parts.map((p: any) => p?.materialId) : [],
  });
  if (foreign) return foreign;

  // Birim listeden seçilir; kaydın eski (listede olmayan) birimi değişmediyse korunur
  const unit = !productFields.unit || productFields.unit === owned.unit ? owned.unit : cleanUnit(productFields.unit);
  if (!unit) return NextResponse.json({ error: 'Geçersiz birim' }, { status: 400 });

  // Stok: form yüklendiğindeki değer (stockLoaded) geldiyse sadece kullanıcının yaptığı
  // değişiklik uygulanır; aradaki fatura/stok hareketleri ezilmez.
  const newStock = productFields.stock === undefined || productFields.stock === '' ? NaN : parseAmount(productFields.stock);
  const loadedStock = productFields.stockLoaded === undefined ? NaN : parseAmount(productFields.stockLoaded);
  const stockChange = !Number.isFinite(newStock)
    ? {}
    : Number.isFinite(loadedStock)
      ? (Math.abs(newStock - loadedStock) > 1e-9 ? { stock: { increment: newStock - loadedStock } } : {})
      : { stock: newStock };

  const pack = packFields(companyProfile(user.companyType).productOptions ? productFields : {}, unit);
  if (!pack.ok) return NextResponse.json({ error: pack.error }, { status: 400 });
  const options = productOptions(companyProfile(user.companyType), productFields);
  await prisma.$transaction(async (tx) => {
    await tx.product.updateMany({
      where: { id: params.id, companyId: user.companyId },
      data: {
        name: productFields.name,
        code: productFields.code || null,
        ...(productFields.gtip !== undefined ? { gtip: normalizeGtip(productFields.gtip) } : {}),
        description: productFields.description || null,
        unit,
        unitPrice: parseFloat(productFields.unitPrice) || 0,
        currency: productFields.currency || 'USD',
        ...(options.trackStock === false ? {} : stockChange),
        ...options,
        ...pack.data,
        notes: productFields.notes || null,
        categoryId: productFields.categoryId || null,
        sizes: cleanSizeList(productFields.sizes),
        // Renk/shore eskiden kaydedilmiyordu; gönderildiyse yazılır
        ...(productFields.colors !== undefined ? { colors: normColors(productFields.colors), renk: normColors(productFields.colors).join(', ') || null } : {}),
        ...(productFields.shore !== undefined ? { shore: String(productFields.shore || '').trim() || null } : {}),
        laborCostPerPair: parseFloat(productFields.laborCostPerPair) || 0,
        laborCurrency: productFields.laborCurrency || 'USD',
        ciftPerKoli: parseFloat(productFields.ciftPerKoli) || 0,
        koliFiyati: parseFloat(productFields.koliFiyati) || 0,
        koliCurrency: productFields.koliCurrency || 'USD',
      },
    });

    if (Array.isArray(parts)) {
      await tx.productPart.deleteMany({ where: { productId: params.id } });
      if (parts.length > 0) {
        await tx.productPart.createMany({
          data: parts.map((p: any, idx: number) => ({
            productId: params.id,
            materialId: p.materialId || null,
            name: p.name || '',
            gramsPerPiece: parseFloat(p.gramsPerPiece) || 0,
            wasteRate: parseFloat(p.wasteRate) || 0,
            quantity: p.quantity === undefined || p.quantity === null ? null : parseFloat(p.quantity) || 0,
            sortOrder: idx,
          })),
        });
      }
    }

    if (Array.isArray(extraCosts)) {
      await tx.productExtraCost.deleteMany({ where: { productId: params.id } });
      if (extraCosts.length > 0) {
        await tx.productExtraCost.createMany({
          data: extraCosts.map((e: any, idx: number) => ({
            productId: params.id,
            name: e.name || '',
            amount: parseFloat(e.amount) || 0,
            currency: e.currency || 'USD',
            sortOrder: idx,
          })),
        });
      }
    }
  });

  const updated = await prisma.product.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: {
      parts: {
        include: {
          material: { select: { id: true, name: true, pricePerKg: true, currency: true, unit: true } },
        },
        orderBy: { sortOrder: 'asc' },
      },
      extraCosts: { orderBy: { sortOrder: 'asc' } },
    },
  });
  return NextResponse.json(updated);
}

export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  await prisma.product.deleteMany({ where: { id: params.id, companyId: user.companyId } });
  return NextResponse.json({ ok: true });
}
