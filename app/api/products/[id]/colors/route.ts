export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { normColors } from '@/lib/product-colors';

/**
 * G-27 A-1: yalnız ürünün hazır renklerini yazar (mobil ürün detayı).
 * Ürünün tamamını yeniden yazan PUT /api/products/[id] fiyat ve kod gibi alanları da beklediği için ayrı uç.
 * Yazma yetkisi middleware'de (/api/products).
 */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body?.colors)) return NextResponse.json({ error: 'Renk listesi gerekli' }, { status: 400 });
  const colors = normColors(body.colors);
  const r = await prisma.product.updateMany({
    where: { id: params.id, companyId: user.companyId },
    data: { colors, renk: colors.join(', ') || null },
  });
  if (!r.count) return NextResponse.json({ error: 'Ürün bulunamadı' }, { status: 404 });
  return NextResponse.json({ ok: true, colors });
}
