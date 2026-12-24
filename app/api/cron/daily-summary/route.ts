export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { sendDailySummaries } from '@/lib/daily-summary';

// Günlük özet e-postası. Her sabah kur güncellemesiyle birlikte (/api/cron/update-rates, TR 10:00) çalışır;
// bu uç elle tetiklemek içindir. CRON_SECRET olmadan çalışmaz.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  }
  // ?companyId=… ile tek firmaya (elle deneme / test)
  const only = new URL(req.url).searchParams.getAll('companyId').filter(Boolean);
  const r = await sendDailySummaries(new Date(), only.length ? only : undefined);
  return NextResponse.json({ ok: true, ...r });
}
