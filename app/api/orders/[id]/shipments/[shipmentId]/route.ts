export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { deleteShipment } from '@/lib/dispatch';
import { logAction, getIp } from '@/lib/audit-logger';

// G-27 B-5: yanlış girilen sevkiyatı sil (bağlı sevk fişi ve satışıyla birlikte); kalan yeniden açılır
export async function DELETE(req: NextRequest, { params }: { params: { id: string; shipmentId: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const r = await deleteShipment(user, params.id, params.shipmentId);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'DELETE', entity: 'OrderShipment', entityId: params.shipmentId,
    detail: r.dispatchNo ? `Sevkiyat silindi (sevk fişi ${r.dispatchNo} ile)` : 'Sevkiyat silindi', ip: getIp(req),
  });
  return NextResponse.json({ ok: true, dispatchNo: r.dispatchNo ?? null });
}
