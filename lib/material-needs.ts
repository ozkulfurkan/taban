// Reçeteden hammadde ihtiyacı: programdaki tek hesap (satış stoğu, sipariş, fason, ekstre, maliyet, föy).
// Parçada miktar (quantity) boşsa gram × (1 + fire %) / 1000 → kg; doluysa miktar × (1 + fire %), hammaddenin kendi biriminde.
// Siparişte ya da satışta parça için başka hammadde seçildiyse (partVariantsData) o hammadde kullanılır.
// Saf modül: web, sunucu ve mobil ortak.
import { isWeightMaterial, materialUnit } from './material-units';

export type RecipeAmount = { gramsPerPiece: number; wasteRate: number; quantity?: number | null };
type Selection = { partId: string; materialId: string };

export type NeedPart = RecipeAmount & { id: string; name?: string | null; materialId?: string | null; material?: { id?: string; name: string; stock?: number | null; unit?: string | null } | null };
export type NeedMaterial = { id: string; name: string; stock?: number | null; unit?: string | null };
/** requiredKg / shortKg adları geçmişten kalır (mobil sürümler okur); miktar `unit` birimindedir */
export type MaterialNeed = { materialId: string; name: string; unit: string; requiredKg: number; currentStock: number; shortKg: number };

/** Satır miktarla mı girilmiş (2 metre, 7 adet); değilse gramla */
export const isQuantityPart = (part: Pick<RecipeAmount, 'quantity'>) => part.quantity !== null && part.quantity !== undefined;

/** Reçetede bu hammadde miktarla mı girilir: kg dışındaki her birim kendi biriminde yazılır */
export const usesQuantity = (m: { unit?: string | null } | null | undefined) => !!m && !isWeightMaterial(m);

/** Bir parçanın `qty` üretim için gereken hammaddesi (miktarlı satırda hammaddenin biriminde, gramlı satırda kg) */
export function partNeed(part: RecipeAmount, qty: number) {
  const waste = 1 + (Number(part.wasteRate) || 0) / 100;
  const q = Number(qty) || 0;
  return isQuantityPart(part) ? (Number(part.quantity) || 0) * waste * q : ((Number(part.gramsPerPiece) || 0) * waste * q) / 1000;
}

/** İhtiyacın birimi */
export const partUnit = (part: Pick<RecipeAmount, 'quantity'>, material?: { unit?: string | null } | null) => (isQuantityPart(part) ? materialUnit(material) : 'kg');

/** Parça için seçilebilecek hammadde: miktarlı satırda aynı birimdekiler, gramlı satırda kg olanlar */
export const fitsPart = (part: Pick<RecipeAmount, 'quantity'>, partMaterial: { unit?: string | null } | null | undefined, m: { unit?: string | null }) =>
  (isQuantityPart(part) ? materialUnit(m) === partUnit(part, partMaterial) : isWeightMaterial(m));

/** Parçada kullanılan hammadde: satışta seçilen, yoksa reçetedeki */
export const selectedMaterial = (part: { id: string; materialId?: string | null }, selections: unknown) =>
  (Array.isArray(selections) ? (selections as Selection[]) : []).find(s => s?.partId === part.id)?.materialId ?? part.materialId;

/** Satış satırlarının tükettiği hammadde: hammadde → miktar (satış kaydetme, düzenleme ve silme aynı hesabı kullanır) */
export function materialUsage(
  lines: Array<{ productId?: string | null; quantity: number; partVariantsData?: unknown }>,
  partsOf: (productId: string) => Array<RecipeAmount & { id: string; materialId?: string | null }> | null | undefined,
): Map<string, number> {
  const used = new Map<string, number>();
  for (const line of lines) for (const part of (line.productId ? partsOf(line.productId) : null) ?? []) {
    const matId = selectedMaterial(part, line.partVariantsData);
    if (matId) used.set(matId, (used.get(matId) ?? 0) + partNeed(part, line.quantity));
  }
  return used;
}

/**
 * İş listesi (ürün parçaları + miktar) için hammadde başına toplam ihtiyaç; stok ve eksik ile.
 * Aynı hammadde birden çok parçada ya da kalemde kullanılıyorsa toplanır.
 */
export function materialNeeds(
  jobs: Array<{ parts: NeedPart[] | null | undefined; qty: number }>,
  selections: Selection[] | null | undefined,
  materials: NeedMaterial[],
): MaterialNeed[] {
  const map = new Map<string, MaterialNeed>();
  for (const { parts, qty } of jobs) for (const part of parts ?? []) {
    const matId = selectedMaterial(part, selections);
    if (!matId) continue;
    const mat = materials.find(m => m.id === matId) ?? (part.material ? { id: matId, ...part.material } : null);
    if (!mat) continue;
    const need = partNeed(part, qty);
    const cur = map.get(matId);
    if (cur) cur.requiredKg += need;
    else map.set(matId, { materialId: matId, name: mat.name, unit: partUnit(part, mat), requiredKg: need, currentStock: Number(mat.stock) || 0, shortKg: 0 });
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

const num2 = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtNeed = (n: number, unit?: string | null) => `${num2(n)} ${unit || 'kg'}`;
/** Bütün satırlar kg ise birim başlıkta yazar, değilse her satırın yanında */
export const allKg = (rows: Array<{ unit?: string | null }>) => rows.every(r => (r.unit || 'kg') === 'kg');
