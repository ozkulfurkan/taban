export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { hasFullAccess } from '@/lib/access';
import { purgeCancelledOrders } from '@/lib/order-purge';

// İptal edilenleri temizle: bağlı kaydı olmayan tüm iptal edilmiş siparişleri kalıcı siler (yalnız firma sahibi / yönetici)
export async function POST() {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!hasFullAccess(user)) return NextResponse.json({ error: 'İptal edilenleri yalnız firma yöneticisi temizleyebilir' }, { status: 403 });
  return NextResponse.json(await purgeCancelledOrders(user.companyId));
}
