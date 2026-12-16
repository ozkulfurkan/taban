export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { incomingErrorResponse, loadIncoming } from '@/lib/einvoice/incoming-route';
import { linkToPurchase } from '@/lib/einvoice/incoming';
import { ensureLines } from '@/lib/einvoice/match';
import { logAction, getIp } from '@/lib/audit-logger';

// Gelen faturayı alış olarak kaydeder. Gövde: { createSupplier?: true, despatchIds?: string[] }
// (VKN kayıtlı değilse tedarikçi de açılır; seçilen gelen irsaliyeler faturaya bağlanır)
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id, { manage: true });
  if ('res' in r) return r.res;
  const body = await req.json().catch(() => ({}));
  try {
    const out = await linkToPurchase(r.user.companyId, r.doc.id, {
      createSupplier: body?.createSupplier === true,
      despatchIds: Array.isArray(body?.despatchIds) ? body.despatchIds.filter((x: unknown) => typeof x === 'string') : undefined,
    }, r.settings);
    await logAction({
      companyId: r.user.companyId, userId: r.user.id, userName: r.user.name,
      action: 'UPDATE', entity: 'IncomingDocument', entityId: r.doc.id,
      detail: `Gelen e-Fatura ${r.doc.documentNo} alış olarak kaydedildi${out.exchangeRate ? ` (${r.doc.currency} kur ${out.exchangeRate} ile ${out.total} TL)` : ''}${out.supplierCreated ? ' (tedarikçi oluşturuldu)' : ''}${out.despatches.length ? `; irsaliye: ${out.despatches.join(', ')}` : ''}`,
      meta: out, ip: getIp(req),
    });
    // Faturanın kalemleri alış detayında görünsün ve eşleştirilebilsin; XML alınamazsa ilk açılışta tekrar denenir
    let lines = 0;
    try { lines = (await ensureLines(r.doc, r.settings)).length; } catch (e) { console.error('incoming lines', e); }
    return NextResponse.json({ ...out, lines });
  } catch (e) {
    return incomingErrorResponse(e, 'Alış olarak kaydedilemedi');
  }
}
