export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { reportUser } from '@/lib/reports/auth';
import { parseReportParams, parseRowOptions } from '@/lib/reports/params';
import { salesPurchasesRows } from '@/lib/reports/sales-purchases';

// Satış ve Alış raporu tablosu: seçilen gruplamaya göre satırlar, sıralama, sayfalama, ara toplamlar
export async function GET(req: NextRequest) {
  const user = await reportUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  return NextResponse.json(await salesPurchasesRows(user.companyId, parseReportParams(sp), parseRowOptions(sp)));
}
