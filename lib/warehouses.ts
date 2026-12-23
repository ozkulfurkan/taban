// Depolar. Product.stock ve Material.stock bütün depoların toplamıdır; WarehouseStock yalnız ek depolardaki miktarı tutar.
// Ana Depo kayıt değildir (warehouseId boş): Ana Depo = toplam - ek depolar. Ek depo açmamış firmada her şey Ana Depo'dadır.
import crypto from 'crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { formatQty } from './order-units';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;
export type StockItem = { productId?: string | null; materialId?: string | null };

export const MAIN_DEPOT = 'Ana Depo';
/** Adreslerde ve API'de Ana Depo'nun kimliği */
export const MAIN_ID = 'ana';
export const depotName = (w: { name: string } | null | undefined) => w?.name ?? MAIN_DEPOT;
const EPS = 1e-6;
export const roundQty = (n: number) => { const r = Math.round(n * 1000) / 1000; return Math.abs(r) < EPS ? 0 : r; };

export class WarehouseError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

async function changeDepot(tx: Db, companyId: string, warehouseId: string, item: StockItem, delta: number) {
  const id = crypto.randomUUID();
  if (item.productId) {
    await tx.$executeRaw`INSERT INTO "WarehouseStock" ("id", "companyId", "warehouseId", "productId", "quantity") VALUES (${id}, ${companyId}, ${warehouseId}, ${item.productId}, ${delta})
      ON CONFLICT ("warehouseId", "productId") DO UPDATE SET "quantity" = "WarehouseStock"."quantity" + EXCLUDED."quantity"`;
  } else if (item.materialId) {
    await tx.$executeRaw`INSERT INTO "WarehouseStock" ("id", "companyId", "warehouseId", "materialId", "quantity") VALUES (${id}, ${companyId}, ${warehouseId}, ${item.materialId}, ${delta})
      ON CONFLICT ("warehouseId", "materialId") DO UPDATE SET "quantity" = "WarehouseStock"."quantity" + EXCLUDED."quantity"`;
  }
}

/** Stoğu artırır (delta > 0) ya da azaltır; ek depo seçildiyse o deponun miktarı da değişir. Stok takibi kapalı ürün değişmez (false). */
export async function changeStock(tx: Db, companyId: string, item: StockItem, delta: number, warehouseId?: string | null): Promise<boolean> {
  if (Math.abs(delta) < 1e-9) return false;
  const data = { stock: { increment: delta } };
  const r = item.productId
    ? await tx.product.updateMany({ where: { id: item.productId, companyId, trackStock: true }, data })
    : item.materialId ? await tx.material.updateMany({ where: { id: item.materialId, companyId }, data }) : { count: 0 };
  if (!r.count) return false;
  if (warehouseId) await changeDepot(tx, companyId, warehouseId, item, delta);
  return true;
}

/**
 * İstekten gelen depo. undefined: alan gönderilmedi (eski mobil sürüm; kayıtlı depo değişmez).
 * Boş ya da "ana": Ana Depo (null). keep: kayıtta zaten seçili, sonradan kapatılmış depo kabul edilir.
 */
export async function readWarehouseId(db: Db, companyId: string, value: unknown, keep?: string | null): Promise<string | null | undefined> {
  if (value === undefined) return undefined;
  if (value === null || value === '' || value === MAIN_ID) return null;
  const w = typeof value === 'string' ? await db.warehouse.findFirst({ where: { id: value, companyId }, select: { id: true, name: true, archivedAt: true } }) : null;
  if (!w) throw new WarehouseError('Depo bulunamadı', 404);
  if (w.archivedAt && w.id !== keep) throw new WarehouseError(`${w.name} kapatılmış; başka bir depo seçin`);
  return w.id;
}

export function cleanDepotName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw new WarehouseError('Depo adını yazın');
  if (name.length > 60) throw new WarehouseError('Depo adı en fazla 60 karakter olabilir');
  return name;
}
const key = (s: string) => s.toLocaleLowerCase('tr-TR');
export async function assertDepotNameFree(db: Db, companyId: string, name: string, exceptId?: string) {
  if (key(name) === key(MAIN_DEPOT)) throw new WarehouseError(`${MAIN_DEPOT} zaten var; başka bir ad yazın`, 409);
  const all = await db.warehouse.findMany({ where: { companyId, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { name: true, archivedAt: true } });
  const same = all.find(w => key(w.name) === key(name));
  if (same) throw new WarehouseError(same.archivedAt ? `${same.name} adında kapatılmış bir depo var; Depolar sayfasından yeniden açabilirsiniz` : `${same.name} adında bir depo zaten var`, 409);
}

export type DepotRow = { id: string; name: string; main: boolean; archived: boolean; products: number; materials: number };

/** Depo listesi: Ana Depo ilk sırada. Kaç çeşit ürün ve hammadde bulunduğuyla (stoğu 0 olmayanlar) */
export async function listDepots(db: Db, companyId: string): Promise<DepotRow[]> {
  const [rows, stocks, ps, ms] = await Promise.all([
    db.warehouse.findMany({ where: { companyId }, orderBy: [{ createdAt: 'asc' }] }),
    db.warehouseStock.findMany({ where: { companyId }, select: { warehouseId: true, productId: true, materialId: true, quantity: true } }),
    db.product.findMany({ where: { companyId, trackStock: true }, select: { id: true, stock: true } }),
    db.material.findMany({ where: { companyId }, select: { id: true, stock: true } }),
  ]);
  const away = new Map<string, number>();
  const count = new Map<string, { p: number; m: number }>();
  for (const s of stocks) {
    const id = s.productId ?? s.materialId!;
    away.set(id, (away.get(id) ?? 0) + s.quantity);
    if (roundQty(s.quantity) === 0) continue;
    const c = count.get(s.warehouseId) ?? { p: 0, m: 0 };
    if (s.productId) c.p++; else c.m++;
    count.set(s.warehouseId, c);
  }
  const inMain = (x: { id: string; stock: number }) => roundQty(x.stock - (away.get(x.id) ?? 0)) !== 0;
  return [
    { id: MAIN_ID, name: MAIN_DEPOT, main: true, archived: false, products: ps.filter(inMain).length, materials: ms.filter(inMain).length },
    ...rows.map(w => ({ id: w.id, name: w.name, main: false, archived: !!w.archivedAt, products: count.get(w.id)?.p ?? 0, materials: count.get(w.id)?.m ?? 0 })),
  ];
}

/** Bir ürünün ya da hammaddenin depolardaki dağılımı. Ek depo yoksa boş dizi döner (ekranda gösterilmez) */
export async function itemDepots(db: Db, companyId: string, item: StockItem, total: number) {
  const depots = await db.warehouse.findMany({ where: { companyId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, archivedAt: true } });
  if (!depots.length) return [];
  const stocks = await db.warehouseStock.findMany({ where: { companyId, ...(item.productId ? { productId: item.productId } : { materialId: item.materialId! }) }, select: { warehouseId: true, quantity: true } });
  const qty = new Map(stocks.map(s => [s.warehouseId, s.quantity]));
  const other = stocks.reduce((a, s) => a + s.quantity, 0);
  return [
    { id: MAIN_ID, name: MAIN_DEPOT, quantity: roundQty(total - other) },
    ...depots.map(d => ({ id: d.id, name: d.name, quantity: roundQty(qty.get(d.id) ?? 0), archived: !!d.archivedAt })).filter(d => !d.archived || d.quantity !== 0).map(({ archived, ...d }) => d),
  ];
}

export type DepotStockRow = { kind: 'product' | 'material'; id: string; name: string; code: string | null; unit: string; quantity: number };

/** Bir depodaki ürün ve hammaddeler (miktarı 0 olmayanlar) */
export async function depotStock(db: Db, companyId: string, warehouseId: string | null): Promise<DepotStockRow[]> {
  const [ps, ms, stocks] = await Promise.all([
    db.product.findMany({ where: { companyId, trackStock: true, ...(warehouseId ? { warehouseStocks: { some: { warehouseId } } } : {}) }, select: { id: true, name: true, code: true, unit: true, stock: true } }),
    db.material.findMany({ where: { companyId, ...(warehouseId ? { warehouseStocks: { some: { warehouseId } } } : {}) }, select: { id: true, name: true, unit: true, stock: true } }),
    db.warehouseStock.findMany({ where: { companyId, ...(warehouseId ? { warehouseId } : {}) }, select: { productId: true, materialId: true, quantity: true } }),
  ]);
  const sum = new Map<string, number>();
  for (const s of stocks) { const id = s.productId ?? s.materialId!; sum.set(id, (sum.get(id) ?? 0) + s.quantity); }
  const qty = (x: { id: string; stock: number }) => roundQty(warehouseId ? sum.get(x.id) ?? 0 : x.stock - (sum.get(x.id) ?? 0));
  const rows: DepotStockRow[] = [
    ...ps.map(p => ({ kind: 'product' as const, id: p.id, name: p.name, code: p.code, unit: p.unit, quantity: qty(p) })),
    ...ms.map(m => ({ kind: 'material' as const, id: m.id, name: m.name, code: null, unit: m.unit, quantity: qty(m) })),
  ].filter(r => r.quantity !== 0);
  return rows.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'tr') : a.kind === 'product' ? -1 : 1));
}

/** Seçilen depoda stoğu eksiye düşen kalemler (kayıt engellenmez, kullanıcı uyarılır). Ek depo yoksa null: toplam stok uyarısı yeterlidir */
export async function depotShortages(db: Db, companyId: string, items: StockItem[], warehouseId: string | null) {
  if (!(await db.warehouse.count({ where: { companyId } }))) return null;
  const ids = new Set(items.map(i => i.productId ?? i.materialId).filter((x): x is string => !!x));
  if (!ids.size) return [];
  const productIds = items.map(i => i.productId).filter((x): x is string => !!x);
  const materialIds = items.map(i => i.materialId).filter((x): x is string => !!x);
  const [ps, ms, stocks, w] = await Promise.all([
    db.product.findMany({ where: { companyId, id: { in: productIds }, trackStock: true }, select: { id: true, name: true, code: true, unit: true, stock: true } }),
    db.material.findMany({ where: { companyId, id: { in: materialIds } }, select: { id: true, name: true, unit: true, stock: true } }),
    db.warehouseStock.findMany({ where: { companyId, OR: [{ productId: { in: productIds } }, { materialId: { in: materialIds } }] }, select: { warehouseId: true, productId: true, materialId: true, quantity: true } }),
    warehouseId ? db.warehouse.findFirst({ where: { id: warehouseId, companyId }, select: { name: true } }) : null,
  ]);
  return [...ps.map(p => ({ ...p })), ...ms.map(m => ({ ...m, code: null as string | null }))].map(x => {
    const mine = stocks.filter(s => (s.productId ?? s.materialId) === x.id);
    const here = warehouseId ? mine.find(s => s.warehouseId === warehouseId)?.quantity ?? 0 : x.stock - mine.reduce((a, s) => a + s.quantity, 0);
    return { ...x, stock: roundQty(here), depot: depotName(w) };
  }).filter(x => x.stock < 0);
}

export type TransferInput = { fromId?: unknown; toId?: unknown; date: Date; notes?: string | null; items: Array<StockItem & { quantity: number }> };

/** Depodan depoya taşır; toplam stok değişmez. Kaynak depoda yeterli stok yoksa kaydedilmez */
export async function createTransfer(tx: Tx, companyId: string, userId: string | null, input: TransferInput) {
  const fromId = (await readWarehouseId(tx, companyId, input.fromId ?? null, typeof input.fromId === 'string' ? input.fromId : null)) ?? null;
  const toId = (await readWarehouseId(tx, companyId, input.toId ?? null)) ?? null;
  if (fromId === toId) throw new WarehouseError('Çıkış ve varış deposu aynı olamaz');
  if (!input.items.length) throw new WarehouseError('Taşınacak ürünü ekleyin');
  // Aynı ürün iki satırda yazıldıysa birleştirilir
  const merged = new Map<string, StockItem & { quantity: number }>();
  for (const i of input.items) {
    const id = i.productId || i.materialId;
    if (!id) throw new WarehouseError('Ürün ya da hammadde seçin');
    if (!(i.quantity > 0) || i.quantity > 1e9) throw new WarehouseError("Miktar 0'dan büyük olmalı");
    const old = merged.get(id);
    if (old) old.quantity += i.quantity; else merged.set(id, { productId: i.productId || null, materialId: i.productId ? null : i.materialId, quantity: i.quantity });
  }
  const rows: Prisma.WarehouseTransferItemCreateWithoutTransferInput[] = [];
  // Kilit sırası sabit: aynı anda iki taşıma birbirini beklerken kilitlenmesin
  for (const [id, i] of Array.from(merged.entries()).sort(([a], [b]) => (a < b ? -1 : 1))) {
    // Satır kilidi: aynı anda gelen iki taşıma aynı stoğu iki kez kullanamaz
    if (i.productId) await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${id} AND "companyId" = ${companyId} FOR UPDATE`;
    else await tx.$queryRaw`SELECT "id" FROM "Material" WHERE "id" = ${id} AND "companyId" = ${companyId} FOR UPDATE`;
    const x = i.productId
      ? await tx.product.findFirst({ where: { id, companyId }, select: { name: true, unit: true, stock: true, trackStock: true } })
      : await tx.material.findFirst({ where: { id, companyId }, select: { name: true, unit: true, stock: true } }).then(m => (m ? { ...m, trackStock: true } : null));
    if (!x) throw new WarehouseError('Ürün ya da hammadde bulunamadı', 404);
    if (!x.trackStock) throw new WarehouseError(`${x.name}: stok takibi kapalı, taşınamaz`);
    const have = (await itemDepots(tx, companyId, i, x.stock)).find(d => d.id === (fromId ?? MAIN_ID));
    if ((have?.quantity ?? 0) < i.quantity - EPS) {
      throw new WarehouseError(`${x.name}: ${have?.name ?? MAIN_DEPOT} deposunda ${formatQty(have?.quantity ?? 0, x.unit)} var, ${formatQty(i.quantity, x.unit)} taşınamaz`.replace('Ana Depo deposunda', "Ana Depo'da"), 409);
    }
    if (fromId) await changeDepot(tx, companyId, fromId, i, -i.quantity);
    if (toId) await changeDepot(tx, companyId, toId, i, i.quantity);
    rows.push({ name: x.name, unit: x.unit, quantity: i.quantity, ...(i.productId ? { product: { connect: { id } } } : { material: { connect: { id } } }) });
  }
  return tx.warehouseTransfer.create({
    data: { companyId, fromId, toId, date: input.date, notes: input.notes || null, createdById: userId, items: { create: rows } },
    include: { items: true, from: { select: { name: true } }, to: { select: { name: true } } },
  });
}

/** Taşımayı geri alır: ürünler çıktığı depoya döner. Kayıt yoksa (ikinci tıklama) null */
export async function undoTransfer(tx: Tx, companyId: string, id: string) {
  const t = await tx.warehouseTransfer.findFirst({ where: { id, companyId }, include: { items: true, from: { select: { name: true } }, to: { select: { name: true } } } });
  if (!t || !(await tx.warehouseTransfer.deleteMany({ where: { id, companyId } })).count) return null;
  for (const i of t.items) {
    if (!i.productId && !i.materialId) continue; // ürün sonradan silinmiş
    if (t.toId) await changeDepot(tx, companyId, t.toId, i, -i.quantity);
    if (t.fromId) await changeDepot(tx, companyId, t.fromId, i, i.quantity);
  }
  return t;
}

/** Depoyu siler; geçmiş kaydı varsa kapatır (adı hareketlerde kalır). İçinde ürün varken silinmez */
export async function removeDepot(tx: Tx, companyId: string, id: string): Promise<'deleted' | 'archived'> {
  const w = await tx.warehouse.findFirst({ where: { id, companyId } });
  if (!w) throw new WarehouseError('Depo bulunamadı', 404);
  const left = (await tx.warehouseStock.findMany({ where: { warehouseId: id } })).filter(s => roundQty(s.quantity) !== 0).length;
  if (left) throw new WarehouseError(`${w.name} içinde ${left} çeşit ürün var. Önce ürünleri başka bir depoya taşıyın.`, 409);
  const used = (await Promise.all([
    tx.invoice.count({ where: { warehouseId: id } }), tx.purchase.count({ where: { warehouseId: id } }),
    tx.stockAdjustment.count({ where: { warehouseId: id } }), tx.materialTransfer.count({ where: { warehouseId: id } }),
    tx.productStockAdjustment.count({ where: { OR: [{ warehouseId: id }, { materialWarehouseId: id }] } }),
    tx.incomingDocument.count({ where: { warehouseId: id } }), tx.warehouseTransfer.count({ where: { OR: [{ fromId: id }, { toId: id }] } }),
  ])).some(n => n > 0);
  if (used) { await tx.warehouse.update({ where: { id }, data: { archivedAt: new Date() } }); return 'archived'; }
  await tx.warehouse.delete({ where: { id } });
  return 'deleted';
}
