export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { reportUser, warmRates } from '@/lib/reports/auth';
import { parseReportParams } from '@/lib/reports/params';
import { salesPurchasesReport } from '@/lib/reports/sales-purchases';

// Satış ve Alış raporu: özet kartları, önceki dönem, trend, döviz dağılımı
export async function GET(req: NextRequest) {
  const user = await reportUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const p = parseReportParams(req.nextUrl.searchParams);
  warmRates(p.from, p.to);
  return NextResponse.json(await salesPurchasesReport(user.companyId, p));
}
