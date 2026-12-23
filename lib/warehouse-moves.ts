// Bir depoya giren ve çıkan ürünler: alış, satış, üretim, fason, düzeltme, taşıma ve e-İrsaliye mal kabulü tek listede.
import type { PrismaClient } from '@prisma/client';
import { partNeed } from './material-needs';
import { depotName, roundQty } from './warehouses';

export type DepotMove = {
  id: string; date: string; label: string; detail: string | null; href: string | null;
  itemName: string; itemHref: string | null; unit: string; quantity: number;
};
export const MOVE_LIMIT = 100;
export const ADJUSTMENT_LABEL: Record<string, string> = {
  barkod_yazdir: 'Barkod etiketi', koli_etiketi: 'Koli etiketi', uretim: 'Üretim', sayim: 'Sayım', fason: 'Fasondan geldi',
  manuel_ekle: 'Elle ekleme', manuel_cikar: 'Elle çıkarma', numune: 'Numune', numune_iade: 'Numune iptali',
};
const P = { select: { id: true, name: true, unit: true, trackStock: true } } as const;
const M = { select: { id: true, name: true, unit: true } } as const;

export async function depotMoves(db: PrismaClient, companyId: string, warehouseId: string | null): Promise<DepotMove[]> {
  const take = MOVE_LIMIT;
  const [sales, buys, adjs, used, mats, fason, transfers, received, companyMaterials] = await Promise.all([
    db.invoiceItem.findMany({ where: { product: { trackStock: true }, invoice: { companyId, warehouseId } }, orderBy: { invoice: { date: 'desc' } }, take,
      include: { product: P, invoice: { select: { id: true, date: true, invoiceNo: true, isReturn: true, customer: { select: { name: true } } } } } }),
    db.purchaseMaterial.findMany({ where: { subcontractorId: null, purchase: { companyId, warehouseId, stockViaDespatch: false }, OR: [{ product: { trackStock: true } }, { materialId: { not: null } }] }, orderBy: { purchase: { date: 'desc' } }, take,
      include: { product: P, material: M, purchase: { select: { id: true, date: true, invoiceNo: true, isReturn: true, supplier: { select: { name: true } } } } } }),
    db.productStockAdjustment.findMany({ where: { companyId, warehouseId }, orderBy: { createdAt: 'desc' }, take, include: { product: P } }),
    db.productStockAdjustment.findMany({ where: { companyId, materialWarehouseId: warehouseId, type: { in: ['uretim', 'koli_etiketi', 'barkod_yazdir'] } }, orderBy: { createdAt: 'desc' }, take, include: { product: P } }),
    db.stockAdjustment.findMany({ where: { companyId, warehouseId, subcontractorId: null }, orderBy: { createdAt: 'desc' }, take, include: { material: M } }),
    db.materialTransfer.findMany({ where: { companyId, warehouseId }, orderBy: { transferDate: 'desc' }, take, include: { material: M, subcontractor: { select: { name: true } } } }),
    db.warehouseTransfer.findMany({ where: { companyId, OR: [{ fromId: warehouseId }, { toId: warehouseId }] }, orderBy: { date: 'desc' }, take, include: { items: true, from: { select: { name: true } }, to: { select: { name: true } } } }),
    db.incomingDocument.findMany({ where: { companyId, warehouseId, stockAppliedAt: { not: null } }, orderBy: { stockAppliedAt: 'desc' }, take: 30, select: { id: true, stockAppliedAt: true, documentNo: true, senderName: true, lines: true } }),
    // Satışta düşen hammadde Ana Depo'dan çıkar
    warehouseId ? [] : db.invoiceItem.findMany({ where: { invoice: { companyId, stockDeducted: true, isReturn: false }, product: { parts: { some: { materialId: { not: null } } } } }, orderBy: { invoice: { date: 'desc' } }, take,
      include: { product: { select: { name: true, parts: { include: { material: M } } } }, invoice: { select: { id: true, date: true, invoiceNo: true } } } }),
  ]);
  const out: DepotMove[] = [];
  const push = (id: string, date: Date, label: string, detail: string | null, href: string | null, item: { id: string; name: string; unit: string } | null, kind: 'products' | 'materials', quantity: number) => {
    if (!item || roundQty(quantity) === 0) return;
    out.push({ id, date: date.toISOString(), label, detail, href, itemName: item.name, itemHref: item.id ? `/${kind}/${item.id}` : null, unit: item.unit, quantity: roundQty(quantity) });
  };
  for (const x of sales) push(`s-${x.id}`, x.invoice.date, x.invoice.isReturn ? 'Müşteri iadesi' : 'Satış', [x.invoice.customer?.name, x.invoice.invoiceNo].filter(Boolean).join(' · '), `/invoices/${x.invoice.id}`, x.product, 'products', x.invoice.isReturn ? x.quantity : -x.quantity);
  for (const x of buys) push(`a-${x.id}`, x.purchase.date, x.purchase.isReturn ? 'Tedarikçiye iade' : 'Alış', [x.purchase.supplier?.name, x.purchase.invoiceNo].filter(Boolean).join(' · '), `/purchases/${x.purchase.id}`, x.product ?? x.material, x.product ? 'products' : 'materials', x.purchase.isReturn ? -x.kgAmount : x.kgAmount);
  for (const x of adjs) push(`p-${x.id}`, x.createdAt, ADJUSTMENT_LABEL[x.type] ?? 'Stok düzeltme', x.notes, null, x.product, 'products', x.delta);
  for (const x of mats) push(`m-${x.id}`, x.createdAt, 'Stok düzeltme', x.notes, null, x.material, 'materials', x.delta);
  for (const x of fason) push(`f-${x.id}`, x.transferDate, x.direction === 'OUTGOING' ? 'Fasoncuya gitti' : 'Fasoncudan geldi', x.subcontractor.name, null, x.material, 'materials', x.direction === 'OUTGOING' ? -x.quantity : x.quantity);
  for (const t of transfers) {
    const here = t.fromId === warehouseId;
    for (const i of t.items) push(`t-${i.id}`, t.date, here ? `${depotName(t.to)} deposuna gitti` : `${depotName(t.from)} deposundan geldi`, t.notes, null, { id: i.productId ?? i.materialId ?? '', name: i.name, unit: i.unit }, i.materialId ? 'materials' : 'products', here ? -i.quantity : i.quantity);
  }
  // Kalem adları: üretimde düşen hammadde ve e-İrsaliye kalemleri kimlikle saklanır
  type Match = { materialId?: string | null; productId?: string | null; qtyIn?: number; action?: string };
  const lines = received.flatMap(d => (Array.isArray(d.lines) ? (d.lines as Array<{ i: number; match?: Match }>) : []).filter(l => l.match && l.match.action !== 'skip' && l.match.qtyIn).map(l => ({ d, l, m: l.match! })));
  const consumed = used.flatMap(x => (Array.isArray(x.materials) ? (x.materials as Array<{ materialId: string; amount: number }>) : []).map(m => ({ x, m })));
  const [ms, ps] = await Promise.all([
    db.material.findMany({ where: { companyId, id: { in: Array.from(new Set([...lines.map(x => x.m.materialId), ...consumed.map(x => x.m.materialId)].filter((v): v is string => !!v))) } }, ...M }),
    db.product.findMany({ where: { companyId, trackStock: true, id: { in: Array.from(new Set(lines.map(x => x.m.productId).filter((v): v is string => !!v))) } }, ...P }),
  ]);
  const byId = new Map<string, { id: string; name: string; unit: string }>([...ms, ...ps].map(x => [x.id, x]));
  for (const { x, m } of consumed) push(`u-${x.id}-${m.materialId}`, x.createdAt, 'Üretimde kullanıldı', x.product.name, `/products/${x.product.id}`, byId.get(m.materialId) ?? null, 'materials', -m.amount);
  for (const { d, l, m } of lines) push(`i-${d.id}-${l.i}`, d.stockAppliedAt!, 'e-İrsaliye ile geldi', [d.senderName, d.documentNo].filter(Boolean).join(' · '), null, byId.get(m.productId ?? m.materialId ?? '') ?? null, m.productId ? 'products' : 'materials', m.qtyIn!);
  for (const x of companyMaterials) for (const p of x.product?.parts ?? []) push(`h-${x.id}-${p.id}`, x.invoice.date, 'Satılan üründe kullanıldı', [x.product!.name, x.invoice.invoiceNo].join(' · '), `/invoices/${x.invoice.id}`, p.material, 'materials', -partNeed(p, x.quantity));
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, MOVE_LIMIT);
}
