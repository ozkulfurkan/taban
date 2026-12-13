// Siparişin hammadde ihtiyacı (kg): ürün reçetesindeki her parça için gram × (1 + fire %) × miktar.
// Siparişte parça için başka hammadde seçildiyse (partVariantsData) o hammadde kullanılır.
// Saf modül: sipariş detayı, yeni sipariş formu ve föy aynı hesabı kullanır (G-17).

export type NeedPart = { id: string; name?: string | null; materialId?: string | null; gramsPerPiece: number; wasteRate: number; material?: { id?: string; name: string; stock?: number | null } | null };
export type NeedMaterial = { id: string; name: string; stock?: number | null };
export type MaterialNeed = { materialId: string; name: string; requiredKg: number; currentStock: number; shortKg: number };

/** Bir parçanın miktar kadar üretim için gereken hammaddesi (kg) */
export function partNeedKg(part: Pick<NeedPart, 'gramsPerPiece' | 'wasteRate'>, qty: number) {
  return ((Number(part.gramsPerPiece) || 0) * (1 + (Number(part.wasteRate) || 0) / 100) * (Number(qty) || 0)) / 1000;
}

/**
 * İş listesi (ürün parçaları + miktar) için hammadde başına toplam ihtiyaç; stok ve eksik ile.
 * Aynı hammadde birden çok parçada ya da kalemde kullanılıyorsa toplanır.
 */
export function materialNeeds(
  jobs: Array<{ parts: NeedPart[] | null | undefined; qty: number }>,
  selections: Array<{ partId: string; materialId: string }> | null | undefined,
  materials: NeedMaterial[],
): MaterialNeed[] {
  const map = new Map<string, MaterialNeed>();
  const pv = Array.isArray(selections) ? selections : [];
  for (const { parts, qty } of jobs) for (const part of parts ?? []) {
    const matId = pv.find(s => s.partId === part.id)?.materialId ?? part.materialId;
    if (!matId) continue;
    const mat = materials.find(m => m.id === matId) ?? (part.material ? { id: matId, ...part.material } : null);
    if (!mat) continue;
    const kg = partNeedKg(part, qty);
    const cur = map.get(matId);
    if (cur) cur.requiredKg += kg;
    else map.set(matId, { materialId: matId, name: mat.name, requiredKg: kg, currentStock: Number(mat.stock) || 0, shortKg: 0 });
  }
  return Array.from(map.values()).map(m => {
    const requiredKg = Math.round(m.requiredKg * 1000) / 1000;
    return { ...m, requiredKg, shortKg: Math.max(0, Math.round((requiredKg - m.currentStock) * 1000) / 1000) };
  });
}

/** Siparişin iş listesi: paket siparişte her kalem kendi ürün reçetesi ve miktarıyla, tekli siparişte ürün × toplam */
export function orderJobs(order: { orderItems?: unknown; itemProducts?: Array<{ id: string; parts?: NeedPart[] }> | null; product?: { parts?: NeedPart[] } | null; totalQuantity: number }) {
  const items = Array.isArray(order.orderItems) ? (order.orderItems as any[]) : [];
  if (items.length) {
    return items.map(i => ({ parts: (order.itemProducts ?? []).find(p => p.id === i?.productId)?.parts ?? [], qty: Number(i?.totalQuantity) || 0 }));
  }
  return [{ parts: order.product?.parts ?? [], qty: Number(order.totalQuantity) || 0 }];
}

export const fmtKg = (n: number) => `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`;
