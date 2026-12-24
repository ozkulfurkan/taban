export const dynamic = 'force-dynamic';

// G-37: e-belge gönderim ekranında eksik çıkan müşteri / firma bilgilerini yerinde kaydeder (sayfa değiştirmeden).
// Müşteri satıştan (invoiceId) ya da sevk fişinden (dispatchId), tedarikçi iadeden (purchaseId) bulunur. Yalnız e-belge gönderebilen (yönetici).
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { saveMissingFields } from '@/lib/einvoice/missing-save';

export async function PATCH(req: NextRequest) {
  const session = await getAuthSession() as any;
  const user = session?.user;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!hasFullAccess(user)) return NextResponse.json({ error: 'Bu bilgileri yalnız firma yöneticisi kaydedebilir' }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Geçersiz istek' }, { status: 400 });
  let customerId: string | null = null, supplierId: string | null = null;
  if (typeof body.invoiceId === 'string') {
    customerId = (await prisma.invoice.findFirst({ where: { id: body.invoiceId, companyId: user.companyId }, select: { customerId: true } }))?.customerId ?? null;
  } else if (typeof body.dispatchId === 'string') {
    customerId = (await prisma.dispatch.findFirst({ where: { id: body.dispatchId, companyId: user.companyId }, select: { customerId: true } }))?.customerId ?? null;
  } else if (typeof body.purchaseId === 'string') {
    supplierId = (await prisma.purchase.findFirst({ where: { id: body.purchaseId, companyId: user.companyId }, select: { supplierId: true } }))?.supplierId ?? null;
  }
  if ((body.invoiceId || body.dispatchId || body.purchaseId) && !customerId && !supplierId) return NextResponse.json({ error: 'Belge bulunamadı' }, { status: 404 });
  const r = await saveMissingFields(user.companyId, customerId, { customer: body.customer, company: body.company, supplier: body.supplier }, supplierId);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
