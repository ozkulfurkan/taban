// Alış kalemleri ve stok etkileri tek yerde: yeni alış, alış düzenleme ve
// alış silme aynı kuralları kullanır.
//  - ürün kalemi: ürün stoğu artar
//  - hammadde kalemi: depo (Material.stock) ya da fasoncu deposu artar
//  - depo alış belgesindedir (Purchase.warehouseId; boş: Ana Depo). Depo değişecekse önce kalemler geri alınır.
// Her kalem bir PurchaseMaterial satırı olarak saklanır (kgAmount = miktar).
import type { Prisma } from '@prisma/client';
import { parseAmount, round2 } from './money';
import { cleanEntered, type Entered } from './pack';
import { cleanSizes } from './shipment';
import { sumSizes } from './sizes';
import { materialUnits, productUnits } from './item-units';
import { changeStock } from './warehouses';

type Tx = Prisma.TransactionClient;

export type PurchaseLineInput = {
  productId?: string | null;
  materialId?: string | null;
  subcontractorId?: string | null;
  qty: unknown;
  unitPrice: unknown;
  sizes?: unknown;
  entered?: unknown;
};

export type PurchaseLine = {
  productId: string | null;
  materialId: string | null;
  subcontractorId: string | null;
  qty: number;
  unitPrice: number;
  /** Beden dağılımı (toplamı miktara eşitse) */
  sizes?: Record<string, number>;
  /** Diğer birimle girildiyse yazıldığı hali (2 koli) */
  entered?: Entered;
};

export type ValidatedLines = { ok: true; lines: PurchaseLine[]; total: number } | { ok: false; error: string };

export function validatePurchaseLines(items: unknown): ValidatedLines {
  if (!Array.isArray(items) || items.length === 0) return { ok: false, error: 'En az bir kalem girin' };
  const lines: PurchaseLine[] = [];
  for (let k = 0; k < items.length; k++) {
    const i = (items[k] ?? {}) as PurchaseLineInput;
    const qty = parseAmount(i.qty);
    const unitPrice = parseAmount(i.unitPrice);
    if (!(qty > 0)) return { ok: false, error: `${k + 1}. kalem: miktar 0'dan büyük olmalı` };
    if (!(unitPrice >= 0)) return { ok: false, error: `${k + 1}. kalem: birim fiyat geçersiz` };
    if (unitPrice > 1e9 || qty > 1e9) return { ok: false, error: `${k + 1}. kalem: tutar çok büyük` };
    const productId = i.productId || null;
    const materialId = productId ? null : i.materialId || null;
    if (!productId && !materialId) return { ok: false, error: `${k + 1}. kalem: ürün ya da hammadde seçin` };
    const sizes = productId ? cleanSizes(i.sizes) : {};
    const entered = productId ? cleanEntered(i.entered, qty, unitPrice) : undefined;
    lines.push({
      productId, materialId, subcontractorId: materialId ? i.subcontractorId || null : null, qty, unitPrice,
      ...(sumSizes(sizes) === qty ? { sizes } : {}), ...(entered ? { entered } : {}),
    });
  }
  const total = round2(lines.reduce((s, l) => s + round2(l.entered ? l.entered.qty * l.entered.price : l.qty * l.unitPrice), 0));
  return { ok: true, lines, total };
}

async function changeSubcontractorStock(tx: Tx, subcontractorId: string, materialId: string, delta: number) {
  const existing = await tx.subcontractorStock.findFirst({ where: { subcontractorId, materialId } });
  if (existing) {
    await tx.subcontractorStock.update({ where: { id: existing.id }, data: { quantity: { increment: delta } } });
  } else if (delta !== 0) { // iade depoda kayıt yokken de eksiye düşebilir
    await tx.subcontractorStock.create({ data: { subcontractorId, materialId, quantity: delta } });
  }
}

/** Alışın stoğu bağlı e-irsaliyelerin mal kabulüyle girdiyse kalemler stoğu değiştirmez */
async function stockPlace(tx: Tx, purchaseId: string) {
  const p = await tx.purchase.findUnique({ where: { id: purchaseId }, select: { stockViaDespatch: true, warehouseId: true } });
  return { noStock: !!p?.stockViaDespatch, warehouseId: p?.warehouseId ?? null };
}

async function changeLineStock(tx: Tx, companyId: string, l: { productId: string | null; materialId: string | null; subcontractorId: string | null }, delta: number, warehouseId: string | null) {
  if (!l.productId && l.materialId && l.subcontractorId) await changeSubcontractorStock(tx, l.subcontractorId, l.materialId, delta);
  else await changeStock(tx, companyId, l, delta, warehouseId);
}

/**
 * Alışın stoğunun irsaliyeden gelip gelmediğini değiştirir. Mevcut kalemlerin stok etkisi buna göre
 * kaldırılır (on) ya da geri eklenir (off); kalemler silinmez.
 */
export async function setStockViaDespatch(tx: Tx, companyId: string, purchaseId: string, on: boolean) {
  const p = await tx.purchase.findFirst({ where: { id: purchaseId, companyId }, select: { stockViaDespatch: true, isReturn: true, warehouseId: true } });
  if (!p || p.stockViaDespatch === on) return false;
  const dir = p.isReturn ? -1 : 1;
  const existing = await tx.purchaseMaterial.findMany({ where: { purchaseId } });
  for (const pm of existing) await changeLineStock(tx, companyId, pm, (on ? -dir : dir) * pm.kgAmount, p.warehouseId);
  await tx.purchase.update({ where: { id: purchaseId }, data: { stockViaDespatch: on } });
  return true;
}

// Kalemleri kaydeder ve stoğu değiştirir: alışta artar (dir=1), alış iadesinde azalır (dir=-1).
// Stoğu irsaliyeyle girmiş alışta (stockViaDespatch) yalnız kalemler kaydedilir.
export async function applyPurchaseLines(tx: Tx, companyId: string, purchaseId: string, lines: PurchaseLine[], dir: 1 | -1 = 1) {
  const { noStock, warehouseId } = await stockPlace(tx, purchaseId);
  // Alış anındaki birim (raporlar): ürün ve hammadde kendi birimi
  const units = await productUnits(tx, companyId, lines.map(l => l.productId));
  const matUnits = await materialUnits(tx, companyId, lines.map(l => l.materialId));
  for (const l of lines) {
    await tx.purchaseMaterial.create({
      data: {
        purchaseId,
        unit: l.productId ? units.get(l.productId) ?? null : (l.materialId ? matUnits.get(l.materialId) ?? 'kg' : 'kg'),
        productId: l.productId,
        materialId: l.materialId,
        subcontractorId: l.subcontractorId,
        kgAmount: l.qty,
        pricePerKg: l.unitPrice || null,
        ...(l.sizes ? { sizes: l.sizes } : {}),
        ...(l.entered ? { entered: l.entered } : {}),
      },
    });
    if (!noStock) await changeLineStock(tx, companyId, l, dir * l.qty, warehouseId);
  }
}

// Alışın (ya da iadenin, dir=-1) mevcut kalemlerinin stok etkisini geri alır ve kalemleri siler.
export async function reversePurchaseLines(tx: Tx, companyId: string, purchaseId: string, dir: 1 | -1 = 1) {
  const existing = await tx.purchaseMaterial.findMany({ where: { purchaseId } });
  const { noStock, warehouseId } = await stockPlace(tx, purchaseId);
  if (!noStock) {
    for (const pm of existing) await changeLineStock(tx, companyId, pm, -dir * pm.kgAmount, warehouseId);
  }
  await tx.purchaseMaterial.deleteMany({ where: { purchaseId } });
  return existing.length;
}

export function purchaseStatus(paidAmount: number, total: number) {
  return paidAmount <= 0 ? 'PENDING' : paidAmount < total - 0.005 ? 'PARTIAL' : 'PAID';
}

/** Alış KDV oranı: 0–100, geçersizse 0 */
export function cleanVatRate(v: unknown) {
  const n = Number(typeof v === 'string' ? v.replace(',', '.') : v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : 0;
}
/** Kalem toplamı (KDV hariç) → KDV dahil belge toplamı */
export const withVat = (net: number, vatRate: number) => Math.round(net * (1 + vatRate / 100) * 100) / 100;
