import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { ReceiptError, cancelReceipt } from '@/lib/receipts';
import { receiptShareUrl } from '@/lib/receipt-share';

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = session.user as any;
  const r = await prisma.receipt.findFirst({ where: { id: params.id, companyId: user.companyId } });
  if (!r) return NextResponse.json({ error: 'Makbuz bulunamadı' }, { status: 404 });
  // Paylaşım linki yalnız silinmemiş makbuzda verilir
  return NextResponse.json({ ...r, shareUrl: r.cancelledAt ? null : receiptShareUrl(r.id) });
}

// Makbuz düzenlenmez. { action: 'delete' } ile silinir: listelerden kalkar, kayıt işlem geçmişi için saklanır, numara
// boşa düşer; çek iade makbuzunda iade geri alınır (silinen çek / ödeme geri gelir: lib/receipts.ts cancelReceipt).
// { action: 'cancel', reason } eski istemciler için aynı işi yapar.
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
  if (body.action !== 'cancel' && body.action !== 'delete') return NextResponse.json({ error: 'Geçersiz işlem' }, { status: 400 });
  if (r.cancelledAt) return NextResponse.json({ error: 'Makbuz zaten silinmiş' }, { status: 409 });
  const reason = (typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '') || 'Silindi';

  let out;
  try {
    out = await prisma.$transaction(tx => cancelReceipt(tx, r, reason, user), { timeout: 20_000 });
  } catch (e) {
    if (e instanceof ReceiptError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const undo = r.type === 'CEK_IADE' ? ` · ${out.restoredCekIds.length} çek iade öncesi haline döndü${out.removedFis ? `, ${out.removedFis} borç fişi silindi` : ''}` : '';
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, entity: 'Receipt', entityId: r.id,
    action: 'DELETE', detail: `Makbuz silindi — ${r.no}${reason !== 'Silindi' ? `: ${reason}` : ''}${undo}`, meta: { no: r.no, reason, restoredCekIds: out.restoredCekIds, removedFis: out.removedFis }, ip: getIp(req),
  });
  return NextResponse.json({ ...out.receipt, restoredCekIds: out.restoredCekIds, removedFis: out.removedFis });
}
