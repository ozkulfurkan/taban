import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { rejectForeignRefs, pick } from '@/lib/tenant';
import { receiptBlockMessage } from '@/lib/receipts';

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = session.user as any;

  const { removeSupplierPayment, removePayment, ...raw } = await req.json();
  // Sadece arayüzün değiştirdiği alanlar yazılabilir (companyId vb. alanların taşınmasını önler)
  const body: any = pick(raw, ['durum', 'paymentId', 'supplierId', 'islemTarihi', 'aciklama']);
  // Çek sahibi, faturalı ve makbuz takibi
  if (typeof raw.cekSahibi === 'string') {
    const v = raw.cekSahibi.trim().slice(0, 200);
    if (!v) return NextResponse.json({ error: 'Çek sahibini girin' }, { status: 400 });
    body.cekSahibi = v;
  }
  if (typeof raw.faturali === 'boolean') body.faturali = raw.faturali;
  if (typeof raw.makbuzKesildi === 'boolean') {
    body.makbuzKesildi = raw.makbuzKesildi;
    body.makbuzAt = raw.makbuzKesildi ? new Date() : null;
  }
  const foreign = await rejectForeignRefs(user.companyId, { supplier: body.supplierId, payment: body.paymentId });
  if (foreign) return foreign;

  // Makbuzu kesilmiş çekin durumu, ödeme bağı ve makbuz takibi makbuz iptal edilmeden değişmez
  if (body.durum !== undefined || removePayment || removeSupplierPayment || body.makbuzKesildi === false || body.supplierId !== undefined) {
    const cur = await prisma.cek.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { paymentId: true } });
    const blocked = cur && await receiptBlockMessage(user.companyId, { cekIds: [params.id], paymentIds: [cur.paymentId] });
    if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
  }

  if (removePayment) {
    // Reverting ODENDI → PORTFOY: delete linked payment and restore kasa balance
    const cek = await prisma.cek.findFirst({ where: { id: params.id, companyId: user.companyId } });
    if (cek?.paymentId) {
      const payment = await prisma.payment.findFirst({ where: { id: cek.paymentId, companyId: user.companyId } });
      if (payment) {
        await prisma.payment.delete({ where: { id: cek.paymentId } });
        if (payment.accountId) {
          // Reverse RECEIVED: decrement balance
          await prisma.account.update({
            where: { id: payment.accountId },
            data: { balance: { increment: -payment.amount } },
          });
        }
      }
    }
    await prisma.cek.updateMany({
      where: { id: params.id, companyId: user.companyId },
      data: { ...body, paymentId: null, ...(body.durum === 'PORTFOY' ? { bankAccountId: null } : {}) },
    });
  } else if (removeSupplierPayment) {
    const cek = await prisma.cek.findFirst({
      where: { id: params.id, companyId: user.companyId },
    });
    if (cek?.paymentId) {
      // Toplu işlemle verilen çekte ödeme doğrudan bağlı: tam o kayıt silinir
      await prisma.payment.deleteMany({ where: { id: cek.paymentId, companyId: user.companyId, supplierId: cek.supplierId } });
    } else if (cek?.supplierId) {
      // Eski kayıtlar: ödemeyi tutar ve seri no ile bul
      const whereClause: any = {
        supplierId: cek.supplierId,
        companyId: user.companyId,
        method: 'Çek',
        amount: cek.tutar,
      };
      if (cek.seriNo) whereClause.notes = { contains: cek.seriNo };
      const payment = await prisma.payment.findFirst({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
      });
      if (payment) await prisma.payment.delete({ where: { id: payment.id } });
    }
    await prisma.cek.updateMany({
      where: { id: params.id, companyId: user.companyId },
      data: { ...body, supplierId: null, paymentId: null },
    });
  } else {
    await prisma.cek.updateMany({
      where: { id: params.id, companyId: user.companyId },
      // Portföye dönen çekin banka hesabı bağı kalkar
      data: body.durum === 'PORTFOY' ? { ...body, bankAccountId: null } : body,
    });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = session.user as any;

  const cek = await prisma.cek.findFirst({
    where: { id: params.id, companyId: user.companyId },
    select: { borclu: true, tutar: true, currency: true, seriNo: true, paymentId: true },
  });
  const blocked = cek && await receiptBlockMessage(user.companyId, { cekIds: [params.id], paymentIds: [cek.paymentId] });
  if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
  await prisma.cek.deleteMany({ where: { id: params.id, companyId: user.companyId } });
  if (cek) {
    await logAction({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: 'DELETE',
      entity: 'Cek',
      entityId: params.id,
      detail: `Çek silindi — ${cek.borclu} ${cek.tutar} ${cek.currency}`,
      meta: { tutar: cek.tutar, currency: cek.currency, seriNo: cek.seriNo },
      ip: getIp(req),
    });
  }
  return NextResponse.json({ ok: true });
}
