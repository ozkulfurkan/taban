import { contactError } from '@/lib/contact-validate';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { purchaseBalanceEffect, round2 } from '@/lib/money';
import { logAction, getIp } from '@/lib/audit-logger';
import { rejectForeignRefs } from '@/lib/tenant';
import { partyInputError } from '@/lib/party-input';
import { findSameName } from '@/lib/search-db';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json([]);

  const { searchParams } = req.nextUrl;
  const categoryId = searchParams.get('categoryId');
  const where: any = { companyId: user.companyId, status: { not: 1 } };
  if (categoryId) where.categoryId = categoryId;

  const suppliers = await (prisma as any).supplier.findMany({
    where,
    include: { _count: { select: { purchases: true } }, category: { select: { id: true, name: true } } },
    orderBy: { name: 'asc' },
  });

  const result = await Promise.all(suppliers.map(async (s: any) => {
    const [purchases, payments] = await Promise.all([
      prisma.purchase.findMany({
        where: { supplierId: s.id },
        select: { total: true, isReturn: true },
      }),
      prisma.payment.findMany({
        where: { supplierId: s.id, type: 'PAID' },
        select: { amount: true, method: true, notes: true },
      }),
    ]);

    const totalPurchased = round2(purchases.reduce((s, p) => s + purchaseBalanceEffect(p), 0));

    let balanceDelta = 0;
    let totalPaid = 0;
    for (const p of payments) {
      if (p.method === 'Borç Fişi' || (p.method === 'Bakiye Düzeltme' && p.notes?.startsWith('+'))) {
        balanceDelta += p.amount;
      } else {
        balanceDelta -= p.amount;
        totalPaid += p.amount;
      }
    }
    const balance = totalPurchased + balanceDelta;

    return {
      ...s,
      totalPurchased,
      totalPaid,
      balance,
    };
  }));

  return NextResponse.json(result);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json({ error: 'Firma bulunamadı.' }, { status: 400 });

  const body = await req.json();
  const contactErr = contactError(body);
  if (contactErr) return NextResponse.json({ error: contactErr }, { status: 400 });
  const inputError = partyInputError(body);
  if (inputError) return NextResponse.json({ error: inputError }, { status: 400 });
  body.name = body.name.trim();
  // Aynı adlı kayıt varsa önce kullanıcıya sor (engellemez; onaylanırsa allowDuplicate ile gelir)
  if (!body.allowDuplicate) {
    const existing = await findSameName('Supplier', user.companyId, body.name);
    if (existing) {
      return NextResponse.json({
        error: `"${existing.name}" adında bir tedarikçi zaten var.`,
        code: 'DUPLICATE_NAME',
        existing,
      }, { status: 409 });
    }
  }
  const foreign = await rejectForeignRefs(user.companyId, { supplierCategory: body?.categoryId });
  if (foreign) return foreign;
  try {
    const supplier = await (prisma as any).supplier.create({
      data: {
        companyId: user.companyId,
        name: body.name,
        taxId: typeof body.taxId === 'string' && body.taxId.trim() ? body.taxId.replace(/\s/g, '') : null,
        email: body.email || null,
        phone: body.phone || null,
        address: body.address || null,
        ...(body.taxOffice !== undefined ? { taxOffice: typeof body.taxOffice === 'string' && body.taxOffice.trim() ? body.taxOffice.trim().slice(0, 100) : null } : {}),
        ...(body.city !== undefined ? { city: typeof body.city === 'string' && body.city.trim() ? body.city.trim().slice(0, 60) : null } : {}),
        ...(body.district !== undefined ? { district: typeof body.district === 'string' && body.district.trim() ? body.district.trim().slice(0, 60) : null } : {}),
        ...(body.postalCode !== undefined ? { postalCode: typeof body.postalCode === 'string' && body.postalCode.replace(/\s/g, '') ? body.postalCode.replace(/\s/g, '') : null } : {}),
        currency: body.currency || 'USD',
        notes: body.notes || null,
        categoryId: body.categoryId || null,
      },
    });
    await logAction({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: 'CREATE',
      entity: 'Supplier',
      entityId: supplier.id,
      detail: `Tedarikçi oluşturuldu — ${supplier.name}`,
      ip: getIp(req),
    });
    return NextResponse.json(supplier);
  } catch (err: any) {
    await logAction({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: 'ERROR',
      entity: 'Supplier',
      detail: `Tedarikçi oluşturulamadı: ${err?.message ?? 'Bilinmeyen hata'}`,
      meta: { input: { name: body.name } },
      ip: getIp(req),
    });
    return NextResponse.json({ error: 'Tedarikçi oluşturulamadı' }, { status: 500 });
  }
}
