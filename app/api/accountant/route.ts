export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { canSeePage } from '@/lib/access';
import { accountantData } from '@/lib/accountant-data';
import { isMonth } from '@/lib/reports/period';

// ?month=YYYY-MM → ayın satış, alış, iade, para hareketi, çek ve giderleri (Excel tarayıcıda kurulur)
export async function GET(req: NextRequest) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const month = req.nextUrl.searchParams.get('month');
  if (!isMonth(month)) return NextResponse.json({ error: 'Ay geçersiz' }, { status: 400 });
  const data = await accountantData(user.companyId, month, { personnel: canSeePage(user, '/personnel') });
  return data ? NextResponse.json(data) : NextResponse.json({ error: 'Firma bulunamadı' }, { status: 404 });
}
