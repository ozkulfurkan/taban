export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { parseDateInput } from '@/lib/time';
import { sampleReportData, staffUser } from '@/lib/samples';

// Numune raporu: müşteri / ürün / ay bazında gönderilen, miktar, maliyet, siparişe dönüş
export async function GET(req: NextRequest) {
  const user = await staffUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const g = sp.get('groupBy');
  const groupBy = g === 'product' || g === 'month' ? g : 'customer';
  return NextResponse.json(await sampleReportData(user.companyId, parseDateInput(sp.get('from')), parseDateInput(sp.get('to')), groupBy));
}
