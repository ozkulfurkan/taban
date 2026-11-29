// İptal edilmiş siparişi kalıcı silme (G-14). Yalnız iptal edilmiş ve başka kayda bağlı olmayan sipariş silinir:
// satışa/sevk fişine işlenmiş sevkiyatı, fason (alt yüklenici) kaydı ya da firma ağı alıcısı olan sipariş silinemez,
// böylece cari, stok ve karşı firmanın kayıtları bozulmaz. Durum geçmişi ve mesajlar siparişle birlikte silinir;
// koli etiketi kayıtları sipariş numarasıyla kalır (bağ kopar).
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

type Tx = Prisma.TransactionClient;

const PURGE_SELECT = {
  id: true, status: true, invoiceId: true, linkId: true, orderNo: true,
  shipments: { select: { id: true, invoiceId: true, dispatchId: true } },
  _count: { select: { subcontractorOrders: true } },
} as const;

type PurgeCandidate = {
  status: string; invoiceId: string | null; linkId: string | null;
  shipments: Array<{ invoiceId: string | null; dispatchId: string | null }>;
  _count: { subcontractorOrders: number };
};

/** Kalıcı silmeyi engelleyen neden; silinebilirse null */
export function purgeBlockReason(o: PurgeCandidate): string | null {
  if (o.status !== 'CANCELLED') return 'Yalnız iptal edilmiş sipariş kalıcı silinebilir';
  if (o.invoiceId || o.shipments.some(s => s.invoiceId)) return 'Siparişin satışı var; önce satışı silin';
  if (o.shipments.some(s => s.dispatchId)) return 'Sipariş sevk fişine bağlı; önce sevk fişini silin';
  if (o._count.subcontractorOrders > 0) return 'Siparişin fason kaydı var; önce fason siparişini silin';
  if (o.linkId) return 'Firma ağından gelen sipariş karşı firmada da kayıtlı olduğu için kalıcı silinemez';
  return null;
}

async function purge(tx: Tx, companyId: string, id: string) {
  await tx.orderShipment.deleteMany({ where: { orderId: id } });
  await tx.koli.updateMany({ where: { orderId: id, companyId }, data: { orderId: null } });
  // Durum geçmişi ve mesajlar ilişkide "onDelete: Cascade"
  await tx.soleOrder.deleteMany({ where: { id, companyId } });
}

/** Tek siparişi kalıcı siler; engel varsa nedeni döner */
export async function purgeOrder(companyId: string, id: string): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const order = await prisma.soleOrder.findFirst({ where: { id, companyId }, select: PURGE_SELECT });
  if (!order) return { ok: false, status: 404, error: 'Sipariş bulunamadı' };
  const reason = purgeBlockReason(order);
  if (reason) return { ok: false, status: 409, error: reason };
  await prisma.$transaction(tx => purge(tx, companyId, id));
  return { ok: true };
}

/** İptal edilenlerin hepsini temizler; bağlı olanlar atlanır */
export async function purgeCancelledOrders(companyId: string) {
  const list = await prisma.soleOrder.findMany({ where: { companyId, status: 'CANCELLED' }, select: PURGE_SELECT });
  const removable = list.filter(o => !purgeBlockReason(o));
  await prisma.$transaction(async tx => { for (const o of removable) await purge(tx, companyId, o.id); }, { timeout: 60_000 });
  return {
    deleted: removable.length,
    skipped: list.filter(o => purgeBlockReason(o)).map(o => ({ orderNo: o.orderNo, reason: purgeBlockReason(o)! })),
  };
}
