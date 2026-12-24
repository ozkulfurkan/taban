import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { duplicateGuarded } from '@/lib/request-dedup';
import { rejectForeignRefs } from '@/lib/tenant';
import { pageParams, pageResult } from '@/lib/pagination';
import { idsMatching } from '@/lib/search-db';
import { createProforma, proformaFields } from '@/lib/proforma-save';

export const dynamic = 'force-dynamic';

// Proforma faturalar: ?customerId=&q=&open=1 (yalnız satışa çevrilmemişler)&page=&limit=
export async function GET(req: NextRequest) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const q = sp.get('q')?.trim();
  const customerId = sp.get('customerId');
  const where: any = {
    companyId: user.companyId,
    ...(customerId ? { customerId } : {}),
    ...(sp.get('open') === '1' ? { invoiceId: null } : {}),
    ...(q ? { OR: [{ no: { contains: q, mode: 'insensitive' } }, { customerId: { in: await idsMatching('Customer', user.companyId, q) } }] } : {}),
  };
  const { page, limit, skip, take } = pageParams(sp);
  const [items, total] = await Promise.all([
    prisma.proforma.findMany({
      where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip, take,
      select: { id: true, no: true, date: true, validUntil: true, currency: true, total: true, invoiceId: true, customer: { select: { id: true, name: true } } },
    }),
    prisma.proforma.count({ where }),
  ]);
  return NextResponse.json(pageResult(items, total, page, limit));
}

async function create(req: NextRequest) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (!body?.customerId) return NextResponse.json({ error: 'Müşteri seçilmedi' }, { status: 400 });
  const foreign = await rejectForeignRefs(user.companyId, { customer: body.customerId, product: Array.isArray(body.items) ? body.items.map((i: any) => i?.productId) : [] });
  if (foreign) return foreign;
  const f = await proformaFields(user.companyId, body.customerId, body);
  if (!f.ok) return NextResponse.json({ error: f.error }, { status: f.status });
  const p = await createProforma(user.companyId, user, body.customerId, f.data);
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'CREATE', entity: 'Proforma', entityId: p.id,
    detail: `Proforma oluşturuldu — ${p.no}`, meta: { total: p.total, currency: p.currency }, ip: getIp(req),
  });
  return NextResponse.json(p, { status: 201 });
}

export const POST = duplicateGuarded('proformas', create);
