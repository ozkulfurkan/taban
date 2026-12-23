export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { reportUser } from '@/lib/reports/auth';
import { parseReportParams } from '@/lib/reports/params';
import { salesPurchasesDocs } from '@/lib/reports/sales-purchases';

// Bir satırın belge kalemleri (?key=…): tarih, belge no, cari, miktar, fiyat, kur
export async function GET(req: NextRequest) {
  const user = await reportUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const key = sp.get('key');
  if (!key) return NextResponse.json({ error: 'key gerekli' }, { status: 400 });
  return NextResponse.json(await salesPurchasesDocs(user.companyId, parseReportParams(sp), key));
}
