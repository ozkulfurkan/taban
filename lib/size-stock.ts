// Beden bazında stok. Ayrı bir sayaç yoktur: satış, alış, üretim, fason ve sayım kayıtlarındaki beden dağılımından
// hesaplanır; bir belge düzenlenince ya da silinince kendiliğinden doğru kalır. Bedeni yazılmamış hareketler "Bedensiz"dir.
import type { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;
export type SizeStock = { started: boolean; stock: number; sizes: Record<string, number>; unsized: number };

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Hareketleri işaretiyle toplar; sonucu sıfır olan beden listede kalır (0 göstermek için) */
export function addSizes(into: Record<string, number>, sizes: unknown, sign = 1) {
  if (!sizes || typeof sizes !== 'object' || Array.isArray(sizes)) return into;
  for (const [k, v] of Object.entries(sizes as Record<string, unknown>)) {
    const n = Number(v);
    if (k && Number.isFinite(n)) into[k] = round((into[k] ?? 0) + sign * n);
  }
  return into;
}

/** Sayım: girilen miktarlar ile hesaplanan stok arasındaki fark */
export function countDiff(current: Record<string, number>, counted: Record<string, number>, stock: number) {
  const sizes: Record<string, number> = {};
  for (const k of Array.from(new Set([...Object.keys(current), ...Object.keys(counted)]))) {
    const d = round((counted[k] ?? 0) - (current[k] ?? 0));
    if (d) sizes[k] = d;
  }
  return { sizes, delta: round(Object.values(counted).reduce((a, n) => a + n, 0) - stock) };
}

export async function sizeStock(tx: Tx, companyId: string, productId: string, stock: number): Promise<SizeStock> {
  const [sales, purchases, adjustments] = await Promise.all([
    tx.invoiceItem.findMany({ where: { productId, invoice: { companyId } }, select: { sizes: true, invoice: { select: { isReturn: true } } } }),
    tx.purchaseMaterial.findMany({ where: { productId, purchase: { companyId } }, select: { sizes: true, purchase: { select: { isReturn: true } } } }),
    tx.productStockAdjustment.findMany({ where: { companyId, productId }, select: { sizes: true } }),
  ]);
  const sizes: Record<string, number> = {};
  for (const s of sales) addSizes(sizes, s.sizes, s.invoice.isReturn ? 1 : -1);
  for (const p of purchases) addSizes(sizes, p.sizes, p.purchase.isReturn ? -1 : 1);
  for (const a of adjustments) addSizes(sizes, a.sizes);
  // Bedenli giriş ya da sayım yoksa rakamlar yalnız satışların eksisi olur; gösterilmez
  const started = adjustments.some(a => a.sizes) || purchases.some(p => p.sizes && !p.purchase.isReturn);
  return { started, stock, sizes, unsized: round(stock - Object.values(sizes).reduce((a, n) => a + n, 0)) };
}
