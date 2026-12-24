export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { postShipment } from '@/lib/dispatch';
import { logAction, getIp } from '@/lib/audit-logger';

// G-23: siparişin bir sevkiyatını ayrı satış olarak cariye işler. Sevk fişi yoksa önce açılır.
// Eksik fiyatlar { prices: { fişSatırNo: fiyat } } ile tamamlanır; yine eksikse fiş taslak kalır ve nedeni döner.
export async function POST(req: NextRequest, { params }: { params: { id: string; shipmentId: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const r = await postShipment(user, params.id, params.shipmentId, body?.prices);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  if (r.posted) await logAction({ companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'Dispatch', entityId: r.dispatchId, detail: `Sevkiyat cariye işlendi — ${r.invoice?.invoiceNo}`, ip: getIp(req) });
  return NextResponse.json({ ok: true, dispatchId: r.dispatchId, posted: r.posted, reason: r.reason, invoice: r.invoice ? { id: r.invoice.id, invoiceNo: r.invoice.invoiceNo } : null, stockWarnings: r.negativeStock });
}
