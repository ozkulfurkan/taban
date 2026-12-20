import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { ReceiptError, cancelReceipt } from '@/lib/receipts';

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = session.user as any;
  const r = await prisma.receipt.findFirst({ where: { id: params.id, companyId: user.companyId } });
  if (!r) return NextResponse.json({ error: 'Makbuz bulunamadı' }, { status: 404 });
  return NextResponse.json(r);
}

// Makbuz silinmez ve düzenlenmez. { action: 'cancel', reason } ile iptal edilir (numara boşa düşmez; çek iade
// makbuzunda iade de geri alınır: lib/receipts.ts cancelReceipt);
// { action: 'printed' } yazdırmayı işlem kaydına yazar.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = session.user as any;
  const body = await req.json().catch(() => ({}));
  const r = await prisma.receipt.findFirst({ where: { id: params.id, companyId: user.companyId } });
  if (!r) return NextResponse.json({ error: 'Makbuz bulunamadı' }, { status: 404 });

  if (body.action === 'printed') {
    await logAction({ companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'Receipt', entityId: r.id, detail: `Makbuz yazdırıldı — ${r.no}`, ip: getIp(req) });
    return NextResponse.json({ ok: true });
  }
  if (body.action !== 'cancel') return NextResponse.json({ error: 'Geçersiz işlem' }, { status: 400 });
  if (r.cancelledAt) return NextResponse.json({ error: 'Makbuz zaten iptal edilmiş' }, { status: 409 });
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
  if (!reason) return NextResponse.json({ error: 'İptal nedenini yazın' }, { status: 400 });

  let out;
  try {
    out = await prisma.$transaction(tx => cancelReceipt(tx, r, reason, user), { timeout: 20_000 });
  } catch (e) {
    if (e instanceof ReceiptError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const undo = r.type === 'CEK_IADE' ? ` · ${out.restoredCekIds.length} çek iade öncesi haline döndü, ${out.removedFis} borç fişi silindi` : '';
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'Receipt', entityId: r.id,
    detail: `Makbuz iptal edildi — ${r.no}: ${reason}${undo}`, meta: { no: r.no, reason, restoredCekIds: out.restoredCekIds, removedFis: out.removedFis }, ip: getIp(req),
  });
  return NextResponse.json({ ...out.receipt, restoredCekIds: out.restoredCekIds, removedFis: out.removedFis });
}
