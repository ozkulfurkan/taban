// Satış / iade faturasını siler: stoğu (ürün ve hammadde) geri alır. Tahsilatlar cariye ait olduğu için silinmez.
// Fatura bir sevk fişinden geldiyse fiş "hesaba işlenmedi" durumuna döner ve sipariş sevkiyatlarının satış bağı kalkar;
// böylece fiş yeniden hesaba işlenebilir, sipariş de istenirse "Satışa Çevir" ile faturalanabilir.
import type { Prisma } from '@prisma/client';
import { EInvoiceLockedError, invoiceLocked, LOCKING_STATUSES, PORTAL_DELETED } from '@/lib/einvoice/lock';

type Tx = Prisma.TransactionClient;
type User = { companyId: string; companyType?: string | null };

/** Satışın e-İrsaliyesi (satış ekranından kesilen) gönderildi: satış silinmeden ve değiştirilmeden önce irsaliye silinmeli */
export function saleDespatchMessage(no: string, documentNo: string) {
  return `Bu satışın e-İrsaliyesi gönderildi (${documentNo}); satış değiştirilemez ve silinemez. Önce irsaliyeyi GİB portalında silip ${no} sevk fişini "GİB portalında sildim" onayıyla silin.`;
}

export class SaleDespatchLockedError extends Error {
  constructor(public no: string, public documentNo: string) { super(saleDespatchMessage(no, documentNo)); }
}

/** Satış ekranından kesilmiş, gönderilmiş e-İrsaliye (varsa) */
export async function saleDespatchLock(db: Tx | typeof import('@/lib/prisma').prisma, invoiceId: string) {
  const d = await db.dispatch.findFirst({ where: { invoiceId, fromInvoice: true }, select: { id: true, no: true, edocument: { select: { status: true, documentNo: true } } } });
  if (!d?.edocument || !(LOCKING_STATUSES as readonly string[]).includes(d.edocument.status)) return null;
  return { dispatchId: d.id, no: d.no, documentNo: d.edocument.documentNo, message: saleDespatchMessage(d.no, d.edocument.documentNo) };
}

/**
 * gibDeleted: kullanıcı e-belgeyi GİB portalında sildiğini onayladı. Kilitli fatura da silinir; e-belge kaydı
 * PORTAL_DELETED olarak geçmişte kalır (numara yeniden kullanılmaz).
 */
export async function deleteSaleInvoice(tx: Tx, user: User, invoiceId: string, opts: { gibDeleted?: boolean } = {}) {
  const existing = await tx.invoice.findFirst({
    where: { id: invoiceId, companyId: user.companyId },
    include: { items: { include: { product: { include: { parts: true } } } } },
  });
  if (!existing) return null;
  if (await invoiceLocked(invoiceId, tx)) {
    if (!opts.gibDeleted) throw new EInvoiceLockedError();
    await tx.eDocument.updateMany({
      where: { invoiceId },
      data: { status: PORTAL_DELETED, message: `GİB portalında silindi; satış ${existing.invoiceNo} silindi` },
    });
  }

  // Normal satış: stok düşülmüştü, geri ekle. İade: stok eklenmişti, geri düş.
  const sign = existing.isReturn ? -1 : 1;
  for (const item of existing.items) {
    if (!item.productId || !item.product) continue;
    await tx.product.updateMany({
      where: { id: item.productId, companyId: user.companyId },
      data: { stock: { increment: sign * item.quantity } },
    });
    // Hammadde stoğu (yalnızca taban üreticisi)
    if (user.companyType !== 'MATERIAL_SUPPLIER') {
      const partVariants: Array<{ partId: string; materialId: string }> =
        Array.isArray((item as any).partVariantsData) ? (item as any).partVariantsData : [];
      for (const part of item.product.parts) {
        const matId = partVariants.find(pv => pv.partId === part.id)?.materialId ?? part.materialId;
        if (!matId) continue;
        const grossGrams = part.gramsPerPiece * (1 + part.wasteRate / 100);
        const kgUsed = (grossGrams * item.quantity) / 1000;
        await tx.material.updateMany({
          where: { id: matId, companyId: user.companyId },
          data: { stock: { increment: sign * kgUsed } },
        });
      }
    }
  }

  // Satış ekranından e-İrsaliye için açılmış fiş (G-37) satışla birlikte silinir; gönderilmiş e-İrsaliyesi varsa satış silinmez
  const own = await tx.dispatch.findFirst({ where: { invoiceId, companyId: user.companyId, fromInvoice: true }, select: { id: true, no: true, edocument: { select: { id: true, status: true, documentNo: true } } } });
  if (own) {
    if (own.edocument && (LOCKING_STATUSES as readonly string[]).includes(own.edocument.status)) throw new SaleDespatchLockedError(own.no, own.edocument.documentNo);
    if (own.edocument) await tx.eDocument.update({ where: { id: own.edocument.id }, data: { dispatchId: null } });
    await tx.dispatch.delete({ where: { id: own.id } });
  }

  // Sevk fişi ve sipariş sevkiyatları: satış bağı kalkar, fiş yeniden işlenebilir
  await tx.dispatch.updateMany({ where: { invoiceId, companyId: user.companyId }, data: { status: 'DRAFT', invoiceId: null } });
  await tx.orderShipment.updateMany({ where: { invoiceId }, data: { invoiceId: null } });

  // Tahsilatlar faturaya değil cariye aittir: silinmez, caride kalır (eski kayıtlardaki bağ kaldırılır)
  await tx.payment.updateMany({ where: { invoiceId }, data: { invoiceId: null } });
  // Hata almış / iptal edilmiş e-belge kaydı geçmiş olarak kalır, satış bağı kalkar
  await tx.eDocument.updateMany({ where: { invoiceId }, data: { invoiceId: null } });
  await tx.invoiceItem.deleteMany({ where: { invoiceId } });
  await tx.invoice.delete({ where: { id: invoiceId } });
  return existing;
}

/** Silinmiş satışları gösteren sipariş sevkiyatı bağlarını temizler (eski kayıtlar için) */
export async function clearStaleShipmentInvoices(db: Tx | typeof import('@/lib/prisma').prisma, orderId: string) {
  const linked = await db.orderShipment.findMany({ where: { orderId, invoiceId: { not: null } }, select: { invoiceId: true } });
  if (!linked.length) return;
  const ids = Array.from(new Set(linked.map(s => s.invoiceId!)));
  const alive = new Set((await db.invoice.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(i => i.id));
  const dead = ids.filter(id => !alive.has(id));
  if (dead.length) await db.orderShipment.updateMany({ where: { orderId, invoiceId: { in: dead } }, data: { invoiceId: null } });
}
