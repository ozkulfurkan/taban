export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { previewDespatch, sendDespatchDoc } from '@/lib/einvoice/despatch-send';

async function staff() {
  const session = await getAuthSession() as any;
  const user = session?.user;
  return user?.companyId && user.type !== 'portal' ? user : null;
}

// Gönderim öncesi özet: eksikler, mevcut e-İrsaliye
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const p = await previewDespatch(user, params.id);
  if (!p) return NextResponse.json({ error: 'Sevk fişi bulunamadı' }, { status: 404 });
  return NextResponse.json({ ...p, canSend: hasFullAccess(user) });
}

// e-İrsaliye gönder (yalnız firma sahibi ve yönetici)
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!hasFullAccess(user)) return NextResponse.json({ error: 'e-İrsaliyeyi yalnız firma yöneticisi gönderebilir' }, { status: 403 });
  const r = await sendDespatchDoc(user, params.id);
  if (!r.ok) return NextResponse.json({ error: r.error, missing: r.missing }, { status: r.status });
  return NextResponse.json(r.doc, { status: r.doc.status === 'ERROR' ? 502 : 200 });
}
