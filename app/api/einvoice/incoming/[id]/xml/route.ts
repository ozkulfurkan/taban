export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { fileResponse, incomingErrorResponse, loadIncoming } from '@/lib/einvoice/incoming-route';
import { getProvider } from '@/lib/einvoice/provider';

// Gelen faturanın XML dosyası (entegratörden)
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id);
  if ('res' in r) return r.res;
  try {
    const p = getProvider(r.settings);
    const buf = r.doc.kind === 'EIRSALIYE' ? await p.incomingDespatchXml(r.doc.uuid) : await p.incomingXml(r.doc.uuid);
    return fileResponse(buf, 'application/xml', `${r.doc.documentNo}.xml`);
  } catch (e) {
    return incomingErrorResponse(e, 'XML alınamadı');
  }
}
