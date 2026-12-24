export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { SHIPMENT_ORDER, withLastShipment } from '@/lib/order-shipments';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { STAFF_MESSAGE_INCLUDE, withMessageInfo } from '@/lib/order-messages';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');
  const customerId = searchParams.get('customerId');

  const orders = await prisma.soleOrder.findMany({
    where: {
      companyId: user.companyId,
      ...(status ? { status: status as any } : {}),
      ...(customerId ? { customerId } : {}),
    },
    include: {
      customer: { select: { id: true, name: true } },
      portalCustomer: { select: { id: true, name: true, email: true } },
      product: { select: { id: true, name: true, code: true } },
      shipments: { orderBy: SHIPMENT_ORDER },
      ...STAFF_MESSAGE_INCLUDE,
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(orders.map(o => withMessageInfo(withLastShipment({ ...o, sellerType: user.companyType }))));
}
