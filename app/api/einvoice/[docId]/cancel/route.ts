export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasFullAccess } from '@/lib/access';
import { logAction } from '@/lib/audit-logger';
import { loadDoc } from '@/lib/einvoice/doc-route';
import { EInvoiceError, getProvider } from '@/lib/einvoice/provider';

// e-Arşiv iptali (e-Fatura iptal edilemez; iade faturası kesilir). İptal edilen belge satışı kilitlemez.
export async function POST(_req: NextRequest, { params }: { params: { docId: string } }) {
  const r = await loadDoc(params.docId);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const { user, doc, settings } = r;
  if (!hasFullAccess(user)) return NextResponse.json({ error: 'e-Belgeyi yalnız firma yöneticisi iptal edebilir' }, { status: 403 });
  if (doc.kind !== 'EARSIV') return NextResponse.json({ error: 'e-Fatura iptal edilemez; düzeltme için iade faturası kesin' }, { status: 400 });
  if (doc.status !== 'SENT' && doc.status !== 'ACCEPTED') return NextResponse.json({ error: 'Yalnız gönderilmiş e-Arşiv iptal edilebilir' }, { status: 400 });
  // Satışın ya da tedarikçiye iadenin tutarı
  const inv = doc.invoiceId ? await prisma.invoice.findUnique({ where: { id: doc.invoiceId }, select: { total: true } })
    : doc.purchaseId ? await prisma.purchase.findUnique({ where: { id: doc.purchaseId }, select: { total: true } }) : null;
  if (!inv) return NextResponse.json({ error: 'Belgenin satışı bulunamadı' }, { status: 400 });
  try {
    await getProvider(settings).cancelArchive(doc.documentNo, inv.total, doc.uuid);
  } catch (e: any) {
    if (!(e instanceof EInvoiceError)) console.error('einvoice cancel', e);
    return NextResponse.json({ error: e instanceof EInvoiceError ? `İptal edilemedi: ${e.message}` : 'İptal edilemedi' }, { status: 502 });
  }
  const updated = await prisma.eDocument.update({ where: { id: doc.id }, data: { status: 'CANCELLED', message: 'İptal edildi' } });
  await logAction({ companyId: user.companyId, userId: user.id, userName: user.name ?? undefined, action: 'UPDATE', entity: 'EDocument', entityId: doc.id, detail: `e-Arşiv iptal: ${doc.documentNo}` });
  return NextResponse.json(updated);
}
