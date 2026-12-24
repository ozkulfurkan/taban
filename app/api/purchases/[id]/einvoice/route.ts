export const dynamic = 'force-dynamic';

// Tedarikçiye iade faturası (e-Fatura / e-Arşiv, tip IADE). GET: pencere özeti. POST: gönder (yalnız yönetici).
import { NextRequest, NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { previewReturnInvoice, sendReturnInvoice } from '@/lib/einvoice/purchase-send';

async function staff() {
  const session = await getAuthSession() as any;
  const user = session?.user;
  return user?.companyId && user.type !== 'portal' ? user : null;
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const p = await previewReturnInvoice(user, params.id);
  if (!p) return NextResponse.json({ error: 'İade bulunamadı' }, { status: 404 });
  return NextResponse.json({ ...p, canSend: hasFullAccess(user) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!hasFullAccess(user)) return NextResponse.json({ error: 'e-Belgeyi yalnız firma yöneticisi gönderebilir' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const r = await sendReturnInvoice(user, params.id, body);
  if (!r.ok) return NextResponse.json({ error: r.error, missing: r.missing }, { status: r.status });
  return NextResponse.json(r.doc, { status: r.doc.status === 'ERROR' ? 502 : 200 });
}
