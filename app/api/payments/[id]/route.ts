import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { applyPaymentEffects, releaseCheque } from '@/lib/payment-effects';
import { parseAmount, round2 } from '@/lib/money';
import { keepTimeOfDay, parseDateInput } from '@/lib/time';
import { rejectForeignRefs } from '@/lib/tenant';
import { receiptBlockMessage, ReceiptError } from '@/lib/receipts';
import { applyChequeEdit, parseChequeEdit, paymentChequeOf } from '@/lib/cek-update';

export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const deletedPayment = await prisma.payment.findFirst({
    where: { id: params.id, companyId: user.companyId },
    select: { amount: true, currency: true, method: true, customerId: true, supplierId: true },
  });
  // Makbuzu kesilmiş kayıt silinemez; bağlı çek (tahsil / ciro) makbuzu da sayılır
  const linkedCek = await prisma.cek.findFirst({ where: { paymentId: params.id, companyId: user.companyId }, select: { id: true } });
  const blocked = await receiptBlockMessage(user.companyId, { paymentIds: [params.id], cekIds: [linkedCek?.id] });
  if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
  try {
  await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: params.id, companyId: user.companyId },
    });
    if (!payment) return;

    // Çek ödemesi silindiyse ilgili çeki portföye geri al
    await releaseCheque(tx, user.companyId, payment);

    // Kasa bakiyesi geri alınır
    await applyPaymentEffects(tx, user.companyId, payment, -1);

    await tx.payment.delete({ where: { id: params.id } });
  });

  if (deletedPayment) {
    await logAction({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: 'DELETE',
      entity: 'Payment',
      entityId: params.id,
      detail: `Ödeme silindi — ${deletedPayment.method} ${deletedPayment.amount} ${deletedPayment.currency}`,
      meta: { amount: deletedPayment.amount, currency: deletedPayment.currency, method: deletedPayment.method },
      ip: getIp(_),
    });
  }
  return NextResponse.json({ ok: true });
  } catch (err: any) {
    await logAction({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: 'ERROR',
      entity: 'Payment',
      entityId: params.id,
      detail: `Ödeme silinemedi: ${err?.message ?? 'Bilinmeyen hata'}`,
      ip: getIp(_),
    });
    return NextResponse.json({ error: 'Ödeme silinemedi' }, { status: 500 });
  }
}

// Düzenle: tutar, tarih, açıklama, kasa, döviz tutarı ve kur. Eski kayıt kasadan geri alınır, yenisi uygulanır.
// Çek ile yapılan kayıtta çek bilgileri (no, banka, vade, çek tutarı) de değişir; bağlı çek kaydı birlikte güncellenir.
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json({ error: 'Firma bulunamadı.' }, { status: 400 });
  const old = await prisma.payment.findFirst({ where: { id: params.id, companyId: user.companyId } });
  if (!old) return NextResponse.json({ error: 'Kayıt bulunamadı' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  if (old.method === 'Çek') return putChequePayment(req, user, old, body);

  const amount = body.amount !== undefined ? round2(parseAmount(body.amount)) : old.amount;
  if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: 'Tutar sıfırdan büyük olmalı' }, { status: 400 });
  if (amount > 1_000_000_000) return NextResponse.json({ error: 'Tutar çok büyük' }, { status: 400 });
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
  const originalAmount = has('originalAmount') ? (body.originalAmount ? round2(parseAmount(body.originalAmount)) : null) : old.originalAmount;
  const exchangeRate = has('exchangeRate') ? (body.exchangeRate ? parseAmount(body.exchangeRate) : null) : old.exchangeRate;
  // Makbuzu kesilmiş kaydın tutarı değişmez (açıklama ve tarih değişebilir; basılı makbuz aynı kalır)
  if (amount !== old.amount || (originalAmount ?? null) !== (old.originalAmount ?? null)) {
    const blocked = await receiptBlockMessage(user.companyId, { paymentIds: [old.id] });
    if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
  }
  const originalCurrency = has('originalCurrency') ? (body.originalCurrency || null) : old.originalCurrency;
  if ((originalAmount !== null && !(originalAmount > 0)) || (exchangeRate !== null && !(exchangeRate > 0))) {
    return NextResponse.json({ error: 'Döviz tutarı veya kur geçersiz' }, { status: 400 });
  }
  // Gün değişirse eski saat korunur
  const date = has('date') && body.date ? keepTimeOfDay(String(body.date), old.date) : old.date;
  if (!date) return NextResponse.json({ error: 'Tarih geçersiz' }, { status: 400 });
  const accountId = has('accountId') ? (body.accountId || null) : old.accountId;
  const notes = has('notes') ? (typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) || null : null) : old.notes;
  const foreign = await rejectForeignRefs(user.companyId, { account: accountId });
  if (foreign) return foreign;

  if (old.expenseCategory && !accountId) return NextResponse.json({ error: 'Giderde kasa ya da banka seçilmeli' }, { status: 400 });
  // Hesaplar arası transfer (iki kayıt) için yalnızca tarih ve açıklama değişir
  if (old.method === 'Transfer' && (Math.abs(amount - old.amount) > 0.001 || accountId !== old.accountId || originalAmount !== old.originalAmount)) {
    return NextResponse.json({ error: 'Hesaplar arası transferde yalnızca tarih ve açıklama değiştirilebilir. Tutarı değiştirmek için kaydı silip yeniden girin.' }, { status: 400 });
  }

  const updated = await prisma.$transaction(async tx => {
    await applyPaymentEffects(tx, user.companyId, old, -1);
    const p = await tx.payment.update({
      where: { id: old.id },
      data: { amount, originalAmount, originalCurrency: originalAmount ? originalCurrency : null, exchangeRate: originalAmount ? exchangeRate : null, date, accountId, notes },
    });
    await applyPaymentEffects(tx, user.companyId, p, 1);
    return p;
  });

  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'Payment', entityId: old.id,
    detail: `Ödeme düzenlendi — ${old.amount} → ${updated.amount} ${updated.currency}`,
    meta: { before: { amount: old.amount, date: old.date, accountId: old.accountId }, after: { amount: updated.amount, date: updated.date, accountId: updated.accountId } },
    ip: getIp(req),
  });
  return NextResponse.json(updated);
}

/**
 * Çekli ödeme / tahsilat düzenleme: { date, notes (çek alanları dışındaki açıklama), cekNo, bank, vadesi,
 * chequeAmount (çek dövizinde), amount (cari dövizinde; çek dövizi farklıysa) }. Bağlı çek kaydı da güncellenir.
 */
async function putChequePayment(req: NextRequest, user: any, old: Awaited<ReturnType<typeof prisma.payment.findFirstOrThrow>>, body: any) {
  const fx = old.originalAmount != null;
  const raw: any = {};
  if (typeof body.date === 'string' && body.date) raw.paymentDate = body.date;
  if (Object.prototype.hasOwnProperty.call(body, 'notes')) raw.paymentNote = body.notes;
  if (Object.prototype.hasOwnProperty.call(body, 'cekNo')) raw.seriNo = body.cekNo;
  if (Object.prototype.hasOwnProperty.call(body, 'bank')) raw.bankasi = body.bank;
  if (typeof body.vadesi === 'string' && body.vadesi) raw.vadesi = body.vadesi;
  // Tek dövizde çek tutarı = kayıt tutarı
  const cheque = body.chequeAmount ?? (!fx ? body.amount : undefined);
  if (cheque !== undefined) raw.tutar = cheque;
  if (fx && body.amount !== undefined) raw.paymentAmount = body.amount;
  const parsed = parseChequeEdit(raw, {
    amount: parseAmount,
    date: (v, k) => (k === 'vadesi' ? parseDateInput(v) : keepTimeOfDay(v, old.date)),
  });
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    await prisma.$transaction(async tx => {
      const cek = await paymentChequeOf(tx, user.companyId, old);
      await applyChequeEdit(tx, user.companyId, cek, old, parsed.edit);
    }, { timeout: 20_000 });
  } catch (e) {
    if (e instanceof ReceiptError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const updated = await prisma.payment.findFirst({ where: { id: old.id } });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'Payment', entityId: old.id,
    detail: `Çekli kayıt düzenlendi — ${old.amount} → ${updated?.amount} ${old.currency}`,
    meta: { before: { amount: old.amount, originalAmount: old.originalAmount, notes: old.notes, date: old.date }, after: { amount: updated?.amount, notes: updated?.notes } },
    ip: getIp(req),
  });
  return NextResponse.json(updated);
}
