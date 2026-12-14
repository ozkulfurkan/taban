export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { loadIncoming } from '@/lib/einvoice/incoming-route';

// Yok say / geri al. Gövde: { ignore: boolean }. Alışa bağlı fatura yok sayılamaz.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id, { manage: true });
  if ('res' in r) return r.res;
  const body = await req.json().catch(() => ({}));
  if (r.doc.purchaseId) return NextResponse.json({ error: 'Alışa bağlı fatura yok sayılamaz' }, { status: 409 });
  if (r.doc.stockAppliedAt) return NextResponse.json({ error: 'Stoğa alınmış irsaliye yok sayılamaz; önce kaydı geri alın' }, { status: 409 });
  if (r.doc.invoiceDocId) return NextResponse.json({ error: 'Faturaya bağlı irsaliye yok sayılamaz' }, { status: 409 });
  const doc = await prisma.incomingDocument.update({ where: { id: r.doc.id }, data: { status: body?.ignore === false ? 'NEW' : 'IGNORED' } });
  return NextResponse.json(doc);
}
