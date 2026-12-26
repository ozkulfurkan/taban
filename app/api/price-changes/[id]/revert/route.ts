import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { revertPrices } from '@/lib/bulk-price-data';
import { getIp, logAction } from '@/lib/audit-logger';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const r = await revertPrices(user, params.id);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'PriceChange', entityId: params.id,
    detail: `Toplu fiyat değişikliği geri alındı: ${r.summary}, ${r.reverted} fiyat`, ip: getIp(req),
  });
  return NextResponse.json({ reverted: r.reverted, kept: r.kept });
}
