// Gelen e-faturalar: entegratörden çekilir, listelenir ve alış evrağına bağlanır.
// Bağlama iki yolla: (1) "Alış olarak kaydet": tedarikçi VKN'den bulunur (yoksa açılır), kalemsiz alış oluşur;
// (2) "Mevcut alışa bağla": aynı firmanın bağlanmamış bir alışı seçilir.
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { round2 } from '@/lib/money';
import { EInvoiceError, getProvider } from './provider';
import { setInvoiceDespatches } from './despatch-receive';

export const SYNC_EVERY_MS = 60 * 60 * 1000;
export const DEFAULT_SYNC_DAYS = 30;

/** Ödenecek tutar ve KDV toplamından standart KDV oranı (tek oranlı fatura); bulunamazsa 0 */
export function guessVatRate(payable: number, taxTotal: number): number {
  const base = payable - taxTotal;
  if (!(base > 0) || !(taxTotal > 0)) return 0;
  const rate = (taxTotal / base) * 100;
  const hit = [1, 8, 10, 18, 20].find(r => Math.abs(rate - r) < 0.15);
  return hit ?? 0;
}

export class IncomingError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
}

type Row = {
  uuid: string; documentNo: string; issueDate: Date | null; senderTaxId: string | null; senderName: string | null;
  currency: string; payable: number; taxTotal: number; profile: string | null; typeCode: string | null;
};

async function upsertIncoming(companyId: string, kind: 'EFATURA' | 'EIRSALIYE', list: Row[]) {
  let created = 0;
  for (const it of list) {
    const data = {
      documentNo: it.documentNo,
      issueDate: it.issueDate ?? new Date(),
      senderTaxId: it.senderTaxId,
      senderName: it.senderName,
      currency: it.currency || 'TRY',
      payable: it.payable,
      taxTotal: it.taxTotal,
      profile: it.profile,
      typeCode: it.typeCode,
      fetchedAt: new Date(),
    };
    const existing = await prisma.incomingDocument.findUnique({ where: { companyId_uuid: { companyId, uuid: it.uuid } }, select: { id: true } });
    if (existing) {
      await prisma.incomingDocument.update({ where: { id: existing.id }, data });
    } else {
      try {
        await prisma.incomingDocument.create({ data: { companyId, kind, uuid: it.uuid, ...data } });
        created++;
      } catch (e: any) {
        if (e?.code !== 'P2002') throw e; // aynı anda iki eşitleme
      }
    }
  }
  return created;
}

/**
 * Entegratörden son `days` günün gelen faturalarını ve irsaliyelerini çeker; var olanın durumu ve bağı korunur.
 * İrsaliye servisi ayrıdır: hata verirse (ör. firma e-İrsaliye kullanıcısı değil) faturalar yine kaydedilir,
 * hata `despatchError` ile döner.
 */
export async function syncIncoming(companyId: string, settings: any, days = DEFAULT_SYNC_DAYS) {
  const end = new Date();
  const start = new Date(end.getTime() - days * 86400000);
  const provider = getProvider(settings);
  const list = await provider.incoming(start, end);
  const created = await upsertIncoming(companyId, 'EFATURA', list);
  let despatches = 0, despatchesCreated = 0, despatchError: string | null = null;
  try {
    // İrsaliye listesi en çok 90 günlük aralık kabul eder
    const dl = await provider.incomingDespatches(new Date(end.getTime() - Math.min(days, 90) * 86400000), end);
    despatches = dl.length;
    despatchesCreated = await upsertIncoming(companyId, 'EIRSALIYE', dl.map(d => ({ ...d, payable: d.total, taxTotal: 0 })));
  } catch (e) {
    if (!(e instanceof EInvoiceError)) throw e;
    despatchError = e.message;
  }
  await prisma.eInvoiceSettings.update({ where: { companyId }, data: { incomingSyncedAt: new Date() } });
  return { fetched: list.length, created, despatches, despatchesCreated, despatchError };
}

type Tx = Prisma.TransactionClient;
/** despatchIds: faturaya bağlanacak gelen irsaliyeler (aynı tedarikçinin); verilmezse bağlar değişmez */
type LinkInput = { createSupplier?: boolean; despatchIds?: string[] };

/** Gönderen VKN'ye göre kayıtlı tedarikçi (yoksa null) */
export async function findSupplierByTaxId(tx: Tx | typeof prisma, companyId: string, taxId: string | null) {
  if (!taxId) return null;
  return tx.supplier.findFirst({ where: { companyId, taxId }, orderBy: { createdAt: 'asc' } });
}

/**
 * Gelen faturayı alış olarak kaydeder. Tedarikçi gönderen VKN ile bulunur; kayıtlı değilse yalnız
 * `createSupplier` ile, faturanın döviz tipinde yeni tedarikçi açılır. Aynı numaralı, aynı tedarikçinin
 * bağlanmamış bir alışı zaten varsa yeni alış açılmaz, o alışa bağlanır.
 */
export async function linkToPurchase(companyId: string, docId: string, input: LinkInput = {}) {
  return prisma.$transaction(async (tx: Tx) => {
    const doc = await tx.incomingDocument.findFirst({ where: { id: docId, companyId } });
    if (!doc) throw new IncomingError('Gelen fatura bulunamadı', 404);
    if (doc.kind !== 'EFATURA') throw new IncomingError('İrsaliye alış olarak kaydedilmez; alışı tedarikçinin faturasından kaydedin', 400);
    if (doc.purchaseId) throw new IncomingError('Bu fatura zaten alış olarak kayıtlı', 409);
    if (doc.response === 'REJECTED') throw new IncomingError('Reddedilen fatura alışa kaydedilemez', 409);
    // 0 tutarlı fatura da alışa kaydedilir (bedelsiz gönderim vb.); yalnız geçersiz tutar reddedilir
    if (!(doc.payable >= 0)) throw new IncomingError('Fatura tutarı geçersiz; alış oluşturulamaz', 422);

    let supplier = await findSupplierByTaxId(tx, companyId, doc.senderTaxId);
    let supplierCreated = false;
    if (!supplier) {
      if (!input.createSupplier) {
        throw new IncomingError(`${doc.senderTaxId ? `${doc.senderTaxId} VKN/TCKN ile` : 'Bu gönderenle'} kayıtlı tedarikçi yok; "Tedarikçi oluştur" ile ekleyin`, 409, 'SUPPLIER_MISSING');
      }
      const name = (doc.senderName || '').trim() || `Tedarikçi ${doc.senderTaxId ?? ''}`.trim();
      supplier = await tx.supplier.create({ data: { companyId, name, taxId: doc.senderTaxId, currency: doc.currency } });
      supplierCreated = true;
    }
    if (supplier.currency !== doc.currency) {
      throw new IncomingError(`Fatura ${doc.currency}, tedarikçi (${supplier.name}) ${supplier.currency} çalışıyor. Alışı elle girip bu faturayı "Yok say" ile kapatın.`, 422);
    }

    const same = await tx.purchase.findFirst({
      where: { companyId, invoiceNo: doc.documentNo },
      select: { id: true, supplierId: true, incomingDocument: { select: { id: true } } },
    });
    let purchaseId: string;
    let createdNew = false;
    if (same) {
      if (same.supplierId !== supplier.id || same.incomingDocument) {
        throw new IncomingError(`${doc.documentNo} numaralı alış zaten kayıtlı`, 409);
      }
      purchaseId = same.id; // elle girilmiş alış: yenisini açma, ona bağla
    } else {
      const p = await tx.purchase.create({
        data: {
          companyId,
          supplierId: supplier.id,
          invoiceNo: doc.documentNo,
          date: doc.issueDate,
          currency: doc.currency,
          total: round2(doc.payable),
          vatRate: guessVatRate(doc.payable, doc.taxTotal),
          isReturn: doc.typeCode === 'IADE',
          notes: `Gelen e-Fatura ${doc.documentNo}${doc.senderName ? ` — ${doc.senderName}` : ''}`,
        },
      });
      purchaseId = p.id;
      createdNew = true;
    }
    await tx.incomingDocument.update({ where: { id: doc.id }, data: { purchaseId, status: 'LINKED' } });
    let despatches: string[] = [];
    if (Array.isArray(input.despatchIds)) {
      despatches = await setInvoiceDespatches(tx, { ...doc, purchaseId }, input.despatchIds);
      if (createdNew && despatches.length) {
        await tx.purchase.update({ where: { id: purchaseId }, data: { notes: `Gelen e-Fatura ${doc.documentNo}${doc.senderName ? ` — ${doc.senderName}` : ''}\nİrsaliye: ${despatches.join(', ')}` } });
      }
    }
    return { purchaseId, supplierId: supplier.id, supplierCreated, despatches };
  });
}

/** Ticari faturaya ya da irsaliyeye kabul/red: entegratöre iletilir, yanıt kaydedilir */
export async function respondIncoming(companyId: string, docId: string, accept: boolean, note: string | undefined, settings: any) {
  const doc = await prisma.incomingDocument.findFirst({ where: { id: docId, companyId } });
  if (!doc) throw new IncomingError('Gelen belge bulunamadı', 404);
  const despatch = doc.kind === 'EIRSALIYE';
  if (!despatch && doc.profile !== 'TICARIFATURA') throw new IncomingError('Kabul/red yalnız ticari faturada yapılır', 400);
  if (doc.response) throw new IncomingError(`Bu ${despatch ? 'irsaliyeye' : 'faturaya'} zaten yanıt verildi`, 409);
  if (!accept && !(note || '').trim()) throw new IncomingError('Red gerekçesi girin', 400);
  try {
    const p = getProvider(settings);
    if (despatch) await p.respondDespatch(doc.uuid, accept, note?.trim());
    else await p.respond(doc.uuid, accept, note?.trim());
  } catch (e) {
    if (e instanceof EInvoiceError) throw new IncomingError(`Entegratör: ${e.message}`, 502);
    throw e;
  }
  return prisma.incomingDocument.update({ where: { id: doc.id }, data: { response: accept ? 'ACCEPTED' : 'REJECTED' } });
}
