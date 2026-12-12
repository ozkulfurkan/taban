export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { incomingErrorResponse, incomingUser } from '@/lib/einvoice/incoming-route';
import { syncIncoming } from '@/lib/einvoice/incoming';

// Entegratörden gelen faturaları şimdi çeker (body.days: 1–90, varsayılan 30)
export async function POST(req: NextRequest) {
  const r = await incomingUser();
  if ('res' in r) return r.res;
  if (!r.settings) return NextResponse.json({ error: 'Önce Ayarlar → E-Fatura Ayarları → Entegratör Bilgileri girilmeli' }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const days = Math.min(90, Math.max(1, Math.round(Number(body?.days) || 30)));
  try {
    return NextResponse.json(await syncIncoming(r.user.companyId, r.settings, days));
  } catch (e) {
    return incomingErrorResponse(e, 'Gelen faturalar alınamadı');
  }
}
