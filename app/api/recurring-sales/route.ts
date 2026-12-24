import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { duplicateGuarded } from '@/lib/request-dedup';
import { rejectForeignRefs } from '@/lib/tenant';
import { trDayStart } from '@/lib/order-due';
import { recurringFields, recurringOut } from '@/lib/recurring-run';

export const dynamic = 'force-dynamic';

// Tekrarlayan satışlar. ?due=1: yalnız günü gelenlerin sayısı (ana sayfa ve satış listesi uyarısı)
export async function GET(req: NextRequest) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const due = new URL(req.url).searchParams.get('due') === '1';
  const rows = await prisma.recurringSale.findMany({
    where: { companyId: user.companyId, ...(due ? { active: true, nextDate: { lt: trDayStart(new Date(), 1) } } : {}) },
    include: { customer: { select: { id: true, name: true } } }, orderBy: [{ active: 'desc' }, { nextDate: 'asc' }], take: 500,
  });
  const items = rows.map(recurringOut);
  return NextResponse.json(due ? { due: items.filter(i => i.state === 'due').length } : { items });
}

async function create(req: NextRequest) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (!body?.customerId) return NextResponse.json({ error: 'Müşteri seçilmedi' }, { status: 400 });
  const foreign = await rejectForeignRefs(user.companyId, { customer: body.customerId, product: Array.isArray(body.items) ? body.items.map((i: any) => i?.productId) : [] });
  if (foreign) return foreign;
  const f = await recurringFields(user.companyId, body.customerId, body);
  if (!f.ok) return NextResponse.json({ error: f.error }, { status: f.status });
  const r = await prisma.recurringSale.create({ data: { ...f.data, companyId: user.companyId, customerId: body.customerId, createdById: user.id ?? null } });
  await logAction({ companyId: user.companyId, userId: user.id, userName: user.name, action: 'CREATE', entity: 'RecurringSale', entityId: r.id, detail: `Tekrarlayan satış eklendi — ${r.name}`, ip: getIp(req) });
  return NextResponse.json(recurringOut(r), { status: 201 });
}

export const POST = duplicateGuarded('recurring-sales', create);
