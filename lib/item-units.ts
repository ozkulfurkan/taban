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

/** Satış kalemlerine birim ve GTİP ekler (serbest kalemde birim yok; GTİP kalemde yoksa ürün kartından) */
export async function withSaleUnits<T extends { productId?: string | null; gtip?: string | null }>(db: Db, companyId: string, lines: T[]) {
  const ids = Array.from(new Set(lines.map(l => l.productId).filter((x): x is string => !!x)));
  const rows = ids.length ? await db.product.findMany({ where: { id: { in: ids }, companyId }, select: { id: true, unit: true, gtip: true } }) : [];
  const byId = new Map(rows.map(r => [r.id, r]));
  return lines.map(l => {
    const p = l.productId ? byId.get(l.productId) : undefined;
    return { ...l, unit: p?.unit ?? null, gtip: l.gtip || p?.gtip || null };
  });
}

/** Hammadde kimliklerinin birimleri */
export async function materialUnits(db: Db, companyId: string, materialIds: Array<string | null | undefined>) {
  const ids = Array.from(new Set(materialIds.filter((x): x is string => !!x)));
  if (!ids.length) return new Map<string, string>();
  const rows = await db.material.findMany({ where: { id: { in: ids }, companyId }, select: { id: true, unit: true } });
  return new Map(rows.map(r => [r.id, r.unit]));
}
