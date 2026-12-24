export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { logAction, getIp } from '@/lib/audit-logger';
import { applySampleAction, staffUser } from '@/lib/samples';
import { SAMPLE_STATUS_LABEL } from '@/lib/sample-rules';

const LABEL: Record<string, string> = {
  prepare: 'hazırlanıyor', send: 'gönderildi', approve: 'beğenildi', reject: 'beğenilmedi', return: 'geri geldi',
  cancel: 'iptal edildi', order: 'siparişe döndü', reopen: 'yeniden açıldı',
};

// Durum işlemi: { action: prepare|send|approve|reject|return|cancel|order|reopen, ... }
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staffUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (!LABEL[body?.action]) return NextResponse.json({ error: 'Geçersiz işlem' }, { status: 400 });
  const r = await applySampleAction(user, params.id, body);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'Sample', entityId: params.id,
    detail: `Numune ${r.sample.no} ${LABEL[body.action]} (${SAMPLE_STATUS_LABEL[r.sample.status as keyof typeof SAMPLE_STATUS_LABEL] ?? r.sample.status})`, ip: getIp(req),
  });
  return NextResponse.json(r.sample);
}
