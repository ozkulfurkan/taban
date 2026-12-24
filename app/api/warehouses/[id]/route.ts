export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { assertDepotNameFree, cleanDepotName, depotStock, MAIN_DEPOT, MAIN_ID, removeDepot } from '@/lib/warehouses';
import { depotMoves } from '@/lib/warehouse-moves';
import { warehouseErrorResponse } from '@/lib/warehouse-route';

type Ctx = { params: { id: string } };
const me = async () => {
  const user = (await getServerSession(authOptions))?.user as any;
  return user?.companyId && user.type !== 'portal' ? user : null;
};
const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

// GET: depodaki ürünler ve son hareketler. id "ana": Ana Depo
export async function GET(_req: NextRequest, { params }: Ctx) {
  const user = await me();
  if (!user) return unauthorized();
  const main = params.id === MAIN_ID;
  const w = main ? null : await prisma.warehouse.findFirst({ where: { id: params.id, companyId: user.companyId } });
  if (!main && !w) return NextResponse.json({ error: 'Depo bulunamadı' }, { status: 404 });
  const [stock, moves] = await Promise.all([depotStock(prisma, user.companyId, w?.id ?? null), depotMoves(prisma, user.companyId, w?.id ?? null)]);
  return NextResponse.json({ id: params.id, name: w?.name ?? MAIN_DEPOT, main, archived: !!w?.archivedAt, stock, moves });
}

// PATCH: { name } ya da { archived: false } (kapatılan depoyu yeniden aç)
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const user = await me();
  if (!user) return unauthorized();
  const w = await prisma.warehouse.findFirst({ where: { id: params.id, companyId: user.companyId } });
  if (!w) return NextResponse.json({ error: params.id === MAIN_ID ? "Ana Depo'nun adı değiştirilemez" : 'Depo bulunamadı' }, { status: params.id === MAIN_ID ? 400 : 404 });
  const body = await req.json().catch(() => ({}));
  try {
    const data: { name?: string; archivedAt?: null } = {};
    if (body?.name !== undefined) { data.name = cleanDepotName(body.name); await assertDepotNameFree(prisma, user.companyId, data.name, w.id); }
    if (body?.archived === false) data.archivedAt = null;
    const r = await prisma.warehouse.update({ where: { id: w.id }, data, select: { id: true, name: true } });
    await logAction({ companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'Warehouse', entityId: w.id, detail: data.name && data.name !== w.name ? `Depo adı değişti: ${w.name} → ${data.name}` : `Depo güncellendi: ${r.name}`, ip: getIp(req) });
    return NextResponse.json(r);
  } catch (e: any) {
    if (e?.code === 'P2002') return NextResponse.json({ error: 'Bu adda bir depo zaten var' }, { status: 409 });
    return warehouseErrorResponse(e);
  }
}

// DELETE: hiç kullanılmadıysa siler, geçmişi varsa kapatır; içinde ürün varken 409
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const user = await me();
  if (!user) return unauthorized();
  if (params.id === MAIN_ID) return NextResponse.json({ error: 'Ana Depo silinemez' }, { status: 400 });
  try {
    const w = await prisma.warehouse.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { name: true } });
    const result = await prisma.$transaction(tx => removeDepot(tx, user.companyId, params.id));
    await logAction({ companyId: user.companyId, userId: user.id, userName: user.name, action: 'DELETE', entity: 'Warehouse', entityId: params.id, detail: `Depo ${result === 'deleted' ? 'silindi' : 'kapatıldı'}: ${w?.name}`, ip: getIp(req) });
    return NextResponse.json({ result });
  } catch (e) { return warehouseErrorResponse(e); }
}
