import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { orderItemProductIds, rankRecent, type RecentRow } from '@/lib/recent-products';

// Müşterinin son 12 ayda aldığı ürünler (satış kalemleri + siparişler): ürün aramasında öne alınır
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const since = new Date(Date.now() - 365 * 86_400_000);
  const [items, orders] = await Promise.all([
    prisma.invoiceItem.findMany({
      where: { productId: { not: null }, invoice: { companyId: user.companyId, customerId: params.id, isReturn: false, date: { gte: since } } },
      select: { productId: true, invoice: { select: { date: true } } },
      take: 2000,
      orderBy: { invoice: { date: 'desc' } },
    }),
    prisma.soleOrder.findMany({
      where: { companyId: user.companyId, customerId: params.id, createdAt: { gte: since } },
      select: { productId: true, orderItems: true, createdAt: true },
      take: 500,
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  const rows: RecentRow[] = items.map(i => ({ productId: i.productId, date: i.invoice.date }));
  for (const o of orders as any[]) {
    const ids = new Set<string>((o.productId ? [o.productId] : []).concat(orderItemProductIds(o.orderItems)));
    for (const id of Array.from(ids)) rows.push({ productId: id, date: o.createdAt });
  }
  return NextResponse.json(rankRecent(rows));
}
