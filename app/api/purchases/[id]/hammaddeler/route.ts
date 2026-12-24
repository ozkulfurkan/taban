import { changeStock } from '@/lib/warehouses';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { rejectForeignRefs } from '@/lib/tenant';

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const purchase = await prisma.purchase.findFirst({
    where: { id: params.id, companyId: user.companyId },
  });
  if (!purchase) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });

  const entries = await (prisma.purchaseMaterial as any).findMany({
    where: { purchaseId: params.id },
    include: {
      material: { select: { id: true, name: true, currency: true, stock: true, unit: true } },
      product: { select: { id: true, name: true, code: true, unit: true, stock: true } },
      subcontractor: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  return NextResponse.json(entries);
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const purchase = await prisma.purchase.findFirst({
    where: { id: params.id, companyId: user.companyId },
  });
  if (!purchase) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });

  const { materialId, kgAmount, pricePerKg, subcontractorId } = await req.json();
  const foreign = await rejectForeignRefs(user.companyId, { material: materialId, subcontractor: subcontractorId });
  if (foreign) return foreign;
  const kg = parseFloat(kgAmount) || 0;
  if (!materialId || kg <= 0) return NextResponse.json({ error: 'materialId ve kgAmount gerekli' }, { status: 400 });

  const material = await prisma.material.findFirst({
    where: { id: materialId, companyId: user.companyId },
  });
  if (!material) return NextResponse.json({ error: 'Hammadde bulunamadı' }, { status: 404 });

  const recomputeTotal = async (tx: any) => {
    const all = await tx.purchaseMaterial.findMany({ where: { purchaseId: params.id } });
    const newTotal = all.reduce((s: number, m: any) => s + (m.kgAmount ?? 0) * (m.pricePerKg ?? 0), 0);
    await tx.purchase.update({ where: { id: params.id }, data: { total: newTotal } });
  };

  if (subcontractorId) {
    const sub = await prisma.subcontractor.findFirst({
      where: { id: subcontractorId, companyId: user.companyId },
    });
    if (!sub) return NextResponse.json({ error: 'Fasoncu bulunamadı' }, { status: 404 });

    const entry = await prisma.$transaction(async (tx) => {
      const created = await tx.purchaseMaterial.create({
        data: { purchaseId: params.id, materialId, kgAmount: kg, unit: material.unit, pricePerKg: pricePerKg ? parseFloat(pricePerKg) : null, subcontractorId },
        include: {
          material: { select: { id: true, name: true, currency: true, stock: true, unit: true } },
          subcontractor: { select: { id: true, name: true } },
        },
      });

      const existingStock = await tx.subcontractorStock.findFirst({
        where: { subcontractorId, materialId },
      });
      if (existingStock) {
        await tx.subcontractorStock.update({ where: { id: existingStock.id }, data: { quantity: { increment: kg } } });
      } else {
        await tx.subcontractorStock.create({ data: { subcontractorId, materialId, quantity: kg } });
      }
      await recomputeTotal(tx);
      return created;
    });

    return NextResponse.json(entry);
  }

  const entry = await prisma.$transaction(async tx => {
    const created = await tx.purchaseMaterial.create({
      data: { purchaseId: params.id, materialId, kgAmount: kg, unit: material.unit, pricePerKg: pricePerKg ? parseFloat(pricePerKg) : null },
      include: {
        material: { select: { id: true, name: true, currency: true, stock: true, unit: true } },
        subcontractor: { select: { id: true, name: true } },
      },
    });
    await changeStock(tx, user.companyId, { materialId }, kg, purchase.warehouseId);
    return created;
  });
  // Recompute total after non-transactional create
  await prisma.$transaction(async (tx) => { await recomputeTotal(tx); });
  return NextResponse.json(entry);
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const purchase = await prisma.purchase.findFirst({
    where: { id: params.id, companyId: user.companyId },
  });
  if (!purchase) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });

  const { entryId, pricePerKg } = await req.json();
  if (!entryId) return NextResponse.json({ error: 'entryId gerekli' }, { status: 400 });

  // Kalem bu alışa ait olmalı (başka firmanın alış kalemi güncellenemez)
  const entry = await (prisma.purchaseMaterial as any).findFirst({ where: { id: entryId, purchaseId: params.id }, select: { id: true } });
  if (!entry) return NextResponse.json({ error: 'Kalem bulunamadı' }, { status: 404 });

  await prisma.$transaction(async (tx) => {
    await (tx.purchaseMaterial as any).update({
      where: { id: entry.id },
      data: { pricePerKg: pricePerKg != null ? parseFloat(pricePerKg) : null },
    });
    const all = await (tx.purchaseMaterial as any).findMany({ where: { purchaseId: params.id } });
    const newTotal = all.reduce((s: number, m: any) => s + (m.kgAmount ?? 0) * (m.pricePerKg ?? 0), 0);
    await tx.purchase.update({ where: { id: params.id }, data: { total: newTotal } });
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const { entryId } = await req.json();
  if (!entryId) return NextResponse.json({ error: 'entryId gerekli' }, { status: 400 });

  const entry = await (prisma.purchaseMaterial as any).findFirst({ where: { id: entryId, purchaseId: params.id } });
  if (!entry) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });

  const purchase = await prisma.purchase.findFirst({ where: { id: params.id, companyId: user.companyId } });
  if (!purchase) return NextResponse.json({ error: 'Bu işlem için yetkiniz yok.' }, { status: 403 });

  const recomputeTotalAfterDelete = async (tx: any) => {
    const all = await tx.purchaseMaterial.findMany({ where: { purchaseId: params.id } });
    const newTotal = all.reduce((s: number, m: any) => s + (m.kgAmount ?? 0) * (m.pricePerKg ?? 0), 0);
    await tx.purchase.update({ where: { id: params.id }, data: { total: newTotal } });
  };

  if (entry.subcontractorId) {
    await prisma.$transaction(async (tx) => {
      await (tx.purchaseMaterial as any).delete({ where: { id: entryId } });
      const ss = await tx.subcontractorStock.findFirst({
        where: { subcontractorId: entry.subcontractorId!, materialId: entry.materialId },
      });
      if (ss) {
        await tx.subcontractorStock.update({ where: { id: ss.id }, data: { quantity: { decrement: entry.kgAmount } } });
      }
      await recomputeTotalAfterDelete(tx);
    });
  } else if (entry.productId) {
    await prisma.$transaction(async (tx) => {
      await (tx.purchaseMaterial as any).delete({ where: { id: entryId } });
      await changeStock(tx, user.companyId, { productId: entry.productId }, -entry.kgAmount, purchase.warehouseId);
      await recomputeTotalAfterDelete(tx);
    });
  } else {
    await prisma.$transaction(async (tx) => {
      await (tx.purchaseMaterial as any).delete({ where: { id: entryId } });
      if (entry.materialId) {
        await changeStock(tx, user.companyId, { materialId: entry.materialId }, -entry.kgAmount, purchase.warehouseId);
      }
      await recomputeTotalAfterDelete(tx);
    });
  }

  return NextResponse.json({ ok: true });
}
