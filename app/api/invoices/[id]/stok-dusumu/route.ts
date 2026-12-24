import { partNeed, partUnit } from '@/lib/material-needs';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { deductsAtProduction } from '@/lib/production';
import { rejectForeignRefs } from '@/lib/tenant';

// GET: faturadaki ürünlere göre hammadde kullanımını hesapla
export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const invoice = await prisma.invoice.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: {
      items: {
        where: { productId: { not: null } },
        include: {
          product: {
            include: {
              parts: {
                include: { material: true },
              },
            },
          },
        },
      },
    },
  });

  if (!invoice) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });

  // Her hammadde için toplam kg kullanımını hesapla
  const materialMap = new Map<string, { materialId: string; name: string; unit: string; currentStock: number; kgAmount: number }>();

  for (const item of invoice.items) {
    if (!item.product) continue;
    const qty = item.quantity;

    for (const part of item.product.parts) {
      if (!part.materialId || !part.material) continue;
      const kgUsed = partNeed(part, qty);

      if (materialMap.has(part.materialId)) {
        materialMap.get(part.materialId)!.kgAmount += kgUsed;
      } else {
        materialMap.set(part.materialId, {
          materialId: part.materialId,
          name: part.material.name,
          unit: partUnit(part, part.material),
          currentStock: part.material.stock,
          kgAmount: kgUsed,
        });
      }
    }
  }

  return NextResponse.json({
    stockDeducted: invoice.stockDeducted,
    adjustments: Array.from(materialMap.values()).map(m => ({
      ...m,
      kgAmount: Math.round(m.kgAmount * 1000) / 1000,
    })),
  });
}

// POST: stok düşümünü onayla
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const invoice = await prisma.invoice.findFirst({
    where: { id: params.id, companyId: user.companyId },
  });

  if (!invoice) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  // İade edilen ürün stoğa ürün olarak döner; hammadde yeniden düşülmez
  if (invoice.isReturn) return NextResponse.json({ error: 'İade faturasında hammadde düşümü yapılmaz' }, { status: 400 });
  const company = await prisma.company.findUnique({ where: { id: user.companyId }, select: { companyType: true, materialDeduction: true } });
  if (deductsAtProduction(company)) return NextResponse.json({ error: 'Hammadde üretim girişinde düşüyor; satışta yeniden düşülmez' }, { status: 400 });
  if (invoice.stockDeducted) return NextResponse.json({ error: 'Stok düşümü zaten yapıldı' }, { status: 400 });

  const { adjustments } = await req.json() as { adjustments: { materialId: string; kgAmount: number }[] };
  const foreign = await rejectForeignRefs(user.companyId, { material: (adjustments ?? []).map(a => a?.materialId) });
  if (foreign) return foreign;

  await prisma.$transaction(async (tx) => {
    for (const adj of adjustments) {
      if (adj.kgAmount <= 0) continue;
      await tx.material.updateMany({
        where: { id: adj.materialId, companyId: user.companyId },
        data: { stock: { decrement: adj.kgAmount } },
      });
    }
    await tx.invoice.update({
      where: { id: params.id },
      data: { stockDeducted: true },
    });
  });

  return NextResponse.json({ ok: true });
}
