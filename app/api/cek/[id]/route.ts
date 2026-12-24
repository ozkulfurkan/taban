import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { rejectForeignRefs, pick } from '@/lib/tenant';
import { receiptBlockMessage, ReceiptError } from '@/lib/receipts';
import { applyChequeEdit, chequePaymentOf, parseChequeEdit } from '@/lib/cek-update';
import { parseAmount } from '@/lib/money';
import { keepTimeOfDay, parseDateInput } from '@/lib/time';

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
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

// Çek bilgilerini düzenle (tarih, vade, no, banka, keşideci, borçlu, tutar, döviz, cari karşılığı, açıklama).
// Bağlı tahsilat / tedarikçi ödemesi ve kasa bakiyesi birlikte düzelir; makbuzu kesilmiş çekte tutar değişmez.
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  const cek = await prisma.cek.findFirst({ where: { id: params.id, companyId: user.companyId } });
  if (!cek) return NextResponse.json({ error: 'Çek bulunamadı' }, { status: 404 });
  const parsed = parseChequeEdit(await req.json().catch(() => ({})), {
    amount: parseAmount,
    // Gün değişmezse saat korunur; vade gün başıdır (kayıttaki gibi)
    date: (v, k) => (k === 'vadesi' ? parseDateInput(v) : keepTimeOfDay(v, cek.islemTarihi)),
  });
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    await prisma.$transaction(async tx => {
      const payment = await chequePaymentOf(tx, user.companyId, cek);
      await applyChequeEdit(tx, user.companyId, cek, payment, parsed.edit);
    }, { timeout: 20_000 });
  } catch (e) {
    if (e instanceof ReceiptError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const after = await prisma.cek.findFirst({ where: { id: cek.id } });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'Cek', entityId: cek.id,
    detail: `Çek düzenlendi — ${cek.seriNo || cek.borclu} ${cek.tutar} ${cek.currency}${after && after.tutar !== cek.tutar ? ` → ${after.tutar} ${after.currency}` : ''}`,
    meta: { before: { tutar: cek.tutar, currency: cek.currency, vadesi: cek.vadesi, seriNo: cek.seriNo, bankasi: cek.bankasi } }, ip: getIp(req),
  });
  return NextResponse.json(after);
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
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
