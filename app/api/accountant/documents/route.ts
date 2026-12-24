export const dynamic = 'force-dynamic';
export const maxDuration = 60;

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { accountantDocuments } from '@/lib/accountant-data';
import { isMonth } from '@/lib/reports/period';

// ?month=YYYY-MM → ayın giden ve gelen e-Fatura / e-Arşiv listesi (gelenler entegratörden yenilenir)
export async function GET(req: NextRequest) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const month = req.nextUrl.searchParams.get('month');
  if (!isMonth(month)) return NextResponse.json({ error: 'Ay geçersiz' }, { status: 400 });
  return NextResponse.json(await accountantDocuments(user.companyId, month));
}
