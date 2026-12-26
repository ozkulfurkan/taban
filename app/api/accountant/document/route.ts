export const dynamic = 'force-dynamic';
export const maxDuration = 60;

import { NextRequest, NextResponse } from 'next/server';
import { loadDoc } from '@/lib/einvoice/doc-route';
import { fileResponse, incomingErrorResponse, loadIncoming } from '@/lib/einvoice/incoming-route';
import { getProvider, type DocKind } from '@/lib/einvoice/provider';

// ?dir=out|in&id=&type=xml|pdf → entegratörden tek fatura dosyası. İrsaliye bu dosyaya girmez.
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams, id = sp.get('id') ?? '', pdf = sp.get('type') === 'pdf';
  const what = pdf ? 'PDF alınamadı' : 'XML alınamadı', mime = pdf ? 'application/pdf' : 'application/xml', ext = pdf ? 'pdf' : 'xml';
  try {
    if (sp.get('dir') === 'in') {
      const r = await loadIncoming(id);
      if ('res' in r) return r.res;
      if (r.doc.kind !== 'EFATURA') return NextResponse.json({ error: 'Belge bulunamadı' }, { status: 404 });
      const p = getProvider(r.settings);
      return fileResponse(pdf ? await p.incomingPdf(r.doc.uuid) : await p.incomingXml(r.doc.uuid), mime, `${r.doc.documentNo}.${ext}`);
    }
    const r = await loadDoc(id);
    if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
    if (r.doc.kind === 'EIRSALIYE') return NextResponse.json({ error: 'Belge bulunamadı' }, { status: 404 });
    if (r.doc.status === 'QUEUED' || r.doc.status === 'ERROR') return NextResponse.json({ error: 'Belge entegratöre ulaşmadı' }, { status: 400 });
    const p = getProvider(r.settings);
    return fileResponse(await (pdf ? p.pdf : p.xml).call(p, r.doc.kind as DocKind, r.doc.uuid, r.doc.documentNo), mime, `${r.doc.documentNo}.${ext}`);
  } catch (e) {
    return incomingErrorResponse(e, what);
  }
}
