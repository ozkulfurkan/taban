export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { duplicateGuarded } from '@/lib/request-dedup';
import { logAction, getIp } from '@/lib/audit-logger';
import { createSample, listRow, sampleCounts, sampleWhere, staffUser } from '@/lib/samples';

// Numune listesi: durum, müşteri, ürün, tarih, arama filtreleri + üst sayaçlar
export async function GET(req: NextRequest) {
  const user = await staffUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const limit = Math.min(100, Math.max(1, Number(sp.get('limit')) || 50));
  const where = sampleWhere(user.companyId, sp);
  const [rows, total, counts] = await Promise.all([
    prisma.sample.findMany({
      where,
      include: { customer: { select: { id: true, name: true } }, items: true, order: { select: { id: true, orderNo: true } } },
      orderBy: [{ requestedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit, take: limit,
    }),
    prisma.sample.count({ where }),
    sp.get('counts') === '0' ? null : sampleCounts(user.companyId),
  ]);
  return NextResponse.json({ items: rows.map(listRow), total, page, limit, counts });
}

async function create(req: NextRequest) {
  const user = await staffUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const r = await createSample(user, body);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'CREATE', entity: 'Sample', entityId: r.sample.id,
    detail: `Numune kaydı — ${r.sample.no}`, ip: getIp(req),
  });
  return NextResponse.json(r.sample, { status: 201 });
}

export const POST = duplicateGuarded('samples', create);
