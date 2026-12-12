export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { incomingErrorResponse, loadIncoming } from '@/lib/einvoice/incoming-route';
import { linkToPurchase } from '@/lib/einvoice/incoming';
import { logAction, getIp } from '@/lib/audit-logger';

// Gelen faturayı alışa bağlar. Gövde: { create: true } (alış olarak kaydet) ya da { purchaseId }
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id, { manage: true });
  if ('res' in r) return r.res;
  const body = await req.json().catch(() => ({}));
  const input = typeof body?.purchaseId === 'string' && body.purchaseId ? { purchaseId: body.purchaseId as string } : body?.create === true ? { create: true as const } : null;
  if (!input) return NextResponse.json({ error: 'purchaseId ya da create gerekli' }, { status: 400 });
  try {
    const out = await linkToPurchase(r.user.companyId, r.doc.id, input);
    await logAction({
      companyId: r.user.companyId, userId: r.user.id, userName: r.user.name,
      action: 'UPDATE', entity: 'IncomingDocument', entityId: r.doc.id,
      detail: `Gelen e-Fatura ${r.doc.documentNo} ${'create' in input ? 'alış olarak kaydedildi' : 'alışa bağlandı'}`,
      meta: { purchaseId: out.purchaseId }, ip: getIp(req),
    });
    return NextResponse.json(out);
  } catch (e) {
    return incomingErrorResponse(e, 'Alışa bağlanamadı');
  }
}
