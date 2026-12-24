import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { overdueReceivables } from '@/lib/overdue-data';

export const dynamic = 'force-dynamic';

// Geciken alacaklar: borcu olan müşteriler, vadesi geçen ve vadesi girilmemiş açık tutarlar (salt okunur)
export async function GET() {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  return NextResponse.json(await overdueReceivables(user.companyId));
}
