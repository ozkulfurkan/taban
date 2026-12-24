import { NextRequest, NextResponse } from 'next/server';
import { canSeePage } from '@/lib/access';
import { reportUser, warmRates } from '@/lib/reports/auth';
import { isMonth, monthRange, thisMonth } from '@/lib/reports/period';
import { profitReport } from '@/lib/reports/profit';

export const dynamic = 'force-dynamic';

// Aylık kâr: ?month=YYYY-AA (yoksa bu ay)
export async function GET(req: NextRequest) {
  const user = await reportUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const m = req.nextUrl.searchParams.get('month');
  const { from, to } = monthRange(isMonth(m) ? m : thisMonth());
  warmRates(from, to);
  // Maaş toplamı yalnız Personel iznine açıktır
  return NextResponse.json(await profitReport(user.companyId, from, to, { personnel: canSeePage(user, '/personnel') }));
}
