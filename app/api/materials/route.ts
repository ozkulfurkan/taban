export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession, unauthorized, badRequest } from '@/lib/helpers';
import { logAction, getIp } from '@/lib/audit-logger';
import { idsMatching } from '@/lib/search-db';
import { isMaterialUnit } from '@/lib/material-units';

export async function GET(req: NextRequest) {
  try {
    const session = await getAuthSession() as any;
    if (!session?.user) return unauthorized();

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') ?? '';

    // Her rolde yalnızca oturumdaki firmanın hammaddeleri (platform yöneticisi dahil)
    if (!session.user.companyId) return badRequest('No company assigned');
    const where: any = { companyId: session.user.companyId };
    if (search) {
      where.id = { in: await idsMatching('Material', where.companyId, search) };
    }

    const materials = await prisma.material.findMany({
      where,
      include: {
        priceHistory: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return NextResponse.json(materials);
  } catch (error: any) {
    console.error('GET materials error:', error);
    return NextResponse.json({ error: 'İşlem yapılamadı. Yeniden deneyin.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getAuthSession() as any;
  if (!session?.user) return unauthorized();
  if (session.user.role === 'VIEWER') return NextResponse.json({ error: 'Bu işlem için yetkiniz yok.' }, { status: 403 });

  const body = await req.json();
  const { name, category, supplier, pricePerKg, currency, description, unit } = body ?? {};

  if (!name || pricePerKg == null) return badRequest('Name and price required');
  if (unit != null && !isMaterialUnit(unit)) return badRequest('Geçersiz birim');

  const companyId = session.user.companyId;
  if (!companyId) return badRequest('No company assigned');

  try {

    const material = await prisma.material.create({
      data: {
        companyId,
        name,
        category: category || null,
        supplier: supplier ?? '',
        pricePerKg: parseFloat(pricePerKg),
        currency: currency ?? 'TRY',
        description: description ?? '',
        unit: unit ?? 'kg',
      },
    });

    await prisma.priceHistory.create({
      data: {
        materialId: material.id,
        pricePerKg: material.pricePerKg,
        currency: material.currency,
      },
    });

    await logAction({
      companyId,
      userId: session.user.id,
      userName: session.user.name,
      action: 'CREATE',
      entity: 'Material',
      entityId: material.id,
      detail: `Hammadde oluşturuldu — ${material.name}`,
      meta: { pricePerKg: material.pricePerKg, currency: material.currency },
      ip: getIp(req),
    });
    return NextResponse.json(material, { status: 201 });
  } catch (error: any) {
    console.error('POST materials error:', error);
    await logAction({
      companyId,
      userId: session.user.id,
      userName: session.user.name,
      action: 'ERROR',
      entity: 'Material',
      detail: `Hammadde oluşturulamadı: ${error?.message ?? 'Bilinmeyen hata'}`,
      meta: { input: { name } },
      ip: getIp(req),
    });
    return NextResponse.json({ error: 'İşlem yapılamadı. Yeniden deneyin.' }, { status: 500 });
  }
}
