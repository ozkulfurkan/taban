export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { fileResponse, incomingErrorResponse, loadIncoming } from '@/lib/einvoice/incoming-route';
import { getProvider } from '@/lib/einvoice/provider';

// Gelen faturanın PDF dosyası (entegratörden)
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id);
  if ('res' in r) return r.res;
  try {
    const buf = await getProvider(r.settings).incomingPdf(r.doc.uuid);
    return fileResponse(buf, 'application/pdf', `${r.doc.documentNo}.pdf`);
  } catch (e) {
    return incomingErrorResponse(e, 'PDF alınamadı');
  }
}
