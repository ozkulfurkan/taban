export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { incomingErrorResponse, loadIncoming } from '@/lib/einvoice/incoming-route';
import { respondIncoming } from '@/lib/einvoice/incoming';
import { logAction, getIp } from '@/lib/audit-logger';

// Ticari faturaya ya da gelen irsaliyeye kabul / red. Gövde: { accept: boolean, note?: string }
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id, { manage: true });
  if ('res' in r) return r.res;
  const body = await req.json().catch(() => ({}));
  if (typeof body?.accept !== 'boolean') return NextResponse.json({ error: 'accept gerekli' }, { status: 400 });
  try {
    const doc = await respondIncoming(r.user.companyId, r.doc.id, body.accept, typeof body.note === 'string' ? body.note.slice(0, 500) : undefined, r.settings);
    await logAction({
      companyId: r.user.companyId, userId: r.user.id, userName: r.user.name,
      action: 'UPDATE', entity: 'IncomingDocument', entityId: r.doc.id,
      detail: `Gelen ${r.doc.kind === 'EIRSALIYE' ? 'e-İrsaliye' : 'e-Fatura'} ${r.doc.documentNo} ${body.accept ? 'kabul edildi' : 'reddedildi'}`, ip: getIp(req),
    });
    return NextResponse.json(doc);
  } catch (e) {
    return incomingErrorResponse(e, 'Yanıt gönderilemedi');
  }
}
