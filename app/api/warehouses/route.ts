export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { hasFullAccess } from '@/lib/access';
import { logAction, getIp } from '@/lib/audit-logger';
import { assertDepotNameFree, cleanDepotName, listDepots } from '@/lib/warehouses';
import { warehouseErrorResponse } from '@/lib/warehouse-route';

// GET: depo seçme kutuları için açık ek depolar [{ id, name }] (boşsa ekranda depo seçimi çıkmaz).
// ?ozet=1: Depolar sayfası; Ana Depo ve kapatılanlar dahil, kaç çeşit ürün olduğuyla.
export async function GET(req: NextRequest) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (req.nextUrl.searchParams.get('ozet') === '1') return NextResponse.json(await listDepots(prisma, user.companyId));
  return NextResponse.json(await prisma.warehouse.findMany({ where: { companyId: user.companyId, archivedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true } }));
}

// POST: { name } yeni depo
export async function POST(req: NextRequest) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const pages: string[] = user.allowedPages ?? [];
  if (!hasFullAccess(user) && !pages.includes('products') && !pages.includes('materials')) return NextResponse.json({ error: 'Depo açmak için Ürünler yetkisi gerekir' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  try {
    const name = cleanDepotName(body?.name);
    await assertDepotNameFree(prisma, user.companyId, name);
    if ((await prisma.warehouse.count({ where: { companyId: user.companyId } })) >= 100) return NextResponse.json({ error: 'En fazla 100 depo açılabilir' }, { status: 400 });
    const w = await prisma.warehouse.create({ data: { companyId: user.companyId, name }, select: { id: true, name: true } });
    await logAction({ companyId: user.companyId, userId: user.id, userName: user.name, action: 'CREATE', entity: 'Warehouse', entityId: w.id, detail: `Depo açıldı: ${name}`, ip: getIp(req) });
    return NextResponse.json(w, { status: 201 });
  } catch (e: any) {
    if (e?.code === 'P2002') return NextResponse.json({ error: 'Bu adda bir depo zaten var' }, { status: 409 });
    return warehouseErrorResponse(e);
  }
}
