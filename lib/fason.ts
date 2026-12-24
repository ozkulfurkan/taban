// Fason (fasoncu) iş kuralları: numara dağılımı, durum geçişleri, sevk kaydı ve hammadde tüketimi.
import type { Prisma } from '@prisma/client';
import { partNeed, type RecipeAmount } from './material-needs';
import { cleanQuantity, unitDecimals } from './order-units';

export const SHIP_NOTE = 'Ürünler sevk edildi.';
/** Kapanmış siparişte hammadde gönderilmez, fire girilmez, teslim alınmaz */
export const CLOSED_STATUSES = ['RECEIVED', 'CANCELLED'] as const;
export const isClosed = (status: string) => (CLOSED_STATUSES as readonly string[]).includes(status);

const ALL_STATUSES = ['PENDING', 'MATERIAL_SENT', 'IN_PRODUCTION', 'IN_PROGRESS', 'COMPLETED', 'RECEIVED', 'CANCELLED'] as const;

/**
 * Firma tarafında elle durum değişikliği. "Teslim Alındı" yalnızca teslim alma işlemiyle olur (stok ve zimmet
 * birlikte işlenir); teslim alınmış sipariş başka duruma geçmez; iptal edilen yalnızca "Bekliyor"a geri döner.
 */
export function firmStatusError(from: string, to: unknown): string | null {
  if (typeof to !== 'string' || !(ALL_STATUSES as readonly string[]).includes(to)) return 'Geçersiz durum';
  if (to === from) return null;
  if (to === 'RECEIVED') return 'Teslim alma için "Teslim Al" işlemini kullanın';
  if (from === 'RECEIVED') return 'Teslim alınmış siparişin durumu değiştirilemez';
  if (from === 'CANCELLED' && to !== 'PENDING') return 'İptal edilen sipariş yalnızca geri alınabilir';
  return null;
}

/** Numara dağılımı: pozitif tam sayılar; boş ya da toplamı 0 olan dağılım hata */
export function cleanSizeDistribution(raw: unknown): { sizes: Record<string, number>; total: number } | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'Numara dağılımı gerekli' };
  const sizes: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = String(k).trim().slice(0, 10);
    if (v === '' || v === null || v === undefined || Number(v) === 0) continue;
    const n = Number(v);
    if (!key || !Number.isInteger(n) || n < 0) return { error: `${key || 'Numara'}: adet pozitif tam sayı olmalı` };
    if (n > 1_000_000) return { error: `${key}: adet çok büyük` };
    sizes[key] = n;
  }
  const total = Object.values(sizes).reduce((a, b) => a + b, 0);
  if (!total) return { error: 'En az bir numaraya adet girin' };
  return { sizes, total };
}

export type PartMaterial = { partId: string; materialId: string };
/** Siparişte seçilen hammaddeler: yalnız ürünün parçaları; seçimi boş bırakılan parçada hammadde istenmez */
export function cleanPartMaterials(raw: unknown, partIds: string[]): PartMaterial[] {
  const out = new Map<string, string>();
  for (const x of Array.isArray(raw) ? raw : []) {
    if (partIds.includes(x?.partId) && typeof x.materialId === 'string') out.set(x.partId, x.materialId);
  }
  return Array.from(out, ([partId, materialId]) => ({ partId, materialId }));
}

/** Reçete satırları, siparişte seçilen hammaddelerle (seçim yoksa reçetedeki kalır) */
export function withPartMaterials<M extends { id: string }, P extends { id: string; materialId: string | null; material?: M | null }>(parts: P[], selections: unknown, materials: M[]): P[] {
  const chosen = new Map((Array.isArray(selections) ? (selections as PartMaterial[]) : []).map(s => [s?.partId, s?.materialId]));
  return parts.map(p => {
    const id = chosen.get(p.id);
    if (id === undefined || id === p.materialId) return p;
    const material = materials.find(m => m.id === id) ?? null;
    return { ...p, materialId: material?.id ?? null, material };
  });
}

/** withPartMaterials için siparişte seçilmiş hammaddelerin kimlikleri */
export const partMaterialIds = (selections: unknown): string[] =>
  (Array.isArray(selections) ? (selections as PartMaterial[]) : []).map(s => s?.materialId).filter((x): x is string => !!x);

/** Teslim alınan çift için reçetedeki hammaddeyi fasoncu zimmetinden düşer (zimmet eksiye inmez) */
export async function consumeFromSubcontractorStock(
  tx: Prisma.TransactionClient,
  subcontractorId: string,
  parts: (RecipeAmount & { materialId: string | null })[],
  pairs: number,
) {
  if (!pairs) return;
  for (const part of parts) {
    if (!part.materialId) continue;
    const used = partNeed(part, pairs);
    const ss = await tx.subcontractorStock.findFirst({ where: { subcontractorId, materialId: part.materialId } });
    if (ss) await tx.subcontractorStock.update({ where: { id: ss.id }, data: { quantity: Math.max(0, ss.quantity - used) } });
  }
}

/** Fasoncunun bildirdiği üretilen (toplam) miktar: 0 … sipariş miktarı; metre, kg gibi birimde ondalıklı */
export function completedPairsError(value: unknown, totalPairs: number, unit?: string | null): string | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (n !== 0 && cleanQuantity(n, unit) !== n) return unitDecimals(unit) ? 'Üretilen miktar 0 veya pozitif olmalı (en fazla 3 ondalık)' : 'Üretilen adet 0 veya pozitif tam sayı olmalı';
  if (n > totalPairs) return `Üretilen adet sipariş adedini (${totalPairs}) geçemez`;
  return null;
}
