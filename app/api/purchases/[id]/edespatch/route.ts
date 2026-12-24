export const dynamic = 'force-dynamic';

// Tedarikçiye iade e-İrsaliyesi. GET: pencere özeti (kalemler, eksik tedarikçi / firma bilgileri, kayıtlı plaka ve
// şoförler). POST: pencerede girilen eksik bilgileri kaydeder ve e-İrsaliyeyi gönderir (yalnız yönetici).
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { rememberTransport } from '@/lib/einvoice/despatch-send';
import { saveMissingFields } from '@/lib/einvoice/missing-save';
import { previewReturnDespatch, sendReturnDespatch } from '@/lib/einvoice/purchase-send';

async function staff() {
  const session = await getAuthSession() as any;
  const user = session?.user;
  return user?.companyId && user.type !== 'portal' ? user : null;
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const p = await previewReturnDespatch(user, params.id);
  if (!p) return NextResponse.json({ error: 'İade bulunamadı' }, { status: 404 });
  return NextResponse.json({ ...p, canSend: hasFullAccess(user) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!hasFullAccess(user)) return NextResponse.json({ error: 'e-İrsaliyeyi yalnız firma yöneticisi gönderebilir' }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Geçersiz istek' }, { status: 400 });
  const p = await prisma.purchase.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { id: true, supplierId: true, isReturn: true } });
  if (!p) return NextResponse.json({ error: 'İade bulunamadı' }, { status: 404 });
  if (!p.isReturn) return NextResponse.json({ error: 'e-İrsaliye yalnız tedarikçiye iade için kesilir' }, { status: 400 });

  const saved = await saveMissingFields(user.companyId, null, { supplier: body.supplier, company: body.company }, p.supplierId);
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });

  const t = body.transport ?? {};
  const r = await sendReturnDespatch(user, p.id, t);
  if (!r.ok) return NextResponse.json({ error: r.error, missing: r.missing }, { status: r.status });
  if (r.doc.status !== 'ERROR') await rememberTransport(user.companyId, t.vehiclePlate ?? null, { name: t.driverName ?? null, tckn: t.driverTckn ?? null }).catch(() => {});
  return NextResponse.json(r.doc, { status: r.doc.status === 'ERROR' ? 502 : 200 });
}
