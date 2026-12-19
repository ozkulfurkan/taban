// Makbuz kesme (sunucu): numara, firma ve cari bilgisinin kopyası, bağlı kayıt kontrolleri.
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { documentYear, nextDocumentNumber } from '@/lib/doc-number';
import {
  NON_RECEIPT_METHODS, cekLine, paymentLine, receiptPrefix, receiptTotals,
  type ReceiptIssuer, type ReceiptLine, type ReceiptParty, type ReceiptTypeKey,
} from '@/lib/receipt-doc';

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

export class ReceiptError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const addr = (x: { address?: string | null; district?: string | null; city?: string | null }) =>
  [x.address, [x.district, x.city].filter(Boolean).join(' / ')].filter(Boolean).join(', ') || null;

export async function issuerSnapshot(db: Db, companyId: string): Promise<ReceiptIssuer> {
  const c = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  return {
    name: c.name, taxId: c.taxId, taxOffice: c.taxOffice, address: addr(c),
    phone: c.phone, email: c.email, mersisNo: c.mersisNo, logoUrl: c.logoUrl,
  };
}

function partyOf(x: { name: string; taxId?: string | null; taxOffice?: string | null; address?: string | null; district?: string | null; city?: string | null }): ReceiptParty {
  return { name: x.name, taxId: x.taxId || null, taxOffice: x.taxOffice || null, address: addr(x) };
}

/** Bu ödeme / çeklerden birine bağlı, iptal edilmemiş makbuzlar */
export async function activeReceiptsFor(db: Db, companyId: string, refs: { paymentIds?: string[]; cekIds?: string[] }, type?: ReceiptTypeKey) {
  const or: Prisma.ReceiptWhereInput[] = [];
  if (refs.paymentIds?.length) or.push({ paymentIds: { hasSome: refs.paymentIds } });
  if (refs.cekIds?.length) or.push({ cekIds: { hasSome: refs.cekIds } });
  if (!or.length) return [];
  return db.receipt.findMany({
    where: { companyId, cancelledAt: null, OR: or, ...(type ? { type } : {}) },
    select: { id: true, no: true, type: true },
  });
}

/** Silme / geri alma uçları için: aktif makbuzu varsa hata metni, yoksa null */
export async function receiptBlockMessage(companyId: string, refs: { paymentIds?: (string | null | undefined)[]; cekIds?: (string | null | undefined)[] }, db: Db = prisma) {
  const clean = (a?: (string | null | undefined)[]) => (a ?? []).filter((x): x is string => !!x);
  const hits = await activeReceiptsFor(db, companyId, { paymentIds: clean(refs.paymentIds), cekIds: clean(refs.cekIds) });
  if (!hits.length) return null;
  return `Bu kaydın makbuzu var (${hits.map(h => h.no).join(', ')}); önce makbuzu iptal edin.`;
}

type CreateInput = {
  companyId: string;
  user: { id?: string; name?: string | null };
  type: ReceiptTypeKey;
  customerId?: string | null;
  supplierId?: string | null;
  paymentIds?: string[];
  cekIds?: string[];
  date: Date;
  notes?: string | null;
  /** Çek iadesinde satırlar çağıran tarafından verilir (çeklerin iade anındaki hali) */
  lines?: ReceiptLine[];
};

/**
 * Makbuzu keser. Transaction içinde çağrılmalı: numara sayacı transaction bitene kadar kilitli kalır,
 * hata olursa numara da geri alınır (numara atlamaz).
 */
export async function createReceipt(tx: Tx, input: CreateInput) {
  const { companyId, type } = input;
  const paymentIds = Array.from(new Set(input.paymentIds ?? []));
  const cekIds = Array.from(new Set(input.cekIds ?? []));
  const isCustomer = type === 'TAHSILAT' || (type === 'CEK_IADE' && !!input.customerId);
  const partyId = isCustomer ? input.customerId : input.supplierId;
  if (!partyId) throw new ReceiptError(isCustomer ? 'Müşteri seçin' : 'Tedarikçi seçin');
  if (!input.lines && paymentIds.length + cekIds.length === 0) throw new ReceiptError('Makbuza en az bir kayıt seçin');
  if (paymentIds.length + cekIds.length > 200) throw new ReceiptError('Bir makbuzda en fazla 200 kayıt olabilir');

  const partyRow = isCustomer
    ? await tx.customer.findFirst({ where: { id: partyId, companyId } })
    : await tx.supplier.findFirst({ where: { id: partyId, companyId } });
  if (!partyRow) throw new ReceiptError(isCustomer ? 'Müşteri bulunamadı' : 'Tedarikçi bulunamadı', 404);

  const dup = await activeReceiptsFor(tx, companyId, { paymentIds, cekIds }, type);
  if (dup.length) throw new ReceiptError(`Seçilen kayıtların bir kısmının makbuzu zaten kesilmiş (${dup.map(d => d.no).join(', ')})`, 409);

  let lines: ReceiptLine[] = input.lines ?? [];
  if (!input.lines) {
    const payments = paymentIds.length
      ? await tx.payment.findMany({ where: { id: { in: paymentIds }, companyId }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] })
      : [];
    if (payments.length !== paymentIds.length) throw new ReceiptError('Ödemelerden bazıları bulunamadı', 404);
    const wantType = type === 'TAHSILAT' ? 'RECEIVED' : 'PAID';
    for (const p of payments) {
      const owner = isCustomer ? p.customerId : p.supplierId;
      if (owner !== partyId) throw new ReceiptError('Seçilen kayıtlar aynı cariye ait olmalı');
      if (p.type !== wantType || NON_RECEIPT_METHODS.includes(p.method)) {
        throw new ReceiptError(`"${p.method}" kaydı ${type === 'TAHSILAT' ? 'tahsilat' : 'tediye'} makbuzuna eklenemez`);
      }
    }
    const cekler = cekIds.length
      ? await tx.cek.findMany({ where: { id: { in: cekIds }, companyId }, orderBy: [{ islemTarihi: 'asc' }, { vadesi: 'asc' }] })
      : [];
    if (cekler.length !== cekIds.length) throw new ReceiptError('Çeklerden bazıları bulunamadı', 404);
    for (const c of cekler) {
      if (type === 'TAHSILAT' && (c.customerId !== partyId || c.islem !== 'Müşteriden Alınan Çek Kaydı')) {
        throw new ReceiptError('Tahsilat makbuzuna yalnız bu müşteriden alınan çekler eklenebilir');
      }
      if (type === 'TEDIYE' && c.supplierId !== partyId) throw new ReceiptError('Seçilen çekler bu tedarikçiye verilmiş olmalı');
      if (c.durum === 'IPTAL') throw new ReceiptError(`${c.seriNo || c.borclu} çeki iptal edilmiş`);
    }
    // Ödemeye bağlı çek (portföyden verilen / tahsil edilen) bilgisi satıra işlenir
    const linked = payments.some(p => p.method === 'Çek')
      ? await tx.cek.findMany({ where: { companyId, paymentId: { in: payments.map(p => p.id) } } })
      : [];
    const byPayment = new Map(linked.map(c => [c.paymentId!, c]));
    lines = [...cekler.map(c => cekLine(c)), ...payments.map(p => paymentLine(p, byPayment.get(p.id)))];
  }
  if (!lines.length) throw new ReceiptError('Makbuzda satır yok');

  const totals = receiptTotals(lines);
  const no = await nextDocumentNumber('receipt', companyId, receiptPrefix(type, documentYear(input.date)), { db: tx, pad: 6 });
  const receipt = await tx.receipt.create({
    data: {
      companyId, type, no, date: input.date,
      customerId: isCustomer ? partyId : null,
      supplierId: isCustomer ? null : partyId,
      party: partyOf(partyRow) as Prisma.InputJsonValue,
      issuer: (await issuerSnapshot(tx, companyId)) as Prisma.InputJsonValue,
      lines: lines as unknown as Prisma.InputJsonValue,
      // Tek dövizde toplam; birden çok dövizde ilk dövizin toplamı (ayrıntı satırlarda)
      total: totals[0]?.amount ?? 0,
      currency: totals.length === 1 ? totals[0].currency : 'MIX',
      paymentIds, cekIds,
      notes: input.notes?.trim().slice(0, 500) || null,
      createdById: input.user.id ?? null,
      createdByName: input.user.name ?? null,
    },
  });
  // Faturalı çeklerin "makbuz kesilecek" takibi kapanır
  if (type === 'TAHSILAT' && cekIds.length) {
    await tx.cek.updateMany({ where: { id: { in: cekIds }, companyId }, data: { makbuzKesildi: true, makbuzAt: new Date() } });
  }
  return receipt;
}

export { toReceiptDoc } from '@/lib/receipt-doc';
