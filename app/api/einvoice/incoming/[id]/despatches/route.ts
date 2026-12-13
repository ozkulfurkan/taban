export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { incomingErrorResponse, loadIncoming } from '@/lib/einvoice/incoming-route';
import { despatchCandidates, setInvoiceDespatches } from '@/lib/einvoice/despatch-receive';
import { logAction, getIp } from '@/lib/audit-logger';

// Gelen faturaya bağlanabilecek irsaliyeler.
// GET: aynı gönderenin bağlanmamış (ya da bu faturaya bağlı) irsaliyeleri, XML'deki irsaliye numaraları, kalemler.
// PUT: { despatchIds: string[] } faturaya bağlı irsaliyeleri bu listeyle değiştirir (boş: bağları kaldırır).
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id);
  if ('res' in r) return r.res;
  try {
    return NextResponse.json(await despatchCandidates(r.user.companyId, r.doc.id, r.settings));
  } catch (e) {
    return incomingErrorResponse(e, 'İrsaliyeler alınamadı');
  }
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id, { manage: true });
  if ('res' in r) return r.res;
  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body?.despatchIds)) return NextResponse.json({ error: 'İrsaliye listesi gerekli' }, { status: 400 });
  try {
    const nos = await prisma.$transaction(tx => setInvoiceDespatches(tx, r.doc, body.despatchIds.filter((x: unknown) => typeof x === 'string')));
    await logAction({
      companyId: r.user.companyId, userId: r.user.id, userName: r.user.name,
      action: 'UPDATE', entity: 'IncomingDocument', entityId: r.doc.id,
      detail: `Gelen e-Fatura ${r.doc.documentNo} irsaliyeleri: ${nos.length ? nos.join(', ') : 'bağ kaldırıldı'}`,
      meta: { despatches: nos }, ip: getIp(req),
    });
    return NextResponse.json({ despatches: nos });
  } catch (e) {
    return incomingErrorResponse(e, 'İrsaliye bağlanamadı');
  }
}
