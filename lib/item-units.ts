// Satış / alış kaleminde birim kopyası (raporlar için): satış anındaki ürün birimi kaleme yazılır,
// ürün kartındaki birim sonradan değişse de geçmiş raporlar bozulmaz. Hammadde kendi biriminde (eski kayıtlar kg).
import type { Prisma, PrismaClient } from '@prisma/client';

type Db = Prisma.TransactionClient | PrismaClient;

/** Ürün kimliklerinin birimleri */
export async function productUnits(db: Db, companyId: string, productIds: Array<string | null | undefined>) {
  const ids = Array.from(new Set(productIds.filter((x): x is string => !!x)));
  if (!ids.length) return new Map<string, string>();
  const rows = await db.product.findMany({ where: { id: { in: ids }, companyId }, select: { id: true, unit: true } });
  return new Map(rows.map(r => [r.id, r.unit]));
}

/** Satış kalemlerine birim ekler (serbest kalemde birim yok) */
export async function withSaleUnits<T extends { productId?: string | null }>(db: Db, companyId: string, lines: T[]) {
  const units = await productUnits(db, companyId, lines.map(l => l.productId));
  return lines.map(l => ({ ...l, unit: l.productId ? units.get(l.productId) ?? null : null }));
}

/** Hammadde kimliklerinin birimleri */
export async function materialUnits(db: Db, companyId: string, materialIds: Array<string | null | undefined>) {
  const ids = Array.from(new Set(materialIds.filter((x): x is string => !!x)));
  if (!ids.length) return new Map<string, string>();
  const rows = await db.material.findMany({ where: { id: { in: ids }, companyId }, select: { id: true, unit: true } });
  return new Map(rows.map(r => [r.id, r.unit]));
}
