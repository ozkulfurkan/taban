// Gelen sipariş listesi: siparişin kalan miktarı ve kalan miktar için hammadde (kg).
// Kalan = sipariş − sevk edilen (kalem kalem, fazla sevk 0'da kalır). Kg, G-17 ile aynı hesap:
// gram × (1 + fire %) × kalan miktar; birimi kg olan kalemde kalan miktarın kendisi.
import { isQuantityPart, partNeed } from './material-needs';
import { remainingLines, shipLines, shippedSoFar } from './shipment';

type Part = { gramsPerPiece: number; wasteRate: number; quantity?: number | null };
type OrderLike = Parameters<typeof shipLines>[0] & { shipments?: Array<{ items?: unknown }> | null; product?: { parts?: Part[] | null } | null };

export function orderRemaining(o: OrderLike, itemProducts: Array<{ id: string; parts?: Part[] | null }> = []) {
  const lines = remainingLines(shipLines(o), shippedSoFar(o.shipments ?? []));
  const isPackage = Array.isArray(o.orderItems) && (o.orderItems as unknown[]).length > 0;
  let kg = 0;
  let hasRecipe = false;
  for (const l of lines) {
    if (l.unit === 'kg') { kg += l.remaining; hasRecipe = true; continue; }
    const parts = isPackage ? itemProducts.find(p => p.id === l.productId)?.parts : o.product?.parts;
    // Metre, adet gibi miktarla girilen malzemeler kg toplamına katılmaz
    const grams = (parts ?? []).filter(p => !isQuantityPart(p));
    if (!grams.length) continue;
    hasRecipe = true;
    for (const p of grams) kg += partNeed(p, l.remaining);
  }
  const remainingQty = Math.round(lines.reduce((a, l) => a + l.remaining, 0) * 1000) / 1000;
  return { remainingQty, remainingKg: hasRecipe ? Math.round(kg * 100) / 100 : null };
}
