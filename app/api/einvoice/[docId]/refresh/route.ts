export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { loadDoc } from '@/lib/einvoice/doc-route';
import { EInvoiceError, getProvider, type DocKind } from '@/lib/einvoice/provider';

// Entegratördeki durumu okur ve kaydeder
export async function POST(_req: NextRequest, { params }: { params: { docId: string } }) {
  const r = await loadDoc(params.docId);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const { doc, settings } = r;
  if (doc.status === 'QUEUED' || doc.status === 'ERROR') return NextResponse.json(doc);
  try {
    const s = await getProvider(settings).status(doc.kind as DocKind, doc.uuid, doc.documentNo);
    const updated = await prisma.eDocument.update({
      where: { id: doc.id },
      data: { status: s.status && doc.status !== 'CANCELLED' ? s.status : doc.status, providerCode: s.code ?? doc.providerCode, message: s.message ?? doc.message },
    });
    return NextResponse.json(updated);
  } catch (e: any) {
    if (!(e instanceof EInvoiceError)) console.error('einvoice refresh', e);
    return NextResponse.json({ error: e instanceof EInvoiceError ? `Durum okunamadı: ${e.message}` : 'Durum okunamadı' }, { status: 502 });
  }
}
