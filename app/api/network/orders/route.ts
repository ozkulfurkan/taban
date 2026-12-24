export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { withLastShipment } from '@/lib/order-shipments';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { BUYER_ORDER_SELECT, toBuyerOrder } from '@/lib/network';

// Alıcının bağlı firmalara verdiği siparişler (satıcıdaki kayıtların alıcıya açık alanları)
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const linkId = req.nextUrl.searchParams.get('linkId');
  const orders = await prisma.soleOrder.findMany({
    where: { link: { buyerCompanyId: user.companyId }, ...(linkId ? { linkId } : {}) },
    select: { ...BUYER_ORDER_SELECT, _count: { select: { messages: { where: { authorType: 'staff', readByCustomerAt: null } } } } },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  // unreadMessages: satıcının okunmamış mesajları
  return NextResponse.json(orders.map(({ _count, ...o }) => ({ ...withLastShipment(toBuyerOrder(o)), unreadMessages: _count.messages })));
}
