export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { previewSend, sendInvoiceDoc } from '@/lib/einvoice/send';

async function staff() {
  const session = await getAuthSession() as any;
  const user = session?.user;
  return user?.companyId && user.type !== 'portal' ? user : null;
}

// Gönderim öncesi özet: tür (mükellef önbelleğinden), eksikler, mevcut e-belge
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const p = await previewSend(user, params.id);
  if (!p) return NextResponse.json({ error: 'Fatura bulunamadı' }, { status: 404 });
  return NextResponse.json({ ...p, canSend: hasFullAccess(user) });
}

// e-Fatura / e-Arşiv gönder (yalnız firma sahibi ve yönetici)
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!hasFullAccess(user)) return NextResponse.json({ error: 'e-Belgeyi yalnız firma yöneticisi gönderebilir' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const r = await sendInvoiceDoc(user, params.id, body);
  if (!r.ok) return NextResponse.json({ error: r.error, missing: r.missing }, { status: r.status });
  return NextResponse.json(r.doc, { status: r.doc.status === 'ERROR' ? 502 : 200 });
}
