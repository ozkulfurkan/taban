// Üretim girişi ("Üretildi: 50 adet"): ürün stoğu artar. Firma "hammadde üretimde düşsün" seçtiyse reçetedeki
// hammadde aynı işlemde düşer ve düşülen miktarlar kayda yazılır; geri alınınca reçete değişmiş olsa da aynısı eklenir.
import type { Prisma } from '@prisma/client';
import { companyProfile } from './company-profile';
import { materialUsage } from './material-needs';
import { changeStock } from './warehouses';

type Tx = Prisma.TransactionClient;
export type UsedMaterial = { materialId: string; amount: number };

export const DEDUCTION_MODES = ['SALE', 'PRODUCTION'] as const;
export const isDeductionMode = (v: unknown): v is (typeof DEDUCTION_MODES)[number] => (DEDUCTION_MODES as readonly unknown[]).includes(v);

type CompanyMode = { companyType?: string | null; materialDeduction?: string | null } | null | undefined;
/** Reçeteli firmada hammadde üretim girişinde mi düşer */
export const deductsAtProduction = (c: CompanyMode) => companyProfile(c?.companyType).recipe && c?.materialDeduction === 'PRODUCTION';
/** Reçeteli firmada hammadde satışta mı düşer */
export const deductsAtSale = (c: CompanyMode) => companyProfile(c?.companyType).recipe && c?.materialDeduction !== 'PRODUCTION';

/** Üretilen ürünü stoğa ekler (üretim girişi, koli ve barkod etiketi aynı yolu kullanır) */
export async function addProducedStock(tx: Tx, companyId: string, productId: string, quantity: number,
  opts: { type: 'uretim' | 'koli_etiketi' | 'barkod_yazdir'; notes?: string | null; sizes?: Record<string, number>; date?: Date;
    /** Ürünün girdiği ve hammaddenin düştüğü depo; boş: Ana Depo */
    warehouseId?: string | null; materialWarehouseId?: string | null }) {
  const company = await tx.company.findUnique({ where: { id: companyId }, select: { companyType: true, materialDeduction: true } });
  await changeStock(tx, companyId, { productId }, quantity, opts.warehouseId);
  const product = await tx.product.findUniqueOrThrow({ where: { id: productId }, include: { parts: true } });
  const materials: UsedMaterial[] = deductsAtProduction(company)
    ? Array.from(materialUsage([{ productId, quantity }], () => product.parts)).filter(([, a]) => a > 0).map(([materialId, amount]) => ({ materialId, amount }))
    : [];
  for (const m of materials) await changeStock(tx, companyId, { materialId: m.materialId }, -m.amount, opts.materialWarehouseId);
  const entry = await tx.productStockAdjustment.create({
    data: {
      companyId, productId, delta: quantity, type: opts.type, notes: opts.notes ?? null,
      ...(opts.sizes && Object.keys(opts.sizes).length ? { sizes: opts.sizes } : {}),
      warehouseId: opts.warehouseId ?? null,
      ...(materials.length ? { materials, materialWarehouseId: opts.materialWarehouseId ?? null } : {}),
      ...(opts.date ? { createdAt: opts.date } : {}),
    },
  });
  return { entry, stock: product.stock, materials };
}

/** Üretim girişini geri alır; kayıt yoksa (ikinci tıklama) null */
export async function undoProduction(tx: Tx, companyId: string, productId: string, entryId: string) {
  const entry = await tx.productStockAdjustment.findFirst({ where: { id: entryId, companyId, productId, type: 'uretim' } });
  if (!entry || !(await tx.productStockAdjustment.deleteMany({ where: { id: entryId } })).count) return null;
  for (const m of (Array.isArray(entry.materials) ? entry.materials : []) as UsedMaterial[]) {
    await changeStock(tx, companyId, { materialId: m.materialId }, m.amount, entry.materialWarehouseId);
  }
  await changeStock(tx, companyId, { productId }, -entry.delta, entry.warehouseId);
  const p = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { stock: true } });
  return { stock: p.stock, delta: entry.delta };
}
