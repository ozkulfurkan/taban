import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { customerRiskOf } from '@/lib/party-balance';

// Müşteri riski (bakiye + tahsil edilmemiş çekler) ve limiti: satış/sipariş formundaki uyarı için
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const risk = await customerRiskOf(user.companyId, params.id);
  if (!risk) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  return NextResponse.json(risk);
}
