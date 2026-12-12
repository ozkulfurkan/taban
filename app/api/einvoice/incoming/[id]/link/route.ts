export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { incomingErrorResponse, loadIncoming } from '@/lib/einvoice/incoming-route';
import { linkToPurchase } from '@/lib/einvoice/incoming';
import { logAction, getIp } from '@/lib/audit-logger';

// Gelen faturayı alış olarak kaydeder. Gövde: { createSupplier?: true } (VKN kayıtlı değilse tedarikçi de açılır)
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id, { manage: true });
  if ('res' in r) return r.res;
  const body = await req.json().catch(() => ({}));
  try {
    const out = await linkToPurchase(r.user.companyId, r.doc.id, { createSupplier: body?.createSupplier === true });
    await logAction({
      companyId: r.user.companyId, userId: r.user.id, userName: r.user.name,
      action: 'UPDATE', entity: 'IncomingDocument', entityId: r.doc.id,
      detail: `Gelen e-Fatura ${r.doc.documentNo} alış olarak kaydedildi${out.supplierCreated ? ' (tedarikçi oluşturuldu)' : ''}`,
      meta: out, ip: getIp(req),
    });
    return NextResponse.json(out);
  } catch (e) {
    return incomingErrorResponse(e, 'Alış olarak kaydedilemedi');
  }
}
