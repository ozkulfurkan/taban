export const dynamic = 'force-dynamic';

import { companyProfile } from '@/lib/company-profile';
import { cleanUnit } from '@/lib/units';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { rejectForeignRefs } from '@/lib/tenant';
import { calcProductCost, costInputOf, marginFromPrice, parseProductCost } from '@/lib/product-cost';

// Maliyet Hesaplama listesi: ürünler, çift maliyeti ve kâr marjı (firma kurlarıyla)
export async function GET() {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!user.companyId) return NextResponse.json({ error: 'Firma bulunamadı' }, { status: 400 });
  const [products, company] = await Promise.all([
    prisma.product.findMany({
      where: { companyId: user.companyId },
      select: {
        id: true, name: true, code: true, unit: true, unitPrice: true, currency: true, updatedAt: true,
        laborCostPerPair: true, laborCurrency: true, ciftPerKoli: true, koliFiyati: true, koliCurrency: true,
        parts: { select: { name: true, gramsPerPiece: true, wasteRate: true, quantity: true, material: { select: { pricePerKg: true, currency: true } } } },
        extraCosts: { select: { name: true, amount: true, currency: true } },
      },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.company.findUnique({ where: { id: user.companyId }, select: { usdToTry: true, eurToTry: true } }),
  ]);
  const rates = { usdToTry: company?.usdToTry || 1, eurToTry: company?.eurToTry || 1 };
  return NextResponse.json({
    rates,
    items: products.map(p => {
      const c = calcProductCost(costInputOf(p), rates);
      return {
        id: p.id, name: p.name, code: p.code, unit: p.unit, unitPrice: p.unitPrice, currency: p.currency, updatedAt: p.updatedAt,
        partCount: p.parts.length, cost: c.total, margin: c.total > 0 ? marginFromPrice(c.total, p.unitPrice) : null,
        rateMissing: c.missingRates.length > 0,
      };
    }),
  });
}

// Hesaptan yeni ürün: reçete, işçilik, koli ve ek maliyetler ürün kartına tek seferde yazılır
export async function POST(req: NextRequest) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!user.companyId) return NextResponse.json({ error: 'Firma bulunamadı' }, { status: 400 });
  const body = await req.json().catch(() => null);
  const r = parseProductCost(body);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  const { parts, extraCosts, ...fields } = r.data;
  const foreign = await rejectForeignRefs(user.companyId, { material: parts.map(p => p.materialId) });
  if (foreign) return foreign;
  // Taban üreticisinde hesap her zaman çift içindir; diğerlerinde birim formda seçilir
  const profile = companyProfile(user.companyType);
  const unit = profile.recipeQuantity ? cleanUnit(body.unit ?? profile.defaultUnit) : 'çift';
  if (!unit) return NextResponse.json({ error: 'Birim geçersiz' }, { status: 400 });
  const p = await prisma.product.create({
    data: {
      ...fields, companyId: user.companyId, unit,
      parts: { create: parts.map((x, i) => ({ ...x, sortOrder: i })) },
      extraCosts: { create: extraCosts.map((x, i) => ({ ...x, sortOrder: i })) },
    },
    select: { id: true, name: true },
  });
  return NextResponse.json(p, { status: 201 });
}
