import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { rejectForeignRefs } from '@/lib/tenant';
import { proformaFields } from '@/lib/proforma-save';
import type { ProformaItem } from '@/lib/proforma';

export const dynamic = 'force-dynamic';

const CONVERTED = 'Bu proforma satışa çevrildi; değiştirilemez ve silinemez. Satışı silerseniz proforma yeniden açılır.';

async function staff() {
  const user = (await getServerSession(authOptions))?.user as any;
  return user?.companyId && user.type !== 'portal' ? user : null;
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const p = await prisma.proforma.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: { customer: { select: { id: true, name: true, email: true, phone: true, currency: true, isForeign: true } }, invoice: { select: { id: true, invoiceNo: true } } },
  });
  if (!p) return NextResponse.json({ error: 'Proforma bulunamadı' }, { status: 404 });
  // Bu arada silinmiş ürünün kalemi serbest kalem olarak döner: düzenleme ve satışa çevirme takılmaz
  const items = p.items as unknown as ProformaItem[];
  const ids = items.map(i => i.productId).filter((x): x is string => !!x);
  const alive = new Set((ids.length ? await prisma.product.findMany({ where: { id: { in: ids }, companyId: user.companyId }, select: { id: true } }) : []).map(x => x.id));
  return NextResponse.json({ ...p, items: items.map(i => (i.productId && !alive.has(i.productId) ? { ...i, productId: null } : i)) });
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const existing = await prisma.proforma.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { customerId: true, no: true, invoiceId: true } });
  if (!existing) return NextResponse.json({ error: 'Proforma bulunamadı' }, { status: 404 });
  if (existing.invoiceId) return NextResponse.json({ error: CONVERTED }, { status: 409 });
  const body = await req.json().catch(() => ({}));
  const foreign = await rejectForeignRefs(user.companyId, { product: Array.isArray(body.items) ? body.items.map((i: any) => i?.productId) : [] });
  if (foreign) return foreign;
  // Müşteri değişmez: fiyatlar ve döviz müşteriye göredir
  const f = await proformaFields(user.companyId, existing.customerId, body);
  if (!f.ok) return NextResponse.json({ error: f.error }, { status: f.status });
  const r = await prisma.proforma.updateMany({ where: { id: params.id, companyId: user.companyId, invoiceId: null }, data: f.data });
  if (!r.count) return NextResponse.json({ error: CONVERTED }, { status: 409 });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'Proforma', entityId: params.id,
    detail: `Proforma güncellendi — ${existing.no}`, meta: { total: f.data.total, currency: f.data.currency }, ip: getIp(req),
  });
  return NextResponse.json(await prisma.proforma.findUnique({ where: { id: params.id } }));
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const existing = await prisma.proforma.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { no: true } });
  if (!existing) return NextResponse.json({ error: 'Proforma bulunamadı' }, { status: 404 });
  const r = await prisma.proforma.deleteMany({ where: { id: params.id, companyId: user.companyId, invoiceId: null } });
  if (!r.count) return NextResponse.json({ error: CONVERTED }, { status: 409 });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'DELETE', entity: 'Proforma', entityId: params.id,
    detail: `Proforma silindi — ${existing.no}`, ip: getIp(req),
  });
  return NextResponse.json({ ok: true });
}
