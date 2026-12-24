export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { previewDespatch, rememberTransport, sendDespatchDoc } from '@/lib/einvoice/despatch-send';
import { saveMissingFields } from '@/lib/einvoice/missing-save';
import { updateDispatchTransport } from '@/lib/dispatch';
import { prisma } from '@/lib/prisma';

async function staff() {
  const session = await getAuthSession() as any;
  const user = session?.user;
  return user?.companyId && user.type !== 'portal' ? user : null;
}

// Gönderim öncesi özet: eksikler, mevcut e-İrsaliye
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const p = await previewDespatch(user, params.id);
  if (!p) return NextResponse.json({ error: 'Sevk fişi bulunamadı' }, { status: 404 });
  return NextResponse.json({ ...p, canSend: hasFullAccess(user) });
}

// e-İrsaliye gönder (yalnız firma sahibi ve yönetici). Gövde isteğe bağlı: { transport, customer, company }
// pencereden gelen taşıma bilgileri fişe, eksik müşteri / firma bilgileri kayıtlara yazılır, ardından gönderilir.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!hasFullAccess(user)) return NextResponse.json({ error: 'e-İrsaliyeyi yalnız firma yöneticisi gönderebilir' }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (body && typeof body === 'object') {
    const d = await prisma.dispatch.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { customerId: true } });
    if (!d) return NextResponse.json({ error: 'Sevk fişi bulunamadı' }, { status: 404 });
    if (body.transport && typeof body.transport === 'object') {
      const t = await updateDispatchTransport(user, params.id, body.transport);
      if (!t.ok) return NextResponse.json({ error: t.error }, { status: t.status });
    }
    if (body.customer || body.company) {
      const saved = await saveMissingFields(user.companyId, d.customerId, { customer: body.customer, company: body.company });
      if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
    }
  }
  const r = await sendDespatchDoc(user, params.id);
  if (!r.ok) return NextResponse.json({ error: r.error, missing: r.missing }, { status: r.status });
  if (r.doc.status !== 'ERROR') await rememberSent(user.companyId, params.id);
  return NextResponse.json(r.doc, { status: r.doc.status === 'ERROR' ? 502 : 200 });
}

/** Gönderilen fişin plaka ve şoförü kayıtlı listelere eklenir */
async function rememberSent(companyId: string, dispatchId: string) {
  const d = await prisma.dispatch.findUnique({ where: { id: dispatchId }, select: { vehiclePlate: true, driverName: true, driverTckn: true } });
  if (d) await rememberTransport(companyId, d.vehiclePlate, { name: d.driverName, tckn: d.driverTckn }).catch(() => {});
}
