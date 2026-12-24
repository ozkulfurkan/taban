export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { rejectForeignRefs } from '@/lib/tenant';
import { OLD_CLIENT_RECIPE, dropsQuantities, parseProductCost } from '@/lib/product-cost';

// Ürünün yalnız maliyet alanlarını yazar: stok, renk, numara, kategori ve açıklamaya dokunmaz.
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!user.companyId) return NextResponse.json({ error: 'Firma bulunamadı' }, { status: 400 });
  const owned = await prisma.product.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { id: true, parts: { select: { quantity: true } } } });
  if (!owned) return NextResponse.json({ error: 'Ürün bulunamadı' }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (dropsQuantities(owned.parts, body?.parts)) return NextResponse.json({ error: OLD_CLIENT_RECIPE }, { status: 409 });
  const r = parseProductCost(body);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  const { parts, extraCosts, ...fields } = r.data;
  const foreign = await rejectForeignRefs(user.companyId, { material: parts.map(p => p.materialId) });
  if (foreign) return foreign;
  await prisma.product.update({
    where: { id: params.id },
    data: {
      ...fields,
      parts: { deleteMany: {}, create: parts.map((x, i) => ({ ...x, sortOrder: i })) },
      extraCosts: { deleteMany: {}, create: extraCosts.map((x, i) => ({ ...x, sortOrder: i })) },
    },
  });
  return NextResponse.json({ id: params.id, name: fields.name });
}
