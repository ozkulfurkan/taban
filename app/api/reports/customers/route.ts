import { NextRequest, NextResponse } from 'next/server';
import { reportUser, warmRates } from '@/lib/reports/auth';
import { customerProducts, customerReport } from '@/lib/reports/customers';
import { isDay, presetRange, previousRange } from '@/lib/reports/period';

export const dynamic = 'force-dynamic';

// Müşteri satış ve kârlılığı: ?from=&to= (yoksa bu yıl). ?customerId= verilirse o müşterinin ürünleri.
export async function GET(req: NextRequest) {
  const user = await reportUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const sp = req.nextUrl.searchParams, def = presetRange('year');
  const from = isDay(sp.get('from')) ? sp.get('from')! : def.from;
  const end = isDay(sp.get('to')) ? sp.get('to')! : def.to, to = end < from ? from : end;
  const customerId = sp.get('customerId');
  if (customerId) return NextResponse.json({ products: await customerProducts(user.companyId, customerId, from, to) });
  warmRates(previousRange(from, to).from, to);
  return NextResponse.json(await customerReport(user.companyId, from, to));
}
