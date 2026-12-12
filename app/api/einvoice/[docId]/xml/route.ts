export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { loadDoc } from '@/lib/einvoice/doc-route';
import { EInvoiceError, getProvider, type DocKind } from '@/lib/einvoice/provider';

// GİB'deki resmi UBL XML (entegratörden)
export async function GET(_req: NextRequest, { params }: { params: { docId: string } }) {
  const r = await loadDoc(params.docId);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const { doc, settings } = r;
  if (doc.status === 'QUEUED' || doc.status === 'ERROR') return NextResponse.json({ error: 'Belge entegratöre ulaşmadı; XML yok' }, { status: 400 });
  try {
    const xml = await getProvider(settings).xml(doc.kind as DocKind, doc.uuid, doc.documentNo);
    return new NextResponse(new Uint8Array(xml), {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Content-Disposition': `attachment; filename="${doc.documentNo}.xml"`, 'Cache-Control': 'private, no-store' },
    });
  } catch (e: any) {
    if (!(e instanceof EInvoiceError)) console.error('einvoice xml', e);
    return NextResponse.json({ error: e instanceof EInvoiceError ? `XML alınamadı: ${e.message}` : 'XML alınamadı' }, { status: 502 });
  }
}
