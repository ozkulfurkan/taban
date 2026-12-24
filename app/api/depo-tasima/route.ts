export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { nowUtc, parseDocDate } from '@/lib/time';
import { parseAmount } from '@/lib/money';
import { createTransfer, depotName } from '@/lib/warehouses';
import { warehouseErrorResponse } from '@/lib/warehouse-route';

const me = async () => {
  const user = (await getServerSession(authOptions))?.user as any;
  return user?.companyId && user.type !== 'portal' ? user : null;
};

// GET: son taşımalar
export async function GET() {
  const user = await me();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const rows = await prisma.warehouseTransfer.findMany({
    where: { companyId: user.companyId }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 50,
    include: { items: { select: { id: true, name: true, unit: true, quantity: true } }, from: { select: { name: true } }, to: { select: { name: true } } },
  });
  return NextResponse.json(rows.map(t => ({ id: t.id, date: t.date, notes: t.notes, from: depotName(t.from), to: depotName(t.to), items: t.items })));
}

// POST: { fromId, toId, date?, notes?, items: [{ productId | materialId, quantity }] }; "ana" ya da boş: Ana Depo
export async function POST(req: NextRequest) {
  const user = await me();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const date = body?.date ? parseDocDate(body.date) : nowUtc();
  if (!date) return NextResponse.json({ error: 'Tarih geçersiz' }, { status: 400 });
  const id = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const items = (Array.isArray(body?.items) ? body.items.slice(0, 500) : []).map((i: any) => ({ productId: id(i?.productId), materialId: id(i?.materialId), quantity: parseAmount(i?.quantity) }));
  const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 500) || null : null;
  try {
    const t = await prisma.$transaction(tx => createTransfer(tx, user.companyId, user.id ?? null, { fromId: body?.fromId, toId: body?.toId, date, notes, items }), { timeout: 30_000 });
    await logAction({
      companyId: user.companyId, userId: user.id, userName: user.name, action: 'CREATE', entity: 'WarehouseTransfer', entityId: t.id,
      detail: `Depolar arası taşıma: ${depotName(t.from)} → ${depotName(t.to)}, ${t.items.length} kalem`, meta: { items: t.items.map(i => ({ name: i.name, quantity: i.quantity })) }, ip: getIp(req),
    });
    return NextResponse.json({ id: t.id }, { status: 201 });
  } catch (e) { return warehouseErrorResponse(e); }
}
