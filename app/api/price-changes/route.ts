import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { applyPrices } from '@/lib/bulk-price-data';
import { duplicateGuarded } from '@/lib/request-dedup';
import { getIp, logAction } from '@/lib/audit-logger';

const unauthorized = () => NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });

// Toplu fiyat değişikliği geçmişi (son 50)
export async function GET() {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId) return unauthorized();
  const changes = await prisma.priceChange.findMany({
    where: { companyId: user.companyId }, orderBy: { createdAt: 'desc' }, take: 50, include: { _count: { select: { items: true } } },
  });
  return NextResponse.json(changes.map(({ _count, ...c }) => ({ ...c, count: _count.items })));
}

// Uygula: { rule, productIds, includeCustomer, rows: [{ kind, id, old, new }] }
export const POST = duplicateGuarded('price-change', async (req: NextRequest) => {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId) return unauthorized();
  const r = await applyPrices(user, await req.json().catch(() => null));
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'PriceChange', entityId: r.id,
    detail: `Toplu fiyat değişikliği: ${r.summary}, ${r.count} fiyat`, ip: getIp(req),
  });
  return NextResponse.json(r, { status: 201 });
});
