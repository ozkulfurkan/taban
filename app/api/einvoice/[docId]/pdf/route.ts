export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { loadDoc } from '@/lib/einvoice/doc-route';
import { EInvoiceError, getProvider, type DocKind } from '@/lib/einvoice/provider';

// Entegratörden belgenin PDF'i
export async function GET(_req: NextRequest, { params }: { params: { docId: string } }) {
  const r = await loadDoc(params.docId);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const { doc, settings } = r;
  if (doc.status === 'QUEUED' || doc.status === 'ERROR') return NextResponse.json({ error: 'Belge entegratöre ulaşmadı; PDF yok' }, { status: 400 });
  try {
    const pdf = await getProvider(settings).pdf(doc.kind as DocKind, doc.uuid, doc.documentNo);
    return new NextResponse(new Uint8Array(pdf), {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${doc.documentNo}.pdf"`, 'Cache-Control': 'private, no-store' },
    });
  } catch (e: any) {
    if (!(e instanceof EInvoiceError)) console.error('einvoice pdf', e);
    return NextResponse.json({ error: e instanceof EInvoiceError ? `PDF alınamadı: ${e.message}` : 'PDF alınamadı' }, { status: 502 });
  }
}
