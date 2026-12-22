// Çek bilgilerini düzenleme (sunucu): çek kaydı ve ona bağlı tahsilat / tedarikçi ödemesi birlikte güncellenir.
// Bağlı ödeme: tahsil edilen çekte kasa girişi, tedarikçiye verilen çekte tedarikçi ödemesi.
// Tutar değişince kasa bakiyesi eski kayıt geri alınıp yenisi uygulanarak düzelir.
import type { Prisma, Cek, Payment } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { applyPaymentEffects } from '@/lib/payment-effects';
import { parsePaymentNotes } from '@/lib/receipt-doc';
import { withChequeNotes } from '@/lib/cek-edit';
import { receiptBlockMessage, ReceiptError } from '@/lib/receipts';
import { round2, isCurrency } from '@/lib/money';
import { parseKurTakip, type KurTakipInput } from '@/lib/cek-kur';
import { rateOn } from '@/lib/exchange-rates';

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

/** Çekin bağlı ödemesi: paymentId; eski kayıtlarda tedarikçiye verilen çek için seri no ve tutarla aranır */
export async function chequePaymentOf(db: Db, companyId: string, c: Cek): Promise<Payment | null> {
  if (c.paymentId) return db.payment.findFirst({ where: { id: c.paymentId, companyId } });
  if (c.durum !== 'TEDARIKCI_VERILDI' || !c.supplierId) return null;
  const taken = (await db.cek.findMany({ where: { companyId, paymentId: { not: null } }, select: { paymentId: true } })).map(x => x.paymentId!);
  return db.payment.findFirst({
    where: {
      companyId, supplierId: c.supplierId, method: 'Çek', type: 'PAID', id: { notIn: taken },
      OR: [{ originalAmount: c.tutar }, { originalAmount: null, amount: c.tutar }],
      ...(c.seriNo ? { notes: { contains: `Çek No: ${c.seriNo}` } } : {}),
    },
    orderBy: { createdAt: 'desc' },
  });
}

/** Çekli ödemenin çek kaydı: paymentId bağı; yoksa aynı tedarikçinin seri no ve tutarı tutan çeki */
export async function paymentChequeOf(db: Db, companyId: string, p: Payment): Promise<Cek | null> {
  if (p.method !== 'Çek') return null;
  const linked = await db.cek.findFirst({ where: { companyId, paymentId: p.id } });
  if (linked || !p.supplierId) return linked;
  const seriNo = parsePaymentNotes(p.notes).cekNo;
  return db.cek.findFirst({
    where: {
      companyId, supplierId: p.supplierId, paymentId: null, tutar: p.originalAmount ?? p.amount,
      OR: [{ durum: 'TEDARIKCI_VERILDI' }, { islem: 'Tedarikçiye Verilen Çek Kaydı' }],
      ...(seriNo ? { seriNo } : {}),
    },
    orderBy: { createdAt: 'desc' },
  });
}

export type ChequeEdit = {
  islemTarihi?: Date; vadesi?: Date; seriNo?: string | null; bankasi?: string | null;
  borclu?: string; cekSahibi?: string | null; tutar?: number; currency?: string;
  customerAmount?: number | null; aciklama?: string | null; faturali?: boolean;
  /** Bağlı ödemenin cari dövizindeki tutarı (çek dövizi cariden farklıysa) */
  paymentAmount?: number;
  /** Ödeme tarafındaki açıklama (çek alanları dışındaki kısım); verilmezse eski açıklama korunur */
  paymentNote?: string | null;
  paymentDate?: Date;
  /** Kur takibi (gönderildiyse); kur boşsa mevcut kur korunur ya da o günün kuru yazılır */
  kur?: KurTakipInput;
};

/**
 * Çek ve bağlı ödemeyi birlikte günceller. Çek kaydı olmayan çekli ödemede (kendi çekiyle eski ödeme)
 * yalnız ödeme ve notundaki çek bilgileri güncellenir. Makbuzu kesilmiş kayıtta tutar değişmez.
 */
export async function applyChequeEdit(tx: Tx, companyId: string, cek: Cek | null, payment: Payment | null, e: ChequeEdit) {
  const oldTutar = cek ? cek.tutar : payment ? (payment.originalAmount ?? payment.amount) : 0;
  const tutar = e.tutar ?? oldTutar;
  const currency = e.currency ?? cek?.currency ?? payment?.originalCurrency ?? payment?.currency ?? 'TRY';

  // Ödemenin yeni tutarı (cari dövizinde)
  const tutarChanged = Math.abs(tutar - oldTutar) > 0.004;
  let pay: { amount: number; originalAmount: number | null } | null = null;
  if (payment) {
    const fx = currency !== payment.currency;
    if (!fx) pay = { amount: tutarChanged ? round2(tutar) : payment.amount, originalAmount: null };
    else {
      const currencyChanged = currency !== (payment.originalCurrency ?? payment.currency);
      if (currencyChanged && e.paymentAmount == null) throw new ReceiptError(`Çekin ${payment.currency} karşılığını girin`);
      const amount = e.paymentAmount != null ? round2(e.paymentAmount)
        : !tutarChanged ? payment.amount
        : payment.exchangeRate ? round2(tutar / payment.exchangeRate)
        : round2(payment.amount * (tutar / (oldTutar || tutar)));
      pay = { amount, originalAmount: tutarChanged || payment.originalAmount == null ? round2(tutar) : payment.originalAmount };
    }
    if (!(pay.amount > 0)) throw new ReceiptError('Cari tutarını girin');
  }

  const amountChanged = tutarChanged || (cek && currency !== cek.currency)
    || (cek && e.customerAmount !== undefined && (e.customerAmount ?? null) !== (cek.customerAmount ?? null))
    || (payment && pay && (Math.abs(pay.amount - payment.amount) > 0.004));
  if (amountChanged) {
    const blocked = await receiptBlockMessage(companyId, { cekIds: [cek?.id], paymentIds: [payment?.id] }, tx);
    if (blocked) throw new ReceiptError(blocked.replace('önce makbuzu silin', 'tutarı değiştirmek için önce makbuzu silin'), 409);
  }

  if (cek) {
    const data: Prisma.CekUncheckedUpdateInput = {};
    if (e.islemTarihi) data.islemTarihi = e.islemTarihi;
    if (e.vadesi) data.vadesi = e.vadesi;
    if (e.seriNo !== undefined) data.seriNo = e.seriNo;
    if (e.bankasi !== undefined) data.bankasi = e.bankasi;
    if (e.borclu !== undefined) data.borclu = e.borclu;
    if (e.cekSahibi !== undefined) data.cekSahibi = e.cekSahibi;
    if (e.aciklama !== undefined) data.aciklama = e.aciklama;
    if (e.faturali !== undefined && !cek.supplierId) data.faturali = e.faturali;
    if (tutarChanged) data.tutar = round2(tutar);
    if (currency !== cek.currency) data.currency = currency;
    if (e.customerAmount !== undefined) data.customerAmount = e.customerAmount;
    // Döviz cariyle aynı olursa çapraz döviz karşılığı anlamsızlaşır
    if (cek.customerCurrency && currency === cek.customerCurrency) data.customerAmount = null;
    if (e.kur) {
      if (e.kur.kurTakip && currency !== 'TRY') throw new ReceiptError('Kur takibi yalnız TL çeklerde yapılır');
      let kur = e.kur.kurAlisKuru;
      if (e.kur.kurTakip && kur == null) {
        kur = cek.kurTakip && cek.kurDoviz === e.kur.kurDoviz && cek.kurAlisKuru ? cek.kurAlisKuru
          : await rateOn(e.kur.kurDoviz!, (e.islemTarihi ?? cek.islemTarihi).toISOString().slice(0, 10)).catch(() => null);
        if (!kur) throw new ReceiptError('Alış kurunu girin');
      }
      data.kurTakip = e.kur.kurTakip;
      data.kurDoviz = e.kur.kurTakip ? e.kur.kurDoviz : null;
      data.kurAlisKuru = e.kur.kurTakip ? kur : null;
    } else if (cek.kurTakip && currency !== 'TRY') {
      // Çek dövize çevrildi: kur takibi anlamsızlaşır
      data.kurTakip = false; data.kurDoviz = null; data.kurAlisKuru = null;
    }
    await tx.cek.update({ where: { id: cek.id }, data });
  }

  if (payment && pay) {
    const notes = withChequeNotes(e.paymentNote !== undefined ? e.paymentNote : payment.notes, {
      cekNo: e.seriNo !== undefined ? e.seriNo : cek?.seriNo ?? undefined,
      bank: e.bankasi !== undefined ? e.bankasi : cek?.bankasi ?? undefined,
      dueDate: e.vadesi ?? cek?.vadesi ?? undefined,
      // "Sahibi" parçası notta varsa (portföyden verilen müşteri çeki) yeni keşideciyle yenilenir
      ...((e.cekSahibi !== undefined || e.borclu !== undefined) && parsePaymentNotes(payment.notes).drawer !== undefined
        ? { drawer: e.cekSahibi || e.borclu || null } : {}),
    });
    await applyPaymentEffects(tx, companyId, payment, -1);
    const p = await tx.payment.update({
      where: { id: payment.id },
      data: {
        amount: pay.amount, originalAmount: pay.originalAmount,
        originalCurrency: pay.originalAmount != null ? currency : null,
        exchangeRate: pay.originalAmount == null ? null
          : pay.amount === payment.amount && pay.originalAmount === payment.originalAmount ? payment.exchangeRate
          : Math.round((pay.originalAmount / pay.amount) * 10000) / 10000,
        notes, ...(e.paymentDate ? { date: e.paymentDate } : {}),
      },
    });
    await applyPaymentEffects(tx, companyId, p, 1);
  }
}

/** İstek gövdesinden düzenleme alanları; yalnız gönderilen alanlar değişir */
export function parseChequeEdit(b: any, parse: { amount: (v: unknown) => number; date: (v: string, key: 'islemTarihi' | 'vadesi' | 'paymentDate') => Date | null }): { edit: ChequeEdit } | { error: string } {
  const e: ChequeEdit = {};
  const has = (k: string) => b && Object.prototype.hasOwnProperty.call(b, k);
  const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '') || null;
  for (const k of ['islemTarihi', 'vadesi', 'paymentDate'] as const) {
    if (!has(k)) continue;
    const d = typeof b[k] === 'string' ? parse.date(b[k], k) : null;
    if (!d) return { error: k === 'vadesi' ? 'Vade tarihi geçersiz' : 'Tarih geçersiz' };
    e[k] = d;
  }
  if (has('seriNo')) e.seriNo = text(b.seriNo, 100);
  if (has('bankasi')) e.bankasi = text(b.bankasi);
  if (has('cekSahibi')) e.cekSahibi = text(b.cekSahibi);
  if (has('aciklama')) e.aciklama = text(b.aciklama, 1000);
  if (has('paymentNote')) e.paymentNote = text(b.paymentNote, 1000);
  if (has('borclu')) {
    const v = text(b.borclu);
    if (!v) return { error: 'Borçlu boş olamaz' };
    e.borclu = v;
  }
  if (has('faturali')) e.faturali = b.faturali === true;
  if (has('kurTakip')) {
    // Döviz kontrolü applyChequeEdit'te (son döviz belli olunca) yapılır
    const k = parseKurTakip(b, 'TRY');
    if (!k.ok) return { error: k.error };
    e.kur = k.value;
  }
  if (has('currency')) {
    if (!isCurrency(b.currency)) return { error: 'Döviz geçersiz' };
    e.currency = b.currency;
  }
  for (const k of ['tutar', 'paymentAmount'] as const) {
    if (!has(k) || b[k] === null || b[k] === '') continue;
    const n = round2(parse.amount(b[k]));
    if (!Number.isFinite(n) || n <= 0) return { error: 'Tutar sıfırdan büyük olmalı' };
    if (n > 1_000_000_000) return { error: 'Tutar çok büyük' };
    e[k] = n;
  }
  if (has('customerAmount')) {
    if (b.customerAmount === null || b.customerAmount === '') e.customerAmount = null;
    else {
      const n = round2(parse.amount(b.customerAmount));
      if (!Number.isFinite(n) || n <= 0) return { error: 'Cari karşılığı geçersiz' };
      e.customerAmount = n;
    }
  }
  return { edit: e };
}
